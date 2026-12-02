"""「전 기간 누적 실현손익」이 ⟪확정된 수인가⟫ 를 말하는가 (2026-10-08).

★이 시험이 지키는 결함 — 소스로 따라갔다(추측 0건)★
실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로 닫고
`realized_pnl` 을 ⟪그 시점 현재가⟫ 로 계산해 넣는다
(`scheduled_strategy_engine:2698~2732` · `exit_fill_confirmed = False` ·
`exit_fill_source='assumed_ack'`) · 뒤에 재폴링·대사가 **진짜 체결가로 되쓴다**
(`_sync_strategy_fill:958~963`).

바로 앞 조각(`92e5b5ad8`·`888feeba3`)이 「오늘 PnL」 합계에 그 사실을 세워
폰 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 코파일럿 넷이 적게 했다.
그런데 ★전 기간 누계★(`compute_user_lifetime_realized` → PC 「누적 실현손익」
카드)는 `exit_fill_confirmed` grep ★0건★ 이라 같은 사실을 0글자로 두고 있었다.

★합계는 한 원도 바꾸지 않는다★ `paper_realized` 와 같은 규약이다 — 갈라
적기만 한다. 아래 시험이 그 둘을 따로 못박는다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import ScheduledStrategy, TradingInstance, User
from app.services.portfolio_pnl_text import (
    PNL_UNCONFIRMED_TAIL,
    today_pnl_unconfirmed_note,
)
from app.services.profit_aggregator import compute_user_lifetime_realized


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


def _inst(db, user, *, mock: bool = False) -> TradingInstance:
    i = TradingInstance(
        user_id=user.id, name="A", broker_type="kiwoom",
        asset_class="stock", is_mock=mock, status="stopped", account_no="A-0001",
    )
    db.add(i)
    db.flush()
    return i


def _exited(db, user, pnl: float, confirmed: bool, *, days_ago: int = 0,
            mock: bool = False, asset_class: str = "stock"):
    """청산된 행 하나. `confirmed=False` 가 「접수만 된」 청산이다."""
    when = datetime.now(timezone.utc) - timedelta(days=days_ago)
    row = ScheduledStrategy(
        user_id=user.id,
        instance_id=_inst(db, user, mock=mock).id,
        symbol="005930",
        asset_class=asset_class,
        status="exited",
        expires_at=datetime.now(timezone.utc) + timedelta(days=1),
        user_consent_at=when,
        user_consent_ip="127.0.0.1",
        user_consent_text="시스템 트레이딩 사전 동의",
        exit_filled_at=when,
        realized_pnl=pnl,
        exit_fill_confirmed=confirmed,
        exit_fill_source="broker" if confirmed else "assumed_ack",
    )
    db.add(row)
    db.flush()
    return row


# ── 집계가 세는가 ────────────────────────────────────────────────────────────

def test_all_confirmed_says_nothing(db):
    """전부 확정된 회는 ★한 글자도 달라지지 않는다★ — 고지는 0글자다."""
    u = _user(db)
    _exited(db, u, 100_000.0, confirmed=True, days_ago=3)
    out = compute_user_lifetime_realized(db, u.id)
    assert out["unconfirmed_exits"] == 0
    assert out["realized_confirmed"] is True
    assert out["realized_notice"] == ""


def test_no_exit_at_all_says_nothing(db):
    """청산이 0건인 고객에게도 0글자다 — 빈 상태에 경고를 세우지 않는다."""
    u = _user(db)
    out = compute_user_lifetime_realized(db, u.id)
    assert out["exit_count"] == 0
    assert out["unconfirmed_exits"] == 0
    assert out["realized_confirmed"] is True
    assert out["realized_notice"] == ""


def test_unconfirmed_is_counted(db):
    """접수만 된 청산을 ★센다★ — 그 수가 고지에 그대로 들어간다."""
    u = _user(db)
    _exited(db, u, 500_000.0, confirmed=False, days_ago=1)
    out = compute_user_lifetime_realized(db, u.id)
    assert out["unconfirmed_exits"] == 1
    assert out["realized_confirmed"] is False
    assert "1건" in out["realized_notice"]
    assert PNL_UNCONFIRMED_TAIL in out["realized_notice"]


def test_counts_only_the_unconfirmed_ones(db):
    """확정·미확정이 섞이면 ★미확정만★ 센다."""
    u = _user(db)
    _exited(db, u, 100_000.0, confirmed=True, days_ago=5)
    _exited(db, u, 200_000.0, confirmed=False, days_ago=4)
    _exited(db, u, 300_000.0, confirmed=False, days_ago=2)
    out = compute_user_lifetime_realized(db, u.id)
    assert out["exit_count"] == 3
    assert out["unconfirmed_exits"] == 2
    assert "2건" in out["realized_notice"]


def test_none_column_counts_as_unconfirmed(db):
    """`exit_fill_confirmed` 가 **NULL** 인 옛 행은 ⟪확정⟫ 이라 적지 않는다.

    모델 기본값은 `False` 지만 마이그레이션으로 칸이 생긴 뒤의 옛 행은 NULL 일
    수 있다 — 거기서 「확정됐습니다」 로 읽으면 이 결함 그대로다(§178).
    """
    u = _user(db)
    row = _exited(db, u, 50_000.0, confirmed=True, days_ago=7)
    row.exit_fill_confirmed = None
    db.flush()
    out = compute_user_lifetime_realized(db, u.id)
    assert out["unconfirmed_exits"] == 1
    assert out["realized_confirmed"] is False


# ── 합계·이웃 칸이 한 원도 안 바뀌는가 ───────────────────────────────────────

def test_sum_is_unchanged_by_this_piece(db):
    """★확정 전 손익을 빼 버리지 않는다★ — 빼는 것도 거짓이다."""
    u = _user(db)
    _exited(db, u, 100_000.0, confirmed=True, days_ago=3)
    _exited(db, u, 400_000.0, confirmed=False, days_ago=1)
    out = compute_user_lifetime_realized(db, u.id)
    assert out["realized"] == 500_000
    assert out["exit_count"] == 2


def test_paper_split_still_works(db):
    """이웃 칸(`paper_realized`)이 ★그대로★ 갈라진다 — 같은 루프를 건드렸다."""
    u = _user(db)
    _exited(db, u, 100_000.0, confirmed=True, days_ago=3, mock=True)
    _exited(db, u, 200_000.0, confirmed=False, days_ago=2, mock=False)
    out = compute_user_lifetime_realized(db, u.id)
    assert out["paper_exit_count"] == 1
    assert out["paper_realized"] == 100_000
    assert out["unconfirmed_exits"] == 1


def test_dates_still_work(db):
    """구간(`first/last_exit_date`)·`undated_count` 도 그대로다."""
    u = _user(db)
    _exited(db, u, 10_000.0, confirmed=True, days_ago=2)
    row = _exited(db, u, 20_000.0, confirmed=False, days_ago=0)
    row.exit_filled_at = None
    db.flush()
    out = compute_user_lifetime_realized(db, u.id)
    assert out["undated_count"] == 1
    assert out["first_exit_date"] is not None
    assert out["unconfirmed_exits"] == 1


# ── 문장을 서버가 짓는가(화면이 또 짓지 않게) ────────────────────────────────

def test_notice_is_the_same_one_copy_as_the_other_four_channels(db):
    """★새 어휘 0단어★ 폰·텔레그램 둘·코파일럿이 쓰는 그 한 벌과 글자까지 같다."""
    u = _user(db)
    _exited(db, u, 1_000.0, confirmed=False, days_ago=1)
    _exited(db, u, 2_000.0, confirmed=False, days_ago=1)
    out = compute_user_lifetime_realized(db, u.id)
    assert out["realized_notice"] == today_pnl_unconfirmed_note(2)


def test_aggregator_does_not_write_the_sentence_itself():
    """집계가 문장을 **손으로 적지 않는다** — 적으면 네 채널과 갈린다."""
    import pathlib
    src = pathlib.Path("app/services/profit_aggregator.py").read_text(encoding="utf-8")
    body = src.split("def compute_user_lifetime_realized", 1)[1]
    assert "청산 체결 확인 중" not in body
    assert "today_pnl_unconfirmed_note(unconfirmed)" in body
