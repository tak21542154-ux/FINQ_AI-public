"""그리드 백테스트 — 가격을 모르면 성과를 만들지 않는다 (§178).

★고친 문제★
    그리드 전략은 첫 캔들 가격으로 매매 레벨을 짠다. 그런데 가격 필드를 못 읽으면
    **50,000,000 원을 가정**하고 있었다.

        first_price = float(candles[0].get("trade_price",
                            candles[0].get("close", 50000000)))   # ← 여기
        upper = first_price * (1 + ...)      # 이 가정 위에 그리드를 짠다

    실제 시세와 무관한 레벨에서 매매가 시뮬레이션되고, 거기서 나온 수익률이
    **진짜 백테스트 결과처럼** 화면에 표시된다. 고객은 그 숫자를 보고 전략을
    고른다 — 성과 지표를 지어내는 것은 가장 나쁜 종류의 거짓말이다.

    → 첫 가격을 못 읽으면 시뮬레이션하지 않고 빈 결과 + 사유를 돌려준다.

두 곳에 같은 코드가 있었다:
    app/api/routes/crypto.py           (_run_backtest_sim 의 grid 분기)
    app/api/routes/crypto_backtest.py  (simulate_grid)
"""

import pytest


class TestNoHardcodedPriceFallback:
    @pytest.mark.parametrize(
        "module_path",
        ["app/api/routes/crypto.py", "app/api/routes/crypto_backtest.py"],
    )
    def test_source_has_no_50m_default(self, module_path):
        """★핵심★ 5,000만원 가정이 되살아나면 안 된다.

        주석에 과거 사례를 적어두는 것은 허용 — 코드 줄만 검사한다.
        (앞서 문자열 검사로 내 주석에 걸린 적이 있다.)
        """
        from pathlib import Path

        root = Path(__file__).resolve().parents[1]
        src = (root / module_path).read_text(encoding="utf-8")
        offenders = []
        for i, line in enumerate(src.splitlines(), 1):
            s = line.strip()
            if s.startswith(("#", "*", '"""', "'''")):
                continue
            if "50000000" in s or "50_000_000" in s:
                offenders.append(f"{module_path}:{i}: {s}")
        assert not offenders, (
            "가격 기본값 5,000만원이 코드에 남아 있다:\n" + "\n".join(offenders)
        )


class TestSimulateGridRefusesWithoutPrice:
    """`simulate_grid` — 가격을 모르면 매매를 만들지 않는다."""

    def _run(self, candles):
        from app.api.routes.crypto_backtest import simulate_grid

        return simulate_grid(candles, 1_000_000.0, {"grid_count": 5})

    def test_empty_candles_returns_no_trades(self):
        final, trades, equity = self._run([])
        assert final == 1_000_000.0, "원금 그대로 — 없는 성과를 만들지 않는다"
        assert trades == []
        assert equity == []

    def test_candle_without_price_returns_no_trades(self):
        """가격 필드가 없는 캔들 — 예전에는 5,000만원을 가정했다."""
        final, trades, equity = self._run([{"volume": 100}, {"volume": 200}])
        assert final == 1_000_000.0
        assert trades == []

    @pytest.mark.parametrize("bad", [None, "", "abc", 0, -1])
    def test_unusable_price_values(self, bad):
        final, trades, _ = self._run([{"trade_price": bad}])
        assert final == 1_000_000.0
        assert trades == []

    def test_valid_price_still_simulates(self):
        """정상 캔들에서는 그대로 동작해야 한다(기능을 죽이지 않았는지)."""
        candles = [{"trade_price": 100.0 + i, "low_price": 99.0 + i, "high_price": 101.0 + i}
                   for i in range(30)]
        final, trades, equity = self._run(candles)
        assert equity, "정상 입력인데 시뮬레이션이 돌지 않았다"


class TestRunBacktestSimRefusesWithoutPrice:
    """`_run_backtest_sim` grid 분기 — 계약(필드)은 지키되 성과는 0."""

    def _run(self, candles):
        from app.api.routes.crypto import _run_backtest_sim

        return _run_backtest_sim("grid", candles, 1_000_000.0, {"grid_count": 5})

    def test_empty_candles(self):
        out = self._run([])
        assert out["available"] is False
        assert out["reason"]
        assert out["total_return_pct"] == 0.0
        assert out["trade_count"] == 0
        assert out["final_krw"] == 1_000_000

    def test_price_missing(self):
        out = self._run([{"volume": 1}])
        assert out["available"] is False
        assert out["trades"] == []

    def test_contract_fields_present(self):
        """호출부가 기대하는 필드가 빠지면 화면이 깨진다 — 계약은 지킨다."""
        out = self._run([])
        for k in ("strategy_type", "total_return_pct", "trade_count", "win_rate",
                  "max_drawdown_pct", "sharpe_ratio", "initial_krw", "final_krw", "trades"):
            assert k in out, f"'{k}' 누락 — 호출부가 KeyError 를 낸다"

    def test_valid_candles_still_work(self):
        candles = [{"trade_price": 1000.0 + i, "low_price": 990.0 + i, "high_price": 1010.0 + i}
                   for i in range(30)]
        out = self._run(candles)
        assert out.get("available") is not False, "정상 입력인데 거부됐다"
