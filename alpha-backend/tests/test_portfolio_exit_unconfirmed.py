"""「오늘 PnL」 합계가 ⟪확정된 실현손익인가⟫ 를 말하는가 (2026-10-08).

★이 시험이 지키는 결함 — 소스로 따라갔다(추측 0건)★
실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로 닫고
`realized_pnl` 을 ⟪그 시점 현재가⟫ 로 계산해 넣는다
(`scheduled_strategy_engine:2701~2732` · `exit_fill_source='assumed_ack'`).
재폴링·대사가 **진짜 체결가로 되쓰면**(`_sync_strategy_fill:958~963`) 그 수가
말없이 바뀐다 — 그래서 PC·폰의 전략 한 줄은 2026-09-26 부터
`lib/scheduledExitPending.EXIT_PNL_UNCONFIRMED_NOTE` 로 그것을 적는다.

그런데 **그 줄들을 더한 합계**(`summary.today_pnl_krw`)는 `exit_fill_confirmed`
를 한 번도 보지 않아, 폰 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI
코파일럿 컨텍스트가 그 합을 **확정된 실현손익처럼** 내보냈다(§178).

★합은 한 원도 바꾸지 않는다★ 이 조각은 ⟪확정이 아닌 것을 확정이라고 적지
않게⟫ 만 한다 — 아래 시험이 그 둘을 따로 못박는다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import ScheduledStrategy, TradingInstance, User
from app.services.portfolio_aggregator import build_user_portfolio
from app.services.portfolio_pnl_text import (
    PNL_UNCONFIRMED_TAIL,
    today_pnl_unconfirmed_note,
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


def _inst(db, user) -> TradingInstance:
    i = TradingInstance(
        user_id=user.id, name="A", broker_type="kiwoom",
        asset_class="stock", is_mock=True, status="stopped", account_no="A-0001",
    )
    db.add(i)
    db.flush()
    return i


def _exited(db, user, pnl: float, confirmed: bool, symbol: str = "005930"):
    """오늘 청산된 행 하나. `confirmed=False` 가 「접수만 된」 청산이다."""
    row = ScheduledStrategy(
        user_id=user.id,
        instance_id=_inst(db, user).id,
        symbol=symbol,
        asset_class="stock",
        status="exited",
        expires_at=datetime.now(timezone.utc) + timedelta(days=1),
        user_consent_at=datetime.now(timezone.utc),
        user_consent_ip="127.0.0.1",
        user_consent_text="시스템 트레이딩 사전 동의",
        exit_filled_at=datetime.now(timezone.utc),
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
    _exited(db, u, 100_000.0, confirmed=True)
    s = build_user_portfolio(db, u)["summary"]
    assert s["today_pnl_confirmed"] is True
    assert s["unconfirmed_exits"] == 0
    assert s["today_pnl_notice"] == ""


def test_unconfirmed_exit_is_counted_and_said(db):
    """접수만 된 청산이 섞이면 건수를 세고 그 문장을 싣는다."""
    u = _user(db)
    _exited(db, u, 100_000.0, confirmed=True)
    _exited(db, u, 400_000.0, confirmed=False, symbol="000660")
    s = build_user_portfolio(db, u)["summary"]
    assert s["today_pnl_confirmed"] is False
    assert s["unconfirmed_exits"] == 1
    assert "1건" in s["today_pnl_notice"]
    assert PNL_UNCONFIRMED_TAIL in s["today_pnl_notice"]


def test_sum_is_not_changed_by_this_piece(db):
    """★합계는 한 원도 바뀌지 않는다★ 확정 전 손익을 빼 버리면 그것도 거짓이다."""
    u = _user(db)
    _exited(db, u, 100_000.0, confirmed=True)
    _exited(db, u, 400_000.0, confirmed=False, symbol="000660")
    snap = build_user_portfolio(db, u)
    assert snap["summary"]["today_pnl_krw"] == 500_000.0
    assert snap["scheduled"]["realized_pnl_krw_today"] == 500_000.0
    assert snap["scheduled"]["exited_today"] == 2
    # `scheduled` 칸도 `summary` 와 **같은 수**다 — 두 칸이 갈라지면 어느 쪽을
    # 읽는 화면이냐에 따라 고객이 다른 말을 듣는다.
    assert snap["scheduled"]["unconfirmed_exits"] == 1


def test_old_row_without_confirmation_is_treated_as_unconfirmed(db):
    """칸이 NULL 인 옛 행은 ⟪확인된 적이 없다⟫ — 라우트 `_to_dict` 와 같은 잣대다."""
    u = _user(db)
    row = _exited(db, u, 70_000.0, confirmed=True)
    row.exit_fill_confirmed = None
    db.flush()
    s = build_user_portfolio(db, u)["summary"]
    assert s["unconfirmed_exits"] == 1
    assert s["today_pnl_confirmed"] is False


def test_yesterday_exit_is_not_counted(db):
    """어제 청산은 ⟪오늘 PnL⟫ 이 아니다 — 고지도 서지 않는다."""
    u = _user(db)
    row = _exited(db, u, 900_000.0, confirmed=False)
    row.exit_filled_at = datetime.now(timezone.utc) - timedelta(days=2)
    db.flush()
    s = build_user_portfolio(db, u)["summary"]
    assert s["unconfirmed_exits"] == 0
    assert s["today_pnl_notice"] == ""
    assert s["today_pnl_krw"] == 0.0


def test_every_snapshot_carries_the_three_fields(db):
    """청산이 0건인 고객도 세 칸을 싣는다 — 화면이 `undefined` 를 만나지 않는다."""
    s = build_user_portfolio(db, _user(db))["summary"]
    assert s["today_pnl_confirmed"] is True
    assert s["unconfirmed_exits"] == 0
    assert s["today_pnl_notice"] == ""


# ── 말 한 벌이 ⟪모르면 침묵하는가⟫ ──────────────────────────────────────────

@pytest.mark.parametrize("bad", [None, 0, -1, "", "x", object()])
def test_note_is_silent_without_a_counted_reason(bad):
    """세어진 건수가 없으면 0글자다 — 「확인 중이다」 를 단정하지 않는다(§178)."""
    assert today_pnl_unconfirmed_note(bad) == ""


def test_note_counts_more_than_one(db):
    """여러 건이면 그 수를 적는다 — 「일부」 같은 말은 고객이 셀 수 없다."""
    assert "3건" in today_pnl_unconfirmed_note(3)
