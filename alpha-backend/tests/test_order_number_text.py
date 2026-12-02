"""주문 바디의 수치 표기 — `to_order_str` 과 코인 어댑터 세 곳.

★막고 있는 것★ 파이썬 `str(float)` 은 값이 `1e-4` 보다 작아지면 지수꼴로 적는다.
`coin_strategy_engine.py:105` 의 `volume = per_amount / level` 이 그 나눗셈이라,
BTC 를 8,500원보다 잘게 쪼개 거는 그리드는 수량 칸에 `'5.88e-05'` 를 실어 보냈다.
여기서 세 거래소 주문 바디 전부에 **지수 표기가 남지 않는지** 지킨다.
"""

import re

import pytest

from app.adapters.bithumb_adapter import BithumbAdapter
from app.adapters.coinone_adapter import CoinoneAdapter
from app.adapters.upbit_adapter import UpbitAdapter
from app.services.order_number_text import to_order_str

# 십진수만 — 부호·지수(e/E)가 끼면 안 된다.
DECIMAL_ONLY = re.compile(r"^\d+(\.\d+)?$")


class TestToOrderStr:
    def test_small_quantity_is_not_scientific(self):
        """5,000원어치 BTC = 5.88e-05 — 지수꼴로 나가면 안 된다."""
        assert to_order_str(5_000 / 85_000_000) == "0.00005882352941176471"

    def test_value_is_preserved_exactly(self):
        """표기만 고친다 — 반올림·자리 자르기 금지(실자금 자리)."""
        for v in (5_000 / 85_000_000, 0.1, 1 / 3, 0.00001, 123.456789012345):
            assert float(to_order_str(v)) == v

    def test_integer_float_drops_trailing_dot_zero(self):
        assert to_order_str(85_000_000.0) == "85000000"
        assert to_order_str(4_000_000.0) == "4000000"

    def test_int_and_zero(self):
        assert to_order_str(10_000) == "10000"
        assert to_order_str(0.0) == "0"

    def test_decimal_digits_kept(self):
        assert to_order_str(0.01) == "0.01"
        assert to_order_str(200.02) == "200.02"

    def test_large_value_is_not_scientific(self):
        assert to_order_str(1e20) == "100000000000000000000"

    def test_string_passes_through(self):
        """이미 문자열로 정해 준 값(빗썸 시장가의 '0')은 손대지 않는다."""
        assert to_order_str("0") == "0"

    def test_non_finite_raises(self):
        """'Infinity' 라고 적어 보내느니 주문이 안 나가는 편이 낫다."""
        for bad in (float("inf"), float("-inf"), float("nan")):
            with pytest.raises(ValueError):
                to_order_str(bad)


# ──────────────────────────────────────────────────────────────────────────────
# 어댑터 세 곳 — 작은 수량 주문 바디에 지수 표기가 남지 않는지
# ──────────────────────────────────────────────────────────────────────────────

SMALL_QTY = 5_000 / 85_000_000     # 5,000원어치 BTC → str() 이면 '5.88...e-05'


def _capture(adapter, attr="_place_order"):
    """`_place_order` 를 가로채 바디만 받아 둔다 — 네트워크는 타지 않는다."""
    captured = {}

    async def fake(*args, **kwargs):
        captured["body"] = args[-1]
        return None

    setattr(adapter, attr, fake)
    return captured


def _assert_all_decimal(body: dict):
    for key in ("price", "qty", "units", "volume", "amount"):
        if key in body:
            assert DECIMAL_ONLY.match(body[key]), f"{key}={body[key]!r} 가 십진수가 아니다"


@pytest.mark.asyncio
class TestAdapterBodiesAreDecimal:
    async def test_coinone_buy_limit(self):
        a = CoinoneAdapter()
        cap = _capture(a)
        await a.buy_limit("KRW-BTC", 85_000_000, SMALL_QTY)
        assert cap["body"]["qty"] == "0.00005882352941176471"
        assert cap["body"]["price"] == "85000000"
        _assert_all_decimal(cap["body"])

    async def test_coinone_sell_limit(self):
        a = CoinoneAdapter()
        cap = _capture(a)
        await a.sell_limit("KRW-BTC", 85_000_000, SMALL_QTY)
        _assert_all_decimal(cap["body"])

    async def test_coinone_sell_market(self):
        a = CoinoneAdapter()
        cap = _capture(a)
        await a.sell_market("KRW-BTC", SMALL_QTY)
        _assert_all_decimal(cap["body"])

    async def test_upbit_buy_limit(self):
        a = UpbitAdapter()
        cap = _capture(a)
        await a.buy_limit("KRW-BTC", 85_000_000, SMALL_QTY)
        assert cap["body"]["volume"] == "0.00005882352941176471"
        assert cap["body"]["price"] == "85000000"
        _assert_all_decimal(cap["body"])

    async def test_upbit_sell_market(self):
        a = UpbitAdapter()
        cap = _capture(a)
        await a.sell_market("KRW-BTC", SMALL_QTY)
        _assert_all_decimal(cap["body"])

    async def test_bithumb_buy_limit(self):
        a = BithumbAdapter()
        cap = _capture(a)
        await a.buy_limit("KRW-BTC", 85_000_000, SMALL_QTY)
        assert cap["body"]["units"] == "0.00005882352941176471"
        assert cap["body"]["price"] == "85000000"
        _assert_all_decimal(cap["body"])

    async def test_bithumb_sell_market_keeps_literal_zero_price(self):
        """빗썸 시장가 매도의 price='0' 은 문자열 리터럴 — 그대로 남아야 한다."""
        a = BithumbAdapter()
        cap = _capture(a)
        await a.sell_market("KRW-BTC", SMALL_QTY)
        assert cap["body"]["price"] == "0"
        _assert_all_decimal(cap["body"])
