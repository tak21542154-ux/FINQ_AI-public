"""
test_risk_manager.py — 리스크 관리 엔진 단위 테스트

RiskConfig / DailyStats / RiskManager 전체 검증
- approve_buy: 손실한도, 동시보유, 단일주문, 종목한도, 총투자금, 거래횟수
- approve_sell: 미보유 종목 포함 무조건 승인
- record_buy / record_sell: 투자금 추적, PnL, 통계
- block_stock / unblock_stock
- is_daily_loss_limit_reached / get_status
"""
import pytest
from datetime import date

from app.engine.risk_manager import RiskConfig, RiskManager, DailyStats


# ─── Fixtures ────────────────────────────────────────────────────────────────

@pytest.fixture()
def cfg():
    """기본 소형 설정 (테스트 용이)"""
    return RiskConfig(
        daily_loss_limit=100_000,
        per_stock_limit=500_000,
        max_concurrent_stocks=3,
        max_daily_trades=10,
        single_order_limit=200_000,
        total_investment_limit=1_000_000,
    )


@pytest.fixture()
def rm(cfg):
    return RiskManager(cfg)


# ─── RiskConfig defaults ─────────────────────────────────────────────────────

class TestRiskConfig:
    def test_default_daily_loss_limit(self):
        c = RiskConfig()
        assert c.daily_loss_limit == 300_000

    def test_default_max_concurrent_stocks(self):
        c = RiskConfig()
        assert c.max_concurrent_stocks == 5

    def test_custom_values(self):
        c = RiskConfig(daily_loss_limit=50_000, per_stock_limit=200_000)
        assert c.daily_loss_limit == 50_000
        assert c.per_stock_limit == 200_000


# ─── Initial state ───────────────────────────────────────────────────────────

class TestInitialState:
    def test_no_investments(self, rm):
        assert rm.active_stock_count == 0

    def test_total_invested_zero(self, rm):
        assert rm.total_invested == 0.0

    def test_no_daily_loss(self, rm):
        assert rm.current_daily_loss == 0.0

    def test_not_loss_limit_reached(self, rm):
        assert rm.is_daily_loss_limit_reached() is False


# ─── approve_buy ─────────────────────────────────────────────────────────────

class TestApproveBuy:
    def test_first_buy_approved(self, rm):
        ok, msg = rm.approve_buy("005930", 100_000)
        assert ok is True
        assert msg == "승인"

    def test_blocked_stock_rejected(self, rm):
        rm.block_stock("005930", "테스트 정지")
        ok, msg = rm.approve_buy("005930", 100_000)
        assert ok is False
        assert "거래 정지" in msg

    def test_daily_loss_limit_blocks_buy(self, rm):
        # 손실 강제 주입
        rm._daily_stats[date.today()] = DailyStats(date=date.today(), realized_pnl=-100_000)
        ok, msg = rm.approve_buy("005930", 50_000)
        assert ok is False
        assert "일일 손실 한도" in msg

    def test_single_order_limit_exceeded(self, rm):
        ok, msg = rm.approve_buy("005930", 250_000)  # 한도=200_000
        assert ok is False
        assert "단일 주문 한도" in msg

    def test_per_stock_limit_exceeded(self, rm):
        rm.record_buy("005930", 400_000, 50_000, 8)
        ok, msg = rm.approve_buy("005930", 150_000)  # 400k + 150k > 500k
        assert ok is False
        assert "종목당 투자 한도" in msg

    def test_max_concurrent_stocks_exceeded(self, rm):
        rm.record_buy("A", 100_000, 10_000, 10)
        rm.record_buy("B", 100_000, 10_000, 10)
        rm.record_buy("C", 100_000, 10_000, 10)
        # 4번째 신규 종목
        ok, msg = rm.approve_buy("D", 50_000)
        assert ok is False
        assert "동시 보유 한도" in msg

    def test_total_investment_limit_exceeded(self, rm):
        # record_buy는 한도 체크 없이 기록만 함
        rm.record_buy("A", 500_000, 10_000, 50)
        rm.record_buy("B", 400_000, 10_000, 40)
        # 총 900k 투자 중, 150k 추가 시 1_050_000 > 1_000_000
        ok, msg = rm.approve_buy("C", 150_000)
        assert ok is False
        assert "총 투자금 한도" in msg

    def test_max_daily_trades_exceeded(self, rm):
        stats = rm._get_today_stats()
        stats.trade_count = 10  # 한도에 딱 맞게 설정
        ok, msg = rm.approve_buy("005930", 50_000)
        assert ok is False
        assert "거래 횟수" in msg

    def test_same_stock_additional_buy_no_concurrent_check(self, rm):
        """기존 보유 종목 추가 매수는 동시보유 한도 체크 안 함"""
        rm.record_buy("A", 100_000, 10_000, 10)
        rm.record_buy("B", 100_000, 10_000, 10)
        rm.record_buy("C", 100_000, 10_000, 10)
        # A 추가 매수: 신규 종목 아니므로 동시보유 체크 건너뜀
        ok, msg = rm.approve_buy("A", 50_000)
        assert ok is True


# ─── approve_sell ─────────────────────────────────────────────────────────────

class TestApproveSell:
    def test_normal_sell_approved(self, rm):
        rm.record_buy("005930", 100_000, 50_000, 2)
        ok, msg = rm.approve_sell("005930", 110_000)
        assert ok is True

    def test_unowned_stock_sell_still_approved(self, rm):
        """미보유 종목 매도도 승인 (손절 등 긴급 케이스)"""
        ok, msg = rm.approve_sell("999999", 50_000)
        assert ok is True

    def test_sell_after_loss_limit_still_approved(self, rm):
        """손실 한도 도달 후에도 매도는 승인"""
        rm._daily_stats[date.today()] = DailyStats(date=date.today(), realized_pnl=-100_000)
        ok, msg = rm.approve_sell("005930", 50_000)
        assert ok is True


# ─── record_buy ──────────────────────────────────────────────────────────────

class TestRecordBuy:
    def test_increases_active_stock_count(self, rm):
        rm.record_buy("005930", 100_000, 50_000, 2)
        assert rm.active_stock_count == 1

    def test_increases_total_invested(self, rm):
        rm.record_buy("005930", 200_000, 50_000, 4)
        assert rm.total_invested == 200_000

    def test_accumulates_same_stock(self, rm):
        rm.record_buy("005930", 100_000, 50_000, 2)
        rm.record_buy("005930", 150_000, 50_000, 3)
        assert rm.total_invested == 250_000
        assert rm.active_stock_count == 1  # 같은 종목

    def test_increments_trade_count(self, rm):
        rm.record_buy("005930", 100_000, 50_000, 2)
        stats = rm._get_today_stats()
        assert stats.trade_count == 1

    def test_multiple_stocks_count(self, rm):
        rm.record_buy("A", 100_000, 10_000, 10)
        rm.record_buy("B", 100_000, 10_000, 10)
        assert rm.active_stock_count == 2


# ─── record_sell ─────────────────────────────────────────────────────────────

class TestRecordSell:
    def test_profit_updates_pnl(self, rm):
        rm.record_buy("005930", 100_000, 50_000, 2)
        rm.record_sell("005930", 120_000, 100_000, 2)
        assert rm.current_daily_loss == 20_000  # 이익

    def test_loss_updates_pnl(self, rm):
        rm.record_buy("005930", 100_000, 50_000, 2)
        rm.record_sell("005930", 80_000, 100_000, 2)
        assert rm.current_daily_loss == -20_000

    def test_full_sell_removes_stock(self, rm):
        rm.record_buy("005930", 100_000, 50_000, 2)
        rm.record_sell("005930", 110_000, 100_000, 2)
        assert rm.active_stock_count == 0

    def test_partial_sell_keeps_stock(self, rm):
        rm.record_buy("005930", 200_000, 50_000, 4)
        rm.record_sell("005930", 60_000, 50_000, 1)  # cost_basis=50k
        assert "005930" in rm._stock_investments
        assert rm._stock_investments["005930"] == 150_000

    def test_win_loss_count(self, rm):
        rm.record_buy("A", 100_000, 50_000, 2)
        rm.record_buy("B", 100_000, 50_000, 2)
        rm.record_sell("A", 120_000, 100_000, 2)  # win
        rm.record_sell("B", 80_000, 100_000, 2)   # loss
        stats = rm._get_today_stats()
        assert stats.win_count == 1
        assert stats.loss_count == 1


# ─── block / unblock ─────────────────────────────────────────────────────────

class TestBlockStock:
    def test_block_prevents_buy(self, rm):
        rm.block_stock("005930")
        ok, _ = rm.approve_buy("005930", 50_000)
        assert ok is False

    def test_unblock_allows_buy(self, rm):
        rm.block_stock("005930")
        rm.unblock_stock("005930")
        ok, _ = rm.approve_buy("005930", 50_000)
        assert ok is True

    def test_unblock_nonexistent_no_error(self, rm):
        rm.unblock_stock("NOTEXIST")  # 오류 없어야 함


# ─── is_daily_loss_limit_reached ─────────────────────────────────────────────

class TestDailyLossLimit:
    def test_not_reached_initially(self, rm):
        assert rm.is_daily_loss_limit_reached() is False

    def test_reached_at_exact_limit(self, rm):
        rm._daily_stats[date.today()] = DailyStats(date=date.today(), realized_pnl=-100_000)
        assert rm.is_daily_loss_limit_reached() is True

    def test_not_reached_below_limit(self, rm):
        rm._daily_stats[date.today()] = DailyStats(date=date.today(), realized_pnl=-99_999)
        assert rm.is_daily_loss_limit_reached() is False


# ─── get_status ──────────────────────────────────────────────────────────────

class TestGetStatus:
    def test_returns_dict(self, rm):
        status = rm.get_status()
        assert isinstance(status, dict)

    def test_has_daily_key(self, rm):
        status = rm.get_status()
        assert "daily" in status

    def test_has_holdings_key(self, rm):
        status = rm.get_status()
        assert "holdings" in status

    def test_has_config_key(self, rm):
        status = rm.get_status()
        assert "config" in status

    def test_blocked_stocks_in_status(self, rm):
        rm.block_stock("005930")
        status = rm.get_status()
        assert "005930" in status["blocked_stocks"]

    def test_daily_loss_reflected(self, rm):
        rm._daily_stats[date.today()] = DailyStats(date=date.today(), realized_pnl=-50_000)
        status = rm.get_status()
        assert status["daily"]["realized_pnl"] == -50_000

    def test_holdings_active_stocks(self, rm):
        rm.record_buy("A", 100_000, 10_000, 10)
        rm.record_buy("B", 100_000, 10_000, 10)
        status = rm.get_status()
        assert status["holdings"]["active_stocks"] == 2
