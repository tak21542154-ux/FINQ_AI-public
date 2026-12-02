# -*- coding: utf-8 -*-
"""장외·미국 갈래 여덟도 같은 문장을 30초마다 다시 쓰고 있었다.

★고친 문제(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ³ᶜ¹ᵃ¹)★
    앞 회차가 휴장일 갈래 다섯을 `throttle_sec=300` 으로 눌렀다(`482c109c4`).
    그런데 그 옆의 **장외**(`_kr_offhours_note`) 네 곳과 **미국장 시간 아님**
    (`_us_stock_closed`) 네 곳, 합쳐 **여덟**은 그대로였다.
    ★그리고 이쪽이 훨씬 잦다★ 국내 장외는 **연 250일** 하루 17시간 30분,
    미국은 한국시간 하루 **1,050분** 이다 — 휴장일(연 17일)과 비교가 안 된다.
    30초 폴링이므로 전략 하나가 국내 장외 하루에 약 2,100회, 미국은 약 2,100회를
    **같은 문장으로** 새로 쓴다.

    → 여덟 전부 `throttle_sec=300`.

★앞 회차가 「먼저 재야 한다」고 적어 둔 것 — 개장 경계★
    휴장일 갈래와 달리 이 여덟은 «닫혀 있다» 가 아니라 «아직 안 열렸다 /
    이미 닫혔다» 를 말한다. 그래서 **창을 실제로 넘겨 보며** 잰다 —
    아래 `test_개장_순간은_한_박자도_안_늦는다_*` 둘이 그 자리다.

이 파일이 재는 것 — ㉠ 여덟 호출부가 실제로 눌렸는가(소스 전수),
㉡ 실제 sqlite 로 UPDATE 문이 몇 번 나가는가, ㉢ 개장 경계를 넘기는 순간
   문장이 늦지 않는가(주입한 시각으로 창을 실제로 넘긴다).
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

_KST = timezone(timedelta(hours=9))

# ── ㉠ 여덟 호출부가 실제로 눌려 있는가 ────────────────────────────────────
#   문장만 재면 «고쳐 놓고 안 부르는» 꼴이 전부 초록이다. 호출을 소스에서
#   통째로 잘라 하나씩 본다.

_CALL = re.compile(r"_record_check\((?:[^()]|\([^()]*\))*\)", re.S)


def _calls(var):
    src = inspect.getsource(eng)
    return [c for c in _CALL.findall(src) if "strategy.id, " + var in c]


#: ★수가 아니라 «자리»로 못박는다★ 이 파일이 책임지는 여덟 자리를 갈래 이름과
#  «그 갈래에만 나오는 문장 조각»으로 적어 둔다. 종전에는 `_off`·`_us_off` 호출의
#  **총 개수**를 `== 4` 로 못박고 있었는데, 그 장부는 세 방향으로 틀린다 —
#   ⑴ 갈래가 하나 늘기만 해도 빨강이 된다(늘어난 것은 회귀가 아닌데도다).
#     형제 파일에서 실제로 그 일이 났다 — `ad798f1f2`(09-12)가 갈래 하나를 더하고
#     장부를 안 올려 전수 pytest 44슬롯 중 **42슬롯**이 그 한 건으로 빨강이었고,
#     그 소음 속에 진짜 회귀 하나가 묻혔다(`b011c9b78` · `9e8c82bf3`).
#   ⑵ 전수가 도는 20여 분 사이에 다른 레인이 엔진을 고치면 그 순간의 파일을 읽어
#     수가 어긋난다(09-16 07:11 슬롯이 그랬다).
#   ⑶ 한 갈래가 늘고 다른 갈래가 줄어도 수는 같아 **초록**이다 — 정작 봐야 할
#     회귀를 못 본다. 여기 네 호출부는 글자까지 똑같아서(`_record_check(strategy.id,
#     _off, throttle_sec=300)`) 총수만 보면 어느 갈래가 사라졌는지 알 길이 없다.
#  그래서 수는 «바닥»으로만 두고, 갈래는 하나씩 자리로 본다.
_BRANCHES = [
    ("진입 대기", "부터 진입 조건을 "),
    ("분할매수", "남은 분할매수 조각은"),
    ("분할매도", "남은 분할매도 조각은"),
    ("보유중", "부터 매도 조건"),
]


def _branch_slices():
    """갈래 이름 → 그 갈래의 소스 조각.

    갈래의 시작은 그 갈래의 **휴장 문장**으로 잡는다(갈래마다 하나뿐이고 문구가
    서로 다르다). 다음 갈래의 휴장 문장 직전까지가 그 갈래다. 문구가 바뀌거나
    순서가 뒤집히면 여기서 먼저 깨져 사람이 다시 판단하게 된다.
    """
    src = inspect.getsource(eng)
    pos = []
    for name, mark in _BRANCHES:
        at = src.find(mark)
        assert at >= 0, "갈래를 못 찾았다 — 문구가 바뀌었나: {} ({})".format(name, mark)
        assert src.find(mark, at + 1) < 0, "갈래 표시가 두 번 나온다: " + name
        pos.append((name, at))
    assert [p[1] for p in pos] == sorted(p[1] for p in pos), "갈래 순서가 바뀌었다"
    out = {}
    for i, (name, at) in enumerate(pos):
        end = pos[i + 1][1] if i + 1 < len(pos) else len(src)
        out[name] = src[at:end]
    return out


@pytest.mark.parametrize("var", ["_off,", "_us_off,"])
@pytest.mark.parametrize("name", [n for n, _ in _BRANCHES])
def test_눌린_갈래는_자리째_그대로다(name, var):
    """네 갈래 × (장외 · 미국) 여덟 자리를 **이름째** 본다.
    하나가 사라지거나 throttle 이 빠지면 어느 갈래인지 실패 이름에 찍힌다."""
    seg = _branch_slices()[name]
    calls = [c for c in _CALL.findall(seg) if "strategy.id, " + var in c]
    assert calls, "이 갈래에 {} 호출부가 없다 — 그 갈래만 하루 약 2,100회를 그대로 쓴다".format(
        var.rstrip(","))
    for call in calls:
        assert "throttle_sec=300" in call, "안 눌린 호출부({}):\n{}".format(name, call)


def test_눌린_자리는_줄어들지_않았다():
    """수는 «바닥»으로만 본다 — 회귀의 방향은 «호출부가 빠지는 것» 한쪽뿐이고,
    갈래가 느는 것은 고치려던 바로 그 방향이다. 어느 갈래가 빠졌는지는 위가
    자리째 짚어 준다."""
    assert len(_calls("_off,")) >= 4, "장외 호출부 {}곳 — 4곳 아래로 줄었다".format(
        len(_calls("_off,")))
    assert len(_calls("_us_off,")) >= 4, "미국 호출부 {}곳 — 4곳 아래로 줄었다".format(
        len(_calls("_us_off,")))


def test_여덟_전부_눌려_있다():
    """하나라도 빠지면 그 갈래만 하루 2,100회를 그대로 쓴다."""
    for call in _calls("_off,") + _calls("_us_off,"):
        assert "throttle_sec=300" in call, "안 눌린 호출부:\n" + call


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


def _seed(Session, asset_class="stock"):
    db = Session()
    try:
        u = m.User(username="offhours_" + asset_class,
                   email=asset_class + "@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class=asset_class,
            symbol="005930" if asset_class == "stock" else "AAPL",
            symbol_name="삼성전자" if asset_class == "stock" else "Apple",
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


class _Fake:
    """엔진이 이 갈래에서 읽는 칸만 들고 있는 최소 전략."""

    def __init__(self, asset_class="stock", venue="auto"):
        self.asset_class = asset_class
        self.venue = venue


def test_서른초_폴링_마흔번이_쓰기_한_번이_된다(db_env):
    """★실측★ 20분치 폴링(30초 × 40)을 그대로 돌려 UPDATE 문을 센다.
    문장은 지어내지 않고 `_kr_offhours_note` 가 실제로 돌려준 것을 쓴다."""
    Session, updates = db_env
    sid = _seed(Session)
    note = eng._kr_offhours_note(_Fake(), datetime(2026, 9, 14, 6, 0, tzinfo=_KST))
    assert note is not None, "06:00 은 SOR 개장(08:00) 전이라 장외여야 한다"
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, note, throttle_sec=300)
    assert len(updates) == 1, "UPDATE {}번 — 1번이어야 한다".format(len(updates))


def test_안_누르면_마흔번_그대로_쓴다(db_env):
    """비교군 — 이 회차 전의 꼴이다. 줄어든 양이 추측이 아님을 함께 못박는다."""
    Session, updates = db_env
    sid = _seed(Session)
    note = eng._kr_offhours_note(_Fake(), datetime(2026, 9, 14, 6, 0, tzinfo=_KST))
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, note)
    assert len(updates) == 40, "UPDATE {}번 — 40번이어야 한다".format(len(updates))


@pytest.mark.real_market_hours
def test_미국_문장도_창_안에서는_글자까지_같다(db_env):
    """미국 문장의 `head`·`resume` 은 닫힌 창 안에서 고정이다(현재가를 안 넣는다).
    20분을 실제로 벌려 두 번 부른 뒤, 같은 값으로 폴링 40회를 돌려 센다."""
    Session, updates = db_env
    sid = _seed(Session, "us_stock")
    base = datetime(2026, 9, 14, 3, 0, tzinfo=timezone.utc)  # 미국 동부 전일 23:00
    n1 = eng._us_stock_closed(_Fake("us_stock"), base)
    n2 = eng._us_stock_closed(_Fake("us_stock"), base + timedelta(minutes=20))
    assert n1 is not None and n1 == n2, "문장이 갈렸다:\n{}\n{}".format(n1, n2)
    updates.clear()
    for _ in range(40):
        eng._record_check(sid, n1, throttle_sec=300)
    assert len(updates) == 1, "UPDATE {}번 — 1번이어야 한다".format(len(updates))


# ── ㉢ 개장 경계 — 앞 회차가 「먼저 재야 한다」고 적어 둔 자리 ──────────────

def test_개장_순간은_한_박자도_안_늦는다_국내():
    """★창을 실제로 넘긴다★ throttle 은 «같은 문장이 다시 올 때» 만 드는데,
    개장하면 `_kr_offhours_note` 가 **None** 이라 그 갈래에 들어오지도 않는다.
    → 조건 평가가 그 즉시 돌고, 다른 문장이 그 자리에서 쓰인다."""
    f = _Fake(venue="auto")  # SOR 08:00~20:00
    d = datetime(2026, 9, 14, 7, 59, 30, tzinfo=_KST)
    assert eng._kr_offhours_note(f, d) is not None, "07:59:30 은 아직 장외다"
    assert eng._kr_offhours_note(f, d + timedelta(seconds=30)) is None, (
        "08:00:00 에 문이 안 열렸다 — throttle 이 개장을 늦추는 꼴이 된다"
    )
    # KRX 도 같은 자리를 본다(09:00).
    k = _Fake(venue="krx")
    assert eng._kr_offhours_note(k, datetime(2026, 9, 14, 8, 59, 30, tzinfo=_KST)) is not None
    assert eng._kr_offhours_note(k, datetime(2026, 9, 14, 9, 0, 0, tzinfo=_KST)) is None


@pytest.mark.real_market_hours
def test_개장_순간은_한_박자도_안_늦는다_미국():
    """미국도 같다 — 정규장이 열리면 `sess.is_open` 이 True 라 None 을 돌려준다."""
    from app.services import market_hours

    f = _Fake("us_stock")
    # 2026-09-14(월) 미국 동부 09:30 = EDT(UTC-4) 기준 13:30 UTC
    before = datetime(2026, 9, 14, 13, 29, 30, tzinfo=timezone.utc)
    after = datetime(2026, 9, 14, 13, 30, 30, tzinfo=timezone.utc)
    assert not market_hours.session("us_stock", before).is_open
    assert market_hours.session("us_stock", after).is_open
    assert eng._us_stock_closed(f, before) is not None, "09:29 은 아직 장 밖이다"
    assert eng._us_stock_closed(f, after) is None, (
        "정규장인데 문이 안 열렸다 — throttle 이 개장을 늦추는 꼴이 된다"
    )


def test_창을_넘기면_문장이_바뀌어_즉시_쓴다(db_env):
    """★막는 것은 «같은 말의 반복» 뿐이다★ 장전(오늘 08:00 부터) → 장후
    (다음 개장일부터) 로 창이 바뀌면 5분을 안 기다리고 그 즉시 쓴다."""
    Session, updates = db_env
    sid = _seed(Session)
    f = _Fake(venue="auto")
    pre = eng._kr_offhours_note(f, datetime(2026, 9, 14, 6, 0, tzinfo=_KST))
    post = eng._kr_offhours_note(f, datetime(2026, 9, 14, 21, 0, tzinfo=_KST))
    assert pre and post and pre != post, "창이 안 갈렸다:\n{}\n{}".format(pre, post)
    eng._record_check(sid, pre, throttle_sec=300)
    updates.clear()
    eng._record_check(sid, post, throttle_sec=300)
    assert len(updates) == 1, "창이 바뀐 순간이 늦었다"
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        assert s.last_check_note == post[:200]
    finally:
        db.close()


def test_오분이_지나면_시각은_다시_갱신된다(db_env):
    """마지막 점검 «시각»이 얼어붙으면 고객은 엔진이 죽은 줄 안다 —
    카드는 이 시각을 그대로 그린다(PC `ScheduledStrategyPanel` · 폰 `scheduled`)."""
    Session, updates = db_env
    sid = _seed(Session)
    note = eng._kr_offhours_note(_Fake(), datetime(2026, 9, 14, 6, 0, tzinfo=_KST))
    eng._record_check(sid, note, throttle_sec=300)
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        s.last_check_at = datetime.now(timezone.utc) - timedelta(seconds=301)
        db.commit()
        stale = s.last_check_at
    finally:
        db.close()
    updates.clear()
    eng._record_check(sid, note, throttle_sec=300)
    assert len(updates) == 1, "5분이 지났는데도 안 썼다"
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        assert s.last_check_at != stale
    finally:
        db.close()
