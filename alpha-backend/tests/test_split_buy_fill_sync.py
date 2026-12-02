# -*- coding: utf-8 -*-
"""분할매수 조각의 ⟪뒤늦은 체결 확정⟫ 이 전략 행까지 올라온다 (조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʏˢʸⁿᶜ`).

★고친 문제★
    `_sync_strategy_fill` 은 boundary 를 `startswith("entry")` / `startswith("exit")`
    / `split_sell_{n}` 셋으로만 갈랐다. 분할매수 조각의 boundary 는
    `split_buy_{n}`(+사이클 suffix) 이라 ★어디에도 안 걸려 `else: return` 으로
    빠졌다★ — 재폴링(`_poll_fill_confirm`)이나 재기동 대사(`_mark_reconciled`)가
    증권사에서 진짜 체결가를 받아 와도 전략 행은 ⟪한 글자도⟫ 안 바뀌었다.

    형제 조각(`686250303`)이 분할매수 갈래에 `_fill_confirmation` 을 세우면서
    「국내주식 어댑터 아홉은 접수 응답에 ⟪우리가 보낸 주문가⟫ 를 되돌려 주므로
    (`_ack_echoes_request`) 그 조각은 거의 늘 `assumed_ack` 으로 끝나고, 재폴링·
    대사가 진짜 체결가를 들고 와도 이 함수가 못 고친다」 고 그 자리에 적어 두었다.
    ⇒ 분할매수로 진입을 끝낸 전략의 평단은 ★가정가로 굳었다★ — 그 수는 표시용이
    아니라 `_check_exit_condition` 이 익절·손절·보유선을 재는 바로 그 수다.

여기서 못질하는 계약:
  · 분할매수 ★마지막★ 조각이 뒤늦게 확정되면 평단이 ⟪그 조각의 무게만큼⟫ 움직인다
  · ★평단을 덮지 않는다★ — 앞 조각들이 산 가격이 남는다(가중평균 규약)
  · `dca_last_fill_price`(다음 물타기 차수의 기준)는 마지막 조각의 확정 체결가로 선다
  · ★두 번 고쳐지지 않는다★ — 고친 뒤에는 `req_price` 와 어긋나 두 번째 호출이 0글자
  · 조각이 ⟪하나뿐⟫ 인 회만 `entry_fill_confirmed`(= 「✓ 체결」)로 올라간다 —
    앞 조각이 있는 회는 그 조각들의 확정 여부를 잴 칸이 0개다(§178)
  · ⟪아직 사는 중⟫(`entering`) · 마지막이 아닌 조각 · 이미 확정인 회 ·
    가격을 모르는 회(`fill_price<=0`)에 평단은 ★0글자★
  · `entry_fill_qty`(조각들의 합)는 이 조각 수량으로 덮이지 않는다
  · 진입(`entry`)·전량청산(`exit_*`)·분할매도 갈래의 종전 동작은 0줄 변동
"""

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


def _seed(Session, *, strategy=None, execution=None):
    """전략 1행 + 예약(OrderExecution) 1행. 반환: (strategy_id, execution_id).

    기본 시나리오 — 30주를 3조각(각 10주)으로 산 전략:
      · 1조각 69,000 · 2조각 70,000 ⇒ 둘은 확정 체결가
      · 3조각(마지막) 71,000 은 ★가정가★ (증권사가 주문가를 되돌려준 회)
      ⇒ 평단 (69,000+70,000+71,000)/3 = 70,000 · `dca_last_fill_price` 71,000
    """
    db = Session()
    try:
        n = db.query(m.User).count() + 1
        u = m.User(username=f"bsync{n}", email=f"bsync{n}@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        sf = dict(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=30,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=False,
            split_buy_count=3, split_buy_done=3,
            status="entered",
            entry_fill_qty=30.0, entry_fill_price=70000.0,
            entry_fill_confirmed=False, entry_fill_source="assumed_ack",
            entry_filled_at=now - timedelta(minutes=30),
            dca_last_fill_price=71000.0, dca_current_tier=1,
            expires_at=now + timedelta(days=3), user_consent_at=now,
        )
        sf.update(strategy or {})
        s = m.ScheduledStrategy(**sf)
        db.add(s)
        db.commit()
        db.refresh(s)

        ef = dict(
            idempotency_key=f"bk{n}", strategy_id=s.id, user_id=u.id, action="BUY",
            boundary="split_buy_3", trading_day="2026-10-17",
            qty=10.0, req_price=71000.0, status="acked", broker_order_no="B1",
        )
        ef.update(execution or {})
        e = m.OrderExecution(**ef)
        db.add(e)
        db.commit()
        db.refresh(e)
        return s.id, e.id
    finally:
        db.close()


def _row(Session, sid):
    db = Session()
    try:
        return db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
    finally:
        db.close()


# ──────────────────────────────────────────────────────────────────────────
# 1. 막혀 있던 길이 열린다
# ──────────────────────────────────────────────────────────────────────────
class TestSplitBuyReachesStrategyRow:
    def test_last_tranche_confirmation_moves_average(self, db_env):
        """★핵심★ 마지막 조각이 뒤늦게 확정되면 평단이 그 조각의 무게만큼 움직인다."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        # 71,000 → 71,500 (+500) 이 10/30 의 무게로 평단에 더해진다.
        assert s.entry_fill_price == pytest.approx(70000.0 + 500.0 * 10.0 / 30.0)

    def test_average_is_corrected_not_overwritten(self, db_env):
        """★앞 조각들이 산 가격이 남는다★ 전량진입 갈래처럼 덮으면 70,000 → 71,500 이 된다."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.entry_fill_price != pytest.approx(71500.0), (
            "덮어쓰면 앞 두 조각이 69,000·70,000 에 산 사실이 사라진다"
        )

    def test_dca_base_moves_to_confirmed_price(self, db_env):
        """다음 물타기 차수의 기준(`dca_last_fill_price`)은 ⟪마지막 조각의 체결가⟫ 다."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        assert _row(db_env, sid).dca_last_fill_price == pytest.approx(71500.0)

    def test_total_qty_is_untouched(self, db_env):
        """`entry_fill_qty` 는 조각들의 ⟪합⟫ 이다 — 이 조각 수량으로 덮이지 않는다."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        assert _row(db_env, sid).entry_fill_qty == pytest.approx(30.0)

    def test_second_call_changes_nothing(self, db_env):
        """★두 번 고쳐지지 않는다★ 고친 뒤에는 행의 수가 `req_price` 와 어긋난다."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        once = _row(db_env, sid).entry_fill_price
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="reconcile")
        assert _row(db_env, sid).entry_fill_price == pytest.approx(once)

    def test_cycle_suffix_boundary_is_matched(self, db_env):
        """반복매매 사이클 suffix(`split_buy_3_c2`)도 같은 조각이다."""
        sid, eid = _seed(db_env, execution={"boundary": "split_buy_3_c2"})
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.entry_fill_price == pytest.approx(70000.0 + 500.0 * 10.0 / 30.0)


# ──────────────────────────────────────────────────────────────────────────
# 2. 「✓ 체결」 로 올라가는 회 — 조각이 ⟪하나뿐⟫ 일 때만
# ──────────────────────────────────────────────────────────────────────────
class TestSingleTrancheConfirms:
    def _single(self):
        return dict(split_buy_count=1, split_buy_done=1,
                    entry_fill_qty=10.0, entry_fill_price=71000.0,
                    dca_last_fill_price=71000.0)

    def test_single_tranche_is_marked_confirmed(self, db_env):
        """평단이 그 한 조각의 수 하나이므로 ⟪가정가가 섞이지 않았다⟫ 가 증명된다."""
        sid, eid = _seed(db_env, strategy=self._single(),
                         execution={"boundary": "split_buy_1"})
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.entry_fill_confirmed is True
        assert s.entry_fill_price == pytest.approx(71500.0)
        assert s.entry_fill_source == "broker"

    def test_single_tranche_price_unknown_keeps_confirmed_false(self, db_env):
        """★체결 사실만 올라간다★ 가격을 모르는 회(잔고 교차확인)는 확정이 아니다."""
        sid, eid = _seed(db_env, strategy=self._single(),
                         execution={"boundary": "split_buy_1"})
        eng._sync_strategy_fill(eid, fill_price=0.0, fill_qty=10.0, source="balance")
        s = _row(db_env, sid)
        assert s.entry_fill_confirmed is False
        assert s.entry_fill_source == "balance", "「✓ 체결 (체결가 확인 중)」 의 근거"
        assert s.entry_fill_price == pytest.approx(71000.0), "모르는 가격은 안 고친다"

    def test_multi_tranche_source_is_untouched(self, db_env):
        """★앞 조각이 있는 회는 ⟪다 샀다⟫ 로 읽히게 하지 않는다★(앞 조각은 미체결일 수 있다)."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.entry_fill_confirmed is False
        assert s.entry_fill_source == "assumed_ack"


# ──────────────────────────────────────────────────────────────────────────
# 3. 적지 않는 회 — ⟪모르는 것을 고치지 않는다⟫(§178)
# ──────────────────────────────────────────────────────────────────────────
class TestSplitBuySilentCases:
    def test_still_entering_is_untouched(self, db_env):
        """아직 조각이 남은 회(`entering`)의 평단은 다음 조각이 또 움직인다."""
        sid, eid = _seed(db_env, strategy={"status": "entering", "split_buy_done": 2,
                                           "entry_fill_qty": 20.0,
                                           "entry_fill_price": 69500.0,
                                           "dca_last_fill_price": 70000.0},
                         execution={"boundary": "split_buy_2", "req_price": 70000.0})
        eng._sync_strategy_fill(eid, fill_price=70500.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.entry_fill_price == pytest.approx(69500.0)
        assert s.dca_last_fill_price == pytest.approx(70000.0)

    def test_non_final_tranche_is_untouched(self, db_env):
        """끝난 전략이라도 ⟪마지막이 아닌⟫ 조각으로는 고치지 않는다(사람 몫)."""
        sid, eid = _seed(db_env, execution={"boundary": "split_buy_1",
                                            "req_price": 69000.0})
        eng._sync_strategy_fill(eid, fill_price=69300.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.entry_fill_price == pytest.approx(70000.0)
        assert s.dca_last_fill_price == pytest.approx(71000.0)

    def test_already_confirmed_is_untouched(self, db_env):
        """주문 시점에 증권사가 체결을 돌려준 회는 되쓸 근거가 0개다."""
        sid, eid = _seed(db_env, strategy={"entry_fill_confirmed": True,
                                           "entry_fill_source": "broker"})
        eng._sync_strategy_fill(eid, fill_price=99999.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.entry_fill_price == pytest.approx(70000.0)
        assert s.dca_last_fill_price == pytest.approx(71000.0)

    def test_price_unknown_leaves_money_alone(self, db_env):
        """`fill_price<=0` = ⟪체결은 알고 가격은 모른다⟫ — 평단에 0글자."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=0.0, fill_qty=10.0, source="balance")
        s = _row(db_env, sid)
        assert s.entry_fill_price == pytest.approx(70000.0)
        assert s.dca_last_fill_price == pytest.approx(71000.0)

    def test_dca_moved_the_base_so_nothing_is_corrected(self, db_env):
        """물타기가 뒤에 `dca_last_fill_price` 를 덮은 회는 ⟪무엇을 얼마로 적었는지⟫ 를 모른다."""
        sid, eid = _seed(db_env, strategy={"dca_last_fill_price": 67000.0,
                                           "dca_current_tier": 2})
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.entry_fill_price == pytest.approx(70000.0)
        assert s.dca_last_fill_price == pytest.approx(67000.0)

    def test_sell_action_on_split_buy_boundary_is_ignored(self, db_env):
        """action 이 SELL 인 행은 이 갈래가 아니다(원장 꼴이 어긋난 회)."""
        sid, eid = _seed(db_env, execution={"action": "SELL"})
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        assert _row(db_env, sid).entry_fill_price == pytest.approx(70000.0)
