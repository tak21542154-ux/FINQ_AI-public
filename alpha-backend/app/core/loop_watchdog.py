"""이벤트 루프 감시견 — 루프가 멎으면 스택을 남기고 프로세스를 끝낸다(systemd 가 되살린다).

★왜 생겼나 (2026-10-28 02:58 KST 운영 사고)★ 단일 워커 uvicorn 의 asyncio 루프가
어느 요청 뒤 **완전히 멈췄다** — 서버 안에서도 `/health` 가 응답하지 않았고(000),
WS 는 accept 만 되고, nginx 는 504/499 만 쌓였다. 프로세스는 `active` 였고 CPU 도
한가해 systemd 도 감시 스크립트(30분 prod-smoke)도 «정상»이라 믿었다. 사람이 로그를
보고 재기동할 때까지 **5분 넘게 전 고객이 아무것도 못 했다.** 원인 스택은 남지 않았다.

이 감시견은 두 가지를 한다:
  1. 별도 스레드에서 N초마다 루프에 «표식» 콜백을 넣고, 표식이 `STALL_SEC` 안에
     돌아오지 않으면 **모든 스레드의 파이썬 스택**을 stderr(journal) 에 덤프한다
     — 다음에 또 멎으면 어디서 멎었는지 남는다.
  2. 그 뒤 `os._exit(3)` 으로 프로세스를 끝낸다. systemd(`Restart=always`, 5초)가
     되살려 고객 중단을 분 단위에서 **10초 안팎**으로 줄인다. 멎은 루프는 스스로
     풀리지 않는다는 것을 실측했으므로(5분+), 기다리는 쪽이 더 나쁘다.

끄기: 환경변수 `ALPHA_LOOP_WATCHDOG=0`. 테스트(`ALPHA_SKIP_SCHEDULERS=1`)에서는 기동하지 않는다.
"""
from __future__ import annotations

import asyncio
import faulthandler
import logging
import os
import sys
import threading
import time
from typing import Callable, Optional

logger = logging.getLogger(__name__)

#: 표식 주기(초)
TICK_SEC = 5.0
#: 이 초 동안 표식이 안 돌아오면 멎은 것으로 본다 — 느린 요청(최대 수십 초)과 구분되게 넉넉히.
STALL_SEC = 90.0


class LoopWatchdog:
    def __init__(
        self,
        loop: asyncio.AbstractEventLoop,
        *,
        stall_sec: float = STALL_SEC,
        tick_sec: float = TICK_SEC,
        clock: Callable[[], float] = time.monotonic,
        on_stall: Optional[Callable[[float], None]] = None,
    ) -> None:
        self._loop = loop
        self._stall_sec = stall_sec
        self._tick_sec = tick_sec
        self._clock = clock
        self._on_stall = on_stall or self._default_on_stall
        self._last_ack = clock()
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    # ── 루프 쪽 ───────────────────────────────────────────────────────────
    def _ack(self) -> None:
        self._last_ack = self._clock()

    # ── 감시 스레드 쪽 ─────────────────────────────────────────────────────
    def check_once(self) -> bool:
        """표식을 하나 넣고, 직전 표식이 한도를 넘겼는지 본다. 멎었으면 True."""
        try:
            self._loop.call_soon_threadsafe(self._ack)
        except RuntimeError:
            # 루프가 닫혔다(정상 종료) — 감시 대상이 없다.
            return False
        age = self._clock() - self._last_ack
        if age > self._stall_sec:
            self._on_stall(age)
            return True
        return False

    def _run(self) -> None:
        while not self._stop.wait(self._tick_sec):
            if self.check_once():
                return

    def start(self) -> "LoopWatchdog":
        self._thread = threading.Thread(target=self._run, name="loop-watchdog", daemon=True)
        self._thread.start()
        return self

    def stop(self) -> None:
        self._stop.set()

    # ── 멎음 처리 ─────────────────────────────────────────────────────────
    @staticmethod
    def _default_on_stall(age: float) -> None:
        msg = (f"[loop-watchdog] ★이벤트 루프가 {age:.0f}초 동안 멎어 있다★ — 모든 스레드 스택을 "
               f"남기고 프로세스를 끝낸다(systemd 가 되살린다). 아래 덤프에서 MainThread 가 "
               f"어디에 서 있는지가 원인이다.")
        logger.critical(msg)
        try:
            sys.stderr.write(msg + "\n")
            faulthandler.dump_traceback(file=sys.stderr, all_threads=True)
            sys.stderr.flush()
        except Exception:  # noqa: BLE001
            pass
        os._exit(3)


def start_if_enabled(loop: Optional[asyncio.AbstractEventLoop] = None) -> Optional[LoopWatchdog]:
    """운영에서만 켠다. 끄는 스위치 `ALPHA_LOOP_WATCHDOG=0`."""
    if os.getenv("ALPHA_LOOP_WATCHDOG", "1") == "0":
        logger.info("[loop-watchdog] 비활성(ALPHA_LOOP_WATCHDOG=0)")
        return None
    loop = loop or asyncio.get_running_loop()
    wd = LoopWatchdog(loop).start()
    logger.info("[loop-watchdog] 기동 — 표식 %ss · 멎음 판정 %ss", TICK_SEC, STALL_SEC)
    return wd
