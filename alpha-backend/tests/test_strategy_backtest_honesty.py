"""전략 설정창 [백테스트] §178 회귀 고정.

두 엔드포인트가 난수로 '백테스트 성적'을 만들어 반환하고 있었다.

① `POST /api/strategy/backtest`
     random.seed(hash(stock_code))
     outcome = random.gauss(target_profit * 0.4, target_profit * 1.2)  ×30건
   → 승률·총수익률·MDD·평균수익 산출. **목표수익률을 높게 넣을수록 성적이
     좋아 보이는** 구조였고(난수 평균 = 목표의 0.4배), 종목코드는 시드로만
     쓰여 실제 그 종목 과거와 무관했다. `ok: true` 라 성공한 백테스트로 보였다.

② `POST /api/strategy/sub/{id}/backtest`
   전략 유형별 승률을 **하드코딩**(momentum 55 / trailing 52 / grid 60 / dca 65)
   해두고 `random.gauss(base_return, 2.0)` 로 30건을 생성 → "DCA 승률 65%" 같은
   근거 없는 성과 수치가 나왔다.

※도달성: 데스크톱·모바일·어드민 어디에도 이 두 경로 호출자는 없다(실사용 클라이언트는
  `/api/backtest/run`·`/api/backtest/simulate` 를 쓴다). 즉 **잠재 결함**이지
  실고객 노출이 확인된 건은 아니다 — 그래도 등록된 엔드포인트라 제거한다.
"""

import ast
import inspect
from unittest.mock import patch

import pytest

from app.api.routes import strategy as strategy_routes
from app.api.routes import strategy_main_sub as sub_routes
from app.engine.backtester import BacktestResult


class TestNoFabricatedBacktest:
    def test_no_random_calls_in_strategy_route(self):
        tree = ast.parse(inspect.getsource(strategy_routes))
        offenders = [
            ast.unparse(n.func)
            for n in ast.walk(tree)
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and ast.unparse(n.func).startswith("random.")
        ]
        assert offenders == [], f"난수 호출 잔존: {offenders}"

    def test_no_random_calls_in_sub_strategy_route(self):
        tree = ast.parse(inspect.getsource(sub_routes))
        offenders = [
            ast.unparse(n.func)
            for n in ast.walk(tree)
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and ast.unparse(n.func).startswith("random.")
        ]
        assert offenders == [], f"난수 호출 잔존: {offenders}"

    def test_no_hardcoded_win_rates(self):
        """전략 유형별 승률 하드코딩(base_win)이 되살아나면 안 된다."""
        src = inspect.getsource(sub_routes)
        assert "base_win" not in src


class TestStrategyBacktestUsesRealEngine:
    """`/api/strategy/backtest` 는 실 백테스트 엔진에 위임한다."""

    def _call(self, monkeypatch, engine_result):
        import app.engine.backtester as bt

        monkeypatch.setattr(bt, "run_backtest", lambda *a, **k: engine_result)

        class _U:
            id = 1

        return strategy_routes.run_backtest(
            data={"stock_code": "005930", "settings": {"targetProfit": 5.0}},
            current_user=_U(),
            db=None,
        )

    def test_reports_unavailable_when_no_real_data(self, monkeypatch):
        """★핵심★ 실데이터가 없으면 성과 수치를 만들지 않는다."""
        out = self._call(
            monkeypatch,
            BacktestResult(data_source="none", note="실데이터를 조회할 수 없어..."),
        )
        assert out["available"] is False
        assert out["data_source"] == "none"
        # 0 이 아니라 null — 0% 는 '성과 없음'으로 오해된다.
        assert out["win_rate"] is None
        assert out["total_return"] is None
        assert out["max_drawdown"] is None

    def test_reports_real_metrics_when_available(self, monkeypatch):
        out = self._call(
            monkeypatch,
            BacktestResult(
                data_source="real", total_trades=12, win_rate=58.3,
                total_return_pct=7.25, max_drawdown=-4.1, avg_profit=1.2,
            ),
        )
        assert out["available"] is True
        assert out["data_source"] == "real"
        assert out["win_rate"] == 58.3
        assert out["total_return"] == 7.25
        assert out["trade_count"] == 12

    def test_zero_trades_is_not_reported_as_success(self, monkeypatch):
        """실데이터는 있으나 조건 미충족으로 거래 0건 → 성과 수치 없음."""
        out = self._call(monkeypatch, BacktestResult(data_source="real", total_trades=0))
        assert out["available"] is False
        assert out["win_rate"] is None

    def test_requires_stock_code(self):
        from fastapi import HTTPException

        class _U:
            id = 1

        with pytest.raises(HTTPException) as exc:
            strategy_routes.run_backtest(
                data={"stock_code": "", "settings": {}}, current_user=_U(), db=None
            )
        assert exc.value.status_code == 400

    def test_stop_loss_sign_converted_for_engine(self, monkeypatch):
        """설정창은 손절을 양수(5.0)로 주고 엔진은 음수(-5.0) 규약이다."""
        import app.engine.backtester as bt

        captured = {}

        def _spy(params, **kw):
            captured["stop_loss"] = params.stop_loss
            return BacktestResult(data_source="real", total_trades=1)

        monkeypatch.setattr(bt, "run_backtest", _spy)

        class _U:
            id = 1

        strategy_routes.run_backtest(
            data={"stock_code": "005930", "settings": {"stopLoss": 5.0}},
            current_user=_U(), db=None,
        )
        assert captured["stop_loss"] == -5.0


class TestSubStrategyBacktestDeclaresUnimplemented:
    def test_returns_unavailable_with_reason(self):
        class _U:
            id = 1

        class _Data:
            config = {}
            invest_amount = 1_000_000
            type = "dca"
            shcode = "005930"

        class _DB:
            def query(self, *a, **k):
                return self

            def filter(self, *a, **k):
                return self

            def first(self):
                return object()  # 전략 존재

        out = sub_routes.backtest_sub_strategy(
            strategy_id=1, data=_Data(), current_user=_U(), db=_DB()
        )
        assert out["available"] is False
        assert "dca" in out["reason"]
        assert out["win_rate"] is None
        assert out["sharpe_ratio"] is None
        assert out["trade_count"] == 0

    def test_missing_strategy_is_404(self):
        from fastapi import HTTPException

        class _U:
            id = 1

        class _Data:
            config = {}
            invest_amount = 1
            type = "grid"
            shcode = "005930"

        class _DB:
            def query(self, *a, **k):
                return self

            def filter(self, *a, **k):
                return self

            def first(self):
                return None

        with pytest.raises(HTTPException) as exc:
            sub_routes.backtest_sub_strategy(
                strategy_id=99, data=_Data(), current_user=_U(), db=_DB()
            )
        assert exc.value.status_code == 404
