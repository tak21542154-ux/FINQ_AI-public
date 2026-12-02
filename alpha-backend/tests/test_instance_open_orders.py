"""인스턴스 미체결 주문 조회 — «물어보지 못했다»와 «없다»를 뭉치지 않는다 (§178).

배경(2026-09-16 소스 실측 · 조각 ᵒᵐᶜ-b¹ᵇ¹):
  접수 문구는 코인 주문을 낸 고객에게 「되돌리려면 거래소 앱에서」라고 말해 준다
  (`76ae8652c`). 그런데 **무엇이 걸려 있는지**를 이 제품 안에서 볼 곳이 없었다 —
  서버에 그 목록을 주는 라우트가 0개였다(`/api/account/pending` 은 DB `Order` 표만
  읽는데 인스턴스 주문은 그 표에 행을 남기지 않는다).

여기서 고정하는 계약:
  · `items == []`   — 물어봤고 걸린 주문이 없다
  · `items is None` — 물어보지 못했다(사유가 `reason` 에 있다)
  · 어댑터에 조회 메서드가 «없는» 자산군(주식·선물옵션)은 `supported=False`
    (`futures` 는 2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ² 로 어댑터에 조회를 내어 지원에 들었다)
  · 모의 어댑터는 `[]` 를 주지만 그것은 잰 값이 아니다 → 묻지 않고 `mock_adapter`
  · 남은 수량을 지어내지 않는다(ccxt `remaining` 이 없으면 `amount-filled`)
"""

import pytest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from app.services.instance_open_orders import (
    SUPPORTED_ASSET_CLASSES,
    normalize_ccxt_open_order,
    normalize_crypto_open_order,
    normalize_open_orders,
)


def _crypto_order(**kw):
    from app.adapters.crypto_base import CryptoOpenOrder
    return CryptoOpenOrder(**kw)


async def _call(*, asset_class="crypto", adapter=None, runtime=None,
                decrypted="k", connection_type="openapi",
                is_mock=False, broker_type="upbit"):
    from app.api.routes.instances import get_instance_open_orders
    from app.services.instance_manager import instance_manager

    inst = MagicMock()
    inst.id = 1
    inst.broker_type = broker_type
    inst.asset_class = asset_class
    inst.api_key_enc = "enc"
    inst.api_secret_enc = "enc"
    inst.account_no = ""
    inst.is_mock = is_mock
    inst.connection_type = connection_type

    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = inst
    user = MagicMock()
    user.id = 1

    with patch("app.services.instance_manager._decrypt", return_value=decrypted), \
         patch.object(instance_manager, "_runtime", runtime or {}), \
         patch("app.adapters.crypto_factory.get_crypto_exchange",
               return_value=adapter or MagicMock()), \
         patch("app.adapters.unified_registry.UnifiedRegistry.get_adapter",
               return_value=adapter),          patch("app.adapters.unified_registry.UnifiedRegistry.get_adapter_async",
               new=AsyncMock(return_value=adapter)):
        return await get_instance_open_orders(1, current_user=user, db=db)


def _coin_adapter(orders):
    ad = MagicMock()
    ad.connect = AsyncMock(return_value=True)
    ad.disconnect = AsyncMock(return_value=None)
    ad.get_open_orders = AsyncMock(return_value=orders)
    return ad


def _ccxt_adapter(orders, mock=False):
    ad = MagicMock()
    ad._mock = mock
    ad.close = AsyncMock(return_value=None)
    ad.get_orders = AsyncMock(return_value=orders)
    return ad


class TestNormalizeCrypto:

    def test_국내거래소_한_줄을_화면_모양으로_옮긴다(self):
        row = normalize_crypto_open_order(_crypto_order(
            order_id="A1", market="KRW-BTC", side="bid", ord_type="limit",
            price=1000.0, volume=2.0, remaining_volume=1.5,
            created_at="2026-09-16T23:00:00", state="wait",
        ))
        assert row["order_id"] == "A1"
        assert row["symbol"] == "KRW-BTC"
        assert row["side"] == "bid"
        assert row["quantity"] == 2.0
        assert row["remaining_quantity"] == 1.5
        assert row["state"] == "wait"

    def test_수량이_문자열로_와도_숫자로_읽는다(self):
        row = normalize_crypto_open_order(_crypto_order(volume="3.5"))
        assert row["quantity"] == 3.5

    def test_읽을_수_없는_값은_0_이지_예외가_아니다(self):
        row = normalize_crypto_open_order(_crypto_order(price="--"))
        assert row["price"] == 0.0


class TestNormalizeCcxt:

    def test_ccxt_한_줄을_같은_모양으로_옮긴다(self):
        row = normalize_ccxt_open_order({
            "id": "77", "symbol": "BTC/USDT", "side": "buy", "type": "limit",
            "price": 50000, "amount": 0.5, "remaining": 0.2,
            "datetime": "2026-09-16T14:00:00Z", "status": "open",
        })
        assert row["order_id"] == "77"
        assert row["symbol"] == "BTC/USDT"
        assert row["remaining_quantity"] == 0.2

    def test_remaining_이_없으면_amount에서_filled_를_뺀다(self):
        row = normalize_ccxt_open_order({"amount": 1.0, "filled": 0.4})
        assert row["remaining_quantity"] == pytest.approx(0.6)

    def test_filled_도_없으면_주문수량_그대로_둔다(self):
        """0 으로 적으면 「다 체결됐다」는 거짓이 된다."""
        row = normalize_ccxt_open_order({"amount": 1.0})
        assert row["remaining_quantity"] == 1.0

    def test_남은_수량은_음수가_되지_않는다(self):
        row = normalize_ccxt_open_order({"amount": 1.0, "filled": 1.5})
        assert row["remaining_quantity"] == 0.0

    def test_dict_가_아니면_버린다(self):
        assert normalize_ccxt_open_order("nope") is None

    def test_상태가_비면_open_으로_둔다(self):
        assert normalize_ccxt_open_order({"amount": 1})["state"] == "open"


class TestNormalizeList:

    def test_목록이_아니면_빈_목록(self):
        assert normalize_open_orders(None, source="crypto") == []
        assert normalize_open_orders({"a": 1}, source="ccxt") == []

    def test_섞인_목록에서_읽을_수_없는_줄만_버린다(self):
        rows = normalize_open_orders([{"amount": 1}, 5, None], source="ccxt")
        assert len(rows) == 1


class TestRoute:

    @pytest.mark.asyncio
    async def test_코인_인스턴스는_걸린_주문을_돌려준다(self):
        ad = _coin_adapter([_crypto_order(order_id="A1", market="KRW-BTC")])
        data = await _call(adapter=ad)
        assert data["supported"] is True
        assert data["reason"] is None
        assert [r["order_id"] for r in data["items"]] == ["A1"]

    @pytest.mark.asyncio
    async def test_걸린_주문이_없으면_빈_목록이지_None_이_아니다(self):
        data = await _call(adapter=_coin_adapter([]))
        assert data["items"] == []
        assert data["reason"] is None

    @pytest.mark.asyncio
    async def test_조회에_실패하면_None_이지_빈_목록이_아니다(self):
        ad = _coin_adapter([])
        ad.get_open_orders = AsyncMock(side_effect=RuntimeError("boom"))
        data = await _call(adapter=ad)
        assert data["items"] is None, "실패를 「걸린 주문 없음」으로 위장했다"
        assert data["reason"].startswith("error:")

    @pytest.mark.asyncio
    async def test_임시로_연_어댑터는_반납한다(self):
        ad = _coin_adapter([])
        await _call(adapter=ad)
        ad.disconnect.assert_awaited()

    @pytest.mark.asyncio
    async def test_가동중이면_런타임_broker_를_그대로_쓰고_새로_안_연다(self):
        rt = MagicMock()
        rt.broker = _coin_adapter([])
        data = await _call(adapter=None, runtime={1: rt})
        assert data["items"] == []
        rt.broker.connect.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_키가_없으면_묻지_않고_사유를_적는다(self):
        data = await _call(adapter=_coin_adapter([]), decrypted="")
        assert data["items"] is None
        assert data["reason"] == "no_keys"

    @pytest.mark.asyncio
    async def test_국내_선물옵션은_지원하지_않는다고_적고_400_을_내지_않는다(self):
        """★국내주식(`stock`)은 2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ 로 지원에 들어왔다★
        미지원으로 남은 것은 증권사 어댑터에 미체결 조회가 0개인 국내 선물옵션이다.
        오류(400)로 돌려주면 화면 문장이 「조회 실패」가 되어 다시 눌러 보면 될 것처럼
        보인다 — 다시 눌러도 안 된다."""
        for ac in ("kr_futures", "kr_options"):
            data = await _call(asset_class=ac, adapter=_coin_adapter([]))
            assert data["supported"] is False, ac
            assert data["items"] is None, ac
            assert data["reason"] == "unsupported_asset_class", ac

    @pytest.mark.asyncio
    async def test_글로벌선물도_이제_ccxt_로_묻는다(self):
        """★2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²★ `CCXTAdapter.get_orders` 를 냈으므로 답한다.

        종전에는 그 메서드가 없어 `unsupported_asset_class` 였다 — 탭비트·바이비트·
        바이낸스·OKX 선물에 지정가를 걸어 둔 고객은 이 제품 안에서 볼 길이 0곳이었다.
        """
        assert "futures" in SUPPORTED_ASSET_CLASSES
        ad = _ccxt_adapter([{"id": "F7", "symbol": "BTC/USDT:USDT", "amount": 3,
                             "filled": 1, "side": "buy", "type": "limit",
                             "price": 60000, "status": "open"}])
        data = await _call(asset_class="futures", adapter=ad)
        assert data["supported"] is True
        assert data["reason"] is None
        assert data["items"][0]["order_id"] == "F7"
        assert data["items"][0]["remaining_quantity"] == 2.0
        ad.close.assert_awaited()

    @pytest.mark.asyncio
    async def test_글로벌선물_조회가_실패하면_None_이지_빈_목록이_아니다(self):
        """실패를 「걸린 주문 없음」으로 위장하면 그대로 한 번 더 내서 이중주문이다."""
        ad = _ccxt_adapter([])
        ad.get_orders = AsyncMock(side_effect=RuntimeError("boom"))
        data = await _call(asset_class="futures", adapter=ad)
        assert data["items"] is None
        assert data["reason"].startswith("error:")

    @pytest.mark.asyncio
    async def test_모의_글로벌선물_어댑터는_묻지도_않는다(self):
        ad = _ccxt_adapter([], mock=True)
        data = await _call(asset_class="futures", adapter=ad)
        assert data["items"] is None
        assert data["reason"] == "mock_adapter"
        ad.get_orders.assert_not_awaited()


class TestSpotCCXTAdapterOpenOrders:
    """`SpotCCXTAdapter.get_orders` 자체 — 글로벌 **현물** 몫(조각 ᵒᵐᶜ-b¹ᵇ²ᶜ).

    ★무엇을 못질하나★ 이 메서드는 `except` 안에서 `[]` 를 돌려주고 있었다. 라우트는
    그 `[]` 를 «성공» 으로 읽어 `supported: true · items: []` 를 내보내고, 화면은
    그것을 「거래소에 걸린 주문이 없습니다」로 적는다. 거래소가 죽었든 키가 틀렸든
    네트워크가 끊겼든 **똑같이** 그렇게 적혔다. 고객이 걸어 둔 지정가를 없는 것으로
    읽고 같은 주문을 한 번 더 내면 실자금 이중주문이다(§178).
    """

    def test_메서드가_실제로_있다(self):
        """이 이름이 사라지면 라우트는 `adapter_no_open_orders` 로 조용히 돌아간다."""
        from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
        assert callable(getattr(SpotCCXTAdapter, "get_orders", None))

    @pytest.mark.asyncio
    async def test_거래소에_걸린_주문을_그대로_준다(self):
        from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
        ad = SpotCCXTAdapter.__new__(SpotCCXTAdapter)
        ad._mock = False
        ad.exchange = MagicMock()
        ad.exchange.fetch_open_orders = AsyncMock(return_value=[{"id": "S1"}])
        assert await ad.get_orders() == [{"id": "S1"}]
        ad.exchange.fetch_open_orders.assert_awaited_with(None)

    @pytest.mark.asyncio
    async def test_실패를_빈_목록으로_삼키지_않는다(self):
        """★이 조각이 고친 바로 그 자리★ 종전에는 여기서 `[]` 가 나왔다."""
        from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
        ad = SpotCCXTAdapter.__new__(SpotCCXTAdapter)
        ad._mock = False
        ad.exchange = MagicMock()
        ad.exchange.fetch_open_orders = AsyncMock(side_effect=RuntimeError("down"))
        with pytest.raises(RuntimeError):
            await ad.get_orders()

    @pytest.mark.asyncio
    async def test_모의_어댑터는_빈_목록을_지어내지_않는다(self):
        """모의 어댑터는 거래소에 물어본 적이 «없다» — `[]` 는 물어봤다는 말이다."""
        from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
        ad = SpotCCXTAdapter.__new__(SpotCCXTAdapter)
        ad._mock = True
        ad.exchange = None
        with pytest.raises(RuntimeError):
            await ad.get_orders()

    @pytest.mark.asyncio
    async def test_선물_어댑터와_같은_규칙이다(self):
        """같은 화면에 뜨는 값이 자산군에 따라 다른 뜻이면 그 화면을 읽을 수 없다."""
        from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
        from app.adapters.ccxt_adapter import CCXTAdapter
        for cls in (SpotCCXTAdapter, CCXTAdapter):
            ad = cls.__new__(cls)
            ad._mock = False
            ad.exchange = MagicMock()
            ad.exchange.fetch_open_orders = AsyncMock(side_effect=ValueError("x"))
            with pytest.raises(ValueError):
                await ad.get_orders()


class TestCCXTAdapterOpenOrders:
    """`CCXTAdapter.get_orders` 자체 — 라우트가 기대는 계약을 어댑터에서 잰다."""

    def test_메서드가_실제로_있다(self):
        """이 이름이 사라지면 라우트는 `adapter_no_open_orders` 로 조용히 돌아간다."""
        from app.adapters.ccxt_adapter import CCXTAdapter
        assert callable(getattr(CCXTAdapter, "get_orders", None))

    @pytest.mark.asyncio
    async def test_거래소에_걸린_주문을_그대로_준다(self):
        from app.adapters.ccxt_adapter import CCXTAdapter
        ad = CCXTAdapter.__new__(CCXTAdapter)
        ad._mock = False
        ad.exchange = MagicMock()
        ad.exchange.fetch_open_orders = AsyncMock(return_value=[{"id": "X1"}])
        assert await ad.get_orders() == [{"id": "X1"}]
        ad.exchange.fetch_open_orders.assert_awaited_with(None)

    @pytest.mark.asyncio
    async def test_실패를_빈_목록으로_삼키지_않는다(self):
        """★두 ccxt 어댑터가 «같은» 규칙을 쓴다★ (현물 몫은 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ 에서 맞췄다)

        예외를 삼켜 `[]` 를 주면 그 `[]` 가 「걸린 주문이 없다」로 화면에 나가
        실자금 이중주문의 문을 연다. 올려 보내고 라우트가 `items: null` 로 적는다(§178).
        """
        from app.adapters.ccxt_adapter import CCXTAdapter
        ad = CCXTAdapter.__new__(CCXTAdapter)
        ad._mock = False
        ad.exchange = MagicMock()
        ad.exchange.fetch_open_orders = AsyncMock(side_effect=RuntimeError("down"))
        with pytest.raises(RuntimeError):
            await ad.get_orders()

    @pytest.mark.asyncio
    async def test_모의_어댑터는_빈_목록을_지어내지_않는다(self):
        from app.adapters.ccxt_adapter import CCXTAdapter
        ad = CCXTAdapter.__new__(CCXTAdapter)
        ad._mock = True
        ad.exchange = None
        with pytest.raises(RuntimeError):
            await ad.get_orders()

    @pytest.mark.asyncio
    async def test_글로벌현물은_ccxt_로_묻는다(self):
        ad = _ccxt_adapter([{"id": "9", "symbol": "BTC/USDT", "amount": 1}])
        data = await _call(asset_class="spot", adapter=ad)
        assert data["supported"] is True
        assert data["items"][0]["order_id"] == "9"
        ad.close.assert_awaited()

    @pytest.mark.asyncio
    async def test_글로벌현물_조회가_실패하면_None_이지_빈_목록이_아니다(self):
        """★조각 ᵒᵐᶜ-b¹ᵇ²ᶜ 가 닫은 구멍 — 라우트까지 이어지는지 잰다★

        어댑터가 `[]` 를 삼켜 주던 동안 이 갈래는 `supported: true · items: []` 로
        나갔다. 화면은 그것을 「걸린 주문이 없습니다」로 적는다 — 실패한 회에도.
        이제 `items: null` 과 사유가 나가고, 화면은 「확인하지 못했습니다」로 적는다.
        """
        ad = _ccxt_adapter([])
        ad.get_orders = AsyncMock(side_effect=RuntimeError("boom"))
        data = await _call(asset_class="spot", adapter=ad)
        assert data["items"] is None
        assert data["reason"].startswith("error:")
        ad.close.assert_awaited()

    @pytest.mark.asyncio
    async def test_모의_ccxt_어댑터는_묻지도_않는다(self):
        """`_mock` 이면 어댑터를 **부르기 전에** 가른다 — 두 ccxt 어댑터 다 올려 보낸다."""
        ad = _ccxt_adapter([], mock=True)
        data = await _call(asset_class="spot", adapter=ad)
        assert data["reason"] == "mock_adapter"
        assert data["items"] is None
        ad.get_orders.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_내_인스턴스가_아니면_404(self):
        from fastapi import HTTPException
        from app.api.routes.instances import get_instance_open_orders
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None
        with pytest.raises(HTTPException) as ei:
            await get_instance_open_orders(1, current_user=MagicMock(), db=db)
        assert ei.value.status_code == 404

    @pytest.mark.asyncio
    async def test_이_라우트는_주문을_내지_않는다(self):
        """READ-ONLY 계약 — 어댑터의 매수·매도·취소를 한 번도 부르지 않는다."""
        ad = _coin_adapter([])
        ad.buy_limit = AsyncMock()
        ad.sell_limit = AsyncMock()
        ad.cancel_order = AsyncMock()
        await _call(adapter=ad)
        ad.buy_limit.assert_not_awaited()
        ad.sell_limit.assert_not_awaited()
        ad.cancel_order.assert_not_awaited()


def _us_adapter(rows):
    """`KisOverseasBroker` 꼴 — 미체결 조회를 «가진» 해외주식 연결."""
    ad = MagicMock()
    ad.disconnect = AsyncMock(return_value=None)
    ad.get_open_orders = AsyncMock(return_value=rows)
    return ad


def _us_row(**kw):
    """KIS `inquire-ccnl` 한 줄의 최소 꼴 — 실응답 키 이름 그대로."""
    row = {"odno": "U1", "pdno": "AAPL", "sll_buy_dvsn_cd": "02",
           "ft_ord_qty": "10", "ft_ccld_qty": "3", "ft_ord_unpr3": "220.50",
           "ord_dt": "20260917", "ord_tmd": "231501",
           "prcs_stat_name": "접수"}
    row.update(kw)
    return row


class TestNormalizeKisOverseas:
    """KIS 해외주식 미체결 한 줄 정규화 — 조각 ᵒᵐᶜ-b¹ᵇ²ᵇ."""

    def test_실응답_키_이름을_그대로_읽는다(self):
        from app.services.instance_open_orders import normalize_kis_overseas_open_order
        row = normalize_kis_overseas_open_order(_us_row())
        assert row["order_id"] == "U1"
        assert row["symbol"] == "AAPL"
        assert row["side"] == "buy"
        assert row["price"] == 220.50
        assert row["quantity"] == 10.0
        assert row["created_at"] == "20260917 231501"
        assert row["state"] == "접수"

    def test_매도는_01_이다(self):
        from app.services.instance_open_orders import normalize_kis_overseas_open_order
        assert normalize_kis_overseas_open_order(_us_row(sll_buy_dvsn_cd="01"))["side"] == "sell"

    def test_매수매도를_모르면_지어내지_않는다(self):
        """빈 문자열은 화면이 「—」로 그린다. 매수로 찍으면 매도를 매수로 말한다."""
        from app.services.instance_open_orders import normalize_kis_overseas_open_order
        assert normalize_kis_overseas_open_order(_us_row(sll_buy_dvsn_cd=""))["side"] == ""

    def test_미체결수량이_오면_그것을_쓴다(self):
        from app.services.instance_open_orders import normalize_kis_overseas_open_order
        row = normalize_kis_overseas_open_order(_us_row(nccs_qty="7"))
        assert row["remaining_quantity"] == 7.0

    def test_미체결수량이_없으면_주문에서_체결을_뺀다(self):
        from app.services.instance_open_orders import normalize_kis_overseas_open_order
        row = normalize_kis_overseas_open_order(_us_row())
        assert row["remaining_quantity"] == 7.0

    def test_체결수량조차_없으면_주문수량을_그대로_둔다(self):
        """0 으로 적으면 「다 체결됐다」는 거짓이 된다(§178)."""
        from app.services.instance_open_orders import normalize_kis_overseas_open_order
        raw = _us_row()
        raw.pop("ft_ccld_qty")
        assert normalize_kis_overseas_open_order(raw)["remaining_quantity"] == 10.0

    def test_시각이_반쪽이면_잇지_않는다(self):
        from app.services.instance_open_orders import normalize_kis_overseas_open_order
        row = normalize_kis_overseas_open_order(_us_row(ord_tmd=""))
        assert row["created_at"] == "20260917"

    def test_dict_가_아니면_버린다(self):
        from app.services.instance_open_orders import normalize_kis_overseas_open_order
        assert normalize_kis_overseas_open_order("nope") is None

    def test_목록_정규화가_이_갈래로_간다(self):
        rows = normalize_open_orders([_us_row(), "nope"], source="kis_overseas")
        assert len(rows) == 1 and rows[0]["order_id"] == "U1"


class TestUsStockRoute:
    """해외주식 인스턴스도 이제 미체결을 답한다 — 조각 ᵒᵐᶜ-b¹ᵇ²ᵇ."""

    def test_지원_자산군에_들었다(self):
        assert "us_stock" in SUPPORTED_ASSET_CLASSES

    @pytest.mark.asyncio
    async def test_걸린_주문을_돌려준다(self):
        ad = _us_adapter([_us_row()])
        data = await _call(asset_class="us_stock", adapter=ad)
        assert data["supported"] is True
        assert data["reason"] is None
        assert data["items"][0]["order_id"] == "U1"
        assert data["items"][0]["remaining_quantity"] == 7.0

    @pytest.mark.asyncio
    async def test_걸린_주문이_없으면_빈_목록이지_None_이_아니다(self):
        data = await _call(asset_class="us_stock", adapter=_us_adapter([]))
        assert data["items"] == []
        assert data["reason"] is None

    @pytest.mark.asyncio
    async def test_조회가_실패하면_None_이지_빈_목록이_아니다(self):
        """실패를 「걸린 주문 없음」으로 위장하면 그대로 한 번 더 내서 이중주문이다."""
        ad = _us_adapter([])
        ad.get_open_orders = AsyncMock(side_effect=RuntimeError("boom"))
        data = await _call(asset_class="us_stock", adapter=ad)
        assert data["items"] is None
        assert data["reason"].startswith("error:")

    @pytest.mark.asyncio
    async def test_미체결_조회가_없는_연결은_사유를_적는다(self):
        """★Alpaca 갈래★ `get_orders`(status=all)는 미체결 목록이 아니라 안 쓴다."""
        ad = MagicMock(spec=["get_orders", "disconnect"])
        ad.get_orders = AsyncMock(return_value=[{"id": "X"}])
        ad.disconnect = AsyncMock(return_value=None)
        data = await _call(asset_class="us_stock", adapter=ad)
        assert data["items"] is None
        assert data["reason"] == "adapter_no_open_orders"
        ad.get_orders.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_어댑터가_없으면_사유를_적는다(self):
        data = await _call(asset_class="us_stock", adapter=None)
        assert data["items"] is None
        assert data["reason"] == "no_adapter"

    @pytest.mark.asyncio
    async def test_임시로_연_어댑터는_반납한다(self):
        ad = _us_adapter([])
        await _call(asset_class="us_stock", adapter=ad)
        ad.disconnect.assert_awaited()

    @pytest.mark.asyncio
    async def test_가동중이면_런타임_broker_를_그대로_쓴다(self):
        rt = MagicMock()
        rt.broker = _us_adapter([_us_row()])
        data = await _call(asset_class="us_stock", adapter=None, runtime={1: rt})
        assert data["items"][0]["order_id"] == "U1"
        rt.broker.disconnect.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_키가_없으면_묻지_않는다(self):
        ad = _us_adapter([])
        data = await _call(asset_class="us_stock", adapter=ad, decrypted="")
        assert data["reason"] == "no_keys"
        ad.get_open_orders.assert_not_awaited()


class TestKisOverseasBrokerOpenOrders:
    """`KisOverseasBroker.get_open_orders` 자체 — 실패를 빈 목록으로 삼키지 않는다."""

    def _broker(self, payload, capture, is_mock=False):
        from app.adapters.kis_overseas_broker import KisOverseasBroker
        b = KisOverseasBroker(is_mock=is_mock)
        b.account_no = "1234567801"
        b._ensure = AsyncMock(return_value=True)
        b._headers = MagicMock(return_value={})
        res = MagicMock()
        res.json = MagicMock(return_value=payload)

        async def _get(url, **kw):
            capture["url"] = url
            capture["params"] = kw.get("params", {})
            return res

        b.client = MagicMock()
        b.client.get = _get
        return b

    @pytest.mark.asyncio
    async def test_미체결만_묻는다(self):
        cap = {}
        b = self._broker({"rt_cd": "0", "output": [_us_row()]}, cap)
        rows = await b.get_open_orders()
        assert cap["params"]["CCLD_NCCS_DVSN"] == "02", "체결까지 섞어 물으면 미체결 목록이 아니다"
        assert cap["url"].endswith("/uapi/overseas-stock/v1/trading/inquire-ccnl")
        assert rows[0]["odno"] == "U1"
        assert b._headers.call_args[0][0] == "TTTS3035R"

    @pytest.mark.asyncio
    async def test_모의는_모의_TR_로_묻는다(self):
        cap = {}
        b = self._broker({"rt_cd": "0", "output": []}, cap, is_mock=True)
        assert await b.get_open_orders() == []
        assert b._headers.call_args[0][0] == "VTTS3035R"

    @pytest.mark.asyncio
    async def test_rt_cd_가_0_이_아니면_올려_보낸다(self):
        """KIS 는 실패도 200 으로 준다 — 그것을 빈 목록으로 읽으면 거짓이다."""
        cap = {}
        b = self._broker({"rt_cd": "1", "msg1": "조회 권한 없음"}, cap)
        with pytest.raises(RuntimeError):
            await b.get_open_orders()

    @pytest.mark.asyncio
    async def test_토큰이_없으면_빈_목록이_아니라_올려_보낸다(self):
        cap = {}
        b = self._broker({"rt_cd": "0", "output": []}, cap)
        b._ensure = AsyncMock(return_value=False)
        with pytest.raises(RuntimeError):
            await b.get_open_orders()


# ── 국내주식(조각 ᵒᵐᶜ-b¹ᵇ²ᶜ · 2026-09-17) ──────────────────────────────────
def _kr_row(**kw):
    """KIS 국내주식 `inquire-daily-ccld` output1 한 줄 (실응답 키 이름)."""
    row = {
        "odno": "K1", "pdno": "005930", "sll_buy_dvsn_cd": "02",
        "ord_qty": "10", "tot_ccld_qty": "3", "rmn_qty": "7",
        "ord_unpr": "71000", "ord_dvsn_name": "지정가",
        "ord_dt": "20260917", "ord_tmd": "093012",
        "prcs_stat_name": "접수",
    }
    row.update(kw)
    return row


def _kr_adapter(rows):
    ad = MagicMock(spec=["get_open_orders"])
    ad.get_open_orders = AsyncMock(return_value=rows)
    return ad


class TestNormalizeKisDomestic:
    """국내주식 한 줄도 해외와 «같은 함수»가 읽는다 — 두 벌로 두면 한쪽만 낡는다."""

    def test_실응답_키_이름을_그대로_읽는다(self):
        rows = normalize_open_orders([_kr_row()], source="kis_domestic")
        assert len(rows) == 1
        r = rows[0]
        assert r["order_id"] == "K1"
        assert r["symbol"] == "005930"
        assert r["side"] == "buy"
        assert r["order_type"] == "지정가"
        assert r["price"] == 71000.0
        assert r["quantity"] == 10.0
        assert r["created_at"] == "20260917 093012"
        assert r["state"] == "접수"

    def test_잔여수량_칸을_쓴다(self):
        """국내는 `rmn_qty` 로 남은 수량을 준다 — 있으면 그것이 정본이다."""
        rows = normalize_open_orders([_kr_row(rmn_qty="4")], source="kis_domestic")
        assert rows[0]["remaining_quantity"] == 4.0

    def test_잔여수량이_없으면_주문에서_체결을_뺀다(self):
        row = _kr_row()
        row.pop("rmn_qty")
        rows = normalize_open_orders([row], source="kis_domestic")
        assert rows[0]["remaining_quantity"] == 7.0

    def test_체결수량조차_없으면_주문수량을_그대로_둔다(self):
        """0 으로 적으면 「다 체결됐다」가 되어 걸린 주문을 없는 것으로 읽는다(§178)."""
        row = _kr_row()
        row.pop("rmn_qty")
        row.pop("tot_ccld_qty")
        rows = normalize_open_orders([row], source="kis_domestic")
        assert rows[0]["remaining_quantity"] == 10.0

    def test_매도는_01_이다(self):
        rows = normalize_open_orders([_kr_row(sll_buy_dvsn_cd="01")], source="kis_domestic")
        assert rows[0]["side"] == "sell"

    def test_해외_갈래의_읽기가_한_글자도_안_바뀌었다(self):
        """같은 함수를 쓰게 넓혔을 뿐이다 — 해외 줄은 종전 그대로 읽힌다."""
        assert (normalize_open_orders([_us_row()], source="kis_overseas")
                == normalize_open_orders([_us_row()], source="kis_domestic"))


class TestKrStockRoute:
    """국내주식 인스턴스도 이제 미체결을 답한다 — 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ."""

    def test_지원_자산군에_들었다(self):
        assert "stock" in SUPPORTED_ASSET_CLASSES

    @pytest.mark.asyncio
    async def test_걸린_주문을_돌려준다(self):
        data = await _call(asset_class="stock", adapter=_kr_adapter([_kr_row()]))
        assert data["supported"] is True
        assert data["reason"] is None
        assert data["items"][0]["order_id"] == "K1"
        assert data["items"][0]["remaining_quantity"] == 7.0

    @pytest.mark.asyncio
    async def test_걸린_주문이_없으면_빈_목록이지_None_이_아니다(self):
        data = await _call(asset_class="stock", adapter=_kr_adapter([]))
        assert data["items"] == []
        assert data["reason"] is None

    @pytest.mark.asyncio
    async def test_조회가_실패하면_None_이지_빈_목록이_아니다(self):
        ad = _kr_adapter([])
        ad.get_open_orders = AsyncMock(side_effect=RuntimeError("boom"))
        data = await _call(asset_class="stock", adapter=ad)
        assert data["items"] is None
        assert data["reason"].startswith("error:")

    @pytest.mark.asyncio
    async def test_미체결_조회가_없는_연결은_사유를_적는다(self):
        ad = MagicMock(spec=["buy", "sell"])
        data = await _call(asset_class="stock", adapter=ad)
        assert data["items"] is None
        assert data["reason"] == "adapter_no_open_orders"

    @pytest.mark.asyncio
    async def test_어댑터를_못_만들면_사유를_적는다(self):
        data = await _call(asset_class="stock", adapter=None)
        assert data["items"] is None
        assert data["reason"] == "no_adapter"

    @pytest.mark.asyncio
    async def test_키움_OCX_계좌는_키가_없다고_말하지_않는다(self):
        """★거짓 사유를 막는다(§178)★ 그 연결은 API 키를 애초에 쓰지 않는다 —
        「API 키가 연결되어 있지 않아」라고 적으면 고객이 넣을 수 없는 것을 넣으라는
        말이 된다. 그 브리지에는 미체결 조회가 0개라는 사실을 그대로 적는다."""
        data = await _call(asset_class="stock", adapter=_kr_adapter([_kr_row()]),
                           decrypted="", connection_type="ocx")
        assert data["items"] is None
        assert data["reason"] == "adapter_no_open_orders"

    @pytest.mark.asyncio
    async def test_모의_OCX_계좌는_증권사_탓으로_돌리지_않는다(self):
        """★조각 ᵈʳᵛ-l★ 모의 OCX 는 `KiwoomBridgeBroker(is_mock=True)` 라
        브리지에 한 번도 닿지 않고 제품 안 `MockBroker` 가 받는다. 종전 사유
        (「이 증권사 연결에는 미체결 조회가 없어 확인하지 못했습니다 — 증권사
        앱에서 보세요」)는 세 마디가 다 거짓이다(§178)."""
        for bt in ("kiwoom", "hantu", "ls", "db"):
            data = await _call(asset_class="stock", adapter=None, decrypted="",
                               connection_type="ocx", is_mock=True, broker_type=bt)
            assert data["items"] is None, bt
            assert data["reason"] == "mock_adapter", bt

    @pytest.mark.asyncio
    async def test_어댑터가_안_생기는_증권사는_종전_사유_그대로다(self):
        """★안 잰 것을 바꾸지 않는다★ 삼성·미래에셋·대신·NH 는 `ocx` 갈래에 닿기
        전에 `get_adapter` 가 `None` 을 돌려주므로(오주문 방지 게이트) 제품 안
        엔진이 받은 것이 아니다 — 모의여도 종전 사유로 간다."""
        for bt in ("samsung", "mirae", "daishin", "nh"):
            data = await _call(asset_class="stock", adapter=None, decrypted="",
                               connection_type="ocx", is_mock=True, broker_type=bt)
            assert data["reason"] == "adapter_no_open_orders", bt

    @pytest.mark.asyncio
    async def test_실계좌_OCX_는_한_글자도_안_바뀐다(self):
        data = await _call(asset_class="stock", adapter=_kr_adapter([_kr_row()]),
                           decrypted="", connection_type="ocx", is_mock=False,
                           broker_type="kiwoom")
        assert data["reason"] == "adapter_no_open_orders"

    @pytest.mark.asyncio
    async def test_가동중이면_런타임_broker_를_그대로_쓴다(self):
        ad = _kr_adapter([_kr_row()])
        rt = MagicMock()
        rt.broker = ad
        data = await _call(asset_class="stock", adapter=None, runtime={1: rt})
        assert data["items"][0]["order_id"] == "K1"

    @pytest.mark.asyncio
    async def test_공용_연결을_끊지_않는다(self):
        """★국내주식 연결은 `broker_registry` 가 들고 도는 공용 연결이다★
        코인·해외 갈래처럼 `disconnect()` 하면 지금 매매 중인 인스턴스의 연결까지
        끊긴다 — 조회 한 번이 매매를 멈추게 하면 안 된다."""
        ad = MagicMock(spec=["get_open_orders", "disconnect", "close"])
        ad.get_open_orders = AsyncMock(return_value=[])
        ad.disconnect = AsyncMock(return_value=None)
        ad.close = AsyncMock(return_value=None)
        data = await _call(asset_class="stock", adapter=ad)
        assert data["reason"] is None
        ad.disconnect.assert_not_awaited()
        ad.close.assert_not_awaited()


class TestHantuBrokerOpenOrders:
    """`HantuBroker.get_open_orders` 자체 — 실패를 빈 목록으로 삼키지 않는다."""

    def _broker(self, pages, capture, is_mock=False):
        from app.adapters.hantu_broker import HantuBroker
        b = HantuBroker(is_mock=is_mock)
        b.account_no = "1234567801"
        b.ensure_token = AsyncMock(return_value=True)
        b._headers = MagicMock(return_value={})
        seq = list(pages)

        async def _get(url, **kw):
            capture["url"] = url
            capture.setdefault("params", []).append(kw.get("params", {}))
            payload, cont = seq.pop(0)
            res = MagicMock()
            res.json = MagicMock(return_value=payload)
            res.headers = {"tr_cont": cont}
            return res

        b.client = MagicMock()
        b.client.get = _get
        return b

    @pytest.mark.asyncio
    async def test_미체결만_묻는다(self):
        cap = {}
        b = self._broker([({"rt_cd": "0", "output1": [_kr_row()]}, "D")], cap)
        rows = await b.get_open_orders()
        assert cap["params"][0]["CCLD_DVSN"] == "02", "체결까지 섞어 물으면 미체결 목록이 아니다"
        assert cap["url"].endswith("/uapi/domestic-stock/v1/trading/inquire-daily-ccld")
        assert rows[0]["odno"] == "K1"
        assert b._headers.call_args[0][0] == "TTTC8001R"

    @pytest.mark.asyncio
    async def test_모의는_모의_TR_로_묻는다(self):
        cap = {}
        b = self._broker([({"rt_cd": "0", "output1": []}, "D")], cap, is_mock=True)
        assert await b.get_open_orders() == []
        assert b._headers.call_args[0][0] == "VTTC8001R"

    @pytest.mark.asyncio
    async def test_연속조회를_끝까지_따라간다(self):
        """첫 페이지만 보고 끊으면 뒤쪽에 걸린 주문을 «없는» 것으로 읽는다."""
        cap = {}
        b = self._broker([
            ({"rt_cd": "0", "output1": [_kr_row(odno="K1")],
              "ctx_area_fk100": "F", "ctx_area_nk100": "N"}, "F"),
            ({"rt_cd": "0", "output1": [_kr_row(odno="K2")]}, "D"),
        ], cap)
        rows = await b.get_open_orders()
        assert [r["odno"] for r in rows] == ["K1", "K2"]
        assert cap["params"][1]["CTX_AREA_NK100"] == "N"

    @pytest.mark.asyncio
    async def test_rt_cd_가_0_이_아니면_올려_보낸다(self):
        cap = {}
        b = self._broker([({"rt_cd": "1", "msg1": "조회 권한 없음"}, "D")], cap)
        with pytest.raises(RuntimeError):
            await b.get_open_orders()

    @pytest.mark.asyncio
    async def test_토큰이_없으면_빈_목록이_아니라_올려_보낸다(self):
        cap = {}
        b = self._broker([({"rt_cd": "0", "output1": []}, "D")], cap)
        b.ensure_token = AsyncMock(return_value=False)
        with pytest.raises(RuntimeError):
            await b.get_open_orders()

    @pytest.mark.asyncio
    async def test_페이지_상한에_걸리면_모은_것을_주지_않는다(self):
        """다 못 읽고 준 목록은 「이게 전부」로 읽힌다 — 걸린 주문을 놓친다(§178)."""
        cap = {}
        pages = [({"rt_cd": "0", "output1": [_kr_row()],
                   "ctx_area_nk100": "N"}, "F")] * 12
        b = self._broker(pages, cap)
        with pytest.raises(RuntimeError):
            await b.get_open_orders()


class TestIsPaperInstance:
    """모의투자 판정 한 벌 — 조각 ᵒᵐᶜ-b¹ᵇ²ᵈ(2026-09-17).

    ★무엇을 못질하나★ 「거래소에 닿지 않는 제품 안 가상엔진」과 「KIS 모의투자
    (실제 서버)」는 다른 말이다. 뭉치면 둘 중 한쪽에 거짓말을 하게 된다.
    """

    def test_실계좌는_아니다(self):
        from app.services.instance_open_orders import is_paper_instance
        for ac in ("crypto", "spot", "futures", "stock", "us_stock"):
            assert is_paper_instance(ac, "upbit", False) is False

    def test_코인_모의는_거래소에_닿지_않는다(self):
        from app.services.instance_open_orders import is_paper_instance
        # `unified_registry` 는 `ac == "crypto" and is_mock` 이면 거래소를 보지 않고
        # `PaperCryptoBroker` 를 준다 — 증권사 id 와 무관하다.
        for bt in ("upbit", "bithumb", "coinone", ""):
            assert is_paper_instance("crypto", bt, True) is True

    def test_현물_선물_모의도_인메모리다(self):
        from app.services.instance_open_orders import is_paper_instance
        assert is_paper_instance("spot", "binance_spot", True) is True
        assert is_paper_instance("futures", "bybit", True) is True

    def test_국내주식은_증권사가_mock_일_때만이다(self):
        from app.services.instance_open_orders import is_paper_instance
        assert is_paper_instance("stock", "mock", True) is True
        # ★한투 모의는 실제 KIS 모의투자 서버다★ 미체결이 실재하고 키도 실제로
        #   필요하다 — 여기서 「모의라 걸린 주문이 없다」고 하면 걸려 있는 주문을
        #   없다고 말하는 것이다(§178).
        for bt in ("hantu", "kis", "kiwoom", "ebest"):
            assert is_paper_instance("stock", bt, True) is False

    def test_해외주식_모의는_KIS_모의투자_서버다(self):
        from app.services.instance_open_orders import is_paper_instance
        assert is_paper_instance("us_stock", "kis_us", True) is False
        assert is_paper_instance("us_stock", "alpaca", True) is False

    def test_대소문자_공백을_가리지_않는다(self):
        from app.services.instance_open_orders import is_paper_instance
        assert is_paper_instance(" Crypto ", "UPBIT", True) is True
        assert is_paper_instance("STOCK", " Mock ", True) is True

    def test_None_을_받아도_터지지_않는다(self):
        from app.services.instance_open_orders import is_paper_instance
        assert is_paper_instance(None, None, True) is False
        assert is_paper_instance(None, None, None) is False


class TestPaperInstanceRoute:
    """모의투자 인스턴스가 받던 «거짓 사유» 세 가지 — 조각 ᵒᵐᶜ-b¹ᵇ²ᵈ."""

    @pytest.mark.asyncio
    async def test_키가_없는_모의는_키_탓을_하지_않는다(self):
        """★고객이 겪던 일★ 무료체험 기본값이 모의인데(2026-07-11 정책) 이 칸은
        「거래소 API 키가 연결되어 있지 않아 확인하지 못했습니다」라고 적었다 —
        모의는 키를 안 쓰고, 키를 넣어도 안 풀린다."""
        r = await _call(asset_class="crypto", is_mock=True, decrypted="")
        assert r["reason"] == "mock_adapter"
        assert r["items"] is None

    @pytest.mark.asyncio
    async def test_국내주식_모의도_같다(self):
        r = await _call(asset_class="stock", broker_type="mock",
                        is_mock=True, decrypted="")
        assert r["reason"] == "mock_adapter"

    @pytest.mark.asyncio
    async def test_현물_선물_모의도_같다(self):
        for ac, bt in (("spot", "binance_spot"), ("futures", "bybit")):
            r = await _call(asset_class=ac, broker_type=bt,
                            is_mock=True, decrypted="")
            assert r["reason"] == "mock_adapter", ac

    @pytest.mark.asyncio
    async def test_키가_남아있는_모의_코인이_실거래소를_묻지_않는다(self):
        """★가장 나빴던 갈래★ 코인 갈래는 `is_mock` 을 보지 않고 실거래소에 키로
        붙는다 — 모의투자 인스턴스 화면에 **실계좌에 걸린 진짜 주문**이 떴다."""
        ad = _coin_adapter([_crypto_order(
            order_id="REAL", market="KRW-BTC", side="bid", ord_type="limit",
            price=1.0, volume=1.0, remaining_volume=1.0,
            created_at="", state="wait",
        )])
        r = await _call(asset_class="crypto", adapter=ad, is_mock=True, decrypted="k")
        assert r["reason"] == "mock_adapter"
        assert r["items"] is None
        ad.get_open_orders.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_가동중인_모의는_거래소_연결_탓을_하지_않는다(self):
        """런타임 `PaperCryptoBroker` 에는 조회 메서드가 없어 종전에는
        `adapter_no_open_orders`(=「이 거래소 연결에는 미체결 조회가 없어」)가
        됐다 — 거래소 탓이 아니다."""
        paper = MagicMock(spec=[])          # `get_open_orders` 가 «없는» 어댑터
        rt = MagicMock()
        rt.broker = paper
        r = await _call(asset_class="crypto", runtime={1: rt},
                        is_mock=True, decrypted="")
        assert r["reason"] == "mock_adapter"

    @pytest.mark.asyncio
    async def test_실계좌는_한_글자도_안_바뀐다(self):
        """모의 가름이 실계좌 갈래를 건드리지 않았다."""
        ad = _coin_adapter([])
        r = await _call(asset_class="crypto", adapter=ad, is_mock=False, decrypted="k")
        assert r["reason"] is None
        assert r["items"] == []

    @pytest.mark.asyncio
    async def test_해외주식_모의는_여전히_진짜로_묻는다(self):
        """KIS 모의투자는 실제 서버라 미체결이 실재한다 — 키가 없으면 그대로
        `no_keys` 다(그 말은 여기서는 참이다)."""
        r = await _call(asset_class="us_stock", broker_type="kis_us",
                        is_mock=True, decrypted="")
        assert r["reason"] == "no_keys"

    @pytest.mark.asyncio
    async def test_한투_모의_국내주식도_진짜로_묻는다(self):
        ad = MagicMock()
        ad.get_open_orders = AsyncMock(return_value=[])
        r = await _call(asset_class="stock", broker_type="hantu",
                        adapter=ad, is_mock=True, decrypted="k")
        assert r["reason"] is None
        assert r["items"] == []
        ad.get_open_orders.assert_awaited()


class TestPaperTestnetOpenOrders:
    """모의 현물·선물에 키가 있으면 testnet 에 **진짜로** 걸려 있다 — 조각 ᵃ¹.

    ★고객이 겪던 일★ 모의(paper) 현물·선물 인스턴스에 거래소 키를 걸어 두면 주문은
    거래소 testnet 으로 나간다(`set_sandbox_mode(True)`). 그런데 미체결 칸은 모의라는
    이유로 묻지도 않고 「모의 계좌라 거래소에 걸린 주문이 없습니다」라고 적었다 —
    걸려 있는 주문을 없는 것으로 읽고 같은 주문을 한 번 더 내는 자리였다(§178).
    """

    def test_어댑터가_sandbox_를_값으로_낸다(self):
        """★고칠 자리는 프론트가 아니라 «어댑터가 그 사실을 값으로 내는가» 였다★"""
        from app.adapters.ccxt_adapter import CCXTAdapter
        from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter

        for cls in (CCXTAdapter, SpotCCXTAdapter):
            ad = cls(exchange_id="binance", api_key="", secret="", is_mock=True)
            # 키가 없으면 인메모리 — sandbox 가 아니다.
            assert ad.is_sandbox is False, cls.__name__
            assert ad._mock is True, cls.__name__

    def test_sandbox_가_아니면_모른다로_읽는다(self):
        from app.services.instance_open_orders import adapter_is_sandbox

        assert adapter_is_sandbox(MagicMock(spec=[])) is False   # 속성 없음
        assert adapter_is_sandbox(None) is False
        ad = MagicMock()
        ad.is_sandbox = "yes"                                    # 참 같은 값도 아니다
        assert adapter_is_sandbox(ad) is False
        ad.is_sandbox = True
        assert adapter_is_sandbox(ad) is True

    def test_묻기로_하는_자산군은_현물_선물뿐이다(self):
        from app.services.instance_open_orders import (
            PAPER_TESTNET_ASSET_CLASSES, paper_may_reach_testnet,
        )

        assert PAPER_TESTNET_ASSET_CLASSES == ("spot", "futures")
        for ac in ("spot", "futures"):
            assert paper_may_reach_testnet(ac, True, True) is True, ac
        # 코인 모의는 제품 안 엔진이라 거래소에 닿지 않는다 — 한 글자도 안 바뀐다.
        assert paper_may_reach_testnet("crypto", True, True) is False
        assert paper_may_reach_testnet("stock", True, True) is False
        # 키가 없으면 인메모리로만 돈다.
        assert paper_may_reach_testnet("spot", True, False) is False
        # 실계좌는 이 문을 지나지 않는다.
        assert paper_may_reach_testnet("spot", False, True) is False
        assert paper_may_reach_testnet(None, True, True) is False

    @pytest.mark.asyncio
    async def test_키가_있는_모의_현물_선물은_testnet_에_묻는다(self):
        """★이 회차가 고친 것★ 종전에는 `mock_adapter` 로 끝나 조회조차 안 했다."""
        for ac, bt in (("spot", "binance"), ("futures", "bybit")):
            ad = _ccxt_adapter([{"id": "T1", "symbol": "BTC/USDT", "amount": 2,
                                 "filled": 0, "side": "buy", "type": "limit",
                                 "price": 30000, "status": "open"}])
            ad.is_sandbox = True
            data = await _call(asset_class=ac, broker_type=bt,
                               adapter=ad, is_mock=True, decrypted="k")
            assert data["reason"] is None, ac
            assert data["items"][0]["order_id"] == "T1", ac
            ad.get_orders.assert_awaited()

    @pytest.mark.asyncio
    async def test_걸린_주문이_없으면_그때는_빈_목록이_참이다(self):
        """물어보고 받은 `[]` 다 — 묻지도 않고 적던 「없습니다」와 다른 말이다."""
        ad = _ccxt_adapter([])
        ad.is_sandbox = True
        data = await _call(asset_class="futures", broker_type="bybit",
                           adapter=ad, is_mock=True, decrypted="k")
        assert data["items"] == []
        assert data["reason"] is None

    @pytest.mark.asyncio
    async def test_sandbox_가_아닌_모의는_실서버에_묻지_않는다(self):
        """★마지막 문★ 거래소가 sandbox 를 지원하지 않으면 어댑터는 인메모리로
        강등된다 — 그 회는 종전 그대로 `mock_adapter` 이고, 조회를 **부르지 않는다**.
        속성을 아예 모르는 어댑터도 같다(모르면 묻지 않는다)."""
        ad = _ccxt_adapter([])
        ad.is_sandbox = False
        data = await _call(asset_class="spot", broker_type="binance",
                           adapter=ad, is_mock=True, decrypted="k")
        assert data["reason"] == "mock_adapter"
        assert data["items"] is None
        ad.get_orders.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_조회가_실패하면_None_이지_빈_목록이_아니다(self):
        ad = _ccxt_adapter([])
        ad.is_sandbox = True
        ad.get_orders = AsyncMock(side_effect=RuntimeError("boom"))
        data = await _call(asset_class="spot", broker_type="binance",
                           adapter=ad, is_mock=True, decrypted="k")
        assert data["items"] is None
        assert data["reason"].startswith("error:")

    @pytest.mark.asyncio
    async def test_키가_없는_모의_현물_선물은_한_글자도_안_바뀐다(self):
        for ac, bt in (("spot", "binance"), ("futures", "bybit")):
            r = await _call(asset_class=ac, broker_type=bt,
                            is_mock=True, decrypted="")
            assert r["reason"] == "mock_adapter", ac
            assert r["items"] is None, ac

    @pytest.mark.asyncio
    async def test_모의_코인은_여전히_묻지_않는다(self):
        """가장 나빴던 갈래(실거래소에 키로 붙던 자리)가 다시 열리지 않았는지 잰다."""
        ad = _coin_adapter([_crypto_order(
            order_id="REAL", market="KRW-BTC", side="bid", ord_type="limit",
            price=1.0, volume=1.0, remaining_volume=1.0,
            created_at="", state="wait",
        )])
        ad.is_sandbox = True                 # 참이어도 코인은 이 문을 못 지난다
        r = await _call(asset_class="crypto", adapter=ad, is_mock=True, decrypted="k")
        assert r["reason"] == "mock_adapter"
        ad.get_open_orders.assert_not_awaited()


# ---------------------------------------------------------------------------
# 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ — 주문 응답이 «어디가 받았는지» 를 싣고 간다
# ---------------------------------------------------------------------------
class TestAdapterSandboxState:
    """★모르는 회를 `False` 와 갈라서 답한다★

    `adapter_is_sandbox` 는 **문**이라 모르면 `False` 다(실서버에 안 묻는다).
    그 값을 그대로 고객 화면에 옮겨 적으면, 그 속성이 없는 어댑터(KIS·업비트·
    MockBroker)의 주문에 「이 계좌는 거래소에 닿지 못했습니다」 가 **재 본 적도
    없이** 찍힌다(§178). 그래서 옮겨 적는 값은 세 갈래다.
    """

    def test_true_when_adapter_says_sandbox(self):
        from app.services.instance_open_orders import adapter_sandbox_state

        assert adapter_sandbox_state(SimpleNamespace(is_sandbox=True)) is True

    def test_false_when_adapter_says_not_sandbox(self):
        from app.services.instance_open_orders import adapter_sandbox_state

        # CCXT 어댑터는 testnet 미지원이면 스스로 False 를 적는다(인메모리 강등).
        assert adapter_sandbox_state(SimpleNamespace(is_sandbox=False)) is False

    def test_none_when_adapter_has_no_such_attribute(self):
        from app.services.instance_open_orders import adapter_sandbox_state

        # KIS·업비트·MockBroker — 그 속성이 아예 없다. 「모른다」 이지 「아니다」 가 아니다.
        assert adapter_sandbox_state(SimpleNamespace()) is None
        assert adapter_sandbox_state(None) is None

    def test_non_bool_is_unknown(self):
        from app.services.instance_open_orders import adapter_sandbox_state

        # 문자열 "true" 를 참으로 읽으면 없는 사실을 단정하게 된다.
        assert adapter_sandbox_state(SimpleNamespace(is_sandbox="true")) is None
        assert adapter_sandbox_state(SimpleNamespace(is_sandbox=1)) is None

    def test_gate_still_closes_on_unknown(self):
        """★문은 종전 그대로다★ 옮겨 적는 값이 생겼다고 문이 열리면 안 된다."""
        from app.services.instance_open_orders import adapter_is_sandbox

        assert adapter_is_sandbox(SimpleNamespace()) is False
        assert adapter_is_sandbox(SimpleNamespace(is_sandbox="true")) is False
        assert adapter_is_sandbox(SimpleNamespace(is_sandbox=True)) is True


def test_order_route_puts_sandbox_in_response():
    """주문 라우트의 표준 응답에 `sandbox` 가 **한 번** 들어간다(소스 대조).

    폰이 접수 시점에 그 사실을 알 길이 이것뿐이다 — 한 번 더 묻는 배선을 내면
    저사양 기기 폴링 규약에 걸린다.
    """
    import inspect

    from app.api.routes import instances as instances_routes

    src = inspect.getsource(instances_routes.place_order_on_instance)
    assert '"sandbox": adapter_sandbox_state(broker)' in src
    # ★문을 그대로 쓰지 않는다★ `adapter_is_sandbox` 는 모르는 회를 False 로 준다.
    assert '"sandbox": adapter_is_sandbox(' not in src


# ── 실계좌 «코인» 은 그 칸이 답한다 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹) ────────────────────
#
# 앞 두 판정이 못 세고 남겨 둔 마지막 자산군이다. 증권사 표에도 없고 ccxt 어댑터도
# 아니라(메서드 이름이 `get_open_orders` 다) 여태 종전 꼬리 — 0건인 장부 둘 — 였다.


class _CryptoAdapter:
    async def get_open_orders(self):  # pragma: no cover - 존재 여부만 본다
        return []


class _NoLookupAdapter:
    pass


def test_실계좌_코인은_키가_있으면_참이다():
    from app.services.instance_open_orders import (
        live_crypto_open_orders_panel_answers as answers,
    )

    assert answers("crypto", False, True, _CryptoAdapter()) is True
    # 인스턴스가 멎어 있어 라우트가 임시로 지을 회 — 같은 팩토리가 같은 클래스를 준다.
    assert answers("crypto", False, True, None) is True


def test_모르는_회를_참이라_하지_않는다():
    from app.services.instance_open_orders import (
        live_crypto_open_orders_panel_answers as answers,
    )

    # 모의는 그쪽 판정 셋이 따로 본다.
    assert answers("crypto", True, True, _CryptoAdapter()) is False
    # 키를 모르거나(None) 없으면 그 칸은 `no_keys` 사유 문장만 낸다.
    assert answers("crypto", False, None, _CryptoAdapter()) is False
    assert answers("crypto", False, False, _CryptoAdapter()) is False
    # 다른 자산군은 앞의 두 판정이 본다 — 여기서 겹쳐 참이라 하지 않는다.
    for ac in ("stock", "us_stock", "spot", "futures", "", None):
        assert answers(ac, False, True, _CryptoAdapter()) is False, ac
    # 조회가 없는 객체를 받은 회는 `adapter_no_open_orders` 로 가는 회다.
    assert answers("crypto", False, True, _NoLookupAdapter()) is False


def test_대소문자_공백은_같은_값이다():
    from app.services.instance_open_orders import (
        live_crypto_open_orders_panel_answers as answers,
    )

    assert answers(" CRYPTO ", False, True, _CryptoAdapter()) is True


# ─────────────────────────────────────────────────────────────────────────────
# ★모의 현물·선물 — 「계좌 → 체결」 에 영영 0건인 갈래(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵇ)★


def test_모의_현물선물만_참이다():
    from app.services.instance_open_orders import paper_ccxt_no_ledger

    assert paper_ccxt_no_ledger("spot", "binance", True) is True
    assert paper_ccxt_no_ledger("futures", "binance", True) is True
    # 모의 코인은 제품 안 엔진이고 「계좌 → 체결」 에 **정말로 뜬다** — 이 갈래가 아니다.
    assert paper_ccxt_no_ledger("crypto", "upbit", True) is False
    # 국내주식 모의(`mock`)도 그 탭에 뜬다.
    assert paper_ccxt_no_ledger("stock", "mock", True) is False
    # KIS 모의는 실제 서버로 나간다 — `kis_paper_open_orders_panel_answers` 의 자리다.
    assert paper_ccxt_no_ledger("us_stock", "kis_us", True) is False


def test_실계좌와_모르는_회는_거짓이다():
    """★§178★ 실계좌 현물·선물은 `live_ccxt_open_orders_panel_answers` 의 자리다."""
    from app.services.instance_open_orders import paper_ccxt_no_ledger

    assert paper_ccxt_no_ledger("spot", "binance", False) is False
    assert paper_ccxt_no_ledger("spot", "binance", None) is False
    assert paper_ccxt_no_ledger(None, "binance", True) is False
    assert paper_ccxt_no_ledger("", "binance", True) is False


def test_앞선_판정_셋과_겹치지_않는다():
    """모의 갈래의 꼬리는 **하나만** 서야 한다 — 겹치면 어느 쪽이 서는지가 순서에
    숨는다. 이 조각이 연 갈래는 앞 셋이 **모두 거짓**인 자리다."""
    from app.services.instance_open_orders import (
        kis_paper_open_orders_panel_answers,
        paper_ccxt_no_ledger,
        paper_engine_executed_tab_shows,
        paper_engine_stopped_has_no_ledger,
    )

    for ac in ("spot", "futures"):
        for status in ("running", "stopped", "paused", "", None):
            assert paper_ccxt_no_ledger(ac, "binance", True) is True
            assert paper_engine_executed_tab_shows(ac, "binance", True, status) is False
            assert paper_engine_stopped_has_no_ledger(ac, "binance", True, status) is False
        assert kis_paper_open_orders_panel_answers(ac, "binance", True) is False


class TestOcxPaperEngine:
    """국내주식 **HTS(OCX) 연결 + 모의** 도 «제품 안 가상엔진» 이다.

    ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵝ (2026-09-19)★ 폰은 이 계좌를 이미 제품 안 엔진으로
    읽는데(`alpha-mobile/src/lib/paperEngineAccount.ts` — `OCX_PAPER_ENGINE_BROKERS`)
    백엔드는 `connection_type` 을 아예 안 받아서, 주문이 **예외로 끝난** 회에만
    둘이 갈렸다. 그 회의 고객이 받던 꼬리는 `MOCK_ORDER_ERROR_TAIL`(「체결·미체결
    내역과 잔고를 … 확인해 주세요」)이고 그 「미체결」 은 이 계좌에서 0건이다.
    """

    def test_ocx_모의_국내주식은_제품_안_엔진이다(self):
        from app.services.instance_open_orders import (
            OCX_PAPER_ENGINE_BROKERS, is_paper_instance,
        )
        for bt in OCX_PAPER_ENGINE_BROKERS:
            assert is_paper_instance("stock", bt, True, "ocx") is True

    def test_openapi_모의_국내주식은_여전히_KIS_모의투자다(self):
        """연결 방식이 `ocx` 가 아니면 종전 그대로다 — 한투 모의는 실제 서버다."""
        from app.services.instance_open_orders import is_paper_instance
        for bt in ("hantu", "kis", "kiwoom", "ebest"):
            assert is_paper_instance("stock", bt, True, "openapi") is False

    def test_연결_방식을_못_받은_회는_종전_그대로다(self):
        """★모르면 «아니다» 로 둔다(§178)★ 기존 호출부는 한 글자도 안 바뀐다."""
        from app.services.instance_open_orders import is_paper_instance
        for bt in ("hantu", "kis", "kiwoom", "ebest"):
            assert is_paper_instance("stock", bt, True) is False
            assert is_paper_instance("stock", bt, True, None) is False
            assert is_paper_instance("stock", bt, True, "") is False

    def test_닿을_곳이_없는_증권사_넷은_빠진다(self):
        """삼성·미래에셋·대신·NH 는 ocx 갈래에 **닿기 전에** `get_adapter` 가
        `None` 을 돌려준다(오주문 방지 게이트 · `unified_registry.py`) — 제품 안
        엔진이 받은 것이 아니므로 여기서 거짓이어야 한다."""
        from app.services.instance_open_orders import is_paper_instance
        for bt in ("samsung", "samsungpop", "mirae", "miraeasset",
                   "daishin", "cybos", "nh", "nhqv"):
            assert is_paper_instance("stock", bt, True, "ocx") is False

    def test_실계좌_ocx_는_제품_안_엔진이_아니다(self):
        from app.services.instance_open_orders import is_paper_instance
        assert is_paper_instance("stock", "kiwoom", False, "ocx") is False

    def test_목록은_두_표의_뺄셈이다(self):
        """★목록이 헛돌지 않게 되짚는다★ `BRIDGE_OCX_BROKERS - STOCK_NO_ENDPOINT`
        가 움직이면 이 시험이 먼저 깨진다(손으로 베낀 값이 조용히 갈리지 않게)."""
        from app.adapters.unified_registry import UnifiedRegistry
        from app.services.instance_open_orders import OCX_PAPER_ENGINE_BROKERS
        assert set(OCX_PAPER_ENGINE_BROKERS) == (
            UnifiedRegistry.BRIDGE_OCX_BROKERS - UnifiedRegistry.STOCK_NO_ENDPOINT
        )

    def test_도는_회는_계좌_체결_탭을_가리킨다(self):
        from app.services.instance_open_orders import paper_engine_executed_tab_shows
        assert paper_engine_executed_tab_shows(
            "stock", "kiwoom", True, "running", "ocx") is True
        # 연결 방식을 안 넘기면 종전 그대로(거짓)다.
        assert paper_engine_executed_tab_shows(
            "stock", "kiwoom", True, "running") is False

    def test_멎은_회는_가리킬_곳이_없다고_말한다(self):
        from app.services.instance_open_orders import paper_engine_stopped_has_no_ledger
        for st in ("stopped", "paused", "error"):
            assert paper_engine_stopped_has_no_ledger(
                "stock", "kiwoom", True, st, "ocx") is True
        # 도는 회·모르는 회는 거짓이다(모르는데 「멎어 있어」라고 적지 않는다).
        assert paper_engine_stopped_has_no_ledger(
            "stock", "kiwoom", True, "running", "ocx") is False
        assert paper_engine_stopped_has_no_ledger(
            "stock", "kiwoom", True, "", "ocx") is False

    def test_KIS_모의_칸_판정과_겹치지_않는다(self):
        """모의 갈래의 꼬리는 **하나만** 서야 한다."""
        from app.services.instance_open_orders import (
            kis_paper_open_orders_panel_answers,
            paper_ccxt_no_ledger,
            paper_engine_executed_tab_shows,
            paper_engine_stopped_has_no_ledger,
        )
        for bt in ("kiwoom", "hantu", "kis", "ebest", "toss", "db"):
            assert kis_paper_open_orders_panel_answers("stock", bt, True, "ocx") is False
            assert paper_ccxt_no_ledger("stock", bt, True) is False
            shows = paper_engine_executed_tab_shows("stock", bt, True, "running", "ocx")
            stopped = paper_engine_stopped_has_no_ledger("stock", bt, True, "running", "ocx")
            assert shows is True and stopped is False

    def test_대소문자_공백을_가리지_않는다(self):
        from app.services.instance_open_orders import is_paper_instance
        assert is_paper_instance("STOCK", " Kiwoom ", True, " OCX ") is True


class Test조회가_깨진_회의_사유는_거래소가_말한_것을_옮긴다:
    """★근거(2026-09-19 · 소스로 셌다)★ 라우트는 `error: {type(e).__name__}` 만
    남겼고, 폰·PC 의 `openOrdersReasonNote` 는 그것을 그대로 옮겨 고객에게
    「거래소 조회가 실패해 미체결 주문을 확인하지 못했습니다 (RuntimeError).」 를
    적었다. 어댑터는 거래소 원문을 보존해 던지는데(`coinone_adapter._error_message`
    — 「§178 잔고부족/권한없음 등 그대로 전달」) 라우트에서 버려졌다.
    미체결 표는 **실자금 이중주문을 막는 자리**라, 왜 못 봤는지를 못 읽으면
    고객은 같은 주문을 한 번 더 낸다.
    """

    def test_거래소_원문을_사유에_싣는다(self):
        from app.services.instance_open_orders import open_orders_error_reason
        exc = RuntimeError("Coinone open orders error: error_code=4 잘못된 API 키입니다")
        reason = open_orders_error_reason(exc)
        assert reason.startswith("error: RuntimeError: ")
        assert "error_code=4" in reason
        assert "잘못된 API 키입니다" in reason

    def test_원문이_없으면_종전_그대로_예외이름만_적는다(self):
        """지어내지 않는다(§178) — 빈 예외는 한 글자도 달라지지 않는다."""
        from app.services.instance_open_orders import open_orders_error_reason
        assert open_orders_error_reason(RuntimeError()) == "error: RuntimeError"
        assert open_orders_error_reason(TimeoutError("   ")) == "error: TimeoutError"

    def test_URL_과_긴_토큰은_한_글자도_안_나간다(self):
        """★키는 내보내지 않는다★ ccxt 예외는 요청 URL을 통째로 싣는 회가 있다."""
        from app.services.instance_open_orders import open_orders_error_reason
        key = "AKIA1234567890ABCDEFGHIJKLMNOPQRSTUV"
        exc = Exception(
            f"bithumb GET https://api.bithumb.com/info/orders?apiKey={key} 429 rate limit"
        )
        reason = open_orders_error_reason(exc)
        assert key not in reason
        assert "https://" not in reason and "api.bithumb.com" not in reason
        assert "rate limit" in reason

    def test_한_줄로_자른다(self):
        from app.services.instance_open_orders import open_orders_error_reason
        exc = RuntimeError("첫 줄이다\nTraceback 두 번째 줄")
        assert open_orders_error_reason(exc) == "error: RuntimeError: 첫 줄이다"
        long = RuntimeError("가" * 300)
        assert len(open_orders_error_reason(long)) < 160

    def test_라우트가_이_한_벌을_쓴다(self):
        """★되돌아오지 못하게★ 미체결 라우트 안에 `type(e).__name__` 이 0곳이어야 한다."""
        import inspect
        from app.api.routes import instances as mod
        src = inspect.getsource(mod.get_instance_open_orders)
        assert "type(e).__name__" not in src
        assert src.count("open_orders_error_reason(e)") == 7

    def test_잔고_라우트도_같은_한_벌을_쓴다(self):
        """★근거(2026-09-19 · 소스로 셌다 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹)★
        `get_instance_crypto_balance` 의 세 자리도 `error: {type(e).__name__}` 만
        남겨, PC 계좌 카드는 「거래소 잔고를 조회하지 못했습니다 · error: RuntimeError
        · 요청: …」, 폰 연결확인은 「거래소가 이 키를 받아 주지 않았습니다」 뒤에 늘
        같은 세 줄 점검표를 적었다 — 키 폐기·IP 미등록·호출제한 중 무엇인지 고객이
        못 읽었다. 미체결 라우트가 쓰는 그 한 벌을 그대로 쓴다.
        """
        import inspect
        from app.api.routes import instances as mod
        src = inspect.getsource(mod.get_instance_crypto_balance)
        assert "type(e).__name__" not in src
        assert src.count("open_orders_error_reason(e)") == 3

    def test_주식잔고_라우트도_같은_한_벌을_쓴다(self):
        """★근거(2026-09-19 · 소스로 셌다 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹ᵅ)★
        `get_instance_stock_balance` 도 `error: {type(e).__name__}` 만 남겼다. 그 값을
        읽는 고객 화면이 **있었다** — 폰 [연결 확인] 의 `recheckVerdictFromStockBalance`
        가 그것을 그대로 옮겨 「증권사가 알려 온 사유: error: RuntimeError」 라고 적는다.
        한투 토큰 만료인지 IP 미등록인지 키움 브리지가 꺼진 것인지 고객이 읽을 길이
        없었다 — 코인·미체결이 쓰는 그 한 벌을 그대로 쓴다.
        """
        import inspect
        from app.api.routes import instances as mod
        src = inspect.getsource(mod.get_instance_stock_balance)
        assert "type(e).__name__" not in src
        assert src.count("open_orders_error_reason(e)") == 1
