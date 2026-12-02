"""내 예약 매매 성과 요약 — 통화 환산 회귀 테스트.

배경(2026-08-27): `GET /api/strategies/scheduled/performance` 는 모바일
'전략 성과' 카드('총 실현손익' 타일, 단위 **원**)의 유일한 원천이다.
그런데 자산군을 보지 않고 `realized_pnl` 을 그대로 합산했다 —
미국주식 $50 과 국내주식 100,000원이 "100050원" 한 숫자가 됐고,
best/worst 도 달러 숫자와 원화 숫자를 그대로 비교해 순위가 뒤집혔다.

일일 다이제스트(`fff1f152`)·수익차트(`d5076025`)·포트폴리오는 이미
`fx_rate` 한 벌로 환산한다 — 이 화면만 안 하고 있었다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import ScheduledStrategy, User
from app.api.routes.scheduled_strategy import my_scheduled_performance

KST = timezone(timedelta(hours=9))
RATE = 1350.0


@pytest.fixture(autouse=True)
def _fixed_fx(monkeypatch):
    """환율을 고정해 검산 가능하게 한다(1 USD = 1,350 KRW)."""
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
    u = User(email="p@x.com", username="p", hashed_password="x")
    db.add(u)
    db.commit()
    return u


def _exit(db, user, asset_class, pnl, symbol="X", pct=0.0):
    when = datetime.now(timezone.utc).replace(tzinfo=None)
    db.add(ScheduledStrategy(
        user_id=user.id, instance_id=1, symbol=symbol, symbol_name=symbol,
        asset_class=asset_class, status="exited",
        realized_pnl=pnl, realized_pnl_pct=pct, exit_reason="take_profit",
        exit_filled_at=when, expires_at=when, user_consent_at=when,
    ))
    db.commit()


def _perf(db, user):
    return my_scheduled_performance(current_user=user, db=db)


# ── 합계: 통화를 섞어 더하지 않는다 ─────────────────────────────────────────
def test_us_stock_pnl_is_converted_to_krw(db, user):
    """미국주식 +$50 은 원화 타일에서 +67,500원이어야 한다 (+50원이 아니라)."""
    _exit(db, user, "us_stock", 50.0, symbol="AAPL")
    assert _perf(db, user)["total_realized_pnl"] == pytest.approx(50 * RATE)


def test_mixed_asset_total_is_krw_sum(db, user):
    """국내 100,000원 + 미국 $50 = 167,500원 (전에는 100,050)."""
    _exit(db, user, "stock", 100_000.0, symbol="005930")
    _exit(db, user, "us_stock", 50.0, symbol="AAPL")
    assert _perf(db, user)["total_realized_pnl"] == pytest.approx(167_500.0)


def test_futures_usdt_is_converted(db, user):
    """글로벌 선물(USDT 정산)도 환산한다."""
    _exit(db, user, "futures", 20.0, symbol="BTC/USDT")
    assert _perf(db, user)["total_realized_pnl"] == pytest.approx(20 * RATE)


def test_krw_only_customer_is_untouched(db, user):
    """국내만 거래한 고객의 숫자는 한 원도 안 바뀐다."""
    _exit(db, user, "stock", 100_000.0)
    _exit(db, user, "crypto", 30_000.0)
    p = _perf(db, user)
    assert p["total_realized_pnl"] == pytest.approx(130_000.0)
    assert p["fx_usd_krw"] is None


def test_avg_is_krw_based(db, user):
    _exit(db, user, "stock", 100_000.0)
    _exit(db, user, "us_stock", 50.0)
    assert _perf(db, user)["avg_realized_pnl"] == pytest.approx(83_750.0)


# ── 순위: 달러 숫자와 원화 숫자를 그대로 비교하지 않는다 ────────────────────
def test_best_trade_ranked_in_krw(db, user):
    """미국 +$50(=67,500원) 이 국내 +10,000원보다 낫다 — 전에는 뒤집혔다."""
    _exit(db, user, "stock", 10_000.0, symbol="005930")
    _exit(db, user, "us_stock", 50.0, symbol="AAPL")
    assert _perf(db, user)["best_trade"]["symbol"] == "AAPL"


def test_worst_trade_ranked_in_krw(db, user):
    """미국 -$50(=-67,500원) 이 국내 -10,000원보다 나쁘다."""
    _exit(db, user, "stock", -10_000.0, symbol="005930")
    _exit(db, user, "us_stock", -50.0, symbol="AAPL")
    assert _perf(db, user)["worst_trade"]["symbol"] == "AAPL"


def test_best_trade_amount_is_krw_with_原_currency(db, user):
    """best_trade 금액도 원화 · 원본 통화와 원본 금액을 함께 밝힌다(검산용)."""
    _exit(db, user, "us_stock", 50.0, symbol="AAPL", pct=3.2)
    b = _perf(db, user)["best_trade"]
    assert b["realized_pnl"] == pytest.approx(67_500.0)
    assert b["realized_pnl_raw"] == pytest.approx(50.0)
    assert b["currency"] == "USD"
    assert b["realized_pnl_pct"] == pytest.approx(3.2), "수익률(%)은 통화 무관 — 그대로"


# ── 승/패 판정 ──────────────────────────────────────────────────────────────
def test_win_loss_counts_unchanged_by_conversion(db, user):
    _exit(db, user, "us_stock", 50.0)
    _exit(db, user, "us_stock", -10.0)
    p = _perf(db, user)
    assert (p["wins"], p["losses"], p["win_rate"]) == (1, 1, 50.0)


# ── §178: 없는 환산을 밝히지 않는다 ─────────────────────────────────────────
def test_fx_disclosed_only_when_conversion_happened(db, user):
    _exit(db, user, "us_stock", 50.0)
    assert _perf(db, user)["fx_usd_krw"] == pytest.approx(RATE)


def test_zero_pnl_foreign_exit_does_not_claim_conversion(db, user):
    """손익 0인 외화 청산은 환산해도 값이 안 바뀐다 — 환율을 밝히지 않는다."""
    _exit(db, user, "us_stock", 0.0)
    assert _perf(db, user)["fx_usd_krw"] is None


def test_no_closed_trades_has_no_fx_and_no_numbers(db, user):
    p = _perf(db, user)
    assert p["closed_trades"] == 0
    assert p["fx_usd_krw"] is None
    assert p["total_realized_pnl"] == 0
    assert p["best_trade"] is None and p["worst_trade"] is None


def test_other_users_rows_are_not_counted(db, user):
    other = User(email="o@x.com", username="o", hashed_password="x")
    db.add(other)
    db.commit()
    _exit(db, other, "us_stock", 999.0)
    p = _perf(db, user)
    assert p["closed_trades"] == 0 and p["fx_usd_krw"] is None


# ── §178: 그 환율이 «시세» 였는지도 함께 말한다 (2026-09-04 조각 ㋿¹⁰⁷) ──────
#
# 배경: `fx_usd_krw` 하나만 실으면 실측 시세와 상수 폴백(`FALLBACK_RATES` 1,350)이
# 화면에서 **같은 모양**이다. 폰 '예약매매 성과' 타일(`app/(tabs)/scheduled.tsx`)은
# 그 값을 「1 USD=1,350원 으로 환산했습니다」라고 찍고 고객은 그 문구로 증권사
# 명세와 검산한다 — 시세를 못 구한 시간에 상수를 시세라 부른 것이다.
def test_fx_source_is_disclosed_with_the_rate(db, user):
    _exit(db, user, "us_stock", 50.0)
    p = _perf(db, user)
    assert p["fx_usd_krw"] == pytest.approx(RATE)
    # 이 파일의 `_fixed_fx` 는 `FX_USD_KRW` 환경변수로 고정한다 → 'env'.
    assert p["fx_source"] == "env"


def test_fx_source_says_fallback_when_no_quote_was_available(db, user, monkeypatch):
    """시세를 못 구해 상수로 환산했으면 **그렇게 말한다** — 같은 1,350 이라도 다르다."""
    from app.services import fx_rate

    monkeypatch.delenv("FX_USD_KRW", raising=False)
    monkeypatch.setattr(fx_rate, "_cache", {}, raising=False)
    monkeypatch.setattr(fx_rate, "_fetch_usd_krw", lambda: None)

    _exit(db, user, "us_stock", 50.0)
    p = _perf(db, user)
    assert p["fx_source"] == "fallback"
    # ★금액은 지우지 않는다★ 청산은 실제로 있었다. 사라져야 할 것은 그 상수를
    # 시세라고 부르는 문장뿐이다.
    assert p["total_realized_pnl"] == pytest.approx(50 * 1350.0)
    assert p["fx_usd_krw"] == pytest.approx(1350.0)


def test_rate_and_source_come_from_the_same_lookup(db, user, monkeypatch):
    """환율과 출처가 «같은 한 번의 조회» 에서 나와야 한다.

    따로 부르면 그 사이 캐시가 갱신돼 「상수(1,350)인데 출처는 live」 짝이 난다 —
    고객은 시세라고 읽고 검산에 실패한다.
    """
    from app.services import fx_rate

    monkeypatch.delenv("FX_USD_KRW", raising=False)
    monkeypatch.setattr(fx_rate, "_cache", {}, raising=False)

    calls: list[float] = []

    def _one_shot():
        # 첫 조회만 시세가 잡히고, 이후 조회는 시세가 끊긴 상황.
        calls.append(1.0)
        return 1400.0 if len(calls) == 1 else None

    monkeypatch.setattr(fx_rate, "_fetch_usd_krw", _one_shot)

    _exit(db, user, "us_stock", 50.0)
    p = _perf(db, user)
    # 한 번만 뽑았으므로 환율 1,400 과 출처가 서로 어긋나지 않는다.
    assert p["fx_usd_krw"] == pytest.approx(1400.0)
    assert p["fx_source"] in ("live", "cache")
    assert p["total_realized_pnl"] == pytest.approx(50 * 1400.0)


def test_no_fx_source_when_nothing_was_converted(db, user):
    """환산이 없었으면 출처도 말할 것이 없다 — 환율 문구 자체가 안 나간다."""
    _exit(db, user, "stock", 5_000.0)
    p = _perf(db, user)
    assert p["fx_usd_krw"] is None
    assert p["fx_source"] is None
