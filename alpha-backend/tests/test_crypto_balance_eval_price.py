"""코인 잔고 — 「총 평가자산」은 매수원가가 아니라 **현재가**로 평가한다 (§178).

배경(코드에서 실측 2026-09-02, 조각 ㋔¹²):
  `GET /api/crypto/balance` 는 코인을 `balance * avg_buy_price` — 즉 **매수원가**로
  더해 `total_krw` 를 만들었다. 그런데 모바일 코인 홈(`crypto-home.tsx` 의
  balanceLabel)은 그 값을 **「총 평가자산」**으로 찍는다. 원가를 평가라고 말한 것이다.
  같은 제품의 PC 경로(`instances.py` 의 `crypto-balance`)는 public 현재가로 평가하고
  **실패할 때만** 매수가로 폴백한다 — 폰과 PC 가 같은 계좌를 다르게 말했다.

여기서 고정하는 계약:
  · 현재가를 얻으면 평가는 **현재가 기준**이다(매수가가 아니다)
  · 현재가 조회가 실패하면 **매수가로 폴백**한다(지어내지 않는다 — PC 와 같은 규칙)
  · 원화 잔고는 그대로 더해지고, 보유 수량 0 은 여전히 목록에서 빠진다
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from fastapi.testclient import TestClient


@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture
def auth_headers(client):
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin1234"})
    if resp.status_code == 200:
        return {"Authorization": f"Bearer {resp.json().get('access_token', '')}"}
    return {"Authorization": "Bearer test_token"}


def _bal(currency, balance, avg=0.0, locked=0.0):
    b = MagicMock()
    b.currency = currency
    b.balance = balance
    b.avg_buy_price = avg
    b.locked = locked
    return b


def _adapter(balances, prices):
    """get_ticker 가 `prices` 에 있으면 그 현재가를, 없으면 예외를 낸다."""
    ad = MagicMock()
    ad.connect = AsyncMock(return_value=True)
    ad.disconnect = AsyncMock(return_value=None)
    ad.get_balance = AsyncMock(return_value=balances)

    async def _ticker(market):
        coin = market.replace("KRW-", "")
        if coin not in prices:
            raise RuntimeError("ticker 실패")
        tk = MagicMock()
        tk.trade_price = prices[coin]
        return tk

    ad.get_ticker = AsyncMock(side_effect=_ticker)
    return ad


def _call(client, headers, balances, prices):
    cred = MagicMock()
    cred.access_key_enc = "enc"
    cred.secret_key_enc = "enc"
    with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=cred), \
         patch("app.models.exchange_credential.ExchangeCredential.decrypt", return_value="k"), \
         patch("app.adapters.crypto_factory.get_crypto_exchange",
               return_value=_adapter(balances, prices)):
        resp = client.get("/api/crypto/balance", headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


class TestBalanceUsesCurrentPrice:

    def test_평가는_매수가가_아니라_현재가다(self, client, auth_headers):
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 1_000_000), _bal("BTC", 0.5, avg=30_000_000)],
            prices={"BTC": 90_000_000},
        )
        coin = next(c for c in data["coins"] if c["symbol"] == "BTC")
        assert coin["valuation"] == pytest.approx(45_000_000), "매수원가(15,000,000)로 남아 있다"

    def test_총평가자산이_원화_더하기_현재가평가다(self, client, auth_headers):
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 1_000_000), _bal("BTC", 0.5, avg=30_000_000)],
            prices={"BTC": 90_000_000},
        )
        assert data["total_krw"] == pytest.approx(46_000_000)

    def test_현재가를_못_얻으면_매수가로_폴백한다(self, client, auth_headers):
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 0), _bal("XYZ", 10, avg=1_000)],
            prices={},  # 티커 실패
        )
        coin = next(c for c in data["coins"] if c["symbol"] == "XYZ")
        assert coin["valuation"] == pytest.approx(10_000), "지어내지 않고 매수가로 폴백해야 한다"

    def test_매수가도_현재가도_없으면_평가는_0이지만_목록에는_남는다(self, client, auth_headers):
        """에어드랍 토큰 — 수량은 실재하므로 지우지 않는다(§178)."""
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 0), _bal("AIR", 42, avg=0)],
            prices={},
        )
        coin = next(c for c in data["coins"] if c["symbol"] == "AIR")
        assert coin["amount"] == pytest.approx(42)
        assert coin["valuation"] == pytest.approx(0)

    def test_수량_0은_여전히_목록에_없다(self, client, auth_headers):
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 500), _bal("ETH", 0, avg=3_000_000)],
            prices={"ETH": 4_000_000},
        )
        assert [c["symbol"] for c in data["coins"]] == []
        assert data["total_krw"] == pytest.approx(500)

    def test_가용원화는_묶인_금액을_뺀다(self, client, auth_headers):
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 1_000_000, locked=300_000)],
            prices={},
        )
        assert data["available_krw"] == pytest.approx(700_000)


class TestValuedAtCostFlag:
    """폴백을 탔다는 사실이 **계약에 실려 나가는가** (조각 ㋔¹³).

    폰(`crypto-home.tsx`)에는 코인별 행이 없어 「총 평가자산」 한 줄이 전부다.
    이 플래그가 없으면 매수원가가 섞인 총액과 전부 현재가로 잰 총액이 화면에서
    구분되지 않는다 — 평가가 아닌 것을 평가라고 말하게 된다(§178).
    """

    def test_현재가로_평가한_건은_플래그가_꺼져_있다(self, client, auth_headers):
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 0), _bal("BTC", 0.5, avg=30_000_000)],
            prices={"BTC": 90_000_000},
        )
        coin = next(c for c in data["coins"] if c["symbol"] == "BTC")
        assert coin["valued_at_cost"] is False

    def test_매수가로_폴백한_건은_플래그가_켜진다(self, client, auth_headers):
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 0), _bal("XYZ", 10, avg=1_000)],
            prices={},  # 티커 실패 → 매수가 폴백
        )
        coin = next(c for c in data["coins"] if c["symbol"] == "XYZ")
        assert coin["valuation"] == pytest.approx(10_000)
        assert coin["valued_at_cost"] is True, "폴백을 탔는데 화면이 알 길이 없다"

    def test_섞이면_건별로_갈린다(self, client, auth_headers):
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 0), _bal("BTC", 0.5, avg=30_000_000), _bal("XYZ", 10, avg=1_000)],
            prices={"BTC": 90_000_000},  # XYZ 만 실패
        )
        flags = {c["symbol"]: c["valued_at_cost"] for c in data["coins"]}
        assert flags == {"BTC": False, "XYZ": True}

    def test_빈_상태의_사유_계약은_건드리지_않았다(self, client, auth_headers):
        """`reason` 재사용을 고른 것이 아니다 — 정상 조회의 `reason` 은 여전히 None."""
        data = _call(
            client, auth_headers,
            balances=[_bal("KRW", 0), _bal("XYZ", 10, avg=1_000)],
            prices={},
        )
        assert data["linked"] is True
        assert data.get("reason") is None
