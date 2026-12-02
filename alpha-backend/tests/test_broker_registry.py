"""BrokerRegistry 단위 테스트"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.adapters.broker_registry import BrokerRegistry, _session_key, BROKER_MAP


@pytest.fixture(autouse=True)
def reset_singleton():
    """각 테스트마다 싱글턴 초기화"""
    BrokerRegistry._instance = None
    yield
    BrokerRegistry._instance = None


class TestSessionKey:
    def test_session_key_format(self):
        # 2026-07: 모의/실전 분리를 위해 세션키에 모드 접미사 추가(기본 real)
        key = _session_key(1, "mock", "12345678")
        assert key == "1:mock:12345678:real"
        assert _session_key(1, "hantu", "12345678", is_mock=True) == "1:hantu:12345678:mock"

    def test_session_key_unique_per_account(self):
        k1 = _session_key(1, "mock", "11111111")
        k2 = _session_key(1, "mock", "22222222")
        assert k1 != k2

    def test_session_key_mock_real_separated(self):
        # 같은 계좌라도 모의/실전 세션은 분리되어야 함(서버·TR·토큰 상이)
        assert _session_key(1, "hantu", "12345678", is_mock=True) != \
               _session_key(1, "hantu", "12345678", is_mock=False)

    def test_session_key_unique_per_broker(self):
        k1 = _session_key(1, "mock", "12345678")
        k2 = _session_key(1, "hantu", "12345678")
        assert k1 != k2


class TestBrokerRegistrySingleton:
    def test_singleton(self):
        r1 = BrokerRegistry()
        r2 = BrokerRegistry()
        assert r1 is r2

    def test_initial_active_sessions_zero(self):
        registry = BrokerRegistry()
        assert registry.active_sessions == 0


class TestCreateAdapter:
    def test_create_mock_adapter(self):
        registry = BrokerRegistry()
        adapter = registry.create_adapter("mock")
        from app.adapters.mock_broker import MockBroker
        assert isinstance(adapter, MockBroker)

    def test_create_adapter_case_insensitive(self):
        registry = BrokerRegistry()
        adapter = registry.create_adapter("MOCK")
        from app.adapters.mock_broker import MockBroker
        assert isinstance(adapter, MockBroker)

    def test_create_adapter_unknown_raises(self):
        registry = BrokerRegistry()
        with pytest.raises(ValueError, match="지원하지 않는 증권사"):
            registry.create_adapter("unknown_broker")

    def test_all_known_brokers_available(self):
        registry = BrokerRegistry()
        for broker_type in BROKER_MAP.keys():
            adapter = registry.create_adapter(broker_type)
            assert adapter is not None


class TestGetOrConnect:
    @pytest.mark.asyncio
    async def test_get_or_connect_creates_new(self):
        registry = BrokerRegistry()
        adapter = await registry.get_or_connect(1, "mock", "key", "secret", "12345678")
        assert adapter is not None
        assert adapter.is_connected()
        assert registry.active_sessions == 1

    @pytest.mark.asyncio
    async def test_get_or_connect_reuses_existing(self):
        registry = BrokerRegistry()
        adapter1 = await registry.get_or_connect(1, "mock", "key", "secret", "12345678")
        adapter2 = await registry.get_or_connect(1, "mock", "key", "secret", "12345678")
        assert adapter1 is adapter2
        assert registry.active_sessions == 1

    @pytest.mark.asyncio
    async def test_get_or_connect_different_accounts(self):
        registry = BrokerRegistry()
        a1 = await registry.get_or_connect(1, "mock", "key", "secret", "11111111")
        a2 = await registry.get_or_connect(1, "mock", "key", "secret", "22222222")
        assert a1 is not a2
        assert registry.active_sessions == 2

    @pytest.mark.asyncio
    async def test_reconnects_on_disconnect(self):
        registry = BrokerRegistry()
        adapter = await registry.get_or_connect(1, "mock", "key", "secret", "12345678")
        # 강제 연결 끊김
        adapter.connected = False
        assert not adapter.is_connected()

        # 재연결 시도 — 새 어댑터 반환
        adapter2 = await registry.get_or_connect(1, "mock", "key", "secret", "12345678")
        assert adapter2.is_connected()


class TestGetAdapter:
    @pytest.mark.asyncio
    async def test_get_adapter_after_connect(self):
        registry = BrokerRegistry()
        await registry.get_or_connect(1, "mock", "k", "s", "99999999")
        found = registry.get_adapter(1, "mock", "99999999")
        assert found is not None

    def test_get_adapter_not_connected_returns_none(self):
        registry = BrokerRegistry()
        result = registry.get_adapter(99, "mock", "00000000")
        assert result is None


class TestDisconnect:
    @pytest.mark.asyncio
    async def test_disconnect_removes_session(self):
        registry = BrokerRegistry()
        await registry.get_or_connect(1, "mock", "k", "s", "12345678")
        assert registry.active_sessions == 1
        await registry.disconnect(1, "mock", "12345678")
        assert registry.active_sessions == 0

    @pytest.mark.asyncio
    async def test_disconnect_all(self):
        registry = BrokerRegistry()
        await registry.get_or_connect(1, "mock", "k", "s", "11111111")
        await registry.get_or_connect(2, "mock", "k", "s", "22222222")
        assert registry.active_sessions == 2
        await registry.disconnect_all()
        assert registry.active_sessions == 0


class TestListSessions:
    @pytest.mark.asyncio
    async def test_list_sessions_empty(self):
        registry = BrokerRegistry()
        assert registry.list_sessions() == []

    @pytest.mark.asyncio
    async def test_list_sessions_format(self):
        registry = BrokerRegistry()
        await registry.get_or_connect(1, "mock", "k", "s", "12345678")
        sessions = registry.list_sessions()
        assert len(sessions) == 1
        s = sessions[0]
        assert "key" in s
        assert "broker" in s
        assert "connected" in s
        assert s["broker"] == "mock"
        assert s["connected"] is True
