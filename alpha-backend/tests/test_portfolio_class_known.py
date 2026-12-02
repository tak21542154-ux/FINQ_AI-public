"""자산군 줄의 금액이 ⟪단정한 값인가⟫ 를 집계가 말해 주는가 (2026-10-08).

★이 시험이 지키는 결함★ `build_user_portfolio` 가 자산군 금액을 더하는 자리는
**모의계좌 상태(`PaperAccountState`)뿐**이다. 그래서
  ⑴ 그 자산군에 **실계좌만** 있는 고객 → `asset_krw`·`cash_krw` 가 둘 다 0 으로 남고
  ⑵ 보유 종목 **현재가를 못 가져온** 자산군 → `asset_krw` 가 0 으로 남는다.
두 회 모두 폰 「자산군별 비중」 과 텔레그램 `/잔고` 는 「0 (0.0%)」·「현금 0」 을
**확정된 수**로 적었다. 그 0 은 「없다」가 아니라 「못 읽었다」다(§178).
"""
from __future__ import annotations

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import TradingInstance, User
from app.models.paper_account import PaperAccountState
from app.services.portfolio_aggregator import ASSET_CLASSES, build_user_portfolio


@pytest.fixture()
def db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    s = sessionmaker(autocommit=False, autoflush=False, bind=engine)()
    yield s
    s.close()
    engine.dispose()


def _user(db, uid: int = 1) -> User:
    u = User(id=uid, username=f"u{uid}", email=f"u{uid}@t.local", hashed_password="x")
    db.add(u)
    db.flush()
    return u


def _inst(db, user, ac="stock", is_mock=True, status="running", name="A"):
    i = TradingInstance(
        user_id=user.id, name=name, broker_type="kiwoom",
        asset_class=ac, is_mock=is_mock, status=status,
        account_no=f"{name}-0001",
    )
    db.add(i)
    db.flush()
    return i


def _paper(db, user, market, state):
    db.add(PaperAccountState(user_id=user.id, market=market, state=state))
    db.flush()


def test_every_class_carries_both_flags(db):
    """다섯 자산군 전부 두 칸을 싣는다 — 화면이 `undefined` 를 만나지 않는다."""
    u = _user(db)
    snap = build_user_portfolio(db, u)
    for c in ASSET_CLASSES:
        v = snap["by_asset_class"][c]
        assert v["asset_known"] is False
        assert v["cash_known"] is False


def test_live_only_class_says_it_did_not_read_the_amount(db):
    """★이 결함의 가장 흔한 꼴★ 실계좌만 있는 자산군은 금액을 더하는 코드가 0줄이다.

    종전에는 그 0 이 「0 (0.0%) · 현금 0」 으로 나가, 5천만원이 든 실계좌 고객이
    **비중 0.0% 와 빈 막대**를 확정된 수로 읽었다.
    """
    u = _user(db)
    _inst(db, u, "stock", is_mock=False)

    v = build_user_portfolio(db, u)["by_asset_class"]["stock"]
    assert v["count"] == 1 and v["running"] == 1    # 계좌가 ⟪있다⟫ 는 사실은 그대로다
    assert v["asset_krw"] == 0.0 and v["cash_krw"] == 0.0
    assert v["asset_known"] is False                # ⟹ 그 0 을 금액으로 적지 않는다
    assert v["cash_known"] is False


def test_unpriced_holdings_keep_cash_but_not_valuation(db, monkeypatch):
    """보유 종목 현재가를 못 가져온 자산군 — 현금은 확정, 평가금액은 모른다."""
    monkeypatch.setenv("FX_USD_KRW", "1400")
    u = _user(db)
    _inst(db, u, "stock")
    _paper(db, u, "kr_stock", {
        "cash": 5_000_000.0,
        "holdings": {"005930": {"qty": 10, "avg_price": 70_000}},
    })

    snap = build_user_portfolio(db, u)
    v = snap["by_asset_class"]["stock"]
    assert v["cash_krw"] == 5_000_000.0 and v["cash_known"] is True
    assert v["asset_krw"] == 0.0 and v["asset_known"] is False
    assert snap["summary"]["unvalued_asset_classes"] == ["stock"]


def test_fully_read_class_is_marked_known(db, monkeypatch):
    """보유 0종목인 회의 평가금액 0 은 ⟪확정⟫ 이다 — 침묵시키지 않는다."""
    monkeypatch.setenv("FX_USD_KRW", "1400")
    u = _user(db)
    _inst(db, u, "stock")
    _paper(db, u, "kr_stock", {"cash": 10_000_000.0, "holdings": {}})

    v = build_user_portfolio(db, u)["by_asset_class"]["stock"]
    assert v["asset_known"] is True and v["cash_known"] is True
    assert v["cash_krw"] == 10_000_000.0


def test_not_opened_mock_account_is_not_zero_cash(db):
    """아직 모의계좌를 열지 않은 자산군을 「현금 0원」 으로 단정하지 않는다."""
    u = _user(db)
    _inst(db, u, "crypto")

    v = build_user_portfolio(db, u)["by_asset_class"]["crypto"]
    assert v["count"] == 1
    assert v["cash_known"] is False and v["asset_known"] is False


def test_telegram_balance_does_not_print_zero_percent_for_unread_class(db):
    """★같은 집계를 읽는 텔레그램 `/잔고` 도 같은 줄을 적고 있었다★"""
    from app.services.telegram_chatbot import handle_command

    u = _user(db)
    _inst(db, u, "stock", is_mock=False)

    msg = handle_command(db, u, "/잔고")
    assert "평가 미확인" in msg
    assert "0 (0.0%)" not in msg


def test_telegram_balance_still_prints_the_number_when_it_is_known(db, monkeypatch):
    """단정한 자산군의 글자는 종전과 한 글자도 같다."""
    from app.services.telegram_chatbot import handle_command

    monkeypatch.setenv("FX_USD_KRW", "1400")
    u = _user(db)
    _inst(db, u, "stock")
    _paper(db, u, "kr_stock", {"cash": 10_000_000.0, "holdings": {}})

    msg = handle_command(db, u, "/잔고")
    assert "평가 미확인" not in msg
