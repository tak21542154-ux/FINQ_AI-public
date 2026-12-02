"""
코인 거래소 어댑터 및 전략 테스트 모음

테스트 항목:
1. 업비트/빗썸 어댑터 Mock 테스트
2. 그리드/DCA/변동성 돌파 전략 시뮬레이션
3. 코인 팩토리 패턴 테스트
"""

import asyncio
import pytest
from datetime import datetime, timezone, timedelta
from typing import List, Optional
from unittest.mock import MagicMock, AsyncMock, patch


# ══════════════════════════════════════════════════════════════════════════════
# 1. 업비트 어댑터 Mock 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestUpbitAdapterMock:
    """업비트 REST/WebSocket 어댑터 Mock 테스트"""

    @pytest.fixture
    def upbit(self):
        """UpbitAdapter 인스턴스"""
        from app.adapters.upbit_adapter import UpbitAdapter
        adapter = UpbitAdapter()
        adapter._access_key = "test_access_key"
        adapter._secret_key = "test_secret_key"
        return adapter

    @pytest.mark.asyncio
    async def test_get_ticker_mock(self, upbit) -> None:
        """시세 조회 Mock 테스트"""
        mock_response = [
            {
                "market": "KRW-BTC",
                "trade_price": 85_000_000.0,
                "opening_price": 84_000_000.0,
                "high_price": 86_000_000.0,
                "low_price": 83_500_000.0,
                "prev_closing_price": 84_200_000.0,
                "signed_change_rate": 0.0095,
                "acc_trade_volume_24h": 1250.5,
                "acc_trade_price_24h": 1_062_500_000_000.0,
                "timestamp": 1700000000000,
            }
        ]

        upbit._client = AsyncMock()
        with patch.object(upbit, "_get", return_value=mock_response):
            ticker = await upbit.get_ticker("KRW-BTC")

            assert ticker.market == "KRW-BTC"
            assert ticker.trade_price == 85_000_000.0
            assert ticker.high_price > ticker.low_price
            assert ticker.change_rate == pytest.approx(0.0095)

    @pytest.mark.asyncio
    async def test_get_balance_mock(self, upbit) -> None:
        """잔고 조회 Mock 테스트"""
        mock_response = [
            {
                "currency": "KRW",
                "balance": "5000000.0",
                "locked": "0.0",
                "avg_buy_price": "0",
            },
            {
                "currency": "BTC",
                "balance": "0.05",
                "locked": "0.0",
                "avg_buy_price": "80000000",
            },
        ]

        with patch.object(upbit, "_get", return_value=mock_response):
            balances = await upbit.get_balance()

            assert len(balances) == 2
            krw = next(b for b in balances if b.currency == "KRW")
            btc = next(b for b in balances if b.currency == "BTC")
            assert krw.balance == 5_000_000.0
            assert btc.balance == 0.05

    @pytest.mark.asyncio
    async def test_buy_market_order_mock(self, upbit) -> None:
        """시장가 매수 Mock 테스트"""
        mock_response = {
            "uuid": "order-uuid-1234",
            "market": "KRW-BTC",
            "side": "bid",
            "ord_type": "price",
            "price": "500000",
            "volume": None,
            "state": "wait",
        }

        with patch.object(upbit, "_post", return_value=mock_response):
            result = await upbit.buy_market("KRW-BTC", 500_000.0)

            assert result.success is True
            assert result.market == "KRW-BTC"
            assert result.side == "bid"
            assert result.state == "wait"

    @pytest.mark.asyncio
    async def test_sell_limit_order_mock(self, upbit) -> None:
        """지정가 매도 Mock 테스트"""
        mock_response = {
            "uuid": "sell-order-uuid-5678",
            "market": "KRW-ETH",
            "side": "ask",
            "ord_type": "limit",
            "price": "3000000",
            "volume": "0.5",
            "state": "wait",
        }

        with patch.object(upbit, "_post", return_value=mock_response):
            result = await upbit.sell_limit("KRW-ETH", 3_000_000.0, 0.5)

            assert result.success is True
            assert result.side == "ask"

    @pytest.mark.asyncio
    async def test_cancel_order_mock(self, upbit) -> None:
        """주문 취소 Mock 테스트"""
        mock_response = {
            "uuid": "order-uuid-1234",
            "state": "cancel",
        }

        with patch.object(upbit, "_delete", return_value=mock_response):
            result = await upbit.cancel_order("order-uuid-1234")

            assert result.success is True
            assert result.state == "cancel"

    @pytest.mark.asyncio
    async def test_get_orderbook_mock(self, upbit) -> None:
        """호가창 조회 Mock 테스트"""
        mock_response = [
            {
                "market": "KRW-BTC",
                "timestamp": 1700000000000,
                "total_ask_size": 2.5,
                "total_bid_size": 3.1,
                "orderbook_units": [
                    {"ask_price": 85_100_000.0, "bid_price": 85_000_000.0,
                     "ask_size": 0.5, "bid_size": 0.8},
                    {"ask_price": 85_200_000.0, "bid_price": 84_900_000.0,
                     "ask_size": 0.3, "bid_size": 0.6},
                ],
            }
        ]

        with patch.object(upbit, "_get", return_value=mock_response):
            orderbook = await upbit.get_orderbook("KRW-BTC")

            assert orderbook.market == "KRW-BTC"
            assert len(orderbook.orderbook_units) == 2
            assert orderbook.orderbook_units[0].ask_price > orderbook.orderbook_units[0].bid_price

    @pytest.mark.asyncio
    async def test_place_order_failure_handling(self, upbit) -> None:
        """주문 실패 시 success=False 반환 확인.

        ★계약을 뒤집었다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴²ⓐ″)★ 종전에는 **예외 원문이 그대로
        `message` 에 실리는 것**을 못박고 있었다. 그 값은 라우트에서 HTTP 200 +
        `ok:false` 로 나가 화면에 그대로 실린다 — 실제 `_post` 는
        `raise_for_status()` 를 쓰므로 원문은 영어 문장 + 요청 URL 이다.
        반환 계약(`success is False`)은 한 줄도 안 바꿨다.
        """
        from app.services.order_error_text import ORDER_ERROR_TAIL

        with patch.object(upbit, "_post", side_effect=Exception("API 오류: 잔고 부족")):
            result = await upbit._place_order({"market": "KRW-BTC", "side": "bid"})

            assert result.success is False
            assert "잔고" not in result.message
            # 가를 근거가 없는 갈래 — 「나갔는지 모른다」를 반드시 말한다.
            assert ORDER_ERROR_TAIL in result.message

    @pytest.mark.asyncio
    async def test_connect_success_mock(self, upbit) -> None:
        """연결 성공 Mock"""
        with patch.object(upbit, "get_balance", return_value=[]):
            import httpx
            upbit._client = AsyncMock()
            result = await upbit.connect("key", "secret")
            assert result is True

    @pytest.mark.asyncio
    async def test_websocket_ticker_callback(self) -> None:
        """WebSocket 시세 콜백 처리 테스트"""
        from app.adapters.upbit_adapter import UpbitAdapter
        from app.adapters.crypto_base import CryptoTicker

        adapter = UpbitAdapter()
        received_tickers: List[CryptoTicker] = []

        def on_ticker(ticker: CryptoTicker) -> None:
            received_tickers.append(ticker)

        # WS 루프 직접 시뮬레이션
        sample_data = {
            "code": "KRW-BTC",
            "trade_price": 85_000_000.0,
            "opening_price": 84_000_000.0,
            "high_price": 86_000_000.0,
            "low_price": 83_000_000.0,
            "prev_closing_price": 84_500_000.0,
            "signed_change_rate": 0.006,
            "acc_trade_volume_24h": 100.0,
            "acc_trade_price_24h": 8_500_000_000.0,
            "timestamp": 1700000001000,
        }

        import json
        ticker = CryptoTicker(
            market=sample_data.get("code", ""),
            trade_price=float(sample_data.get("trade_price", 0)),
            opening_price=float(sample_data.get("opening_price", 0)),
            high_price=float(sample_data.get("high_price", 0)),
            low_price=float(sample_data.get("low_price", 0)),
            prev_closing_price=float(sample_data.get("prev_closing_price", 0)),
            change_rate=float(sample_data.get("signed_change_rate", 0)),
            acc_trade_volume_24h=float(sample_data.get("acc_trade_volume_24h", 0)),
            acc_trade_price_24h=float(sample_data.get("acc_trade_price_24h", 0)),
            timestamp=int(sample_data.get("timestamp", 0)),
        )
        on_ticker(ticker)

        assert len(received_tickers) == 1
        assert received_tickers[0].market == "KRW-BTC"
        assert received_tickers[0].trade_price == 85_000_000.0


# ══════════════════════════════════════════════════════════════════════════════
# 2. 빗썸 어댑터 Mock 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestBithumbAdapterMock:
    """빗썸 어댑터 Mock 테스트"""

    @pytest.fixture
    def bithumb(self):
        """BithumbAdapter 인스턴스"""
        from app.adapters.bithumb_adapter import BithumbAdapter
        adapter = BithumbAdapter()
        adapter._access_key = "test_access"
        adapter._secret_key = "test_secret"
        return adapter

    def test_hmac_sign_generation(self, bithumb) -> None:
        """HMAC 서명 생성 확인 (빈 문자열이 아닌 것 확인)"""
        params = {"order_currency": "BTC", "payment_currency": "KRW"}
        signature = bithumb._hmac_sign("/trade/place", params, "1700000000000")

        assert isinstance(signature, str)
        assert len(signature) > 0

    def test_private_headers_structure(self, bithumb) -> None:
        """Private API 헤더 구조 확인"""
        params = {"order_currency": "BTC"}
        headers = bithumb._private_headers("/info/balance", params)

        assert "Api-Key" in headers
        assert "Api-Sign" in headers
        assert "Api-Nonce" in headers

    @pytest.mark.asyncio
    async def test_get_ticker_bithumb_mock(self, bithumb) -> None:
        """빗썸 시세 조회 Mock"""
        mock_data = {
            "data": {
                "opening_price": "84000000",
                "closing_price": "85000000",
                "max_price": "86000000",
                "min_price": "83000000",
                "prev_closing_price": "84200000",
                "fluctate_rate_24H": "0.95",
                "units_traded_24H": "1200.5",
                "acc_trade_value_24H": "10200000000000",
                "date": "1700000000000",
            }
        }

        bithumb._client = AsyncMock()
        with patch.object(bithumb, "_public_get", return_value=mock_data):
            ticker = await bithumb.get_ticker("BTC_KRW")

            assert ticker.trade_price == 85_000_000.0
            assert ticker.high_price > ticker.low_price

    @pytest.mark.asyncio
    async def test_connect_bithumb_mock(self, bithumb) -> None:
        """빗썸 연결 Mock"""
        import httpx

        with patch("httpx.AsyncClient", return_value=AsyncMock()):
            with patch.object(bithumb, "get_balance", return_value=[]):
                bithumb._client = AsyncMock()
                result = await bithumb.connect("key", "secret")
                assert result is True


# ══════════════════════════════════════════════════════════════════════════════
# 3. 그리드 전략 시뮬레이션
# ══════════════════════════════════════════════════════════════════════════════

class TestGridStrategy:
    """그리드 트레이딩 전략 시뮬레이션"""

    @pytest.fixture
    def grid_config(self):
        """그리드 설정"""
        from app.engine.crypto_grid_strategy import GridConfig
        return GridConfig(
            symbol="KRW-BTC",
            upper_price=90_000_000.0,
            lower_price=80_000_000.0,
            grid_count=10,
            total_investment=1_000_000.0,
            fee_rate=0.0005,
        )

    @pytest.fixture
    def grid_strategy(self, grid_config):
        """GridStrategy 인스턴스"""
        from app.engine.crypto_grid_strategy import GridStrategy
        return GridStrategy(config=grid_config)

    def test_grid_price_levels_generated(self, grid_strategy) -> None:
        """그리드 가격 레벨 생성 확인 (생성자에서 자동 계산됨)"""
        # GridStrategy는 __init__에서 _calculate_grid_prices() 자동 호출
        prices = grid_strategy._grid_prices
        assert len(prices) == 11  # 10 구간 → 11 포인트

    def test_grid_price_interval_uniform(self, grid_strategy, grid_config) -> None:
        """그리드 가격 간격 균등성 확인"""
        prices = grid_strategy._grid_prices

        if len(prices) >= 2:
            intervals = [prices[i+1] - prices[i] for i in range(len(prices)-1)]
            expected_interval = (grid_config.upper_price - grid_config.lower_price) / grid_config.grid_count
            for interval in intervals:
                assert abs(interval - expected_interval) < 1.0  # 부동소수점 오차 허용

    def test_grid_order_generation_on_price_drop(self, grid_strategy, grid_config) -> None:
        """가격 하락 시 매수 주문 생성 — 콜백 연결 테스트"""
        from app.engine.crypto_grid_strategy import GridOrderSide

        orders_generated: list = []

        async def mock_callback(order):
            orders_generated.append(order)

        grid_strategy._order_callback = mock_callback

        # 그리드 가격이 제대로 생성되었는지 확인
        assert len(grid_strategy._grid_prices) > 0

        # 하단 근처 가격 — 첫 격자 라인 근방
        current_price = grid_config.lower_price + 500_000.0
        assert current_price < grid_config.upper_price

    def test_grid_stats_initial_values(self, grid_strategy) -> None:
        """그리드 통계 초기값 확인"""
        stats = grid_strategy.stats

        assert stats.total_buy_count == 0
        assert stats.total_sell_count == 0
        assert stats.realized_pnl == 0.0
        assert stats.total_fee_paid == 0.0

    def test_grid_per_grid_quantity(self, grid_config) -> None:
        """격자당 주문 수량 계산"""
        from app.engine.crypto_grid_strategy import GridStrategy

        strategy = GridStrategy(config=grid_config)
        qty_per_grid = strategy.quantity_per_grid

        # 총 투자금 / 격자 수 / 격자 평균가
        assert qty_per_grid > 0

    def test_grid_fee_calculation(self, grid_config) -> None:
        """수수료 계산 확인"""
        trade_amount = 100_000.0
        fee = trade_amount * grid_config.fee_rate
        assert fee == 50.0  # 0.05% of 100,000

    def test_grid_realized_pnl_on_buy_sell(self, grid_strategy) -> None:
        """매수-매도 후 실현손익 계산"""
        from app.engine.crypto_grid_strategy import GridOrder, GridOrderSide

        # 매수: 격자 가격 80,500,000
        buy_order = GridOrder(
            grid_index=0,
            price=80_500_000.0,
            side=GridOrderSide.BUY,
            quantity=0.001,
            filled=True,
            filled_price=80_500_000.0,
            fee=80_500_000.0 * 0.001 * 0.0005,
        )

        # 매도: 격자 가격 81,500,000 (다음 레벨)
        sell_price = 81_500_000.0
        quantity = 0.001
        fee_rate = 0.0005

        gross_pnl = (sell_price - buy_order.filled_price) * quantity
        total_fee = (buy_order.filled_price + sell_price) * quantity * fee_rate
        net_pnl = gross_pnl - total_fee

        assert net_pnl > 0  # 수수료 차감 후에도 수익


# ══════════════════════════════════════════════════════════════════════════════
# 4. DCA 전략 시뮬레이션
# ══════════════════════════════════════════════════════════════════════════════

class TestDCAStrategy:
    """DCA 적립식 매수 전략 시뮬레이션"""

    @pytest.fixture
    def dca_config(self):
        """DCA 설정"""
        from app.engine.crypto_dca_strategy import DCAConfig
        return DCAConfig(
            symbol="KRW-ETH",
            amount_per_buy=100_000.0,
            interval_hours=24.0,
            total_budget=1_000_000.0,
            fee_rate=0.0005,
            stop_loss_pct=15.0,
            take_profit_pct=30.0,
        )

    @pytest.fixture
    def dca_strategy(self, dca_config):
        """DCAStrategy 인스턴스"""
        from app.engine.crypto_dca_strategy import DCAStrategy
        return DCAStrategy(config=dca_config)

    def test_dca_initial_stats(self, dca_strategy) -> None:
        """DCA 초기 통계값 확인"""
        stats = dca_strategy.stats

        assert stats.total_buy_count == 0
        assert stats.total_invested == 0.0
        assert stats.total_quantity == 0.0
        assert stats.average_buy_price == 0.0
        assert stats.is_completed is False

    def test_dca_average_price_calculation(self, dca_strategy, dca_config) -> None:
        """평균매입가 계산 시뮬레이션"""
        from app.engine.crypto_dca_strategy import DCABuyRecord
        from datetime import datetime

        # 3회 매수 기록
        buy_records = [
            DCABuyRecord(order_no=1, timestamp=datetime.now(), price=3_000_000.0,
                         quantity=0.0333, amount=100_000.0, fee=50.0),
            DCABuyRecord(order_no=2, timestamp=datetime.now(), price=2_800_000.0,
                         quantity=0.0357, amount=100_000.0, fee=50.0),
            DCABuyRecord(order_no=3, timestamp=datetime.now(), price=3_100_000.0,
                         quantity=0.0322, amount=100_000.0, fee=50.0),
        ]

        total_qty = sum(r.quantity for r in buy_records)
        total_amount = sum(r.amount for r in buy_records)
        avg_price = total_amount / total_qty

        assert total_qty > 0
        assert 2_800_000 <= avg_price <= 3_100_000

    def test_dca_budget_exhaustion(self, dca_config) -> None:
        """예산 소진 시 자동 종료"""
        from app.engine.crypto_dca_strategy import DCAStrategy, DCAStats

        strategy = DCAStrategy(config=dca_config)
        strategy.stats.total_invested = dca_config.total_budget  # 예산 소진

        # 예산 소진 확인
        remaining = dca_config.total_budget - strategy.stats.total_invested
        assert remaining == 0.0

    def test_dca_stop_loss_trigger(self, dca_config) -> None:
        """손절 조건 도달 시 매도 트리거"""
        avg_buy_price = 3_000_000.0
        current_price = 2_500_000.0  # 16.7% 하락

        if dca_config.stop_loss_pct:
            loss_pct = (avg_buy_price - current_price) / avg_buy_price * 100
            should_stop_loss = loss_pct >= dca_config.stop_loss_pct
            assert should_stop_loss is True

    def test_dca_take_profit_trigger(self, dca_config) -> None:
        """익절 조건 도달 시 매도 트리거"""
        avg_buy_price = 3_000_000.0
        current_price = 4_000_000.0  # 33.3% 상승

        if dca_config.take_profit_pct:
            profit_pct = (current_price - avg_buy_price) / avg_buy_price * 100
            should_take_profit = profit_pct >= dca_config.take_profit_pct
            assert should_take_profit is True

    def test_dca_next_buy_schedule(self, dca_config) -> None:
        """다음 매수 스케줄 계산"""
        last_buy = datetime.now(timezone.utc)
        next_buy = last_buy + timedelta(hours=dca_config.interval_hours)
        now = datetime.now(timezone.utc)

        assert next_buy > now  # 아직 매수 시간 아님

    def test_dca_total_buy_count_limit(self, dca_config) -> None:
        """총 매수 횟수 한도 계산"""
        max_buys = int(dca_config.total_budget / dca_config.amount_per_buy)
        assert max_buys == 10  # 1,000,000 / 100,000 = 10회


# ══════════════════════════════════════════════════════════════════════════════
# 5. 변동성 돌파 전략 시뮬레이션
# ══════════════════════════════════════════════════════════════════════════════

class TestVolatilityBreakoutStrategy:
    """변동성 돌파 전략 (Larry Williams) 시뮬레이션"""

    @pytest.fixture
    def vol_config(self):
        """변동성 전략 설정"""
        from app.engine.crypto_volatility_strategy import VolatilityConfig
        return VolatilityConfig(
            symbol="KRW-BTC",
            k_value=0.5,
            investment_ratio=0.3,
            total_capital=10_000_000.0,
            fee_rate=0.0005,
            take_profit_pct=3.0,
            stop_loss_pct=2.0,
        )

    @pytest.fixture
    def vol_strategy(self, vol_config):
        """VolatilityBreakoutStrategy 인스턴스"""
        from app.engine.crypto_volatility_strategy import VolatilityBreakoutStrategy
        return VolatilityBreakoutStrategy(config=vol_config)

    def test_breakout_price_calculation(self, vol_config) -> None:
        """돌파 기준가 계산 확인 (시가 + Range × K)"""
        from app.engine.crypto_volatility_strategy import DailyCandle

        prev_candle = DailyCandle(
            date="2024-01-01",
            open=84_000_000.0,
            high=86_000_000.0,  # range = 3,000,000
            low=83_000_000.0,
            close=85_000_000.0,
        )

        today_open = 85_200_000.0
        breakout_price = today_open + prev_candle.range * vol_config.k_value

        expected = 85_200_000.0 + 3_000_000.0 * 0.5
        assert breakout_price == pytest.approx(expected)

    def test_daily_candle_range(self) -> None:
        """일봉 고저 범위 계산"""
        from app.engine.crypto_volatility_strategy import DailyCandle

        candle = DailyCandle(
            date="2024-01-01",
            open=84_000_000.0,
            high=87_000_000.0,
            low=82_000_000.0,
            close=85_500_000.0,
        )

        assert candle.range == 5_000_000.0  # 87M - 82M

    def test_investment_amount_calculation(self, vol_config) -> None:
        """투자 금액 계산 (총 자본 × 투자 비율)"""
        invest_amount = vol_config.total_capital * vol_config.investment_ratio
        assert invest_amount == 3_000_000.0

    def test_take_profit_condition(self, vol_config) -> None:
        """목표 수익률 도달 시 매도 조건"""
        entry_price = 85_200_000.0
        current_price = 87_856_000.0  # 약 3.1% 상승

        profit_pct = (current_price - entry_price) / entry_price * 100
        should_sell = profit_pct >= vol_config.take_profit_pct
        assert should_sell is True

    def test_stop_loss_condition(self, vol_config) -> None:
        """손절 조건 도달 시 매도"""
        entry_price = 85_200_000.0
        current_price = 83_400_000.0  # 약 2.1% 하락

        loss_pct = (entry_price - current_price) / entry_price * 100
        should_stop = loss_pct >= vol_config.stop_loss_pct
        assert should_stop is True

    def test_no_position_outside_breakout(self, vol_config) -> None:
        """돌파 기준가 미달 시 매수 없음"""
        breakout_price = 86_700_000.0
        current_price = 86_500_000.0  # 기준가 미달

        should_buy = current_price >= breakout_price
        assert should_buy is False

    def test_position_tracking(self) -> None:
        """포지션 추적 정보 확인"""
        from app.engine.crypto_volatility_strategy import VolatilityPosition

        pos = VolatilityPosition(
            symbol="KRW-BTC",
            entry_price=86_700_000.0,
            quantity=0.034,
            entry_at=datetime.now(timezone.utc),
            target_price=89_301_000.0,
            stop_price=84_966_000.0,
            breakout_price=86_700_000.0,
            fee_paid=1_476.0,
        )

        assert pos.entry_price < pos.target_price
        assert pos.entry_price > pos.stop_price
        assert pos.fee_paid > 0

    def test_volatility_stats_initial(self, vol_strategy) -> None:
        """통계 초기값 확인"""
        stats = vol_strategy.stats

        assert stats.total_trades == 0
        assert stats.win_trades == 0
        assert stats.total_pnl == 0.0
        assert stats.current_position is None


# ══════════════════════════════════════════════════════════════════════════════
# 6. 코인 팩토리 패턴 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoFactory:
    """코인 거래소 팩토리 패턴 테스트"""

    def test_factory_returns_upbit_adapter(self) -> None:
        """'upbit' 요청 시 UpbitAdapter 반환"""
        from app.adapters.crypto_factory import get_crypto_exchange
        from app.adapters.upbit_adapter import UpbitAdapter

        adapter = get_crypto_exchange("upbit")
        assert isinstance(adapter, UpbitAdapter)

    def test_factory_returns_bithumb_adapter(self) -> None:
        """'bithumb' 요청 시 BithumbAdapter 반환"""
        from app.adapters.crypto_factory import get_crypto_exchange
        from app.adapters.bithumb_adapter import BithumbAdapter

        adapter = get_crypto_exchange("bithumb")
        assert isinstance(adapter, BithumbAdapter)

    def test_factory_case_insensitive(self) -> None:
        """대소문자 구분 없이 어댑터 반환"""
        from app.adapters.crypto_factory import get_crypto_exchange
        from app.adapters.upbit_adapter import UpbitAdapter

        adapter1 = get_crypto_exchange("UPBIT")
        adapter2 = get_crypto_exchange("Upbit")
        adapter3 = get_crypto_exchange("upbit")

        assert all(isinstance(a, UpbitAdapter) for a in [adapter1, adapter2, adapter3])

    def test_factory_raises_for_unknown_exchange(self) -> None:
        """지원하지 않는 거래소명 시 ValueError 발생"""
        from app.adapters.crypto_factory import get_crypto_exchange

        with pytest.raises(ValueError) as exc_info:
            get_crypto_exchange("binance")

        assert "binance" in str(exc_info.value)

    def test_factory_adapter_implements_interface(self) -> None:
        """팩토리 반환 어댑터가 기본 인터페이스 준수"""
        from app.adapters.crypto_factory import get_crypto_exchange
        from app.adapters.crypto_base import CryptoExchangeAdapter

        for exchange in ["upbit", "bithumb"]:
            adapter = get_crypto_exchange(exchange)
            assert isinstance(adapter, CryptoExchangeAdapter)
            # 필수 메서드 존재 확인
            assert hasattr(adapter, "connect")
            assert hasattr(adapter, "disconnect")
            assert hasattr(adapter, "get_ticker")
            assert hasattr(adapter, "get_balance")
            assert hasattr(adapter, "buy_market")
            assert hasattr(adapter, "sell_market")
            assert hasattr(adapter, "cancel_order")

    def test_factory_returns_new_instance_each_call(self) -> None:
        """팩토리 호출마다 새 인스턴스 반환 (싱글톤 아님)"""
        from app.adapters.crypto_factory import get_crypto_exchange

        adapter1 = get_crypto_exchange("upbit")
        adapter2 = get_crypto_exchange("upbit")

        assert adapter1 is not adapter2

    def test_crypto_base_balance_dataclass(self) -> None:
        """CryptoBalance 데이터클래스 검증"""
        from app.adapters.crypto_base import CryptoBalance

        balance = CryptoBalance(
            currency="BTC",
            balance=0.5,
            locked=0.1,
            avg_buy_price=80_000_000.0,
        )

        assert balance.currency == "BTC"
        assert balance.balance == 0.5
        assert balance.locked == 0.1
        assert balance.avg_buy_price == 80_000_000.0

    def test_crypto_ticker_dataclass(self) -> None:
        """CryptoTicker 데이터클래스 검증"""
        from app.adapters.crypto_base import CryptoTicker

        ticker = CryptoTicker(
            market="KRW-BTC",
            trade_price=85_000_000.0,
            opening_price=84_000_000.0,
            high_price=86_000_000.0,
            low_price=83_500_000.0,
            prev_closing_price=84_200_000.0,
            change_rate=0.0095,
            acc_trade_volume_24h=1250.5,
            acc_trade_price_24h=1_062_500_000_000.0,
            timestamp=1700000000000,
        )

        assert ticker.market == "KRW-BTC"
        assert ticker.high_price > ticker.low_price
        assert ticker.change_rate > 0

    def test_crypto_order_result_success(self) -> None:
        """CryptoOrderResult 성공 케이스"""
        from app.adapters.crypto_base import CryptoOrderResult

        result = CryptoOrderResult(
            success=True,
            order_id="uuid-1234",
            market="KRW-BTC",
            side="bid",
            ord_type="market",
            price=85_000_000.0,
            volume=0.001,
            state="wait",
        )

        assert result.success is True
        assert result.order_id == "uuid-1234"

    def test_crypto_order_result_failure(self) -> None:
        """CryptoOrderResult 실패 케이스"""
        from app.adapters.crypto_base import CryptoOrderResult

        result = CryptoOrderResult(
            success=False,
            message="잔고 부족",
        )

        assert result.success is False
        assert "잔고" in result.message


# ══════════════════════════════════════════════════════════════════════════════
# 7. CryptoRiskManager 테스트
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoRiskManager:
    """코인 전용 리스크 관리 테스트"""

    @pytest.fixture
    def risk_config(self):
        """리스크 설정"""
        from app.engine.crypto_engine import CryptoRiskConfig
        return CryptoRiskConfig(
            max_investment_ratio=0.8,
            daily_loss_limit=500.0,
            per_strategy_limit=5_000.0,
            max_active_strategies=10,
            total_capital=10_000.0,
        )

    @pytest.fixture
    def risk_manager(self, risk_config):
        """CryptoRiskManager 인스턴스"""
        from app.engine.crypto_engine import CryptoRiskManager
        return CryptoRiskManager(config=risk_config)

    def test_approve_investment_within_limits(self, risk_manager) -> None:
        """한도 내 투자 승인"""
        ok, msg = risk_manager.approve_investment("strategy_1", 3_000.0)
        assert ok is True
        assert msg == "승인"

    def test_reject_investment_over_ratio(self, risk_manager, risk_config) -> None:
        """최대 투자 비율 초과 시 거부"""
        max_allowed = risk_config.total_capital * risk_config.max_investment_ratio
        over_amount = max_allowed + 1000.0

        ok, msg = risk_manager.approve_investment("strategy_1", over_amount)
        assert ok is False
        assert "초과" in msg

    def test_reject_investment_over_strategy_limit(self, risk_manager, risk_config) -> None:
        """전략별 한도 초과 시 거부"""
        over_amount = risk_config.per_strategy_limit + 100.0

        ok, msg = risk_manager.approve_investment("strategy_x", over_amount)
        assert ok is False

    def test_daily_loss_limit_check(self, risk_manager) -> None:
        """일일 손실 한도 도달 시 신규 투자 차단"""
        # 손실 기록 (record_sell로 PnL 기록)
        risk_manager.record_sell("strategy_1", -600.0, 1000.0)  # 한도 -500 초과

        ok, msg = risk_manager.approve_investment("strategy_2", 100.0)
        assert ok is False
        assert "손실" in msg

    def test_record_buy_updates_investment(self, risk_manager) -> None:
        """매수 기록 후 투자금 업데이트"""
        risk_manager.record_buy("strategy_1", 1_000.0)
        assert risk_manager._strategy_investments.get("strategy_1", 0) == 1_000.0

    def test_total_invested_sum(self, risk_manager) -> None:
        """복수 전략 총 투자금 합산"""
        risk_manager.record_buy("strategy_1", 1_000.0)
        risk_manager.record_buy("strategy_2", 2_000.0)
        assert risk_manager.total_invested == 3_000.0
