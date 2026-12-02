"""KIS 실주문 검증 스크립트의 가격·종목·휴장 판정 (scripts/verify_kis_real.py).

`.ai-team/KIS_VERIFY.md` 에 남은 09-21~10-26 5회 연속 실패를 그대로 재현해
고친 판정이 그 회차들을 통과시키는지 본다. 네트워크·실계좌는 쓰지 않는다.
"""
import importlib.util
from datetime import datetime
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "verify_kis_real", Path(__file__).resolve().parents[1] / "scripts" / "verify_kis_real.py")
vkr = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(vkr)


def _valid_tick(p: int) -> bool:
    return p % vkr.tick_size(p) == 0


class TestTicks:
    @pytest.mark.parametrize("price,tick", [
        (1_999, 1), (2_000, 5), (4_995, 5), (5_000, 10), (19_990, 10), (20_000, 50),
        (49_950, 50), (50_000, 100), (199_900, 100), (200_000, 500), (499_500, 500), (500_000, 1000),
    ])
    def test_krx_2023_tick_table(self, price, tick):
        assert vkr.tick_size(price) == tick

    def test_lower_limit_rounds_up(self):
        # 기준가 215,000 → ×0.7 = 150,500 (100원 단위 그대로)
        assert vkr.lower_limit(215_000) == 150_500
        # 기준가 211,500 → ×0.7 = 148,050 → 올림 148,100
        assert vkr.lower_limit(211_500) == 148_100


class TestNoFillPrices:
    def test_1026_failure_reproduced_and_fixed(self):
        """10-26: 현재가 212,000 · 전일 대비 -3,000(기준가 215,000).
        옛 계산 round_tick(212,000×0.7)=148,400 < 하한가 150,500 → 「하한가 미만」."""
        old = vkr.round_tick(212_000 * 0.7)
        assert old < vkr.lower_limit(215_000)
        low, low2 = vkr.plan_no_fill_prices(212_000, -3_000)
        assert low >= vkr.lower_limit(215_000)
        assert low2 > low

    def test_sign_of_change_not_assumed(self):
        """prdy_vrss 부호를 몰라도(부호 없이 3,000 이 와도) 하한가 위로 낸다."""
        low, _ = vkr.plan_no_fill_prices(212_000, 3_000)
        assert low >= vkr.lower_limit(215_000)

    def test_prices_are_valid_ticks_across_boundary(self):
        for price in (285_000, 286_000, 72_000, 71_500, 28_700, 7_150, 2_900):
            for chg in (0, -1_000, 1_000):
                plan = vkr.plan_no_fill_prices(price, chg)
                if plan is None:
                    continue
                low, low2 = plan
                assert _valid_tick(low), (price, chg, low)
                assert _valid_tick(low2), (price, chg, low2)

    def test_far_below_market_so_it_cannot_fill(self):
        low, low2 = vkr.plan_no_fill_prices(212_000, -3_000)
        assert low2 <= 212_000 * 0.95

    def test_near_limit_down_skips_rather_than_risk_fill(self):
        # 기준가 300,000 · 하한가 210,000 · 현재가 211,000(하한가 근처) → 내지 않는다
        assert vkr.plan_no_fill_prices(211_000, -89_000) is None

    def test_no_price_no_plan(self):
        assert vkr.plan_no_fill_prices(0, 0) is None


class TestPickSymbol:
    def test_0921_budget_picks_affordable_symbol_for_fill(self):
        """09-21: 예수금 199,654 · 삼성전자 269,000 — 1주 실체결이 원천 불가였다."""
        quotes = {"005930": (269_000.0, -1_000.0), "069500": (38_000.0, 100.0)}
        code, why = vkr.pick_symbol(quotes, 199_654)
        assert code == "069500"
        assert "실체결 가능" in why

    def test_keeps_first_candidate_when_affordable(self):
        quotes = {"005930": (60_000.0, 0.0), "069500": (38_000.0, 0.0)}
        assert vkr.pick_symbol(quotes, 199_654)[0] == "005930"

    def test_falls_back_to_no_fill_only_when_nothing_fillable(self):
        quotes = {"005930": (212_000.0, -3_000.0)}
        code, why = vkr.pick_symbol(quotes, 199_654)
        assert code == "005930"
        assert "체결 없는 검증만" in why

    def test_nothing_affordable_is_reported_not_guessed(self):
        quotes = {"005930": (2_000_000.0, 0.0)}
        assert vkr.pick_symbol(quotes, 199_654)[0] == ""

    def test_no_quotes(self):
        assert vkr.pick_symbol({}, 199_654)[0] == ""


class TestHoliday:
    def test_1005_substitute_holiday_is_skipped(self):
        """10-05(개천절 대체공휴일): 「장운영일자가 주문일과 상이합니다」로 실패했던 날."""
        assert vkr.today_closed_reason(datetime(2026, 10, 5, 9, 5, tzinfo=vkr.KST)) == "개천절 대체공휴일"

    def test_weekend(self):
        assert vkr.today_closed_reason(datetime(2026, 11, 7, 9, 5, tzinfo=vkr.KST)) == "주말"

    def test_regular_monday_is_open(self):
        assert vkr.today_closed_reason(datetime(2026, 11, 9, 9, 5, tzinfo=vkr.KST)) is None

    def test_broker_holiday_rejection_message(self):
        assert vkr.is_holiday_rejection("장운영일자가 주문일과 상이합니다")
        assert not vkr.is_holiday_rejection("주문가격이 하한가 미만입니다.")
        assert not vkr.is_holiday_rejection("")


class TestMainWithoutKeys:
    def test_missing_keys_exit_2(self, monkeypatch):
        import asyncio
        for k in ("KIS_APP_KEY", "KIS_APP_SECRET", "KIS_ACCOUNT_NO"):
            monkeypatch.delenv(k, raising=False)
        assert asyncio.run(vkr.main()) == 2
