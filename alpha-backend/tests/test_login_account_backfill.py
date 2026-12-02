"""로그인한 고객에게 **계좌 행 한 개**가 반드시 있는가 (2026-09-24 · 조각 `ᵈʳᵛ-h⁴ᵐ³²`).

★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★

앞 조각(`ᵈʳᵛ-h⁴ᵐ³`)은 `Account` 를 만드는 자리를 **둘**(`auth_service.register()` ·
`trial.py:411`)로 세고 소셜 가입 한 갈래를 메웠다. 그런데 `git grep 'User('` 로 다시
세니 `User` 를 짓는 자리는 **아홉**이고, 그중 **다섯**이 계좌를 한 줄도 안 만든다 ::

    services/gnuboard_sso.py:106      홈페이지(그누보드) 회원 자동 발급
    api/routes/sso.py:112             /api/sso/gnuboard-login
    api/routes/gnuboard_ingest.py:59  홈페이지 가입 동기
    api/routes/admin_members.py:444   회원 이관 배치
    api/routes/admin_payment.py:99    결제 등록 시 신규 회원

맨 위가 특히 아프다 — `auth_service.login_user()` 의 SSO 폴백이 부르는 자리이고,
그 주석이 「홈페이지 가입 = 프로그램 로그인 (원웨이 계정 통합)」이라고 적어 두었다.
즉 **홈페이지로 가입한 고객은 계좌 없이 로그인에 성공해 왔다.** 그 고객이 만나던
것은 소셜 고객과 같다 ::

    POST /api/orders  → `order.py:57` 의 `account.cash_balance` 가 `account is None`
                        이라 **AttributeError**. 마지막 한 벌은 `OperationalError`
                        만 받으므로(`db_outage_text.py`) **500 · 평문
                        `Internal Server Error`** 가 그대로 나갔다.

여기서는 그 «반드시 있는가» 만 잰다 — 인메모리 SQLite 에 **계좌 없는 User** 를
그대로 심고 로그인시킨다.
"""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import User, Account, Order, Holding
from app.core.security import get_password_hash
from app.schemas.schemas import UserLogin
from app.services.auth_service import login_user
from app.services.account_provision import SEED_CASH


@pytest.fixture()
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()


def _accountless_user(db, username="homepage_member", password="correct_pw"):
    """계좌 행 **없이** 만들어진 고객 — 위 다섯 자리가 내놓는 그 꼴이다."""
    user = User(
        username=username,
        email=f"{username}@homepage.local",
        full_name="홈페이지 회원",
        hashed_password=get_password_hash(password),
        is_active=True,
        is_admin=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    assert db.query(Account).filter(Account.user_id == user.id).first() is None
    return user


def test_accountless_customer_gets_account_on_login(db):
    """계좌 없이 만들어진 고객이 로그인하면 계좌 행이 생긴다."""
    user = _accountless_user(db)

    login_user(db, UserLogin(username="homepage_member", password="correct_pw"))

    account = db.query(Account).filter(Account.user_id == user.id).first()
    assert account is not None, "로그인했는데 계좌 행이 없다 — /api/orders 가 500 으로 터진다"
    assert account.cash_balance == SEED_CASH
    assert account.account_number and account.account_number.isdigit()


def test_login_does_not_touch_an_existing_account(db):
    """★이미 있으면 한 칸도 안 건드린다★ 굴린 돈이 로그인마다 시드로 돌아가면 안 된다."""
    user = _accountless_user(db, username="oldtimer")
    db.add(Account(
        user_id=user.id,
        account_number="000111222333",
        total_assets=4_321_000,
        cash_balance=1_234_000,
        invested_amount=3_087_000,
        total_profit=0,
        total_profit_rate=0,
        daily_profit=0,
        daily_profit_rate=0,
    ))
    db.commit()

    login_user(db, UserLogin(username="oldtimer", password="correct_pw"))

    rows = db.query(Account).filter(Account.user_id == user.id).all()
    assert len(rows) == 1, "로그인이 계좌를 하나 더 만들었다"
    assert rows[0].cash_balance == 1_234_000
    assert rows[0].account_number == "000111222333"


def _zero_account(db, user, number="999888777666"):
    """`d5d0659f8` 전에 홈페이지 무료체험이 열던 그 계좌 — 전 칸이 0 이다."""
    account = Account(
        user_id=user.id,
        account_number=number,
        total_assets=0,
        cash_balance=0,
        invested_amount=0,
        total_profit=0,
        total_profit_rate=0,
        daily_profit=0,
        daily_profit_rate=0,
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return account


def test_zero_seed_trial_account_is_topped_up_on_login(db):
    """★열릴 때부터 0원이었고 거래된 적 없는 계좌는 로그인할 때 메운다★

    `d5d0659f8` 은 «여는 자리» 만 고쳤다 — 그전에 홈페이지로 무료체험을 신청한
    고객은 7일 동안 모의 매수가 전부 「잔고가 부족합니다」로 막혔다
    (BACKLOG `ᵈʳᵛ-h⁴ᵐ³³¹` ⑴). 입금·충전 라우트가 0곳이라 스스로는 못 벗어난다.
    """
    user = _accountless_user(db, username="trialuser")
    _zero_account(db, user)

    login_user(db, UserLogin(username="trialuser", password="correct_pw"))

    account = db.query(Account).filter(Account.user_id == user.id).first()
    assert account.cash_balance == SEED_CASH, "0원 계좌가 그대로다 — 체험할 것이 없다"
    assert account.total_assets == SEED_CASH
    assert account.account_number == "999888777666", "계좌번호를 바꿨다"


def test_zero_balance_after_trading_is_not_topped_up(db):
    """★모의로 굴리다 0원이 된 고객에게는 한 푼도 넣지 않는다★

    가르는 증거는 `Order` 행이다 — `cash_balance` 를 줄이는 자리는 `order.py`
    뿐이고 그 세 자리가 전부 `Order` 행과 한 트랜잭션이며, `Order` 를 지우는
    코드는 0곳이다(`_repair_untouched_zero_account` 머리말의 실측).
    """
    user = _accountless_user(db, username="spentall")
    _zero_account(db, user, number="111222333444")
    db.add(Order(
        user_id=user.id,
        order_number="A0001",
        stock_code="005930",
        stock_name="삼성전자",
        order_type="BUY",
        order_price=70_000,
        order_quantity=142,
        status="EXECUTED",
    ))
    db.commit()

    login_user(db, UserLogin(username="spentall", password="correct_pw"))

    account = db.query(Account).filter(Account.user_id == user.id).first()
    assert account.cash_balance == 0, "굴려서 0원이 된 계좌에 로그인이 돈을 넣었다"


def test_zero_cash_with_holdings_is_not_topped_up(db):
    """보유가 남아 있으면 «거래한 계좌» 다 — 주문 이력이 어떻든 안 넣는다."""
    user = _accountless_user(db, username="allin")
    account = _zero_account(db, user, number="555666777888")
    db.add(Holding(
        account_id=account.id,
        stock_code="005930",
        stock_name="삼성전자",
        quantity=10,
        avg_price=70_000,
    ))
    db.commit()

    login_user(db, UserLogin(username="allin", password="correct_pw"))

    got = db.query(Account).filter(Account.user_id == user.id).first()
    assert got.cash_balance == 0, "보유가 있는 계좌에 로그인이 돈을 넣었다"


def test_partially_spent_account_is_not_topped_up(db):
    """시드로 열린 계좌(총자산 1,000만)는 현금이 0 이어도 안 건드린다."""
    user = _accountless_user(db, username="seeded")
    db.add(Account(
        user_id=user.id,
        account_number="777777777777",
        total_assets=SEED_CASH,
        cash_balance=0,
        invested_amount=0,
        total_profit=0,
        total_profit_rate=0,
        daily_profit=0,
        daily_profit_rate=0,
    ))
    db.commit()

    login_user(db, UserLogin(username="seeded", password="correct_pw"))

    account = db.query(Account).filter(Account.user_id == user.id).first()
    assert account.cash_balance == 0, "시드로 열린 계좌의 현금을 로그인이 되돌렸다"


def test_failed_login_does_not_create_an_account(db):
    """★로그인에 실패한 회에는 안 만든다★ 아이디만 아는 사람이 계좌를 열 수 없다."""
    from fastapi import HTTPException

    user = _accountless_user(db, username="victim")

    with pytest.raises(HTTPException) as exc:
        login_user(db, UserLogin(username="victim", password="wrong_pw"))
    assert exc.value.status_code == 401

    assert db.query(Account).filter(Account.user_id == user.id).first() is None


def test_inactive_customer_gets_no_account(db):
    """막힌 계정은 로그인 자체가 403 이라 계좌도 안 생긴다."""
    from fastapi import HTTPException

    user = _accountless_user(db, username="blocked")
    user.is_active = False
    db.commit()

    with pytest.raises(HTTPException) as exc:
        login_user(db, UserLogin(username="blocked", password="correct_pw"))
    assert exc.value.status_code == 403

    assert db.query(Account).filter(Account.user_id == user.id).first() is None
