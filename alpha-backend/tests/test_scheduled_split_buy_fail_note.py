# -*- coding: utf-8 -*-
"""분할 매수 조각이 막히면 화면이 **그것을 말해야** 한다.

★고친 문제★
    앞 회차들이 전량 청산(`_execute_exit`) · 분할 매도(`_split_sell_tranche`) ·
    절반매도(`_execute_half_sell`) · 자동보유선 부분매도
    (`_execute_auto_hold_scale`)의 실패 갈래를 카드에 닿게 했다. 그런데
    **분할 매수**(`_split_buy_tranche`)는 자기 주문을 따로 내고 따로 실패하는데
    `_record_check` 가 **0건**이었다 — 예외 · 접수불명 · 거절 · 보낼 경로 없음
    네 갈래 전부가 조용히 `return` 했고, 호출부 둘(`first=True` 진입 첫 조각 ·
    `first=False` 이어지는 조각)도 돌려받은 것이 없어 적을 자리가 없었다.

    ★매수 조각은 할 말이 다르다★ 매도 실패는 「보유분은 그대로」 지만 매수
    실패는 「몇 번째 조각이 안 들어갔고 남은 조각은 몇 개」 다. 조각이 막히면
    `split_buy_done` 이 안 올라가 `split_next_at` 도 그대로다 — 즉 고객은
    「분할 매수 2/5회」 알림까지 받아 놓고 3회차부터 아무 소식이 없는데, 카드에는
    직전 점검의 예전 문장만 남아 **멈춘 것인지 대기인지** 조차 못 가린다.
    평단도 계획과 달라지는데 몇 조각이 빠졌는지를 모르면 셀 수 없다.

    → 네 갈래 모두 `_record_check` 로 사유를 남긴다. 증권사 원문은 앞 회차들과
      **같은 헬퍼**(`_set_order_fail_note`·`_order_fail_suffix`)로 가공 없이
      붙이고(§178), 접수 여부가 불명일 때는 «안 들어갔다» 고 단정하지 않는다
      (같은 조각을 손으로 또 사면 이중 매수가 된다).
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


class _Res:
    """브로커 OrderResult 흉내 — `_order_ok` 는 `success`, `_result_message` 는 `message`."""

    def __init__(self, message="", success=False, order_no=None):
        self.message = message
        self.success = success
        self.order_no = order_no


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


def _seed(Session, *, asset_class="stock", count=5, done=1):
    db = Session()
    try:
        u = m.User(username="sbfn_user", email="sbfn@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class=asset_class,
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=50,
            take_profit_pct=5.0, stop_loss_pct=5.0,
            split_buy_count=count, split_buy_done=done, split_buy_interval_sec=60,
            status="entering", entry_fill_qty=10, entry_fill_price=70000.0,
            expires_at=now + timedelta(days=3), user_consent_at=now,
            last_check_note="조건 감시 중",
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        db.expunge(s)
        return s
    finally:
        db.close()


def _note(Session, sid):
    db = Session()
    try:
        row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
        return row.last_check_note
    finally:
        db.close()


def _open_the_gates(monkeypatch):
    """라이센스·한도·멱등 같은 앞단 문은 연다 — 재는 것은 «주문이 나간 뒤»다."""
    monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_license_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_limit_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())


class TestSplitBuyFailureReachesTheCard:
    @pytest.mark.asyncio
    async def test_rejected_tranche_says_which_piece_and_why(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res("주문가능금액이 부족합니다"))

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        note = _note(db_env, s.id)
        assert note != "조건 감시 중", "조각이 막혔는데 카드는 예전 문장 그대로였다"
        assert "분할매수" in note, f"무슨 주문이 막혔는지가 없다: {note}"
        assert "2/5" in note, f"몇 번째 조각이 막혔는지가 없다: {note}"
        assert "남은 조각 4개" in note, f"남은 조각 수가 없으면 평단을 셀 수 없다: {note}"
        assert "주문가능금액이 부족합니다" in note, "증권사 원문이 가공·누락 없이 붙어야 한다"

    @pytest.mark.asyncio
    async def test_rejected_tranche_does_not_advance_the_counter(self, db_env, monkeypatch):
        """★거짓 진행 금지(§178)★ 안 샀는데 조각수가 오르면 남은 조각을 잃는다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res("거래정지 종목입니다"))

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        db = db_env()
        try:
            row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == s.id).first()
            assert row.split_buy_done == 1
            assert row.entry_fill_qty == 10
            assert row.status == "entering"
        finally:
            db.close()
        assert "거래정지 종목입니다" in _note(db_env, s.id)

    @pytest.mark.asyncio
    async def test_exception_during_tranche_is_not_silence(self, db_env, monkeypatch):
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.buy = MagicMock(side_effect=RuntimeError("토큰이 만료됐습니다"))

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        note = _note(db_env, s.id)
        assert "토큰이 만료됐습니다" in note
        assert "분할매수" in note and "2/5" in note

    @pytest.mark.asyncio
    async def test_first_tranche_failure_also_reaches_the_card(self, db_env, monkeypatch):
        """첫 조각이 막히면 포지션이 아예 없다 — 더더욱 조용하면 안 된다."""
        s = _seed(db_env, done=0)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res("예수금이 부족합니다"))

        await eng._split_buy_tranche(s, broker, 70000.0, first=True)

        note = _note(db_env, s.id)
        assert "1/5" in note, f"첫 조각이라는 것이 없다: {note}"
        assert "남은 조각 5개" in note
        assert "예수금이 부족합니다" in note

    @pytest.mark.asyncio
    async def test_disconnect_is_not_called_a_miss(self, db_env, monkeypatch):
        """★단정 금지★ 응답을 못 받았을 뿐 접수됐을 수도 있다 — 또 사면 이중 매수다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res("connection reset"))

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        note = _note(db_env, s.id)
        assert "접수 여부를 확인 중" in note
        assert "체결되지 않았습니다" not in note
        assert "다시 주문하지 않습니다" in note

    @pytest.mark.asyncio
    async def test_unsupported_asset_class_does_not_blame_the_broker(self, db_env, monkeypatch):
        """`_place_buy` 가 보낼 길을 못 찾은 것은 증권사 거절이 아니다(§178)."""
        s = _seed(db_env, asset_class="no_such_class")
        _open_the_gates(monkeypatch)

        await eng._split_buy_tranche(s, MagicMock(), 70000.0, first=False)

        note = _note(db_env, s.id)
        assert "보낼 수 없습니다" in note
        assert "no_such_class" in note
        assert "남은 조각 4개" in note

    @pytest.mark.asyncio
    async def test_successful_tranche_does_not_leave_a_failure_note(self, db_env, monkeypatch):
        """★성공을 실패처럼 적지 않는다★ 들어간 조각에 거절 문장이 남으면 안 된다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res("정상처리", success=True, order_no="A1"))

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        assert _note(db_env, s.id) == "조건 감시 중"
        db = db_env()
        try:
            row = db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == s.id).first()
            assert row.split_buy_done == 2
        finally:
            db.close()

    @pytest.mark.asyncio
    async def test_idempotent_skip_does_not_overwrite_a_better_reason(self, db_env, monkeypatch):
        """멱등 중복 스킵은 **일부러 안 적는다** — 직전의 더 구체적인 사유를 덮는다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: None)

        await eng._split_buy_tranche(s, MagicMock(), 70000.0, first=False)

        assert _note(db_env, s.id) == "조건 감시 중"

    @pytest.mark.asyncio
    async def test_stale_reason_from_a_previous_cycle_is_not_reused(self, db_env, monkeypatch):
        """★지난 사이클의 사유를 이번 실패에 붙이면 화면이 거짓말을 한다(§178)★"""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        setattr(s, "_order_fail_note", "지난번 사유: 증거금이 부족합니다")
        broker = MagicMock()
        # 사유 없는 거절 — 이번 응답에는 붙일 원문이 없다
        broker.buy = MagicMock(return_value=_Res(""))

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        note = _note(db_env, s.id)
        assert "증거금이 부족합니다" not in note, f"지난 사이클 사유가 새 실패에 붙었다: {note}"
        assert "분할매수" in note

    @pytest.mark.asyncio
    async def test_note_fits_the_column(self, db_env, monkeypatch):
        """카드 한 칸은 200자다 — 증권사가 길게 떠들어도 잘려 나가지 않아야 한다."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res("가" * 400))

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        note = _note(db_env, s.id)
        assert len(note) <= 200
        assert "분할매수" in note and "2/5" in note
        assert "가" * 20 in note, f"증권사 원문이 한 글자도 안 붙었다: {note}"

    @pytest.mark.asyncio
    async def test_buy_gates_stay_untouched(self, db_env, monkeypatch):
        """★주문 전 차단기는 이번에 손대지 않았다★ 그 자리는 따로 잰다(백로그 ᵇ)."""
        s = _seed(db_env)
        _open_the_gates(monkeypatch)
        monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: True)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res("부르지 말아야 한다"))

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        assert broker.buy.call_count == 0, "만료 차단을 뚫고 주문이 나갔다"
