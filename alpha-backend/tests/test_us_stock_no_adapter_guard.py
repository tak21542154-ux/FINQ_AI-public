"""해외주식 — 어댑터 없는 증권사로 고객 키가 새어 나가지 않는지 (2026-09-10).

★무엇이 문제였나★
`US_STOCK_BROKERS` 에는 ibkr·schwab·tdameritrade 가 있는데 `app/adapters/` 에
그 셋의 어댑터 파일은 0건이다. 그런데 `UnifiedRegistry` 의 us_stock 분기는
`kis_us` 만 갈라내고 **나머지 전부를 AlpacaBroker 로** 떨어뜨렸다.
→ `broker_type="ibkr"` 로 계좌를 만들면 고객이 넣은 IBKR 앱키·시크릿이
   Alpaca API 로 나갔다. PC·폰 목록에는 셋 다 없지만
   `POST /api/instances` 는 broker_type 을 검사 없이 받으므로 경로가 열려 있었다.

이 파일은 그 경로가 다시 열리면 깨진다.
"""
import os
import sys
import uuid

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.adapters.unified_registry import UnifiedRegistry  # noqa: E402

client = TestClient(main.app)

NO_ADAPTER = ["ibkr", "schwab", "tdameritrade"]


# ── 표 자체 ────────────────────────────────────────────────────────────────

def test_no_adapter_set_is_subset_of_us_stock_brokers():
    """어댑터 없음 표는 해외주식 표의 부분집합이어야 한다(오타 방지)."""
    assert UnifiedRegistry.US_STOCK_NO_ADAPTER <= UnifiedRegistry.US_STOCK_BROKERS


def test_no_adapter_brokers_really_have_no_adapter_file():
    """★근거를 코드로 못박는다★ 어댑터 파일이 생기면 이 테스트가 깨지고,
    그때 US_STOCK_NO_ADAPTER 에서 빼면 된다."""
    adapters_dir = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app", "adapters"
    )
    files = set(os.listdir(adapters_dir))
    for bt in UnifiedRegistry.US_STOCK_NO_ADAPTER:
        assert f"{bt}_broker.py" not in files, (
            f"{bt} 어댑터가 생겼다 — US_STOCK_NO_ADAPTER 에서 빼라"
        )


# ── sync 라우팅 ────────────────────────────────────────────────────────────

@pytest.mark.parametrize("bt", NO_ADAPTER)
@pytest.mark.parametrize("is_mock", [True, False])
def test_sync_adapter_is_none_not_alpaca(bt, is_mock):
    """어댑터 없는 해외주식 → None. Alpaca 로 대체되면 안 된다."""
    adapter = UnifiedRegistry.get_adapter(
        user_id=1, broker_type=bt, account_no="x", is_mock=is_mock,
        api_key="CUSTOMER_KEY", api_secret="CUSTOMER_SECRET",
    )
    assert adapter is None, f"{bt} 가 {type(adapter).__name__} 로 떨어졌다"


def test_sync_unknown_id_with_explicit_us_stock_is_none():
    """asset_class 를 직접 'us_stock' 으로 줘도 모르는 id 는 거절한다."""
    adapter = UnifiedRegistry.get_adapter(
        user_id=1, broker_type="whatever", account_no="x", is_mock=False,
        api_key="CUSTOMER_KEY", api_secret="CUSTOMER_SECRET",
        asset_class="us_stock",
    )
    assert adapter is None


# ── async 라우팅 ───────────────────────────────────────────────────────────

@pytest.mark.asyncio
@pytest.mark.parametrize("bt", NO_ADAPTER)
async def test_async_adapter_is_none_not_alpaca(bt):
    adapter = await UnifiedRegistry.get_adapter_async(
        user_id=1, broker_type=bt, account_no="x", is_mock=True,
        api_key="CUSTOMER_KEY", api_secret="CUSTOMER_SECRET",
    )
    assert adapter is None, f"{bt} 가 {type(adapter).__name__} 로 떨어졌다"


@pytest.mark.asyncio
async def test_async_unknown_id_with_explicit_us_stock_is_none():
    adapter = await UnifiedRegistry.get_adapter_async(
        user_id=1, broker_type="whatever", account_no="x", is_mock=True,
        api_key="CUSTOMER_KEY", api_secret="CUSTOMER_SECRET",
        asset_class="us_stock",
    )
    assert adapter is None


# ── 회귀 — 되던 것은 그대로 돼야 한다 ──────────────────────────────────────

def test_alpaca_still_routes():
    adapter = UnifiedRegistry.get_adapter(
        user_id=1, broker_type="alpaca", account_no="alpaca", is_mock=True,
        api_key="", api_secret="",
    )
    assert adapter is not None
    assert type(adapter).__name__ == "AlpacaBroker"


def test_kis_us_still_routes():
    adapter = UnifiedRegistry.get_adapter(
        user_id=1, broker_type="kis_us", account_no="123", is_mock=True,
        api_key="", api_secret="",
    )
    assert adapter is not None
    assert type(adapter).__name__ == "KisOverseasBroker"


# ── 계좌 생성 자체를 막는다 ────────────────────────────────────────────────

@pytest.mark.parametrize("bt", NO_ADAPTER)
def test_create_instance_rejects_no_adapter_broker(bt):
    """고객이 앱키를 넣기 전에 이유를 밝히고 거절한다."""
    res = client.post("/api/instances", json={
        "name": f"guard-{uuid.uuid4().hex[:6]}",
        "broker_type": bt,
        "account_no": f"acc-{uuid.uuid4().hex[:8]}",
        "api_key": "CUSTOMER_KEY",
        "api_secret": "CUSTOMER_SECRET",
        "is_mock": True,
    })
    assert res.status_code == 400, res.text
    detail = res.json().get("detail", "")
    assert "연동" in detail
    # ★고객이 고른 그 이름으로 거절한다 (2026-10-01)★ 종전에는 `bt in detail`
    #   이었다 — 「'tdameritrade' 는 …」 대신 「TD Ameritrade 계좌는 …」.
    from app.services.order_adapter_reason import broker_display_name
    assert broker_display_name(bt) in detail
