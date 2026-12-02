"""compute_user_lifetime_realized — 전 기간 누적 실현손익 회귀 테스트.

배경(2026-08-28): 데스크톱 '수익추이' 카드가 `ProfitRecord.cumulative[마지막]` 을
'누적 실현손익' 이라고 불렀다. 그 값은 **받은 창의 시작에서 0 으로 놓고** 누적한
값이라 전 기간 누계가 아니다 — 1년을 매매한 고객이 최근 한 달치를 '누적' 으로
읽었다(§178). 창 밖의 과거는 `/api/account/profit` 어느 필드에도 없어서 화면이
만들 수 없다. 그래서 전 기간 합계를 내는 경로를 따로 세웠고, 이 파일이 그 경로가
**창에 갇히지 않는가 · 통화를 섞지 않는가 · 돈을 빠뜨리지 않는가**를 잠근다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import Account, ScheduledStrategy, User
from app.services.profit_aggregator import (
    compute_user_daily_profit,
    compute_user_lifetime_realized,
)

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


def _exit(db, user, asset_class, pnl, when_kst, symbol="X", status="exited"):
    """청산 완료된 예약매매 한 건. ``when_kst`` 가 None 이면 청산 시각이 없는 건."""
    naive_utc = (
        when_kst.astimezone(timezone.utc).replace(tzinfo=None)
        if when_kst is not None else None
    )
    other = datetime.now(timezone.utc).replace(tzinfo=None)
    db.add(ScheduledStrategy(
        user_id=user.id, instance_id=1, symbol=symbol, asset_class=asset_class,
        status=status, realized_pnl=pnl,
        exit_filled_at=naive_utc, expires_at=other, user_consent_at=other,
    ))
    db.commit()


# ── 창에 갇히지 않는가 ───────────────────────────────────────────────────────
def test_counts_exits_older_than_any_window(db, user):
    """★이 함수가 존재하는 이유★ 1년 전 청산도 합계에 들어간다.

    같은 데이터로 30일 창을 받아 보면 그 청산이 **한 푼도 안 잡힌다** — 화면이
    그 창의 `cumulative` 를 '누적' 이라 부르면 거짓이 되는 자리를 함께 못 박는다.
    """
    _exit(db, user, "stock", 3_000_000.0, _kst_today_start() - timedelta(days=400))
    _exit(db, user, "stock", 50_000.0, _kst_today_start() - timedelta(hours=2))

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 3_050_000
    assert life["exit_count"] == 2

    recs = compute_user_daily_profit(db, user.id, days=30)
    assert recs[-1]["cumulative"] == 50_000, "30일 창은 400일 전 청산을 못 본다"


def test_empty_is_a_blank_state_not_zero_won(db, user):
    """청산이 없으면 건수 0 · 날짜 None — 화면이 '0원 벌었다' 로 읽지 않게."""
    life = compute_user_lifetime_realized(db, user.id)
    assert life["exit_count"] == 0
    assert life["realized"] == 0.0
    assert life["first_exit_date"] is None
    assert life["last_exit_date"] is None
    assert life["fx_usd_krw"] is None


def test_only_exited_rows_count(db, user):
    """진입 대기·보유 중인 예약매매의 손익은 실현된 것이 아니다."""
    _exit(db, user, "stock", 10_000.0, _kst_today_start(), status="exited")
    _exit(db, user, "stock", 999_999.0, _kst_today_start(), status="entered")
    _exit(db, user, "stock", 888_888.0, _kst_today_start(), status="waiting")

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 10_000
    assert life["exit_count"] == 1


def test_other_users_are_not_mixed_in(db, user):
    u2 = User(email="z@x.com", username="z", hashed_password="x")
    db.add(u2)
    db.commit()
    _exit(db, user, "stock", 10_000.0, _kst_today_start())
    _exit(db, u2, "stock", 7_000_000.0, _kst_today_start())

    assert compute_user_lifetime_realized(db, user.id)["realized"] == 10_000


# ── 통화 ─────────────────────────────────────────────────────────────────────
def test_usd_exits_are_converted_and_rate_is_disclosed(db, user):
    """미국주식 +$100 을 '+100원' 으로 더하지 않는다 — 일별 집계와 같은 한 벌."""
    _exit(db, user, "us_stock", 100.0, _kst_today_start() - timedelta(days=200))
    _exit(db, user, "stock", 5_000.0, _kst_today_start())

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 100 * 1350 + 5_000
    assert life["fx_usd_krw"] == 1350.0


def test_no_fx_rate_when_nothing_was_converted(db, user):
    """환산이 없었으면 환율을 붙이지 않는다 — 없는 환산을 밝히면 그것도 거짓이다."""
    _exit(db, user, "stock", 5_000.0, _kst_today_start())
    assert compute_user_lifetime_realized(db, user.id)["fx_usd_krw"] is None


# ── 돈을 빠뜨리지 않는가 ─────────────────────────────────────────────────────
def test_undated_exits_stay_in_the_total(db, user):
    """★청산 시각이 없는 건은 '언제' 만 모르는 것이지 손익이 없는 게 아니다★

    일별 집계는 버킷이 필요해 그런 건을 뺄 수밖에 없다(그래서 두 값이 갈린다).
    전 기간 합계에서까지 빼면 고객 돈이 화면에서 사라진다. 대신 몇 건이 구간
    밖에 있는지를 밝힌다.
    """
    _exit(db, user, "stock", 40_000.0, _kst_today_start())
    _exit(db, user, "stock", 60_000.0, None)

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 100_000
    assert life["exit_count"] == 2
    assert life["undated_count"] == 1
    # 구간은 날짜가 있는 건으로만 잡힌다 — 그래서 undated_count 를 함께 낸다.
    assert life["first_exit_date"] == _kst_today_start().date().isoformat()


def test_range_is_kst_and_spans_first_to_last(db, user):
    """구간은 KST 날짜다 — 00:00~09:00 KST 청산이 하루 앞으로 밀리지 않는다."""
    early = _kst_today_start() - timedelta(days=10)  # KST 00:00 (= 전날 15:00 UTC)
    _exit(db, user, "crypto", 1_000.0, early)
    _exit(db, user, "crypto", 2_000.0, _kst_today_start() + timedelta(hours=3))

    life = compute_user_lifetime_realized(db, user.id)
    assert life["first_exit_date"] == early.date().isoformat()
    assert life["last_exit_date"] == _kst_today_start().date().isoformat()
    assert life["undated_count"] == 0


def test_losses_are_not_dropped(db, user):
    """손실 청산도 그대로 더한다 — 합계가 이익만 모은 값이 되면 거짓이다."""
    _exit(db, user, "stock", 300_000.0, _kst_today_start() - timedelta(days=3))
    _exit(db, user, "stock", -500_000.0, _kst_today_start())

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == -200_000
    assert life["exit_count"] == 2


# ── 그 환율이 «시세» 였는가 (2026-09-04 조각 ㋿¹⁰³) ───────────────────────────
#
# ★왜★ `get_usd_krw()` 는 원/달러를 아무 데서도 못 구하면 하드코딩 상수
# `FALLBACK_RATES["USD_KRW"] = 1350.0` 을 실측치와 **같은 모양**으로 돌려준다.
# 그 값이 그대로 `fx_usd_krw` 에 실려 화면이 「1 USD=1,350원 으로 환산했습니다」
# 라고 말했다 — 고객은 그 문구로 증권사 명세와 검산한다(§178).
def test_fx_source_is_disclosed_when_converted(db, user):
    """환산이 있었으면 그 환율이 어디서 온 값인지도 함께 낸다."""
    _exit(db, user, "us_stock", 100.0, _kst_today_start())

    life = compute_user_lifetime_realized(db, user.id)
    assert life["fx_usd_krw"] == 1350.0
    # 이 파일의 `_fixed_fx` 는 `FX_USD_KRW` 환경변수로 고정한다 → 'env'.
    assert life["fx_source"] == "env"


def test_fx_source_says_fallback_when_no_quote_was_available(db, user, monkeypatch):
    """시세를 못 구해 상수로 환산했으면 **그렇게 말한다** — 같은 1,350 이라도 다르다."""
    from app.services import fx_rate

    monkeypatch.delenv("FX_USD_KRW", raising=False)
    monkeypatch.setattr(fx_rate, "_cache", {}, raising=False)
    monkeypatch.setattr(fx_rate, "_fetch_usd_krw", lambda: None)

    _exit(db, user, "us_stock", 100.0, _kst_today_start())

    life = compute_user_lifetime_realized(db, user.id)
    assert life["fx_source"] == "fallback"
    # ★금액은 지우지 않는다★ 청산은 실제로 있었다. 사라져야 할 것은 그 상수를
    # 시세라고 부르는 문장뿐이다.
    assert life["realized"] == 100 * 1350.0


def test_no_fx_source_when_nothing_was_converted(db, user):
    """환산이 없었으면 출처도 말할 것이 없다 — 환율 문구 자체가 안 나간다."""
    _exit(db, user, "stock", 5_000.0, _kst_today_start())
    assert compute_user_lifetime_realized(db, user.id)["fx_source"] is None
