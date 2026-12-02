"""시세 브로드캐스트가 «보내는 중에» 사라지지 않게, 그리고 고장이 묻히지 않게 못질한다.

── 왜 (2026-09-17 · BACKLOG ᵇᵍˡ-c¹ᵇ) ──────────────────────────────────────
`live_price_cache.update_price()` 는 시세 **한 틱마다** 구독자에게 보낼
`manager.broadcast_quote(...)` 를 맨몸 `loop.create_task` 로 던지고 있었다.

  ⑴ 이벤트 루프는 태스크를 **약한 참조로만** 들고 있다(파이썬 문서가 못박았다).
     브로드캐스트는 구독자마다 `await ws.send_text(...)` 로 넘어가므로, 그 사이
     GC 가 **보내는 중인** 태스크를 가져갈 수 있다. 그 틱의 시세는 아무 흔적 없이
     사라지고 재전송도 없다 — 고객 화면의 현재가가 조용히 건너뛴다.
  ⑵ 호출부의 `except Exception` 은 «예약» 실패만 잡는다. 브로드캐스트 안에서
     터진 예외는 Task 에 갇혀 여태 **아무 데도 안 찍혔다**.

앞 회차가 이 자리를 미룬 이유는 하나였다 — 틱마다 도는 자리에 `spawn()` 을 그냥
붙이면 한 번 고장났을 때 **틱마다 error 한 줄**이 나가 로그가 통째로 묻힌다.
그래서 「같은 사유는 N초에 한 번만, 대신 삼킨 건수를 함께」 규칙을 먼저 넣고
그 위에 붙였다. ★줄 수는 줄여도 숨기지는 않는다(§178)★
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
    bg._THROTTLE.clear()
    bg._THROTTLED_TASKS.clear()
    yield
    bg._TRACKED.clear()
    bg._THROTTLE.clear()
    bg._THROTTLED_TASKS.clear()


def _live_source(mod) -> str:
    """주석을 뺀 본문 — 경위를 적은 주석에도 그 낱말이 나오므로 세면 안 된다."""
    src = inspect.getsource(mod)
    src = re.sub(r"^\s*#.*$", "", src, flags=re.M)
    return re.sub(r'"""[\s\S]*?"""', "", src)


class _Boom(RuntimeError):
    pass


async def _fail(exc: BaseException):
    raise exc


async def _drain(tasks):
    for t in tasks:
        with pytest.raises(BaseException):
            await t
    await asyncio.sleep(0)


# ── ⑴ 시세 브로드캐스트가 참조를 붙드는가 ──────────────────────────────────
def test_시세_브로드캐스트가_참조를_붙든다():
    from app.services import live_price_cache

    src = _live_source(live_price_cache)
    assert "spawn(" in src, "참조 없이 떠 있으면 GC 가 보내는 중에 가져갈 수 있다"
    assert "loop.create_task(" not in src, \
        "사라진 틱은 재전송이 없다 — 고객 화면의 현재가가 조용히 건너뛴다"


def test_종목코드가_아니라_한_묶음으로_묶는다():
    """이름엔 종목코드가 들어가야 «어느 종목» 인지 말할 수 있고,
    묶음은 종목과 무관해야 고장 하나에 종목 수만큼 줄이 안 나간다."""
    from app.services import live_price_cache

    src = _live_source(live_price_cache)
    assert 'f"quote-broadcast:{symbol}"' in src, "어느 종목이 죽었는지 말해야 한다"
    assert 'throttle_key="quote-broadcast"' in src, \
        "묶음 이름이 종목별이면 묶는 의미가 없다"
    assert "throttle_sec=" in src, "틱마다 error 가 나가면 로그가 통째로 묻힌다"


@pytest.mark.asyncio
async def test_틱을_넣으면_집합이_들고_있다(monkeypatch):
    """소스 훑개만으로는 «실제로 불렸는가» 를 못 잰다 — 호출 경로로 잰다."""
    from app.services import live_price_cache as lpc
    from app.ws import realtime

    started = asyncio.Event()

    async def _slow(code, data):
        started.set()
        await asyncio.sleep(3600)

    monkeypatch.setattr(realtime.manager, "broadcast_quote", _slow)

    lpc.update_price("005930", 70000.0, volume=10)
    assert bg.tracked_count() == 1, "붙들지 않으면 보내는 중에 사라질 수 있다"
    task = next(iter(bg._TRACKED))
    assert task.get_name() == "quote-broadcast:005930"

    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task


@pytest.mark.asyncio
async def test_브로드캐스트가_터지면_에러로_남는다(monkeypatch, caplog):
    """★여기가 핵심이다★ 종전에는 Task 안에 갇혀 아무 데도 안 찍혔다."""
    from app.services import live_price_cache as lpc
    from app.ws import realtime

    async def _boom(code, data):
        raise _Boom("구독자 소켓이 끊어졌습니다")

    monkeypatch.setattr(realtime.manager, "broadcast_quote", _boom)

    with caplog.at_level(logging.ERROR, logger=bg.logger.name):
        lpc.update_price("035720", 50000.0)
        task = next(iter(bg._TRACKED))
        with pytest.raises(_Boom):
            await task
        await asyncio.sleep(0)

    assert "quote-broadcast:035720" in caplog.text, "어느 종목이 죽었는지 말해야 한다"
    assert "구독자 소켓이 끊어졌습니다" in caplog.text, "왜 죽었는지 말해야 한다"


@pytest.mark.asyncio
async def test_틱을_다시_보내지_않는다(monkeypatch):
    """★재전송을 붙이면 지나간 값이 지금 값처럼 간다★ 한 틱 = 한 번."""
    from app.services import live_price_cache as lpc
    from app.ws import realtime

    calls: list[str] = []

    async def _boom(code, data):
        calls.append(code)
        raise _Boom("끊김")

    monkeypatch.setattr(realtime.manager, "broadcast_quote", _boom)

    lpc.update_price("035420", 200000.0)
    task = next(iter(bg._TRACKED))
    with pytest.raises(_Boom):
        await task
    await asyncio.sleep(0.05)
    assert calls == ["035420"], "되살리면 안 된다"
    assert bg.tracked_count() == 0, "끝난 태스크는 집합에서 빠져야 한다"


# ── ⑵ 묶어서 말하기 ────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_같은_사유는_창_안에서_한_줄만_나간다(caplog):
    with caplog.at_level(logging.ERROR, logger=bg.logger.name):
        tasks = [
            bg.spawn(_fail(_Boom("같은 사유")), f"q:{i}",
                     throttle_sec=600.0, throttle_key="q")
            for i in range(20)
        ]
        await _drain(tasks)

    lines = [r for r in caplog.records if "q:" in r.getMessage()]
    assert len(lines) == 1, f"틱마다 한 줄이면 로그가 묻힌다 — {len(lines)}줄 나갔다"


@pytest.mark.asyncio
async def test_삼킨_건수를_다음_줄에_적는다(caplog):
    """★줄 수는 줄여도 숨기지는 않는다(§178)★"""
    first = [bg.spawn(_fail(_Boom("같은 사유")), f"q:{i}",
                      throttle_sec=600.0, throttle_key="q") for i in range(5)]
    await _drain(first)

    # 창이 지났다고 치고 다시 한 번 — 앞서 삼킨 4건이 함께 적혀야 한다.
    for entry in bg._THROTTLE.values():
        entry[0] -= 1000.0

    with caplog.at_level(logging.ERROR, logger=bg.logger.name):
        await _drain([bg.spawn(_fail(_Boom("같은 사유")), "q:재발",
                               throttle_sec=600.0, throttle_key="q")])

    assert "같은 사유 4건을 함께 묶었습니다" in caplog.text, \
        "삼킨 건수를 안 적으면 한 번 실패한 것처럼 읽힌다"


@pytest.mark.asyncio
async def test_사유가_다르면_곧바로_한_줄_나간다(caplog):
    """같은 자리라도 **새로운** 고장은 묻히면 안 된다."""
    with caplog.at_level(logging.ERROR, logger=bg.logger.name):
        await _drain([
            bg.spawn(_fail(_Boom("소켓 끊김")), "q:1",
                     throttle_sec=600.0, throttle_key="q"),
            bg.spawn(_fail(_Boom("소켓 끊김")), "q:2",
                     throttle_sec=600.0, throttle_key="q"),
            bg.spawn(_fail(ValueError("직렬화 실패")), "q:3",
                     throttle_sec=600.0, throttle_key="q"),
        ])

    text = caplog.text
    assert "소켓 끊김" in text and "직렬화 실패" in text, \
        "사유가 다른데 묶으면 새 고장을 못 본다"
    assert len([r for r in caplog.records if "q:" in r.getMessage()]) == 2


@pytest.mark.asyncio
async def test_잦은_자리는_성공과_취소를_안_적는다(caplog):
    """초당 수십 줄이 되면 정작 읽어야 할 실패가 덮인다."""
    async def _ok():
        return None

    with caplog.at_level(logging.DEBUG, logger=bg.logger.name):
        await bg.spawn(_ok(), "q:성공", throttle_sec=600.0, throttle_key="q")
        t = bg.spawn(asyncio.sleep(3600), "q:취소", throttle_sec=600.0, throttle_key="q")
        await asyncio.sleep(0)
        t.cancel()
        with pytest.raises(asyncio.CancelledError):
            await t
        await asyncio.sleep(0)

    assert "q:성공" not in caplog.text
    assert "q:취소" not in caplog.text


@pytest.mark.asyncio
async def test_잦은_자리가_아니면_종전_그대로다(caplog):
    """★기존 22곳의 동작은 한 글자도 안 바뀐다★"""
    async def _ok():
        return None

    with caplog.at_level(logging.INFO, logger=bg.logger.name):
        await bg.spawn(_ok(), "한번짜리")
        await asyncio.sleep(0)

    assert "한번짜리 — 마쳤습니다" in caplog.text


@pytest.mark.asyncio
async def test_묶음_기록도_새지_않는다():
    """붙드는 곳이 늘기만 하면 그것도 새는 것이다."""
    tasks = [bg.spawn(_fail(_Boom(f"사유{i}")), f"q:{i}",
                      throttle_sec=600.0, throttle_key="q") for i in range(5)]
    await _drain(tasks)
    assert bg._THROTTLED_TASKS == {}, "끝난 태스크의 꼬리표는 지워져야 한다"
    assert bg.tracked_count() == 0

    # 사유가 계속 달라져도 열쇠는 상한을 넘지 않는다.
    for i in range(bg._THROTTLE_MAX + 200):
        bg._THROTTLE[("q", f"사유{i}")] = [0.0, 0]
    bg._prune_throttle(bg._THROTTLE_TTL_SEC + 10.0)
    assert len(bg._THROTTLE) <= bg._THROTTLE_MAX
