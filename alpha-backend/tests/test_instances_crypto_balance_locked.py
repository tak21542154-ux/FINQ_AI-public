"""코인 인스턴스 잔고 — 「총 평가금액」에서 **주문에 묶인 예수금이 사라지지 않는다** (§178).

배경(코드에서 실측 2026-09-02, 조각 ㋔¹⁴):
  `GET /api/instances/{id}/crypto-balance` 는 합계를
  `total_eval_krw = available + Σeval` 로 만들었다. `available` 은 `총KRW − 묶인KRW`
  이므로, 지정가 매수 주문을 걸어 둔 고객은 **그 돈이 자산에서 통째로 빠진 화면**을 봤다.
  PC 는 이 값을 「총 평가금액」(`UnifiedDashboard.tsx`)과 인스턴스 「보유자산」
  (`useInstanceHydrate.ts`)으로 찍는다. 묶인 돈도 고객 돈이고, 체결되면 코인 평가로
  옮겨 갈 뿐이다 — 사라질 자리가 아니다.

  같은 제품의 폰 경로(`/api/crypto/balance`)는 처음부터 `krw.balance + Σ평가` 라
  안 뺐다. 두 화면이 같은 계좌를 다른 금액으로 말했다.

여기서 고정하는 계약:
  · `total_eval_krw` 의 원화 항은 **총 KRW**(묶인 것 포함)다
  · `available_krw` 는 '지금 주문에 쓸 수 있는 돈' 이라 계속 묶인 금액을 뺀다(용도가 다르다)
  · 코인 평가는 종전대로 현재가, 실패 시 매수가 폴백 — 이 조각은 값 계산을 안 건드린다
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch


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


async def _call(balances, prices):
    """라우트 함수를 직접 호출한다 — DB·인증은 최소 목으로만 세운다."""
    from app.api.routes.instances import get_instance_crypto_balance

    inst = MagicMock()
    inst.id = 1
    inst.broker_type = "upbit"
    inst.asset_class = "crypto"
    inst.api_key_enc = "enc"
    inst.api_secret_enc = "enc"
    # ★실전 계좌다★ (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᵈ²) 라우트가 키 검사보다 먼저
    #   「모의인가」를 묻게 됐다. `MagicMock` 의 안 정한 속성은 **참**이라, 적어 두지
    #   않으면 이 파일 전부가 모의로 읽혀 `mock_adapter` 로 떨어진다. 여기서 재는 것은
    #   실계좌의 묶인 원화·수량이므로 사실대로 못박는다.
    inst.is_mock = False

    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = inst

    user = MagicMock()
    user.id = 1

    with patch("app.services.instance_manager._decrypt", return_value="k"), \
         patch("app.adapters.crypto_factory.get_crypto_exchange",
               return_value=_adapter(balances, prices)):
        # 가동 중 런타임이 없는(정지) 인스턴스 — 임시 어댑터 경로
        return await get_instance_crypto_balance(1, current_user=user, db=db)


class TestLockedKrwStaysInTotal:

    @pytest.mark.asyncio
    async def test_묶인_예수금이_총평가금액에서_사라지지_않는다(self):
        data = await _call(
            balances=[_bal("KRW", 1_000_000, locked=300_000)],
            prices={},
        )
        assert data["reason"] is None
        assert data["total_eval_krw"] == pytest.approx(1_000_000), (
            "지정가 매수에 묶인 300,000원이 자산에서 사라졌다"
        )

    @pytest.mark.asyncio
    async def test_매매가능_원화는_그대로_묶인_금액을_뺀다(self):
        """용도가 다른 값이다 — 여기서까지 더하면 살 수 없는 돈을 살 수 있다고 말한다."""
        data = await _call(
            balances=[_bal("KRW", 1_000_000, locked=300_000)],
            prices={},
        )
        assert data["available_krw"] == pytest.approx(700_000)
        assert data["total_krw"] == pytest.approx(1_000_000)

    @pytest.mark.asyncio
    async def test_코인_평가는_총_원화_위에_더해진다(self):
        data = await _call(
            balances=[
                _bal("KRW", 1_000_000, locked=300_000),
                _bal("BTC", 0.5, avg=30_000_000),
            ],
            prices={"BTC": 90_000_000},
        )
        assert data["total_eval_krw"] == pytest.approx(46_000_000)

    @pytest.mark.asyncio
    async def test_묶인_것이_없으면_종전과_같은_금액이다(self):
        """흔한 경우 — 주문을 안 걸어 둔 계좌는 화면이 한 푼도 안 바뀐다."""
        data = await _call(
            balances=[_bal("KRW", 500_000), _bal("ETH", 2, avg=3_000_000)],
            prices={"ETH": 4_000_000},
        )
        assert data["available_krw"] == pytest.approx(500_000)
        assert data["total_eval_krw"] == pytest.approx(8_500_000)

    @pytest.mark.asyncio
    async def test_현재가를_못_얻으면_매수가_폴백은_그대로다(self):
        """이 조각은 평가 규칙을 안 건드린다 — 폰(`crypto.py`)과 같은 규칙 그대로."""
        data = await _call(
            balances=[_bal("KRW", 0, locked=0), _bal("XYZ", 10, avg=1_000)],
            prices={},
        )
        h = next(x for x in data["holdings"] if x["currency"] == "XYZ")
        assert h["current_price"] == pytest.approx(0)
        assert h["eval_krw"] == pytest.approx(10_000)
        assert data["total_eval_krw"] == pytest.approx(10_000)


class TestCoinRowCarriesSellable:
    """조각 ㋿¹⁹³′ᵃ³ — 코인 행도 「지금 팔 수 있는 수량」을 함께 싣는다.

    `balance` 는 `total_holding` 이다 = 가용 + **매도 주문에 묶인 수량**. 그 함수의
    독스트링이 스스로 「주문 산정에 쓰지 마라」고 못박고 있는데, PC 의 매도 [100%] 가
    바로 그 칸을 기준으로 삼고 있었다 — 0.5 BTC 중 0.3 이 미체결 매도에 묶인 계좌에서
    거래소가 주문을 통째로 되돌린다. 묶인 수량은 어댑터가 이미 `locked` 로 준다.
    """

    @pytest.mark.asyncio
    async def test_묶인_수량을_뺀_매도가능이_행에_실린다(self):
        data = await _call(
            balances=[_bal("KRW", 0), _bal("BTC", 0.5, avg=30_000_000, locked=0.3)],
            prices={"BTC": 90_000_000},
        )
        h = next(x for x in data["holdings"] if x["currency"] == "BTC")
        assert h["balance"] == pytest.approx(0.5), "보유 수량은 종전 그대로다(화면이 읽는 값)"
        assert h["available"] == pytest.approx(0.2)

    @pytest.mark.asyncio
    async def test_묶인_것이_없으면_보유와_같다(self):
        data = await _call(
            balances=[_bal("KRW", 0), _bal("ETH", 2, avg=3_000_000)],
            prices={"ETH": 4_000_000},
        )
        h = next(x for x in data["holdings"] if x["currency"] == "ETH")
        assert h["available"] == pytest.approx(2)

    @pytest.mark.asyncio
    async def test_전부_묶였으면_0_이다(self):
        """0 은 '모른다' 가 아니라 사실이다 — PC 는 이 값으로 사유를 가른다."""
        data = await _call(
            balances=[_bal("KRW", 0), _bal("BTC", 0.5, avg=1, locked=0.5)],
            prices={"BTC": 90_000_000},
        )
        h = next(x for x in data["holdings"] if x["currency"] == "BTC")
        assert h["available"] == pytest.approx(0)

    @pytest.mark.asyncio
    async def test_묶인_것이_보유보다_커도_음수를_싣지_않는다(self):
        data = await _call(
            balances=[_bal("KRW", 0), _bal("BTC", 0.5, avg=1, locked=0.9)],
            prices={"BTC": 90_000_000},
        )
        h = next(x for x in data["holdings"] if x["currency"] == "BTC")
        assert h["available"] == pytest.approx(0)

    @pytest.mark.asyncio
    async def test_묶인_수량을_못_세면_키를_아예_안_싣는다(self):
        """★0 으로 대신하면 팔 수 있는 코인을 못 팔게 막는다★ PC 는 키가 없으면
        종전대로 보유 수량을 기준으로 쓴다 — 그게 이 회차 전의 동작이다."""
        b = _bal("BTC", 0.5, avg=1)
        b.locked = "몰라"        # 어댑터가 숫자를 못 채운 경우
        data = await _call(balances=[_bal("KRW", 0), b], prices={"BTC": 90_000_000})
        h = next(x for x in data["holdings"] if x["currency"] == "BTC")
        assert "available" not in h

    @pytest.mark.asyncio
    async def test_다른_칸은_한_글자도_안_바뀐다(self):
        data = await _call(
            balances=[_bal("KRW", 1_000_000, locked=300_000),
                      _bal("BTC", 0.5, avg=30_000_000, locked=0.3)],
            prices={"BTC": 90_000_000},
        )
        h = next(x for x in data["holdings"] if x["currency"] == "BTC")
        assert h["avg_buy_price"] == pytest.approx(30_000_000)
        assert h["current_price"] == pytest.approx(90_000_000)
        assert h["eval_krw"] == pytest.approx(45_000_000), "평가는 총 보유 기준 그대로다"
        assert data["available_krw"] == pytest.approx(700_000)
        assert data["total_eval_krw"] == pytest.approx(46_000_000)
