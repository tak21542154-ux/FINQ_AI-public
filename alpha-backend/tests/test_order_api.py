"""주문 API 단위 테스트 — /api/order/buy, /sell, /modify, /cancel

격리 원칙:
  - 인메모리 SQLite (트랜잭션 롤백)
  - order_validator, order_engine, ws_manager → Mock 완전 격리
  - 인증 의존성 오버라이드
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from unittest.mock import patch, MagicMock, AsyncMock
from datetime import datetime, timezone

from app.db.database import Base, get_db
from app.models.models import User, Account, Order
from app.api.deps import get_current_user
from main import app

# ─────────────────────────────────────────────────────────
# 인메모리 DB 픽스처
# ─────────────────────────────────────────────────────────

SQLALCHEMY_TEST_URL = "sqlite://"


@pytest.fixture(scope="module")
def db_engine():
    engine = create_engine(
        SQLALCHEMY_TEST_URL, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db_session(db_engine):
    connection = db_engine.connect()
    transaction = connection.begin()
    Session = sessionmaker(bind=connection)
    session = Session()
    yield session
    session.close()
    transaction.rollback()
    connection.close()


# ─────────────────────────────────────────────────────────
# 테스트 클라이언트 (order_engine / validator / ws Mock)
# ─────────────────────────────────────────────────────────

def _fake_user(uid: int = 1):
    return User(
        id=uid,
        username=f"user{uid}",
        email=f"user{uid}@test.com",
        hashed_password="x",
        is_active=True,
        is_admin=False,
        created_at=datetime.now(timezone.utc),
    )


@pytest.fixture
def client(db_session):
    """Mock 격리 + DB 오버라이드 클라이언트."""

    def override_db():
        yield db_session

    def override_user():
        return _fake_user(uid=1)

    # 사용자 + 계좌 DB 사전 삽입
    user = User(
        id=1,
        username="user1",
        email="user1@test.com",
        hashed_password="x",
        is_active=True,
        is_admin=False,
        created_at=datetime.now(timezone.utc),
    )
    account = Account(
        id=1,
        user_id=1,
        account_number="ACC001",
        total_assets=10_000_000.0,
        cash_balance=5_000_000.0,
        invested_amount=0.0,
        total_profit=0.0,
        total_profit_rate=0.0,
        daily_profit=0.0,
        daily_profit_rate=0.0,
    )
    db_session.add(user)
    db_session.add(account)
    db_session.flush()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = override_user

    mock_task = MagicMock()
    mock_task.queue_id = "QUEUE-TEST-001"

    with (
        patch("app.middleware.order_validator.order_validator.validate", return_value=None),
        patch(
            "app.engine.order_engine.order_engine.create_and_enqueue",
            new=AsyncMock(return_value=mock_task),
        ),
        patch(
            "app.ws.realtime.manager.send_execution_to_owner",
            new=AsyncMock(return_value=None),
        ),
    ):
        with TestClient(app) as c:
            yield c

    app.dependency_overrides.clear()


# ─────────────────────────────────────────────────────────
# 헬퍼
# ─────────────────────────────────────────────────────────

def _buy_payload(**kwargs):
    base = {
        "stock_code": "005930",
        "stock_name": "삼성전자",
        "price": 70000.0,
        "quantity": 10,
    }
    base.update(kwargs)
    return base


# ─────────────────────────────────────────────────────────
# 1. 매수 주문 — 정상
# ─────────────────────────────────────────────────────────

def test_buy_order_success(client):
    resp = client.post("/api/order/buy", json=_buy_payload())
    assert resp.status_code == 200
    data = resp.json()
    assert data["stock_code"] == "005930"
    assert data["stock_name"] == "삼성전자"
    assert data["order_type"] == "BUY"
    assert data["price"] == 70000.0
    assert data["quantity"] == 10
    assert data["status"] == "PENDING"
    assert data["order_number"].startswith("ORD")


# ─────────────────────────────────────────────────────────
# 2. 매수 주문 — 잔고 부족
# ─────────────────────────────────────────────────────────

def test_buy_order_insufficient_balance(client, db_session):
    """price * qty = 6,000,000 > cash_balance 5,000,000 → 400"""
    resp = client.post(
        "/api/order/buy",
        json=_buy_payload(price=100_000.0, quantity=100),
    )
    assert resp.status_code == 400
    assert "잔고" in resp.json()["detail"]


# ─────────────────────────────────────────────────────────
# 3. 매수 주문 — DB 잔고 감소 확인
# ─────────────────────────────────────────────────────────

def test_buy_order_balance_deducted(client, db_session):
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    resp = client.post("/api/order/buy", json=_buy_payload(price=10_000.0, quantity=5))
    assert resp.status_code == 200
    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before - 10_000.0 * 5


# ─────────────────────────────────────────────────────────
# 4. 매수 주문 — Order 레코드 저장 확인
# ─────────────────────────────────────────────────────────

def test_buy_order_record_created(client, db_session):
    resp = client.post("/api/order/buy", json=_buy_payload(price=5_000.0, quantity=2))
    assert resp.status_code == 200
    order_number = resp.json()["order_number"]
    order = db_session.query(Order).filter_by(order_number=order_number).first()
    assert order is not None
    assert order.order_type == "BUY"
    assert order.status == "PENDING"
    assert order.stock_code == "005930"


# ─────────────────────────────────────────────────────────
# 5. 매도 주문 — 정상
# ─────────────────────────────────────────────────────────

def test_sell_order_success(client):
    resp = client.post("/api/order/sell", json=_buy_payload())
    assert resp.status_code == 200
    data = resp.json()
    assert data["order_type"] == "SELL"
    assert data["status"] == "PENDING"


# ─────────────────────────────────────────────────────────
# 6. 매도 주문 — Order 레코드 order_type = SELL
# ─────────────────────────────────────────────────────────

def test_sell_order_record_type(client, db_session):
    resp = client.post("/api/order/sell", json=_buy_payload(price=1_000.0, quantity=1))
    assert resp.status_code == 200
    order = db_session.query(Order).filter_by(
        order_number=resp.json()["order_number"]
    ).first()
    assert order.order_type == "SELL"


# ─────────────────────────────────────────────────────────
# 7. 매도 주문 — 잔고에서 차감 안 됨
# ─────────────────────────────────────────────────────────

def test_sell_order_no_balance_deduction(client, db_session):
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    resp = client.post(
        "/api/order/sell", json=_buy_payload(price=50_000.0, quantity=10)
    )
    assert resp.status_code == 200
    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    # SELL은 잔고 차감 없음
    assert after == before


# ─────────────────────────────────────────────────────────
# 8. 주문 정정 — 가격/수량 변경
# ─────────────────────────────────────────────────────────

def test_modify_order_success(client, db_session):
    # 먼저 매수 주문 생성
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=1_000.0, quantity=3))
    assert buy_resp.status_code == 200
    order_number = buy_resp.json()["order_number"]

    # 정정
    resp = client.post(
        "/api/order/modify",
        json={
            "order_number": order_number,
            "new_price": 1_100.0,
            "new_quantity": 2,
        },
    )
    assert resp.status_code == 200
    assert order_number in resp.json()["order_number"]

    # DB 확인
    order = db_session.query(Order).filter_by(order_number=order_number).first()
    assert order.order_price == 1_100.0
    assert order.order_quantity == 2


# ─────────────────────────────────────────────────────────
# 9. 주문 정정 — 존재하지 않는 주문 → 404
# ─────────────────────────────────────────────────────────

def test_modify_order_not_found(client):
    resp = client.post(
        "/api/order/modify",
        json={
            "order_number": "ORD000000000000",
            "new_price": 500.0,
            "new_quantity": 1,
        },
    )
    assert resp.status_code == 404
    assert "미체결" in resp.json()["detail"]


# ─────────────────────────────────────────────────────────
# 10. 주문 정정 — BUY 가격 증가 시 잔고 추가 차감
# ─────────────────────────────────────────────────────────

def test_modify_buy_order_balance_adjusted(client, db_session):
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=1_000.0, quantity=2))
    order_number = buy_resp.json()["order_number"]

    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    # 가격 1000 → 2000 으로 올림, qty 2 그대로 → 추가 차감 2000
    resp = client.post(
        "/api/order/modify",
        json={"order_number": order_number, "new_price": 2_000.0, "new_quantity": 2},
    )
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    # 차감: (2000*2) - (1000*2) = 2000
    assert after == before - 2_000.0


# ─────────────────────────────────────────────────────────
# 11. 주문 정정 — BUY 가격 증가 잔고 부족 → 400
# ─────────────────────────────────────────────────────────

def test_modify_buy_order_insufficient_balance(client, db_session):
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=1_000.0, quantity=1))
    order_number = buy_resp.json()["order_number"]

    # 잔고를 넘는 가격으로 정정 시도
    resp = client.post(
        "/api/order/modify",
        json={
            "order_number": order_number,
            "new_price": 100_000_000.0,
            "new_quantity": 999,
        },
    )
    assert resp.status_code == 400
    assert "잔고" in resp.json()["detail"]


# ─────────────────────────────────────────────────────────
# 12. 주문 취소 — 정상
# ─────────────────────────────────────────────────────────

def test_cancel_order_success(client, db_session):
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=1_000.0, quantity=1))
    order_number = buy_resp.json()["order_number"]

    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 200
    assert order_number in resp.json()["order_number"]

    order = db_session.query(Order).filter_by(order_number=order_number).first()
    assert order.status == "CANCELLED"


# ─────────────────────────────────────────────────────────
# 13. 주문 취소 — BUY 취소 시 잔고 환불
# ─────────────────────────────────────────────────────────

def test_cancel_buy_order_refunds_balance(client, db_session):
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=3))
    order_number = buy_resp.json()["order_number"]

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    # 환불: 2000 * (3 - 0) = 6000
    assert after == before + 6_000.0


# ─────────────────────────────────────────────────────────
# 14. 주문 취소 — 존재하지 않는 주문 → 404
# ─────────────────────────────────────────────────────────

def test_cancel_order_not_found(client):
    resp = client.post("/api/order/cancel", json={"order_number": "ORD999999999999"})
    assert resp.status_code == 404
    assert "미체결" in resp.json()["detail"]


# ─────────────────────────────────────────────────────────
# 15. SELL 취소 — 잔고 변동 없음
# ─────────────────────────────────────────────────────────

def test_cancel_sell_order_no_refund(client, db_session):
    sell_resp = client.post("/api/order/sell", json=_buy_payload(price=1_000.0, quantity=2))
    order_number = sell_resp.json()["order_number"]

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    # SELL 취소는 잔고 환불 없음
    assert after == before


# ─────────────────────────────────────────────────────────
# 16. 취소된 주문 재취소 → 404
# ─────────────────────────────────────────────────────────

def test_cancel_already_cancelled_order(client, db_session):
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=500.0, quantity=1))
    order_number = buy_resp.json()["order_number"]

    # 첫 번째 취소
    client.post("/api/order/cancel", json={"order_number": order_number})

    # 두 번째 취소 시도
    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 404


# ─────────────────────────────────────────────────────────
# 17. 매수 주문 — order_number 형식 검증 (ORD + 12자리 숫자)
# ─────────────────────────────────────────────────────────

def test_buy_order_number_format(client):
    import re
    resp = client.post("/api/order/buy", json=_buy_payload(price=1_000.0, quantity=1))
    order_number = resp.json()["order_number"]
    assert re.match(r"^ORD\d{12}$", order_number), f"형식 불일치: {order_number}"


# ─────────────────────────────────────────────────────────
# 18. 매도 주문 — order_number 형식 검증
# ─────────────────────────────────────────────────────────

def test_sell_order_number_format(client):
    import re
    resp = client.post("/api/order/sell", json=_buy_payload(price=1_000.0, quantity=1))
    order_number = resp.json()["order_number"]
    assert re.match(r"^ORD\d{12}$", order_number), f"형식 불일치: {order_number}"


# ─────────────────────────────────────────────────────────
# 19. 연속 매수 주문 — 주문별 고유 order_number
# ─────────────────────────────────────────────────────────

def test_multiple_buy_orders_unique_numbers(client):
    nums = []
    for _ in range(5):
        resp = client.post("/api/order/buy", json=_buy_payload(price=100.0, quantity=1))
        assert resp.status_code == 200
        nums.append(resp.json()["order_number"])
    assert len(set(nums)) == 5, "중복 order_number 발생"


# ─────────────────────────────────────────────────────────
# 20. 주문 정정 — SELL 주문 잔고 무변동
# ─────────────────────────────────────────────────────────

def test_modify_sell_order_no_balance_change(client, db_session):
    sell_resp = client.post("/api/order/sell", json=_buy_payload(price=1_000.0, quantity=2))
    order_number = sell_resp.json()["order_number"]

    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    resp = client.post(
        "/api/order/modify",
        json={"order_number": order_number, "new_price": 2_000.0, "new_quantity": 3},
    )
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    # SELL 정정은 잔고 무변동
    assert after == before


# ─────────────────────────────────────────────────────────
# 부분체결 주문 취소 — 이미 쓴 돈은 돌려주지 않는다
#   (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ³′)
#
# 현금은 주문 시점에 전량 선차감되고 엔진은 체결 때 현금을 건드리지 않는다.
# 부분체결은 `Order.executed_quantity` 를 0 으로 두고 실측치를
# `OrderQueue.filled_qty` 에만 적으므로, 그것을 안 보면 전량 환불이 된다.
# ─────────────────────────────────────────────────────────

def _mark_partial_fill(db_session, order_number: str, filled_qty):
    """엔진의 `_record_partial_fill` 이 남기는 것과 같은 자국을 만든다."""
    from app.models.models import OrderQueue

    oq = OrderQueue(
        order_number=order_number,
        user_id=1,
        stock_code="005930",
        stock_name="삼성전자",
        order_type="BUY",
        order_price=2_000.0,
        order_quantity=10,
        status="pending",
        filled_qty=filled_qty,
    )
    db_session.add(oq)
    db_session.commit()
    return oq


def test_cancel_partially_filled_buy_refunds_only_unfilled(client, db_session):
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    # 6주는 증권사에서 이미 체결됐다 — 남은 4주어치만 돌아온다.
    assert after == before + 8_000.0


def test_cancel_unfilled_buy_still_refunds_everything(client, db_session):
    """대조군 — 실측치가 0 이면 '한 주도 안 붙었다' 이고 종전과 같다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 0)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before + 20_000.0


def test_cancel_buy_without_queue_row_refunds_everything(client, db_session):
    """대조군 — 잰 적이 없으면(큐 행 없음) 장부값 그대로다(§178)."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before + 20_000.0


def test_cancel_buy_with_filled_qty_at_or_above_ordered_refunds_nothing(client, db_session):
    """실측이 주문량 이상이면 **돌려줄 돈이 없다.**

    ★이 단언은 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴″ 가 뒤집었다★ 예전에는 이 갈래에서
    `settled_executed_qty` 가 `0` 을 냈고(「승격 판정은 엔진의 몫」이라는 이유로),
    그 결과 이 테스트는 이름과 정반대로 **전액 환불(20,000원)** 을 못박고 있었다.
    12주가 체결됐다고 잰 주문의 10주어치 현금은 증권사에서 이미 나간 돈이다 —
    그것을 잔고로 되살리면 어디에도 없는 돈이 생긴다(§178).

    ★음수 환불(추가 차감)도 하지 않는다★ 취소는 고객이 돈을 돌려받는 자리다.
    """
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 12)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before


def test_cancel_partially_filled_sell_does_not_touch_cash(client, db_session):
    """SELL 은 현금을 잡아 두지 않았으므로 부분체결이 있어도 잔고가 안 움직인다."""
    sell_resp = client.post("/api/order/sell", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = sell_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before


# ─────────────────────────────────────────────────────────
# 부분체결 주문 정정 — 이미 체결된 몫은 다시 값을 매기지 않는다
#   (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴)
#
# 취소(`/cancel`)는 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ³′ 가 실측치를 보게 고쳤는데 정정은 그대로여서,
# 값을 내리면 이미 증권사에서 나간 돈이 잔고로 되살아나고 값을 올리면 필요 없는
# 돈까지 더 요구해 「잔고가 부족합니다」로 막혔다.
# ─────────────────────────────────────────────────────────

def _modify(client, order_number, price, quantity):
    return client.post(
        "/api/order/modify",
        json={
            "order_number": order_number,
            "new_price": price,
            "new_quantity": quantity,
        },
    )


def test_modify_partially_filled_buy_reprices_only_unfilled(client, db_session):
    """값을 내려도 **이미 체결된 6주어치는 되살아나지 않는다.**"""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    assert _modify(client, order_number, 1_500.0, 10).status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    # 다시 값이 매겨지는 것은 남은 4주뿐 — (1,500-2,000)×4 = -2,000.
    # 종전 식(신 1,500×10 - 구 2,000×10 = -5,000)은 이미 쓴 6주어치까지 돌려줬다.
    assert after == before + 2_000.0


def test_modify_partially_filled_buy_raising_price_charges_only_unfilled(client, db_session):
    """값을 올려도 **남은 4주어치만** 더 받는다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    assert _modify(client, order_number, 2_500.0, 10).status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before - 2_000.0          # 종전은 5,000 을 더 빼갔다


def test_modify_partially_filled_buy_not_rejected_for_money_it_does_not_need(client, db_session):
    """★고객이 실제로 막히던 자리★ 남은 4주에 2,000원만 더 있으면 되는데
    종전 식은 5,000원을 요구해 「잔고가 부족합니다」로 정정을 거절했다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    account = db_session.query(Account).filter_by(user_id=1).first()
    account.cash_balance = 3_000.0            # 2,000 은 되고 5,000 은 안 되는 자리
    db_session.commit()

    assert _modify(client, order_number, 2_500.0, 10).status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == 1_000.0


def test_modify_partially_filled_buy_still_rejects_when_truly_short(client, db_session):
    """대조군 — **정말로** 모자라면 종전대로 막는다. 이 조각은 검증을 풀지 않았다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    account = db_session.query(Account).filter_by(user_id=1).first()
    account.cash_balance = 500.0
    db_session.commit()

    resp = _modify(client, order_number, 2_500.0, 10)
    assert resp.status_code == 400
    assert "잔고가 부족합니다" in resp.json()["detail"]

    db_session.expire_all()
    assert db_session.query(Account).filter_by(user_id=1).first().cash_balance == 500.0


def test_modify_partially_filled_buy_quantity_and_price_together(client, db_session):
    """수량·가격을 함께 바꿔도 기준은 **남은 수량**이다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    assert _modify(client, order_number, 1_500.0, 8).status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    # 1,500×(8-6) - 2,000×(10-6) = 3,000 - 8,000 = -5,000
    # 종전 식(1,500×8 - 2,000×10 = -8,000)은 3,000원을 더 얹어 줬다.
    assert after == before + 5_000.0


def test_modify_unfilled_buy_behaves_exactly_as_before(client, db_session):
    """대조군 — 실측치가 0 이면 '한 주도 안 붙었다' 이고 종전 식과 **같은 수**다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 0)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    assert _modify(client, order_number, 1_500.0, 10).status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before + 5_000.0


def test_modify_buy_without_queue_row_behaves_exactly_as_before(client, db_session):
    """대조군 — 잰 적이 없으면(큐 행 없음) 장부값 그대로다(§178)."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    assert _modify(client, order_number, 1_500.0, 10).status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before + 5_000.0


def test_modify_partially_filled_sell_does_not_touch_cash(client, db_session):
    """SELL 은 현금을 잡아 두지 않았으므로 부분체결이 있어도 잔고가 안 움직인다."""
    sell_resp = client.post("/api/order/sell", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = sell_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    assert _modify(client, order_number, 1_500.0, 10).status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before


# ── 규칙 자체(순수) — 취소와 같은 자를 쓰는지 ────────────────────────

def test_modify_cash_delta_falls_back_to_old_formula_when_nothing_measured():
    from app.services.partial_fill import modify_cash_delta

    for filled in (0, None, False, "6"):
        assert modify_cash_delta(2_000.0, 10, 1_500.0, 10, filled) == -5_000.0


def test_modify_cash_delta_never_flips_direction_on_overfilled_row():
    """실측이 주문량을 넘어 보여도 **음수 잔량**으로 방향이 뒤집히지 않는다."""
    from app.services.partial_fill import modify_cash_delta

    assert modify_cash_delta(2_000.0, 10, 1_500.0, 10, 12) == 0.0
    assert modify_cash_delta(2_000.0, 10, 1_500.0, 14, 12) == 3_000.0


# ─────────────────────────────────────────────────────────
# 정정이 실측 체결량보다 적게 깎는 것을 서버가 막는다
#   (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴′)
#
# `/modify` 는 `order.order_quantity` 를 통째로 갈아끼울 뿐 체결량과 대조하지
# 않았다. 폰은 이미 막아 뒀지만(조각 ㋿¹⁹⁵′ᶜ) PC·API 직접 호출은 통과해
# **주문량보다 많이 체결된 줄**이 남았다.
# ─────────────────────────────────────────────────────────

def test_modify_rejects_quantity_below_measured_fill(client, db_session):
    """10주 중 6주 체결 → 4주로 정정하면 막힌다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    resp = _modify(client, order_number, 2_000.0, 4)
    assert resp.status_code == 400
    assert "이미 6주가 체결됐습니다" in resp.json()["detail"]

    # 장부가 안 바뀌었다 — 막았으면 한 줄도 쓰지 않는다.
    db_session.expire_all()
    order = db_session.query(Order).filter_by(order_number=order_number).first()
    assert order.order_quantity == 10


def test_modify_rejects_below_fill_without_touching_cash(client, db_session):
    """막힌 정정은 잔고를 건드리지 않는다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    assert _modify(client, order_number, 1_000.0, 4).status_code == 400

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before


def test_modify_rejects_quantity_below_fill_on_sell_too(client, db_session):
    """수량 판정에는 방향이 없다 — SELL 도 막는다."""
    sell_resp = client.post("/api/order/sell", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = sell_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    resp = _modify(client, order_number, 2_000.0, 5)
    assert resp.status_code == 400
    assert "이미 6주가 체결됐습니다" in resp.json()["detail"]


def test_modify_allows_quantity_equal_to_fill(client, db_session):
    """체결량과 **같게** 깎는 것은 잔량을 없애는 뜻이라 막지 않는다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    assert _modify(client, order_number, 2_000.0, 6).status_code == 200


def test_modify_allows_quantity_above_fill(client, db_session):
    """체결량보다 많으면 종전대로 통과한다 — 이 조각은 줄이는 쪽만 막는다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    assert _modify(client, order_number, 2_000.0, 7).status_code == 200


# ── 대조군 — **못 잰 갈래는 종전과 글자 그대로 같다**(§178) ──────────

def test_modify_below_ordered_quantity_passes_when_nothing_measured(client, db_session):
    """큐 행이 없어 체결량을 잰 적이 없으면 1주로 깎아도 종전대로 통과한다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]

    assert _modify(client, order_number, 2_000.0, 1).status_code == 200

    db_session.expire_all()
    order = db_session.query(Order).filter_by(order_number=order_number).first()
    assert order.order_quantity == 1


def test_modify_below_ordered_quantity_passes_when_measured_zero(client, db_session):
    """실측이 0 이면 '한 주도 안 붙었다' 이므로 막지 않는다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 0)

    assert _modify(client, order_number, 2_000.0, 1).status_code == 200


# ── 규칙 자체(순수) ──────────────────────────────────────────────────

def test_quantity_below_filled_stays_silent_when_nothing_measured():
    from app.services.partial_fill import quantity_below_filled

    for filled in (0, None, False, "6", -3):
        assert quantity_below_filled(1, filled) is False


def test_quantity_below_filled_blocks_only_strictly_less():
    from app.services.partial_fill import quantity_below_filled

    assert quantity_below_filled(5, 6) is True
    assert quantity_below_filled(6, 6) is False
    assert quantity_below_filled(7, 6) is False


def test_quantity_below_filled_ignores_non_numeric_quantity():
    """수량이 수가 아니면 여기서 단정하지 않는다 — 스키마가 거절할 몫이다."""
    from app.services.partial_fill import quantity_below_filled

    assert quantity_below_filled(None, 6) is False
    assert quantity_below_filled(True, 6) is False


# ─────────────────────────────────────────────────────────
# 실측 체결량이 **주문량 이상**인 줄 — 이미 쓴 돈을 되돌려주지 않는다
#   (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴″)
#
# 이 줄이 생기는 길은 하나뿐이다. 엔진의 `_record_partial_fill` 은 증권사가
# 준 주문량보다 **적게** 붙었을 때만 적으므로, PENDING 행에서 실측이 장부
# 주문량 이상이 되려면 **정정이 주문량을 깎았다**는 뜻이다. 앞 조각
# ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴′ 가 「체결량과 같게 깎는 것」을 일부러 통과시키므로
# 고객이 실제로 만들 수 있는 상태다.
#
# 그때 `settled_executed_qty` 가 `0` 을 내면 취소 환불이 「아직 한 주도
# 안 붙었다」로 계산돼 **증권사에서 이미 나간 돈까지** 잔고로 되살아난다.
# ─────────────────────────────────────────────────────────

def test_cancel_after_modify_down_to_filled_refunds_nothing(client, db_session):
    """고객이 실제로 밟는 길 — 10주 중 6주 체결 → 6주로 정정 → 취소.

    6주는 증권사에서 이미 체결됐다. 정정으로 잔량을 없앤 뒤 취소하면
    **돌려받을 돈이 없다.** 여기서 12,000원이 잔고로 되살아나면 그 돈은
    어디에도 없는 돈이다(§178).
    """
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    assert _modify(client, order_number, 2_000.0, 6).status_code == 200

    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    resp = client.post("/api/order/cancel", json={"order_number": order_number})
    assert resp.status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before, "이미 체결된 6주어치 현금이 잔고로 되살아났다"


def test_modify_after_shrink_to_filled_still_blocks_going_lower(client, db_session):
    """6주로 깎은 뒤 다시 4주로 깎는 것도 막힌다 — 체결량은 그대로 6이다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    assert _modify(client, order_number, 2_000.0, 6).status_code == 200
    resp = _modify(client, order_number, 2_000.0, 4)
    assert resp.status_code == 400
    assert "이미 6주가 체결됐습니다" in resp.json()["detail"]


# ── 규칙 자체(순수) — 잰 값을 주문량으로 **깎아서** 낸다 ──────────────

def test_settled_executed_qty_clamps_measured_to_ordered():
    """실측이 주문량 이상이면 주문량으로 깎아 낸다 — `0` 으로 되돌리지 않는다.

    이 행이 표현할 수 있는 최대는 주문량이다. 그보다 크게 내면 잔량이
    음수가 되고, `0` 으로 내면 「한 주도 안 붙었다」는 없는 사실이 된다.
    """
    from app.services.partial_fill import settled_executed_qty

    assert settled_executed_qty(0, 6, 6) == 6
    assert settled_executed_qty(0, 12, 10) == 10
    assert settled_executed_qty(0, 6, 10) == 6


def test_settled_executed_qty_unmeasured_branches_unchanged():
    """대조군 — 못 잰 갈래는 글자 그대로 종전과 같다(§178)."""
    from app.services.partial_fill import settled_executed_qty

    assert settled_executed_qty(0, None, 10) == 0
    assert settled_executed_qty(3, 6, 10) == 3, "장부값이 이긴다"
    assert settled_executed_qty(0, 0, 10) == 0, "0 은 부분체결이 아니다"
    assert settled_executed_qty(0, 6, None) == 0, "주문량을 모르면 단정하지 않는다"
    assert settled_executed_qty(0, 6, 0) == 0, "주문량이 0 이면 실을 자리가 없다"


# ─────────────────────────────────────────────────────────
# 취소한 주문이 재기동 때 되살아나 증권사로 다시 나간다
#   (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴‴ᵃ)
#
# 증권사로 주문을 내는 것은 `Order` 가 아니라 `OrderQueue` 행이다.
# `/api/order/cancel` 은 `Order.status` 만 바꾸고 큐 행은 `pending` 으로 두는데,
# `order_engine._recover_pending_orders` 는 재기동 때 `pending` 행을 전부
# 다시 큐에 넣어 증권사로 보낸다 — 환불까지 받은 주문이 실제로 나간다.
# ─────────────────────────────────────────────────────────

def _queue_row(db_session, order_number: str, status: str, **kw):
    """엔진이 만드는 것과 같은 모양의 큐 행."""
    from app.models.models import OrderQueue

    oq = OrderQueue(
        order_number=order_number,
        user_id=1,
        stock_code="005930",
        stock_name="삼성전자",
        order_type=kw.get("order_type", "BUY"),
        order_price=kw.get("order_price", 2_000.0),
        order_quantity=kw.get("order_quantity", 10),
        status=status,
    )
    db_session.add(oq)
    db_session.commit()
    return oq


def _queue_status(db_session, order_number: str):
    from app.models.models import OrderQueue

    db_session.expire_all()
    row = db_session.query(OrderQueue).filter_by(order_number=order_number).first()
    return row.status if row else None


def test_cancel_takes_unsent_order_off_the_queue(client, db_session):
    """아직 안 나간(`pending`) 주문은 취소와 함께 큐에서도 내려간다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _queue_row(db_session, order_number, "pending")

    assert client.post(
        "/api/order/cancel", json={"order_number": order_number}
    ).status_code == 200

    assert _queue_status(db_session, order_number) == "cancelled", (
        "취소한 주문이 큐에 pending 으로 남아 재기동 때 증권사로 다시 나간다"
    )


@pytest.mark.parametrize("sent_status", ["executing", "submitted", "unconfirmed", "filled", "failed"])
def test_cancel_does_not_touch_already_sent_queue_rows(client, db_session, sent_status):
    """이미 나갔거나 끝난 행은 건드리지 않는다 — 서버는 증권사 결과를 모른다(§178)."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _queue_row(db_session, order_number, sent_status)

    assert client.post(
        "/api/order/cancel", json={"order_number": order_number}
    ).status_code == 200

    assert _queue_status(db_session, order_number) == sent_status


def test_cancel_without_queue_row_still_cancels_and_refunds(client, db_session):
    """큐 행이 없어도 취소·환불은 종전 그대로다 — 부수효과가 아니다."""
    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=3))
    order_number = buy_resp.json()["order_number"]

    assert client.post(
        "/api/order/cancel", json={"order_number": order_number}
    ).status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before
    order = db_session.query(Order).filter_by(order_number=order_number).first()
    assert order.status == "CANCELLED"


# ── 규칙 자체(순수) ──────────────────────────────────────────────

# ─────────────────────────────────────────────────────────
# 정정한 주문이 재기동 때 **정정 전 값**으로 증권사에 나간다
#   (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴‴ᵃ¹)
#
# `/api/order/modify` 는 `Order` 의 가격·수량만 바꾸고 큐 행은 주문 시점의 값
# 그대로 둔다. 증권사로 나가는 것은 큐 행이고, `_recover_pending_orders` 가
# 재기동 때 그 행을 그대로 다시 보낸다.
# ─────────────────────────────────────────────────────────

def _queue_values(db_session, order_number: str):
    from app.models.models import OrderQueue

    db_session.expire_all()
    row = db_session.query(OrderQueue).filter_by(order_number=order_number).first()
    if row is None:
        return None
    return (row.order_price, row.order_quantity, row.status)


def test_modify_updates_unsent_queue_row(client, db_session):
    """아직 안 나간(`pending`) 주문은 정정한 값이 큐 행에도 반영된다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _queue_row(db_session, order_number, "pending", order_price=2_000.0, order_quantity=10)

    assert client.post(
        "/api/order/modify",
        json={"order_number": order_number, "new_price": 1_500.0, "new_quantity": 4},
    ).status_code == 200

    assert _queue_values(db_session, order_number) == (1_500.0, 4, "pending"), (
        "정정한 주문이 큐에 옛 값으로 남아 재기동 때 그 값으로 증권사에 나간다"
    )


@pytest.mark.parametrize(
    "sent_status", ["executing", "submitted", "unconfirmed", "filled", "failed", "cancelled"]
)
def test_modify_does_not_touch_already_sent_queue_rows(client, db_session, sent_status):
    """이미 나갔거나 끝난 행은 건드리지 않는다 — 보낸 적 없는 가격을 적으면 안 된다(§178)."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _queue_row(db_session, order_number, sent_status, order_price=2_000.0, order_quantity=10)

    assert client.post(
        "/api/order/modify",
        json={"order_number": order_number, "new_price": 1_500.0, "new_quantity": 10},
    ).status_code == 200

    assert _queue_values(db_session, order_number) == (2_000.0, 10, sent_status)


def test_modify_without_queue_row_behaves_exactly_as_before(client, db_session):
    """큐 행이 없어도 정정·잔고 조정은 종전 그대로다 — 부수효과가 아니다."""
    db_session.expire_all()
    before = db_session.query(Account).filter_by(user_id=1).first().cash_balance

    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]

    assert client.post(
        "/api/order/modify",
        json={"order_number": order_number, "new_price": 1_000.0, "new_quantity": 10},
    ).status_code == 200

    db_session.expire_all()
    after = db_session.query(Account).filter_by(user_id=1).first().cash_balance
    assert after == before - 10_000.0, "20,000원 차감 뒤 10,000원 환급"
    order = db_session.query(Order).filter_by(order_number=order_number).first()
    assert (order.order_price, order.order_quantity) == (1_000.0, 10)


def test_modify_queue_row_of_another_order_is_untouched(client, db_session):
    """정정한 주문의 큐 행만 고친다 — 옆 주문의 행은 한 칸도 안 바뀐다."""
    a = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=5)).json()
    b = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=5)).json()
    _queue_row(db_session, a["order_number"], "pending", order_price=2_000.0, order_quantity=5)
    _queue_row(db_session, b["order_number"], "pending", order_price=2_000.0, order_quantity=5)

    assert client.post(
        "/api/order/modify",
        json={"order_number": a["order_number"], "new_price": 1_200.0, "new_quantity": 3},
    ).status_code == 200

    assert _queue_values(db_session, a["order_number"]) == (1_200.0, 3, "pending")
    assert _queue_values(db_session, b["order_number"]) == (2_000.0, 5, "pending")


def test_rejected_modify_leaves_queue_row_alone(client, db_session):
    """거절된 정정은 큐 행도 그대로다 — 안 일어난 정정이 증권사로 나가면 안 된다."""
    buy_resp = client.post("/api/order/buy", json=_buy_payload(price=2_000.0, quantity=10))
    order_number = buy_resp.json()["order_number"]
    _mark_partial_fill(db_session, order_number, 6)

    # 이미 6주 체결 → 4주로 깎는 정정은 400 (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴‴′)
    assert client.post(
        "/api/order/modify",
        json={"order_number": order_number, "new_price": 1_500.0, "new_quantity": 4},
    ).status_code == 400

    assert _queue_values(db_session, order_number) == (2_000.0, 10, "pending")


# ── 규칙 자체(순수) ──────────────────────────────────────────────

def test_queue_values_after_modify_rule():
    from app.services.order_queue_sync import queue_values_after_modify

    assert queue_values_after_modify("pending", 1_500.0, 4) == {
        "order_price": 1_500.0, "order_quantity": 4,
    }
    assert queue_values_after_modify(" PENDING ", 1_500.0, 4) is not None, (
        "공백·대문자도 같은 상태다(취소와 같은 자)"
    )
    for sent in ("executing", "submitted", "unconfirmed", "filled", "failed", "cancelled"):
        assert queue_values_after_modify(sent, 1_500.0, 4) is None, sent
    assert queue_values_after_modify(None, 1_500.0, 4) is None, "못 재면 손대지 않는다"
    assert queue_values_after_modify(3, 1_500.0, 4) is None

    # 못 쓸 값은 적지 않는다 — 재기동 때 0주·0원 주문이 나가면 안 된다.
    assert queue_values_after_modify("pending", 0, 4) is None
    assert queue_values_after_modify("pending", -1.0, 4) is None
    assert queue_values_after_modify("pending", 1_500.0, 0) is None
    assert queue_values_after_modify("pending", 1_500.0, -3) is None
    assert queue_values_after_modify("pending", "1500", 4) is None
    assert queue_values_after_modify("pending", 1_500.0, 4.5) is None, (
        "`OrderQueue.order_quantity` 는 Integer 다"
    )
    assert queue_values_after_modify("pending", True, 4) is None, "bool 은 수가 아니다"
    assert queue_values_after_modify("pending", 1_500.0, True) is None

    assert queue_values_after_modify("pending", 1_500, 4) == {
        "order_price": 1_500.0, "order_quantity": 4,
    }, "정수 가격도 받는다(칸은 Float 다)"


def test_queue_status_after_cancel_rule():
    from app.services.order_queue_sync import queue_status_after_cancel

    assert queue_status_after_cancel("pending") == "cancelled"
    assert queue_status_after_cancel(" PENDING ") == "cancelled", "공백·대문자도 같은 상태다"
    for sent in ("executing", "submitted", "unconfirmed", "filled", "failed", "cancelled"):
        assert queue_status_after_cancel(sent) is None, sent
    assert queue_status_after_cancel(None) is None, "못 재면 손대지 않는다"
    assert queue_status_after_cancel(3) is None
