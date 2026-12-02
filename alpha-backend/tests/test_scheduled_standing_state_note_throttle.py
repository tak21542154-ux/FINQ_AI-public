# -*- coding: utf-8 -*-
"""장이 열리기도 «전에» 되돌아가는 갈래 넷이 밤낮 없이 같은 문장을 다시 썼다.

★고친 문제(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ³ᶜ¹ᵃ¹ᵃ)★
    앞 회차들이 휴장일 다섯(`482c109c4`)·장외/미국 여덟(`2cf44431a`)을
    `throttle_sec=300` 으로 눌렀다. 그런데 그 문들은 `_evaluate_one` 의
    **아래쪽**에 있다. 이 파일이 재는 넷은 그보다 **위**에서 `return` 해
    **그 throttle 에 닿지도 않는다**:

      ㉮ 어댑터가 아예 없는 계좌(`broker_unavailable_note`)
      ㉯ 키움 OCX 브릿지 미가동
      ㉰ 시세 조회 실패
      ㉱ 매수정지(`buy_halted`)

    ★그래서 이쪽이 더 나쁘다★ 장외·휴장은 **장 시간에만** 걸리지만, 이 넷은
    상태가 유지되는 한 **밤낮·주말 없이** 걸린다. 엔진 루프는 24시간 돌고
    (`run_scheduled_strategy_loop`), 주기는 30초 — 보유 중(`entered`)이면
    **10초**다. 전략 하나가 하루 2,880회(보유 중이면 8,640회)를 **글자 하나까지
    같은 문장으로** 다시 쓴다. 같은 sqlite 파일을 쓰는 주문 기록·카드 조회가
    그만큼 뒤로 밀린다.

    → 넷 전부 `throttle_sec=300`.

이 파일이 재는 것 — ㉠ 네 호출부가 실제로 눌렸는가(소스를 ast 로 전수),
㉡ 실제 sqlite 로 UPDATE 문이 몇 번 나가는가(30초·10초 폴링 둘 다),
㉢ 상태가 풀리는 순간은 한 박자도 안 늦는가(문장이 달라지면 즉시 쓴다).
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


# ── ㉠ 네 호출부가 실제로 눌려 있는가 ──────────────────────────────────────
#   문장만 재면 «고쳐 놓고 안 부르는» 꼴이 전부 초록이다. 호출을 소스에서
#   ast 로 잘라 하나씩 본다(중첩 괄호가 두 겹이라 정규식으로는 못 센다).

_SRC = inspect.getsource(eng)


def _calls_in(func_name):
    """`func_name` 안의 `_record_check(...)` 호출을 (소스조각, throttle여부)로."""
    tree = ast.parse(_SRC)
    out = []
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        if node.name != func_name:
            continue
        for call in ast.walk(node):
            if (isinstance(call, ast.Call)
                    and isinstance(call.func, ast.Name)
                    and call.func.id == "_record_check"):
                seg = ast.get_source_segment(_SRC, call) or ""
                thr = any(k.arg == "throttle_sec" for k in call.keywords)
                out.append((seg, thr))
    return out


# 이 넷은 «장 시간과 무관하게» 서 있는 상태다. 문장 조각으로 찾는다 —
# 문구가 바뀌면 이 목록이 먼저 깨져서 사람이 다시 판단하게 된다.
_STANDING = [
    "broker_unavailable_note(",
    "키움 OCX 브릿지가 실행되지 않아",
    "시세를 가져오지 못해 이번 점검을",
    "매수정지 상태 —",
]


#: ★수가 아니라 «자리»로 본다★ 종전에는 위 넷에 걸리는 호출부의 **총 개수**를
#  `== 4` 로 못박고 있었는데, 그 장부는 ⓡ 갈래가 하나 늘기만 해도 빨강이고
#  (늘어난 것은 회귀가 아닌데도다 — 형제 파일에서 실제로 그 일이 나 전수 44슬롯 중
#  42슬롯이 헛 빨강이었다: `9e8c82bf3`), ⓢ 전수가 도는 사이 다른 레인이 엔진을
#  고치면 어긋나며, ⓣ **한 갈래가 사라지고 다른 갈래가 둘로 늘면 수가 맞아 초록**
#  이다 — 정작 봐야 할 회귀를 못 본다. 그래서 갈래마다 하나씩 이름으로 본다.
@pytest.mark.parametrize("mark", _STANDING)
def test_눌린_갈래는_자리째_그대로다(mark):
    """넷을 **이름째** 본다 — 사라지거나 throttle 이 빠지면 어느 갈래인지 찍힌다."""
    hits = [(seg, thr) for seg, thr in _calls_in("_evaluate_one") if mark in seg]
    assert hits, "이 갈래의 호출부가 사라졌다 — " + mark
    for seg, thr in hits:
        assert thr and "throttle_sec=300" in seg, "안 눌린 호출부:\n" + seg


def test_눌린_자리는_줄어들지_않았다():
    """수는 «바닥»으로만 본다 — 회귀의 방향은 «호출부가 빠지는 것» 한쪽뿐이다."""
    calls = _calls_in("_evaluate_one")
    hit = [c for c, _ in calls if any(k in c for k in _STANDING)]
    assert len(hit) >= 4, "호출부 {}곳 — 4곳 아래로 줄었다:\n{}".format(
        len(hit), "\n---\n".join(hit))


def test_넷_전부_눌려_있다():
    """하나라도 빠지면 그 갈래만 하루 2,880회(보유 중 8,640회)를 그대로 쓴다."""
    for seg, thr in _calls_in("_evaluate_one"):
        if any(k in seg for k in _STANDING):
            assert thr and "throttle_sec=300" in seg, "안 눌린 호출부:\n" + seg


def test_어댑터없음_문장은_순수하고_고정이다():
    """㉮ 만 문장이 함수에서 온다 — 시각·현재가가 안 들어가는지 직접 본다.
    (나머지 셋은 소스에 박힌 문자열이라 볼 것도 없다.)"""
    a = eng.broker_unavailable_note("ibkr", "us_stock")
    b = eng.broker_unavailable_note("ibkr", "us_stock")
    assert a == b and a, "같은 입력에 다른 문장이 나온다 — throttle 이 안 든다"


# ── ㉡ 실제 DB 로 잰다 — UPDATE 가 몇 번 나가나 ────────────────────────────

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


def _seed(Session, tag="standing"):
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
            entry_size_type="shares", entry_size_value=10,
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


# 엔진이 실제로 쓰는 문장을 그대로 쓴다 — 지어내지 않는다.
_NOTES = {
    "어댑터없음": eng.broker_unavailable_note("ibkr", "us_stock"),
    "브릿지": "키움 OCX 브릿지가 실행되지 않아 주문을 보낼 수 없습니다.",
    "시세실패": "시세를 가져오지 못해 이번 점검을 건너뛰었습니다.",
    "매수정지": "매수정지 상태 — 조건이 맞아도 신규 매수하지 않습니다.",
}


@pytest.mark.parametrize("name", list(_NOTES))
def test_서른초_폴링_마흔번이_쓰기_한_번이_된다(db_env, name):
    """★실측★ 20분치 폴링(30초 × 40)을 그대로 돌려 UPDATE 문을 센다."""
    Session, updates = db_env
    sid = _seed(Session, "p30_" + str(list(_NOTES).index(name)))
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, _NOTES[name], throttle_sec=300)
    assert len(updates) == 1, "UPDATE {}번 — 1번이어야 한다".format(len(updates))


@pytest.mark.parametrize("name", list(_NOTES))
def test_안_누르면_마흔번_그대로_쓴다(db_env, name):
    """비교군 — 이 회차 전의 꼴이다. 줄어든 양이 추측이 아님을 못박는다."""
    Session, updates = db_env
    sid = _seed(Session, "p30x_" + str(list(_NOTES).index(name)))
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, _NOTES[name])
    assert len(updates) == 40, "UPDATE {}번 — 40번이어야 한다".format(len(updates))


def test_보유중_십초_폴링도_한_번이_된다(db_env):
    """★이 넷은 `entered` 에서도 걸린다★ 보유 중이면 주기가 10초라
    20분이 120회다(`ENTERED_POLL_SEC`). 그 수만큼 실제로 돌려 센다."""
    assert eng.ENTERED_POLL_SEC == 10, "주기가 바뀌었다 — 이 수를 다시 세라"
    Session, updates = db_env
    sid = _seed(Session, "p10")
    updates.clear()
    for _ in range(120):
        eng._record_check(sid, _NOTES["시세실패"], throttle_sec=300)
    assert len(updates) == 1, "UPDATE {}번 — 1번이어야 한다".format(len(updates))


# ── ㉢ 상태가 풀리는 순간 — 한 박자도 안 늦는가 ────────────────────────────

def test_상태가_풀리면_즉시_쓴다(db_env):
    """★가장 중요한 자리★ 매수정지를 끄면 그 다음 점검은 **다른 문장**을
    쓰므로 throttle 이 들지 않는다. 5분을 기다리지 않는다."""
    Session, updates = db_env
    sid = _seed(Session, "release")
    eng._record_check(sid, _NOTES["매수정지"], throttle_sec=300)
    updates.clear()
    # 해제 후 첫 점검 — 진입 조건 대기 문장이 그 자리에서 나간다.
    eng._record_check(sid, "진입 조건 대기 중 — 현재가 71,900.00 / 조건 market=")
    assert len(updates) == 1, "상태가 바뀌었는데 안 썼다 — 화면이 5분 늦는다"
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        assert s.last_check_note.startswith("진입 조건 대기 중")
    finally:
        db.close()


def test_다른_갈래로_갔다_돌아오면_다시_쓴다(db_env):
    """시세가 한 번 들어왔다가 다시 끊기면 그 순간 즉시 쓴다 —
    직전 문장이 달라졌으므로 throttle 이 안 든다."""
    Session, updates = db_env
    sid = _seed(Session, "bounce")
    eng._record_check(sid, _NOTES["시세실패"], throttle_sec=300)
    eng._record_check(sid, "진입 조건 대기 중 — 현재가 71,900.00 / 조건 market=")
    updates.clear()
    eng._record_check(sid, _NOTES["시세실패"], throttle_sec=300)
    assert len(updates) == 1, "다시 끊겼는데 안 썼다"
