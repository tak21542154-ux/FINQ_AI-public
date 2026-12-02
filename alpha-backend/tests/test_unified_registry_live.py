"""UnifiedRegistry 실전(openapi) 어댑터 생성 회귀.

★2026-09-07 출시 당일 실측으로 드러난 것★
`get_adapter_async` 안에서 `from ... import broker_registry` 를 **함수 본문에**
다시 적어 두는 바람에, 파이썬이 그 이름을 함수 전체의 지역 변수로 승격시켰다.
그래서 그 import 를 지나가지 않는 **실전 분기**(is_mock=False)가 마지막 줄에서
`cannot access local variable 'broker_registry'` 로 죽었다 —
한투 실전 인스턴스는 어댑터 생성 자체가 전면 불가였고, 고객은 "주문이 안 나간다"
만 겪는다. 모의(is_mock=True)만 지나가는 경로라 테스트로도 안 잡혔다.
"""
import inspect

import pytest

from app.adapters import unified_registry as ur


class TestBrokerRegistryScope:
    def test_no_function_level_reimport_shadowing(self):
        """함수 본문에서 broker_registry 를 다시 import 하지 않는다."""
        src = inspect.getsource(ur.UnifiedRegistry.get_adapter_async)
        assert "import broker_registry" not in src, (
            "함수 안에서 broker_registry 를 다시 import 하면 그 이름이 지역 변수가 되어 "
            "실전(is_mock=False) 경로가 UnboundLocalError 로 죽는다"
        )

    @pytest.mark.asyncio
    async def test_live_branch_does_not_raise_unbound_local(self):
        """실전 분기가 UnboundLocalError 없이 끝까지 간다(자격증명 없으면 None 반환)."""
        # api_key/secret 을 비우면 '자격증명 누락' 로 None 을 돌려주는 지점까지 간다.
        # 그 지점에 닿는다는 것 자체가 스코프 오류가 없다는 뜻이다.
        result = await ur.UnifiedRegistry.get_adapter_async(
            user_id=0, broker_type="hantu", account_no="0000000000",
            is_mock=False, api_key=None, api_secret=None, asset_class="stock",
        )
        assert result is None
