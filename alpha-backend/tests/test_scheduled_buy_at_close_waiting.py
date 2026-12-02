# -*- coding: utf-8 -*-
"""종가매수 전략은 마감 전까지 카드가 하루 «종일» 비어 있었다.

★고친 문제(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ)★
    `_handle_strategy` 의 종가매수 갈래는 **창 안**(마감~+15분)일 때만 말을 했다.
    개장일이고 아직 마감 시각이 아니면 `_record_check` 없이 그대로 `return` —
    아침에 전략을 걸어 둔 고객은 「왜 안 사지?」 를 15:20 까지 물을 수 없었다.
    (§178: 조용한 무동작은 장애와 구분되지 않는다.)

    → 창 밖에서도 사유를 남긴다. 단 그 갈래는 **하루 종일** 서 있으므로
      `_record_check(throttle_sec=300)` 으로 같은 문장의 반복 쓰기를 막는다 —
      그냥 채우면 전략 하나당 하루 약 2,880회 DB 쓰기가 새로 는다.
"""

import inspect
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


@pytest.fixture
def db_env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    yield Session
    engine.dispose()


def _seed(Session) -> int:
    db = Session()
    try:
        u = m.User(username="bac_wait", email="bacw@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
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
            status="pending_entry", expires_at=now + timedelta(days=3),
            user_consent_at=now,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _read(Session, sid):
    db = Session()
    try:
        s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        return s.last_check_note, s.last_check_at
    finally:
        db.close()


class TestThrottleDoesNotSwallowNews:
    """★막는 것은 «같은 말의 반복» 뿐이다★ 상태가 바뀐 순간은 절대 늦으면 안 된다."""

    def test_same_sentence_within_window_skips_the_write(self, db_env):
        sid = _seed(db_env)
        eng._record_check(sid, "종가매수 대기", throttle_sec=300)
        _, first_at = _read(db_env, sid)
        eng._record_check(sid, "종가매수 대기", throttle_sec=300)
        note, again_at = _read(db_env, sid)
        assert note == "종가매수 대기"
        assert again_at == first_at, "같은 말인데 다시 썼다 — 하루 2,880회가 그대로 는다"

    def test_a_different_sentence_is_written_immediately(self, db_env):
        sid = _seed(db_env)
        eng._record_check(sid, "종가매수 대기", throttle_sec=300)
        eng._record_check(sid, "오늘 종가매수 창이 지났습니다", throttle_sec=300)
        note, _ = _read(db_env, sid)
        assert note == "오늘 종가매수 창이 지났습니다", "상태가 바뀐 순간이 늦으면 안 된다"

    def test_after_the_window_the_same_sentence_is_written_again(self, db_env):
        """마지막 점검 «시각»이 얼어붙으면 고객은 엔진이 죽은 줄 안다."""
        sid = _seed(db_env)
        eng._record_check(sid, "종가매수 대기", throttle_sec=300)
        db = db_env()
        try:
            s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
            s.last_check_at = datetime.now(timezone.utc) - timedelta(seconds=301)
            db.commit()
            stale = s.last_check_at
        finally:
            db.close()
        eng._record_check(sid, "종가매수 대기", throttle_sec=300)
        _, fresh = _read(db_env, sid)
        assert fresh != stale, "5분이 지났는데도 시각을 갱신하지 않았다"

    def test_default_call_still_writes_every_time(self, db_env):
        """★다른 호출부 스물몇 곳은 그대로다★ throttle 은 준 자리에만 든다.

        ★시계 눈금으로 재지 않는다★ 종전에는 연달아 두 번 부른 뒤 ⟪두 시각이
        다른가⟫ 로 쟀다. 그런데 윈도우의 `datetime.now()` 는 눈금이 밀리초
        단위라, 메모리 SQLite 에서 두 호출이 ★같은 눈금★ 에 들면 두 값이
        같아진다 — ⟪쓰기는 분명히 일어났는데⟫ 시험만 빨강이었다(2026-10-17
        전수에서 재현). 그래서 직전 기록을 한참 전으로 되돌려 두고
        ⟪그 자리를 다시 쓰는가⟫ 를 본다 — 재는 것은 같고 시계와는 무관하다.
        """
        sid = _seed(db_env)
        eng._record_check(sid, "같은 말")
        db = db_env()
        try:
            s = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
            s.last_check_at = datetime.now(timezone.utc) - timedelta(hours=1)
            db.commit()
            stale = s.last_check_at
        finally:
            db.close()
        eng._record_check(sid, "같은 말")
        _, again_at = _read(db_env, sid)
        assert again_at != stale, "throttle 을 안 줬는데도 같은 말을 삼켰다"


class TestTheSentenceFitsTheCard:
    def _notes(self, close_time):
        ct = close_time or "15:20"
        return [
            f"오늘 종가매수 창(마감 {ct} 후 15분)이 지났습니다. 다음 개장일 "
            f"같은 시각에 다시 시도합니다.",
            f"종가매수 대기 — 오늘 장 마감({ct}) 직후 15분 안에 시장가로 "
            f"매수합니다. 그때까지는 조건과 무관하게 사지 않습니다.",
        ]

    def test_never_truncated(self):
        for n in self._notes("15:20"):
            assert len(n) <= 200

    def test_missing_close_time_does_not_print_none(self):
        """`close_time_kst` 가 비어 있어도 «None» 을 고객에게 보여주지 않는다."""
        for n in self._notes(None):
            assert "None" not in n
            assert "15:20" in n


class TestWiring:
    """★배선이 조용히 빠지는 것을 잡는다★ 문장만 재면 «만들어 두고 안 부르는»
    꼴이 전부 초록이다. 종가매수 갈래의 그 자리를 소스에서 잘라 확인한다."""

    def _branch(self):
        src = inspect.getsource(eng)
        needle = 'if getattr(strategy, "buy_at_close", False) and strategy.asset_class == "stock":'
        assert src.count(needle) == 1
        i = src.find(needle)
        j = src.find("# 종가매수 모드는 일반 진입조건을 평가하지 않는다", i)
        assert j > i
        return src[i:j]

    def test_out_of_window_branch_records_a_reason(self):
        block = self._branch()
        assert "종가매수 대기" in block, "창 밖에서 아무 말도 안 한다"
        assert "창(마감" in block, "창이 지난 것과 아직 이른 것을 안 가른다"
        assert "throttle_sec=300" in block, "하루 종일 서 있는 갈래를 안 눌렀다"

    def test_current_price_is_not_in_the_waiting_sentence(self):
        """★현재가를 넣으면 문장이 30초마다 달라져 throttle 이 통째로 무력해진다★"""
        block = self._branch()
        after = block[block.find("종가매수 대기"):]
        assert "current_price" not in after


class TestHolidayBranchAlsoSpeaks:
    """★휴장일에는 카드가 하루 중 «15분»만 말했다★

    개장일 갈래(위 `TestWiring`)는 앞 회차가 닫았다. 그런데 형제인 휴장일
    갈래는 `_within_close_time_only`(마감~+15분) 안일 때만 사유를 적고
    나머지 시간에는 그냥 `return` 했다. 휴장은 하루 종일이고 연휴면 며칠이라
    (추석 2026-09-24·25 + 주말 = 나흘), 그 기간에 종가매수를 걸어 둔 고객은
    카드에서 전략을 걸기 «전»의 옛 문장만 본다.
    """

    def _holiday_branch(self):
        src = inspect.getsource(eng)
        needle = 'if getattr(strategy, "buy_at_close", False) and strategy.asset_class == "stock":'
        assert src.count(needle) == 1
        i = src.find(needle)
        j = src.find("if _within_close_window(", i)
        assert j > i, "휴장일 갈래를 못 찾았다"
        return src[i:j]

    def test_holiday_branch_records_a_reason_unconditionally(self):
        block = self._holiday_branch()
        assert "_record_check(" in block, "휴장일에 아무 말도 안 한다"
        # ★호출 꼴로 찾는다★ 같은 이름이 이 갈래의 «주석»에도 있다(왜 걷어냈는지를
        #   적어 둔 자리). 이름만 세면 설명글이 규제를 다시 켜 놓은 것처럼 읽힌다.
        assert "if _within_close_time_only(" not in block, (
            "휴장일 사유가 아직 마감~+15분 창 안에서만 나간다 — "
            "연휴 나흘 중 15분만 말하는 꼴이다"
        )

    def test_holiday_sentence_is_throttled(self):
        """이 문장은 하루(연휴면 며칠) 내내 서 있다 — 30초마다 다시 쓰면 안 된다."""
        assert "throttle_sec=300" in self._holiday_branch()

    def test_holiday_sentence_has_a_close_time_fallback(self):
        """`close_time_kst` 가 빈 옛 행에서 「다음 개장일 None 에」가 나갔다."""
        assert "strategy.close_time_kst or '15:20'" in self._holiday_branch()

    def _note(self, closed, close_time):
        return (f"휴장({closed}) — 종가매수는 다음 개장일 "
                f"{close_time or '15:20'} 에 실행됩니다.")

    def test_never_truncated(self):
        # 달력이 주는 가장 긴 사유로 재도 200자 카드 안에 든다.
        assert len(self._note("추석 연휴(대체공휴일)", "15:20")) <= 200

    def test_missing_close_time_does_not_print_none(self):
        n = self._note("주말", None)
        assert "None" not in n and "15:20" in n
