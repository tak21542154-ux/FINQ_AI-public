"""WS 재연결 공용 유틸 (S7 — 2026-07 매매 안정성 스프린트).

python-kis 의 `_run_forever()` / `_restore_subscriptions()` 패턴
(HANDOFF/09_TRADING_STABILITY_RESEARCH.md §1·§4·§12.1, 확인 3-0):

    끊김 감지 → 지수 백오프 + jitter 재연결 → ★끊기기 전 구독 목록 자동 재등록★

설계 원칙:
- §178 정직: 연결 상태를 절대 숨기지 않는다 — `get_status()` 가 실제
  connected / last_error / 끊김 사유를 그대로 노출한다. 끊긴 동안
  "연결된 척" 하는 API 는 제공하지 않는다.
- 백오프 상한(`BackoffPolicy.max_delay`) + jitter + 선택적 give-up
  (`max_consecutive_failures`) 으로 tight-loop / 무한루프 방지.
- `shutdown()` 으로 협조적 취소 — 백오프 대기 중에도 즉시 깨어난다.
- 전송 프로토콜 불문: 콜백(connect / run_session / resubscribe)만 주입하면
  websockets 연결이든 httpx 폴링 세션이든 동일하게 감독한다.

적용 1호: `app/services/realtime_quote_streamer.py` (S7).
이후 재사용 예정: `kiwoom_condition_ws`(S8), `bridge_relay` outbound(S10).
"""
from __future__ import annotations

import asyncio
import inspect
import logging
import random
import time
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Dict, Optional, Set

logger = logging.getLogger(__name__)

# 콜백 시그니처
#   connect()            -> 연결 객체(성공) / 예외(실패)
#   run_session(conn)    -> 끊길 때까지 블로킹. 반환값(str|None)=끊김 사유. 예외도 끊김으로 처리.
#   resubscribe(conn, subs) -> 재연결 직후, 끊기기 전 구독 스냅샷(dict key→payload)을 재등록.
ConnectFn = Callable[[], Awaitable[Any]]
SessionFn = Callable[[Any], Awaitable[Optional[str]]]
ResubscribeFn = Callable[[Any, Dict[str, Any]], Awaitable[None]]
CloseFn = Callable[[Any], Awaitable[None]]


@dataclass
class BackoffPolicy:
    """지수 백오프 + jitter. delay(n) = min(initial*factor^(n-1), max_delay) ± jitter.

    상한은 max_delay 로 엄격히 캡 — 무한 증가 방지.
    """

    initial: float = 1.0
    factor: float = 2.0
    max_delay: float = 30.0
    jitter_ratio: float = 0.3  # base 대비 ±30% 랜덤

    def delay(self, attempt: int) -> float:
        """attempt: 1부터(연속 실패 1회 후 첫 대기)."""
        n = max(0, attempt - 1)
        try:
            base = min(self.initial * (self.factor ** n), self.max_delay)
        except OverflowError:
            base = self.max_delay
        if self.jitter_ratio <= 0:
            return max(0.0, base)
        low = base * (1 - self.jitter_ratio)
        high = base * (1 + self.jitter_ratio)
        # 상한 엄격 캡(jitter 가 상한을 뚫지 않게)
        return max(0.0, min(random.uniform(low, high), self.max_delay))


class ReconnectingWSClient:
    """끊김 감지 → 백오프 재연결 → 구독 자동 재등록을 감독하는 공용 클라이언트.

    사용:
        client = ReconnectingWSClient(
            name="my-ws", connect=..., run_session=..., resubscribe=...)
        client.subscribe("005930")          # 언제든(연결 전/후) 구독 등록
        await client.run()                  # 감독 루프(보통 asyncio.create_task)
        ...
        await client.shutdown()             # 협조적 종료

    구독 목록은 이 객체가 진실원장으로 보관하므로, 재연결 시 resubscribe 콜백에
    끊기기 전 스냅샷이 그대로 전달된다(python-kis _restore_subscriptions 패턴).
    """

    def __init__(
        self,
        *,
        name: str,
        connect: ConnectFn,
        run_session: SessionFn,
        resubscribe: Optional[ResubscribeFn] = None,
        close_conn: Optional[CloseFn] = None,
        backoff: Optional[BackoffPolicy] = None,
        max_consecutive_failures: Optional[int] = None,
    ) -> None:
        self.name = name
        self._connect = connect
        self._run_session = run_session
        self._resubscribe = resubscribe
        self._close_conn = close_conn
        self.backoff = backoff or BackoffPolicy()
        self.max_consecutive_failures = max_consecutive_failures

        self._subs: Dict[str, Any] = {}
        self._conn: Any = None
        self._shutdown = asyncio.Event()

        # 상태 — §178 정직: 실제 값 그대로 노출
        self._connected = False
        self._connecting = False
        self._gave_up = False
        self._consecutive_failures = 0
        self._reconnect_count = 0  # 재시도(백오프 대기) 횟수 누적
        self._connect_count = 0    # 연결 성공 횟수 누적
        self._last_error: Optional[str] = None
        self._last_connected_at: Optional[float] = None
        self._last_disconnect_at: Optional[float] = None
        self._last_disconnect_reason: Optional[str] = None

    # ── 구독 레지스트리 ─────────────────────────────────────────
    def subscribe(self, key: str, payload: Any = None) -> None:
        """구독 등록 — 재연결 시 자동 재등록 대상이 된다."""
        if key:
            self._subs[key] = payload

    def unsubscribe(self, key: str) -> None:
        self._subs.pop(key, None)

    def subscription_keys(self) -> Set[str]:
        return set(self._subs.keys())

    def subscriptions_snapshot(self) -> Dict[str, Any]:
        return dict(self._subs)

    # ── 상태 (정직 노출 §178) ───────────────────────────────────
    @property
    def connected(self) -> bool:
        return self._connected

    @property
    def is_shutdown(self) -> bool:
        return self._shutdown.is_set()

    def get_status(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "connected": self._connected,
            "connecting": self._connecting,
            "gave_up": self._gave_up,
            "shutdown": self._shutdown.is_set(),
            "consecutive_failures": self._consecutive_failures,
            "reconnect_count": self._reconnect_count,
            "connect_count": self._connect_count,
            "last_error": self._last_error,
            "last_connected_at": self._last_connected_at,
            "last_disconnect_at": self._last_disconnect_at,
            "last_disconnect_reason": self._last_disconnect_reason,
            "subscriptions": len(self._subs),
        }

    # ── 수명주기 ────────────────────────────────────────────────
    def start(self) -> "asyncio.Task[None]":
        """감독 루프를 백그라운드 태스크로 시작."""
        return asyncio.create_task(self.run(), name=f"ws-reconnect:{self.name}")

    async def shutdown(self) -> None:
        """협조적 종료 — 백오프 대기 즉시 해제 + 현재 연결 close."""
        self._shutdown.set()
        conn, self._conn = self._conn, None
        if conn is not None:
            await self._close(conn)

    async def run(self) -> None:
        """감독 루프: connect → resubscribe → run_session → (끊김) → 백오프 → 반복.

        종료 조건: shutdown() 호출, 또는 max_consecutive_failures 도달(give-up —
        상태에 gave_up=True 로 정직하게 남긴다).
        """
        logger.info(f"[ws-reconnect:{self.name}] 감독 루프 시작")
        while not self._shutdown.is_set():
            # 1) 연결
            self._connecting = True
            try:
                conn = await self._connect()
            except asyncio.CancelledError:
                self._connecting = False
                raise
            except Exception as e:  # noqa: BLE001
                self._connecting = False
                self._record_failure(f"connect: {type(e).__name__}: {e}")
                if self._check_give_up():
                    return
                if await self._backoff_wait():
                    break
                continue
            self._connecting = False
            self._conn = conn

            # 2) 끊기기 전 구독 목록 자동 재등록 (python-kis _restore_subscriptions)
            snapshot = self.subscriptions_snapshot()
            if self._resubscribe is not None and snapshot:
                try:
                    await self._resubscribe(conn, snapshot)
                except asyncio.CancelledError:
                    await self._close(conn)
                    raise
                except Exception as e:  # noqa: BLE001
                    await self._close(conn)
                    self._conn = None
                    self._record_failure(f"resubscribe: {type(e).__name__}: {e}")
                    if self._check_give_up():
                        return
                    if await self._backoff_wait():
                        break
                    continue

            # 3) 연결 성공 확정 — 실패 카운터 리셋
            self._connected = True
            self._connect_count += 1
            self._consecutive_failures = 0
            self._last_connected_at = time.time()
            self._last_error = None
            logger.info(
                f"[ws-reconnect:{self.name}] ✅ 연결 (구독 {len(snapshot)}건 복원 대상)"
            )

            # 4) 세션 실행 — 반환/예외 = 끊김
            reason = "session_ended"
            try:
                r = await self._run_session(conn)
                if r:
                    reason = str(r)
            except asyncio.CancelledError:
                self._mark_disconnected("cancelled")
                await self._close(conn)
                self._conn = None
                raise
            except Exception as e:  # noqa: BLE001
                reason = f"session_error: {type(e).__name__}: {e}"

            self._mark_disconnected(reason)
            await self._close(conn)
            self._conn = None

            if self._shutdown.is_set():
                break

            # 5) 끊김 = 실패 1회로 집계 후 백오프 재연결
            self._record_failure(reason)
            if self._check_give_up():
                return
            if await self._backoff_wait():
                break

        self._connected = False
        logger.info(f"[ws-reconnect:{self.name}] 감독 루프 종료 (shutdown)")

    # ── 내부 ────────────────────────────────────────────────────
    def _mark_disconnected(self, reason: str) -> None:
        if self._connected:
            logger.warning(f"[ws-reconnect:{self.name}] 연결 끊김: {reason}")
        self._connected = False
        self._last_disconnect_at = time.time()
        self._last_disconnect_reason = reason

    def _record_failure(self, err: str) -> None:
        self._consecutive_failures += 1
        self._last_error = err
        logger.warning(
            f"[ws-reconnect:{self.name}] 실패 {self._consecutive_failures}회: {err}"
        )

    def _check_give_up(self) -> bool:
        if (
            self.max_consecutive_failures is not None
            and self._consecutive_failures >= self.max_consecutive_failures
        ):
            self._gave_up = True
            self._connected = False
            logger.error(
                f"[ws-reconnect:{self.name}] 연속 {self._consecutive_failures}회 실패 — "
                f"재연결 중단(give-up). 상태는 gave_up=True 로 정직 노출."
            )
            return True
        return False

    async def _backoff_wait(self) -> bool:
        """백오프 대기. shutdown 이 대기 중 설정되면 True(=루프 종료) 반환."""
        delay = self.backoff.delay(max(1, self._consecutive_failures))
        self._reconnect_count += 1
        logger.info(
            f"[ws-reconnect:{self.name}] {delay:.1f}s 후 재연결 시도 "
            f"(연속실패 {self._consecutive_failures})"
        )
        try:
            await asyncio.wait_for(self._shutdown.wait(), timeout=delay)
            return True
        except asyncio.TimeoutError:
            return False

    async def _close(self, conn: Any) -> None:
        """연결 객체 정리 — close_conn 콜백 우선, 없으면 aclose()/close() 시도."""
        try:
            if self._close_conn is not None:
                await self._close_conn(conn)
                return
            for meth_name in ("aclose", "close"):
                meth = getattr(conn, meth_name, None)
                if meth is None:
                    continue
                result = meth()
                if inspect.isawaitable(result):
                    await result
                return
        except Exception as e:  # noqa: BLE001
            logger.debug(f"[ws-reconnect:{self.name}] close 중 무시된 오류: {e}")
