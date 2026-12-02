"""코인 전략이 낸 주문이 매매일지(TradeLog)에 남는지 못박는다.

왜 이 파일이 있나 — 이 엔진은 주문을 내고도 **아무 표에도 안 남기던** 유일한
엔진이었다(주식 `scheduled_strategy_engine` · 해외 `futures_strategy_engine` ·
`order_engine` · `wild_sniper` 는 전부 `record_trade` 를 부른다). 그래서 고객이
코인 전략으로 낸 주문은 매매일지에 한 건도 안 보였고, 전략을 [삭제] 하면
`strategies` 행과 함께 그 거래가 있었다는 사실 자체가 사라졌다.

여기서 재는 것은 «`record_trade` 가 무엇을 들고 불렸는가» 다 — DB 는
`test_trade_log.py` 가 이미 재고 있다. 전부 Mock 격리(외부 거래소 호출 0건).
"""

import os
import sys
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.adapters.crypto_base import CryptoOpenOrder, CryptoOrderResult, CryptoTicker
from app.services.coin_strategy_engine import (
    coin_cycle_error_to_record,
    DCAStrategy,
    GridStrategy,
    MomentumCoinStrategy,
    StrategyState,
    VolatilityBreakoutStrategy,
)


def make_state(strategy_type: str, config: dict) -> StrategyState:
    return StrategyState(
        strategy_id=7,
        user_id=42,
        exchange="upbit",
        market="KRW-BTC",
        strategy_type=strategy_type,
        config=config,
        status="running",
    )


def make_adapter(success: bool = True, message: str = "") -> MagicMock:
    a = MagicMock()
    a.buy_market = AsyncMock(
        return_value=CryptoOrderResult(success=success, order_id="ord-1", message=message)
    )
    a.sell_market = AsyncMock(
        return_value=CryptoOrderResult(success=success, order_id="ord-2", message=message)
    )
    a.get_balance = AsyncMock(return_value=[])
    return a


class TestCoinOrdersAreRecorded:
    """★핵심★ 코인 전략의 실행 지점마다 매매일지 1행이 남아야 한다."""

    @pytest.mark.asyncio
    async def test_dca_buy_records_fill(self):
        adapter = make_adapter(success=True)
        state = make_state("dca", {"dca_amount_krw": 10_000, "dca_interval": "daily"})
        runner = DCAStrategy(adapter, state)
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=50_000_000.0))

        assert rec.call_count == 1, "코인 매수 1건에 매매일지 1행이 남아야 한다"
        kw = rec.call_args.kwargs
        assert kw["user_id"] == 42
        assert kw["strategy_id"] == 7          # ← 전략을 지워도 이 행은 남는다
        assert kw["event"] == "fill"
        assert kw["side"] == "BUY"
        assert kw["source"] == "coin"
        assert kw["asset_class"] == "crypto"
        assert kw["broker"] == "upbit"
        assert kw["symbol"] == "KRW-BTC"
        assert kw["order_no"] == "ord-1"
        assert kw["price"] == 50_000_000.0
        # ★§178★ 시장가 매수는 «얼마어치» 만 보내므로 수량·체결가는 못 잰다 —
        #   0 으로 채우지 않고 비운다.
        assert kw["qty"] is None
        # 아예 안 넘긴다 = 기본값 None 그대로 저장된다.
        assert kw.get("filled_qty") is None
        assert kw.get("filled_price") is None
        assert kw["meta"]["coin_strategy"] == "dca"
        assert kw["meta"]["amount_krw"] == 10_000

    @pytest.mark.asyncio
    async def test_dca_buy_failure_records_reject_with_reason(self):
        """실패도 남는다 — 주문이 왜 안 나갔는지 고객이 볼 수 있어야 한다."""
        adapter = make_adapter(success=False, message="주문 가능 금액 부족")
        state = make_state("dca", {"dca_amount_krw": 10_000, "dca_interval": "daily"})
        runner = DCAStrategy(adapter, state)
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=50_000_000.0))

        assert rec.call_count == 1
        kw = rec.call_args.kwargs
        assert kw["event"] == "reject"
        assert kw["status"] == "FAILED"
        assert kw["message"] == "주문 가능 금액 부족"

    @pytest.mark.asyncio
    async def test_vb_stop_liquidation_records_sell(self):
        """[중지] 청산은 전략 행이 곧 사라지므로 더더욱 남아야 한다."""
        adapter = make_adapter(success=True)
        adapter.get_balance = AsyncMock(return_value=[MagicMock(balance=0.5, currency="BTC")])
        state = make_state("volatility_breakout", {})
        runner = VolatilityBreakoutStrategy(adapter, state)
        await runner.on_start()
        state.internal["position"] = True

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.on_stop()

        assert rec.call_count == 1
        kw = rec.call_args.kwargs
        assert kw["event"] == "fill"
        assert kw["side"] == "SELL"
        assert kw["qty"] == 0.5
        assert kw["meta"]["reason"] == "중지 청산"

    @pytest.mark.asyncio
    async def test_momentum_stop_liquidation_records_sell(self):
        adapter = make_adapter(success=True)
        adapter.get_balance = AsyncMock(return_value=[MagicMock(balance=1.25, currency="BTC")])
        state = make_state("momentum", {})
        runner = MomentumCoinStrategy(adapter, state)
        await runner.on_start()
        state.internal["position"] = True

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.on_stop()

        assert rec.call_count == 1
        kw = rec.call_args.kwargs
        assert kw["side"] == "SELL"
        assert kw["qty"] == 1.25


class TestLoggingNeverBlocksTrading:
    """★로깅 실패가 매매를 절대 막지 않는다★ — 이중 안전망을 못박는다."""

    @pytest.mark.asyncio
    async def test_record_failure_does_not_break_the_order(self):
        adapter = make_adapter(success=True)
        state = make_state("dca", {"dca_amount_krw": 10_000, "dca_interval": "daily"})
        runner = DCAStrategy(adapter, state)
        await runner.on_start()

        with patch(
            "app.services.trade_log_service.record_trade",
            side_effect=RuntimeError("DB down"),
        ):
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=50_000_000.0))

        # 주문은 나갔고 상태도 갱신됐다 — 로깅 실패에 끌려가지 않는다.
        adapter.buy_market.assert_awaited_once()
        assert state.trade_count == 1


# ── 그리드(지정가) ────────────────────────────────────────────
#  왜 따로 있나 — 그리드만 **지정가**다. 시장가 일곱 자리는 «낸 순간 체결» 이라
#  fill 로 남길 수 있었지만, 지정가는 낸 것과 체결된 것이 다른 시점이라 fill 로
#  적으면 안 나간 체결을 적는 셈이 된다(§178). 그래서 submit/cancel 로 남긴다.

GRID_CFG = {
    "grid_count": 4,
    "grid_interval_pct": 10.0,
    "grid_per_amount_krw": 1_000,
}


def make_grid_adapter(success: bool = True, message: str = "") -> MagicMock:
    a = MagicMock()
    a.buy_limit = AsyncMock(
        return_value=CryptoOrderResult(success=success, order_id="buy-1", message=message)
    )
    a.sell_limit = AsyncMock(
        return_value=CryptoOrderResult(success=success, order_id="sell-1", message=message)
    )
    a.get_open_orders = AsyncMock(return_value=[])
    a.cancel_order = AsyncMock(return_value=CryptoOrderResult(success=True, order_id="c-1"))
    return a


class TestGridLimitOrdersAreRecorded:
    """그리드가 낸 지정가 주문·취소가 매매일지에 남아야 한다."""

    @pytest.mark.asyncio
    async def test_initial_grid_placement_records_submit_not_fill(self):
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        # 레벨 5개(80·90·100·110·120) 중 현재가와 같은 100 은 배치하지 않는다 → 4행
        assert rec.call_count == 4, "배치한 지정가마다 매매일지 1행이 남아야 한다"
        events = [c.kwargs["event"] for c in rec.call_args_list]
        assert events == ["submit"] * 4, "★§178★ 지정가 접수를 fill 로 적으면 안 된다"

        sides = [c.kwargs["side"] for c in rec.call_args_list]
        assert sides == ["BUY", "BUY", "SELL", "SELL"]

        kw = rec.call_args_list[0].kwargs
        assert kw["source"] == "coin"
        assert kw["asset_class"] == "crypto"
        assert kw["broker"] == "upbit"
        assert kw["symbol"] == "KRW-BTC"
        assert kw["strategy_id"] == 7          # ← 전략을 지워도 이 행은 남는다
        assert kw["order_no"] == "buy-1"
        # 지정가는 가격·수량을 낸 시점에 **안다** — 시장가와 달리 비우지 않는다.
        assert kw["price"] == 80.0
        assert kw["qty"] == pytest.approx(1_000 / 80.0)
        # 체결된 것은 아니므로 체결란은 비운다.
        assert kw.get("filled_qty") is None
        assert kw.get("filled_price") is None
        assert kw["meta"]["reason"] == "grid_init"
        assert kw["meta"]["ord_type"] == "limit"

    @pytest.mark.asyncio
    async def test_rejected_placement_records_reason(self):
        """거절도 남는다 — 그리드가 왜 안 깔렸는지 고객이 볼 수 있어야 한다."""
        adapter = make_grid_adapter(success=False, message="주문 가능 금액 부족")
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert rec.call_count == 4
        assert {c.kwargs["event"] for c in rec.call_args_list} == {"reject"}
        assert rec.call_args_list[0].kwargs["message"] == "주문 가능 금액 부족"
        assert rec.call_args_list[0].kwargs["status"] == "FAILED"
        # 거절된 주문은 주문번호가 없다 — 지어내지 않는다.
        assert rec.call_args_list[0].kwargs["order_no"] is None

    @pytest.mark.asyncio
    async def test_reorder_after_level_disappears_is_submit_not_fill(self):
        """사라진 주문이 체결인지 취소인지 이 자리로는 못 가른다 — 재배치만 적는다."""
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        # 첫 틱(배치)은 기록을 세지 않는다 — 두 번째 틱만 본다.
        await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))
        state.internal["grid_orders"] = {"90.0": "buy-1"}
        adapter.get_open_orders = AsyncMock(return_value=[])

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert rec.call_count == 1
        kw = rec.call_args.kwargs
        assert kw["event"] == "submit"          # ★fill 이 아니다★
        assert kw["side"] == "SELL"             # 매수 칸이 사라졌으니 위에 매도를 건다
        assert kw["meta"]["reason"] == "grid_reorder"
        assert kw["meta"]["filled_level"] == 90.0
        assert kw["order_no"] == "sell-1"

    @pytest.mark.asyncio
    async def test_stop_cancel_records_cancel_per_order(self):
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        adapter.get_open_orders = AsyncMock(return_value=[
            CryptoOpenOrder(order_id="o-1", market="KRW-BTC", side="bid",
                            price=80.0, volume=12.5, remaining_volume=12.5),
        ])

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.on_stop()

        assert rec.call_count == 1
        kw = rec.call_args.kwargs
        assert kw["event"] == "cancel"
        assert kw["side"] == "BUY"
        assert kw["order_no"] == "o-1"
        assert kw["price"] == 80.0
        assert kw["qty"] == 12.5
        assert kw["meta"]["reason"] == "grid_stop_cancel"

    @pytest.mark.asyncio
    async def test_failed_cancel_is_not_reported_as_cancelled(self):
        """★중지했는데 주문이 살아 있는 상태★ — 「취소했다」고 적으면 위장이다."""
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        adapter.get_open_orders = AsyncMock(return_value=[
            CryptoOpenOrder(order_id="o-9", market="KRW-BTC", side="ask",
                            price=120.0, volume=8.0, remaining_volume=8.0),
        ])
        adapter.cancel_order = AsyncMock(
            return_value=CryptoOrderResult(success=False, message="이미 체결된 주문")
        )

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.on_stop()

        assert rec.call_count == 1
        kw = rec.call_args.kwargs
        assert kw["event"] == "fail"
        assert kw["side"] == "SELL"
        assert kw["status"] == "FAILED"
        assert kw["message"] == "이미 체결된 주문"

    @pytest.mark.asyncio
    async def test_logging_failure_never_blocks_grid_orders(self):
        """감사 기록이 터져도 매매는 계속된다 — 이중 안전망."""
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade",
                   side_effect=RuntimeError("DB down")):
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert adapter.buy_limit.await_count == 2
        assert adapter.sell_limit.await_count == 2
        assert len(state.internal["grid_orders"]) > 0


# ── 틱 실패를 고객이 볼 수 있는가 (2026-09-19 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵇ) ──────────
#
# 여태 틱 실패는 `logger.warning` 으로만 갔다. 서버 로그는 고객이 못 본다 —
# 거래소 조회가 막힌 고객에게 전략은 «켜져 있는데 아무 일도 안 하는» 것으로만
# 보였다. 여기서 재는 것은 ⑴ 한 줄이 남는가 ⑵ 5초마다 쌓이지 않는가 다.

class TestCycleErrorIsToldToCustomer:

    def test_first_error_is_recorded(self):
        assert coin_cycle_error_to_record("", "RuntimeError: 401 Unauthorized") == \
            "RuntimeError: 401 Unauthorized"

    def test_same_reason_is_not_recorded_twice(self):
        """틱은 5초마다 돈다 — 같은 사유를 다시 적으면 고객 매매일지가 덮인다."""
        assert coin_cycle_error_to_record("RuntimeError: 401", "RuntimeError: 401") is None

    def test_changed_reason_is_recorded_again(self):
        assert coin_cycle_error_to_record("RuntimeError: 401", "TimeoutError: ") is not None

    def test_empty_reason_is_not_invented(self):
        """★§178★ 사유가 없으면 지어내지 않는다 — 그 회는 적지 않는다."""
        assert coin_cycle_error_to_record("", "") is None
        assert coin_cycle_error_to_record("", None) is None
        assert coin_cycle_error_to_record("", "   ") is None

    def test_long_reason_is_cut(self):
        out = coin_cycle_error_to_record("", "x" * 900)
        assert out is not None and len(out) == 500

    @pytest.mark.asyncio
    async def test_grid_cycle_error_records_one_fail_row(self):
        """미체결 조회가 터지면 매매일지에 「실패」 한 줄 — 사유와 함께."""
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        state.internal["initialized"] = True      # 배치는 끝난 뒤의 회차
        adapter.get_open_orders = AsyncMock(side_effect=RuntimeError("401 Unauthorized"))

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert rec.call_count == 1
        kw = rec.call_args.kwargs
        assert kw["event"] == "fail"
        assert kw["status"] == "FAILED"
        assert kw["source"] == "coin"
        assert kw["symbol"] == "KRW-BTC"
        assert kw["strategy_id"] == 7
        assert kw["meta"]["reason"] == "grid_cycle"
        # 원문을 그대로 실어 보낸다 — 「키가 끊겼습니다」 로 단정하지 않는다(§178).
        assert "401 Unauthorized" in kw["message"]
        # 전략이 죽었다고 말하지 않는다 — 다음 틱은 그대로 돈다.
        assert "전략은 계속 돕니다" in kw["message"]
        # ★§178★ 주문이 아니므로 수량·가격·매수/매도를 지어내지 않는다.
        assert kw["side"] is None
        assert kw["qty"] is None
        assert kw["price"] is None

    @pytest.mark.asyncio
    async def test_same_grid_error_does_not_pile_up(self):
        """같은 사유로 계속 터져도 매매일지는 한 줄이다."""
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        state.internal["initialized"] = True
        adapter.get_open_orders = AsyncMock(side_effect=RuntimeError("401 Unauthorized"))

        with patch("app.services.trade_log_service.record_trade") as rec:
            for _ in range(5):
                await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert rec.call_count == 1, "5초마다 같은 줄을 쌓으면 고객 기록이 덮인다"

    @pytest.mark.asyncio
    async def test_grid_cycle_error_never_stops_the_strategy(self):
        """감사 기록이 터져도 전략은 계속 돈다 — 이중 안전망."""
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        state.internal["initialized"] = True
        adapter.get_open_orders = AsyncMock(side_effect=RuntimeError("401"))

        with patch("app.services.trade_log_service.record_trade",
                   side_effect=RuntimeError("DB down")):
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert state.status == "running"
