"""증권사 id 별칭이 **어댑터를 만드는 표**까지 닿는지 못박는다 (2026-09-06).

★고친 결함★ 화면(alpha-desktop `BROKERS`)은 한국투자증권을 `korea` 로 보낸다.
백엔드의 판정·라우팅 표는 전부 그 값을 KIS 로 알고 있었는데
`broker_registry.BROKER_MAP` 과 `broker_factory._BROKER_MAP` **둘 다**에만
`korea` 가 없어서, 「한국투자증권 + OpenAPI(앱키)」 인스턴스는 broker 를 하나도
못 얻고 start 가 실패했다. 두 표가 다시 어긋나면 이 파일이 깨진다.
"""
import pytest

from app.adapters.broker_registry import BROKER_MAP, BrokerRegistry
from app.adapters.hantu_broker import HantuBroker
from app.adapters.unified_registry import UnifiedRegistry


class TestStockBrokerAliasesResolve:
    def test_every_routed_stock_broker_has_an_adapter(self):
        """`STOCK_BROKERS` 가 라우팅하겠다고 적은 id 는 전부 만들 수 있어야 한다.

        라우팅 표에만 있고 어댑터 표에 없으면 = 고객이 고를 수 있는데 안 붙는다.
        """
        missing = sorted(UnifiedRegistry.STOCK_BROKERS - set(BROKER_MAP))
        assert missing == [], f"라우팅은 되는데 어댑터가 없는 증권사: {missing}"

    @pytest.mark.parametrize("alias", ["korea", "kis", "koreainvestment", "hantu"])
    def test_kis_aliases_build_hantu(self, alias):
        adapter = BrokerRegistry().create_adapter(alias)
        assert isinstance(adapter, HantuBroker)

    def test_factory_fallback_knows_korea(self):
        """UnifiedRegistry 가 None 을 낼 때의 폴백 경로도 같은 별칭을 알아야 한다."""
        from app.services.broker_factory import get_broker

        assert isinstance(get_broker("korea"), HantuBroker)

    def test_case_insensitive(self):
        assert isinstance(BrokerRegistry().create_adapter("KOREA"), HantuBroker)


class TestUnifiedRegistryStockPath:
    def test_korea_openapi_mock_returns_adapter(self):
        """모의 + OpenAPI — 예전엔 여기서 ValueError 가 나 None 이 돌아왔다."""
        adapter = UnifiedRegistry.get_adapter(
            user_id=1, broker_type="korea", account_no="12345678-01",
            is_mock=True, api_key="k", api_secret="s", connection_type="openapi",
        )
        assert adapter is not None
        assert isinstance(adapter, HantuBroker)
        assert adapter.is_mock is True

    def test_korea_ocx_still_routes_to_bridge(self):
        """OCX 경로는 원래 살아 있었다 — 이번 변경이 그것을 바꾸지 않았음을 못박는다."""
        from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker

        adapter = UnifiedRegistry.get_adapter(
            user_id=1, broker_type="korea", account_no="12345678-01",
            is_mock=False, connection_type="ocx",
        )
        assert isinstance(adapter, KiwoomBridgeBroker)


class TestStillUnsupported:
    """★없는 것을 있다고 하지 않는다(§178)★

    화면 목록에는 있지만 백엔드에 어댑터 클래스가 **아예 없는** 증권사다.

    화면 쪽은 `alpha-desktop/src/lib/brokerSupport.ts` 의 `UNSUPPORTED_BROKER_IDS`
    가 같은 둘을 들고 있어 카드를 고를 수 없게 막는다(2026-09-06).
    ★여기에 어댑터를 추가하면 이 테스트가 먼저 깨진다★ — 그때 그 화면 목록에서도
    빼야 고객이 새 증권사를 고를 수 있다. 두 자리는 함께 움직인다.
    """

    @pytest.mark.parametrize("broker_type", ["yuanta", "kb"])
    def test_no_adapter_exists(self, broker_type):
        assert broker_type not in BROKER_MAP
        assert broker_type not in UnifiedRegistry.STOCK_BROKERS
        with pytest.raises(ValueError, match="지원하지 않는 증권사"):
            BrokerRegistry().create_adapter(broker_type)
