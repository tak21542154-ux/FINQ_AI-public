"""주문 응답의 `filled` — **어댑터가 스스로 잰 체결 수량**만 적는다.

(2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹.)

★왜 이 값이 필요한가 — 어댑터 소스로 셌다★
  거래소 sandbox 에 닿지 못해 **제품 안 인메모리 엔진**으로 강등된 모의 현물은
  `status:"closed"` · `filled: amount` 로 답한다(`spot_ccxt_adapter.py`) — 그 주문은
  접수 즉시 체결이라 «걸려 있는 주문» 이 아니다. 그런데 화면은 그 회에도 「접수됐는지
  확인할 곳이 없습니다」 라고만 적어, 고객은 빈 미체결 칸을 보고 「안 나갔나」로 읽었다.
  같은 자리의 모의 선물은 `status:"open"` 이고 `filled` 키가 **아예 없다** — 자산군이
  아니라 이 한 수가 두 회를 가른다.
"""

from __future__ import annotations

import pytest

from app.adapters.ccxt_adapter import CCXTAdapter
from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
from app.services.broker_mock_result import order_result_filled_qty


class TestMeasuredOnly:
    """★재지 않은 것을 0 으로 적지 않는다(§178)★"""

    def test_none_result_is_unknown(self):
        assert order_result_filled_qty(None) is None

    def test_missing_key_is_unknown_not_zero(self):
        # 모의 «선물» 의 답에는 이 키가 없다 — 「0 체결」 이 아니라 «모른다» 다.
        assert order_result_filled_qty({"id": "x", "status": "open"}) is None

    def test_object_without_attr_is_unknown(self):
        class Bare:
            pass

        assert order_result_filled_qty(Bare()) is None

    @pytest.mark.parametrize("bad", ["3", True, False, None, [1], {"a": 1}])
    def test_non_numeric_is_unknown(self, bad):
        assert order_result_filled_qty({"filled": bad}) is None

    @pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf")])
    def test_nan_and_inf_are_not_measurements(self, bad):
        assert order_result_filled_qty({"filled": bad}) is None

    def test_zero_is_a_measurement_not_unknown(self):
        # 0 을 «잰 회» 는 있다(KIS 해외주식의 `filled_qty=0` = 「접수 — 체결은 별도」).
        # 그 회는 «모른다» 가 아니라 «아직 0» 이다.
        assert order_result_filled_qty({"filled": 0}) == 0.0


class TestBothShapes:
    """증권사 어댑터는 객체이고 CCXT 갈래는 dict 다 — 둘 다 읽는다."""

    def test_dict_filled(self):
        assert order_result_filled_qty({"filled": 0.003}) == pytest.approx(0.003)

    def test_dict_filled_qty_fallback(self):
        assert order_result_filled_qty({"filled_qty": 10}) == 10.0

    def test_object_filled_qty(self):
        class Res:
            filled_qty = 7

        assert order_result_filled_qty(Res()) == 7.0


@pytest.mark.asyncio
class TestAgainstRealAdapters:
    """★소스를 옮겨 적지 않고 어댑터에게 직접 물어본다★

    이 조각이 선 근거는 「모의 현물은 즉시 체결, 모의 선물은 아니다」 하나다. 그 근거가
    어댑터에서 사라지면 화면이 조용히 거짓말을 하게 되므로 여기서 못박는다.
    """

    async def test_mock_spot_reports_immediate_fill(self):
        adapter = SpotCCXTAdapter(exchange_id="binance", api_key="", secret="")
        result = await adapter.create_order("BTC/USDT", "buy", 0.5, 100.0, "limit")
        assert result["status"] == "closed"
        assert order_result_filled_qty(result) == pytest.approx(0.5)

    async def test_mock_futures_reports_no_fill(self):
        adapter = CCXTAdapter(exchange_id="binance", api_key="", secret="")
        result = await adapter.create_order("BTC/USDT", "buy", 0.5, 100.0, "limit")
        assert result["status"] == "open"
        # ★여기서 0 을 내면 화면이 「체결 0」 이라 단정한다★ 모르는 것은 모른다고 둔다.
        assert order_result_filled_qty(result) is None
