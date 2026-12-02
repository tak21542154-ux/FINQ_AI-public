"""인스턴스가 멈춘 채로 남았을 때 전략 화면이 사실을 말하는지 (2026-08-27).

근거(코드 실측):
  · 고객이 '정지' 를 누르면 `instance_manager.stop_instance` 가
    `pause_strategies_for_instance` 로 **전략도 함께** 멈춘다.
  · 그러나 백엔드 재시작 뒤 정정(`reconcile_dead_runtimes`, `767e0ee4`)은
    인스턴스만 'stopped' 로 되돌리고 **전략은 건드리지 않는다** — 일부러 그렇다
    (전략 상태를 서버가 임의로 바꾸는 것은 실매매에 닿는다).
  · 예약매매 엔진은 `ScheduledStrategy.status` 만 보고 전략을 고르고
    (`run_scheduled_strategy_loop`), `_evaluate_one` 은 `TradingInstance.status`
    를 **어디에서도 확인하지 않는다** — 브로커 어댑터를 DB 자격증명으로 직접
    만든다. 아래 `TestEngineDoesNotGateOnInstanceStatus` 가 그 사실을 고정한다.

→ 화면에는 인스턴스 '정지됨' 과 전략 '감시중' 이 동시에 뜬다. 고객은 아무것도
  안 나간다고 믿는데 엔진은 계속 주문을 시도한다. 여기서 고정하는 것은 값이
  아니라 **고객이 그 사실을 보는가** 다(§178).
"""

import pytest
from unittest.mock import MagicMock, AsyncMock, patch


class _FakeInst:
    def __init__(self, iid, status="running"):
        self.id = iid
        self.status = status
        self.user_id = 7
        self.broker_type = "kis"
        self.account_no = "1234567890"
        self.is_mock = False
        self.api_key_enc = None
        self.api_secret_enc = None
        self.connection_type = "openapi"
        self.asset_class = "stock"


def _fake_db(insts):
    db = MagicMock()
    db.query.return_value.filter.return_value.all.return_value = insts
    return db


def _row(strategy_status="pending_entry", instance_id=1):
    """`_to_dict` 가 만드는 dict 중 이 함수가 보는 키만."""
    return {
        "id": 11,
        "instance_id": instance_id,
        "status": strategy_status,
        "instance_status": "",
        "instance_notice": "",
    }


@pytest.fixture
def clean_runtime():
    """재시작 직후 — 프로세스 메모리(`_runtime`)가 비어 있는 상태."""
    from app.services.instance_manager import instance_manager
    saved = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)


def _alive_runtime(mgr, iid):
    rt = MagicMock()
    task = MagicMock()
    task.done.return_value = False
    rt._task = task
    mgr._runtime[iid] = rt


# ── 목록·상세가 붙여 주는 사실 ──────────────────────────────────────────────

class TestInstanceNotice:
    def test_restart_left_instance_stopped_but_strategy_alive(self, clean_runtime):
        """★이 회차의 핵심★ 재시작 뒤 목록을 열면 고객이 사실을 본다."""
        from app.api.routes.scheduled_strategy import _with_instance_state

        insts = [_FakeInst(1, "running")]   # DB 는 아직 '가동중' 이라고 적혀 있다
        out = _with_instance_state(_fake_db(insts), [_row()])

        # 인스턴스 상태는 다른 화면과 같은 한 벌로 사실이 된다.
        assert out[0]["instance_status"] == "stopped"
        notice = out[0]["instance_notice"]
        assert notice, "정지된 인스턴스인데 전략 화면이 아무 말도 하지 않는다"
        assert "정지됨" in notice
        # 고객이 실제로 해야 할 행동이 적혀 있어야 한다.
        assert "일시정지" in notice

    def test_running_instance_gets_no_notice(self, clean_runtime):
        """멀쩡히 도는 인스턴스에 겁주는 문구를 붙이지 않는다."""
        from app.api.routes.scheduled_strategy import _with_instance_state

        _alive_runtime(clean_runtime, 1)
        out = _with_instance_state(_fake_db([_FakeInst(1, "running")]), [_row()])
        assert out[0]["instance_status"] == "running"
        assert out[0]["instance_notice"] == ""

    def test_finished_strategy_gets_no_notice(self, clean_runtime):
        """이미 청산된 전략은 주문을 내지 않는다 — 고지 대상이 아니다."""
        from app.api.routes.scheduled_strategy import _with_instance_state

        out = _with_instance_state(
            _fake_db([_FakeInst(1, "stopped")]), [_row("exited")],
        )
        assert out[0]["instance_status"] == "stopped"
        assert out[0]["instance_notice"] == ""

    def test_entered_strategy_also_warned(self, clean_runtime):
        """진입 완료(entered) 전략도 청산 주문을 낸다 — 같이 알린다."""
        from app.api.routes.scheduled_strategy import _with_instance_state

        out = _with_instance_state(
            _fake_db([_FakeInst(1, "error")]), [_row("entered")],
        )
        assert out[0]["instance_notice"]
        assert "오류" in out[0]["instance_notice"]

    def test_no_instance_id_touches_nothing(self, clean_runtime):
        """인스턴스가 안 물린 전략 때문에 조회를 돌리지 않는다."""
        from app.api.routes.scheduled_strategy import _with_instance_state

        db = _fake_db([])
        out = _with_instance_state(db, [_row(instance_id=None)])
        assert out[0]["instance_status"] == ""
        assert out[0]["instance_notice"] == ""
        db.query.assert_not_called()

    def test_missing_instance_row_says_the_account_is_gone(self, clean_runtime):
        """★앞 회차가 적어 둔 것을 바로잡는다(§178, 2026-09-17)★

        종전에는 「모른다고 둔다」고 적혀 있었다. 그런데 이 조회는
        `TradingInstance.id.in_(ids)` 로 **사용자 필터 없이** 긁어오므로,
        행이 안 나오는 것은 «확인을 못 한 것» 이 아니라 **그 행이
        없다는 사실**이다(조회가 터지면 함수 자체가 예외를 던진다).
        계좌를 지우면(`DELETE /api/instances/{id}`) 전략은 그대로 남아
        영영 아무 일도 안 하는데, 화면은 「감시중」만 보여 줬다.
        상태는 그대로 빈 채로 둔다 — 본 상태가 아니라 행이 없는 것이다.
        (자세한 것은 `test_scheduled_instance_gone_note.py`.)
        """
        from app.api.routes.scheduled_strategy import (
            INSTANCE_GONE_NOTICE, _with_instance_state,
        )

        out = _with_instance_state(_fake_db([]), [_row()])
        assert out[0]["instance_status"] == ""
        assert out[0]["instance_notice"] == INSTANCE_GONE_NOTICE

    def test_reconcile_failure_still_returns_list(self, clean_runtime):
        """정정이 터져도 전략 목록 자체는 내려간다(빈 화면이 더 나쁘다)."""
        from app.api.routes.scheduled_strategy import _with_instance_state

        with patch("app.services.instance_manager.instance_manager."
                   "reconcile_dead_runtimes", side_effect=RuntimeError("boom")):
            out = _with_instance_state(_fake_db([_FakeInst(1, "stopped")]), [_row()])
        assert out[0]["instance_status"] == "stopped"   # DB 값 그대로
        assert out[0]["instance_notice"]

    def test_to_dict_always_has_the_keys(self):
        """구버전 화면·다른 경로가 KeyError 를 만나지 않게 모양을 고정한다."""
        from app.api.routes.scheduled_strategy import _to_dict

        s = MagicMock()
        s.status = "pending_entry"
        s.asset_class = "stock"
        d = _to_dict(s)
        assert d["instance_status"] == ""
        assert d["instance_notice"] == ""

    def test_active_statuses_shared_with_engine(self):
        """'살아 있는 전략' 의 정의를 화면이 따로 갖지 않는다."""
        from app.api.routes import scheduled_strategy as route
        from app.engine import scheduled_strategy_engine as engine

        assert route.ACTIVE_STATUSES is engine.ACTIVE_STATUSES


# ── 고지가 말하는 내용이 사실인가 ───────────────────────────────────────────

class TestEngineDoesNotGateOnInstanceStatus:
    """★고지 문구의 근거★ 인스턴스가 'stopped' 여도 엔진은 계속 평가한다.

    이게 깨지면(엔진이 인스턴스 상태로 막게 되면) 위 문구는 거짓말이 된다 —
    그때는 문구도 함께 고쳐야 한다.
    """

    @pytest.mark.asyncio
    async def test_stopped_instance_still_builds_broker(self):
        from app.engine import scheduled_strategy_engine as engine

        strategy = MagicMock()
        strategy.id = 11
        strategy.instance_id = 1
        strategy.status = "pending_entry"
        strategy.expires_at = None
        strategy.asset_class = "stock"
        strategy.symbol = "005930"

        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = _FakeInst(1, "stopped")
        # ★플랫폼 킬스위치 조회는 다른 모델이다(2026-10-18)★ `SessionLocal()` 을
        #   전부 같은 `db` 로 흉내 내므로, 모델을 안 가리면 `TradingInstance` 자리에
        #   쓸 `_FakeInst` 가 `PlatformSettings` 조회에도 잡혀 `trading_halted`
        #   속성이 없다는 거짓 오류가 난다 — 이 테스트의 관심사(인스턴스 상태로
        #   엔진을 막지 않는가)와 무관하므로 모델별로 가른다.
        from app.models.models import PlatformSettings

        def _query(model):
            q = MagicMock()
            if model is PlatformSettings:
                q.filter.return_value.first.return_value = None
            else:
                q.filter.return_value.first.return_value = _FakeInst(1, "stopped")
            return q

        db.query.side_effect = _query

        adapter = AsyncMock(return_value=MagicMock())
        with patch.object(engine, "SessionLocal", return_value=db), \
             patch("app.adapters.unified_registry.UnifiedRegistry."
                   "get_adapter_async", adapter), \
             patch.object(engine, "_get_current_price", AsyncMock(return_value=None)), \
             patch.object(engine, "_record_check") as rec:
            await engine._evaluate_one(strategy)

        assert adapter.await_count == 1, (
            "인스턴스가 'stopped' 인데도 어댑터를 만들었다 = 주문 경로가 열려 있다. "
            "고지 문구는 이 사실에 기대고 있다."
        )
        rec.assert_called()   # 조용히 끝나지 않는다
