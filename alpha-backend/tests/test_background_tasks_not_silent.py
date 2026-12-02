"""백그라운드 루프가 «조용히» 죽지 않는지 못질한다 (2026-09-17).

── 왜 ──────────────────────────────────────────────────────────────────────
lifespan 이 띄우는 백그라운드 루프가 **23개**인데 전부 `asyncio.create_task(...)` 의
반환값을 **아무도 안 잡고** 있었다. 거기엔 예약매매·모의체결·라이선스 만료·입금 봇
처럼 **돈이 걸린 것들**이 들어 있다.

둘이 문제였다.
  ⑴ 파이썬 문서가 못박은 계약 위반 — 「Save a reference to the result of this
     function, to avoid a task disappearing mid-execution. The event loop only
     keeps weak references to tasks.」
  ⑵ **죽어도 아무도 모른다.** `run_scheduled_strategy_loop` 은 `while True` 를 감싸는
     `try` 가 없다. 한 번 터지면 루프가 끝나고 예외는 Task 안에 갇힌다. 고객 쪽
     증상은 「예약매매가 그냥 안 돈다」 하나뿐이고, 전수 시험도 헬스체크도 초록이다 —
     둘 다 «지금 도는 코드» 만 보기 때문이다.

★겪었다는 증거는 없다 — 그래서 동작을 안 바꿨다★ 되살리지 않고, 주기도 안 건드리고,
참조를 붙들고 끝난 사유를 로그로 남기기만 한다. 이 파일은 그 둘을 잰다.
"""
from __future__ import annotations

import asyncio
import inspect
import logging
import re

import pytest

import main


@pytest.fixture(autouse=True)
def _clean():
    main._BACKGROUND_TASKS.clear()
    yield
    main._BACKGROUND_TASKS.clear()


# ── ★참조를 붙든다★ ────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_띄운_루프를_집합이_들고_있다():
    async def _forever():
        await asyncio.sleep(3600)

    t = main._spawn(_forever(), "test_loop")
    assert t in main._BACKGROUND_TASKS, "참조를 안 잡으면 GC 가 실행 중인 태스크를 가져갈 수 있다"
    t.cancel()
    with pytest.raises(asyncio.CancelledError):
        await t


@pytest.mark.asyncio
async def test_끝나면_집합에서_빠진다():
    """★붙들기만 하면 새는 것도 문제다★ 끝난 태스크는 놓아 준다."""
    async def _done():
        return None

    t = main._spawn(_done(), "test_done")
    await asyncio.sleep(0)
    await t
    await asyncio.sleep(0)
    assert t not in main._BACKGROUND_TASKS


@pytest.mark.asyncio
async def test_이름이_그대로_붙는다():
    async def _forever():
        await asyncio.sleep(3600)

    t = main._spawn(_forever(), "run_scheduled_strategy_loop")
    assert t.get_name() == "run_scheduled_strategy_loop"
    t.cancel()
    with pytest.raises(asyncio.CancelledError):
        await t


# ── ★죽으면 «말한다»★ 여기가 핵심이다 ──────────────────────────────────────
@pytest.mark.asyncio
async def test_터지면_이름과_사유를_에러로_남긴다(caplog):
    async def _boom():
        raise RuntimeError("DB 연결이 끊겼다")

    with caplog.at_level(logging.ERROR, logger="alpha.main"):
        t = main._spawn(_boom(), "run_scheduled_strategy_loop")
        with pytest.raises(RuntimeError):
            await t
        await asyncio.sleep(0)

    text = caplog.text
    assert "run_scheduled_strategy_loop" in text, "어느 루프가 죽었는지 말해야 한다"
    assert "DB 연결이 끊겼다" in text, "왜 죽었는지 말해야 한다"
    assert "다시 시작하지 않습니다" in text, "되살아난 줄로 읽히면 안 된다"


@pytest.mark.asyncio
async def test_루프가_스스로_끝나도_말한다(caplog):
    """★예외 없이 `while True` 를 빠져나온 회★ 조용히 사라지면 안 된다."""
    async def _returns():
        return None

    with caplog.at_level(logging.WARNING, logger="alpha.main"):
        t = main._spawn(_returns(), "run_paper_pending_loop")
        await t
        await asyncio.sleep(0)

    assert "run_paper_pending_loop" in caplog.text
    assert "스스로 끝났습니다" in caplog.text


@pytest.mark.asyncio
async def test_한번짜리는_경고로_떠들지_않는다(caplog):
    """★서버 켤 때 한 번 하는 일은 끝나는 게 정상이다★ 경고로 적으면 소음이 된다."""
    async def _once():
        return None

    with caplog.at_level(logging.WARNING, logger="alpha.main"):
        t = main._spawn(_once(), "run_auto_start_once", oneshot=True)
        await t
        await asyncio.sleep(0)

    assert "스스로 끝났습니다" not in caplog.text


@pytest.mark.asyncio
async def test_종료로_취소된_것은_에러가_아니다(caplog):
    async def _forever():
        await asyncio.sleep(3600)

    with caplog.at_level(logging.ERROR, logger="alpha.main"):
        t = main._spawn(_forever(), "run_health_loop")
        t.cancel()
        with pytest.raises(asyncio.CancelledError):
            await t
        await asyncio.sleep(0)

    assert "멈췄습니다" not in caplog.text


# ── ★전부 덮였는가★ 한 곳만 빠져도 그 루프는 여전히 조용히 죽는다 ──────────
def _live_source() -> str:
    """주석을 뺀 본문 — 경위를 적은 주석에도 그 낱말이 나오므로 세면 안 된다."""
    src = inspect.getsource(main)
    src = re.sub(r"^\s*#.*$", "", src, flags=re.M)
    return re.sub(r'"""[\s\S]*?"""', "", src)


def test_lifespan_이_create_task_를_직접_안_쓴다():
    # 헬퍼 안의 한 번만 남아야 한다.
    calls = re.findall(r"asyncio\.create_task\(", _live_source())
    assert len(calls) == 1, (
        f"`asyncio.create_task` 가 {len(calls)}곳이다 — `_spawn()` 을 쓰지 않은 자리가 있다. "
        "그 루프는 참조도 없고 죽어도 말하지 않는다."
    )


def test_띄우는_루프가_스무_개_넘는다():
    """★시험이 헛돌지 않는지★ 이름을 못 찾으면 위 단언도 뜻이 없다."""
    src = _live_source()
    spawned = re.findall(r'_spawn\([^,]+,\s*"([^"]+)"', src)
    assert len(spawned) >= 20, f"_spawn 호출 {len(spawned)}곳 — 치환이 덜 됐나?"
    # 돈이 걸린 것들이 실제로 그 안에 있는지 이름으로 확인한다.
    for must in (
        "run_scheduled_strategy_loop",
        "run_paper_pending_loop",
        "run_trial_expiry_loop",
        "deposit_bot_loop",
    ):
        assert must in spawned, f"{must} 가 `_spawn` 으로 안 떠 있다"
