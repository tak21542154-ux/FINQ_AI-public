# -*- coding: utf-8 -*-
"""휴장일 카드 문장은 휴장 내내 «같은 말»인데 30초마다 다시 쓰고 있었다.

★고친 문제(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ³ᶜ¹ᵃ · 형제 ㋐-…ᵃ³ᵇ)★
    `_handle_strategy` 의 휴장일 갈래는 **넷**이다 — 진입 대기 · 분할매수 ·
    분할매도 · 보유중(매도 조건 평가, 종가매도 갈래를 따로 세면 다섯 호출부).
    앞 회차들이 이 넷에 「언제 다시 도는지」를 채워 넣으면서, 넷 다
    `throttle_sec` 없이 `_record_check` 를 불렀다. 문장이 글자 하나까지 같은데도
    30초 폴링이라 **전략 하나당 추석 연휴 나흘에 약 11,500회 DB 쓰기**가 는다.
    (종가매수 갈래는 같은 이유로 이미 `throttle_sec=300` 이 들어 있었다.)

    → 다섯 호출부 전부 `throttle_sec=300`(종가매수 갈래까지 여섯이 같은 꼴이 된다). 막는 것은 «같은 말의 반복» 뿐이고,
      휴장이 끝나면 그 갈래에 **들어오지도 않으므로** 개장을 늦추지 않는다.

이 파일은 두 가지를 잰다 — ㉠ 소스에 실제로 배선됐는가(호출부를 잘라서 전수),
㉡ **실제 sqlite 에 UPDATE 가 몇 번 나가는가**(추측이 아니라 문장 수를 센다).
"""

import inspect
import re
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


# ── ㉠ 다섯 호출부가 실제로 눌려 있는가 ────────────────────────────────────
#   문장만 재면 «고쳐 놓고 안 부르는» 꼴이 전부 초록이다. `휴장({_closed})` 를
#   적는 `_record_check(...)` 호출을 소스에서 통째로 잘라 하나씩 본다.

_CALL = re.compile(r"_record_check\((?:[^()]|\([^()]*\))*\)", re.S)


def _holiday_calls():
    src = inspect.getsource(eng)
    return [c for c in _CALL.findall(src) if "휴장({_closed})" in c]


#: ★수가 아니라 «자리»로 못박는다★ 이 파일이 책임지는 throttle 자리 전부를
#  갈래 이름과 «그 갈래에만 나오는 문장 조각»으로 적어 둔다. 종전에는 엔진
#  전체의 `throttle_sec=300` **총 개수**를 못박고 있었는데, 그 장부는
#   ⑴ 다른 갈래가 하나 늘기만 해도 빨강이 된다 — 늘어난 것은 회귀가 아닌데도다.
#     실제로 `ad798f1f2`(09-12)가 보유0 전량청산 갈래에 throttle 을 하나 넣고
#     장부를 안 올려, 09-12~09-15 전수 pytest 44슬롯 중 **42슬롯**이 이 한 건으로
#     빨강이었다. 그 소음 속에 진짜 회귀 하나가 묻혔다(`b011c9b78`).
#   ⑵ 전수가 도는 20여 분 사이에 다른 레인이 엔진을 고치면(HEAD 가 안 바뀌어도)
#     그 순간의 파일을 읽어 수가 어긋난다 — 09-16 07:11 슬롯이 그랬다
#     (시작 HEAD `c7bd8724b` · 도중에 `b011c9b78`·`d9f1b1c62` 가 들어왔다).
#   ⑶ 한 갈래가 늘고 다른 갈래가 줄어도 수는 같아 **초록**이다 — 정작 봐야 할
#     회귀는 못 본다.
#  그래서 수는 «바닥»으로만 두고(아래 `test_눌린_자리는_줄어들지_않았다`),
#  갈래는 하나씩 자리로 본다.
_THROTTLED_SITES = {
    # 휴장일 여섯 갈래 — 문장이 휴장 내내 글자 하나까지 같다.
    "휴장·진입대기": "부터 진입 조건을 ",
    "휴장·분할매수": "남은 분할매수 조각은",
    "휴장·분할매도": "남은 분할매도 조각은",
    "휴장·종가매수": "종가매수는 다음 개장일",
    "휴장·종가매도": "종가매도는 다음 개장일",
    "휴장·보유중": "부터 매도 조건",
    # 종가매수 창 밖 — 개장일이지만 살 수 있는 15분 창에 들지 않은 상태.
    #   ★지금까지 어느 테스트도 이 자리를 «자리»로 보지 않았다★ 위의 총개수
    #   장부에만 얹혀 있어서, 이 한 곳만 throttle 이 빠져도 다른 갈래가 하나
    #   늘면 수가 맞아 초록이었다.
    "종가매수 창 밖": "_note_close",
    # 「주문이 한 건도 안 나간 채 다음 사이클에 똑같이 멈추는」 보류 갈래들.
    "전량청산 보유0": "청산을 보류합니다 — 팔 수 있는 보유 수량이 0",
    "절반매도 보유0": "절반매도 보류 — 팔 수 있는 보유 수량이 0",
    "절반매도 1주미만": "의 절반이 1",
}

#: 이 파일이 자리로 보는 10곳 + 형제 파일이 자리로 보는 13곳 = 23곳.
#    · 장외 4 · 미국 4 — test_scheduled_offhours_note_throttle.py
#    · 상시상태 4(어댑터없음·OCX브릿지·시세실패·매수정지)
#      — test_scheduled_standing_state_note_throttle.py
#    · 선물옵션 실주문미검증 1 — test_scheduled_derivatives_note_throttle.py
_THROTTLE_FLOOR = 23


def test_휴장일_호출부는_여섯_곳이다():
    """갈래가 줄면 아래 전수 검사가 헛돈다 — 수를 먼저 못박는다.
    진입 대기 · 분할매수 · 분할매도 · 보유중(종가매도 / 일반) 다섯에,
    앞 회차가 이미 눌러 둔 종가매수 갈래 하나를 더해 **여섯**."""
    calls = _holiday_calls()
    assert len(calls) == 6, f"호출부 {len(calls)}곳 — 6곳이어야 한다"


def test_휴장일_문장은_전부_눌려_있다():
    """하나라도 빠지면 그 갈래만 연휴 나흘에 11,500회를 그대로 쓴다."""
    for call in _holiday_calls():
        assert "throttle_sec=300" in call, f"안 눌린 휴장일 호출부:\n{call}"


@pytest.mark.parametrize("label,needle", sorted(_THROTTLED_SITES.items()))
def test_눌린_갈래는_자리째_그대로다(label, needle):
    """★갈래마다 «그 자리»가 아직 눌려 있는지 따로 본다★

    갈래 하나가 안 눌리면 그 전략은 상태가 하나도 안 바뀌는 동안에도 글자
    하나까지 같은 문장을 30초마다 DB 에 다시 쓴다 — 전략 하나당 하루 약
    2,880회(휴장 갈래는 연휴 나흘에 약 11,500회). 저사양 PC 에서는 그
    쓰기가 고객이 보는 다른 화면까지 굼뜨게 만든다.
    """
    calls = [c for c in _CALL.findall(inspect.getsource(eng)) if needle in c]
    assert len(calls) == 1, (
        f"{label} 호출부 {len(calls)}곳 — 1곳이어야 한다."
        " 갈래가 사라졌거나 문장이 바뀌었다면 위 _THROTTLED_SITES 의 조각도"
        " 같이 고쳐야 한다(수가 아니라 자리를 본다)."
    )
    assert "throttle_sec=300" in calls[0], (
        f"{label} 갈래가 안 눌렸다 — 이 전략은 계속 돌며 같은 문장을 30초마다"
        f" 다시 쓴다(하루 약 2,880회 DB 쓰기):\n{calls[0]}"
    )


def test_눌린_자리는_줄어들지_않았다():
    """★수는 «못박지» 않고 «바닥»만 둔다★

    회귀의 방향은 «throttle 이 빠지는 것» 한쪽뿐이다. 새 갈래에 throttle 이
    하나 더 붙는 것은 고치려던 바로 그 방향이라 빨강일 이유가 없다.
    형제 파일들이 자리로 보는 13곳까지 통째로 사라지는 경우를 잡는 바닥이다.
    """
    n = inspect.getsource(eng).count("throttle_sec=300")
    assert n >= _THROTTLE_FLOOR, (
        f"throttle 자리가 {n}곳으로 줄었다 — {_THROTTLE_FLOOR}곳 아래로는"
        " 내려갈 수 없다. 어느 갈래가 빠졌는지는 위"
        " test_눌린_갈래는_자리째_그대로다 와 형제 파일"
        "(offhours · standing_state · derivatives)이 자리째 짚어 준다."
    )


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


def _seed(Session) -> int:
    db = Session()
    try:
        u = m.User(username="holiday_throttle", email="ht@t.com",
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


# 실제로 카드에 나가는 문장 그대로 — 지어내지 않는다.
_NOTE_SPLIT_BUY = "휴장(추석 연휴) — 남은 분할매수 조각은 09/28 08:00 부터 이어집니다."
_NOTE_SPLIT_SELL = "휴장(추석 연휴) — 남은 분할매도 조각은 09/28 08:00 부터 이어집니다."


def test_서른초_폴링_마흔번이_쓰기_한_번이_된다(db_env):
    """★실측★ 20분치 폴링(30초 × 40)을 그대로 돌려 UPDATE 문을 센다."""
    Session, updates = db_env
    sid = _seed(Session)
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, _NOTE_SPLIT_BUY, throttle_sec=300)
    assert len(updates) == 1, f"UPDATE {len(updates)}번 — 1번이어야 한다"


def test_안_누르면_마흔번_그대로_쓴다(db_env):
    """비교군 — 이 회차 전의 꼴이다. 줄어든 양이 추측이 아님을 함께 못박는다."""
    Session, updates = db_env
    sid = _seed(Session)
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, _NOTE_SPLIT_BUY)
    assert len(updates) == 40, f"UPDATE {len(updates)}번 — 40번이어야 한다"


def test_문장이_바뀌면_한_박자도_안_늦는다(db_env):
    """★막는 것은 «같은 말의 반복» 뿐이다★ 분할매수 → 분할매도로 상태가 바뀌면
    5분을 안 기다리고 그 즉시 쓴다."""
    Session, updates = db_env
    sid = _seed(Session)
    eng._record_check(sid, _NOTE_SPLIT_BUY, throttle_sec=300)
    updates.clear()
    eng._record_check(sid, _NOTE_SPLIT_SELL, throttle_sec=300)
    assert len(updates) == 1, "상태가 바뀐 순간이 늦었다"
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        assert s.last_check_note == _NOTE_SPLIT_SELL
    finally:
        db.close()


def test_오분이_지나면_시각은_다시_갱신된다(db_env):
    """마지막 점검 «시각»이 얼어붙으면 고객은 엔진이 죽은 줄 안다 —
    카드는 이 시각을 그대로 그린다(PC `ScheduledStrategyPanel` · 폰 `scheduled`)."""
    Session, updates = db_env
    sid = _seed(Session)
    eng._record_check(sid, _NOTE_SPLIT_BUY, throttle_sec=300)
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        s.last_check_at = datetime.now(timezone.utc) - timedelta(seconds=301)
        db.commit()
        stale = s.last_check_at
    finally:
        db.close()
    updates.clear()
    eng._record_check(sid, _NOTE_SPLIT_BUY, throttle_sec=300)
    assert len(updates) == 1, "5분이 지났는데도 안 썼다"
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        assert s.last_check_at != stale
    finally:
        db.close()
