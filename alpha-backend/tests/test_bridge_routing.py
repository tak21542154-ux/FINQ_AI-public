"""Day8 — 하이브리드 실행 경로(서버 REST vs OCX 로컬 브릿지) 라우팅 검증.

정책:
  - OCX(connection_type=ocx) 국내주식 → 사용자 PC 로컬 브릿지(KiwoomBridgeBroker).
  - REST(openapi)/코인/해외/선물 → 서버 엔진(비-브릿지 어댑터).
  - 브릿지 미가동 시: 가짜 성공 금지(§178) — 정직한 미연결/실패 상태.

스텁 브릿지(실제 키움 OCX 없이 · 죽은 포트/모의)로 라우팅만 검증한다 —
네트워크·키움 설치에 의존하지 않는다.
"""
import pytest

from app.adapters.unified_registry import UnifiedRegistry
from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker


# 죽은 브릿지 URL — 리스너 없어 즉시 ConnectError (결정적, 오프라인).
DEAD_BRIDGE = "http://127.0.0.1:1"


class TestExecutionLocation:
    """순수 라우팅 헬퍼 — 상태표시/엔진 분기 정합."""

    def test_ocx_stock_routes_to_local_bridge(self):
        assert UnifiedRegistry.execution_location("kiwoom", "ocx", "stock") == "local-bridge"
        assert UnifiedRegistry.is_bridge_routed("kiwoom", "ocx", "stock") is True

    def test_openapi_stock_routes_to_server(self):
        assert UnifiedRegistry.execution_location("hantu", "openapi", "stock") == "server"
        assert UnifiedRegistry.is_bridge_routed("hantu", "openapi", "stock") is False

    def test_default_connection_is_server(self):
        # connection_type 미지정 → openapi(서버 엔진 실행)
        assert UnifiedRegistry.execution_location("kiwoom") == "server"

    def test_crypto_never_bridge(self):
        # 코인은 connection_type 무관 서버 실행
        assert UnifiedRegistry.execution_location("upbit", "ocx", "crypto") == "server"
        assert UnifiedRegistry.execution_location("upbit", "openapi") == "server"

    def test_us_stock_never_bridge(self):
        assert UnifiedRegistry.execution_location("alpaca", "ocx", "us_stock") == "server"

    def test_ocx_only_for_bridge_brokers(self):
        # ocx 라도 국내주식 OCX 어댑터군이 아니면 서버(mock 은 브릿지군 아님)
        assert UnifiedRegistry.execution_location("mock", "ocx", "stock") == "server"

    def test_all_bridge_brokers_route_local_under_ocx(self):
        for bt in UnifiedRegistry.BRIDGE_OCX_BROKERS:
            assert UnifiedRegistry.execution_location(bt, "ocx", "stock") == "local-bridge"


class TestSyncRouting:
    """get_adapter(sync) — connection_type 에 따라 어댑터 종류가 갈린다."""

    def test_ocx_mock_returns_bridge_broker(self):
        adapter = UnifiedRegistry.get_adapter(
            user_id=901, broker_type="kiwoom", account_no="ocx-sync-1",
            is_mock=True, connection_type="ocx",
        )
        assert isinstance(adapter, KiwoomBridgeBroker)

    def test_openapi_mock_returns_non_bridge(self):
        adapter = UnifiedRegistry.get_adapter(
            user_id=902, broker_type="hantu", account_no="rest-sync-1",
            is_mock=True, connection_type="openapi",
        )
        assert adapter is not None
        assert not isinstance(adapter, KiwoomBridgeBroker)


class TestAsyncRouting:
    """get_adapter_async(엔진 경로) — 동일 분기 유지."""

    @pytest.mark.asyncio
    async def test_ocx_mock_async_returns_connected_bridge(self):
        adapter = await UnifiedRegistry.get_adapter_async(
            user_id=903, broker_type="kiwoom", account_no="ocx-async-1",
            is_mock=True, connection_type="ocx",
        )
        assert isinstance(adapter, KiwoomBridgeBroker)
        assert adapter.is_connected() is True

    @pytest.mark.asyncio
    async def test_openapi_mock_async_returns_non_bridge(self):
        adapter = await UnifiedRegistry.get_adapter_async(
            user_id=904, broker_type="hantu", account_no="rest-async-1",
            is_mock=True, connection_type="openapi",
        )
        assert adapter is not None
        assert not isinstance(adapter, KiwoomBridgeBroker)


class TestHonestBridgeDown:
    """§178 — 브릿지 미가동 시 가짜 성공 금지(정직한 미연결/실패)."""

    @pytest.mark.asyncio
    async def test_health_check_reports_down_for_dead_bridge(self):
        from app.services.bridge_relay import check_bridge_health
        status = await check_bridge_health(DEAD_BRIDGE, timeout=1.0)
        assert status["running"] is False
        assert status["connected"] is False
        assert status["reason"]  # 사유가 정직하게 노출되어야 한다

    @pytest.mark.asyncio
    async def test_connect_false_when_bridge_down(self):
        broker = KiwoomBridgeBroker(is_mock=False, bridge_url=DEAD_BRIDGE)
        ok = await broker.connect(account_no="x")
        assert ok is False
        assert broker.is_connected() is False

    @pytest.mark.asyncio
    async def test_bridge_order_fails_honestly_when_down(self):
        # 실주문이 브릿지 미가동인데도 조용히 성공처럼 보이면 안 된다.
        from app.engine.scheduled_strategy_engine import _order_ok
        broker = KiwoomBridgeBroker(is_mock=False, bridge_url=DEAD_BRIDGE)
        res = await broker.buy("005930", 1, 70000, "limit")
        assert _order_ok(res) is False
        assert getattr(res, "success", None) is False

    @pytest.mark.asyncio
    async def test_bridge_sell_fails_honestly_when_down(self):
        from app.engine.scheduled_strategy_engine import _order_ok
        broker = KiwoomBridgeBroker(is_mock=False, bridge_url=DEAD_BRIDGE)
        res = await broker.sell("005930", 1, 70000, "limit")
        assert _order_ok(res) is False
        assert getattr(res, "success", None) is False
