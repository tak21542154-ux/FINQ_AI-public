"""Autoresearch 자동 사이클 스케줄러 — 예산 가드 · 자산군 간 격리 · 스레드풀 호출.

★왜 이 루프가 생겼나★ `run_one_cycle`(propose→backtest→keep/discard) 는 이미
완성돼 수동 호출로는 정상 작동하지만, 자동으로 도는 경로가 전혀 없어서 운영
서버의 챔피언이 시드값 그대로 멈춰 있었다. 이 테스트는 실제 LLM/백테스트 호출
없이(비용·시간 때문에 전부 모킹) 스케줄러의 안전장치만 검증한다:
  (a) 일일 예산 초과 시 그 사이클만 건너뛰고 루프는 죽지 않는다.
  (b) 한 자산군이 예외를 던져도 다른 자산군은 정상 처리된다.
  (c) `run_one_cycle` 은 스레드풀(별도 스레드)에서 호출된다 — 이벤트 루프를
      막지 않는다.
"""
from __future__ import annotations

import threading

import pytest

from app.ai.anthropic_usage import BudgetExceeded
from app.services import autoresearch_scheduler as sched

pytestmark = pytest.mark.asyncio


def _fake_result(score: float = 1.0, keeps: bool = False) -> dict:
    return {
        "branch": "exp1",
        "keeps": keeps,
        "score": score,
        "champion_score": 0.5,
        "grade": "B",
        "proposal": {"RSI_PERIOD": 10},
        "rationale": "test",
        "result": {"sharpe": 1.0, "total_return_pct": 1.0, "max_drawdown_pct": 1.0, "num_trades": 1},
        "tokens_used": 0,
    }


class TestBudgetGuard:
    async def test_budget_exceeded_skips_cycle_without_raising(self, monkeypatch):
        """예산 초과 시 run_one_cycle 자체를 호출하지 않고, 예외도 밖으로 안 샌다."""
        def _raise_budget():
            raise BudgetExceeded("일일 비용 한도 초과 — $10.5 / $10.00")
        monkeypatch.setattr(sched, "check_budget", _raise_budget)

        called = []
        def _fake_run_one_cycle(*, asset_class, n_bars):
            called.append(asset_class)
            return _fake_result()
        monkeypatch.setattr(sched, "run_one_cycle", _fake_run_one_cycle)

        # 예외가 올라오면 테스트 자체가 실패한다 — 그게 검증 포인트다.
        await sched._run_cycle_once("kospi")
        assert called == [], "예산 초과면 run_one_cycle 을 호출하지 않아야 한다"

    async def test_budget_check_error_does_not_block(self, monkeypatch):
        """check_budget 자체가 (BudgetExceeded 가 아닌) 다른 이유로 터져도 차단하지 않는다."""
        def _raise_other():
            raise RuntimeError("usage 파일 I/O 오류")
        monkeypatch.setattr(sched, "check_budget", _raise_other)

        called = []
        def _fake_run_one_cycle(*, asset_class, n_bars):
            called.append(asset_class)
            return _fake_result()
        monkeypatch.setattr(sched, "run_one_cycle", _fake_run_one_cycle)

        await sched._run_cycle_once("crypto")
        assert called == ["crypto"], "예산 집계 모듈 오류는 차단 사유가 아니어야 한다"

    async def test_loop_does_not_die_on_repeated_budget_exceeded(self, monkeypatch):
        """여러 자산군이 전부 예산 초과여도 _run_due_cycles 는 예외 없이 끝난다."""
        def _raise_budget():
            raise BudgetExceeded("초과")
        monkeypatch.setattr(sched, "check_budget", _raise_budget)
        monkeypatch.setattr(sched, "run_one_cycle",
                             lambda *, asset_class, n_bars: pytest.fail("호출되면 안 됨"))

        last_run: dict = {}
        # 두 바퀴를 돌려도 예외가 새지 않아야 한다(= 루프가 안 죽는다).
        await sched._run_due_cycles(10_000.0, last_run)
        await sched._run_due_cycles(10_001.0, last_run)


class TestAssetClassIsolation:
    async def test_one_asset_class_exception_does_not_stop_the_other(self, monkeypatch):
        """kospi 가 예외를 던져도 crypto 는 정상 처리돼야 한다."""
        monkeypatch.setattr(sched, "check_budget", lambda: None)

        called = []

        def _fake_run_one_cycle(*, asset_class, n_bars):
            called.append(asset_class)
            if asset_class == "kospi":
                raise RuntimeError("일부러 터뜨림")
            return _fake_result(keeps=True)
        monkeypatch.setattr(sched, "run_one_cycle", _fake_run_one_cycle)

        last_run: dict = {}
        # 둘 다 처음이라 즉시 due — 예외 없이 끝나야 하고 crypto 도 호출돼야 한다.
        await sched._run_due_cycles(10_000.0, last_run)

        assert set(called) == {"kospi", "crypto"}, "한쪽이 실패해도 다른 쪽은 호출돼야 한다"
        assert last_run["kospi"] == 10_000.0
        assert last_run["crypto"] == 10_000.0

    async def test_independent_intervals_are_respected(self, monkeypatch):
        """간격이 지나지 않은 자산군은 건너뛰고, 지난 자산군만 돈다."""
        monkeypatch.setattr(sched, "check_budget", lambda: None)
        monkeypatch.setattr(sched, "ASSET_CLASSES", {"kospi": 7200, "crypto": 7200})

        called = []
        monkeypatch.setattr(
            sched, "run_one_cycle",
            lambda *, asset_class, n_bars: (called.append(asset_class), _fake_result())[1],
        )

        last_run = {"kospi": 0.0, "crypto": 5000.0}
        # now=6000 → kospi 는 6000-0=6000 < 7200 (아직) / crypto 는 6000-5000=1000 < 7200 (아직)
        await sched._run_due_cycles(6000.0, last_run)
        assert called == [], "둘 다 간격이 안 찼으면 아무도 안 돌아야 한다"

        # now=7300 → kospi 는 7300-0=7300 >= 7200 (due) / crypto 는 7300-5000=2300 < 7200 (아직)
        await sched._run_due_cycles(7300.0, last_run)
        assert called == ["kospi"], "간격이 지난 자산군만 돌아야 한다"


class TestThreadPoolOffload:
    async def test_run_one_cycle_executes_off_the_event_loop_thread(self, monkeypatch):
        """run_one_cycle 은 동기·CPU바운드라 asyncio.to_thread 로 불러야 이벤트 루프가 안 막힌다."""
        monkeypatch.setattr(sched, "check_budget", lambda: None)

        main_thread = threading.current_thread()
        seen_threads = []

        def _fake_run_one_cycle(*, asset_class, n_bars):
            seen_threads.append(threading.current_thread())
            return _fake_result()
        monkeypatch.setattr(sched, "run_one_cycle", _fake_run_one_cycle)

        await sched._run_cycle_once("kospi")

        assert len(seen_threads) == 1
        assert seen_threads[0] is not main_thread, (
            "run_one_cycle 이 이벤트 루프 스레드에서 직접 호출됐다 — "
            "asyncio.to_thread 로 불러야 한다"
        )

    async def test_n_bars_passed_through(self, monkeypatch):
        """스케줄러가 쓰는 n_bars 값이 그대로 run_one_cycle 에 전달된다."""
        monkeypatch.setattr(sched, "check_budget", lambda: None)
        received = {}

        def _fake_run_one_cycle(*, asset_class, n_bars):
            received["asset_class"] = asset_class
            received["n_bars"] = n_bars
            return _fake_result()
        monkeypatch.setattr(sched, "run_one_cycle", _fake_run_one_cycle)

        await sched._run_cycle_once("crypto")
        assert received == {"asset_class": "crypto", "n_bars": sched.N_BARS}
