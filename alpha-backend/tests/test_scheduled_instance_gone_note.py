# -*- coding: utf-8 -*-
"""계좌를 지우면 그 계좌에 물린 예약매매가 «말없이» 영원히 아무것도 안 했다.

★고객이 겪던 일★
    `DELETE /api/instances/{id}` 는 인스턴스 행만 지우고 그 계좌에 물린
    `ScheduledStrategy` 는 **손대지 않는다**(`instances.py` — 일부러 그렇다.
    전략 상태를 서버가 임의로 바꾸는 것은 실매매에 닿는다). 그래서 전략은
    `ACTIVE_STATUSES` 로 남아 30초마다 평가되는데, 말해 주는 자리가 0곳이었다:
      ⑴ 엔진 `_evaluate_one` — `if not inst: return` 으로 **한 글자도 안 남겼다.**
         `last_check_at`·`last_check_note` 가 그 자리에서 얼어붙는다(한 번도
         다른 갈래를 안 탄 전략은 아예 `NULL` 로 남는다).
      ⑵ 목록 라우트 `_with_instance_state` — `if inst is None: continue` 라
         `instance_notice` 가 빈 채로 내려갔다.
    고객 화면에는 「감시중」만 뜬다 — 왜 영영 아무 일도 안 일어나는지 알 길이
    없다(§178 — 조용한 무동작은 장애와 구분되지 않는다).

★이 파일이 재는 것★
  ㉠ 인스턴스 행이 없을 때 엔진이 실제로 사유를 남기는가(진짜 sqlite 로).
  ㉡ 그 사유가 30초 폴링에 DB 를 두들기지 않는가(throttle).
  ㉢ 인스턴스가 «있는» 전략에는 이 문장이 안 붙는가(없는 문제를 만들지 않는다).
  ㉣ 목록이 같은 사실을 화면에 싣는가 — 그리고 **같은 상수**를 쓰는가(베끼면 갈린다).
  ㉤ 말하지 «않는» 것 — 취소·정지했다고 하지 않는다(전략 상태는 0줄 안 바꾼다).
"""

import asyncio
import inspect
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


GONE = eng.INSTANCE_GONE_NOTICE


@pytest.fixture
def db_env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)

    updates = []

    @event.listens_for(engine, "after_cursor_execute")
    def _count(conn, cursor, statement, params, context, executemany):  # noqa: ANN001
        if statement.lstrip().upper().startswith("UPDATE SCHEDULED_STRATEGIES"):
            updates.append(statement)

    yield Session, updates
    engine.dispose()


def _seed(Session, tag, instance_id, make_instance=False):
    """전략 한 줄. `make_instance=False` 면 **인스턴스 행이 없는** 상태다."""
    db = Session()
    try:
        u = m.User(username=tag, email=tag + "@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        if make_instance:
            db.add(m.TradingInstance(
                id=instance_id, user_id=u.id, name="테스트계좌",
                broker_type="kis", account_no="1234567890", is_mock=False,
                asset_class="stock", status="running",
            ))
            db.commit()
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=instance_id, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=1,
            take_profit_pct=2.0, stop_loss_pct=99.0, use_market_exit=True,
            status="pending_entry", expires_at=now + timedelta(days=7),
            user_consent_at=now,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _row(Session, sid):
    db = Session()
    try:
        return db.query(m.ScheduledStrategy).filter(
            m.ScheduledStrategy.id == sid).first()
    finally:
        db.close()


# ── ㉠ 엔진이 실제로 말하는가 ──────────────────────────────────────────────

def test_지워진_계좌의_전략은_사유를_남긴다(db_env):
    """★이 회차의 핵심★ 종전에는 여기서 아무것도 안 남았다."""
    Session, _ = db_env
    sid = _seed(Session, "gone1", instance_id=999_001)

    asyncio.run(eng._evaluate_one(_row(Session, sid)))

    s = _row(Session, sid)
    assert s.last_check_note == GONE, (
        "지워진 계좌인데 점검 사유가 비어 있다 — 고객은 이유를 못 본다")
    assert s.last_check_at is not None, "사유만 있고 «언제» 가 없다"


def test_전략_상태는_한_줄도_안_바꾼다(db_env):
    """말은 하되 손은 안 댄다 — 상태 변경은 실매매에 닿는 판단이다."""
    Session, _ = db_env
    sid = _seed(Session, "gone2", instance_id=999_002)
    asyncio.run(eng._evaluate_one(_row(Session, sid)))
    assert _row(Session, sid).status == "pending_entry"


# ── ㉡ 30초 폴링이 DB 를 두들기지 않는가 ───────────────────────────────────

def test_스무번_돌아도_쓰기는_한_번이다(db_env):
    """지워진 계좌는 다시 안 생긴다 — 문장이 영원히 같으므로 throttle 이 든다."""
    Session, updates = db_env
    sid = _seed(Session, "gone3", instance_id=999_003)
    updates.clear()
    for _ in range(20):
        asyncio.run(eng._evaluate_one(_row(Session, sid)))
    assert len(updates) == 1, "UPDATE {}번 — 1번이어야 한다".format(len(updates))


def test_호출부에_throttle_이_실제로_눌려_있다():
    """소스에서 직접 확인한다 — 빠지면 하루 2,880번 같은 UPDATE 가 나간다."""
    src = inspect.getsource(eng._evaluate_one)
    i = src.index("INSTANCE_GONE_NOTICE")
    assert "throttle_sec=300" in src[i:i + 80], "throttle 이 안 눌렸다"


# ── ㉢ 없는 문제를 만들지 않는다 ───────────────────────────────────────────

def test_계좌가_있으면_이_문장은_안_나온다(db_env):
    """인스턴스 행이 살아 있으면 다른 갈래가 답한다."""
    Session, _ = db_env
    sid = _seed(Session, "gone4", instance_id=999_004, make_instance=True)

    with patch("app.adapters.unified_registry.UnifiedRegistry.get_adapter_async",
               new=AsyncMock(return_value=None)):
        asyncio.run(eng._evaluate_one(_row(Session, sid)))

    note = _row(Session, sid).last_check_note or ""
    assert note != GONE, "계좌가 멀쩡한데 «삭제됐다»고 말한다"


# ── ㉣ 목록이 같은 사실을, 같은 문장으로 싣는가 ────────────────────────────

class _FakeInst:
    def __init__(self, iid, status="running"):
        self.id, self.status = iid, status


def _fake_db(insts):
    db = MagicMock()
    db.query.return_value.filter.return_value.all.return_value = insts
    return db


def _dict(status="pending_entry", instance_id=1):
    return {"id": 11, "instance_id": instance_id, "status": status,
            "instance_status": "", "instance_notice": ""}


def test_목록이_지워진_계좌를_말한다():
    from app.api.routes.scheduled_strategy import _with_instance_state

    out = _with_instance_state(_fake_db([]), [_dict()])
    assert out[0]["instance_notice"] == GONE


def test_상태는_지어내지_않는다():
    """행이 없으니 «상태» 는 없다 — 빈 채로 둔다(§178). 말하는 것은 고지뿐이다."""
    from app.api.routes.scheduled_strategy import _with_instance_state

    out = _with_instance_state(_fake_db([]), [_dict()])
    assert out[0]["instance_status"] == ""


def test_끝난_전략에는_안_붙인다():
    """청산된 전략은 주문을 내지 않는다 — 고지 대상이 아니다."""
    from app.api.routes.scheduled_strategy import _with_instance_state

    out = _with_instance_state(_fake_db([]), [_dict("exited")])
    assert out[0]["instance_notice"] == ""


def test_행이_있는_계좌에는_이_문장을_안_붙인다():
    """이 회차가 기존 갈래를 건드리지 않았음을 함께 잰다.

    ★«고지가 아예 없다»로 재지 않는다★ `_with_instance_state` 는
    `reconcile_dead_runtimes` 로 먼저 사실을 맞추므로, 런타임이 없는
    'running' 행은 그 자리에서 'stopped' 로 정정되고 **종전부터 있던**
    `INSTANCE_NOT_RUNNING_NOTICE` 가 붙는다(그것을 재는 자리는
    `test_scheduled_instance_notice.py` 다). 여기서 못박는 것은 하나다 —
    **행이 있는데 «삭제됐다»고 말하지 않는다.**
    """
    from app.api.routes.scheduled_strategy import _with_instance_state

    out = _with_instance_state(_fake_db([_FakeInst(1, "running")]), [_dict()])
    assert out[0]["instance_notice"] != GONE
    assert out[0]["instance_status"] != "", "행이 있으면 상태를 말한다"


def test_문장을_두_벌로_적지_않았다():
    """★베끼면 다음번에 한쪽만 낡는다★ 라우트가 엔진 상수를 그대로 쓴다."""
    import app.api.routes.scheduled_strategy as route

    assert route.INSTANCE_GONE_NOTICE is eng.INSTANCE_GONE_NOTICE
    assert "이 전략이 연결됐던 계좌" not in inspect.getsource(route._with_instance_state)


# ── ㉤ 말하지 «않는» 것 ────────────────────────────────────────────────────

@pytest.mark.parametrize("word", ["취소했", "정지했", "자동매매", "복구", "재개"])
def test_안_한_일을_했다고_하지_않는다(word):
    """이 갈래는 전략 상태를 0줄 바꾸지 않는다 — 한 일만 말한다(§178)."""
    assert word not in GONE


def test_무엇이_일어났고_무엇을_하면_되는지_적혀_있다():
    assert "삭제" in GONE, "왜 아무 일도 안 일어나는지가 없다"
    assert "새로 등록" in GONE, "고객이 할 수 있는 일이 없다"
