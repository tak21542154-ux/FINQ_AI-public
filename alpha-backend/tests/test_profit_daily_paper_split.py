"""일별 실현손익이 «모의투자 몫» 을 갈라 밝히는가 (2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹).

★왜 생겼나★ 앞 회차(`e4af3a6db`)가 **전 기간 누적**만 갈랐다. 같은 파일의
`compute_user_daily_profit` 은 계좌를 한 번도 안 보고 예약매매 청산을 날짜별로
더했다 — 예약매매는 모의 브로커에서도 그대로 돌기 때문에(모의체결은
`paper_pending_scheduler` 가 채운다) 연습으로 낸 손익이 실계좌 손익과 한 수로
더해져 폰 홈 「오늘 실현손익」 타일에 찍혔다. 고객은 그 돈을 찾을 수 없다(§178).

★빼지 않고 갈라 적는다★ `profit`·`cumulative`·`profit_rate` 는 한 원도 바뀌지
않는다(빼면 그 청산이 화면에서 사라진다). 이 파일이 넷을 잠근다 —
합계 불변 · 연습분 분리 · 날짜별로 따로 셈 · 못 갈랐을 때 「0건」이라 하지 않음.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import Account, ScheduledStrategy, TradingInstance, User
from app.services import profit_aggregator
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


def _instance(db, user_id: int, instance_id: int, is_mock: bool):
    """계좌 한 개. ★기본값을 쓰지 않는다★ — 모델 기본값에 기대면 시험이 저도 모르게
    갈래를 뒤집는다."""
    db.add(TradingInstance(id=instance_id, user_id=user_id, name="계좌",
                           broker_type="kis", asset_class="stock",
                           account_no="X", status="running", is_mock=is_mock))
    db.commit()


def _exit(db, user, instance_id, pnl, asset_class="stock", days_ago=0):
    when = datetime.now(KST) - timedelta(days=days_ago)
    other = datetime.now(timezone.utc).replace(tzinfo=None)
    db.add(ScheduledStrategy(
        user_id=user.id, instance_id=instance_id, symbol="005930",
        asset_class=asset_class, status="exited", realized_pnl=pnl,
        exit_filled_at=when.astimezone(timezone.utc).replace(tzinfo=None),
        expires_at=other, user_consent_at=other,
    ))
    db.commit()


def _today_key() -> str:
    return datetime.now(KST).date().isoformat()


def _by_date(recs):
    return {r["date"]: r for r in recs}


# ── 합계는 한 원도 안 바뀐다 ─────────────────────────────────────────────────
def test_profit_unchanged_paper_is_disclosed_not_subtracted(db, user):
    """★빼면 고객 돈이 화면에서 사라진다★ 타일의 수는 그대로 두고 몫만 밝힌다."""
    _instance(db, user.id, 1, is_mock=False)
    _instance(db, user.id, 2, is_mock=True)
    _exit(db, user, 1, 300_000)
    _exit(db, user, 2, 500_000)

    rec = _by_date(compute_user_daily_profit(db, user.id, days=3))[_today_key()]

    assert rec["profit"] == 800_000            # 합계 불변 — 실계좌 + 연습분
    assert rec["paper_profit"] == 500_000      # 그중 연습분
    assert rec["paper_exit_count"] == 1


def test_cumulative_and_rate_ignore_the_split(db, user):
    """누계·수익률도 갈래와 무관하다 — 이 회차는 «밝히기» 만 한다."""
    _instance(db, user.id, 2, is_mock=True)
    _exit(db, user, 2, 1_000_000)

    recs = compute_user_daily_profit(db, user.id, days=3)
    rec = _by_date(recs)[_today_key()]

    assert rec["profit"] == 1_000_000
    assert recs[-1]["cumulative"] == 1_000_000
    assert rec["profit_rate"] == 10.0          # 1,000,000 / 10,000,000 × 100


# ── 날짜별로 따로 센다 ───────────────────────────────────────────────────────
def test_paper_is_counted_per_day_not_smeared(db, user):
    """어제 연습분이 오늘 줄에 묻어 나오면 카드가 오늘 일로 말하게 된다."""
    _instance(db, user.id, 1, is_mock=False)
    _instance(db, user.id, 2, is_mock=True)
    _exit(db, user, 2, 700_000, days_ago=1)
    _exit(db, user, 1, 200_000, days_ago=0)

    recs = _by_date(compute_user_daily_profit(db, user.id, days=5))
    today = recs[_today_key()]
    yday = recs[(datetime.now(KST).date() - timedelta(days=1)).isoformat()]

    assert today["paper_exit_count"] == 0 and today["paper_profit"] == 0
    assert yday["paper_exit_count"] == 1 and yday["paper_profit"] == 700_000


def test_real_only_customer_sees_zero_not_none(db, user):
    """실계좌만 굴린 고객 — 갈랐고 연습분이 0 이다. 화면은 그때 아무 말도 안 한다."""
    _instance(db, user.id, 1, is_mock=False)
    _exit(db, user, 1, 120_000)

    rec = _by_date(compute_user_daily_profit(db, user.id, days=3))[_today_key()]
    assert rec["paper_exit_count"] == 0
    assert rec["paper_profit"] == 0


def test_days_without_any_exit_are_zero_when_split_succeeded(db, user):
    """청산이 하루도 없던 날도 «갈랐다» 는 사실은 같다 — 0 이지 None 이 아니다."""
    _instance(db, user.id, 1, is_mock=False)
    _exit(db, user, 1, 10_000, days_ago=0)

    recs = _by_date(compute_user_daily_profit(db, user.id, days=4))
    old = recs[(datetime.now(KST).date() - timedelta(days=3)).isoformat()]
    assert old["paper_exit_count"] == 0 and old["paper_profit"] == 0


# ── 통화를 섞지 않는다 ───────────────────────────────────────────────────────
def test_paper_share_is_in_krw_like_the_total(db, user):
    """연습분도 합계와 **같은 자**로 환산한다 — 안 그러면 두 수가 단위가 다르다."""
    _instance(db, user.id, 2, is_mock=True)
    _exit(db, user, 2, 100.0, asset_class="us_stock")   # $100 → 135,000원

    rec = _by_date(compute_user_daily_profit(db, user.id, days=3))[_today_key()]
    assert rec["profit"] == 135_000
    assert rec["paper_profit"] == 135_000


# ── 못 갈랐으면 단정하지 않는다 ──────────────────────────────────────────────
def test_unknown_split_is_none_not_zero(db, user, monkeypatch):
    """★「0건」 과 「못 갈랐다」 는 다른 말이다(§178)★ 화면은 None 이면 침묵한다."""
    _instance(db, user.id, 1, is_mock=False)
    _exit(db, user, 1, 50_000)
    monkeypatch.setattr(profit_aggregator, "_paper_instance_ids", lambda db, uid: None)

    rec = _by_date(compute_user_daily_profit(db, user.id, days=3))[_today_key()]
    assert rec["profit"] == 50_000             # 숫자는 여전히 나온다
    assert rec["paper_profit"] is None
    assert rec["paper_exit_count"] is None


def test_no_exits_at_all_still_splits(db, user):
    """청산이 0 건이면 가를 것이 없다 — 계좌 표를 읽지 않아도 0 이다(«못 갈랐다» 아님)."""
    recs = compute_user_daily_profit(db, user.id, days=2)
    assert all(r["paper_exit_count"] == 0 and r["paper_profit"] == 0 for r in recs)


# ── 남의 계좌를 내 연습분으로 세지 않는다 ────────────────────────────────────
def test_other_users_mock_account_is_not_mine(db, user):
    """계좌 표는 `user_id` 로 거른다 — 남의 모의계좌 id 가 겹쳐도 내 것이 아니다."""
    other = User(email="z@x.com", username="z", hashed_password="x")
    db.add(other)
    db.commit()
    _instance(db, other.id, 9, is_mock=True)   # 남의 모의계좌
    _instance(db, user.id, 1, is_mock=False)
    _exit(db, user, 9, 400_000)                # 내 청산인데 instance 는 남의 것

    rec = _by_date(compute_user_daily_profit(db, user.id, days=3))[_today_key()]
    assert rec["profit"] == 400_000
    assert rec["paper_exit_count"] == 0        # 내 모의계좌가 아니다


# ── 응답 계약 ────────────────────────────────────────────────────────────────
def test_schema_carries_the_two_fields(db, user):
    """`ProfitRecord` 가 두 필드를 실어야 폰까지 간다 — 안 실으면 화면은 못 받는다."""
    from app.schemas.schemas import ProfitRecord

    _instance(db, user.id, 2, is_mock=True)
    _exit(db, user, 2, 60_000)
    rec = _by_date(compute_user_daily_profit(db, user.id, days=2))[_today_key()]
    model = ProfitRecord(**rec)

    assert model.paper_profit == 60_000
    assert model.paper_exit_count == 1
