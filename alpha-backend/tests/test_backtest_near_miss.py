"""거래 0건일 때 '기준에 얼마나 가까웠는가' 를 엔진이 함께 낸다.

★왜 이 테스트가 필요한가★ 화면은 이미 "한 번도 사지 않았습니다" 까지는 말한다
(`backtestPreviewStats.ts`). 그런데 고객이 다음에 무엇을 바꿔야 하는지 — 임계가를
얼마나 움직여야 한 번이라도 걸리는지 — 는 어디에도 없었다. 엔진은 그 답을
`_strategy_signals` 에서 계산해 놓고 불리언만 남기고 버렸다.

여기서 못 박는 것은 두 가지다.
  1) 버리던 값이 실제로 응답에 실린다(그리고 그 값이 맞다).
  2) 근거가 없는 경우에는 **아무 말도 하지 않는다**(§178) — condition 타입,
     market 진입, RSI 미산출, 그리고 거래가 있는 결과.
"""
from app.services.backtest.engine import run_backtest


def _rising(n: int = 30, base: float = 100.0):
    """종가가 base..base+n-1 로 단조 상승하는 봉. 최저=base, 최고=base+n-1."""
    return [
        {"date": f"2026-08-{i + 1:02d}", "open": base + i, "high": base + i + 1,
         "low": base + i - 1, "close": base + i, "volume": 1000}
        for i in range(n)
    ]


class TestNearMissIsReported:
    def test_price_below_reports_lowest_close(self):
        r = run_backtest(_rising(), {"type": "strategy",
                                     "entry": {"type": "price_below", "value": 50}}, "1d")
        assert r["status"] == "ok" and r["trade_count"] == 0
        nm = r["near_miss"]
        assert nm["metric"] == "close" and nm["op"] == "below"
        assert nm["value"] == 100.0        # 기간 최저 종가
        assert nm["threshold"] == 50.0
        assert nm["gap"] == 50.0           # 기준까지 모자랐던 만큼
        assert nm["date"] == "2026-08-01"  # 그 봉의 날짜

    def test_price_above_reports_highest_close(self):
        r = run_backtest(_rising(), {"type": "strategy",
                                     "entry": {"type": "price_above", "value": 500}}, "1d")
        nm = r["near_miss"]
        assert nm["op"] == "above"
        assert nm["value"] == 129.0        # 기간 최고 종가
        assert nm["gap"] == 371.0
        assert nm["date"] == "2026-08-30"

    def test_rsi_below_reports_lowest_rsi(self):
        r = run_backtest(_rising(), {"type": "strategy",
                                     "entry": {"type": "rsi_below", "value": 5}}, "1d")
        assert r["trade_count"] == 0
        nm = r["near_miss"]
        assert nm["metric"] == "rsi" and nm["op"] == "below"
        assert nm["threshold"] == 5.0
        assert nm["gap"] == round(abs(nm["value"] - 5.0), 6)
        assert nm["date"]

    def test_gap_matches_value_and_threshold(self):
        """고객이 임계가를 얼마나 움직여야 하는지가 gap 이다 — 값끼리 어긋나면 안 된다."""
        r = run_backtest(_rising(), {"type": "strategy",
                                     "entry": {"type": "price_below", "value": 88}}, "1d")
        nm = r["near_miss"]
        assert nm["gap"] == round(abs(nm["value"] - nm["threshold"]), 6)


class TestNearMissIsOmittedWithoutGrounds:
    """근거가 없으면 필드를 아예 안 낸다 — 지어낸 값으로 고객을 움직이지 않는다(§178)."""

    def test_no_near_miss_when_trades_exist(self):
        r = run_backtest(_rising(), {"type": "strategy",
                                     "entry": {"type": "price_below", "value": 200}}, "1d")
        assert r["trade_count"] > 0
        assert "near_miss" not in r

    def test_no_near_miss_for_condition_rules(self):
        """규칙이 여러 개면 '가장 가까웠던 것' 이 하나로 정해지지 않는다."""
        r = run_backtest(
            _rising(40),
            {"type": "condition",
             "rules": [{"indicator": "rsi", "op": "<", "value": 5, "params": {"period": 14}}]},
            "1d",
        )
        assert r["status"] == "ok" and r["trade_count"] == 0
        assert "near_miss" not in r

    def test_no_near_miss_for_market_entry(self):
        """즉시진입은 신호가 늘 참이라 0건이 나올 수 없다 — 붙일 자리가 없다."""
        r = run_backtest(_rising(), {"type": "strategy", "entry": {"type": "market"}}, "1d")
        assert r["trade_count"] > 0
        assert "near_miss" not in r


class TestNearMissDoesNotChangeNumbers:
    """근거만 더한다 — 성과 숫자는 한 값도 안 바뀐다."""

    def test_stats_identical_to_before(self):
        r = run_backtest(_rising(), {"type": "strategy",
                                     "entry": {"type": "price_below", "value": 50}}, "1d")
        assert r["trade_count"] == 0
        assert r["win_count"] == 0 and r["loss_count"] == 0
        assert r["win_rate"] == 0.0
        assert r["total_return_pct"] == 0.0
        assert r["avg_return_pct"] == 0.0
        assert r["trades"] == []
        assert r["period"]["bars"] == 30
