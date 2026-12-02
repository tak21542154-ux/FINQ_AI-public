# -*- coding: utf-8 -*-
"""진입 주문이 거절되면 화면이 **증권사가 뭐라고 했는지**까지 말해야 한다.

★고친 문제★
    진입 조건이 맞아 주문을 냈는데 증권사가 거절하면, 진행 중 카드에 남는 것은
    30초마다 덮어써지는 🔍 "진입 조건은 충족했으나 주문이 체결되지 않았습니다."
    한 줄뿐이었다. 잔고가 모자란 것인지, 지금이 그 증권사가 주문을 안 받는
    시간대인지, 종목이 거래정지인지가 **한 글자도** 없었다 — 고객은 계좌·연결이
    고장난 줄 안다(§178: 사유 없는 실패는 장애와 구분되지 않는다).

    사유가 없었던 것이 아니다. `_finalize_execution` 은 브로커 원문(`msg1`)을
    `OrderExecution.error_message` 와 `ScheduledStrategy.last_fail_reason` 에
    **이미 적고 있었다.** 다만 그 원문을 읽는 화면이 PC 의 📌 줄 하나뿐이고,
    그 줄은 `isCircuit`(서킷브레이커로 영구 정지) 일 때만 그려진다. 즉
      · 1·2번째 거절            → 아무 데도 안 보인다(3번째에야 보인다)
      · 장 미개장 갈래의 거절   → 카운터를 안 올리므로 **영영** 안 보인다
    였다. 원장에는 있고 고객에게만 없는 사유였다.

    → 거절 원문을 이번 사이클 동안 전략 객체에 들고 있다가 같은 자리의
      `_record_check` 문장 뒤에 그대로 붙인다. 가공하지 않고(§178), 사유가
      비어 있으면 한 글자도 안 붙여 예전 문장 그대로 둔다.
"""

import inspect
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


class _Res:
    """브로커 OrderResult 흉내 — `_result_message` 가 `message` 를 읽는다."""

    def __init__(self, message):
        self.message = message


class TestFailNoteHelpers:
    def test_broker_wording_is_kept_verbatim(self):
        s = MagicMock()
        eng._set_order_fail_note(s, res=_Res("주문가능금액이 부족합니다"))
        assert eng._order_fail_suffix(s) == " — 주문가능금액이 부족합니다"

    def test_multiline_reason_is_flattened_to_one_line(self):
        """카드는 한 줄이다 — 브로커 원문의 줄바꿈이 그대로 들어가면 깨진다."""
        s = MagicMock()
        eng._set_order_fail_note(s, res=_Res("장 종료 후에는\n  주문할 수  없습니다"))
        assert eng._order_fail_suffix(s) == " — 장 종료 후에는 주문할 수 없습니다"

    def test_no_reason_means_no_extra_words(self):
        """★없는 사유를 지어내지 않는다(§178)★ 붙일 말이 없으면 예전 문장 그대로.

        사유 없는 `OrderResult` 는 `_result_message` 의 마지막 폴백에 걸려
        `<_Res object at 0x...>` 라는 **파이썬 repr** 이 된다. 그것은 사유가
        아니라 우리 내부 사정이고, 카드에 붙으면 화면이 고장난 것처럼 보인다.
        """
        s = MagicMock()
        eng._set_order_fail_note(s, res=_Res(""))
        assert eng._order_fail_suffix(s) == ""

    def test_missing_attribute_is_not_a_crash(self):
        """속성이 아예 없는 객체(다른 경로로 들어온 전략)에서도 조용히 빈 문자열."""
        class _Bare:
            pass
        assert eng._order_fail_suffix(_Bare()) == ""

    def test_exception_reason_is_carried_too(self):
        s = MagicMock()
        eng._set_order_fail_note(s, error=RuntimeError("연결이 끊겼습니다"))
        assert eng._order_fail_suffix(s) == " — 연결이 끊겼습니다"

    def test_reason_is_capped_so_the_note_is_not_truncated(self):
        """`last_check_note` 는 200자다. 사유가 그 칸을 통째로 먹으면 앞 문장이 잘린다."""
        s = MagicMock()
        eng._set_order_fail_note(s, res=_Res("가" * 500))
        note = ("진입 조건은 충족했으나 주문이 체결되지 않았습니다."
                + eng._order_fail_suffix(s))
        assert len(note) <= 200, "화면에 닿기 전에 잘리면 사유가 반쪽만 보인다"
        assert note.startswith("진입 조건은 충족했으나")


@pytest.fixture
def db_env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    yield Session
    engine.dispose()


def _seed(Session):
    db = Session()
    try:
        u = m.User(username="efr_user", email="efr@t.com", hashed_password="x",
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
        db.expunge(s)
        return s
    finally:
        db.close()


def _no_gates(monkeypatch):
    """주문 전 차단기들(만료·라이선스·한도)만 연다 — 재는 것은 거절 이후다."""
    monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_license_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_limit_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10.0))


class TestEntryCarriesTheReason:
    @pytest.mark.asyncio
    async def test_rejected_entry_leaves_the_broker_wording(self, db_env, monkeypatch):
        s = _seed(db_env)
        _no_gates(monkeypatch)
        res = _Res("장 종료 후에는 주문할 수 없습니다")
        monkeypatch.setattr(eng, "_place_buy", AsyncMock(return_value=(res, False, 0.0)))

        ok = await eng._execute_entry(s, MagicMock(), 71900.0)

        assert ok is False
        assert eng._order_fail_suffix(s) == " — 장 종료 후에는 주문할 수 없습니다"

    @pytest.mark.asyncio
    async def test_no_broker_response_says_so(self, db_env, monkeypatch):
        s = _seed(db_env)
        _no_gates(monkeypatch)
        monkeypatch.setattr(eng, "_place_buy", AsyncMock(return_value=(None, False, 0.0)))

        await eng._execute_entry(s, MagicMock(), 71900.0)

        assert "브로커 응답 없음" in eng._order_fail_suffix(s)

    @pytest.mark.asyncio
    async def test_exception_reason_reaches_the_card(self, db_env, monkeypatch):
        s = _seed(db_env)
        _no_gates(monkeypatch)
        monkeypatch.setattr(eng, "_place_buy",
                            AsyncMock(side_effect=RuntimeError("토큰이 만료됐습니다")))

        await eng._execute_entry(s, MagicMock(), 71900.0)

        assert eng._order_fail_suffix(s) == " — 토큰이 만료됐습니다"

    @pytest.mark.asyncio
    async def test_last_cycle_reason_does_not_stick(self, db_env, monkeypatch):
        """★지난 사유가 이번 실패에 붙으면 화면이 거짓말을 한다(§178)★

        차단기에 막혀 **주문을 내지도 않은** 사이클에 옛 거절 사유가 남아 있으면
        고객은 나가지도 않은 주문이 그 사유로 거절당했다고 읽는다.
        """
        s = _seed(db_env)
        setattr(s, "_order_fail_note", "지난 번 거절 사유")
        monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: True)

        await eng._execute_entry(s, MagicMock(), 71900.0)

        assert eng._order_fail_suffix(s) == ""


class TestWiring:
    """★배선이 조용히 빠지는 것을 잡는다★ 순수 함수만 재면 «만들어 두고 안 부르는»
    꼴이 전부 초록이다. 화면에 닿는 유일한 자리를 소스에서 잘라 확인한다."""

    def test_the_check_note_call_site_appends_the_reason(self):
        src = inspect.getsource(eng)
        # 같은 문장이 docstring·주석에도 여럿 있다. **코드**의 그 자리만 고른다 —
        # 닫는 따옴표 바로 뒤에 줄바꿈이 오는 꼴은 이 호출 하나뿐이다.
        needle = '"진입 조건은 충족했으나 주문이 체결되지 않았습니다."' + chr(10)
        assert src.count(needle) == 1, (
            f"화면에 남기는 그 자리를 하나로 못 골랐다({src.count(needle)}건) — 판정을 못 한다"
        )
        i = src.find(needle)
        assert "_order_fail_suffix(strategy)" in src[i:i + 200], (
            "거절 사유를 붙이지 않고 예전 문장만 적고 있다 — "
            "고객은 다시 계좌·연결 고장으로 오해한다"
        )
