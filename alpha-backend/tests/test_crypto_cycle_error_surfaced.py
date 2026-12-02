"""코인 전략이 **회차를 건너뛴 사유**가 고객 화면까지 오는가

★왜 이 시험이 있는가(2026-09-26 · 소스로 셌다 · 추측 0건)★
`_tick_loop` 은 시세 조회·전략 본문이 터져도 **멈추지 않는다** — 사유를
`state.last_error` 에 적고 5초 뒤 다시 시도한다. 그래서 거래소 키가 끊긴 전략은
「실행중」인 채로 한 건도 주문을 못 내는 상태가 될 수 있는데, 그 사유가 담기는 곳은
서버 로그 · 매매일지 · 그리고 **아무도 부르지 않는** `/strategy/{id}/status`
뿐이었다. 카드를 그리는 목록 라우트(`/api/crypto/strategies`)에는 칸이 없었다.

여기서 못박는 것 둘:
  ① 목록이 싣는 계약 — 러너가 없으면 `None`(모름), 있으면 그 회차의 사유
  ② 루프가 **성공한 회차에 사유를 지운다** — 안 지우면 한 번 스친 오류가
     끝까지 카드에 남아, 멀쩡히 도는 전략을 「건너뛰는 중」이라고 말한다(§178)
"""
import asyncio
from datetime import datetime, timezone

import pytest

from app.api.routes.crypto import CryptoStrategyOut
from app.services.coin_strategy_engine import (
    CoinStrategyManager,
    CryptoTicker,
    StrategyState,
)


def _out(**kw) -> CryptoStrategyOut:
    base = dict(
        id=1, name="n", type="grid", symbol="BTC", exchange="upbit",
        enabled=True, pnl=0.0, trade_count=0, config={}, status="running",
    )
    base.update(kw)
    return CryptoStrategyOut(**base)


def test_칸을_안_싣는_회차는_모름이다():
    # 러너가 이 워커에 없으면 사유를 알 길이 없다 — 「오류 없음」이 아니다.
    assert _out().last_error is None


def test_사유를_원문_그대로_싣는다():
    assert _out(last_error="Upbit API error: invalid access key").last_error == (
        "Upbit API error: invalid access key"
    )


def test_가장_최근_회차가_성공했으면_빈_문자열이다():
    # 빈 문자열과 None 은 다른 사실이다 — 하나는 「성공했다」, 하나는 「모른다」.
    out = _out(last_error="")
    assert out.last_error == "" and out.last_error is not None


class _FakeAdapter:
    def __init__(self, fail_first: bool):
        self.calls = 0
        self.fail_first = fail_first

    async def get_ticker(self, market):
        self.calls += 1
        if self.fail_first and self.calls == 1:
            raise RuntimeError("invalid access key")
        return CryptoTicker(
            market=market, trade_price=100.0, prev_closing_price=100.0,
            change_rate=0.0, acc_trade_volume_24h=0.0, timestamp=0,
        )


class _FakeRunner:
    """틱 루프가 부르는 만큼만 흉내낸다 — 주문 경로는 한 줄도 타지 않는다."""

    def __init__(self, state: StrategyState, fail_first: bool):
        self.state = state
        self.adapter = _FakeAdapter(fail_first)
        self.cycles = 0
        self.recorded: list = []

    async def run_cycle(self, ticker):
        self.cycles += 1

    def _record_cycle_error(self, exc, *, where):
        self.recorded.append((str(exc), where))

    async def on_stop(self):
        pass


def _run_loop(fail_first: bool, ticks: int) -> _FakeRunner:
    mgr = CoinStrategyManager()
    state = StrategyState(strategy_id=9, status="running",
                          started_at=datetime.now(timezone.utc))
    runner = _FakeRunner(state, fail_first)
    mgr._runners[9] = runner

    # DB 를 안 탄다 — 이 시험이 보는 것은 «사유 칸» 하나다.
    mgr._write_performance = lambda *a, **k: False          # type: ignore[assignment]
    mgr._read_is_active = lambda sid: (True, False)          # type: ignore[assignment]

    async def _sleep(_sec):
        # 5초를 실제로 기다리지 않는다. 정해진 횟수만 돌고 루프를 접는다.
        if runner.adapter.calls >= ticks:
            state.status = "stopped"

    orig = asyncio.sleep
    async def patched(sec, *a, **k):
        if sec == 5:
            await _sleep(sec)
            return
        return await orig(sec, *a, **k)

    asyncio.run(_drive(mgr, patched))
    return runner


async def _drive(mgr, patched_sleep):
    import app.services.coin_strategy_engine as eng
    real = eng.asyncio.sleep
    eng.asyncio.sleep = patched_sleep  # type: ignore[assignment]
    try:
        await mgr._tick_loop(9)
    finally:
        eng.asyncio.sleep = real  # type: ignore[assignment]


def test_터진_회차의_사유가_칸에_남는다():
    runner = _run_loop(fail_first=True, ticks=1)
    assert runner.state.last_error == "invalid access key"
    # 매매일지에도 한 줄 남는다(종전 규약 — 여기서 바꾸지 않았다).
    assert runner.recorded and runner.recorded[0][1] == "tick"


def test_다음_회차가_성공하면_사유를_지운다():
    """★이것이 이 조각의 핵심이다★ 안 지우면 멀쐥한 전략이 끝까지 ⚠ 다."""
    runner = _run_loop(fail_first=True, ticks=2)
    assert runner.adapter.calls == 2
    assert runner.cycles == 1  # 첫 회차는 시세에서 터져 본문을 안 탔다
    assert runner.state.last_error == ""


def test_한_번도_안_터지면_빈_채로_남는다():
    runner = _run_loop(fail_first=False, ticks=1)
    assert runner.state.last_error == ""
    assert runner.recorded == []
