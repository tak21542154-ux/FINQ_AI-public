"""돈이 걸린 **한 번짜리** 뒷일이 조용히 사라지지 않게 붙든다 (2026-09-17).

── 왜 ──────────────────────────────────────────────────────────────────────
앞 회차(`94787d595`)가 `main.py` 의 lifespan 루프 23개를 `_spawn()` 으로 덮었다.
그때 **안 센 자리**가 남아 있었고(BACKLOG ᵇᵍˡ-c) 이번에 셌다 — `main.py` 밖에서
반환값을 아무도 안 잡는 `create_task` 중 **돈이 걸린 다섯 곳**이다.

  ⑴ `order_engine.start()` 의 `order-recovery` — 서버 재기동 때 `pending` 주문을
     큐에 다시 넣는 **단 한 번의 기회**다. 이게 사라지면 고객 주문은 「주문중」에서
     영영 안 움직인다.
  ⑵·⑶ `wild_sniper._check_daily_limits()` — 일일 손실 한도·거래 수 한도에 걸려
     봇을 **자동으로 멈추는(청산 포함)** 자리다. 이게 사라지면 「자동 정지」 텔레그램만
     가고 봇은 계속 돈다.
  ⑷·⑸ `instance_manager` 의 «예약만 하고 안 기다리는» 두 갈래 — 같은 이벤트 루프
     위에서 불려 기다리면 데드락이라 태스크로 던지는 자리다. 이게 사라지면 계좌를
     [중지] 했는데 스나이퍼/런타임이 안 멈춘다.

★파이썬이 못박은 계약★ 「Save a reference to the result of this function, to avoid
a task disappearing mid-execution. The event loop only keeps weak references to
tasks.」 참조가 없으면 GC 가 **실행 중인** 태스크를 가져갈 수 있다.

★동작은 한 글자도 안 바꾼다(§178)★ 여기서 하는 일은 참조를 붙들고 끝난 사유를
로그로 남기는 것뿐이다. **다시 안 띄운다** — 되살리는 규칙은 자리마다 달라야 하고
(청산은 두 번 하면 안 된다) 그건 이 자리가 정할 일이 아니다.

── 덧 (2026-09-17 · BACKLOG ᵇᵍˡ-c¹ᵇ) ──────────────────────────────────────
시세 broadcast 처럼 **틱마다** 뜨는 자리가 남아 있었다. 한 줄씩 적으면 고장났을 때
로그가 통째로 묻혀 아무도 못 읽는다 — 그래서 `throttle_sec` 을 준 자리는 정상
종료·취소를 안 적고, 실패는 **같은 사유를 그 초에 한 번만** 적되 그 사이 삼킨
건수를 함께 적는다. ★줄 수는 줄여도 숨기지는 않는다★ `throttle_sec` 을 안 주면
종전 22곳의 동작은 그대로다.
"""
from __future__ import annotations
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Coroutine, Dict, List, Optional, Set, Tuple

logger = logging.getLogger(__name__)

# ★붙들기만 하고 안 놓으면 그것도 새는 것이다★ 끝난 태스크는 콜백이 빼낸다.
_TRACKED: Set[asyncio.Task] = set()

# ── 잦은 자리를 위한 «묶어서 말하기» (2026-09-17 · BACKLOG ᵇᵍˡ-c¹ᵇ) ─────────
# 시세 broadcast 처럼 **틱마다** 뜨는 자리는, 그대로 두면 한 번 고장났을 때
# 틱마다 error 한 줄이 나가 로그가 통째로 묻힌다 — 그러면 아무도 못 읽는다.
# 그래서 `throttle_sec` 을 준 자리는 **같은 사유를 그 초에 한 번만** 말하고,
# 그 사이 삼킨 건수를 다음 줄에 함께 적는다. 줄 수는 줄여도 **숨기지는 않는다**(§178).
#   열쇠 = (묶음 이름, 사유)   값 = [마지막으로 말한 시각, 그 뒤 삼킨 건수]
_THROTTLE: Dict[Tuple[str, str], List[float]] = {}
_THROTTLE_MAX = 512          # 열쇠가 무한정 늘지 않게 — 오래된 것부터 버린다
_THROTTLE_TTL_SEC = 3600.0   # 한 시간 동안 한 번도 안 말한 사유는 잊는다

# 태스크 → (throttle_sec, 묶음 이름). `_on_done` 이 꺼내 쓰고 지운다.
_THROTTLED_TASKS: Dict[asyncio.Task, Tuple[float, str]] = {}


def _prune_throttle(now: float) -> None:
    """오래된 열쇠를 버린다 — 붙드는 곳은 여기도 새면 안 된다."""
    if len(_THROTTLE) <= _THROTTLE_MAX:
        return
    for key in [k for k, v in _THROTTLE.items() if now - v[0] > _THROTTLE_TTL_SEC]:
        _THROTTLE.pop(key, None)
    if len(_THROTTLE) > _THROTTLE_MAX:
        # 그래도 넘치면 가장 오래 전에 말한 것부터 절반을 버린다.
        oldest = sorted(_THROTTLE.items(), key=lambda kv: kv[1][0])
        for key, _ in oldest[: len(_THROTTLE) // 2]:
            _THROTTLE.pop(key, None)


def _suppressed_since_last_say(group: str, exc: BaseException, throttle_sec: float) -> Optional[int]:
    """지금 말할 차례면 «그 사이 삼킨 건수», 아직 아니면 None.

    ★사유가 다르면 따로 센다★ 같은 자리라도 새로운 고장은 곧바로 한 줄 나가야 한다.
    """
    key = (group, f"{type(exc).__name__}: {exc}")
    now = time.monotonic()
    entry = _THROTTLE.get(key)
    if entry is not None and now - entry[0] < throttle_sec:
        entry[1] += 1
        return None
    suppressed = int(entry[1]) if entry is not None else 0
    _THROTTLE[key] = [now, 0]
    _prune_throttle(now)
    return suppressed


def _on_done(task: asyncio.Task) -> None:
    """끝났다 — **왜 끝났는지 반드시 한 줄 남긴다.**

    단 `throttle_sec` 을 준 «잦은 자리»는 정상 종료·취소를 안 적는다. 초당 수십
    줄이 되어 정작 읽어야 할 실패를 덮기 때문이다. 실패는 묶어서라도 반드시 적는다.
    """
    _TRACKED.discard(task)
    name = task.get_name()
    throttle_sec, group = _THROTTLED_TASKS.pop(task, (0.0, name))
    if task.cancelled():
        if throttle_sec <= 0:
            logger.info("[bg] %s — 취소됨", name)
        return
    exc = task.exception()
    if exc is None:
        if throttle_sec <= 0:
            logger.info("[bg] %s — 마쳤습니다", name)
        return
    if throttle_sec > 0:
        suppressed = _suppressed_since_last_say(group, exc, throttle_sec)
        if suppressed is None:
            return
        if suppressed:
            logger.error(
                "[bg] ★%s 가 실패했습니다★ 다시 시도하지 않습니다 — %r"
                " (같은 사유 %d건을 함께 묶었습니다)",
                name, exc, suppressed, exc_info=exc)
            return
    logger.error("[bg] ★%s 가 실패했습니다★ 다시 시도하지 않습니다 — %r",
                 name, exc, exc_info=exc)


def spawn(
    coro: Coroutine[Any, Any, Any],
    name: str,
    *,
    loop: Optional[asyncio.AbstractEventLoop] = None,
    throttle_sec: float = 0.0,
    throttle_key: Optional[str] = None,
) -> asyncio.Task:
    """뒷일을 띄우고 **참조를 붙든다**. `name` 은 로그에 그대로 찍힌다.

    `loop` 를 주면 그 루프에 건다(호출부가 특정 루프를 이미 잡고 있는 경우).
    주지 않으면 지금 도는 루프에 건다.

    `throttle_sec` 을 주면 **잦은 자리**로 본다 — 정상 종료·취소는 안 적고,
    실패는 **같은 사유를 그 초에 한 번만** 적되 삼킨 건수를 함께 적는다.
    `throttle_key` 는 묶음 이름이다(안 주면 `name`). 종목코드처럼 매번 달라지는
    것이 이름에 들어가는 자리는 **반드시 줘야** 한 묶음으로 묶인다.
    """
    if loop is not None:
        task = loop.create_task(coro, name=name)
    else:
        task = asyncio.create_task(coro, name=name)
    _TRACKED.add(task)
    if throttle_sec > 0:
        _THROTTLED_TASKS[task] = (throttle_sec, throttle_key or name)
    task.add_done_callback(_on_done)
    return task


def tracked_count() -> int:
    """지금 붙들고 있는 개수 — 시험·점검용."""
    return len(_TRACKED)
