"""매매일지 「사유」 칸이 코인 전략 줄에서 **비어 있지 않은지** 못박는다.

왜 이 파일이 있나(2026-10-02 · 소스로 셌다) — PC/폰 매매일지 표의 「사유」 칸은
서버가 보낸 `message` 를 **가공 없이** 그린다
(`alpha-desktop/src/lib/tradeLogView.ts` `tradeLogReason` =
`(it.message || '').trim()`), 비어 있으면 호출부가 `-` 를 적는다. 그런데
`coin_strategy_engine` 이 남기는 줄 가운데 **성공한 줄은 `message` 를 한 번도
싣지 않았다** — 왜 그 주문이 나갔는지는 `meta["reason"]` 에만 있고 그 칸은
고객 화면에 닿지 않는다. 그래서 그리드 고객의 매매일지는 「코인 현물 · 매수 ·
접수」 가 수십 줄 쌓이는데 사유는 전부 `-` 였다.

여기서 재는 것은 «`record_trade` 가 `message` 로 무엇을 들고 불렸는가» 다.
전부 Mock 격리(외부 거래소 호출 0건).
"""

import os
import sys
from unittest.mock import AsyncMock, patch

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.adapters.crypto_base import CryptoOpenOrder, CryptoTicker
from app.services.coin_strategy_engine import (
    CoinStrategyRunner,
    DCAStrategy,
    GridStrategy,
)

from tests.test_coin_trade_log import (  # 같은 격리 틀을 두 벌 만들지 않는다
    GRID_CFG,
    make_adapter,
    make_grid_adapter,
    make_state,
)

# 고객 화면에 그대로 가면 안 되는 내부 토큰 — 이 파일이 쓰는 잣대 한 벌
INTERNAL_TOKENS = ("grid_init", "grid_reorder", "grid_stop_cancel", "dca")

DCA_CFG = {"dca_amount_krw": 10_000, "dca_interval": "daily"}


def reasons(rec) -> list:
    return [(c.kwargs.get("message") or "") for c in rec.call_args_list]


class TestReasonColumnIsNotEmpty:
    """★핵심★ 성공한 줄도 「사유」 칸에 적을 말이 있어야 한다."""

    @pytest.mark.asyncio
    async def test_grid_initial_placement_says_why(self):
        adapter = make_grid_adapter(success=True)
        runner = GridStrategy(adapter, make_state("grid", GRID_CFG))
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert rec.call_count == 4
        assert reasons(rec) == ["그리드 초기 배치"] * 4

    @pytest.mark.asyncio
    async def test_grid_reorder_says_why(self):
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()
        await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))
        state.internal["grid_orders"] = {"90.0": "buy-1"}
        adapter.get_open_orders = AsyncMock(return_value=[])

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert rec.call_count == 1
        assert rec.call_args.kwargs["message"] == "그리드 반대편 재배치"

    @pytest.mark.asyncio
    async def test_stop_cancel_says_why(self):
        adapter = make_grid_adapter(success=True)
        runner = GridStrategy(adapter, make_state("grid", GRID_CFG))
        await runner.on_start()
        adapter.get_open_orders = AsyncMock(return_value=[
            CryptoOpenOrder(order_id="o-1", market="KRW-BTC", side="bid",
                            price=80.0, volume=12.5, remaining_volume=12.5),
        ])

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.on_stop()

        assert rec.call_count == 1
        assert rec.call_args.kwargs["message"] == "중지 시 미체결 취소"

    @pytest.mark.asyncio
    async def test_dca_buy_says_why(self):
        adapter = make_adapter(success=True)
        runner = DCAStrategy(adapter, make_state("dca", DCA_CFG))
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=50_000_000.0))

        assert rec.call_count == 1
        assert rec.call_args.kwargs["message"] == "DCA 주기 매수"

    @pytest.mark.asyncio
    async def test_no_internal_token_reaches_the_customer(self):
        """★어느 줄에도 영문 내부 키가 서면 안 된다★ 그리드 한 판을 통째로 훑는다."""
        adapter = make_grid_adapter(success=True)
        state = make_state("grid", GRID_CFG)
        runner = GridStrategy(adapter, state)
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))
            state.internal["grid_orders"] = {"90.0": "buy-1"}
            adapter.get_open_orders = AsyncMock(return_value=[])
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))
            adapter.get_open_orders = AsyncMock(return_value=[
                CryptoOpenOrder(order_id="o-1", market="KRW-BTC", side="bid",
                                price=80.0, volume=12.5, remaining_volume=12.5),
            ])
            await runner.on_stop()

        assert rec.call_count >= 6
        for text in reasons(rec):
            for tok in INTERNAL_TOKENS:
                assert tok not in text, f"「사유」 칸에 내부 키가 남았다: {text!r}"


class TestBrokerOriginalTextIsNeverOverwritten:
    """★§178★ 거래소가 준 사유는 한 글자도 안 바뀐다."""

    @pytest.mark.asyncio
    async def test_broker_reject_text_wins_over_label(self):
        adapter = make_adapter(success=False, message="주문 가능 금액 부족")
        runner = DCAStrategy(adapter, make_state("dca", DCA_CFG))
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=50_000_000.0))

        assert rec.call_args.kwargs["message"] == "주문 가능 금액 부족"

    @pytest.mark.asyncio
    async def test_grid_reject_text_wins_over_label(self):
        adapter = make_grid_adapter(success=False, message="주문 가능 금액 부족")
        runner = GridStrategy(adapter, make_state("grid", GRID_CFG))
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert reasons(rec) == ["주문 가능 금액 부족"] * 4

    @pytest.mark.asyncio
    async def test_reject_without_broker_text_does_not_pretend_to_know_why(self):
        """거절인데 거래소가 말이 없으면 «왜 거절인지 아는 척» 하지 않는다."""
        adapter = make_grid_adapter(success=False, message="")
        runner = GridStrategy(adapter, make_state("grid", GRID_CFG))
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        for text in reasons(rec):
            assert text == "그리드 초기 배치 — 거래소가 거절 사유를 주지 않았습니다"


class TestMachineReadColumnsAreUntouched:
    """「사유」를 채우느라 기계가 읽는 칸을 건드리면 안 된다."""

    @pytest.mark.asyncio
    async def test_meta_reason_keeps_its_internal_key(self):
        adapter = make_grid_adapter(success=True)
        runner = GridStrategy(adapter, make_state("grid", GRID_CFG))
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        for c in rec.call_args_list:
            assert c.kwargs["meta"]["reason"] == "grid_init"
            assert c.kwargs["meta"]["ord_type"] == "limit"

    @pytest.mark.asyncio
    async def test_event_status_side_are_unchanged(self):
        adapter = make_grid_adapter(success=True)
        runner = GridStrategy(adapter, make_state("grid", GRID_CFG))
        await runner.on_start()

        with patch("app.services.trade_log_service.record_trade") as rec:
            await runner.run_cycle(CryptoTicker(market="KRW-BTC", trade_price=100.0))

        assert [c.kwargs["event"] for c in rec.call_args_list] == ["submit"] * 4
        assert [c.kwargs["status"] for c in rec.call_args_list] == ["SUCCESS"] * 4
        assert [c.kwargs["side"] for c in rec.call_args_list] == ["BUY", "BUY", "SELL", "SELL"]


class TestFallbackIsHonestWhenNothingIsKnown:
    """★§178★ 적을 말이 없으면 지어내지 않는다."""

    def test_no_reason_at_all_stays_empty(self):
        assert CoinStrategyRunner._reason_text(None, {}, "SUCCESS") is None
        assert CoinStrategyRunner._reason_text(None, None, "SUCCESS") is None

    def test_unknown_reason_passes_through_unchanged(self):
        """이미 한국어인 사유(`돌파 매수`·`익절 +3.2%` …)는 그대로 간다."""
        assert CoinStrategyRunner._reason_text(None, {"reason": "익절 +3.2%"}, "SUCCESS") == "익절 +3.2%"
        assert CoinStrategyRunner._reason_text(None, {"reason": "중지 청산"}, "SUCCESS") == "중지 청산"
