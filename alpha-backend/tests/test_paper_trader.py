"""
test_paper_trader.py — PaperTrader / PaperPortfolio 단위 테스트

커버리지:
- PaperPosition 데이터클래스
- PaperPortfolio: total_value / total_pnl / total_pnl_pct 프로퍼티
- PaperTrader.start / stop
- PaperTrader.buy: 성공 / 잔액 부족 / 동일 종목 추매 (avg_price 재계산)
- PaperTrader.sell: 성공 / 보유 없음 / 수량 초과 / 전량 매도 후 포지션 삭제
- PaperTrader.get_portfolio: 구조 검증 / 수익 계산
"""

import pytest
from app.engine.paper_trader import PaperPosition, PaperPortfolio, PaperTrader


# ═══════════════════════════════════════════════════════════
# PaperPosition
# ═══════════════════════════════════════════════════════════

class TestPaperPosition:
    def test_basic_fields(self):
        pos = PaperPosition(code="005930", name="삼성전자", qty=10, avg_price=70000.0)
        assert pos.code == "005930"
        assert pos.name == "삼성전자"
        assert pos.qty == 10
        assert pos.avg_price == 70000.0

    def test_default_round_is_zero(self):
        pos = PaperPosition(code="000660", name="SK하이닉스", qty=5, avg_price=120000.0)
        assert pos.current_round == 0

    def test_entry_time_default_empty(self):
        pos = PaperPosition(code="035420", name="NAVER", qty=1, avg_price=200000.0)
        assert pos.entry_time == ""

    def test_custom_round_and_entry(self):
        pos = PaperPosition(code="035420", name="NAVER", qty=2, avg_price=195000.0,
                            current_round=2, entry_time="2026-01-01T09:00:00")
        assert pos.current_round == 2
        assert pos.entry_time == "2026-01-01T09:00:00"


# ═══════════════════════════════════════════════════════════
# PaperPortfolio 프로퍼티
# ═══════════════════════════════════════════════════════════

class TestPaperPortfolioProperties:
    def test_initial_total_value_equals_cash(self):
        pf = PaperPortfolio(initial_cash=5_000_000, cash=5_000_000)
        assert pf.total_value == 5_000_000

    def test_total_value_includes_positions(self):
        pf = PaperPortfolio(initial_cash=10_000_000, cash=8_000_000)
        pf.positions["005930"] = PaperPosition(
            code="005930", name="삼성전자", qty=10, avg_price=70_000.0
        )
        # 8,000,000 + 10 * 70,000 = 8,700,000
        assert pf.total_value == pytest.approx(8_700_000)

    def test_total_pnl_positive(self):
        pf = PaperPortfolio(initial_cash=10_000_000, cash=11_000_000)
        assert pf.total_pnl == pytest.approx(1_000_000)

    def test_total_pnl_negative(self):
        pf = PaperPortfolio(initial_cash=10_000_000, cash=9_000_000)
        assert pf.total_pnl == pytest.approx(-1_000_000)

    def test_total_pnl_pct_zero_at_start(self):
        pf = PaperPortfolio(initial_cash=10_000_000, cash=10_000_000)
        assert pf.total_pnl_pct == pytest.approx(0.0)

    def test_total_pnl_pct_positive(self):
        pf = PaperPortfolio(initial_cash=10_000_000, cash=11_000_000)
        assert pf.total_pnl_pct == pytest.approx(10.0)

    def test_total_pnl_pct_rounded(self):
        pf = PaperPortfolio(initial_cash=10_000_000, cash=10_100_000)
        # 1% exactly
        assert pf.total_pnl_pct == pytest.approx(1.0, abs=0.01)


# ═══════════════════════════════════════════════════════════
# PaperTrader start / stop
# ═══════════════════════════════════════════════════════════

class TestPaperTraderStartStop:
    def test_start_sets_running(self):
        pt = PaperTrader(initial_cash=10_000_000)
        pt.start()
        assert pt._running is True
        assert pt.portfolio.is_running is True

    def test_stop_clears_running(self):
        pt = PaperTrader(initial_cash=10_000_000)
        pt.start()
        pt.stop()
        assert pt._running is False
        assert pt.portfolio.is_running is False

    def test_default_not_running(self):
        pt = PaperTrader()
        assert pt._running is False


# ═══════════════════════════════════════════════════════════
# PaperTrader.buy
# ═══════════════════════════════════════════════════════════

class TestPaperTraderBuy:
    def _make_trader(self, cash=10_000_000):
        return PaperTrader(initial_cash=cash)

    def test_buy_success_deducts_cash(self):
        pt = self._make_trader()
        result = pt.buy("005930", "삼성전자", qty=10, price=70_000, slippage=0.0)
        assert result["success"] is True
        # 70,000 * 10 = 700,000 차감
        assert pt.portfolio.cash == pytest.approx(10_000_000 - 700_000)

    def test_buy_creates_position(self):
        pt = self._make_trader()
        pt.buy("005930", "삼성전자", qty=10, price=70_000, slippage=0.0)
        assert "005930" in pt.portfolio.positions
        assert pt.portfolio.positions["005930"].qty == 10

    def test_buy_returns_order_fields(self):
        pt = self._make_trader()
        result = pt.buy("005930", "삼성전자", qty=5, price=70_000, slippage=0.0)
        assert result["type"] == "buy"
        assert result["code"] == "005930"
        assert result["qty"] == 5

    def test_buy_insufficient_cash(self):
        pt = self._make_trader(cash=100_000)
        result = pt.buy("005930", "삼성전자", qty=100, price=70_000, slippage=0.0)
        assert result["success"] is False
        assert "잔액 부족" in result["message"]

    def test_buy_adds_to_order_history(self):
        pt = self._make_trader()
        pt.buy("005930", "삼성전자", qty=5, price=70_000, slippage=0.0)
        assert len(pt.portfolio.order_history) == 1

    def test_buy_accumulate_same_code_avg_price(self):
        """동일 종목 2차 매수 시 평균 단가 재계산"""
        pt = self._make_trader()
        pt.buy("005930", "삼성전자", qty=10, price=70_000, slippage=0.0)
        pt.buy("005930", "삼성전자", qty=10, price=80_000, slippage=0.0)
        pos = pt.portfolio.positions["005930"]
        assert pos.qty == 20
        # 평균: (70000*10 + 80000*10) / 20 = 75000
        assert pos.avg_price == pytest.approx(75_000)

    def test_buy_accumulate_increments_round(self):
        pt = self._make_trader()
        pt.buy("005930", "삼성전자", qty=10, price=70_000, slippage=0.0)
        pt.buy("005930", "삼성전자", qty=5, price=75_000, slippage=0.0)
        pos = pt.portfolio.positions["005930"]
        assert pos.current_round == 2

    def test_buy_slippage_applied(self):
        """슬리피지가 적용되어 실제 체결가가 높아야 함"""
        pt = self._make_trader()
        result = pt.buy("005930", "삼성전자", qty=1, price=100_000, slippage=0.001)
        # actual_price = 100_000 * 1.001 = 100_100
        assert result["price"] == 100_100


# ═══════════════════════════════════════════════════════════
# PaperTrader.sell
# ═══════════════════════════════════════════════════════════

class TestPaperTraderSell:
    def _setup(self, initial_cash=10_000_000):
        """삼성전자 10주 보유 상태 셋업 (slippage=0)"""
        pt = PaperTrader(initial_cash=initial_cash)
        pt.buy("005930", "삼성전자", qty=10, price=70_000, slippage=0.0)
        return pt

    def test_sell_success(self):
        pt = self._setup()
        result = pt.sell("005930", qty=5, price=80_000, slippage=0.0)
        assert result["success"] is True

    def test_sell_not_held(self):
        pt = PaperTrader()
        result = pt.sell("999999", qty=1, price=10_000, slippage=0.0)
        assert result["success"] is False
        assert "보유 종목 없음" in result["message"]

    def test_sell_excess_qty(self):
        pt = self._setup()
        result = pt.sell("005930", qty=100, price=80_000, slippage=0.0)
        assert result["success"] is False
        assert "보유 수량 초과" in result["message"]

    def test_sell_increases_cash(self):
        pt = self._setup()
        before = pt.portfolio.cash
        pt.sell("005930", qty=5, price=80_000, slippage=0.0)
        assert pt.portfolio.cash > before

    def test_sell_all_removes_position(self):
        pt = self._setup()
        pt.sell("005930", qty=10, price=80_000, slippage=0.0)
        assert "005930" not in pt.portfolio.positions

    def test_sell_partial_reduces_qty(self):
        pt = self._setup()
        pt.sell("005930", qty=3, price=80_000, slippage=0.0)
        assert pt.portfolio.positions["005930"].qty == 7

    def test_sell_profit_calculation(self):
        """매도 수익 = (매도가 - 평균매수가) * 수량"""
        pt = self._setup()  # avg_price = 70_000
        result = pt.sell("005930", qty=5, price=80_000, slippage=0.0)
        # profit = (80000 - 70000) * 5 = 50000
        assert result["profit"] == pytest.approx(50_000)

    def test_sell_slippage_applied(self):
        """슬리피지가 적용되어 실제 체결가가 낮아야 함"""
        pt = self._setup()
        result = pt.sell("005930", qty=1, price=100_000, slippage=0.001)
        # actual_price = 100_000 * (1 - 0.001) = 99_900
        assert result["price"] == 99_900

    def test_sell_order_added_to_history(self):
        pt = self._setup()
        pt.sell("005930", qty=5, price=80_000, slippage=0.0)
        sell_orders = [o for o in pt.portfolio.order_history if o["type"] == "sell"]
        assert len(sell_orders) == 1

    def test_sell_pnl_pct_positive(self):
        pt = self._setup()  # avg=70000
        result = pt.sell("005930", qty=5, price=80_000, slippage=0.0)
        # (80000-70000)/70000 * 100 ≈ 14.28%
        assert result["pnl_pct"] > 0


# ═══════════════════════════════════════════════════════════
# PaperTrader.get_portfolio
# ═══════════════════════════════════════════════════════════

class TestPaperTraderGetPortfolio:
    def test_empty_portfolio_structure(self):
        pt = PaperTrader(initial_cash=10_000_000)
        result = pt.get_portfolio()
        assert "initial_cash" in result
        assert "cash" in result
        assert "total_value" in result
        assert "total_pnl" in result
        assert "total_pnl_pct" in result
        assert "positions" in result
        assert "order_count" in result
        assert "recent_orders" in result
        assert "is_running" in result

    def test_initial_pnl_zero(self):
        pt = PaperTrader(initial_cash=10_000_000)
        result = pt.get_portfolio()
        assert result["total_pnl"] == 0

    def test_positions_list_after_buy(self):
        pt = PaperTrader(initial_cash=10_000_000)
        pt.buy("005930", "삼성전자", qty=5, price=70_000, slippage=0.0)
        result = pt.get_portfolio()
        assert len(result["positions"]) == 1
        assert result["positions"][0]["code"] == "005930"

    def test_order_count_matches(self):
        pt = PaperTrader(initial_cash=10_000_000)
        pt.buy("005930", "삼성전자", qty=5, price=70_000, slippage=0.0)
        pt.buy("000660", "SK하이닉스", qty=3, price=120_000, slippage=0.0)
        result = pt.get_portfolio()
        assert result["order_count"] == 2

    def test_recent_orders_max_10(self):
        pt = PaperTrader(initial_cash=100_000_000)
        for i in range(15):
            pt.buy(f"{i:06d}", f"종목{i}", qty=1, price=1_000, slippage=0.0)
        result = pt.get_portfolio()
        assert len(result["recent_orders"]) <= 10

    def test_position_fields(self):
        pt = PaperTrader(initial_cash=10_000_000)
        pt.buy("005930", "삼성전자", qty=5, price=70_000, slippage=0.0)
        result = pt.get_portfolio()
        pos = result["positions"][0]
        assert "code" in pos
        assert "name" in pos
        assert "qty" in pos
        assert "avg_price" in pos
        assert "current_round" in pos
        assert "entry_time" in pos
