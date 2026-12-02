"""주문 응답의 «체결단가» — 재지 않은 값을 0 으로 적지 않는다.

(2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ².)

★무엇이 고객에게 나갔나 — 소스로 셌다★
  인메모리 모의 현물(`SpotCCXTAdapter` 의 `_mock` 갈래)은 주문을 **접수 즉시 체결**
  로 답하면서 체결단가는 **한 곳도** 내지 않았다. 라우트(`instances.py`)는 그럴 때
  «요청가»(`price`)를 그대로 단가로 옮겨 적었는데, 시장가 주문은 그 값이 0 이다
  (`float(body.get("price") or 0)`). 그래서 고객 텔레그램에 체결 통지가
  「💰 가격: $0.00 · 💵 금액: $0.00」 으로 나갔다 — 체결은 사실인데 숫자가 거짓이다.
"""

from __future__ import annotations

import pytest

from app.adapters import spot_ccxt_adapter as spot_mod
from app.adapters.ccxt_adapter import CCXTAdapter
from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
from app.services.broker_mock_result import order_result_fill_price
from app.services.trade_telegram_notifier import _format_execution_msg, _total_amount


class TestMeasuredOnly:
    """★0 에 체결되는 주문은 없다 — 0 은 «잰 값» 이 아니다(§178)★"""

    def test_none_result_is_unknown(self):
        assert order_result_fill_price(None) is None

    def test_missing_key_is_unknown(self):
        assert order_result_fill_price({"id": "x", "status": "closed"}) is None

    def test_zero_is_not_a_price(self):
        # KIS 해외주식은 «접수만» 한 회에 `filled_price=0` 을 준다.
        assert order_result_fill_price({"filled_price": 0}) is None

    def test_negative_is_not_a_price(self):
        assert order_result_fill_price({"average": -1}) is None

    @pytest.mark.parametrize("bad", ["100", True, False, [1], {"a": 1}])
    def test_non_numeric_is_unknown(self, bad):
        assert order_result_fill_price({"average": bad}) is None

    @pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf")])
    def test_nan_and_inf_are_not_measurements(self, bad):
        assert order_result_fill_price({"average": bad}) is None


class TestBothShapes:
    """CCXT 갈래는 dict 의 `average`, 증권사 어댑터는 객체의 `filled_price` 다."""

    def test_dict_average(self):
        assert order_result_fill_price({"average": 64_120.5}) == pytest.approx(64_120.5)

    def test_dict_filled_price_fallback(self):
        assert order_result_fill_price({"filled_price": 78_900}) == 78_900.0

    def test_object_filled_price(self):
        class Res:
            filled_price = 189.42

        assert order_result_fill_price(Res()) == pytest.approx(189.42)


@pytest.mark.asyncio
class TestAgainstRealAdapters:
    """★소스를 옮겨 적지 않고 어댑터에게 직접 물어본다★"""

    async def test_mock_spot_limit_fills_at_limit_price(self):
        adapter = SpotCCXTAdapter(exchange_id="binance", api_key="", secret="")
        result = await adapter.create_order("BTC/USDT", "buy", 0.5, 100.0, "limit")
        assert result["status"] == "closed"
        # 엔진은 그 가격에 즉시 채운다 — 체결단가는 그 수다.
        assert order_result_fill_price(result) == pytest.approx(100.0)

    async def test_mock_spot_market_uses_real_public_ticker(self, monkeypatch):
        seen = {}

        async def fake_ticker(exchange_id, symbol, default_type="spot"):
            seen["args"] = (exchange_id, symbol, default_type)
            return {"last": 64_120.5}

        monkeypatch.setattr(spot_mod, "public_ticker", fake_ticker)
        adapter = SpotCCXTAdapter(exchange_id="binance", api_key="", secret="")
        # 라우트는 시장가 주문에 `price=0.0` 을 넘긴다.
        result = await adapter.create_order("BTC/USDT", "buy", 0.5, 0.0, "market")
        assert seen["args"] == ("binance", "BTC/USDT", "spot")
        assert order_result_fill_price(result) == pytest.approx(64_120.5)

    async def test_mock_spot_market_without_quote_says_nothing(self, monkeypatch):
        """★못 재면 키 자체를 넣지 않는다★ 0 으로 메우면 「0원 체결」 이 된다."""

        async def no_ticker(exchange_id, symbol, default_type="spot"):
            return None

        monkeypatch.setattr(spot_mod, "public_ticker", no_ticker)
        adapter = SpotCCXTAdapter(exchange_id="binance", api_key="", secret="")
        result = await adapter.create_order("BTC/USDT", "buy", 0.5, 0.0, "market")
        assert "average" not in result
        assert order_result_fill_price(result) is None

    async def test_mock_spot_market_ignores_unusable_quote(self, monkeypatch):
        async def zero_ticker(exchange_id, symbol, default_type="spot"):
            return {"last": 0, "close": None}

        monkeypatch.setattr(spot_mod, "public_ticker", zero_ticker)
        adapter = SpotCCXTAdapter(exchange_id="binance", api_key="", secret="")
        result = await adapter.create_order("BTC/USDT", "buy", 0.5, 0.0, "market")
        assert "average" not in result

    async def test_mock_spot_market_falls_back_to_close(self, monkeypatch):
        async def close_only(exchange_id, symbol, default_type="spot"):
            return {"last": None, "close": 3_450.25}

        monkeypatch.setattr(spot_mod, "public_ticker", close_only)
        adapter = SpotCCXTAdapter(exchange_id="binance", api_key="", secret="")
        result = await adapter.create_order("ETH/USDT", "buy", 1.0, 0.0, "market")
        assert order_result_fill_price(result) == pytest.approx(3_450.25)

    async def test_quote_failure_does_not_break_the_order(self, monkeypatch):
        """시세 조회가 터져도 주문 응답은 종전 그대로 나간다."""

        async def boom(exchange_id, symbol, default_type="spot"):
            raise RuntimeError("공개 API 끊김")

        monkeypatch.setattr(spot_mod, "public_ticker", boom)
        adapter = SpotCCXTAdapter(exchange_id="binance", api_key="", secret="")
        result = await adapter.create_order("BTC/USDT", "buy", 0.5, 0.0, "market")
        assert result["status"] == "closed"
        assert result["filled"] == pytest.approx(0.5)
        assert "average" not in result

    async def test_mock_futures_unchanged(self):
        """★모의 «선물» 은 0글자 안 바뀐다★ 그 회는 체결 자체가 없다."""
        adapter = CCXTAdapter(exchange_id="binance", api_key="", secret="")
        result = await adapter.create_order("BTC/USDT", "buy", 0.5, 100.0, "limit")
        assert result["status"] == "open"
        assert "average" not in result
        assert order_result_fill_price(result) is None


class TestExecutionMessage:
    """고객이 실제로 읽는 문장 — 모르는 단가를 「0원」 이라 적지 않는다."""

    def test_unknown_price_says_so(self):
        msg = _format_execution_msg(
            side="buy", stock_name="BTC/USDT", stock_code="BTC/USDT",
            qty=0.5, price=None, total_amount=None, asset_class="spot",
        )
        assert "체결단가 미확인" in msg
        assert "$0.00" not in msg
        # 체결 자체는 사실이므로 종목·수량은 그대로 알린다.
        assert "매수 체결" in msg
        assert "0.5" in msg

    def test_zero_price_is_treated_as_unknown(self):
        msg = _format_execution_msg(
            side="buy", stock_name="BTC/USDT", stock_code="BTC/USDT",
            qty=0.5, price=0.0, total_amount=0.0, asset_class="spot",
        )
        assert "체결단가 미확인" in msg
        assert "$0.00" not in msg

    def test_known_price_is_unchanged(self):
        msg = _format_execution_msg(
            side="buy", stock_name="BTC/USDT", stock_code="BTC/USDT",
            qty=0.5, price=64_120.5, total_amount=32_060.25, asset_class="spot",
        )
        assert "체결단가 미확인" not in msg
        assert "64,120" in msg

    @pytest.mark.parametrize("bad", [None, 0, -1, True, "100"])
    def test_total_is_unknown_when_price_is(self, bad):
        assert _total_amount(bad, 3) is None

    def test_total_is_price_times_qty(self):
        assert _total_amount(100.0, 0.5) == pytest.approx(50.0)
