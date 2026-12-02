"""글로벌 거래소 잔고 — **모의 어댑터의 하드코딩 상수를 실잔고로 내지 않는다** (§178).

배경(코드에서 실측 2026-09-05, 조각 ㋿¹⁸⁹):
  직전 조각 ㋿¹⁸⁸ 이 `GET /api/instances/{id}/crypto-balance` 를 `spot`·`futures`
  까지 받도록 넓혔다. 그런데 `CCXTAdapter`/`SpotCCXTAdapter` 는 `_mock` 일 때
  `get_balance()` 가 **하드코딩 상수**를 돌려준다
  (`ccxt_adapter.MOCK_BALANCE = {"USDT": {...}, "total": {"USDT": 5000.0}}`).
  그 모양은 `_ccxt_parts` 가 **정상으로 해석**하므로 라우트가
  `total_eval_krw = 5000.0` 을 200 으로 내보냈다 — PC 통합 대시보드 KPI
  「총 평가금액」·`effAsset` 이 고객이 넣은 적 없는 5,000 USDT 를 찍는다.

  같은 판정이 백엔드에 **이미 있었다**: `instance_sync_engine._sync_one` 은 방송
  직전에 `not getattr(rt.broker, "_mock", False)` 로 막고 그 이유를 주석으로 적어
  뒀다(「모의 계좌를 실잔고로 방송하면 고객이 넣은 적 없는 돈이 화면에 뜬다」).
  라우트에만 그 가드가 빠져 있었다.

여기서 고정하는 계약:
  · 모의 어댑터면 사유 `mock_adapter` + 값은 전부 `None`/빈 배열
  · 그때 `get_balance()` 를 **부르지도 않는다**(상수를 손에 쥐지 않는다)
  · 런타임 broker 가 모의여도 같다(가동 중이라고 달라지지 않는다)
  · 임시로 연 어댑터는 거절하더라도 반납한다(`close()`)
  · 실계좌(`_mock=False`)는 **한 글자도 안 바뀐다** — 종전대로 값이 나온다
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch


def _adapter(mock: bool, balance=None, tickers=None):
    ad = MagicMock()
    ad._mock = mock
    ad.exchange = None  # ccxt_market_type → "spot"
    ad.get_balance = AsyncMock(return_value=balance or {})
    ad.get_tickers = AsyncMock(return_value=tickers or {})
    ad.close = AsyncMock(return_value=None)
    return ad


async def _call(adapter, asset_class="futures", runtime=None, is_mock=False):
    """라우트 함수를 직접 호출한다 — DB·인증은 최소 목으로만 세운다.

    ★`is_mock` 은 «인스턴스» 의 것이고 어댑터의 `_mock` 과 다른 물음이다★
    (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᵈ²) 라우트가 **키 검사보다 먼저** 인스턴스가
    모의인지를 묻게 되면서, 그 앞단을 지나야 아래 어댑터 가드에 닿는다. 이 파일이
    재는 것은 **어댑터 가드**이므로 기본값을 `False`(실전 인스턴스)로 둔다 —
    인스턴스 단계의 가드는 `test_instance_crypto_balance_paper.py` 가 따로 잰다.
    """
    from app.api.routes.instances import get_instance_crypto_balance
    from app.services.instance_manager import instance_manager

    inst = MagicMock()
    inst.id = 1
    inst.broker_type = "binance_futures"
    inst.asset_class = asset_class
    inst.api_key_enc = "enc"
    inst.api_secret_enc = "enc"
    inst.account_no = ""
    inst.is_mock = is_mock

    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = inst

    user = MagicMock()
    user.id = 1

    with patch("app.services.instance_manager._decrypt", return_value="k"), \
         patch.object(instance_manager, "_runtime", runtime or {}), \
         patch("app.adapters.unified_registry.UnifiedRegistry.get_adapter",
               return_value=adapter):
        return await get_instance_crypto_balance(1, current_user=user, db=db)


class TestMockAdapterIsNotRealBalance:

    @pytest.mark.asyncio
    async def test_모의_어댑터면_사유를_내고_값을_안_짓는다(self):
        from app.adapters.ccxt_adapter import MOCK_BALANCE

        ad = _adapter(True, balance=MOCK_BALANCE)
        data = await _call(ad)

        assert data["reason"] == "mock_adapter"
        assert data["total_eval_krw"] is None, "하드코딩 5,000 USDT 가 실잔고로 나갔다"
        assert data["total_krw"] is None
        assert data["available_krw"] is None
        assert data["holdings"] == []

    @pytest.mark.asyncio
    async def test_모의면_잔고를_묻지도_않는다(self):
        ad = _adapter(True)
        await _call(ad)
        ad.get_balance.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_가동중_런타임_broker_가_모의여도_같다(self):
        rt = MagicMock()
        rt.broker = _adapter(True)
        data = await _call(_adapter(False), runtime={1: rt})
        assert data["reason"] == "mock_adapter"
        rt.broker.get_balance.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_임시로_연_어댑터는_거절해도_반납한다(self):
        ad = _adapter(True)
        await _call(ad)
        ad.close.assert_awaited()

    @pytest.mark.asyncio
    async def test_현물도_같다(self):
        data = await _call(_adapter(True), asset_class="spot")
        assert data["reason"] == "mock_adapter"


class TestRealAdapterUnchanged:

    @pytest.mark.asyncio
    async def test_실계좌는_종전대로_값이_나온다(self):
        ad = _adapter(
            False,
            balance={"total": {"USDT": 1_000.0, "BTC": 0.5}, "free": {"USDT": 800.0}},
            tickers={"BTC/USDT": {"last": 60_000.0}},
        )
        data = await _call(ad)

        assert data["reason"] is None
        assert data["total_krw"] == pytest.approx(1_000.0)
        assert data["available_krw"] == pytest.approx(800.0)
        assert data["total_eval_krw"] == pytest.approx(1_000.0 + 30_000.0)
        assert [h["currency"] for h in data["holdings"]] == ["BTC"]
