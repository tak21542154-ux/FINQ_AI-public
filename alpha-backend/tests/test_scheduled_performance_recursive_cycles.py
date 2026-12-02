"""폰 「예약매매」 탭 '전략 성과' 카드가 **재무장된 사이클도** 세는지.

배경(2026-09-19): `GET /api/strategies/scheduled/performance` 는 그 카드의 유일한
원천이다(`alpha-mobile/app/(tabs)/scheduled.tsx` → `getScheduledPerformance`).
그런데 `status == "exited"` 만 세었다 — 반복매매는 청산 직후 재무장되면서 행이
`pending_entry` 로 돌아가고 손익·사유가 지워지므로, **반복매매만 돌리는 고객은
하루에 다섯 번을 청산하고도 「청산 0건 · 승률 0.0% · 총 실현손익 0원」** 을 봤다.
지우기 직전에 남기는 `TradeLog(event="cycle_exit")` 장부를 함께 센다
(`closing_pnl` 이 15:30 글에서 먼저 쓴 것과 같은 장부다 — `cfa91c040`).

★한 사이클은 정확히 한 번★ 이 파일이 지키는 핵심은 «겹치지 않는다» 다 —
재무장에 성공한 사이클만 장부에 있고, 재무장하지 않고 끝난 사이클은 `exited` 다.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.routes.scheduled_strategy import my_scheduled_performance
from app.db.database import Base
from app.models.models import ScheduledStrategy, User
from app.models.trade_log import CYCLE_EXIT_EVENT, TradeLog

RATE = 1350.0


@pytest.fixture(autouse=True)
def _fixed_fx(monkeypatch):
    monkeypatch.setenv("FX_USD_KRW", str(RATE))
    from app.services import fx_rate
    monkeypatch.setattr(fx_rate, "_CACHE", {}, raising=False)
    yield


@pytest.fixture
def db():
    eng = create_engine("sqlite://")
    Base.metadata.create_all(eng)
    s = sessionmaker(bind=eng)()
    yield s
    s.close()


@pytest.fixture
def user(db):
    u = User(email="r@x.com", username="r", hashed_password="x")
    db.add(u)
    db.commit()
    return u


def _exited(db, user, pnl, *, asset_class="stock", symbol="005930", pct=1.0):
    """재무장하지 않고 끝난 사이클 — 행이 `exited` 로 남는다."""
    when = datetime.now(timezone.utc).replace(tzinfo=None)
    s = ScheduledStrategy(
        user_id=user.id, instance_id=1, symbol=symbol, symbol_name=symbol,
        asset_class=asset_class, status="exited",
        realized_pnl=pnl, realized_pnl_pct=pct, exit_reason="take_profit",
        exit_filled_at=when, expires_at=when, user_consent_at=when,
    )
    db.add(s)
    db.commit()
    return s


def _rearmed(db, user, pnl, *, asset_class="stock", symbol="005930", pct=1.0,
             strategy_id=1, reason="take_profit", meta=None, cycle=2):
    """재무장된 사이클 — 행은 `pending_entry` 로 돌아갔고 장부에만 남는다."""
    t = TradeLog(
        user_id=user.id, instance_id=1, strategy_id=strategy_id,
        source="recursive", event=CYCLE_EXIT_EVENT, side="SELL",
        asset_class=asset_class, symbol=symbol, symbol_name=symbol,
        status="SUCCESS", is_mock=False,
        meta_json=json.dumps(meta if meta is not None else {
            "cycle": cycle, "realized_pnl": pnl, "realized_pnl_pct": pct,
            "exit_reason": reason,
        }),
    )
    db.add(t)
    db.commit()
    return t


def _pending(db, user, *, symbol="005930"):
    """재무장 직후의 그 행 — 아직 다음 사이클을 기다린다."""
    when = datetime.now(timezone.utc).replace(tzinfo=None)
    s = ScheduledStrategy(
        user_id=user.id, instance_id=1, symbol=symbol, symbol_name=symbol,
        asset_class="stock", status="pending_entry", cycle_count=2,
        realized_pnl=0.0, realized_pnl_pct=0.0, exit_reason="",
        expires_at=when, user_consent_at=when,
    )
    db.add(s)
    db.commit()
    return s


def _perf(db, user):
    return my_scheduled_performance(current_user=user, db=db)


# ── 이 회차가 고친 구멍 ─────────────────────────────────────────────────────
def test_rearmed_cycles_are_counted(db, user):
    """반복매매만 돌린 고객 — 세 번 청산했으면 「청산 3건」 이다(전에는 0건)."""
    _pending(db, user)
    _rearmed(db, user, 10_000.0, cycle=1)
    _rearmed(db, user, 5_000.0, cycle=2)
    _rearmed(db, user, -2_000.0, cycle=3)

    p = _perf(db, user)
    assert p["closed_trades"] == 3
    assert p["total_realized_pnl"] == pytest.approx(13_000.0)
    assert p["wins"] == 2 and p["losses"] == 1
    assert p["win_rate"] == pytest.approx(66.7)
    assert p["avg_realized_pnl"] == pytest.approx(round(13_000.0 / 3, 2))


def test_rearmed_and_exited_are_summed_once_each(db, user):
    """두 장부가 겹치지 않는다 — 재무장 2건 + 마지막 사이클 1건 = 3건."""
    _rearmed(db, user, 1_000.0, cycle=1)
    _rearmed(db, user, 2_000.0, cycle=2)
    _exited(db, user, 3_000.0)

    p = _perf(db, user)
    assert p["closed_trades"] == 3
    assert p["total_realized_pnl"] == pytest.approx(6_000.0)


def test_best_and_worst_see_cycles(db, user):
    """최고/최저 청산도 사이클을 본다 — 카드의 두 줄이 빈칸이던 자리."""
    _rearmed(db, user, 50_000.0, symbol="000660", pct=4.2, reason="take_profit")
    _rearmed(db, user, -7_000.0, symbol="035720", pct=-1.1, reason="stop_loss")

    p = _perf(db, user)
    assert p["best_trade"]["symbol"] == "000660"
    assert p["best_trade"]["realized_pnl"] == pytest.approx(50_000.0)
    assert p["best_trade"]["realized_pnl_pct"] == pytest.approx(4.2)
    assert p["worst_trade"]["symbol"] == "035720"
    assert p["worst_trade"]["exit_reason"] == "stop_loss"


# ── 통화를 섞어 더하지 않는다(종전 규약을 사이클에도 그대로) ────────────────
def test_cycle_in_foreign_currency_is_converted(db, user):
    """미국주식 사이클 +$50 은 카드에서 +67,500원이다 (+50원이 아니라)."""
    _rearmed(db, user, 50.0, asset_class="us_stock", symbol="AAPL")

    p = _perf(db, user)
    assert p["total_realized_pnl"] == pytest.approx(50 * RATE)
    assert p["fx_usd_krw"] == pytest.approx(RATE)
    assert p["fx_source"]
    # 검산용 원본은 환산 전 금액·통화 그대로다.
    assert p["best_trade"]["realized_pnl_raw"] == pytest.approx(50.0)
    assert p["best_trade"]["currency"] == "USD"


def test_krw_only_cycles_do_not_claim_conversion(db, user):
    """국내만 돌린 고객에게는 환율 문구가 붙지 않는다."""
    _rearmed(db, user, 10_000.0)

    p = _perf(db, user)
    assert p["fx_usd_krw"] is None and p["fx_source"] is None


# ── §178 — 못 읽은 것을 지어내지 않고, 건수도 지우지 않는다 ─────────────────
def test_broken_meta_keeps_the_count(db, user):
    """meta 가 깨져도 「청산 1건 · 0원」 이다 — 청산은 실제로 있었다."""
    t = _rearmed(db, user, 1.0)
    t.meta_json = "{not json"
    db.commit()

    p = _perf(db, user)
    assert p["closed_trades"] == 1
    assert p["total_realized_pnl"] == pytest.approx(0.0)


def test_missing_pnl_key_is_zero_not_dropped(db, user):
    """손익 칸이 아예 없는 행도 건수는 센다."""
    _rearmed(db, user, 0.0, meta={"cycle": 1})

    p = _perf(db, user)
    assert p["closed_trades"] == 1
    assert p["wins"] == 0 and p["losses"] == 0


def test_other_users_cycles_are_not_counted(db, user):
    """남의 장부를 세지 않는다."""
    other = User(email="o@x.com", username="o", hashed_password="x")
    db.add(other)
    db.commit()
    _rearmed(db, other, 99_000.0)

    assert _perf(db, user)["closed_trades"] == 0


def test_other_events_are_not_counted(db, user):
    """`cycle_exit` 가 아닌 감사 로그(진입·체결)는 청산이 아니다."""
    t = _rearmed(db, user, 10_000.0)
    t.event = "entry"
    db.commit()

    assert _perf(db, user)["closed_trades"] == 0


# ── 안 바뀌는 것 ────────────────────────────────────────────────────────────
def test_status_counts_and_total_strategies_unchanged(db, user):
    """상태 카운트·전략 수는 행을 세는 값이라 장부가 끼어들지 않는다."""
    _pending(db, user)
    _exited(db, user, 1_000.0)
    _rearmed(db, user, 2_000.0)

    p = _perf(db, user)
    assert p["total_strategies"] == 2
    assert p["status_counts"] == {"pending_entry": 1, "exited": 1}
    assert p["pending"] == 1 and p["active"] == 0


def test_customer_without_recursion_is_untouched(db, user):
    """반복매매를 안 쓰는 고객의 수는 한 원도 안 바뀐다."""
    _exited(db, user, 100_000.0, pct=2.5)

    p = _perf(db, user)
    assert p["closed_trades"] == 1
    assert p["total_realized_pnl"] == pytest.approx(100_000.0)
    assert p["win_rate"] == pytest.approx(100.0)
    assert p["best_trade"]["id"] is not None
