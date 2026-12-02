"""주간 보고서 통화·KST 집계창 회귀 (2026-08-27).

대상: app/services/weekly_report.build_weekly_report

고쳐진 결함 둘:
  ① 통화 혼합 — 자산군을 안 보고 realized_pnl 을 통째 합산해 "{원}" 을 붙였다.
     국내 100,000원 + 미국 $50 → "100,050원" (달러가 1/1350 로 뭉개짐).
  ② 집계창이 `now - 7일` 이라 KST 캘린더가 아니었다. 제목은 "08/20 ~ 08/27"
     이라 적으면서 창은 08/20 09:00(월 09:00 발송) 부터라, 그 날 00:00~09:00 의
     결제·가입·청산이 그 주에서 빠지고 다음 주 창은 더 뒤라 ★어느 주에도
     안 나왔다★.

환율은 FX_USD_KRW 로 고정해 결과가 흔들리지 않게 한다.
"""
import os
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import ScheduledStrategy, User
from app.models.payment import Payment
from app.services import fx_rate
from app.services.weekly_report import build_weekly_report

KST = timezone(timedelta(hours=9))
RATE = 1350.0


@pytest.fixture(autouse=True)
def fixed_fx(monkeypatch):
    """환율 고정 — 네트워크·캐시에 의존하지 않는다."""
    monkeypatch.setenv("FX_USD_KRW", str(RATE))
    fx_rate._cache.clear()
    yield
    fx_rate._cache.clear()


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    s = Session()
    s.add(User(id=1, username="alice", email="a@t.com", hashed_password="x", is_active=True))
    s.commit()
    yield s
    s.close()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _kst_day_at(days_ago: int, hour: int, minute: int = 0) -> datetime:
    """KST 캘린더 기준 `days_ago` 일 전 `hour`시 → naive UTC(SQLite 저장 형식).

    ★'now 기준 상대'가 아니라 KST 절대 시각으로 고정한다★ 그러지 않으면
    새벽에 도는 회차마다 경계 판정이 흔들린다.
    """
    kst_midnight = datetime.now(KST).replace(hour=0, minute=0, second=0, microsecond=0)
    d = kst_midnight - timedelta(days=days_ago)
    return d.replace(hour=hour, minute=minute).astimezone(timezone.utc).replace(tzinfo=None)


_SEQ = {"n": 0}


def _add_exit(db, *, asset_class, pnl, exit_at):
    _SEQ["n"] += 1
    now = datetime.now(timezone.utc)
    db.add(ScheduledStrategy(
        user_id=1,
        instance_id=_SEQ["n"],
        symbol="TST",
        asset_class=asset_class,
        status="exited",
        realized_pnl=pnl,
        exit_filled_at=exit_at,
        expires_at=now + timedelta(days=1),
        user_consent_at=now,
    ))
    db.commit()


# ── ① 통화 ────────────────────────────────────────────────────────────────

def test_us_stock_pnl_is_converted_to_krw(db):
    """미국주식 $50 은 67,500원으로 환산돼야 한다 — '50원' 이 아니다."""
    _add_exit(db, asset_class="us_stock", pnl=50.0, exit_at=_kst_day_at(2, 3))
    text = build_weekly_report(db, days=7)
    assert "· 실현손익 합계: +67,500원" in text
    assert "+50원" not in text


def test_mixed_currency_sums_in_krw(db):
    """국내 100,000원 + 미국 $50 = 167,500원 (예전엔 '100,050원')."""
    _add_exit(db, asset_class="stock", pnl=100000.0, exit_at=_kst_day_at(1, 10))
    _add_exit(db, asset_class="us_stock", pnl=50.0, exit_at=_kst_day_at(1, 3))
    text = build_weekly_report(db, days=7)
    assert "· 실현손익 합계: +167,500원" in text
    assert "100,050" not in text


def test_futures_usdt_is_converted(db):
    """선물(USDT 정산) 도 환산 대상."""
    _add_exit(db, asset_class="futures", pnl=10.0, exit_at=_kst_day_at(1, 12))
    text = build_weekly_report(db, days=7)
    assert "· 실현손익 합계: +13,500원" in text


def test_krw_crypto_is_not_converted(db):
    """업비트 원화마켓(crypto)은 원화 정산 — 환산하지 않는다."""
    _add_exit(db, asset_class="crypto", pnl=30000.0, exit_at=_kst_day_at(1, 2))
    text = build_weekly_report(db, days=7)
    assert "· 실현손익 합계: +30,000원" in text
    assert "원화 환산" not in text


def test_fx_note_only_when_converted(db):
    """환산이 실제 일어났을 때만 환율을 밝힌다(검산 가능해야 하고, 없는 환산을 말해도 안 된다)."""
    _add_exit(db, asset_class="us_stock", pnl=50.0, exit_at=_kst_day_at(2, 3))
    text = build_weekly_report(db, days=7)
    assert "원화 환산, 1 USD=1,350원" in text


def test_domestic_only_has_no_fx_note(db):
    _add_exit(db, asset_class="stock", pnl=100000.0, exit_at=_kst_day_at(2, 10))
    text = build_weekly_report(db, days=7)
    assert "원화 환산" not in text


def test_negative_pnl_keeps_sign(db):
    _add_exit(db, asset_class="us_stock", pnl=-20.0, exit_at=_kst_day_at(2, 3))
    text = build_weekly_report(db, days=7)
    assert "· 실현손익 합계: -27,000원" in text


def test_no_exits_does_not_invent_a_number(db):
    """청산 0건이면 손익 숫자를 만들어 내지 않는다(§178)."""
    text = build_weekly_report(db, days=7)
    assert "· 실현손익 합계: — (청산 없음)" in text
    assert "0원" not in text.split("실현손익 합계")[1]


# ── ② KST 집계창 ─────────────────────────────────────────────────────────

def test_exit_at_dawn_of_window_start_day_is_included(db):
    """창 시작일 새벽 03:00 KST 청산 — 예전엔 어느 주 보고서에도 안 나왔다."""
    _add_exit(db, asset_class="us_stock", pnl=50.0, exit_at=_kst_day_at(7, 3))
    text = build_weekly_report(db, days=7)
    assert "· 청산 1건" in text
    assert "· 실현손익 합계: +67,500원" in text


def test_exit_before_window_is_excluded(db):
    """창 시작일 하루 전은 제외 — 창을 넓히는 것이 아니라 KST 자정에 맞추는 것이다."""
    _add_exit(db, asset_class="stock", pnl=99000.0, exit_at=_kst_day_at(8, 23))
    text = build_weekly_report(db, days=7)
    assert "· 청산 0건" in text


def test_payment_at_dawn_of_window_start_day_is_included(db):
    """새벽 카드결제도 마찬가지 — 매출이 어느 주에도 안 잡히면 안 된다(§178)."""
    db.add(Payment(user_id=1, order_id="dawn", order_name="플랜", amount=99000,
                   status="done", plan_type="pro", paid_at=_kst_day_at(7, 4)))
    db.commit()
    text = build_weekly_report(db, days=7)
    assert "실결제(결제원장): 1건 / 99,000원" in text


def test_week_label_matches_the_window(db):
    """제목의 시작 날짜 = 실제 창의 시작 날짜(KST)."""
    start_kst = (datetime.now(KST).replace(hour=0, minute=0, second=0, microsecond=0)
                 - timedelta(days=7))
    text = build_weekly_report(db, days=7)
    assert f"({start_kst:%m/%d} ~ " in text
