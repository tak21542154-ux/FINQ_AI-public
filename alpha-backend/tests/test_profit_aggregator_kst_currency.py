"""compute_user_daily_profit — KST 일자 · 통화 환산 · 오늘 포함 회귀 테스트.

배경(2026-08-27): 이 함수 하나가 데스크톱 '수익추이' 차트와 모바일 '오늘의 요약'
카드의 원천이다. 고객에게 잘못된 숫자가 나가던 결함 셋을 잠근다.
  ① 청산일을 UTC 로 잘라 00:00~09:00 KST 청산이 하루 앞 날짜에 찍혔다.
  ② 미국주식 realized_pnl($)을 원화에 그냥 더해 +$50 이 '+50원' 이 됐다.
  ③ 창이 어제에서 끝나 '오늘' 레코드가 없었고, 모바일 카드가 항상 '+0' 을 띄웠다.
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import Account, ScheduledStrategy, User
from app.services.profit_aggregator import compute_user_daily_profit

KST = timezone(timedelta(hours=9))


@pytest.fixture(autouse=True)
def _fixed_fx(monkeypatch):
    """환율을 고정해 검산 가능하게 한다(1 USD = 1,350 KRW)."""
    monkeypatch.setenv("FX_USD_KRW", "1350")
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
    u = User(email="k@x.com", username="k", hashed_password="x")
    db.add(u)
    db.commit()
    db.add(Account(user_id=u.id, account_number="A1", invested_amount=10_000_000))
    db.commit()
    return u


def _kst_today_start() -> datetime:
    return datetime.now(KST).replace(hour=0, minute=0, second=0, microsecond=0)


def _exit(db, user, asset_class, pnl, when_kst, symbol="X"):
    """청산 완료된 예약매매 한 건."""
    naive_utc = when_kst.astimezone(timezone.utc).replace(tzinfo=None)
    db.add(ScheduledStrategy(
        user_id=user.id, instance_id=1, symbol=symbol, asset_class=asset_class,
        status="exited", realized_pnl=pnl,
        exit_filled_at=naive_utc, expires_at=naive_utc, user_consent_at=naive_utc,
    ))
    db.commit()


def _by_date(recs):
    return {r["date"]: r for r in recs}


# ── ③ 오늘이 창에 있는가 ─────────────────────────────────────────────────────
def test_window_includes_today(db, user):
    recs = compute_user_daily_profit(db, user.id, days=30)
    today = _kst_today_start().date().isoformat()
    assert len(recs) == 30
    assert recs[-1]["date"] == today, "마지막 레코드는 KST 오늘이어야 한다"
    assert today in _by_date(recs)


def test_window_starts_days_minus_one_ago(db, user):
    recs = compute_user_daily_profit(db, user.id, days=7)
    first = (_kst_today_start().date() - timedelta(days=6)).isoformat()
    assert recs[0]["date"] == first
    assert len(recs) == 7


def test_today_exit_is_visible_same_day(db, user):
    """오늘 청산이 오늘 레코드에 잡힌다 — 모바일 '오늘 실현손익' 이 이걸 읽는다."""
    _exit(db, user, "stock", 120_000.0, _kst_today_start() + timedelta(hours=1))
    recs = compute_user_daily_profit(db, user.id, days=5)
    today = _kst_today_start().date().isoformat()
    assert _by_date(recs)[today]["profit"] == 120_000.0


# ── ① KST 일자 버킷 ──────────────────────────────────────────────────────────
def test_dawn_exit_lands_on_same_kst_day(db, user):
    """KST 03:00 청산(UTC 로는 전날 18:00)은 그날 레코드에 잡혀야 한다."""
    _exit(db, user, "stock", 70_000.0, _kst_today_start() + timedelta(hours=3))
    recs = _by_date(compute_user_daily_profit(db, user.id, days=5))
    today = _kst_today_start().date().isoformat()
    yday = (_kst_today_start().date() - timedelta(days=1)).isoformat()
    assert recs[today]["profit"] == 70_000.0
    assert recs[yday]["profit"] == 0.0, "하루 앞 날짜로 새면 안 된다"


def test_late_night_exit_lands_on_same_kst_day(db, user):
    """KST 23:00 청산(UTC 로는 같은 날 14:00)도 그날에 잡힌다."""
    when = _kst_today_start() - timedelta(days=1) + timedelta(hours=23)
    _exit(db, user, "stock", 40_000.0, when)
    recs = _by_date(compute_user_daily_profit(db, user.id, days=5))
    assert recs[when.date().isoformat()]["profit"] == 40_000.0


def test_naive_exit_time_treated_as_utc(db, user):
    """naive datetime(SQLite)은 UTC 로 간주한 뒤 KST 로 옮긴다."""
    _exit(db, user, "stock", 10_000.0, _kst_today_start() + timedelta(hours=12))
    recs = _by_date(compute_user_daily_profit(db, user.id, days=3))
    assert recs[_kst_today_start().date().isoformat()]["profit"] == 10_000.0


# ── ② 통화 환산 ──────────────────────────────────────────────────────────────
def test_us_stock_pnl_converted_to_krw(db, user):
    """미국주식 +$50 은 +67,500원 이다 — '+50원' 이 아니다."""
    _exit(db, user, "us_stock", 50.0, _kst_today_start() + timedelta(hours=3), "AAPL")
    recs = _by_date(compute_user_daily_profit(db, user.id, days=3))
    assert recs[_kst_today_start().date().isoformat()]["profit"] == 67_500.0


def test_mixed_currency_same_day_sums_in_krw(db, user):
    """같은 날 국내 +100,000원 과 미국 +$50 → 167,500원."""
    start = _kst_today_start()
    _exit(db, user, "us_stock", 50.0, start + timedelta(hours=3), "AAPL")
    _exit(db, user, "stock", 100_000.0, start + timedelta(hours=9), "005930")
    recs = _by_date(compute_user_daily_profit(db, user.id, days=3))
    assert recs[start.date().isoformat()]["profit"] == 167_500.0


def test_krw_crypto_not_converted(db, user):
    """업비트 원화마켓(crypto)은 원화 정산 — 환산하지 않는다."""
    _exit(db, user, "crypto", 30_000.0, _kst_today_start() + timedelta(hours=2), "BTC")
    recs = _by_date(compute_user_daily_profit(db, user.id, days=3))
    assert recs[_kst_today_start().date().isoformat()]["profit"] == 30_000.0


def test_futures_pnl_converted_from_usdt(db, user):
    """선물(USDT 정산) +$100 → 135,000원."""
    _exit(db, user, "futures", 100.0, _kst_today_start() + timedelta(hours=4), "BTCUSDT")
    recs = _by_date(compute_user_daily_profit(db, user.id, days=3))
    assert recs[_kst_today_start().date().isoformat()]["profit"] == 135_000.0


def test_loss_in_usd_converted_to_krw(db, user):
    """손실도 같은 환율로 환산된다 — -$20 → -27,000원."""
    _exit(db, user, "us_stock", -20.0, _kst_today_start() + timedelta(hours=3), "TSLA")
    recs = _by_date(compute_user_daily_profit(db, user.id, days=3))
    assert recs[_kst_today_start().date().isoformat()]["profit"] == -27_000.0


# ── 파생 필드 ────────────────────────────────────────────────────────────────
def test_rate_and_cumulative_use_converted_krw(db, user):
    """수익률·누적도 환산 후 원화 기준이어야 한다(투자원가 10,000,000원)."""
    start = _kst_today_start()
    _exit(db, user, "us_stock", 50.0, start - timedelta(days=1) + timedelta(hours=3))
    _exit(db, user, "stock", 100_000.0, start + timedelta(hours=9))
    recs = compute_user_daily_profit(db, user.id, days=3)
    d = _by_date(recs)
    yday = (start.date() - timedelta(days=1)).isoformat()
    today = start.date().isoformat()
    assert d[yday]["profit"] == 67_500.0
    assert d[yday]["profit_rate"] == 0.68   # 67,500 / 10,000,000 × 100
    assert d[today]["profit_rate"] == 1.0   # 100,000 / 10,000,000 × 100
    assert d[today]["cumulative"] == 167_500.0


# ── §178 정직 ────────────────────────────────────────────────────────────────
def test_no_exits_is_honest_zero(db, user):
    """청산이 없으면 랜덤이 아니라 0 — 길이는 유지."""
    recs = compute_user_daily_profit(db, user.id, days=30)
    assert len(recs) == 30
    assert all(r["profit"] == 0 for r in recs)
    assert all(r["cumulative"] == 0 for r in recs)


def test_zero_invested_gives_zero_rate_not_crash(db):
    """투자원가 0(계좌 없음)이어도 0으로 나누지 않는다."""
    u = User(email="n@x.com", username="n", hashed_password="x")
    db.add(u)
    db.commit()
    recs = compute_user_daily_profit(db, u.id, days=3)
    assert all(r["profit_rate"] == 0.0 for r in recs)


# ── 환산 사실 공개 (fx_usd_krw) ──────────────────────────────────────────────
# 배경(2026-08-27 두번째 조각): 위 ②로 원화 환산이 시작됐지만 적용 환율은 서버
# 로그에만 남았다 → 미국주식 고객이 차트의 원화 숫자를 검산할 수 없었다.
# 규칙은 일일 다이제스트와 같다: **환산이 실제로 일어난 날에만** 환율을 밝힌다.

def test_fx_disclosed_only_on_converted_day(db, user):
    """달러 청산이 있던 날만 fx_usd_krw 가 채워진다."""
    t0 = _kst_today_start()
    _exit(db, user, "us_stock", 50.0, t0 + timedelta(hours=3), symbol="AAPL")
    recs = _by_date(compute_user_daily_profit(db, user.id, days=30))
    today = t0.date().isoformat()
    yesterday = (t0.date() - timedelta(days=1)).isoformat()

    assert recs[today]["fx_usd_krw"] == 1350.0
    # 검산 가능해야 한다 — 표시 손익 = 원화 환산액
    assert recs[today]["profit"] == round(50.0 * 1350.0, 0)
    assert recs[yesterday]["fx_usd_krw"] is None, "청산이 없던 날엔 환율 문구가 없어야 한다"


def test_no_fx_when_domestic_only(db, user):
    """국내 청산만 있으면 환율을 밝히지 않는다(붙일 이유가 없다)."""
    t0 = _kst_today_start()
    _exit(db, user, "stock", 100_000.0, t0 + timedelta(hours=10), symbol="005930")
    _exit(db, user, "crypto", 30_000.0, t0 + timedelta(hours=2), symbol="KRW-BTC")
    recs = compute_user_daily_profit(db, user.id, days=30)
    assert all(r["fx_usd_krw"] is None for r in recs)


def test_no_fx_when_no_exits(db, user):
    """청산이 아예 없으면 모든 날이 None — 없는 환산을 밝히지 않는다(§178)."""
    recs = compute_user_daily_profit(db, user.id, days=30)
    assert all(r["fx_usd_krw"] is None for r in recs)


def test_mixed_day_discloses_fx(db, user):
    """같은 날 원화+달러가 섞이면, 환산이 일어났으므로 환율을 밝힌다."""
    t0 = _kst_today_start()
    _exit(db, user, "stock", 100_000.0, t0 + timedelta(hours=10), symbol="005930")
    _exit(db, user, "us_stock", 50.0, t0 + timedelta(hours=3), symbol="AAPL")
    recs = _by_date(compute_user_daily_profit(db, user.id, days=30))
    today = t0.date().isoformat()
    assert recs[today]["fx_usd_krw"] == 1350.0
    assert recs[today]["profit"] == round(100_000.0 + 50.0 * 1350.0, 0)


# ── 그 환율이 «시세» 였는지 (fx_source, 2026-09-04 조각 ㋿¹⁰⁵) ────────────────
# 배경: `get_usd_krw()` 는 원/달러를 아무 데서도 못 구하면 하드코딩 상수
# `FALLBACK_RATES["USD_KRW"] = 1350.0` 을 실측치와 **같은 모양**으로 돌려준다.
# 그래서 수익현황·수익추이의 창 고지가 시세가 없던 시간에도 「1 USD=1,350원 으로
# 환산했습니다」라 말했고, 고객은 그 문구로 증권사 명세와 검산했다(§178).
# 전 기간 카드는 ㋿¹⁰³ 에서 이미 같은 필드를 싣는다 — 두 줄이 한 벌이어야 한다.


def test_fx_source_accompanies_rate(db, user):
    """환율을 밝히는 날엔 그 값이 어디서 왔는지도 함께 낸다."""
    t0 = _kst_today_start()
    _exit(db, user, "us_stock", 50.0, t0 + timedelta(hours=3), symbol="AAPL")
    recs = _by_date(compute_user_daily_profit(db, user.id, days=30))
    today = recs[t0.date().isoformat()]

    assert today["fx_usd_krw"] is not None
    # ★출처를 고정 문자열로 못박지 않는다★ 테스트 환경은 `FX_USD_KRW` 를 넣어 두므로
    # 여기서는 'env' 다. 값이 아니라 **화면이 아는 어휘로 온다**는 것을 지킨다
    # (폴백 갈래는 아래 테스트가 직접 만들어 확인한다).
    assert today["fx_source"] in ("env", "live", "cache", "fallback")


def test_fx_source_marks_constant_fallback(db, user, monkeypatch):
    """원/달러를 아무 데서도 못 구한 시간 — 그 1,350 은 «시세가 아니다»라고 말한다.

    ★이 갈래가 이 조각의 요지다★ 종전에는 이 날의 1350.0 이 실측 시세와
    구별되지 않아, 화면이 「1 USD=1,350원 으로 환산했습니다」라고 적었다(§178).
    """
    monkeypatch.setattr(
        "app.services.profit_aggregator.get_usd_krw_with_source",
        lambda: (1350.0, "fallback"),
    )
    t0 = _kst_today_start()
    _exit(db, user, "us_stock", 50.0, t0 + timedelta(hours=3), symbol="AAPL")
    today = _by_date(compute_user_daily_profit(db, user.id, days=30))[t0.date().isoformat()]

    # 환산 금액은 지우지 않는다 — 청산은 실제로 있었다. 사라져야 할 것은
    # 곱한 숫자를 «시세» 라고 부르는 문장뿐이라, 화면이 판정할 근거만 더한다.
    assert today["fx_usd_krw"] == 1350.0
    assert today["fx_source"] == "fallback"


def test_fx_source_is_none_when_no_conversion(db, user):
    """환산이 없던 날은 출처도 None — 없는 환산의 출처를 말하지 않는다(§178)."""
    t0 = _kst_today_start()
    _exit(db, user, "stock", 100_000.0, t0 + timedelta(hours=10), symbol="005930")
    recs = compute_user_daily_profit(db, user.id, days=30)
    assert all(r["fx_source"] is None for r in recs)


def test_fx_source_paired_with_rate_every_day(db, user):
    """환율과 출처는 **같이** 있거나 **같이** 없다 — 한쪽만 있으면 화면이 판정을 못 한다."""
    t0 = _kst_today_start()
    _exit(db, user, "us_stock", 50.0, t0 + timedelta(hours=3), symbol="AAPL")
    _exit(db, user, "stock", 100_000.0, t0 - timedelta(days=1), symbol="005930")
    recs = compute_user_daily_profit(db, user.id, days=30)
    for r in recs:
        assert (r["fx_usd_krw"] is None) == (r["fx_source"] is None)


def test_zero_pnl_foreign_exit_does_not_disclose(db, user):
    """손익 0인 달러 청산은 환산해도 값이 안 바뀐다 → 밝힐 환산이 없다."""
    t0 = _kst_today_start()
    _exit(db, user, "us_stock", 0.0, t0 + timedelta(hours=3), symbol="AAPL")
    recs = _by_date(compute_user_daily_profit(db, user.id, days=30))
    assert recs[t0.date().isoformat()]["fx_usd_krw"] is None
