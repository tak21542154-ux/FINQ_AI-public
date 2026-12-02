"""조각 ㋔¹⁵ — 업비트만 `CryptoBalance.balance` 에 '주문가능' 을 담는다.

고객이 겪던 것: 업비트에 1,000만원이 있고 그중 300만원짜리 지정가 매수를 걸어 두면
- 총 KRW 가 700만으로 찍히고(묶인 300만이 아예 안 들어온다)
- 주문가능은 700만 − 300만 = **400만** 으로 **두 번** 빠졌다.
매도 주문을 걸어 둔 코인 수량도 같은 이유로 보유에서 빠졌다.

★엔진은 건드리지 않는다★ `coin_strategy_engine.py` 는 `balance` 를 `available_krw`·
매도 `volume` 으로 쓴다 — 업비트에서는 그 뜻이 맞다. 그래서 `balance` 는 그대로 두고
화면이 쓸 `total`(가용+묶인) 을 새 필드로 더했다. 실자금 주문 경로 0줄.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.adapters.crypto_base import CryptoBalance, total_holding


class TestTotalHolding:
    def test_total_이_없으면_balance_가_총보유다(self):
        """코인원·빗썸은 `balance` 가 이미 총 보유다 — 폴백이 그 값을 그대로 돌려준다."""
        b = CryptoBalance(currency="KRW", balance=10_000_000.0, locked=3_000_000.0)
        assert total_holding(b) == pytest.approx(10_000_000.0)

    def test_total_이_있으면_그것을_쓴다(self):
        b = CryptoBalance(currency="KRW", balance=7_000_000.0, locked=3_000_000.0,
                          total=10_000_000.0)
        assert total_holding(b) == pytest.approx(10_000_000.0)

    def test_locked_가_0이면_값이_한푼도_안바뀐다(self):
        """흔한 경우 — 주문을 안 걸어 둔 고객의 화면은 한 글자도 달라지지 않는다."""
        b = CryptoBalance(currency="BTC", balance=0.5, locked=0.0, total=0.5)
        assert total_holding(b) == pytest.approx(0.5)


class TestUpbitAdapterFillsTotal:
    """업비트 `/v1/accounts` — `balance`(주문가능) + `locked` 가 총 보유다."""

    @pytest.fixture
    def adapter(self):
        from app.adapters.upbit_adapter import UpbitAdapter
        a = UpbitAdapter()
        a._access_key = "test_access"
        a._secret_key = "test_secret"
        client = AsyncMock()
        a._client = client
        return a, client

    def _resp(self, payload):
        r = MagicMock()
        r.raise_for_status = MagicMock()
        r.json.return_value = payload
        return r

    @pytest.mark.asyncio
    async def test_묶인_예수금이_총보유에_들어온다(self, adapter):
        a, client = adapter
        client.get = AsyncMock(return_value=self._resp([
            {"currency": "KRW", "balance": "7000000", "locked": "3000000",
             "avg_buy_price": "0"},
        ]))
        balances = await a.get_balance()
        krw = balances[0]
        # `balance` 의 뜻은 안 바꿨다 — 엔진이 주문 가능액으로 쓰는 값이다.
        assert krw.balance == pytest.approx(7_000_000.0)
        assert krw.locked == pytest.approx(3_000_000.0)
        # 화면이 읽을 총 보유는 1,000만원이다.
        assert total_holding(krw) == pytest.approx(10_000_000.0)

    @pytest.mark.asyncio
    async def test_매도주문에_묶인_코인수량도_보유다(self, adapter):
        a, client = adapter
        client.get = AsyncMock(return_value=self._resp([
            {"currency": "BTC", "balance": "0.4", "locked": "0.1",
             "avg_buy_price": "130000000"},
        ]))
        btc = (await a.get_balance())[0]
        assert btc.balance == pytest.approx(0.4)          # 엔진이 쓰는 매도 가능 수량
        assert total_holding(btc) == pytest.approx(0.5)   # 화면이 쓰는 총 보유

    @pytest.mark.asyncio
    async def test_묶인것이_0이면_예전과_같은_값이다(self, adapter):
        a, client = adapter
        client.get = AsyncMock(return_value=self._resp([
            {"currency": "KRW", "balance": "1000000", "locked": "0",
             "avg_buy_price": "0"},
        ]))
        krw = (await a.get_balance())[0]
        assert total_holding(krw) == pytest.approx(krw.balance)


class TestEngineContractUnchanged:
    """★실자금 주문 경로★ 엔진이 읽는 `balance` 의 뜻이 안 바뀌었는지 못박는다."""

    def test_balance_필드는_어댑터_원본_그대로다(self):
        import inspect
        from app.adapters import upbit_adapter
        src = inspect.getsource(upbit_adapter.UpbitAdapter.get_balance)
        assert 'balance=float(item["balance"])' in src, (
            "업비트 `balance` 를 총 보유로 바꾸면 coin_strategy_engine 이 묶인 돈까지 "
            "주문하려 든다 — 그건 이 조각의 범위가 아니다."
        )
