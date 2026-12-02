"""성과 통계 — 승률이 실제보다 좋아 보이던 문제.

★무엇이 틀렸나★ 청산 판정을 `side == "sell"` 로 했다. 그래서
  · 강제청산(side='liquidation') — **항상 손실**
  · 숏 환매(side='buy' 인데 실현손익이 실린다)
두 가지가 승률 표본에서 통째로 빠졌다. 손실이 빠지므로 승률이 실제보다 높게
나왔다 — 모의가 실전보다 나아 보이는 지점이다.

★두 번째★ 거래내역은 500건에서 잘리는데 승률·평균손익·연습기간을 그 잘린
목록에서 셌다. 실현손익률은 전체 기준이라 **한 화면에서 기준이 섞였고**, 오래
연습한 사람의 '연습 기간' 이 실제보다 짧게 나왔다.
"""
from __future__ import annotations

import pytest

from app.engine.paper_account import MAX_TRADES, PaperAccount


def _trade(side, pnl, ts="2026-01-01T00:00:00+00:00", closing=None):
    t = {"side": side, "realized_pnl": pnl, "ts": ts, "code": "X"}
    if closing is not None:
        t["closing"] = closing
    return t


class TestSampleIncludesAllClosings:
    def test_liquidation_counts_as_loss(self):
        """★손실만 빼면 승률이 좋아 보인다★"""
        a = PaperAccount.from_dict({"trades": [
            _trade("sell", 100.0),
            _trade("liquidation", -70.0),
        ]})
        p = a.performance()
        assert p["closed_trades"] == 2
        assert p["losses"] == 1
        assert p["win_rate"] == 50.0

    def test_short_cover_counts(self):
        """숏 환매는 side='buy' 다 — side 로 판정하면 통째로 빠진다."""
        a = PaperAccount.from_dict({"trades": [
            _trade("sell", 100.0),
            _trade("buy", -80.0),          # 숏 환매 손실
        ]})
        p = a.performance()
        assert p["closed_trades"] == 2
        assert p["win_rate"] == 50.0

    def test_entry_buy_is_not_a_closing(self):
        """진입 매수는 청산이 아니다 — 실현손익이 0 이다."""
        a = PaperAccount.from_dict({"trades": [
            _trade("buy", 0.0),
            _trade("sell", 50.0),
        ]})
        assert a.performance()["closed_trades"] == 1

    def test_old_rule_would_have_said_100_percent(self):
        """예전 규칙과의 차이를 못박는다 — 100% 가 33% 가 된다."""
        a = PaperAccount.from_dict({"trades": [
            _trade("buy", 0.0),
            _trade("sell", 100.0),
            _trade("buy", -80.0),
            _trade("liquidation", -70.0),
        ]})
        p = a.performance()
        old_rule = [t for t in a.trades if t["side"] == "sell"]
        assert len(old_rule) == 1, "예전 규칙 표본"
        assert p["closed_trades"] == 3
        assert p["win_rate"] == pytest.approx(33.33, abs=0.01)


class TestSurvivesTruncation:
    def test_stats_outlive_trimmed_history(self):
        """★500건에서 잘려도 통계는 전체★"""
        a = PaperAccount(cash=1_000_000.0, seed_cash=1_000_000.0)
        for i in range(MAX_TRADES + 50):
            a._bump_stats(10.0 if i % 2 == 0 else -5.0, True)
            a.trades.append(_trade("sell", 10.0 if i % 2 == 0 else -5.0, closing=True))
            if len(a.trades) > MAX_TRADES:
                a.trades = a.trades[-MAX_TRADES:]
        p = a.performance()
        assert len(a.trades) == MAX_TRADES, "내역은 잘린다"
        assert p["closed_trades"] == MAX_TRADES + 50, "통계는 잘리지 않는다"
        assert p["history_truncated"] is True
        assert p["trades_kept"] == MAX_TRADES

    def test_first_trade_ts_survives(self):
        """연습 기간이 잘린 뒤의 첫 거래로 계산되면 실제보다 짧아진다."""
        a = PaperAccount()
        a.first_trade_ts = "2026-01-01T00:00:00+00:00"
        a.trades = [_trade("sell", 1.0, ts="2026-08-01T00:00:00+00:00", closing=True)]
        assert a.performance()["days_active"] > 200

    def test_stats_round_trip(self):
        """저장하지 않으면 다음 조회에 다시 잘린 목록에서 세게 된다."""
        a = PaperAccount()
        a._bump_stats(30.0, True)
        a._bump_stats(-10.0, True)
        b = PaperAccount.from_dict(a.to_dict())
        assert b.closed_count == 2
        assert b.win_count == 1 and b.loss_count == 1
        assert b.win_sum == pytest.approx(30.0)
        assert b.loss_sum == pytest.approx(-10.0)
        assert b.first_trade_ts == a.first_trade_ts


class TestBackfill:
    def test_old_account_without_stats_is_restored(self):
        """집계 필드가 없던 계좌도 남아 있는 내역에서 복원한다."""
        a = PaperAccount.from_dict({"trades": [
            _trade("sell", 20.0), _trade("liquidation", -5.0),
        ]})
        assert a.closed_count == 2
        assert a.win_count == 1 and a.loss_count == 1

    def test_saved_stats_are_not_overwritten(self):
        """저장된 집계가 있으면 내역으로 덮어쓰지 않는다 — 잘린 내역이 더 작다."""
        a = PaperAccount.from_dict({
            "trades": [_trade("sell", 20.0, closing=True)],
            "stats": {"closed": 999, "wins": 600, "losses": 399,
                      "win_sum": 6000.0, "loss_sum": -3000.0,
                      "first_trade_ts": "2026-01-01T00:00:00+00:00"},
        })
        assert a.closed_count == 999
        assert a.performance()["win_rate"] == pytest.approx(60.06, abs=0.01)


class TestProfitFactor:
    def test_uses_cumulative_sums(self):
        a = PaperAccount()
        a._bump_stats(100.0, True)
        a._bump_stats(-50.0, True)
        assert a.performance()["profit_factor"] == pytest.approx(2.0)

    def test_none_without_losses(self):
        """손실이 없으면 손익비를 만들 수 없다 — 무한대를 지어내지 않는다."""
        a = PaperAccount()
        a._bump_stats(100.0, True)
        assert a.performance()["profit_factor"] is None


class TestMddHonesty:
    """★MDD 는 '우리가 본 최저점' 이다★

    총자산 시계열은 사용자가 화면을 열 때 기록된다. 하루에 두 번만 열어 본 사람은
    그 사이의 더 깊은 하락이 기록되지 않아 MDD 가 실제보다 작게 나온다.
    실전보다 좋아 보이는 방향이라 반드시 밝혀야 한다.
    """

    def test_sampling_limit_is_disclosed(self):
        a = PaperAccount()
        a.equity_curve = [{"total_asset": 100.0, "ts": "a"},
                          {"total_asset": 80.0, "ts": "b"}]
        p = a.performance()
        assert p["max_drawdown_pct"] == pytest.approx(-20.0)
        assert p["mdd_sampled"] is True
        assert "화면을 연 시점" in p["notice_mdd"]

    def test_no_curve_says_why(self):
        p = PaperAccount().performance()
        assert p["max_drawdown_pct"] is None
        assert "기록이 없어" in p["notice_mdd"]

    def test_partial_points_excluded(self):
        """평가가 온전하지 않은 시점을 섞으면 없는 낙폭이 생긴다."""
        a = PaperAccount()
        a.equity_curve = [
            {"total_asset": 100.0, "ts": "a"},
            {"total_asset": 10.0, "ts": "b", "partial": True},   # 일부 종목 평가 실패
            {"total_asset": 95.0, "ts": "c"},
        ]
        assert a.performance()["max_drawdown_pct"] == pytest.approx(-5.0)

    def test_equity_truncation_is_disclosed(self):
        """★잘림도 같은 한계라 한 문장에 담는다★ 화면마다 문구를 조립하게 두면
        말이 갈리고, 백엔드 설명이 바뀌어도 옛말이 남는다."""
        from app.engine.paper_account import MAX_EQUITY_POINTS

        a = PaperAccount()
        a.equity_curve = [{"total_asset": 100.0 - i * 0.01, "ts": str(i)}
                          for i in range(MAX_EQUITY_POINTS)]
        p = a.performance()
        assert p["equity_truncated"] is True
        assert "기록 상한" in p["notice_mdd"], "잘림을 안내에 담지 않았다"

    def test_short_curve_has_no_truncation_wording(self):
        a = PaperAccount()
        a.equity_curve = [{"total_asset": 100.0, "ts": "a"},
                          {"total_asset": 90.0, "ts": "b"}]
        p = a.performance()
        assert p["equity_truncated"] is False
        assert "기록 상한" not in p["notice_mdd"]
