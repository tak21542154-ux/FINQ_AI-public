"""
CCXT 어댑터 단위 테스트 — Mock 모드 기반

CCXTAdapter의 핵심 메서드를 API 키 없이 Mock 데이터로 검증한다.
"""

import pytest
from unittest.mock import patch
from unittest.mock import patch

from app.adapters.ccxt_adapter import CCXTAdapter, MOCK_POSITIONS, MOCK_BALANCE

# ★2026-08-17 계약 변경★
#   모의 모드도 **시세는 실데이터**(거래소 공개 API, 키 불필요)를 쓴다.
#   예전에는 MOCK_TICKER 하드코딩 표를 돌려줘 갱신되지 않는 숫자가 고객 화면에
#   실시세로 보였다(§178). 상수가 사라졌으므로 테스트는 공개 시세를 **스텁**한다
#   — 테스트가 네트워크를 타면 장 상황에 따라 결과가 흔들린다.
_STUB_TICKERS = {
    "BTC/USDT:USDT": {"symbol": "BTC/USDT:USDT", "last": 65000.0, "high": 66000.0,
                      "low": 64000.0, "markPrice": 65000.0, "fundingRate": 0.0001},
    "ETH/USDT:USDT": {"symbol": "ETH/USDT:USDT", "last": 3200.0, "high": 3300.0,
                      "low": 3100.0, "markPrice": 3200.0, "fundingRate": 0.00008},
}


@pytest.fixture(autouse=True)
def _stub_public_market():
    """공개 시세/호가를 고정값으로 대체 — 네트워크 없이 결정적으로 검증."""
    async def _ticker(exchange_id, symbol, default_type="future"):
        return _STUB_TICKERS.get(symbol)

    async def _tickers(exchange_id, symbols=None, default_type="future"):
        if symbols:
            return {s: _STUB_TICKERS[s] for s in symbols if s in _STUB_TICKERS}
        return dict(_STUB_TICKERS)

    async def _book(exchange_id, symbol, limit=20, default_type="future"):
        px = (_STUB_TICKERS.get(symbol) or {}).get("last")
        if px is None:
            return None
        return {
            "symbol": symbol,
            "asks": [[px + i, 1.0] for i in range(1, limit + 1)],
            "bids": [[px - i, 1.0] for i in range(1, limit + 1)],
            "timestamp": None,
        }

    with patch("app.adapters.ccxt_adapter.public_ticker", _ticker),          patch("app.adapters.ccxt_adapter.public_tickers", _tickers),          patch("app.adapters.ccxt_adapter.public_orderbook", _book):
        yield


# ══════════════════════════════════════════════════════════════════════════════
# Fixtures
# ══════════════════════════════════════════════════════════════════════════════

@pytest.fixture
def adapter():
    """API 키 없이 Mock 모드로 초기화된 CCXTAdapter"""
    return CCXTAdapter(exchange_id="tapbit")  # no api_key → _mock=True


# ══════════════════════════════════════════════════════════════════════════════
# 초기화
# ══════════════════════════════════════════════════════════════════════════════

class TestCCXTAdapterInit:

    def test_mock_mode_without_api_key(self, adapter):
        """API 키 없으면 Mock 모드로 초기화"""
        assert adapter._mock is True
        assert adapter.exchange_id == "tapbit"

    def test_supported_exchanges(self, adapter):
        """지원 거래소 목록 확인"""
        assert "tapbit" in adapter.SUPPORTED_EXCHANGES
        assert "bybit" in adapter.SUPPORTED_EXCHANGES
        assert "binance" in adapter.SUPPORTED_EXCHANGES
        assert "okx" in adapter.SUPPORTED_EXCHANGES

    def test_default_exchange_is_tapbit(self):
        """기본 거래소는 탭비트"""
        a = CCXTAdapter()
        assert a.exchange_id == "tapbit"


# ══════════════════════════════════════════════════════════════════════════════
# 잔고
# ══════════════════════════════════════════════════════════════════════════════

class TestGetBalance:

    @pytest.mark.asyncio
    async def test_balance_structure(self, adapter):
        """Mock 잔고 반환 구조 확인"""
        balance = await adapter.get_balance()
        assert "USDT" in balance
        assert "free" in balance["USDT"]
        assert "total" in balance["USDT"]
        assert balance["USDT"]["total"] == 5000.0

    @pytest.mark.asyncio
    async def test_balance_free_plus_used_equals_total(self, adapter):
        """free + used == total"""
        b = await adapter.get_balance()
        usdt = b["USDT"]
        assert usdt["free"] + usdt["used"] == pytest.approx(usdt["total"])


# ══════════════════════════════════════════════════════════════════════════════
# 시세
# ══════════════════════════════════════════════════════════════════════════════

class TestGetTicker:

    @pytest.mark.asyncio
    async def test_btc_ticker(self, adapter):
        """BTC/USDT:USDT 시세 조회"""
        ticker = await adapter.get_ticker("BTC/USDT:USDT")
        assert ticker["symbol"] == "BTC/USDT:USDT"
        assert ticker["last"] > 0
        assert ticker["high"] >= ticker["low"]

    @pytest.mark.asyncio
    async def test_eth_ticker(self, adapter):
        """ETH 시세 조회"""
        ticker = await adapter.get_ticker("ETH/USDT:USDT")
        assert ticker["last"] > 0
        assert "markPrice" in ticker
        assert "fundingRate" in ticker

    @pytest.mark.asyncio
    async def test_unknown_symbol_raises_instead_of_fabricating(self, adapter):
        """★계약 변경★ 모르는 심볼에 **다른 종목 시세를 돌려주지 않는다.**

        예전에는 `list(MOCK_TICKER.values())[0]` 로 **BTC 시세를 XRP 시세인 척**
        반환했다. 없으면 없다고 해야 한다(§178).
        """
        with pytest.raises(RuntimeError):
            await adapter.get_ticker("UNKNOWN/USDT:USDT")

    @pytest.mark.asyncio
    async def test_get_tickers_all(self, adapter):
        """전체 시세 조회"""
        tickers = await adapter.get_tickers()
        assert len(tickers) == len(_STUB_TICKERS)
        assert "BTC/USDT:USDT" in tickers

    @pytest.mark.asyncio
    async def test_get_tickers_subset(self, adapter):
        """선택 심볼만 조회"""
        symbols = ["BTC/USDT:USDT", "ETH/USDT:USDT"]
        tickers = await adapter.get_tickers(symbols)
        assert set(tickers.keys()) == set(symbols)

    @pytest.mark.asyncio
    async def test_get_tickers_unknown_symbols_filtered(self, adapter):
        """리스트에 미지원 심볼이 있으면 필터링되어 known 심볼만 반환"""
        symbols = ["BTC/USDT:USDT", "UNKNOWN/USDT:USDT", "ETH/USDT:USDT"]
        tickers = await adapter.get_tickers(symbols)
        assert "BTC/USDT:USDT" in tickers
        assert "ETH/USDT:USDT" in tickers
        assert "UNKNOWN/USDT:USDT" not in tickers
        assert len(tickers) == 2


# ══════════════════════════════════════════════════════════════════════════════
# 호가창
# ══════════════════════════════════════════════════════════════════════════════

class TestGetOrderbook:

    @pytest.mark.asyncio
    async def test_orderbook_structure(self, adapter):
        """호가창 구조 확인"""
        ob = await adapter.get_orderbook("BTC/USDT:USDT", limit=5)
        assert "asks" in ob
        assert "bids" in ob
        assert "symbol" in ob
        assert len(ob["asks"]) == 5
        assert len(ob["bids"]) == 5

    @pytest.mark.asyncio
    async def test_ask_higher_than_bid(self, adapter):
        """최우선 매도호가 > 최우선 매수호가"""
        ob = await adapter.get_orderbook("BTC/USDT:USDT", limit=3)
        best_ask = ob["asks"][0][0]
        best_bid = ob["bids"][0][0]
        assert best_ask > best_bid


# ══════════════════════════════════════════════════════════════════════════════
# 주문
# ══════════════════════════════════════════════════════════════════════════════

class TestCreateOrder:

    @pytest.mark.asyncio
    async def test_create_limit_order(self, adapter):
        """지정가 주문 생성"""
        order = await adapter.create_order("BTC/USDT:USDT", "buy", 0.01, price=65000.0)
        assert order["id"] == "mock-order-001"
        assert order["symbol"] == "BTC/USDT:USDT"
        assert order["side"] == "buy"
        assert order["mock"] is True

    @pytest.mark.asyncio
    async def test_create_market_order(self, adapter):
        """시장가 주문 생성"""
        order = await adapter.create_order("ETH/USDT:USDT", "sell", 0.1, order_type="market")
        assert order["status"] == "open"
        assert order["type"] == "market"

    @pytest.mark.asyncio
    async def test_cancel_order(self, adapter):
        """주문 취소"""
        result = await adapter.cancel_order("mock-order-001", "BTC/USDT:USDT")
        assert result["status"] == "canceled"
        assert result["id"] == "mock-order-001"


# ══════════════════════════════════════════════════════════════════════════════
# 선물 전용
# ══════════════════════════════════════════════════════════════════════════════

class TestFuturesFeatures:

    @pytest.mark.asyncio
    async def test_get_positions_starts_empty(self, adapter):
        """★계약 변경★ 모의 계좌는 **포지션 없이** 시작한다.

        예전에는 MOCK_POSITIONS 에 "BTC 롱 0.01계약, 평가손익 +$14.32" 가 박혀
        있어서, 사용자가 **연 적도 없는 포지션이 수익 중인 것처럼** 보였다.
        (구 MockBroker 의 "무엇을 사든 항상 +2%" 와 같은 계열 · §178)
        포지션은 사용자가 실제로 진입했을 때만 생겨야 한다.
        """
        positions = await adapter.get_positions()
        assert positions == [], "열지도 않은 포지션이 표시된다"

    @pytest.mark.asyncio
    async def test_position_fields_when_present(self, adapter):
        """포지션이 있을 때의 필드 계약(구조)은 유지한다.

        지금은 초기 포지션이 비어 있으므로, 구조 검증은 값이 들어온 경우에만 한다.
        (빈 목록을 '포지션이 있다'고 우기지 않는다.)
        """
        positions = await adapter.get_positions()
        for pos in positions:
            assert "symbol" in pos and "side" in pos
            assert "unrealizedPnl" in pos and "leverage" in pos
            if pos.get("liquidationPrice") and pos["side"] == "long":
                assert pos["liquidationPrice"] < pos["entryPrice"]

    @pytest.mark.asyncio
    async def test_set_leverage(self, adapter):
        """레버리지 설정"""
        result = await adapter.set_leverage("BTC/USDT:USDT", 10)
        assert result["leverage"] == 10
        assert result["symbol"] == "BTC/USDT:USDT"
        assert result["mock"] is True

    @pytest.mark.asyncio
    async def test_set_leverage_max(self, adapter):
        """최대 레버리지 100x 설정 가능"""
        result = await adapter.set_leverage("BTC/USDT:USDT", 100)
        assert result["leverage"] == 100

    @pytest.mark.asyncio
    async def test_get_funding_rate(self, adapter):
        """펀딩비 조회"""
        result = await adapter.get_funding_rate("BTC/USDT:USDT")
        assert "fundingRate" in result
        assert result["symbol"] == "BTC/USDT:USDT"
        assert isinstance(result["fundingRate"], float)

    @pytest.mark.asyncio
    async def test_close_position_mock(self, adapter):
        """포지션 청산 Mock"""
        result = await adapter.close_position("BTC/USDT:USDT", "long")
        assert result["symbol"] == "BTC/USDT:USDT"
        assert result["status"] == "closed"
        assert result["mock"] is True

    @pytest.mark.asyncio
    async def test_close_position_short_mock(self, adapter):
        """숏 포지션 청산 Mock"""
        result = await adapter.close_position("BTC/USDT:USDT", "short")
        assert result["symbol"] == "BTC/USDT:USDT"
        assert result["status"] == "closed"
        assert result["mock"] is True
        assert result["side"] == "short"

    @pytest.mark.asyncio
    async def test_close_position_uppercase_long(self, adapter):
        """대문자 'LONG'도 정상 처리"""
        result = await adapter.close_position("BTC/USDT:USDT", "LONG")
        assert result["status"] == "closed"

    @pytest.mark.asyncio
    async def test_close_position_mixed_case_short(self, adapter):
        """혼합형 'ShOrT'도 정상 처리"""
        result = await adapter.close_position("BTC/USDT:USDT", "ShOrT")
        assert result["status"] == "closed"

    @pytest.mark.asyncio
    async def test_close_position_zero_contracts(self, adapter):
        """contracts가 0인 포지션은 'no open position' 처리"""
        adapter._mock = False
        with patch.object(adapter, 'get_positions', return_value=[{"symbol": "BTC/USDT:USDT", "contracts": 0, "side": "long"}]):
            result = await adapter.close_position("BTC/USDT:USDT", "long")
        assert result["symbol"] == "BTC/USDT:USDT"
        assert result.get("message") == "no open position"

    @pytest.mark.asyncio
    async def test_close_position_no_open_position(self, adapter):
        """오픈 포지션이 없을 때 'no open position' 메시지"""
        # mock 모드가 아닌 상태로 강제하고, get_positions를 빈 리스트로 패치
        adapter._mock = False
        with patch.object(adapter, 'get_positions', return_value=[]):
            result = await adapter.close_position("BTC/USDT:USDT", "long")
        assert result["symbol"] == "BTC/USDT:USDT"
        assert result["message"] == "no open position"

    @pytest.mark.asyncio
    async def test_get_mark_price(self, adapter):
        """마크가 조회"""
        result = await adapter.get_mark_price("BTC/USDT:USDT")
        assert result["symbol"] == "BTC/USDT:USDT"
        assert result["markPrice"] > 0
        assert result["indexPrice"] > 0

    @pytest.mark.asyncio
    async def test_mark_price_close_to_index_price(self, adapter):
        """마크가와 인덱스가 차이가 크지 않아야 함 (5% 이내)"""
        result = await adapter.get_mark_price("BTC/USDT:USDT")
        diff_pct = abs(result["markPrice"] - result["indexPrice"]) / result["indexPrice"]
        assert diff_pct < 0.05  # 5% 이내

    @pytest.mark.asyncio
    async def test_close(self, adapter):
        """close() 는 예외 없이 완료"""
        await adapter.close()  # mock 모드에서 exchange=None이므로 pass

    @pytest.mark.asyncio
    async def test_short_position_liquidation_price(self, adapter):
        """숏 포지션: 청산가 > 진입가"""
        positions = await adapter.get_positions()
        for pos in positions:
            if pos["side"] == "short":
                assert pos["liquidationPrice"] > pos["entryPrice"]

    @pytest.mark.asyncio
    async def test_position_unrealized_pnl_type(self, adapter):
        """unrealizedPnl 은 float"""
        positions = await adapter.get_positions()
        for pos in positions:
            assert isinstance(pos["unrealizedPnl"], (int, float))

    @pytest.mark.asyncio
    async def test_position_leverage_positive(self, adapter):
        """레버리지는 1 이상"""
        positions = await adapter.get_positions()
        for pos in positions:
            assert pos["leverage"] >= 1


# ══════════════════════════════════════════════════════════════════════════════
# 거래소별 초기화
# ══════════════════════════════════════════════════════════════════════════════

class TestExchangeVariants:

    def test_bybit_mock_mode(self):
        """바이비트 Mock 초기화"""
        a = CCXTAdapter(exchange_id="bybit")
        assert a._mock is True
        assert a.exchange_id == "bybit"

    def test_okx_mock_mode(self):
        """OKX Mock 초기화"""
        a = CCXTAdapter(exchange_id="okx")
        assert a._mock is True

    def test_binance_mock_mode(self):
        """바이낸스 Mock 초기화"""
        a = CCXTAdapter(exchange_id="binance")
        assert a._mock is True

    @pytest.mark.asyncio
    async def test_balance_multiple_adapters(self):
        """여러 거래소 어댑터 동시 Mock 잔고"""
        adapters = [CCXTAdapter(exchange_id=ex) for ex in ["tapbit", "bybit", "okx"]]
        for a in adapters:
            bal = await a.get_balance()
            assert "USDT" in bal
            assert bal["USDT"]["total"] > 0


# ══════════════════════════════════════════════════════════════════════════════
# 호가창 상세
# ══════════════════════════════════════════════════════════════════════════════

class TestOrderbookDetail:

    @pytest.mark.asyncio
    async def test_orderbook_price_sorted_asks(self, adapter):
        """매도호가 오름차순 정렬"""
        ob = await adapter.get_orderbook("BTC/USDT:USDT", limit=5)
        asks = [row[0] for row in ob["asks"]]
        assert asks == sorted(asks)

    @pytest.mark.asyncio
    async def test_orderbook_price_sorted_bids(self, adapter):
        """매수호가 내림차순 정렬"""
        ob = await adapter.get_orderbook("BTC/USDT:USDT", limit=5)
        bids = [row[0] for row in ob["bids"]]
        assert bids == sorted(bids, reverse=True)

    @pytest.mark.asyncio
    async def test_orderbook_size_positive(self, adapter):
        """호가 수량은 0보다 커야 함"""
        ob = await adapter.get_orderbook("ETH/USDT:USDT", limit=3)
        for row in ob["asks"] + ob["bids"]:
            assert row[1] > 0  # size > 0

    @pytest.mark.asyncio
    async def test_orderbook_unknown_symbol_is_empty_with_reason(self, adapter):
        """★계약 변경★ 호가를 못 받으면 **빈 호가 + 사유**.

        예전에는 "기본 가격 50000" 을 가정해 호가창을 그려냈다. 존재하지도 않는
        가격대의 호가가 화면에 실호가처럼 보였다(§178).
        """
        ob = await adapter.get_orderbook("UNKNOWN/USDT:USDT", limit=5)
        assert ob["symbol"] == "UNKNOWN/USDT:USDT"
        assert ob["asks"] == [] and ob["bids"] == []
        assert ob.get("available") is False
        assert ob.get("reason")
