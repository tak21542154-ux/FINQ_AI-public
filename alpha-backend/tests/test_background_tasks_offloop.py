"""`main.py` **밖**의 «돈이 걸린 한 번짜리 뒷일»이 조용히 사라지지 않는지 못질한다.

── 왜 (2026-09-17 · BACKLOG ᵇᵍˡ-c) ─────────────────────────────────────────
앞 회차는 `main.py` 의 lifespan 루프 23개만 셌다. 그 밖에도 반환값을 아무도 안 잡는
`create_task` 가 있었고, 그중 **다섯 곳은 돈이 걸려 있다**.

  ⑴ `order_engine.start()` 의 `order-recovery` — 재기동 때 `pending` 주문을 큐에
     다시 넣는 단 한 번의 기회. 사라지면 고객 주문은 「주문중」에서 안 움직인다.
  ⑵⑶ `wild_sniper._check_daily_limits()` — 한도에 걸려 봇을 자동으로 멈추는 자리.
     사라지면 「자동 정지」 텔레그램만 가고 봇은 계속 돈다.
  ⑷⑸ `instance_manager` 의 «예약만 하고 안 기다리는» 두 갈래. 사라지면 계좌는
     [중지] 인데 스나이퍼/런타임이 안 멈춘다.

★동작은 안 바꿨다★ 참조를 붙들고 끝난 사유를 로그로 남기기만 한다. 되살리지 않는다 —
청산을 두 번 하면 안 되기 때문이다. 이 파일은 그 둘을 잰다.
"""
from __future__ import annotations

import asyncio
import inspect
import logging
import re

import pytest

from app.core import background_tasks as bg


@pytest.fixture(autouse=True)
def _clean():
    bg._TRACKED.clear()
    yield
    bg._TRACKED.clear()


# ── ★참조를 붙든다★ ────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_띄운_뒷일을_집합이_들고_있다():
    async def _forever():
        await asyncio.sleep(3600)

    t = bg.spawn(_forever(), "order-recovery")
    assert t in bg._TRACKED, "참조를 안 잡으면 GC 가 실행 중인 태스크를 가져갈 수 있다"
    assert bg.tracked_count() == 1
    t.cancel()
    with pytest.raises(asyncio.CancelledError):
        await t


@pytest.mark.asyncio
async def test_끝나면_집합에서_빠진다():
    """★붙들기만 하면 새는 것도 문제다★"""
    async def _done():
        return None

    t = bg.spawn(_done(), "drop_runtime#1")
    await t
    await asyncio.sleep(0)
    assert t not in bg._TRACKED
    assert bg.tracked_count() == 0


@pytest.mark.asyncio
async def test_이름이_그대로_붙는다():
    async def _forever():
        await asyncio.sleep(3600)

    t = bg.spawn(_forever(), "wild_sniper_halt#7:daily_loss_limit")
    assert t.get_name() == "wild_sniper_halt#7:daily_loss_limit"
    t.cancel()
    with pytest.raises(asyncio.CancelledError):
        await t


@pytest.mark.asyncio
async def test_루프를_주면_그_루프에_건다():
    """`instance_manager` 는 이미 잡아 둔 루프 객체를 넘긴다."""
    async def _done():
        return None

    loop = asyncio.get_running_loop()
    t = bg.spawn(_done(), "sniper_stop#3", loop=loop)
    assert t.get_loop() is loop
    await t


# ── ★죽으면 «말한다»★ 여기가 핵심이다 ──────────────────────────────────────
@pytest.mark.asyncio
async def test_터지면_이름과_사유를_에러로_남긴다(caplog):
    async def _boom():
        raise RuntimeError("거래소 연결이 끊겼다")

    with caplog.at_level(logging.ERROR, logger=bg.logger.name):
        t = bg.spawn(_boom(), "wild_sniper_halt#7:daily_loss_limit")
        with pytest.raises(RuntimeError):
            await t
        await asyncio.sleep(0)

    text = caplog.text
    assert "wild_sniper_halt#7" in text, "어느 뒷일이 죽었는지 말해야 한다"
    assert "거래소 연결이 끊겼다" in text, "왜 죽었는지 말해야 한다"
    assert "다시 시도하지 않습니다" in text, "되살아난 줄로 읽히면 안 된다"


@pytest.mark.asyncio
async def test_정상_종료는_에러로_떠들지_않는다(caplog):
    async def _done():
        return None

    with caplog.at_level(logging.ERROR, logger=bg.logger.name):
        t = bg.spawn(_done(), "order-recovery")
        await t
        await asyncio.sleep(0)

    assert "실패했습니다" not in caplog.text


@pytest.mark.asyncio
async def test_취소는_에러가_아니다(caplog):
    async def _forever():
        await asyncio.sleep(3600)

    with caplog.at_level(logging.ERROR, logger=bg.logger.name):
        t = bg.spawn(_forever(), "sniper_stop#3")
        t.cancel()
        with pytest.raises(asyncio.CancelledError):
            await t
        await asyncio.sleep(0)

    assert "실패했습니다" not in caplog.text


# ── ★그 다섯 곳이 실제로 덮였는가★ 한 곳만 빠져도 그 뒷일은 여전히 사라진다 ──
def _live_source(mod) -> str:
    """주석을 뺀 본문 — 경위를 적은 주석에도 그 낱말이 나오므로 세면 안 된다."""
    src = inspect.getsource(mod)
    src = re.sub(r"^\s*#.*$", "", src, flags=re.M)
    return re.sub(r'"""[\s\S]*?"""', "", src)


def test_order_engine_의_복구가_참조를_붙든다():
    from app.engine import order_engine

    src = _live_source(order_engine)
    assert '_spawn_bg(self._recover_pending_orders(), "order-recovery")' in src
    assert "create_task(self._recover_pending_orders()" not in src, \
        "미체결 복구가 참조 없이 떠 있으면 고객 주문이 「주문중」에 갇힌다"


def test_wild_sniper_의_자동정지가_참조를_붙든다():
    from app.engine import wild_sniper

    src = _live_source(wild_sniper)
    assert src.count("_spawn_bg(self.stop(liquidate=") == 2, \
        "한도 두 갈래(손실·거래수) 다 붙들어야 한다"
    assert "create_task(self.stop(liquidate=" not in src, \
        "「자동 정지」라고 알리고 정지 태스크가 사라지면 봇은 계속 돈다"


def test_instance_manager_의_예약갈래가_참조를_붙든다():
    from app.services import instance_manager

    src = _live_source(instance_manager)
    assert "_spawn_bg(sniper_registry.stop(instance_id, liquidate=False)" in src
    assert "_spawn_bg(self._drop_runtime(instance_id)" in src
    assert "loop.create_task(" not in src, \
        "계좌는 [중지] 인데 스나이퍼/런타임이 안 멈추는 갈래가 남아 있다"
