# -*- coding: utf-8 -*-
"""매수를 **주문 전에** 막는 문이 닫혀도 화면은 그것을 말해야 한다.

★고친 문제★
    앞 회차들이 주문이 **나간 뒤**의 침묵(청산·분할매도·절반매도·자동보유선
    부분매도·분할매수)을 전부 닫았다. 그런데 주문을 내기도 **전에** 돌아가는
    문들은 그대로였다:

        _expired_blocks_buy   만료      ← `_record_check` 있었음
        _limit_blocks_buy     한도      ← `_record_check` 있었음
        _license_blocks_buy   라이선스  ← ★감사로그만, 화면 0건★
        _calc_qty() <= 0      수량 0    ← ★호출부 셋 전부 그냥 return★

    특히 수량 0 은 증권사에게 물어보기도 «전»이다 — 주문이 나간 적이 없으니
    증권사 원문도, 원장도, 실패 기록도 없다. 그래서 카드에는 직전 점검의 예전
    문장이 그대로 남고, 고객은 조건이 맞았는데도 사지 않은 것을 「조건 감시 중」
    으로 읽는다.

    → 라이선스 게이트는 만료 게이트와 **같은 꼴**로 카드에 적고, 수량 0 은
      `_calc_qty` 가 센 까닭(잔고 못 받음 · 잔고 0 · 1주에 못 미침 · 설정이 0)을
      그대로 붙여 호출부 셋 전부에서 적는다. 증권사 탓으로 적지 않는다(§178).
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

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
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    yield Session
    engine.dispose()


def _seed(Session, *, size_type="shares", size_value=50, count=5, done=1,
          asset_class="stock"):
    db = Session()
    try:
        u = m.User(username="bpn_user", email="bpn@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class=asset_class,
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type=size_type, entry_size_value=size_value,
            take_profit_pct=5.0, stop_loss_pct=5.0,
            split_buy_count=count, split_buy_done=done, split_buy_interval_sec=60,
            dca_current_tier=1, dca_multiplier=2.0,
            status="pending_entry",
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
        row = db.query(m.ScheduledStrategy).filter(
            m.ScheduledStrategy.id == sid).first()
        return row.last_check_note
    finally:
        db.close()


def _open_gates_except_qty(monkeypatch):
    """재는 것은 «수량 0» 하나다 — 나머지 문은 연다."""
    monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_license_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_limit_blocks_buy", lambda *a, **k: False)


class TestLicenseGateReachesTheCard:
    """라이선스로 막았으면 **왜 안 샀는지**가 카드에 있어야 한다."""

    @pytest.mark.asyncio
    async def test_entry_blocked_by_license_writes_the_reason(self, db_env, monkeypatch):
        s = _seed(db_env)
        monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: False)
        monkeypatch.setattr(
            "app.services.license_service.is_license_valid", lambda *a, **k: False)
        broker = MagicMock()
        broker.is_mock = False
        broker.buy = MagicMock()

        ok = await eng._execute_entry(s, broker, 70000.0)

        assert ok is False
        broker.buy.assert_not_called()
        note = _note(db_env, s.id)
        assert note != "조건 감시 중", "라이선스로 막아 놓고 카드는 예전 문장 그대로였다"
        assert "라이선스" in note, f"무엇 때문에 막혔는지가 없다: {note}"
        assert "진입" in note, f"어떤 주문이 막혔는지가 없다: {note}"
        # ★매도까지 멈춘 줄 알면 고객이 손으로 팔러 간다 — 그 말을 반드시 적는다★
        assert "손절" in note and "익절" in note, f"보유분 관리가 계속됨을 안 적었다: {note}"

    def test_mock_broker_is_not_blocked_and_says_nothing(self, db_env, monkeypatch):
        """모의는 라이선스 미적용 — 없는 사유를 카드에 적으면 거짓말이다(§178)."""
        s = _seed(db_env)
        broker = MagicMock()
        broker.is_mock = True

        assert eng._license_blocks_buy(s, broker, "005930", "진입") is False
        assert _note(db_env, s.id) == "조건 감시 중"

    @pytest.mark.asyncio
    async def test_dca_blocked_by_license_names_the_tier(self, db_env, monkeypatch):
        """물타기는 차수마다 금액이 커진다 — 몇 차가 막혔는지를 적어야 한다."""
        s = _seed(db_env)
        monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: False)
        monkeypatch.setattr(
            "app.services.license_service.is_license_valid", lambda *a, **k: False)
        broker = MagicMock()
        broker.is_mock = False
        broker.buy = MagicMock()

        ok = await eng._execute_dca_add(s, broker, 66000.0)

        assert ok is False
        broker.buy.assert_not_called()
        note = _note(db_env, s.id)
        assert "2차 추가매수" in note, f"몇 차가 막혔는지가 없다: {note}"


class TestQtyZeroReachesTheCard:
    """수량이 0 이면 주문이 **한 건도** 안 나간다 — 그 까닭이 카드에 있어야 한다."""

    @pytest.mark.asyncio
    async def test_balance_query_failure_is_not_called_zero_balance(self, db_env, monkeypatch):
        """★«못 받았다» 와 «0 이다» 는 다른 말이다★ 조회 실패를 잔고 0 이라 적으면
        고객이 멀쩡한 돈을 두고 입금하러 간다."""
        s = _seed(db_env, size_type="percent_balance", size_value=50)
        _open_gates_except_qty(monkeypatch)
        monkeypatch.setattr(eng, "_available_cash", AsyncMock(return_value=None))
        broker = MagicMock()
        broker.is_mock = True
        broker.buy = MagicMock()

        ok = await eng._execute_entry(s, broker, 70000.0)

        assert ok is False
        broker.buy.assert_not_called()
        note = _note(db_env, s.id)
        assert note != "조건 감시 중", "수량이 0 인데 카드는 예전 문장 그대로였다"
        assert "받지 못했습니다" in note, f"조회 실패를 조회 실패라 안 적었다: {note}"
        assert "0 입니다" not in note, f"조회 실패를 잔고 0 으로 단정했다: {note}"

    @pytest.mark.asyncio
    async def test_zero_balance_says_zero_balance(self, db_env, monkeypatch):
        s = _seed(db_env, size_type="percent_balance", size_value=50)
        _open_gates_except_qty(monkeypatch)
        monkeypatch.setattr(eng, "_available_cash", AsyncMock(return_value=0.0))
        broker = MagicMock()
        broker.is_mock = True

        ok = await eng._execute_entry(s, broker, 70000.0)

        assert ok is False
        note = _note(db_env, s.id)
        assert "주문가능 금액이 0" in note, f"잔고 0 을 그대로 안 적었다: {note}"

    @pytest.mark.asyncio
    async def test_amount_below_one_share_says_so(self, db_env, monkeypatch):
        """5,000원으로 7만원짜리 1주는 못 산다 — 「0주」 가 아니라 그 까닭을 적는다."""
        s = _seed(db_env, size_type="krw", size_value=5000)
        _open_gates_except_qty(monkeypatch)
        broker = MagicMock()
        broker.is_mock = True
        broker.buy = MagicMock()

        ok = await eng._execute_entry(s, broker, 70000.0)

        assert ok is False
        broker.buy.assert_not_called()
        note = _note(db_env, s.id)
        assert "1주에 못 미쳐" in note, f"왜 0주가 됐는지가 없다: {note}"

    @pytest.mark.asyncio
    async def test_split_buy_tranche_names_which_piece(self, db_env, monkeypatch):
        """조각이 빠지면 평단이 계획과 달라진다 — 몇 번째인지를 알아야 셀 수 있다."""
        s = _seed(db_env, size_type="krw", size_value=5000, count=5, done=1)
        _open_gates_except_qty(monkeypatch)
        broker = MagicMock()
        broker.is_mock = True
        broker.buy = MagicMock()

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        broker.buy.assert_not_called()
        note = _note(db_env, s.id)
        assert "분할매수 2/5번째 조각" in note, f"몇 번째 조각인지가 없다: {note}"
        assert "1주에 못 미쳐" in note, f"까닭이 없다: {note}"

    @pytest.mark.asyncio
    async def test_split_buy_zero_qty_does_not_advance_the_counter(self, db_env, monkeypatch):
        """★거짓 진행 금지(§178)★ 안 샀는데 조각수가 오르면 남은 조각을 잃는다."""
        s = _seed(db_env, size_type="krw", size_value=5000, count=5, done=1)
        _open_gates_except_qty(monkeypatch)
        broker = MagicMock()
        broker.is_mock = True

        await eng._split_buy_tranche(s, broker, 70000.0, first=False)

        db = db_env()
        try:
            row = db.query(m.ScheduledStrategy).filter(
                m.ScheduledStrategy.id == s.id).first()
            assert row.split_buy_done == 1
        finally:
            db.close()

    @pytest.mark.asyncio
    async def test_the_reason_does_not_blame_the_broker(self, db_env, monkeypatch):
        """★증권사 탓으로 적지 않는다★ 지난 사이클의 증권사 원문이 붙으면
        고객이 증권사에 헛되이 문의한다."""
        s = _seed(db_env, size_type="krw", size_value=5000)
        _open_gates_except_qty(monkeypatch)
        setattr(s, "_order_fail_note", "주문가능금액이 부족합니다")
        broker = MagicMock()
        broker.is_mock = True

        await eng._execute_entry(s, broker, 70000.0)

        note = _note(db_env, s.id)
        assert "주문가능금액이 부족합니다" not in note, \
            f"주문도 안 냈는데 증권사 원문이 붙었다: {note}"

    @pytest.mark.asyncio
    async def test_stale_reason_does_not_stick_to_the_next_cycle(self, db_env, monkeypatch):
        """지난 사이클의 0 사유가 이번 0 에 붙으면 화면이 거짓말을 한다(§178)."""
        s = _seed(db_env, size_type="percent_balance", size_value=50)
        _open_gates_except_qty(monkeypatch)
        monkeypatch.setattr(eng, "_available_cash", AsyncMock(return_value=None))
        broker = MagicMock()
        broker.is_mock = True

        await eng._execute_entry(s, broker, 70000.0)
        assert "받지 못했습니다" in _note(db_env, s.id)

        # 다음 사이클 — 이번엔 잔고가 정말 0 이다.
        monkeypatch.setattr(eng, "_available_cash", AsyncMock(return_value=0.0))
        await eng._execute_entry(s, broker, 70000.0)

        note = _note(db_env, s.id)
        assert "주문가능 금액이 0" in note, f"이번 사이클의 사유가 아니다: {note}"
        assert "받지 못했습니다" not in note, f"지난 사이클 사유가 그대로 붙었다: {note}"

    @pytest.mark.asyncio
    async def test_positive_qty_still_reaches_the_order(self, db_env, monkeypatch):
        """★문을 새로 만들지 않았다★ 수량이 나오면 주문은 그대로 나가야 한다."""
        s = _seed(db_env, size_type="shares", size_value=10)
        _open_gates_except_qty(monkeypatch)
        monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
        monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
        place = AsyncMock(return_value=(MagicMock(), False, 70000.0))
        monkeypatch.setattr(eng, "_place_buy", place)
        broker = MagicMock()
        broker.is_mock = True

        await eng._execute_entry(s, broker, 70000.0)

        assert place.await_count == 1, "수량이 멀쩡한데 주문이 안 나갔다"
        assert place.await_args.args[3] == 10
