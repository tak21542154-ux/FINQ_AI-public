"""코인 인스턴스 잔고 — **모의투자는 「API 키가 없어서」를 읽지 않는다** (§178).

★고객이 겪던 일(2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᵈ²)★
무료체험 기본값이 모의라 대부분의 새 고객이 모의 코인 인스턴스를 만든다. 그 화면의
「보유자산」 칸은 `GET /api/instances/{id}/crypto-balance` 를 읽는데, 라우트가
**키부터** 봐서 키 없는 모의 계좌가 `no_keys` 로 떨어졌다. PC 는 그 사유를
「거래소 API 키가 등록되지 않아 잔고를 조회하지 못했습니다 — 인스턴스 설정에서
API 키를 연결해 주세요」로 적는다(`instanceAssetNote.NO_KEYS_NOTE`).
모의는 키를 **애초에 쓰지 않는다** — 넣어도 안 풀린다.

★키가 «있는» 모의 국내 코인 계좌는 더 나빴다★ 국내 갈래(`crypto`)는 `is_mock` 을
보지 않고 `get_crypto_exchange(broker_type)` 로 **실거래소**에 그 키로 붙었다.
모의 인스턴스 화면에 실계좌 잔고와 보유 코인이 떴다는 뜻이다.

여기서 고정하는 계약:
  · 모의 인스턴스면 키가 있든 없든 사유는 `mock_adapter` (`no_keys` 가 아니다)
  · 그때 키를 복호화하지도, 거래소에 붙지도 않는다
  · 실전 인스턴스는 **한 글자도 안 바뀐다** — 키가 없으면 종전대로 `no_keys`
  · 판정은 `open-orders` 와 같은 한 벌(`is_paper_instance`)이다
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch


async def _call(*, asset_class="crypto", broker_type="upbit", is_mock=True,
                has_keys=False, runtime=None):
    """라우트 함수를 직접 호출한다 — DB·인증은 최소 목으로만 세운다.

    `_decrypt` 와 `get_crypto_exchange` 는 **불렸는지 자체**를 재려고 목으로 세운다.
    """
    from app.api.routes.instances import get_instance_crypto_balance
    from app.services.instance_manager import instance_manager

    inst = MagicMock()
    inst.id = 7
    inst.broker_type = broker_type
    inst.asset_class = asset_class
    inst.api_key_enc = "enc" if has_keys else None
    inst.api_secret_enc = "enc" if has_keys else None
    inst.account_no = ""
    inst.is_mock = is_mock

    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = inst

    user = MagicMock()
    user.id = 1

    exchange = MagicMock()
    exchange.connect = AsyncMock(return_value=None)
    exchange.get_balance = AsyncMock(return_value=[])
    exchange.disconnect = AsyncMock(return_value=None)

    factory = MagicMock(return_value=exchange)
    decrypt = MagicMock(return_value="k")

    with patch("app.services.instance_manager._decrypt", decrypt), \
         patch.object(instance_manager, "_runtime", runtime or {}), \
         patch("app.adapters.crypto_factory.get_crypto_exchange", factory):
        data = await get_instance_crypto_balance(7, current_user=user, db=db)
    return data, decrypt, factory, exchange


class TestPaperInstanceIsNotAKeyProblem:

    @pytest.mark.asyncio
    @pytest.mark.parametrize("asset_class,broker_type", [
        ("crypto", "upbit"),
        ("crypto", "bithumb"),
        ("crypto", "coinone"),
        ("spot", "binance_spot"),
        ("futures", "bybit"),
    ])
    async def test_키가_없는_모의는_no_keys_가_아니다(self, asset_class, broker_type):
        data, _, _, _ = await _call(asset_class=asset_class, broker_type=broker_type)
        assert data["reason"] == "mock_adapter", (
            "모의 계좌에 「API 키를 연결해 주세요」를 읽히고 있다 — 넣어도 안 풀린다"
        )

    @pytest.mark.asyncio
    async def test_모의면_키를_복호화하지도_않는다(self):
        _, decrypt, _, _ = await _call(has_keys=True)
        decrypt.assert_not_called()

    @pytest.mark.asyncio
    async def test_키가_남아_있어도_실거래소에_붙지_않는다(self):
        """★이것이 더 나빴던 갈래다★ 모의 인스턴스 화면에 실계좌 잔고가 떴다."""
        data, _, factory, exchange = await _call(has_keys=True)
        assert data["reason"] == "mock_adapter"
        factory.assert_not_called()
        exchange.connect.assert_not_awaited()
        exchange.get_balance.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_값을_짓지_않는다(self):
        data, _, _, _ = await _call()
        assert data["available_krw"] is None
        assert data["total_krw"] is None
        assert data["total_eval_krw"] is None
        assert data["holdings"] == []

    @pytest.mark.asyncio
    async def test_가동중이어도_같다(self):
        """런타임 broker 가 있어도 모의면 묻지 않는다 — 가동 중이라고 달라지지 않는다."""
        rt = MagicMock()
        rt.broker = MagicMock()
        rt.broker.get_balance = AsyncMock(return_value=[])
        data, _, _, _ = await _call(has_keys=True, runtime={7: rt})
        assert data["reason"] == "mock_adapter"
        rt.broker.get_balance.assert_not_awaited()


class TestRealInstanceUnchanged:

    @pytest.mark.asyncio
    async def test_실전인데_키가_없으면_종전대로_no_keys(self):
        """★이 사유는 «지울» 것이 아니다★ 실전 계좌에서는 참이고, 고객이 자기 손으로
        바로 풀 수 있는 유일한 갈래다."""
        data, _, _, _ = await _call(is_mock=False, has_keys=False)
        assert data["reason"] == "no_keys"

    @pytest.mark.asyncio
    async def test_실전이면_종전대로_거래소에_붙는다(self):
        data, decrypt, factory, exchange = await _call(is_mock=False, has_keys=True)
        decrypt.assert_called()
        factory.assert_called_once_with("upbit")
        exchange.connect.assert_awaited()
        exchange.get_balance.assert_awaited()
        assert data["reason"] is None


class TestOneVerdictNotTwo:

    def test_판정은_open_orders_와_같은_함수다(self):
        """짐작을 따로 적으면 한쪽만 낡는다 — `stock`·`us_stock` 의 모의는 KIS
        모의투자 «실제 서버» 라 여기서 뭉치면 안 된다(그 함수가 그것을 가른다)."""
        from app.services.instance_open_orders import is_paper_instance

        assert is_paper_instance("crypto", "upbit", True) is True
        assert is_paper_instance("spot", "binance_spot", True) is True
        assert is_paper_instance("futures", "bybit", True) is True
        assert is_paper_instance("crypto", "upbit", False) is False
        # 한투 모의투자는 실제 서버라 키가 진짜로 필요하다 — 뭉치지 않는다.
        assert is_paper_instance("stock", "hantu", True) is False
        assert is_paper_instance("us_stock", "hantu", True) is False
