"""KIS WebSocket 실시간 시세 클라이언트 (v9.4 스캐폴드).

KIS Open API WebSocket 사양:
  - 모의/실전 별도 엔드포인트
  - approval_key 발급 → ws 연결 → trnm=PINGPONG 유지
  - tr_id=H0STCNT0 (국내 주식 체결가) — 종목별 구독
  - 수신 메시지 파싱 후 in-process broadcaster 로 발송

현재 단계: 스캐폴드 — 연결 라이프사이클 + ping/pong + 구독 메서드 갖춤.
실 운영 시 환경변수 KIS_APP_KEY/SECRET 등록 + start() 호출 필요.

main.py lifespan 자동 시작 ✗ (KIS 자격증명 필요한 옵트인 서비스).
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
from dataclasses import dataclass, field
from typing import Optional, Callable, Awaitable

logger = logging.getLogger(__name__)

WS_REAL_URL = "ws://ops.koreainvestment.com:21000"
WS_MOCK_URL = "ws://ops.koreainvestment.com:31000"
REST_BASE = "https://openapi.koreainvestment.com:9443"
REST_MOCK = "https://openapivts.koreainvestment.com:29443"


@dataclass
class TickEvent:
    """체결 1건 — 구독자에게 전달되는 데이터."""
    symbol: str
    price: float
    volume: int
    timestamp_ms: int
    raw: dict = field(default_factory=dict)


class KisWebSocketService:
    """단일 KIS WebSocket 연결 — 멀티 종목 구독 + 브로드캐스트.

    옵트인 서비스 — start() 호출되어야 동작.
    """

    def __init__(self, is_mock: bool = True):
        self.is_mock = is_mock
        self.ws_url = WS_MOCK_URL if is_mock else WS_REAL_URL
        self.rest_url = REST_MOCK if is_mock else REST_BASE
        self.approval_key = ""
        self.subscribed: set[str] = set()
        self.listeners: list[Callable[[TickEvent], Awaitable[None]]] = []
        self._ws = None
        self._running = False
        self._task: Optional[asyncio.Task] = None

    def add_listener(self, fn: Callable[[TickEvent], Awaitable[None]]) -> None:
        self.listeners.append(fn)

    async def _issue_approval_key(self) -> bool:
        """REST 로 WebSocket 접속용 approval_key 발급."""
        try:
            import httpx
        except ImportError:
            logger.error("[KisWS] httpx 미설치")
            return False

        app_key = os.getenv("KIS_APP_KEY", "")
        app_secret = os.getenv("KIS_APP_SECRET", "")
        if not (app_key and app_secret):
            logger.warning("[KisWS] KIS_APP_KEY/SECRET 미설정 — approval_key 발급 불가")
            return False

        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.post(
                f"{self.rest_url}/oauth2/Approval",
                json={
                    "grant_type": "client_credentials",
                    "appkey": app_key,
                    "secretkey": app_secret,
                },
            )
            if res.status_code == 200:
                self.approval_key = res.json().get("approval_key", "")
                return bool(self.approval_key)
            logger.error(f"[KisWS] approval_key 발급 실패: {res.status_code}")
            return False

    async def start(self) -> bool:
        """서비스 시작 — approval_key 발급 + WS 연결 + 백그라운드 루프 시작."""
        if self._running:
            return True
        if not await self._issue_approval_key():
            return False
        self._running = True
        self._task = asyncio.create_task(self._run_loop())
        return True

    async def stop(self) -> None:
        self._running = False
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        if self._ws is not None:
            try:
                await self._ws.close()
            except Exception:
                pass

    async def subscribe(self, symbol: str) -> bool:
        """종목 체결 (H0STCNT0) 실시간 구독."""
        if symbol in self.subscribed:
            return True
        if self._ws is None:
            return False
        msg = {
            "header": {
                "approval_key": self.approval_key,
                "custtype": "P",
                "tr_type": "1",
                "content-type": "utf-8",
            },
            "body": {
                "input": {"tr_id": "H0STCNT0", "tr_key": symbol},
            },
        }
        await self._ws.send(json.dumps(msg))
        self.subscribed.add(symbol)
        logger.info(f"[KisWS] subscribe {symbol}")
        return True

    async def unsubscribe(self, symbol: str) -> bool:
        if symbol not in self.subscribed:
            return True
        if self._ws is None:
            return False
        msg = {
            "header": {
                "approval_key": self.approval_key,
                "custtype": "P",
                "tr_type": "2",   # 해제
                "content-type": "utf-8",
            },
            "body": {
                "input": {"tr_id": "H0STCNT0", "tr_key": symbol},
            },
        }
        await self._ws.send(json.dumps(msg))
        self.subscribed.discard(symbol)
        return True

    async def _run_loop(self) -> None:
        try:
            import websockets
        except ImportError:
            logger.error("[KisWS] websockets 미설치 (requirements: websockets>=12)")
            return

        while self._running:
            try:
                async with websockets.connect(self.ws_url, ping_interval=30) as ws:
                    self._ws = ws
                    logger.info(f"[KisWS] WS 연결 완료: {self.ws_url}")
                    # 사전 구독 복구
                    saved = list(self.subscribed)
                    self.subscribed.clear()
                    for s in saved:
                        await self.subscribe(s)

                    async for msg in ws:
                        if not self._running:
                            break
                        try:
                            await self._handle_message(msg)
                        except Exception as e:
                            logger.error(f"[KisWS] 메시지 처리 오류: {e}")
            except asyncio.CancelledError:
                raise
            except Exception as e:
                logger.warning(f"[KisWS] 연결 끊김, 5초 후 재시도: {e}")
                self._ws = None
                if self._running:
                    await asyncio.sleep(5)

    async def _handle_message(self, raw: str) -> None:
        """KIS 메시지 파싱 + 리스너 broadcast.

        H0STCNT0 응답: pipe(|) 구분 텍스트
          0|tr_id|tr_key|stck_cntg_hour|stck_prpr|stck_oprc|...
        """
        if not raw or raw.startswith("{"):
            # JSON (PINGPONG 등) — 핸들링 생략
            return
        parts = raw.split("|")
        if len(parts) < 4:
            return
        tr_id = parts[1]
        if tr_id != "H0STCNT0":
            return
        body = parts[3].split("^")
        if len(body) < 5:
            return
        try:
            event = TickEvent(
                symbol=body[0],
                price=float(body[2]),
                volume=int(body[12]) if len(body) > 12 else 0,
                timestamp_ms=int(body[1]) if body[1].isdigit() else 0,
                raw={"tr_id": tr_id, "fields": body[:13]},
            )
        except Exception:
            return

        for fn in self.listeners:
            try:
                await fn(event)
            except Exception as e:
                logger.error(f"[KisWS] listener 오류: {e}")


# ── 글로벌 싱글톤 (옵트인) ───────────────────────────────────────────────
_service: Optional[KisWebSocketService] = None


def get_kis_ws() -> Optional[KisWebSocketService]:
    return _service


def resubscribe_symbol(symbol: str) -> bool:
    """stale 종목 재구독 (live_price_cache 의 자동복구 cron 이 호출).

    동기 컨텍스트에서 호출되므로, 실행 중인 이벤트 루프가 있으면 코루틴을 예약하고,
    없으면 일시적으로 실행한다. KIS WS 서비스가 미가동이면 False(정직한 실패).
    """
    svc = _service
    if svc is None:
        return False
    import asyncio
    try:
        from app.core.background_tasks import spawn as _spawn_bg
        coro = svc.subscribe(symbol)
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        if loop is not None:
            # ★참조를 붙든다★ 이벤트 루프는 태스크를 약한 참조로만 들고 있다 —
            # 반환값을 아무도 안 잡으면 GC 가 **재구독 중인** 태스크를 가져갈 수 있다.
            # 그러면 종목은 stale 인 채로 남는데 이 함수는 이미 True 를 돌려준 뒤라,
            # 복구 통계는 「성공」으로 세고 고객 화면은 멈춘 값을 계속 보여 준다.
            # 터져도 여태 아무 데도 안 찍혔다 — 이제 `[bg]` 로 사유가 남는다.
            _spawn_bg(coro, f"kis-resubscribe:{symbol}", loop=loop)
        else:
            asyncio.run(coro)
        return True
    except Exception:
        return False


async def init_kis_ws(*, is_mock: bool = True) -> bool:
    """어드민이 명시적 호출 — KIS 자격증명 있을 때만.

    live_price_cache 에 tick 자동 broadcast 리스너 등록.
    """
    global _service
    if _service is not None:
        return True
    _service = KisWebSocketService(is_mock=is_mock)

    # tick → live_price_cache 자동 반영
    from app.services.live_price_cache import update_price

    async def _on_tick(ev: TickEvent) -> None:
        update_price(ev.symbol, ev.price, ev.volume, source="kis_ws")

    _service.add_listener(_on_tick)
    return await _service.start()


async def shutdown_kis_ws() -> None:
    global _service
    if _service:
        await _service.stop()
        _service = None
