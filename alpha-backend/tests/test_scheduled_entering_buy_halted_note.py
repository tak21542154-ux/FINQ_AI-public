# -*- coding: utf-8 -*-
"""분할매수 중(`entering`) 전략을 매수정지하면 점검 진단이 «굳어» 거짓을 적었다.

★고친 문제(BACKLOG 조각 ᵈʳᵛ-ᵇʰᵃˡᵗ²⑶)★
    엔진의 매수정지 갈래는 셋이다 ::
      ㉮ `pending_entry` 진입 보류 — 사유를 **적는다**
      ㉯ `entering` 남은 분할매수 조각 보류 — `_record_check` 없이 그냥 `return`
      ㉰ `entered` 물타기 건너뛰기 — 아래 매도 평가가 계속 돌며 제 문장을 쓴다

    ㉯ 만 아무것도 안 썼다. `last_check_note` 는 **직전 문장에 그대로 남으므로**,
    휴장·장외에서 들어온 「남은 분할매수 조각은 10/02(목) 09:00 부터 이어집니다」가
    매수정지를 켜 둔 내내 카드에 서 있었다 — 사실은 해제할 때까지 **한 조각도**
    나가지 않는다. 같은 카드에 「⏸ 매수정지」 배지가 함께 서므로(`ᵈʳᵛ-ᵇʰᵃˡᵗ`)
    두 줄이 서로 다른 말을 했다.

이 파일이 재는 것 ::
  ㉠ 그 갈래에 실제로 `_record_check` 가 있는가(ast 로 **그 if 문 안만** 본다)
  ㉡ 문장이 ㉮ 와 다른가 — 이 고객은 이미 일부를 들고 있다
  ㉢ 굳은 거짓 문장이 실제 sqlite 에서 덮이는가
  ㉣ throttle 이 들어 하루 2,880회가 되지 않는가 · 해제는 한 박자도 안 늦는가
"""

import ast
import inspect
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


_SRC = inspect.getsource(eng)

#: 엔진이 실제로 쓰는 문장 — 지어내지 않는다. 바뀌면 이 파일이 먼저 깨진다.
ENTERING_NOTE = "매수정지 상태 — 남은 분할매수 조각을 보류했습니다. 해제하면 이어집니다."
PENDING_NOTE = "매수정지 상태 — 조건이 맞아도 신규 매수하지 않습니다."

#: 이 갈래가 굳어 버리던 «직전 문장» 의 실제 꼴(같은 갈래 바로 아래 휴장 줄).
STALE_NOTE = "휴장(추석) — 남은 분할매수 조각은 10/02(목) 09:00 부터 이어집니다."


# ── ㉠ 그 갈래 «안» 에 기록이 있는가 ─────────────────────────────────────────
#   문장만 grep 하면 다른 갈래의 것에 맞아 헛 초록이다. `_evaluate_one` 안에서
#   `if strategy.status == "entering":` 노드를 찾고, 그 첫 `if buy_halted:` 의
#   몸통만 잘라 본다.

def _entering_halt_body():
    tree = ast.parse(_SRC)
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        if node.name != "_evaluate_one":
            continue
        for st in ast.walk(node):
            if not isinstance(st, ast.If):
                continue
            seg = ast.get_source_segment(_SRC, st.test) or ""
            if 'strategy.status == "entering"' not in seg:
                continue
            for inner in st.body:
                if (isinstance(inner, ast.If)
                        and (ast.get_source_segment(_SRC, inner.test) or "").strip()
                        == "buy_halted"):
                    return ast.get_source_segment(_SRC, inner) or ""
    return None


def test_분할매수중_매수정지_갈래가_사유를_남긴다():
    """★이 파일의 본체★ 종전에는 이 갈래만 `return` 한 줄이었다."""
    body = _entering_halt_body()
    assert body, "`entering` 의 `if buy_halted:` 갈래를 못 찾았다 — 구조가 바뀌었다"
    assert "_record_check(" in body, (
        "사유를 안 남긴다 — 카드가 직전 문장(거짓)을 계속 적는다:\n" + body)
    # 소스는 두 줄로 쪼개져 있다 — 이어 붙인 실제 문장을 조각으로 본다.
    for part in ("매수정지 상태 — 남은 분할매수 조각을 보류했습니다.",
                 "해제하면 이어집니다."):
        assert part in body, (
            "문장이 바뀌었다 — 화면 문구를 다시 판단하라(" + part + "):\n" + body)


def test_그_기록은_눌려_있다():
    """매수정지는 끌 때까지 켜져 있다 — 30초 폴링이 그대로 DB 쓰기가 되면 안 된다."""
    body = _entering_halt_body()
    assert "throttle_sec=300" in body, "안 눌렸다 — 하루 2,880회 UPDATE:\n" + body


def test_문장은_진입대기_갈래와_다르다():
    """㉮ 의 고객은 «아직 안 샀고», 이 갈래의 고객은 «이미 일부를 들고 있다» —
    물어보는 것이 다르므로 같은 문장을 돌려주면 답이 되지 않는다."""
    assert ENTERING_NOTE != PENDING_NOTE
    assert "분할매수" in ENTERING_NOTE, "무엇이 걸렸는지 안 적었다"
    assert PENDING_NOTE in _SRC, "진입 대기 갈래의 문장이 바뀌었다 — 둘을 다시 보라"


def test_문장에는_시각도_현재가도_안_들어간다():
    """throttle 은 «글자 하나까지 같을 때만» 든다 — 굳은 값이어야 눌린다."""
    for ch in ("{", "현재가", ":,.2f"):
        assert ch not in ENTERING_NOTE, f"변하는 값이 들어갔다: {ch}"


# ── ㉢㉣ 실제 sqlite 로 잰다 ─────────────────────────────────────────────────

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


def _seed(Session, tag):
    """분할매수 3조각 중 1조각만 체결된 전략 — 매수정지가 걸린 그 상태."""
    db = Session()
    try:
        u = m.User(username=tag, email=tag + "@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=30,
            split_buy_count=3, buy_halted=True,
            take_profit_pct=2.0, stop_loss_pct=99.0, use_market_exit=True,
            status="entering", expires_at=now + timedelta(days=7),
            user_consent_at=now,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _note(Session, sid):
    db = Session()
    try:
        return db.query(m.ScheduledStrategy).filter(
            m.ScheduledStrategy.id == sid).first().last_check_note
    finally:
        db.close()


def test_굳은_거짓문장이_덮인다(db_env):
    """★고객이 겪던 일★ 「10/02 09:00 부터 이어집니다」 가 서 있는 카드에
    매수정지를 걸면, 그 줄이 사실을 적는 줄로 바뀐다."""
    Session, _ = db_env
    sid = _seed(Session, "stale")
    eng._record_check(sid, STALE_NOTE, throttle_sec=300)
    assert "이어집니다" in _note(Session, sid)

    eng._record_check(sid, ENTERING_NOTE, throttle_sec=300)
    got = _note(Session, sid)
    assert got == ENTERING_NOTE, "굳은 문장이 안 덮였다 — 화면이 거짓을 계속 적는다"
    assert "10/02" not in got


def test_켜_둔_내내_쓰기는_한_번이다(db_env):
    """20분치 폴링(30초 × 40)을 그대로 돌려 UPDATE 를 센다."""
    Session, updates = db_env
    sid = _seed(Session, "throttle")
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, ENTERING_NOTE, throttle_sec=300)
    assert len(updates) == 1, "UPDATE {}번 — 1번이어야 한다".format(len(updates))


def test_해제하면_그_즉시_다른_줄이_나간다(db_env):
    """매수정지를 끄면 다음 점검은 **다른 문장**이라 throttle 이 안 든다 —
    남은 조각이 다시 도는 순간을 5분 늦게 알리지 않는다."""
    Session, updates = db_env
    sid = _seed(Session, "resume")
    eng._record_check(sid, ENTERING_NOTE, throttle_sec=300)
    updates.clear()
    eng._record_check(sid, STALE_NOTE, throttle_sec=300)
    assert len(updates) == 1, "해제했는데 안 썼다 — 화면이 5분 늦는다"
    assert _note(Session, sid) == STALE_NOTE


def test_문장은_이백자를_넘지_않는다():
    """`_record_check` 는 200자에서 자른다 — 잘려 나간 문장을 고객이 읽는다."""
    assert len(ENTERING_NOTE) <= 200
