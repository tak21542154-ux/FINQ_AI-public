"""`POST /api/backtest/run` 이 이벤트 루프를 잡고 있지 않은가 (BACKLOG ᶠᵈʳ-c¹ᶜ).

★지어낸 문제가 아니다★ 이 라우트는 `async def` 안에서 동기 `run_backtest` 를
그대로 불렀다. 그러면 백테스트가 도는 내내 그 워커의 이벤트 루프가 멈추고,
**그 서버에 붙은 다른 모든 고객의 요청**이 함께 선다.

여기서 재는 것은 「스레드로 보냈는가」가 아니라 **「그 동안 루프가 살아 있는가」**다 -
구현을 베끼는 시험은 구현이 바뀌면 같이 거짓말한다. 느린 호출을 실제로 막아 두고,
그 사이에 다른 코루틴이 도는지를 본다.
"""
import asyncio
import threading

from app.api.routes import backtest as route
from app.engine.backtester import BacktestResult


def _run(coro):
    return asyncio.run(coro)


def test_run_backtest_does_not_freeze_the_loop(monkeypatch):
    entered = threading.Event()
    release = threading.Event()

    def slow(params, stock_code="005930", days=365):
        entered.set()
        # 풀어 줄 때까지 붙잡는다. 안 풀리면(=루프가 멎어 아무도 못 푼다) 실패한다.
        assert release.wait(5), "백테스트가 도는 동안 이벤트 루프가 멎었다"
        return BacktestResult(data_source="none", note="테스트")

    monkeypatch.setattr(route, "run_backtest", slow)
    monkeypatch.setattr(route, "_stock_name", lambda code: "")

    async def scenario():
        task = asyncio.create_task(route.api_run_backtest(route.BacktestRequest()))

        # 백테스트가 시작될 때까지 «루프에서» 기다린다.
        for _ in range(200):
            if entered.is_set():
                break
            await asyncio.sleep(0.01)
        assert entered.is_set(), "백테스트가 시작되지 않았다"

        # ★핵심★ 백테스트가 아직 안 끝났는데 다른 코루틴이 돈다.
        ticks = 0
        for _ in range(5):
            await asyncio.sleep(0.01)
            ticks += 1
        assert ticks == 5
        assert not task.done()

        release.set()
        return await task

    out = _run(scenario())
    # 응답 모양은 종전 그대로다(칸을 지우거나 더하지 않았다).
    assert out["data_source"] == "none"
    assert out["note"] == "테스트"
    assert out["stock_name"] == ""


def test_stock_name_lookup_does_not_freeze_the_loop(monkeypatch):
    """이름 조회(KRX 상장목록)도 같은 자리다 - 그쪽에는 타임아웃이 없다."""
    entered = threading.Event()
    release = threading.Event()

    def slow_name(code):
        entered.set()
        assert release.wait(5), "이름을 찾는 동안 이벤트 루프가 멎었다"
        return "삼성전자"

    monkeypatch.setattr(
        route, "run_backtest",
        lambda params, stock_code="005930", days=365: BacktestResult(data_source="none", note=""),
    )
    monkeypatch.setattr(route, "_stock_name", slow_name)

    async def scenario():
        task = asyncio.create_task(route.api_run_backtest(route.BacktestRequest()))
        for _ in range(200):
            if entered.is_set():
                break
            await asyncio.sleep(0.01)
        assert entered.is_set(), "이름 조회가 시작되지 않았다"
        await asyncio.sleep(0.01)
        assert not task.done()
        release.set()
        return await task

    out = _run(scenario())
    assert out["stock_name"] == "삼성전자"
