"""오늘 손익률이 ⟪낸 값인가⟫ 를 집계가 말해 주는가 (2026-10-08).

★이 시험이 지키는 결함★ `build_user_portfolio` 의 `today_pnl_pct` 는
`realized_today_krw / total_asset * 100` 인데, `total_asset` 이 늘어나는 자리는
`if amounts["valued"]` 한 곳뿐이고 그 갈래의 `stock_value` 는 **언제나 `0.0`**
이다(`amounts_from_paper_state` 는 보유 0종목인 회에만 `valued=True` 로 두고
그때 `stock_value=0.0` 이다). ⟹ `total_asset` 은 **어느 고객에게도 0 보다
커지지 않고** 비율은 **언제나 `0.00%`** 였다. 그 0 이 폰 「통합 포트폴리오」·
텔레그램 `/잔고`·`/수익`·AI 컨텍스트에 **확정된 수**로 나가, 오늘 50만원을 번
고객이 「▲ 500,000 (+0.00%)」 를 읽었다. 그 0 은 「안 벌었다」가 아니라
「비율을 낼 분모가 없다」다(§178).
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import ScheduledStrategy, TradingInstance, User
from app.models.paper_account import PaperAccountState
from app.services.portfolio_aggregator import build_user_portfolio
from app.services.portfolio_pnl_text import (
    PNL_PCT_UNKNOWN_TEXT,
    today_pnl_pct_text,
)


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


def _inst(db, user, ac="stock", is_mock=True, name="A") -> TradingInstance:
    i = TradingInstance(
        user_id=user.id, name=name, broker_type="kiwoom",
        asset_class=ac, is_mock=is_mock, status="running",
        account_no=f"{name}-0001",
    )
    db.add(i)
    db.flush()
    return i


def _exited_today(db, user, inst, pnl: float, ac="stock"):
    """오늘 청산된 예약매매 한 건 — `today_pnl_krw` 의 유일한 출처다."""
    now = datetime.now(timezone.utc)
    db.add(
        ScheduledStrategy(
            user_id=user.id, instance_id=inst.id, asset_class=ac,
            symbol="005930", status="exited", realized_pnl=pnl,
            exit_filled_at=now, expires_at=now + timedelta(days=1),
            user_consent_at=now, user_consent_ip="127.0.0.1",
            user_consent_text="t",
        )
    )
    db.flush()


def _paper(db, user, market, state):
    db.add(PaperAccountState(user_id=user.id, market=market, state=state))
    db.flush()


# ── 집계가 칸을 싣는가 ──────────────────────────────────────────────────────

def test_summary_always_carries_the_flag(db):
    """계좌가 0개인 고객도 칸을 싣는다 — 화면이 `undefined` 를 만나지 않는다."""
    snap = build_user_portfolio(db, _user(db))
    assert "today_pnl_pct_known" in snap["summary"]
    assert snap["summary"]["today_pnl_pct_known"] is False


def test_live_only_customer_earned_money_but_rate_is_not_known(db):
    """★이 결함 자체다★ 실계좌 고객이 오늘 50만원을 벌었는데 비율은 못 낸다."""
    u = _user(db)
    inst = _inst(db, u, is_mock=False)
    _exited_today(db, u, inst, 500_000.0)

    s = build_user_portfolio(db, u)["summary"]
    assert s["today_pnl_krw"] == 500_000.0      # 금액은 확정이다 — 안 건드린다
    assert s["today_pnl_pct_known"] is False    # 비율은 못 냈다
    assert today_pnl_pct_text(s["today_pnl_pct"], s["today_pnl_pct_known"]) == (
        PNL_PCT_UNKNOWN_TEXT
    )


def test_mock_cash_only_customer_rate_is_not_known(db):
    """보유 0종목(현금 5천만원) 고객 — 평가금액 합이 0 이라 분모가 없다."""
    u = _user(db)
    inst = _inst(db, u, is_mock=True)
    _paper(db, u, "kr_stock", {"cash": 50_000_000.0, "holdings": {}})
    _exited_today(db, u, inst, 500_000.0)

    s = build_user_portfolio(db, u)["summary"]
    assert s["cash_krw"] == 50_000_000.0        # 현금은 확정이다
    assert s["today_pnl_krw"] == 500_000.0
    assert s["today_pnl_pct_known"] is False


def test_mock_with_holdings_rate_is_not_known(db):
    """보유 2종목 — 현재가를 못 가져와 평가금액을 비웠으니 분모도 없다."""
    u = _user(db)
    inst = _inst(db, u, is_mock=True)
    _paper(db, u, "kr_stock", {
        "cash": 10_000_000.0,
        "holdings": {"005930": {"qty": 10}, "000660": {"qty": 5}},
    })
    _exited_today(db, u, inst, 500_000.0)

    s = build_user_portfolio(db, u)["summary"]
    assert s["today_pnl_pct_known"] is False


def test_zero_pnl_customer_is_also_honest(db):
    """★오늘 0원인 고객도 「0.00%」 를 확정하지 않는다★ 분모가 없는 것은 같다."""
    u = _user(db)
    _inst(db, u, is_mock=False)
    s = build_user_portfolio(db, u)["summary"]
    assert s["today_pnl_krw"] == 0.0
    assert s["today_pnl_pct_known"] is False


def test_amount_and_count_fields_did_not_change(db):
    """★이 조각이 금액·건수를 한 글자도 바꾸지 않았다★ 바뀐 것은 비율의 ⟪꼬리표⟫ 뿐이다."""
    u = _user(db)
    inst = _inst(db, u, is_mock=False)
    _exited_today(db, u, inst, 500_000.0)
    snap = build_user_portfolio(db, u)
    assert snap["summary"]["today_pnl_krw"] == 500_000.0
    assert snap["summary"]["today_pnl_pct"] == 0.0   # 수는 그대로 간다(호환)
    assert snap["scheduled"]["exited_today"] == 1
    assert snap["scheduled"]["realized_pnl_krw_today"] == 500_000.0


# ── 글자 한 벌 ──────────────────────────────────────────────────────────────

def test_text_says_nothing_numeric_when_not_known():
    assert today_pnl_pct_text(0.0, False) == PNL_PCT_UNKNOWN_TEXT
    assert today_pnl_pct_text(12.34, False) == PNL_PCT_UNKNOWN_TEXT


def test_text_is_unchanged_when_known():
    """낸 회의 글자는 종전과 ★한 글자도★ 같다."""
    assert today_pnl_pct_text(1.0, True) == "(+1.00%)"
    assert today_pnl_pct_text(-2.5, True) == "(-2.50%)"
    assert today_pnl_pct_text(0.0, True) == "(+0.00%)"


def test_old_caller_without_the_field_is_unchanged():
    """★모르면 침묵한다★ 칸을 모르는 호출부(`None`)는 종전 글자다(§178)."""
    assert today_pnl_pct_text(1.0, None) == "(+1.00%)"


def test_unparseable_value_is_not_read_as_zero():
    assert today_pnl_pct_text("x", True) == PNL_PCT_UNKNOWN_TEXT  # type: ignore[arg-type]


def test_text_never_offers_an_upgrade_or_promises_returns():
    """컴플라이언스 — 수익보장·권유 어휘가 0글자인 것을 못 박는다."""
    for banned in ("보장", "수익률 상승", "자동매매", "추천", "업그레이드", "올려"):
        assert banned not in PNL_PCT_UNKNOWN_TEXT
