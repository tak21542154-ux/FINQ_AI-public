"""통합 포트폴리오의 금액이 ⟪실제로 있는 자리⟫ 에서 오는가 (2026-10-08).

★이 시험이 지키는 결함★ `portfolio_aggregator.build_user_portfolio` 는 인스턴스의
평가금액·가용현금을 `getattr(inst, "total_asset", 0)`·`getattr(inst,
"available_cash", 0)` 로 물었다 — **그 두 칸은 `TradingInstance` 에 없다.** 그래서
기본값 0 이 늘 돌아왔고 모든 고객의 「총평가」가 언제나 0원이었다.
(같은 함수의 `is_running` 이 같은 사유로 늘 False 였다 — `9442d5ee9`.)
"""
from __future__ import annotations

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import TradingInstance, User
from app.models.paper_account import PaperAccountState
from app.services.portfolio_aggregator import build_user_portfolio
from app.services.portfolio_mock_valuation import (
    PAPER_MARKET_BY_ASSET_CLASS,
    REASON_LIVE,
    REASON_NOT_OPENED,
    REASON_SHARED,
    REASON_UNPRICED,
    amounts_from_paper_state,
    paper_market_for,
)


# ── 순수 — 현재가 없이 단정할 수 있는 것만 단정한다 ──────────────────────────

def test_market_mapping_only_stock_is_renamed():
    """`stock` 만 이름이 다르다 — 나머지 넷은 같은 글자다."""
    assert paper_market_for("stock") == "kr_stock"
    for ac in ("us_stock", "crypto", "spot", "futures"):
        assert paper_market_for(ac) == ac


def test_market_mapping_is_case_insensitive_and_refuses_unknown():
    """모르는 자산군을 조용히 국내주식으로 떨어뜨리면 달러 계좌가 원화로 섞인다."""
    assert paper_market_for("US_STOCK") == "us_stock"
    assert paper_market_for("bond") is None
    assert paper_market_for("") is None
    assert paper_market_for(None) is None


def test_mapping_covers_every_asset_class_the_aggregator_knows():
    from app.services.portfolio_aggregator import ASSET_CLASSES
    assert set(ASSET_CLASSES) == set(PAPER_MARKET_BY_ASSET_CLASS)


def test_empty_state_means_account_not_opened():
    """계좌가 아직 없는 회를 「현금 0원」 으로 읽지 않는다 — `None` 이다."""
    assert amounts_from_paper_state(None) is None
    assert amounts_from_paper_state({}) is None
    assert amounts_from_paper_state("nope") is None
    assert amounts_from_paper_state([1, 2]) is None


def test_cash_is_exact_without_any_price():
    """`cash` 는 시세가 필요 없는 정확한 값이다."""
    a = amounts_from_paper_state({"cash": 9_876_543.0, "holdings": {}})
    assert a == {
        "cash": 9_876_543.0,
        "stock_value": 0.0,
        "holdings_count": 0,
        "valued": True,
    }


def test_holdings_make_stock_value_unknown_not_zero():
    """★보유가 있으면 평가금액을 0 으로 대신 적지 않는다★ — 그것이 이 결함이었다."""
    a = amounts_from_paper_state(
        {"cash": 1_000.0, "holdings": {"005930": {"qty": 10, "avg_price": 70_000}}}
    )
    assert a["cash"] == 1_000.0
    assert a["stock_value"] is None
    assert a["valued"] is False
    assert a["holdings_count"] == 1


def test_unreadable_cash_is_not_read_as_zero():
    """꼴을 모르는 값을 0 으로 읽으면 또 같은 거짓말이 된다."""
    assert amounts_from_paper_state({"cash": "열만원", "holdings": {}}) is None


def test_missing_cash_key_is_zero_cash_but_account_exists():
    """갓 연 계좌(상태는 있고 `cash` 칸만 없는 회)는 0원이 맞다."""
    a = amounts_from_paper_state({"holdings": {}, "seed_cash": 0})
    assert a is not None and a["cash"] == 0.0 and a["valued"] is True


def test_holdings_as_list_is_counted_too():
    a = amounts_from_paper_state({"cash": 5.0, "holdings": [{"code": "A"}]})
    assert a["valued"] is False and a["holdings_count"] == 1


# ── 배선 — 집계가 실제로 그 값을 쓴다 ────────────────────────────────────────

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


def test_mock_cash_reaches_the_screen(db, monkeypatch):
    """★종전 0원★ 모의계좌의 실제 예수금이 「총평가」에 선다."""
    monkeypatch.setenv("FX_USD_KRW", "1400")
    u = _user(db)
    _inst(db, u, "stock")
    _paper(db, u, "kr_stock", {"cash": 10_000_000.0, "holdings": {}})

    snap = build_user_portfolio(db, u)
    assert snap["summary"]["cash_krw"] == 10_000_000.0
    assert snap["summary"]["total_krw"] == 10_000_000.0
    assert snap["summary"]["valuation_complete"] is True
    assert snap["summary"]["notice"] == ""
    assert snap["by_asset_class"]["stock"]["cash_krw"] == 10_000_000.0

    row = snap["instances"][0]
    assert row["valuation_available"] is True
    assert row["raw_cash"] == 10_000_000.0
    assert row["is_running"] is True


def test_usd_mock_account_is_converted_once(db, monkeypatch):
    """달러 모의계좌는 환산되어 들어온다 — 원화와 섞이지 않는다."""
    monkeypatch.setenv("FX_USD_KRW", "1400")
    u = _user(db)
    _inst(db, u, "us_stock")
    _paper(db, u, "us_stock", {"cash": 7_000.0, "holdings": {}})

    snap = build_user_portfolio(db, u)
    assert snap["summary"]["cash_krw"] == 9_800_000.0
    assert snap["instances"][0]["currency"] == "USD"
    assert snap["instances"][0]["raw_cash"] == 7_000.0


def test_two_mock_instances_in_one_class_do_not_double_count(db, monkeypatch):
    """★모의계좌는 자산군별 1개다★ 인스턴스마다 더하면 총자산이 두 배가 된다."""
    monkeypatch.setenv("FX_USD_KRW", "1400")
    u = _user(db)
    _inst(db, u, "stock", name="A")
    _inst(db, u, "stock", name="B")
    _paper(db, u, "kr_stock", {"cash": 10_000_000.0, "holdings": {}})

    snap = build_user_portfolio(db, u)
    assert snap["summary"]["cash_krw"] == 10_000_000.0
    # 쪼갤 근거가 없으므로 계좌별로는 ⟪모른다⟫ 고 말한다.
    for row in snap["instances"]:
        assert row["valuation_available"] is False
        assert row["valuation_reason"] == REASON_SHARED
    assert snap["summary"]["unvalued_instances"] == 2
    assert snap["summary"]["valuation_complete"] is False
    assert "2개 계좌" in snap["summary"]["notice"]


def test_live_account_says_it_needs_the_broker(db):
    """실계좌 금액은 증권사 조회가 필요하다 — 0원으로 그리지 않는다."""
    u = _user(db)
    _inst(db, u, "stock", is_mock=False)

    snap = build_user_portfolio(db, u)
    row = snap["instances"][0]
    assert row["valuation_available"] is False
    assert row["valuation_reason"] == REASON_LIVE
    assert snap["summary"]["total_krw"] == 0.0
    assert snap["summary"]["valuation_complete"] is False
    assert snap["summary"]["notice"]


def test_mock_instance_without_a_paper_account_says_not_opened(db):
    u = _user(db)
    _inst(db, u, "crypto")

    snap = build_user_portfolio(db, u)
    assert snap["instances"][0]["valuation_reason"] == REASON_NOT_OPENED
    assert snap["summary"]["total_krw"] == 0.0


def test_holdings_leave_stock_value_blank_but_keep_cash(db, monkeypatch):
    """보유가 있으면 평가금액만 비우고 ★현금은 그대로 적는다★."""
    monkeypatch.setenv("FX_USD_KRW", "1400")
    u = _user(db)
    _inst(db, u, "stock")
    _paper(db, u, "kr_stock",
           {"cash": 3_000_000.0,
            "holdings": {"005930": {"code": "005930", "qty": 10, "avg_price": 70_000}}})

    snap = build_user_portfolio(db, u)
    assert snap["summary"]["cash_krw"] == 3_000_000.0
    assert snap["summary"]["asset_krw"] == 0.0
    assert snap["summary"]["unvalued_asset_classes"] == ["stock"]
    assert snap["instances"][0]["valuation_reason"] == REASON_UNPRICED
    assert snap["instances"][0]["valuation_available"] is False


def test_reading_the_portfolio_never_opens_a_paper_account(db):
    """★조회가 계좌를 열면 「안 열었다」와 「열어서 본전」이 구별되지 않는다★
    `paper_trading_service.load_account` 는 없는 행을 만든다 — 이 길은 읽기만 한다."""
    u = _user(db)
    for ac in ("stock", "us_stock", "crypto", "spot", "futures"):
        _inst(db, u, ac, name=ac)
    db.commit()

    build_user_portfolio(db, u)
    assert db.query(PaperAccountState).count() == 0


def test_no_instances_is_not_called_complete(db):
    """계좌가 0개인 고객의 0원은 ⟪아직 없다⟫ 다 — 「다 읽었다」로 말하지 않는다."""
    u = _user(db)
    snap = build_user_portfolio(db, u)
    assert snap["summary"]["total_krw"] == 0.0
    assert snap["summary"]["instance_count"] == 0
    assert snap["summary"]["valuation_complete"] is False
    assert snap["summary"]["notice"] == ""


def test_the_absent_columns_are_still_absent(db):
    """★이 결함이 되살아나면 여기서 빨강이 된다★ `TradingInstance` 에
    `total_asset`·`available_cash`·`is_running` 칸이 생기면 이 집계를
    다시 읽어야 한다(그때는 이 시험을 고치는 것이 맞다)."""
    cols = set(TradingInstance.__table__.columns.keys())
    assert "total_asset" not in cols
    assert "available_cash" not in cols
    assert "is_running" not in cols
