"""백테스트 FDR 일봉 로더의 «벽시계 예산» — 멎은 시세 출처가 백엔드를 붙잡지 못하게 한다.

★지어낸 문제가 아니다★ `aa9cdea43`(시세 라우터)·`814676f7b`(스크린샷 제안)가 같은 병을
두 곳에서 닫으면서 「아직 안 센 FDR 세 자리」를 BACKLOG `ᶠᵈʳ-c¹` 로 남겼다. 그 셋 중
`app/engine/backtester._load_real_prices` 를 세어 보니 — 타임아웃이 없을 뿐 아니라,
부르는 자리 하나가 **`async def` 안에서 그대로** 부르고 있었다:

    app/api/routes/backtest.py:124  async def api_run_backtest(...):
    app/api/routes/backtest.py:131      result = run_backtest(params, ...)   # ← 동기

즉 FDR 상대가 답을 멈추면 그 한 번이 **이벤트 루프 전체**를 붙잡아, 주문·잔고를 포함한
모든 고객 요청이 함께 멎는다. (`routes/strategy.py:290` 은 동기 라우트라 워커 스레드를,
`routes/backtest_engine.py:189` 는 `to_thread` 스레드를 영영 붙잡는다.)

여기서 재는 것은 셋이다.
 ⑴ 예산을 넘긴 호출은 **예산 안에** 돌아온다(영영 붙잡지 않는다).
 ⑵ 그 회에 고객이 받는 것은 **이미 있던 정직한 사유** 다 — 새 말도, 가짜 수익도 없다.
 ⑶ 백테스트 풀은 스크린샷 제안(`ai`) 풀과 **다른 풀**이다 — 멎은 백테스트 하나가
    남의 예산을 먹으면 안 된다.
"""
import sys
import threading
import time
import types

import pytest
from fastapi.testclient import TestClient

from app.engine import backtester


class _StuckFdr:
    """DataReader 가 «안 돌아오는» FDR. 실제 망을 타지 않는다.

    ★시험이 끝나면 반드시 놓아 준다★ 예산을 넘긴 호출은 운영에서도 배경에 남아 마저
    도는데(그것이 이 안전장치의 값이다 — 풀을 묶어 가둔다), 시험판에 그대로 두면
    다음 시험이 그 풀을 기다리다 빈손으로 끝난다(`test_market_fdr_budget` 이 실제로 겪었다).
    """

    def __init__(self):
        self.calls = 0
        self.released = threading.Event()

    def DataReader(self, *args, **kwargs):  # noqa: N802 — FDR 의 이름 그대로
        self.calls += 1
        self.released.wait(timeout=30.0)  # 사고가 나도 영영 남지 않게 상한을 둔다
        raise RuntimeError("시세 조회 실패(시험용 — 이 값은 어디에도 안 쓰인다)")

    def release(self):
        self.released.set()


@pytest.fixture
def stuck_fdr(monkeypatch):
    """멎은 FDR 를 `sys.modules` 에 끼운다(로더가 함수 안에서 지연 import 한다)."""
    stuck = _StuckFdr()
    fake = types.ModuleType("FinanceDataReader")
    fake.DataReader = stuck.DataReader
    monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
    monkeypatch.setattr(backtester, "FDR_TIMEOUT_SEC", 0.5)
    yield stuck
    stuck.release()
    time.sleep(0.05)  # 배경 스레드가 빠져나갈 틈


# ── ⑴ 예산 자체 ──────────────────────────────────────────────────────────────

class TestLoaderBudget:
    def test_stuck_source_returns_none_within_budget(self, stuck_fdr):
        began = time.monotonic()
        rows = backtester._load_real_prices("005930", 90)
        elapsed = time.monotonic() - began
        assert rows is None
        # 예산의 몇 배가 아니라 «예산 안팎» 에 돌아와야 한다.
        assert elapsed < 5.0, f"예산을 넘겨도 {elapsed:.1f}초나 붙잡았다"
        assert stuck_fdr.calls == 1

    def test_zero_budget_runs_inline(self, monkeypatch):
        """`BACKTEST_FDR_TIMEOUT_SEC=0` 은 안전장치를 끄는 손잡이다(종전 동작)."""
        seen = {}
        fake = types.ModuleType("FinanceDataReader")

        def _reader(code, start):
            seen["thread"] = threading.current_thread().name
            raise RuntimeError("시험용")

        fake.DataReader = _reader
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        monkeypatch.setattr(backtester, "FDR_TIMEOUT_SEC", 0)
        assert backtester._load_real_prices("005930", 90) is None
        # 예산 0 이면 풀에 안 던지고 그 자리에서 부른다.
        assert seen["thread"] == threading.current_thread().name

    def test_healthy_source_still_returns_rows(self, monkeypatch):
        """예산은 «멎은 회» 만 가른다 — 정상 회의 값은 한 칸도 안 바뀐다."""
        import pandas as pd

        n = 200
        df = pd.DataFrame(
            {
                "Open": [1000.0] * n,
                "High": [1010.0] * n,
                "Low": [990.0] * n,
                "Close": [1000.0 + i for i in range(n)],
                "Volume": [10_000.0] * n,
            },
            index=pd.date_range("2025-01-01", periods=n, freq="D"),
        )
        fake = types.ModuleType("FinanceDataReader")
        fake.DataReader = lambda code, start: df
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)

        rows = backtester._load_real_prices("005930", 90)
        assert rows is not None and len(rows) == n
        assert rows[0]["close"] == 1000.0


# ── ⑵ 멎은 FDR 를 만난 고객 요청이 실제로 받는 것 ────────────────────────────

class TestHonestFallback:
    def test_reason_is_the_existing_sentence(self, stuck_fdr):
        """새 사유를 짓지 않는다(§178) — 이미 있던 「응답하지 않았습니다」 갈래다."""
        reason = []
        assert backtester._load_real_prices("005930", 90, reason) is None
        assert reason, "왜 비었는지를 한 문장도 안 담았다"
        assert "응답하지 않았습니다" in reason[0]
        # 멀쩡한 종목코드를 탓하지 않는다 — 고객이 코드를 고쳐 넣게 만들면 안 된다.
        assert "오타" not in reason[0]
        assert "예산" not in reason[0] and "타임아웃" not in reason[0]

    def test_run_backtest_reports_no_data_not_fake_profit(self, stuck_fdr):
        """가짜 수익을 만들지 않는다 — 거래 0건 · `data_source='none'` 이다."""
        params = backtester.StrategyParams()
        began = time.monotonic()
        result = backtester.run_backtest(params, stock_code="005930", days=90)
        assert time.monotonic() - began < 5.0
        assert result.data_source == "none"
        assert result.total_trades == 0
        assert result.total_return == 0.0
        assert "응답하지 않았습니다" in result.note

    def test_api_route_answers_within_budget(self, stuck_fdr):
        """★이벤트 루프가 안 멎는다★ 이 라우트는 `async def` 안에서 동기로 부른다."""
        from main import app

        with TestClient(app) as c:
            began = time.monotonic()
            r = c.post("/api/backtest/run", json={"stock_code": "005930", "days": 90})
            elapsed = time.monotonic() - began
        assert r.status_code == 200
        body = r.json()
        assert body["data_source"] == "none"
        assert body["total_trades"] == 0
        assert "응답하지 않았습니다" in body["note"]
        assert elapsed < 10.0, f"라우트가 {elapsed:.1f}초나 이벤트 루프를 붙잡았다"


# ── ⑶ 풀을 나눠 두었는가 ─────────────────────────────────────────────────────

class TestPoolIsolation:
    def test_backtest_pool_is_not_the_ai_pool(self):
        from app.ai import fdr_budget

        assert fdr_budget._executor("backtest") is not fdr_budget._executor("ai")
        assert fdr_budget._executor("backtest") is fdr_budget._executor("backtest")

    def test_loader_uses_the_backtest_pool(self, monkeypatch):
        """이름을 안 주면 `ai` 풀로 간다 — 로더가 정말 `backtest` 를 준다."""
        seen = {}
        fake = types.ModuleType("FinanceDataReader")

        def _reader(code, start):
            seen["thread"] = threading.current_thread().name
            raise RuntimeError("시험용")

        fake.DataReader = _reader
        monkeypatch.setitem(sys.modules, "FinanceDataReader", fake)
        monkeypatch.setattr(backtester, "FDR_TIMEOUT_SEC", 5)
        assert backtester._load_real_prices("005930", 90) is None
        assert seen["thread"].startswith("backtest-fdr")
