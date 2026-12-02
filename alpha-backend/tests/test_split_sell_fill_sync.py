# -*- coding: utf-8 -*-
"""분할매도 조각의 ⟪뒤늦은 체결 확정⟫ 이 전략 행까지 올라온다 (조각 `ᵈʳᵛ-ˢᵖˡˢʸⁿᶜ`).

★고친 문제★
    `_sync_strategy_fill` 은 boundary 를 `startswith("entry")` / `startswith("exit")`
    둘로만 갈랐다. 분할매도 조각의 boundary 는 `split_sell_{n}`(+사이클 suffix)
    이라 ★둘 다에 안 걸려 `else: return` 으로 빠졌다★ — 재폴링(`_poll_fill_confirm`)
    이나 재기동 대사(`_mark_reconciled`)가 증권사에서 진짜 체결가를 받아 와도
    전략 행은 ⟪한 글자도⟫ 안 바뀌었다.

    형제 조각(`0b632c83f`)이 분할 갈래에 `exit_fill_confirmed`·`exit_fill_source`
    를 세우면서 「`_sync_strategy_fill` 도 이 갈래를 못 고친다」 고 그 자리에 적어
    두었고, 그 뒤 ⟪에코면 미확정⟫(`60efde9ca`)이 서자 ★분할매도로 끝난 전략이
    미확정으로 남는 회가 실제로 생겼다★(국내주식 어댑터 아홉이 접수 응답에
    ⟪우리가 보낸 주문가⟫ 를 되돌려 주므로 그 회는 `assumed_ack` 이다).
    ⇒ 고객은 체결이 다 끝난 매매에 ★영영★ 「청산 체결 확인 중」 을 보았다.

여기서 못질하는 계약:
  · 분할매도 ★마지막★ 조각이 뒤늦게 확정되면 `exit_fill_price`·`exit_fill_confirmed`·
    `exit_fill_source` 가 올라온다
  · ★`realized_pnl` 은 덮지 않고 ⟪그 조각만⟫ 고친다★ — 앞 조각들이 번 돈이 남는다
  · 율(`realized_pnl_pct`)도 조각 갈래와 같은 ⟪수량 가중평균⟫ 규약으로 움직인다
  · ⟪아직 파는 중⟫(`exiting`)인 회 · 마지막이 아닌 조각 · 이미 확정인 회 ·
    가격을 모르는 회(`fill_price<=0`) 는 ★0글자★
  · 행에 적힌 가정가가 그 조각의 `req_price` 와 어긋나는 회는 돈을 손대지 않는다(§178)
  · 진입(`entry`)·전량청산(`exit_*`) 갈래의 종전 동작은 0줄 변동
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
    """전략 1행 + 예약(OrderExecution) 1행. 반환: (strategy_id, execution_id)."""
    db = Session()
    try:
        n = db.query(m.User).count() + 1
        u = m.User(username=f"ssync{n}", email=f"ssync{n}@t.com", hashed_password="x",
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
            # 30주를 3조각으로 팔아 끝난 전략 — 마지막 조각(10주)이 미확정이다.
            split_sell_count=3, split_sell_done=3,
            status="exited", entry_fill_qty=0.0, entry_fill_price=70000.0,
            entry_fill_confirmed=True, entry_filled_at=now - timedelta(hours=3),
            exit_fill_qty=30.0, exit_filled_at=now,
            exit_fill_price=74000.0, exit_fill_confirmed=False,
            exit_reason="take_profit",
            # 앞 두 조각(각 10주)은 72,000·73,000 에 ⟪확정⟫ 으로 팔렸고,
            # 마지막 10주는 가정가 74,000 으로 적혔다.
            #   (72000−70000)*10 + (73000−70000)*10 + (74000−70000)*10 = 90,000
            realized_pnl=90000.0,
            #   율은 수량 가중평균 — (2.857 + 4.286 + 5.714)/3
            realized_pnl_pct=4.285714285714286,
            expires_at=now + timedelta(days=3), user_consent_at=now,
        )
        sf.update(strategy or {})
        s = m.ScheduledStrategy(**sf)
        db.add(s)
        db.commit()
        db.refresh(s)

        ef = dict(
            idempotency_key=f"k{n}", strategy_id=s.id, user_id=u.id, action="SELL",
            boundary="split_sell_3", trading_day="2026-10-17",
            qty=10.0, req_price=74000.0, status="acked", broker_order_no="A1",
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
class TestSplitSellReachesStrategyRow:
    def test_last_tranche_confirmation_lands_on_strategy_row(self, db_env):
        """★핵심★ 분할 마지막 조각이 뒤늦게 확정되면 고객이 보는 세 칸이 올라온다."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=74850.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.exit_fill_confirmed is True, "여태 이 갈래는 영영 False 였다"
        assert s.exit_fill_price == 74850.0
        assert s.exit_fill_source == "broker"

    def test_money_is_corrected_not_overwritten(self, db_env):
        """★앞 조각들이 번 돈이 남는다★ 전량청산 갈래처럼 덮으면 90,000 → 48,500 이 된다."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=74850.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        # 마지막 조각만 74,000 → 74,850 (+850 × 10주 = +8,500)
        assert s.realized_pnl == pytest.approx(98500.0)
        assert s.realized_pnl != pytest.approx((74850.0 - 70000.0) * 10.0), (
            "덮어쓰면 앞 두 조각이 번 돈이 사라진다"
        )

    def test_pct_moves_by_that_tranche_weight_only(self, db_env):
        """율도 조각 갈래와 같은 ⟪수량 가중평균⟫ 규약이다 — 10/30 의 무게로만 움직인다."""
        sid, eid = _seed(db_env)
        before = _row(db_env, sid).realized_pnl_pct
        eng._sync_strategy_fill(eid, fill_price=74850.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        delta = (74850.0 - 74000.0) / 70000.0 * 100 * 10.0 / 30.0
        assert s.realized_pnl_pct == pytest.approx(before + delta)

    def test_cycle_suffix_boundary_is_matched(self, db_env):
        """반복매매 사이클 suffix(`split_sell_3_c2`)도 같은 조각이다."""
        sid, eid = _seed(db_env, execution={"boundary": "split_sell_3_c2"})
        eng._sync_strategy_fill(eid, fill_price=74850.0, fill_qty=10.0, source="broker")
        assert _row(db_env, sid).exit_fill_confirmed is True


# ──────────────────────────────────────────────────────────────────────────
# 2. 적지 않는 회 — ⟪모르는 것을 고치지 않는다⟫(§178)
# ──────────────────────────────────────────────────────────────────────────
class TestSplitSellSilentCases:
    def test_still_exiting_is_untouched(self, db_env):
        """아직 조각이 남은 회(`exiting`)에 청산가를 세우지 않는다."""
        sid, eid = _seed(db_env, strategy={"status": "exiting", "split_sell_done": 2},
                         execution={"boundary": "split_sell_2"})
        eng._sync_strategy_fill(eid, fill_price=74850.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.exit_fill_confirmed is False
        assert s.exit_fill_price == 74000.0
        assert s.realized_pnl == pytest.approx(90000.0)

    def test_non_final_tranche_is_untouched(self, db_env):
        """끝난 전략이라도 ⟪마지막이 아닌⟫ 조각으로 그 칸을 덮지 않는다."""
        sid, eid = _seed(db_env, execution={"boundary": "split_sell_1"})
        eng._sync_strategy_fill(eid, fill_price=71500.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.exit_fill_price == 74000.0, "마지막 조각의 수를 앞 조각이 덮었다"
        assert s.realized_pnl == pytest.approx(90000.0)

    def test_already_confirmed_is_untouched(self, db_env):
        """주문 시점에 증권사가 체결을 돌려준 회는 되쓸 근거가 0개다."""
        sid, eid = _seed(db_env, strategy={"exit_fill_confirmed": True,
                                           "exit_fill_source": "broker"})
        eng._sync_strategy_fill(eid, fill_price=99999.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.exit_fill_price == 74000.0
        assert s.realized_pnl == pytest.approx(90000.0)

    def test_price_unknown_leaves_money_alone(self, db_env):
        """잔고 교차확인 같은 보조 신호(`fill_price<=0`)는 출처만 남긴다."""
        sid, eid = _seed(db_env)
        eng._sync_strategy_fill(eid, fill_price=0.0, fill_qty=10.0, source="balance")
        s = _row(db_env, sid)
        assert s.exit_fill_source == "balance"
        assert s.exit_fill_confirmed is False, "모르는 가격을 확정으로 적으면 지어내는 것이다"
        assert s.exit_fill_price == 74000.0
        assert s.realized_pnl == pytest.approx(90000.0)

    def test_assumed_price_mismatch_leaves_money_alone(self, db_env):
        """행에 적힌 수가 그 조각의 `req_price` 와 어긋나면 ⟪모른다⟫ — 돈을 손대지 않는다."""
        sid, eid = _seed(db_env, execution={"req_price": 71234.0})
        eng._sync_strategy_fill(eid, fill_price=74850.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.exit_fill_source == "broker", "출처는 남긴다"
        assert s.exit_fill_confirmed is False
        assert s.exit_fill_price == 74000.0
        assert s.realized_pnl == pytest.approx(90000.0)

    def test_entry_price_unknown_leaves_money_alone(self, db_env):
        """진입 체결가가 0 인 행은 분모가 없다 — 손익을 ⟪짓지⟫ 않는다."""
        sid, eid = _seed(db_env, strategy={"entry_fill_price": 0.0, "realized_pnl": 0.0,
                                           "realized_pnl_pct": 0.0})
        eng._sync_strategy_fill(eid, fill_price=74850.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.exit_fill_confirmed is True, "체결 사실과 가격은 확인됐다"
        assert s.realized_pnl == pytest.approx(0.0)
        assert s.realized_pnl_pct == pytest.approx(0.0)

    def test_split_buy_boundary_is_not_an_exit(self, db_env):
        """분할★매수★ 조각은 이 갈래가 아니다 — 종전처럼 건드리지 않는다."""
        sid, eid = _seed(db_env, execution={"boundary": "split_buy_3", "action": "BUY"})
        eng._sync_strategy_fill(eid, fill_price=69000.0, fill_qty=10.0, source="broker")
        s = _row(db_env, sid)
        assert s.exit_fill_confirmed is False
        assert s.entry_fill_price == 70000.0


# ──────────────────────────────────────────────────────────────────────────
# 3. 형제 갈래(진입·전량청산)는 0줄 변동
# ──────────────────────────────────────────────────────────────────────────
class TestSiblingBranchesUnchanged:
    def test_full_exit_still_recomputes(self, db_env):
        """전량 청산은 한 번에 끝나므로 종전대로 ⟪다시 계산⟫ 한다."""
        sid, eid = _seed(
            db_env,
            strategy={"split_sell_count": 0, "split_sell_done": 0, "exit_fill_qty": 0.0,
                      "entry_fill_qty": 30.0, "realized_pnl": 0.0, "realized_pnl_pct": 0.0,
                      "exit_fill_price": 0.0},
            execution={"boundary": "exit_take_profit"},
        )
        eng._sync_strategy_fill(eid, fill_price=74850.0, fill_qty=30.0, source="broker")
        s = _row(db_env, sid)
        assert s.exit_fill_confirmed is True
        assert s.realized_pnl == pytest.approx((74850.0 - 70000.0) * 30.0)

    def test_entry_branch_still_syncs(self, db_env):
        sid, eid = _seed(
            db_env,
            strategy={"entry_fill_confirmed": False, "entry_fill_price": 0.0},
            execution={"boundary": "entry", "action": "BUY"},
        )
        eng._sync_strategy_fill(eid, fill_price=70120.0, fill_qty=30.0, source="broker")
        s = _row(db_env, sid)
        assert s.entry_fill_confirmed is True
        assert s.entry_fill_price == 70120.0
        assert s.dca_last_fill_price == 70120.0


# ──────────────────────────────────────────────────────────────────────────
# 4. boundary 회차 파싱
# ──────────────────────────────────────────────────────────────────────────
class TestTrancheNoParsing:
    @pytest.mark.parametrize("boundary,expected", [
        ("split_sell_1", 1),
        ("split_sell_3", 3),
        ("split_sell_12", 12),
        ("split_sell_3_c2", 3),
        ("split_buy_3", None),
        ("exit_take_profit", None),
        ("entry", None),
        ("half_sell", None),
        ("", None),
        (None, None),
    ])
    def test_parse(self, boundary, expected):
        assert eng._split_sell_tranche_no(boundary) == expected
