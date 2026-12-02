"""모의투자 성과 통계 — 잘한 척도, 못한 척도 하지 않는다.

★§178 — 성과 지표에서 특히 조심해야 하는 것★
    ① **표본이 적으면 승률은 무의미하다.** 1건 이기고 "승률 100%" 라고 띄우면
       고객은 그것을 실력으로 읽는다. `reliable` 로 구분해 화면이 단정하지
       못하게 한다.
    ② **청산된 매도만** 승률에 넣는다. 보유 중인 종목의 평가손익은 확정이 아니다.
       손실 난 종목을 안 팔고 버티면 승률이 100% 로 보이는 고전적 착시가 있다.
    ③ **최대낙폭은 평가가 온전했던 시점만**으로 계산한다. 시세를 못 가져와
       일부 종목이 빠진 시점을 섞으면 **없는 낙폭**이 생긴다.
    ④ 자산 시계열의 점 간격은 일정하지 않다(조회 시점 기록). 균등 간격인 척
       보간하면 곡선 모양이 거짓이 된다 — 그래서 ts 를 그대로 담는다.
"""

import pytest

from app.engine.paper_account import (
    MIN_TRADES_FOR_STATS,
    PaperAccount,
)
from app.engine.paper_fill import MarketSnapshot


def _snap(last=10_000):
    return MarketSnapshot(code="005930", last_price=last, source="test")


def _acct():
    return PaperAccount(commission_rate=0.0, sell_tax_rate=0.0)


def _round_trip(a, buy_at, sell_at, qty=10, code="005930"):
    a.place_order(code, "buy", qty, _snap(buy_at), "시장가")
    a.place_order(code, "sell", qty, _snap(sell_at), "시장가")


class TestWinRate:
    def test_counts_only_closed_trades(self):
        """★핵심★ 안 판 종목은 승률에 들어가지 않는다."""
        a = _acct()
        _round_trip(a, 10_000, 11_000)          # 청산 1건 (이익)
        a.place_order("000660", "buy", 10, _snap(20_000), "시장가")  # 미청산

        p = a.performance()
        assert p["closed_trades"] == 1
        assert p["wins"] == 1
        assert p["excludes_open_positions"] is True
        assert p["notice_open"]

    def test_losses_are_counted(self):
        a = _acct()
        _round_trip(a, 10_000, 9_000)
        p = a.performance()
        assert p["losses"] == 1
        assert p["win_rate"] == 0.0
        assert p["realized_pnl"] < 0

    def test_win_rate_math(self):
        a = _acct()
        for _ in range(3):
            _round_trip(a, 10_000, 11_000)
        _round_trip(a, 10_000, 9_000)
        p = a.performance()
        assert p["closed_trades"] == 4
        assert p["win_rate"] == 75.0

    def test_no_trades_gives_none_not_zero(self):
        """거래가 없는데 '승률 0%' 라고 하면 '다 졌다' 로 읽힌다."""
        p = _acct().performance()
        assert p["win_rate"] is None
        assert p["closed_trades"] == 0


class TestReliability:
    def test_small_sample_is_flagged_unreliable(self):
        """★핵심★ 1건 이기고 '승률 100%' 라고 단정하지 않는다."""
        a = _acct()
        _round_trip(a, 10_000, 11_000)
        p = a.performance()
        assert p["win_rate"] == 100.0
        assert p["reliable"] is False
        assert p["notice"], "왜 못 믿는지 설명이 있어야 한다"

    def test_enough_sample_is_reliable(self):
        a = _acct()
        for _ in range(MIN_TRADES_FOR_STATS):
            _round_trip(a, 10_000, 11_000)
        p = a.performance()
        assert p["reliable"] is True
        assert p["notice"] == ""

    def test_threshold_is_the_boundary(self):
        a = _acct()
        for _ in range(MIN_TRADES_FOR_STATS - 1):
            _round_trip(a, 10_000, 11_000)
        assert a.performance()["reliable"] is False


class TestProfitFactor:
    def test_computed_from_wins_and_losses(self):
        a = _acct()
        _round_trip(a, 10_000, 11_000)   # +10,000
        _round_trip(a, 10_000, 9_500)    # -5,000
        p = a.performance()
        assert p["profit_factor"] == pytest.approx(2.0)

    def test_none_when_no_losses(self):
        """손실이 없으면 손익비는 정의되지 않는다 — 무한대라고 쓰지 않는다."""
        a = _acct()
        _round_trip(a, 10_000, 11_000)
        assert a.performance()["profit_factor"] is None


class TestEquityCurve:
    def test_records_point_on_valuation(self):
        a = _acct()
        a.record_equity(a.valuation({}))
        assert len(a.equity_curve) == 1
        assert a.equity_curve[0]["total_asset"] > 0
        assert "ts" in a.equity_curve[0]

    def test_partial_valuation_is_marked(self):
        """★핵심★ 일부 종목이 빠진 시점은 그렇다고 남긴다."""
        a = _acct()
        a.place_order("005930", "buy", 10, _snap(10_000), "시장가")
        a.record_equity(a.valuation({}))       # 현재가 없음 → partial
        assert a.equity_curve[-1]["partial"] is True

    def test_same_minute_is_deduped(self):
        a = _acct()
        for _ in range(5):
            a.record_equity(a.valuation({}))
        assert len(a.equity_curve) == 1, "같은 분 안에서는 마지막 값만"

    def test_curve_is_capped(self):
        from app.engine.paper_account import MAX_EQUITY_POINTS

        a = _acct()
        a.equity_curve = [
            {"ts": f"2026-01-01T00:{i % 60:02d}:00+00:00", "total_asset": 1.0,
             "cash": 1.0, "stock_value": 0.0, "partial": False}
            for i in range(MAX_EQUITY_POINTS + 50)
        ]
        a.record_equity(a.valuation({}))
        assert len(a.equity_curve) <= MAX_EQUITY_POINTS


class TestMaxDrawdown:
    def _curve(self, values, partial_flags=None):
        a = _acct()
        flags = partial_flags or [False] * len(values)
        a.equity_curve = [
            {"ts": f"2026-01-0{i + 1}T00:00:00+00:00", "total_asset": v,
             "cash": v, "stock_value": 0.0, "partial": f}
            for i, (v, f) in enumerate(zip(values, flags))
        ]
        return a

    def test_drawdown_from_peak(self):
        a = self._curve([10_000_000, 12_000_000, 9_000_000])
        assert a.performance()["max_drawdown_pct"] == pytest.approx(-25.0)

    def test_no_drawdown_when_monotonic(self):
        a = self._curve([10_000_000, 11_000_000, 12_000_000])
        assert a.performance()["max_drawdown_pct"] == 0.0

    def test_partial_points_are_excluded(self):
        """★핵심★ 일부 종목이 빠진 시점을 섞으면 없는 낙폭이 생긴다."""
        # 가운데 값이 낮은 이유가 '평가 누락' 이라면 낙폭이 아니다.
        a = self._curve(
            [10_000_000, 1_000_000, 10_000_000],
            partial_flags=[False, True, False],
        )
        assert a.performance()["max_drawdown_pct"] == 0.0

    def test_none_when_no_clean_points(self):
        a = self._curve([10_000_000], partial_flags=[True])
        assert a.performance()["max_drawdown_pct"] is None


class TestPersistence:
    def test_curve_survives_roundtrip(self):
        a = _acct()
        a.record_equity(a.valuation({}))
        b = PaperAccount.from_dict(a.to_dict())
        assert len(b.equity_curve) == 1

    def test_broken_points_dropped(self):
        acc = PaperAccount.from_dict({
            "cash": 1_000_000,
            "equity_curve": [
                {"ts": "2026-01-01T00:00:00+00:00", "total_asset": 1.0},
                {"total_asset": 2.0},   # ts 없음
                "쓰레기",
            ],
        })
        assert len(acc.equity_curve) == 1
