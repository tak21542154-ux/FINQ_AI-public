"""is_mock=True 인 stock broker (kiwoom/한투 등) 주문 흐름 회귀 방지 (v10.6 — 2026-05-14)

버그: UnifiedRegistry.get_adapter 가 stock + is_mock=True 경로에서 broker_registry 캐시만
조회 → 캐시에 없으면 None 반환 → 사용자가 "kiwoom 어댑터 생성 실패" 500 받음.

수정: stock + is_mock=True 면 broker_registry.create_adapter() 후 .is_mock = True.

이 테스트가 깨지면 = 모의투자 매매 흐름이 다시 망가졌다는 뜻.
"""
from __future__ import annotations

import pytest

from app.adapters.unified_registry import UnifiedRegistry


@pytest.mark.asyncio
async def test_kiwoom_is_mock_async_returns_adapter():
    """async 경로 — is_mock=True 면 자격증명 없이도 키움 어댑터 반환."""
    broker = await UnifiedRegistry.get_adapter_async(
        user_id=99,
        broker_type="kiwoom",
        account_no="MOCK-ACCT",
        is_mock=True,
        api_key="",
        api_secret="",
    )
    assert broker is not None
    assert hasattr(broker, "buy")
    assert hasattr(broker, "sell")
    assert getattr(broker, "is_mock", False) is True


def test_kiwoom_is_mock_sync_returns_adapter():
    """sync 경로 — 마찬가지."""
    broker = UnifiedRegistry.get_adapter(
        user_id=99,
        broker_type="kiwoom",
        account_no="MOCK-ACCT",
        is_mock=True,
        api_key="",
        api_secret="",
    )
    assert broker is not None
    assert hasattr(broker, "buy")


@pytest.mark.asyncio
async def test_kiwoom_real_mode_returns_bridge_proxy():
    """v19 정책: 국내주식 OCX 는 connection_type='ocx' 명시 시에만 OCX Bridge proxy.
    is_mock=False + connection_type='ocx' 면 키 없어도 KiwoomBridgeBroker 반환
    (사용자 PC bridge healthcheck, 영웅문 직접 로그인 — API 키 발급 불필요).
    (구 v10.7 은 키움 실전=무조건 브릿지였으나, v15/v19 에서 connection_type 을 존중하도록 변경됨.)
    """
    broker = await UnifiedRegistry.get_adapter_async(
        user_id=99,
        broker_type="kiwoom",
        account_no="REAL-ACCT",
        is_mock=False,
        connection_type="ocx",
        api_key="",
        api_secret="",
    )
    from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker
    assert isinstance(broker, KiwoomBridgeBroker)


@pytest.mark.asyncio
async def test_kiwoom_real_openapi_without_keys_returns_none():
    """v19 정책 고정: connection_type 기본(openapi) + 실전 + 키 없음 → None.
    (OCX 브릿지 라우팅은 connection_type='ocx' 를 명시해야만 발생 — 위 테스트와 대비.)
    """
    broker = await UnifiedRegistry.get_adapter_async(
        user_id=99,
        broker_type="kiwoom",
        account_no="REAL-ACCT",
        is_mock=False,
        api_key="",
        api_secret="",
    )
    assert broker is None


@pytest.mark.asyncio
async def test_hantu_is_mock_works_too():
    """한투(KIS) 도 동일 패턴."""
    broker = await UnifiedRegistry.get_adapter_async(
        user_id=99,
        broker_type="hantu",
        account_no="MOCK-ACCT",
        is_mock=True,
        api_key="",
        api_secret="",
    )
    assert broker is not None
    assert getattr(broker, "is_mock", False) is True


@pytest.mark.asyncio
async def test_kiwoom_mock_buy_returns_success():
    """모의 키움 어댑터 buy() 호출 — OrderResult.success=True 반환."""
    broker = await UnifiedRegistry.get_adapter_async(
        user_id=99,
        broker_type="kiwoom",
        account_no="MOCK",
        is_mock=True,
        api_key="",
        api_secret="",
    )
    res = await broker.buy("005930", 10, 70000, "limit")
    assert res.success is True
    assert "MOCK" in res.order_no
