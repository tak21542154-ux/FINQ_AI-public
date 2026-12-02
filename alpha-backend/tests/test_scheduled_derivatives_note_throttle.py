# -*- coding: utf-8 -*-
"""국내 선물·옵션 「실주문 미검증」 문장이 «장이 닫힌 동안» 얼어붙은 채 다시 쓰였다.

★고친 문제(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ³ᶜ¹ᵃ¹ᵃᵃ)★
    앞 회차는 이 갈래를 **일부러 안 눌렀다** — 「현재가가 들어가니 장중에는
    매번 달라진다」는 이유였다. 맞는 말이지만 그 갈래도 `_evaluate_one` 의
    **위쪽**에서 `return` 해 장외·휴장 throttle 에 **닿지 않는다.** 엔진 루프는
    24시간 도는데(`run_scheduled_strategy_loop`) KRX 파생 정규장은 09:00~15:45
    뿐이라, 나머지 열일곱 시간과 주말·휴장일에는 체결이 없어 `futs_prpr`
    (마지막 체결가)이 움직일 수 없다 — 문장이 글자 하나까지 고정된다.

    ★잰 양★ 30초 폴링이면 장외에만 하루 약 2,070회, 보유 중(`entered`,
    10초)이면 약 6,210회. 주말이면 이틀 내내 5,760회(보유 중 17,280회)다.
    같은 sqlite 파일을 쓰는 주문 기록·카드 조회가 그만큼 뒤로 밀린다.

    → `throttle_sec=300`.

★왜 장중은 안 늦나 — 이 파일이 그것부터 잰다★
    throttle 은 «직전 문장과 글자까지 같을 때» 만 든다. 문장의 변수는 현재가
    하나뿐이고(사유는 `_live_order_unsupported_note` — asset_class 만 보는
    순수 함수, 표기는 `check_note_price` — 둘 다 시각을 안 본다), 선물 한 틱
    (0.05pt)·옵션 한 틱(0.01pt)이면 표기가 달라진다. 즉 **체결이 한 번이라도
    나면 그 자리에서 즉시 쓴다.** 건너뛰는 회차는 값이 정말 그대로인 때뿐이다.

이 파일이 재는 것 — ㉠ 그 호출부가 실제로 눌렸는가(소스를 ast 로),
㉡ 문장이 (자산군·현재가)의 순수함수이고 한 틱에 달라지는가,
㉢ 실제 sqlite 로 UPDATE 문이 몇 번 나가는가(30초·10초 폴링 둘 다),
㉣ 장이 열려 체결이 나면 한 박자도 안 늦는가.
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
from app.engine.scheduled_check_price import check_note_price


_SRC = inspect.getsource(eng)
_MARK = "감시는 계속됩니다"


class _S:
    """`_live_order_unsupported_note` 가 보는 것은 asset_class 하나뿐이다."""

    def __init__(self, ac):
        self.asset_class = ac


def _note(ac, px):
    """엔진이 만드는 문장 그대로 — 지어내지 않고 같은 두 함수로 만든다."""
    return (f"{eng._live_order_unsupported_note(_S(ac))} "
            f"현재가 {check_note_price(ac, px)} · 감시는 계속됩니다.")


# ── ㉠ 그 호출부가 실제로 눌려 있는가 ──────────────────────────────────────

def _deriv_calls():
    """`_evaluate_one` 안의 선물옵션 갈래 `_record_check` 호출을 ast 로 잘라 온다.
    (인자에 f-string 과 괄호가 겹쳐 정규식으로는 못 센다.)"""
    tree = ast.parse(_SRC)
    out = []
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        if node.name != "_evaluate_one":
            continue
        for call in ast.walk(node):
            if (isinstance(call, ast.Call)
                    and isinstance(call.func, ast.Name)
                    and call.func.id == "_record_check"):
                seg = ast.get_source_segment(_SRC, call) or ""
                if _MARK in seg:
                    out.append((seg, any(k.arg == "throttle_sec" for k in call.keywords)))
    return out


def test_선물옵션_갈래는_사라지지_않았다():
    """수는 «바닥»으로만 본다. 종전에는 `== 1` 로 못박아 **갈래가 하나 늘기만 해도**
    빨강이었다 — 늘어난 것은 회귀가 아닌데도다(형제 파일에서 실제로 그 일이 나
    전수 44슬롯 중 42슬롯이 헛 빨강이었다: `9e8c82bf3`). 회귀의 방향은 «호출부가
    빠지는 것» 한쪽뿐이고, 새로 는 자리가 눌렸는지는 아래가 **전부** 본다."""
    calls = _deriv_calls()
    assert len(calls) >= 1, "선물옵션 갈래의 호출부가 사라졌다 — 장외에만 하루 약 2,070회"


def test_그_자리는_전부_눌려_있다():
    """빠지면 장외에만 하루 약 2,070회(보유 중 6,210회)를 그대로 쓴다.
    ★`[0]` 하나만 보던 것을 전부 본다★ 위 장부를 «바닥»으로 바꾼 이상, 자리가
    둘로 늘었을 때 **뒤의 자리가 안 눌려도** 이 검사가 잡아야 한다(종전에는 첫
    자리만 봤고, 뒤가 빠진 것은 `== 1` 이 대신 빨강이 돼 «수» 로만 걸렸다)."""
    for seg, thr in _deriv_calls():
        assert thr and "throttle_sec=300" in seg, "안 눌린 호출부:\n" + seg


def test_이_갈래는_장외_throttle_에_닿지_않는다():
    """★왜 여기에 따로 눌러야 했나★ 앞 회차들이 넣은 장외·휴장 문은
    `_evaluate_one` 의 아래쪽에 있는데 이 갈래는 그보다 위에서 `return` 한다.
    순서가 뒤집히면 이 검사가 먼저 깨져 사람이 다시 판단하게 된다."""
    assert _SRC.index("_live_order_unsupported_note(strategy)") < _SRC.index(
        'if strategy.status == "pending_entry":'), (
        "선물옵션 갈래가 진입 평가 아래로 내려갔다 — throttle 근거를 다시 재라")


# ── ㉡ 문장이 무엇에 달려 있나 — 시각인가 현재가인가 ──────────────────────

@pytest.mark.parametrize("ac", ["kr_futures", "kr_options"])
def test_사유는_자산군만_보는_순수함수다(ac):
    """시각·현재가가 섞여 있으면 throttle 이 애초에 안 든다 — 직접 본다."""
    a = eng._live_order_unsupported_note(_S(ac))
    b = eng._live_order_unsupported_note(_S(ac))
    assert a and a == b, "같은 자산군에 다른 사유가 나온다"


@pytest.mark.parametrize("ac", ["kr_futures", "kr_options"])
def test_값이_그대로면_문장이_글자까지_같다(ac):
    """★장이 닫힌 동안이 바로 이 상태다★ 체결이 없으면 `futs_prpr` 이
    마지막 체결가 그대로라 문장이 고정된다."""
    assert _note(ac, 385.20) == _note(ac, 385.20)


def test_선물_한틱이면_문장이_달라진다():
    """KOSPI200 선물 호가단위 0.05pt — 한 틱이면 표기가 달라져 즉시 쓴다."""
    assert _note("kr_futures", 385.20) != _note("kr_futures", 385.25)


def test_옵션_한틱이면_문장이_달라진다():
    """옵션 호가단위는 0.01pt — 2자리 반올림에 묻히지 않는지 함께 본다."""
    assert _note("kr_options", 0.34) != _note("kr_options", 0.35)


# ── ㉢ 실제 DB 로 잰다 — UPDATE 가 몇 번 나가나 ────────────────────────────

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


def _seed(Session, tag, asset_class="kr_futures"):
    db = Session()
    try:
        u = m.User(username=tag, email=tag + "@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class=asset_class,
            symbol="101W09", symbol_name="KOSPI200 선물",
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


@pytest.mark.parametrize("ac", ["kr_futures", "kr_options"])
def test_서른초_폴링_마흔번이_쓰기_한_번이_된다(db_env, ac):
    """★실측★ 20분치 장외 폴링(30초 × 40)을 그대로 돌려 UPDATE 문을 센다."""
    Session, updates = db_env
    sid = _seed(Session, "d30_" + ac, ac)
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, _note(ac, 385.20), throttle_sec=300)
    assert len(updates) == 1, "UPDATE {}번 — 1번이어야 한다".format(len(updates))


@pytest.mark.parametrize("ac", ["kr_futures", "kr_options"])
def test_안_누르면_마흔번_그대로_쓴다(db_env, ac):
    """비교군 — 이 회차 전의 꼴이다. 줄어든 양이 추측이 아님을 못박는다."""
    Session, updates = db_env
    sid = _seed(Session, "d30x_" + ac, ac)
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, _note(ac, 385.20))
    assert len(updates) == 40, "UPDATE {}번 — 40번이어야 한다".format(len(updates))


def test_보유중_십초_폴링도_한_번이_된다(db_env):
    """보유 중이면 주기가 10초라 20분이 120회다(`ENTERED_POLL_SEC`).
    그 수만큼 실제로 돌려 센다."""
    assert eng.ENTERED_POLL_SEC == 10, "주기가 바뀌었다 — 이 수를 다시 세라"
    Session, updates = db_env
    sid = _seed(Session, "d10")
    updates.clear()
    for _ in range(120):
        eng._record_check(sid, _note("kr_futures", 385.20), throttle_sec=300)
    assert len(updates) == 1, "UPDATE {}번 — 1번이어야 한다".format(len(updates))


# ── ㉣ 장이 열리면 한 박자도 안 늦는가 ────────────────────────────────────

def test_체결이_나면_즉시_쓴다(db_env):
    """★가장 중요한 자리★ 개장 후 첫 체결로 값이 한 틱 움직이면 문장이
    달라지므로 throttle 이 들지 않는다. 5분을 기다리지 않는다."""
    Session, updates = db_env
    sid = _seed(Session, "open")
    eng._record_check(sid, _note("kr_futures", 385.20), throttle_sec=300)
    updates.clear()
    eng._record_check(sid, _note("kr_futures", 385.25), throttle_sec=300)
    assert len(updates) == 1, "값이 움직였는데 안 썼다 — 화면이 5분 늦는다"
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        assert "385.25pt" in s.last_check_note
    finally:
        db.close()


def test_값이_돌아와도_직전과_다르면_쓴다(db_env):
    """385.20 → 385.25 → 385.20. 마지막도 «직전» 과 다르므로 즉시 쓴다 —
    throttle 이 보는 것은 직전 한 건뿐이다."""
    Session, updates = db_env
    sid = _seed(Session, "bounce")
    eng._record_check(sid, _note("kr_futures", 385.20), throttle_sec=300)
    eng._record_check(sid, _note("kr_futures", 385.25), throttle_sec=300)
    updates.clear()
    eng._record_check(sid, _note("kr_futures", 385.20), throttle_sec=300)
    assert len(updates) == 1, "값이 되돌아왔는데 안 썼다"


def test_시세_실패로_갈래가_바뀌면_즉시_쓴다(db_env):
    """장 마감 뒤 시세가 아예 끊기면 위쪽 「시세 조회 실패」 갈래로 빠진다 —
    문장이 통째로 달라지므로 그 순간 즉시 쓴다."""
    Session, updates = db_env
    sid = _seed(Session, "quotefail")
    eng._record_check(sid, _note("kr_futures", 385.20), throttle_sec=300)
    updates.clear()
    eng._record_check(
        sid, "시세를 가져오지 못해 이번 점검을 건너뛰었습니다.", throttle_sec=300)
    assert len(updates) == 1, "갈래가 바뀌었는데 안 썼다"
