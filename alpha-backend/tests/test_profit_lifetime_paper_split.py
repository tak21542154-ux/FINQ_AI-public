"""전 기간 누적 실현손익이 «모의투자 몫» 을 갈라 밝히는가 (2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ).

★왜 생겼나★ `compute_user_lifetime_realized` 는 계좌를 한 번도 안 보고 예약매매
청산을 전부 더했다. 예약매매는 **모의 브로커에서도 그대로 돈다** — 그래서 연습으로
낸 손익이 실계좌 손익과 한 수로 더해져 고객 화면(폰 수익현황 탭 · PC 수익추이 탭)의
「전 기간 누적 실현손익」 에 찍혔다. 모의투자로 +125만원을 본 고객은 그 돈을 찾을
수 없다(§178).

★빼지 않고 갈라 적는다★ 합계는 한 원도 바뀌지 않는다(빼면 그 청산이 화면에서
통째로 사라진다). 장 마감 알림(`closing_pnl`)이 같은 이유로 같은 길을 골랐고,
판정도 같은 `TradingInstance.is_mock` 한 벌이다 — 이 파일이 그 세 가지
(합계 불변 · 연습분 분리 · 못 갈랐을 때 단정하지 않음)를 잠근다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import Account, ScheduledStrategy, TradingInstance, User
from app.services import profit_aggregator
from app.services.profit_aggregator import compute_user_lifetime_realized

KST = timezone(timedelta(hours=9))


@pytest.fixture(autouse=True)
def _fixed_fx(monkeypatch):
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
    """계좌 한 개. ★기본값을 쓰지 않는다★ — 모델 기본값(`is_mock=True`)에 기대면
    시험이 저도 모르게 갈래를 뒤집는다."""
    db.add(TradingInstance(id=instance_id, user_id=user_id, name="계좌",
                           broker_type="kis", asset_class="stock",
                           account_no="X", status="running", is_mock=is_mock))
    db.commit()


def _exit(db, user, instance_id, pnl, asset_class="stock", days_ago=3):
    when = datetime.now(KST) - timedelta(days=days_ago)
    other = datetime.now(timezone.utc).replace(tzinfo=None)
    db.add(ScheduledStrategy(
        user_id=user.id, instance_id=instance_id, symbol="005930",
        asset_class=asset_class, status="exited", realized_pnl=pnl,
        exit_filled_at=when.astimezone(timezone.utc).replace(tzinfo=None),
        expires_at=other, user_consent_at=other,
    ))
    db.commit()


# ── 합계는 한 원도 안 바뀐다 ─────────────────────────────────────────────────
def test_total_unchanged_paper_is_disclosed_not_subtracted(db, user):
    """★빼면 고객 돈이 화면에서 사라진다★ 합계에 그대로 두고 몫만 밝힌다."""
    _instance(db, user.id, 1, is_mock=False)
    _instance(db, user.id, 2, is_mock=True)
    _exit(db, user, 1, 250_000.0)
    _exit(db, user, 2, 1_000_000.0)

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 1_250_000, "합계는 종전 그대로"
    assert life["exit_count"] == 2
    assert life["paper_realized"] == 1_000_000
    assert life["paper_exit_count"] == 1


def test_real_only_customer_sees_zero_paper(db, user):
    """실계좌만 굴린 고객(대다수) — 0건이라 화면은 한 글자도 안 낸다."""
    _instance(db, user.id, 1, is_mock=False)
    _exit(db, user, 1, 300_000.0)

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 300_000
    assert life["paper_exit_count"] == 0
    assert life["paper_realized"] == 0


def test_paper_only_customer_all_of_it_is_practice(db, user):
    """모의투자만 굴린 고객 — 누적 실현손익 전부가 연습분이다."""
    _instance(db, user.id, 7, is_mock=True)
    _exit(db, user, 7, 125_000.0)
    _exit(db, user, 7, -25_000.0)

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 100_000
    assert life["paper_realized"] == 100_000
    assert life["paper_exit_count"] == 2


def test_paper_amount_is_converted_like_the_total(db, user):
    """★연습분도 같은 자로 잰다★ 미국주식 청산은 합계와 같은 환율로 환산된다 —
    한쪽만 원본 통화로 두면 「합계 중 얼마」 라는 말이 성립하지 않는다."""
    _instance(db, user.id, 3, is_mock=True)
    _exit(db, user, 3, 100.0, asset_class="us_stock")

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 135_000
    assert life["paper_realized"] == 135_000, "합계와 같은 환율(1 USD=1,350원)"


def test_unknown_account_is_not_called_paper(db, user):
    """★계좌 행을 못 찾은 청산을 모의라고 단정하지 않는다★ 실계좌라고도 하지 않는다 —
    합계에는 그대로 있고 연습분에만 안 들어간다."""
    _exit(db, user, 99, 40_000.0)  # `TradingInstance` 행이 없다

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 40_000
    assert life["paper_exit_count"] == 0


def test_other_users_mock_account_does_not_leak(db, user):
    """★남의 모의계좌로 내 청산을 연습분이라 하지 않는다★ 계좌 조회는 내 것만 본다."""
    other = User(email="z@x.com", username="z", hashed_password="x")
    db.add(other)
    db.commit()
    _instance(db, other.id, 5, is_mock=True)
    _exit(db, user, 5, 70_000.0)  # 내 청산인데 계좌는 남의 모의계좌 id

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 70_000
    assert life["paper_exit_count"] == 0, "내 계좌 표에 없는 id 는 '못 찾음' 이다"


# ── 못 갈랐으면 0건이라 하지 않는다 ──────────────────────────────────────────
def test_split_failure_says_none_not_zero(db, user, monkeypatch):
    """★「모의투자 0건」 과 「가르지 못했다」 는 다른 말이다(§178)★
    계좌 표를 못 읽으면 `None` 이고, 화면은 그때 종전과 같이 아무 말도 안 한다."""
    _instance(db, user.id, 1, is_mock=True)
    _exit(db, user, 1, 500_000.0)
    monkeypatch.setattr(
        profit_aggregator, "_paper_instance_ids", lambda *a, **k: None
    )

    life = compute_user_lifetime_realized(db, user.id)
    assert life["realized"] == 500_000, "합계는 그대로 낸다 — 가르기 실패로 돈을 지우지 않는다"
    assert life["paper_exit_count"] is None
    assert life["paper_realized"] is None


def test_paper_ids_helper_returns_none_when_table_unreadable(db, user):
    """계좌 표 조회가 깨지면 빈 집합이 아니라 `None` 이다(=가르지 못했다)."""
    class _Broken:
        def query(self, *a, **k):
            raise RuntimeError("no such table")

    assert profit_aggregator._paper_instance_ids(_Broken(), user.id) is None


# ── 장 마감 알림과 같은 자를 쓴다 ────────────────────────────────────────────
def test_same_ruler_as_closing_notification():
    """★판정이 갈리면 같은 계좌를 푸시와 화면이 다르게 센다★
    둘 다 `TradingInstance.is_mock` 하나를 본다는 것을 못질한다."""
    import inspect
    from app.services import closing_pnl
    assert "TradingInstance.is_mock" in inspect.getsource(closing_pnl.compute_closing_pnl)
    assert "TradingInstance.is_mock" in inspect.getsource(
        profit_aggregator._paper_instance_ids
    )
