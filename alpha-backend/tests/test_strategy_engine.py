"""
전략 엔진 단위 테스트

- 매수 전략: 하락폭 계산, 배수 계산, 차수별 매수가
- 매도 전략: 목표선 도달, 손절선 발동, 분할매도
- 리스크 관리: 일일손실한도, 종목당한도, 동시보유
"""
import pytest
from datetime import datetime, timedelta


# ═══════════════════════════════════════════════════════════════════════════
# 매수 전략 (BuyStrategy)
# ═══════════════════════════════════════════════════════════════════════════

class TestBuyStrategy:
    """매수 전략 테스트"""

    def test_drop_rate_1st_round(self, buy_strategy):
        """1차 매수 — 3% 이상 하락 시 신호 발생"""
        buy_strategy.set_base_price("005930", 70_000)
        # 3.14% 하락
        signal = buy_strategy.check_buy_signal("005930", "삼성전자", 67_800)
        assert signal is not None
        assert signal.round_no == 1
        assert signal.drop_rate >= 3.0

    def test_drop_rate_below_threshold_no_signal(self, buy_strategy):
        """하락폭 미달 시 신호 없음"""
        buy_strategy.set_base_price("005930", 70_000)
        # 1% 하락 (3% 미달)
        signal = buy_strategy.check_buy_signal("005930", "삼성전자", 69_300)
        assert signal is None

    def test_drop_rate_calculation_accuracy(self, buy_strategy):
        """하락폭 계산 정확도 검증"""
        base = 100_000
        buy_strategy.set_base_price("TEST", base)
        current = 96_800  # 3.2% 하락
        signal = buy_strategy.check_buy_signal("TEST", "테스트", current)
        assert signal is not None
        expected_drop = (base - current) / base * 100
        assert abs(signal.drop_rate - expected_drop) < 0.1

    def test_multiplier_calculation(self, buy_config, buy_strategy):
        """배수 계산 — 2차 매수는 1.5배 금액 (수량 int() 절사 허용)"""
        buy_strategy.set_base_price("005930", 70_000)

        # 1차 매수 실행
        signal1 = buy_strategy.check_buy_signal("005930", "삼성전자", 67_800)
        assert signal1 is not None
        buy_strategy.execute_buy(signal1)

        # 2차 매수 트리거 (5% 하락)
        signal2 = buy_strategy.check_buy_signal("005930", "삼성전자", 66_200)
        assert signal2 is not None
        assert signal2.round_no == 2
        # 2차 배수는 1.5 → buy_amount ≈ base_amount * 1.5
        # int(buy_amount / price) 절사로 인해 최대 price만큼 오차 가능
        expected = buy_config.base_amount * buy_config.multipliers[1]
        actual_approx = signal2.buy_quantity * signal2.buy_price
        # 절사 오차 = 최대 1주 * 가격
        tolerance = signal2.buy_price
        assert actual_approx <= expected
        assert expected - actual_approx < tolerance

    def test_max_rounds_limit(self, buy_strategy, buy_config):
        """최대 회차 초과 시 신호 없음"""
        buy_strategy.set_base_price("005930", 70_000)
        prices = [67_800, 66_300, 65_000, 63_000, 60_900, 58_000]  # 각 회차 트리거 가격

        # max_rounds=5 모두 소진
        round_count = 0
        for price in prices:
            sig = buy_strategy.check_buy_signal("005930", "삼성전자", price)
            if sig:
                buy_strategy.execute_buy(sig)
                round_count += 1
                if round_count >= buy_config.max_rounds:
                    break

        assert round_count == buy_config.max_rounds

        # 한 회차 더 시도 → 신호 없음
        signal = buy_strategy.check_buy_signal("005930", "삼성전자", 50_000)
        assert signal is None

    def test_buy_price_equals_current_price(self, buy_strategy):
        """매수가는 현재가와 동일해야 함"""
        buy_strategy.set_base_price("005930", 70_000)
        current = 67_500
        signal = buy_strategy.check_buy_signal("005930", "삼성전자", current)
        assert signal is not None
        assert signal.buy_price == current

    def test_no_signal_without_base_price(self, buy_strategy):
        """기준가 미설정 시 신호 없음"""
        signal = buy_strategy.check_buy_signal("NOBASE", "미설정", 50_000)
        assert signal is None

    def test_reset_clears_round(self, buy_strategy):
        """reset 후 1차부터 재시작"""
        buy_strategy.set_base_price("005930", 70_000)
        sig = buy_strategy.check_buy_signal("005930", "삼성전자", 67_800)
        buy_strategy.execute_buy(sig)
        assert buy_strategy.get_current_round("005930") == 1

        buy_strategy.reset_stock("005930")
        assert buy_strategy.get_current_round("005930") == 0

    def test_ai_mode_adjusts_threshold(self, buy_config):
        """AI 모드: 변동성 높을수록 임계값 완화"""
        from app.engine.buy_strategy import BuyStrategy
        buy_config.ai_mode = True
        strategy = BuyStrategy(buy_config)
        strategy.set_base_price("005930", 70_000)

        # 고변동성(0.5) 시 2.55% 하락도 1차 트리거 가능 (3% * 0.85 = 2.55%)
        high_vol_drop = 70_000 * (1 - 0.026)  # 2.6% 하락
        signal = strategy.check_buy_signal("005930", "삼성전자", high_vol_drop, volatility=0.5)
        # AI 조정으로 트리거될 수 있어야 함
        # (조정값 = 3 * (1 - 0.5*0.3) = 2.55%)
        assert signal is not None


# ═══════════════════════════════════════════════════════════════════════════
# 매도 전략 (SellStrategy)
# ═══════════════════════════════════════════════════════════════════════════

class TestSellStrategy:
    """매도 전략 테스트"""

    def test_target_profit_signal(self, sell_strategy):
        """목표수익률(2%) 도달 시 매도 신호"""
        sell_strategy.add_position("005930", "삼성전자", 67_000, 10, 670_000, round_no=1)
        # 2.1% 상승
        signal = sell_strategy.check_sell_signal("005930", 68_407)
        assert signal is not None
        assert "목표수익" in signal.sell_reason
        assert signal.profit_pct >= 2.0

    def test_no_signal_below_target(self, sell_strategy):
        """목표 미달 시 신호 없음"""
        sell_strategy.add_position("005930", "삼성전자", 67_000, 10, 670_000)
        # 0.5% 상승 (목표 2% 미달)
        signal = sell_strategy.check_sell_signal("005930", 67_335)
        assert signal is None

    def test_stop_loss_trigger(self, sell_strategy):
        """손절선(-5%) 발동 시 즉시 매도"""
        sell_strategy.add_position("000660", "SK하이닉스", 80_000, 5, 400_000)
        # 5.25% 손실
        signal = sell_strategy.check_sell_signal("000660", 75_800)
        assert signal is not None
        assert "손절" in signal.sell_reason
        assert signal.profit_pct <= -5.0

    def test_stop_loss_full_sell(self, sell_strategy):
        """손절 시 전량 매도"""
        qty = 5
        sell_strategy.add_position("000660", "SK하이닉스", 80_000, qty, 400_000)
        signal = sell_strategy.check_sell_signal("000660", 75_800)
        assert signal is not None
        assert signal.sell_quantity == qty
        assert signal.is_split is False

    def test_max_hold_time_exceeded(self, sell_strategy):
        """보유 기간 초과 시 강제 매도"""
        sell_strategy.add_position("035420", "NAVER", 200_000, 3, 600_000)
        pos = sell_strategy.get_position("035420")
        # 보유 시작 시각을 과거로 조작
        pos.buy_time = datetime.now() - timedelta(minutes=130)

        signal = sell_strategy.check_sell_signal(
            "035420", 200_000, now=datetime.now()
        )
        assert signal is not None
        assert "보유선 초과" in signal.sell_reason

    def test_split_sell_count(self, sell_strategy):
        """분할매도 회수 검증 (split_sell_count=3)"""
        sell_strategy.add_position("005930", "삼성전자", 67_000, 9, 603_000)
        target_price = 68_407  # 2.1% 상승

        signals_received = []
        for step in range(4):  # 최대 3회 + 1회(완료 후)
            sig = sell_strategy.check_sell_signal(
                "005930", target_price,
                now=datetime.now() + timedelta(seconds=step * 60)
            )
            if sig:
                sell_strategy.execute_sell(sig)
                signals_received.append(sig.split_step)

        # 3회 분할매도 완료 (split_sell_count=3)
        assert len(signals_received) == 3
        assert signals_received == [1, 2, 3]

    def test_split_sell_interval(self, sell_strategy):
        """분할매도 인터벌(30초) 이내 중복 차단"""
        sell_strategy.add_position("005930", "삼성전자", 67_000, 9, 603_000)
        target_price = 68_407

        sig1 = sell_strategy.check_sell_signal("005930", target_price)
        assert sig1 is not None
        sell_strategy.execute_sell(sig1)

        # 즉시 재시도 → 인터벌 미충족으로 None
        sig2 = sell_strategy.check_sell_signal("005930", target_price)
        assert sig2 is None

    def test_avg_price_update_on_multiple_buys(self, sell_strategy):
        """추가 매수 시 평균단가 재계산"""
        sell_strategy.add_position("005930", "삼성전자", 60_000, 10, 600_000, round_no=1)
        sell_strategy.add_position("005930", "삼성전자", 58_000, 10, 580_000, round_no=2)
        pos = sell_strategy.get_position("005930")
        expected_avg = (600_000 + 580_000) / 20  # 59_000
        assert abs(pos.avg_price - expected_avg) < 1

    def test_priority_stop_loss_over_target(self, sell_strategy, sell_config):
        """손절이 목표수익보다 우선 (이론적으로 불가하나 로직 검증)"""
        # 손절선이 목표수익보다 먼저 체크되는지 확인
        sell_config.stop_loss_pct = 0.1  # 매우 낮은 손절선
        from app.engine.sell_strategy import SellStrategy
        s = SellStrategy(sell_config)
        s.add_position("005930", "삼성전자", 100_000, 1, 100_000)
        # 0.2% 손실 → 손절 발동
        signal = s.check_sell_signal("005930", 99_800)
        assert signal is not None
        assert "손절" in signal.sell_reason


# ═══════════════════════════════════════════════════════════════════════════
# 리스크 관리 (RiskManager)
# ═══════════════════════════════════════════════════════════════════════════

class TestRiskManager:
    """리스크 관리 테스트"""

    def test_approve_buy_normal(self, risk_manager):
        """정상 매수 승인"""
        ok, msg = risk_manager.approve_buy("005930", 300_000, "1차 매수")
        assert ok is True

    def test_daily_loss_limit_block(self, risk_manager):
        """일일 손실 한도 초과 시 매수 거부"""
        # 손실 기록: 300,001원 손실
        risk_manager.record_buy("005930", 300_000, 100, 3)
        risk_manager.record_sell("005930", 0, 300_001, 3)  # 전량 손실

        ok, msg = risk_manager.approve_buy("000660", 100_000, "신규매수")
        assert ok is False
        assert "일일 손실 한도" in msg

    def test_per_stock_limit(self, risk_manager):
        """종목당 투자 한도(1,000,000원) 초과 시 거부"""
        risk_manager.record_buy("005930", 900_000, 90_000, 10)
        # 추가 200,000원 → 합계 1,100,000원 > 한도
        ok, msg = risk_manager.approve_buy("005930", 200_000)
        assert ok is False
        assert "종목당 투자 한도" in msg

    def test_max_concurrent_stocks(self, risk_manager):
        """동시 보유 종목 수(3) 초과 시 신규 종목 거부"""
        risk_manager.record_buy("A001", 300_000, 10_000, 30)
        risk_manager.record_buy("A002", 300_000, 10_000, 30)
        risk_manager.record_buy("A003", 300_000, 10_000, 30)

        ok, msg = risk_manager.approve_buy("A004", 100_000, "4번째 종목")
        assert ok is False
        assert "동시 보유" in msg

    def test_existing_stock_not_limited_by_concurrent(self, risk_manager):
        """이미 보유 중인 종목 추가 매수는 동시보유 수 제한 미적용"""
        risk_manager.record_buy("A001", 300_000, 10_000, 30)
        risk_manager.record_buy("A002", 300_000, 10_000, 30)
        risk_manager.record_buy("A003", 300_000, 10_000, 30)

        # A001 추가 매수 (이미 보유 중) → 승인
        ok, msg = risk_manager.approve_buy("A001", 100_000)
        assert ok is True

    def test_single_order_limit(self, risk_manager):
        """단일 주문 한도(500,000원) 초과 시 거부"""
        ok, msg = risk_manager.approve_buy("005930", 600_000)
        assert ok is False
        assert "단일 주문 한도" in msg

    def test_is_daily_loss_limit_reached(self, risk_manager):
        """일일 손실 한도 도달 여부 플래그"""
        assert risk_manager.is_daily_loss_limit_reached() is False

        # 300,001원 손실 기록
        risk_manager.record_buy("005930", 300_001, 100, 3001)
        risk_manager.record_sell("005930", 0, 300_001, 3001)

        assert risk_manager.is_daily_loss_limit_reached() is True

    def test_record_buy_tracks_investment(self, risk_manager):
        """매수 기록 시 투자금액 정확히 추적"""
        risk_manager.record_buy("005930", 300_000, 100, 3)
        assert risk_manager.total_invested == 300_000

    def test_record_sell_clears_investment(self, risk_manager):
        """전량 매도 시 보유 종목에서 제거"""
        risk_manager.record_buy("005930", 300_000, 100, 3)
        risk_manager.record_sell("005930", 330_000, 300_000, 3)
        assert "005930" not in risk_manager._stock_investments

    def test_approve_sell_always_passes(self, risk_manager):
        """매도는 손절 포함 항상 승인"""
        ok, msg = risk_manager.approve_sell("005930", 300_000, "손절")
        assert ok is True

    def test_block_stock_prevents_buy(self, risk_manager):
        """거래 정지 종목 매수 거부"""
        risk_manager.block_stock("005930", "이상 감지")
        ok, msg = risk_manager.approve_buy("005930", 100_000)
        assert ok is False
        assert "거래 정지" in msg

    def test_unblock_stock_allows_buy(self, risk_manager):
        """거래 정지 해제 후 매수 허용"""
        risk_manager.block_stock("005930")
        risk_manager.unblock_stock("005930")
        ok, _ = risk_manager.approve_buy("005930", 100_000)
        assert ok is True


# ═══════════════════════════════════════════════════════════════════════════
# 전략 엔진 통합 (StrategyEngine)
# ═══════════════════════════════════════════════════════════════════════════

class TestStrategyEngine:
    """전략 엔진 통합 테스트"""

    def test_add_watchlist(self, strategy_engine):
        """감시 종목 추가"""
        strategy_engine.add_watchlist("005930", "삼성전자")
        assert "005930" in strategy_engine.config.watchlist

    def test_remove_watchlist(self, strategy_engine):
        """감시 종목 제거"""
        strategy_engine.add_watchlist("005930", "삼성전자")
        strategy_engine.remove_watchlist("005930")
        assert "005930" not in strategy_engine.config.watchlist

    def test_update_price(self, strategy_engine):
        """현재가 업데이트"""
        from app.engine.strategy_engine import StockInfo
        strategy_engine.update_stock_info(StockInfo(
            code="005930", name="삼성전자",
            current_price=70_000, prev_close=72_000
        ))
        strategy_engine.update_price("005930", 65_000)
        assert strategy_engine._stock_info["005930"].current_price == 65_000

    def test_get_status_structure(self, strategy_engine):
        """상태 반환 구조 검증"""
        status = strategy_engine.get_status()
        assert "engine" in status
        assert "buy_strategy" in status
        assert "sell_strategy" in status
        assert "risk_manager" in status

    @pytest.mark.asyncio
    async def test_tick_triggers_buy(self, strategy_engine):
        """틱 처리 시 매수 신호 발생 및 로그 기록"""
        from app.engine.strategy_engine import StockInfo
        from app.engine.scheduler import MarketState

        strategy_engine.add_watchlist("005930", "삼성전자")
        strategy_engine.update_stock_info(StockInfo(
            code="005930", name="삼성전자",
            current_price=70_000, prev_close=72_000
        ))
        # 3.2% 하락
        strategy_engine.update_price("005930", 69_690)

        strategy_engine.scheduler._market_state = MarketState.TRADING
        now = datetime.now().replace(hour=10, minute=0)
        await strategy_engine._on_tick(now, 1)

        events = [e["event"] for e in strategy_engine._execution_log]
        assert "BUY_EXECUTED" in events

    @pytest.mark.asyncio
    async def test_tick_no_buy_when_loss_limit(self, strategy_engine):
        """일일 손실 한도 도달 시 매수 없음"""
        from app.engine.strategy_engine import StockInfo
        from app.engine.scheduler import MarketState

        strategy_engine.add_watchlist("005930", "삼성전자")
        strategy_engine.update_stock_info(StockInfo(
            code="005930", name="삼성전자",
            current_price=70_000, prev_close=72_000
        ))
        strategy_engine.update_price("005930", 67_700)

        # 손실 한도 강제 도달
        rm = strategy_engine.risk_manager
        rm.record_buy("DUMMY", 300_001, 1, 300001)
        rm.record_sell("DUMMY", 0, 300_001, 300001)

        strategy_engine.scheduler._market_state = MarketState.TRADING
        now = datetime.now().replace(hour=10, minute=0)
        await strategy_engine._on_tick(now, 1)

        events = [e["event"] for e in strategy_engine._execution_log]
        assert "BUY_EXECUTED" not in events
