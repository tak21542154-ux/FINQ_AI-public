"""키 없는 모의투자 인스턴스 — 해외주식·글로벌 현물·선물 (토니 2026-10-28).

무료체험이 약속한 «키 없이 5개 자산군 모의투자» 를 지킨다:
  · `broker_type="mock"` 해외주식은 어댑터가 없어 주문이 500 이었다.
  · 글로벌 선물 모의는 `mock-order-001` 흉내가 «성공» 으로 보고됐다.
계좌는 인스턴스마다 1천만원 상당이고, 인스턴스 config.mock_state 에 영속된다.
"""
import asyncio
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.adapters.mock_broker import PaperInstanceBroker
from app.adapters.unified_registry import UnifiedRegistry, _MOCK_ADAPTER_CACHE
from app.engine.paper_fill import MarketSnapshot


@pytest.fixture(autouse=True)
def _open_market_and_fx():
    """장 시간·환율을 고정한다 — 테스트가 시각·네트워크에 흔들리지 않게."""
    sess = SimpleNamespace(is_open=True, label="정규장", schedule="24h")
    with patch("app.services.market_hours.session", return_value=sess), \
         patch("app.services.fx_rate.get_usd_krw", return_value=1400.0):
        yield


def _fill_at(price: float):
    """호가 없이 현재가 단일가로 체결되는 스냅샷 — 실제 `MarketSnapshot` 그대로."""
    return MarketSnapshot(code="X", last_price=price, source="test")


def _broker(market="us_stock", price=400.0, iid=None):
    b = PaperInstanceBroker(market, instance_id=iid)

    async def snap(code):
        return _fill_at(price)

    b._snapshot_for = snap
    return b


# ── 시드: 원화 1천만원 상당 ─────────────────────────────────────────

def test_us_stock_seed_is_ten_million_krw_in_usd():
    b = PaperInstanceBroker("us_stock")
    assert b.account.cash == pytest.approx(10_000_000 / 1400.0, abs=0.01)   # ≈ $7,142.86
    assert b.account.currency == "USD"


def test_unknown_market_raises_instead_of_falling_back_to_kr_rules():
    with pytest.raises(ValueError):
        PaperInstanceBroker("nonsense")


# ── 주식(해외) 체결 ───────────────────────────────────────────────

def test_us_stock_buy_then_sell_round_trip_fills_and_tracks_cash():
    b = _broker("us_stock", 400.0)
    r = asyncio.run(b.buy("TSLA", 2, 0.0, "시장가"))
    assert r.success and r.filled_qty == 2
    assert b.account.holdings["TSLA"].qty == 2
    assert b.account.cash < 10_000_000 / 1400.0 - 800          # 2주 ≈ $800 + 수수료
    r2 = asyncio.run(b.sell("TSLA", 2, 0.0, "시장가"))
    assert r2.success
    assert "TSLA" not in b.account.holdings


def test_us_stock_buy_rejected_when_cash_is_short_and_says_why():
    b = _broker("us_stock", 20_000.0)                       # 1주 $20,000 > 예수금 $7,142 → 0주
    r = asyncio.run(b.buy("TSLA", 1, 0.0, "시장가"))
    assert r.success is False and r.message


# ── CCXT 규약: 성공은 id, 거부는 id 없음 ──────────────────────────────

def test_futures_create_order_returns_real_id_not_the_ccxt_mock_constant():
    b = _broker("futures", 60000.0)
    res = asyncio.run(b.create_order("BTC/USDT:USDT", "buy", 0.01, None, "market"))
    assert res.get("id") and res["id"] != "mock-order-001"
    assert res["paper"] is True and res["filled"] > 0


def test_futures_rejection_has_no_id_so_callers_do_not_read_it_as_success():
    b = _broker("futures", 60000.0)
    res = asyncio.run(b.create_order("BTC/USDT:USDT", "buy", 0.00001, None, "market"))   # $0.6 < 최소 주문 $5
    assert not res.get("id") and res["success"] is False and res["message"]


def test_futures_short_is_supported():
    b = _broker("futures", 60000.0)
    res = asyncio.run(b.create_order("BTC/USDT:USDT", "sell", 0.01, None, "market"))
    assert res.get("id")


# ── 레지스트리: 키 없는 mock 이 이 어댑터로 간다 ───────────────────────

@pytest.mark.parametrize("ac", ["us_stock", "spot", "futures"])
def test_registry_routes_keyless_mock_to_paper_instance_broker(ac):
    _MOCK_ADAPTER_CACHE.clear()
    b = UnifiedRegistry.get_adapter(user_id=1, broker_type="mock", account_no="",
                                    is_mock=True, asset_class=ac, instance_id=101)
    assert isinstance(b, PaperInstanceBroker) and b.paper_market == ac


@pytest.mark.parametrize("ac", ["us_stock", "spot", "futures"])
def test_started_instance_gets_paper_broker_not_stock_mock(ac):
    """★[시작] 경로★ (2026-11-06 운영 E2E 에서 발견)

    레지스트리를 직접 부르면 맞는 어댑터가 오지만, 고객이 [시작] 을 누르면
    `RuntimeInstance._init_broker` 가 만든 어댑터가 쓰인다. 그 함수의 해외주식·현물·
    선물 갈래가 `asset_class` 를 안 넘겨 `broker_type="mock"` 이 «주식» 으로 추론됐고,
    주식용 `MockBroker` 가 붙어 주문이 `TypeError` 500 으로 전부 깨졌다
    (운영 로그: `MockBroker.buy() takes from 4 to 5 positional arguments but 6 were given`).
    """
    from app.adapters.mock_broker import MockBroker
    from app.services.instance_manager import RuntimeInstance
    _MOCK_ADAPTER_CACHE.clear()
    rt = RuntimeInstance(db_id=900 + len(ac), user_id=1, name="t", broker_type="mock", account_no="",
                         is_mock=True, api_key="", api_secret="", config={}, asset_class=ac)
    asyncio.run(rt._init_broker())
    # PaperInstanceBroker 는 MockBroker 의 하위 클래스다 — «정확히» 주식용인지 본다.
    assert type(rt.broker) is not MockBroker, f"{ac}: 주식용 MockBroker 가 붙었다"
    assert isinstance(rt.broker, PaperInstanceBroker) and rt.broker.paper_market == ac


def test_started_futures_paper_instance_can_short_through_route_signature():
    """라우트가 부르는 시그니처 그대로 — `create_order(symbol, side, qty, price, order_type)`."""
    from app.services.instance_manager import RuntimeInstance
    _MOCK_ADAPTER_CACHE.clear()
    rt = RuntimeInstance(db_id=950, user_id=1, name="t", broker_type="mock", account_no="",
                         is_mock=True, api_key="", api_secret="", config={}, asset_class="futures")
    asyncio.run(rt._init_broker())

    async def snap(code):
        return _fill_at(76_000.0)

    rt.broker._snapshot_for = snap
    res = asyncio.run(rt.broker.create_order("BTCUSDT", "sell", 0.001, 0, "market"))
    assert res.get("id") and res.get("status") != "rejected", res


def test_registry_gives_each_instance_its_own_account():
    _MOCK_ADAPTER_CACHE.clear()
    a = UnifiedRegistry.get_adapter(user_id=1, broker_type="mock", account_no="", is_mock=True,
                                    asset_class="us_stock", instance_id=201)
    b = UnifiedRegistry.get_adapter(user_id=1, broker_type="mock", account_no="", is_mock=True,
                                    asset_class="us_stock", instance_id=202)
    again = UnifiedRegistry.get_adapter(user_id=1, broker_type="mock", account_no="", is_mock=True,
                                        asset_class="us_stock", instance_id=201)
    assert a is not b and a is again


def test_real_account_types_are_not_hijacked():
    """is_mock 이어도 broker_type 이 mock 이 아니면(예: 알파카) 기존 경로 — 이 어댑터가 가로채지 않는다."""
    _MOCK_ADAPTER_CACHE.clear()
    b = UnifiedRegistry.get_adapter(user_id=1, broker_type="alpaca", account_no="x", is_mock=True,
                                    asset_class="us_stock", instance_id=301)
    assert not isinstance(b, PaperInstanceBroker)
