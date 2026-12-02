"""모의투자 인스턴스끼리 계좌가 섞이지 않는가 (2026-09-07).

★왜 이 테스트가 있는가 — 실측으로 확인한 결함★
계좌 추가 화면이 계좌번호를 받지 않아(회장님 지시로 입력칸 제거) 인스턴스는
`account_no=""` 로 만들어진다(`routes/instances.py` InstanceCreate 주석).
그런데 모의 어댑터 캐시 키는 (user_id, broker_type, account_no) 셋뿐이었다.
→ 같은 고객이 같은 증권사로 만든 모의투자 인스턴스 **둘의 키가 글자 하나까지
같아**, 하나뿐인 MockBroker 를 나눠 썼다. 한쪽에서 산 종목과 쓴 예수금이 다른
쪽 잔고에 그대로 나타나, 두 전략을 따로 시험할 수 없었다.

여기서 못박는 것은 셋이다:
  ① 인스턴스가 다르면 어댑터도 다르다(계좌가 안 섞인다).
  ② 인스턴스가 같으면 어댑터도 같다 — 인스턴스 런타임과 예약매매 엔진이 **같은
     계좌**를 봐야 한다(갈리면 매수는 매번 새 예수금으로 되고 보유는 안 쌓인다).
  ③ 인스턴스를 모르는 호출자의 동작은 종전 그대로다(없는 번호를 지어내지 않는다).
"""
import asyncio

import pytest

from app.adapters import unified_registry as reg
from app.adapters.unified_registry import UnifiedRegistry


@pytest.fixture(autouse=True)
def _clear_cache():
    reg._MOCK_ADAPTER_CACHE.clear()
    yield
    reg._MOCK_ADAPTER_CACHE.clear()


def _mock_adapter(instance_id=None, user_id=7, broker_type="mock"):
    return asyncio.run(UnifiedRegistry.get_adapter_async(
        user_id=user_id, broker_type=broker_type, account_no="", is_mock=True,
        instance_id=instance_id,
    ))


class TestMockAdapterIsolation:
    def test_다른_인스턴스는_다른_계좌를_받는다(self):
        a = _mock_adapter(instance_id=11)
        b = _mock_adapter(instance_id=12)
        assert a is not b

    def test_같은_인스턴스는_같은_계좌다(self):
        # ★이것이 깨지면 매수는 매번 새 예수금으로 되고 보유는 안 쌓인다★
        assert _mock_adapter(instance_id=11) is _mock_adapter(instance_id=11)

    def test_한쪽_체결이_다른_쪽_잔고에_안_번진다(self):
        a = _mock_adapter(instance_id=11)
        b = _mock_adapter(instance_id=12)
        before = b.account.cash
        a.account.cash -= 1_000_000
        assert b.account.cash == before

    def test_사용자가_다르면_당연히_다르다(self):
        assert _mock_adapter(instance_id=11, user_id=7) is not _mock_adapter(instance_id=11, user_id=8)

    def test_인스턴스를_모르는_호출자는_종전과_같다(self):
        # ★계약을 조용히 바꾸지 않았다★ 번호를 안 넘기는 옛 호출자끼리는 여전히
        #   한 어댑터를 공유한다(없는 번호를 지어내 갈라 놓지 않는다).
        assert _mock_adapter() is _mock_adapter()

    def test_번호를_넘긴_것과_안_넘긴_것은_섞이지_않는다(self):
        assert _mock_adapter(instance_id=11) is not _mock_adapter()


class TestSyncPath:
    """동기 경로(`get_adapter`)도 같은 규칙이다 — 잔고 조회 라우트가 이 길을 쓴다."""

    def test_다른_인스턴스는_다른_계좌를_받는다(self):
        a = UnifiedRegistry.get_adapter(user_id=7, broker_type="mock", account_no="",
                                        is_mock=True, instance_id=11)
        b = UnifiedRegistry.get_adapter(user_id=7, broker_type="mock", account_no="",
                                        is_mock=True, instance_id=12)
        assert a is not b
        assert a is UnifiedRegistry.get_adapter(user_id=7, broker_type="mock",
                                                account_no="", is_mock=True, instance_id=11)

    def test_동기와_비동기가_같은_계좌를_가리킨다(self):
        # 라우트(동기)와 엔진(비동기)이 같은 인스턴스를 물으면 같은 계좌여야 한다.
        a = UnifiedRegistry.get_adapter(user_id=7, broker_type="mock", account_no="",
                                        is_mock=True, instance_id=11)
        assert a is _mock_adapter(instance_id=11)


class TestCacheKey:
    def test_키에_인스턴스_번호가_들어간다(self):
        assert reg._mock_cache_key(7, "MOCK", "", 11) != reg._mock_cache_key(7, "MOCK", "", 12)

    def test_번호가_없으면_0이다(self):
        # 종전 호출자의 키가 회차마다 달라지지 않는다(값을 지어내지 않는다).
        assert reg._mock_cache_key(7, "mock", "") == (7, "mock", "", 0)
