"""실시간 시세 스트리머 — 네이버 금융 폴링 + WebSocket broadcast.

EXE 의 useBridgeWS 가 ws://localhost:8000/ws/realtime 구독 시,
이 서비스가 1초마다 네이버 finance API 폴링해서 quote/orderbook 메시지 push.

브릿지 (키움 OCX) 가 죽어있을 때도 실시간 시세 흐름 유지 = 사용자 입장에서 화면 살아있음.

v9 (2026-05-10): bridge live 감지 시 해당 종목은 네이버 폴링 skip — 키움 실시간이 우선.
v10 (S7, 2026-07-09): 공용 ws_reconnect 유틸(ReconnectingWSClient) 적용 1호.
  - 구독 목록의 진실원장이 ReconnectingWSClient 레지스트리로 이동 —
    세션이 죽고 재시작해도 구독이 유지·자동 복원된다(python-kis 패턴).
  - 폴링 세션의 예기치 못한 오류 → 지수 백오프+jitter 후 새 httpx 세션으로 재시작
    (기존: 고정 1초 재시도).
  - 연결(세션) 상태를 get_streamer_status() 로 정직하게 노출(§178 — 끊김 은폐 금지).
  - 공개 인터페이스 불변: add_subscription / get_subscriptions / mark_bridge_live /
    is_bridge_live / run_realtime_streamer / DEFAULT_CODES.
"""
from __future__ import annotations

import asyncio
import logging
import time as _time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, Optional, Set

import httpx

from app.services.ws_reconnect import BackoffPolicy, ReconnectingWSClient

logger = logging.getLogger(__name__)

# 기본 종목 — EXE 가 자주 보는 것들
DEFAULT_CODES: Set[str] = {"005930", "000660", "035720", "035420", "005380", "373220"}

_KST = timezone(timedelta(hours=9))


# bridge (키움) 가 최근 push 한 종목 → 그 종목은 네이버 skip
_bridge_live: dict[str, float] = {}  # code → last_push_ts
BRIDGE_LIVE_TTL = 5.0  # 초


def mark_bridge_live(code: str) -> None:
    """bridge_server.py 가 키움 실시간 데이터 broadcast 하면 호출.

    이 종목은 5초 동안 네이버 폴링 skip — 키움 실시간 데이터가 우선.
    """
    if code:
        _bridge_live[code] = _time.time()


def is_bridge_live(code: str) -> bool:
    ts = _bridge_live.get(code)
    if ts is None:
        return False
    return (_time.time() - ts) < BRIDGE_LIVE_TTL


async def _fetch_naver_quote(client: httpx.AsyncClient, codes: Iterable[str]) -> list[dict]:
    """네이버 polling API — 한 번에 여러 종목 시세 (CP949 인코딩)."""
    try:
        codes_param = "|".join(f"SERVICE_ITEM:{c}" for c in codes)
        r = await client.get(
            "https://polling.finance.naver.com/api/realtime",
            params={"query": codes_param},
            timeout=4,
        )
        if r.status_code != 200:
            return []
        # 네이버 API 는 CP949 / EUC-KR 응답 — UTF-8 강제 디코딩 시 실패함
        import json as _json
        try:
            text = r.content.decode("cp949")
        except Exception:
            text = r.content.decode("utf-8", errors="replace")
        data = _json.loads(text)
        result = data.get("result", {}) or {}
        out = []
        for area in result.get("areas", []) or []:
            for item in area.get("datas", []) or []:
                code = item.get("cd")
                if not code:
                    continue
                price = item.get("nv") or 0   # 현재가
                prev = item.get("pcv") or 0   # 전일종가
                change = (item.get("cv") or 0)  # 전일대비
                rate = item.get("cr") or 0     # 등락률
                rf = item.get("rf", "")        # 등락 부호: 1=상승, 2=상한, 4=하락, 5=하한
                # 부호 적용
                if rf in ("4", "5") and change > 0:
                    change = -change
                if rf in ("4", "5") and rate > 0:
                    rate = -rate
                volume = item.get("aq") or 0
                name = item.get("nm") or code
                out.append({
                    "code": code,
                    "name": name,
                    "price": int(price),
                    "change": int(change),
                    "changeRate": float(rate),
                    "volume": int(volume),
                    "open": int(item.get("ov") or 0),
                    "high": int(item.get("hv") or 0),
                    "low": int(item.get("lv") or 0),
                    "prev": int(prev),
                })
        return out
    except Exception as e:
        logger.debug(f"[quote-poll] {e}")
        return []


#: 평소 국내 정규장(분). 그 날 표에 특례가 있으면 이 값 대신 표를 쓴다.
_KR_REGULAR_OPEN = 9 * 60
_KR_REGULAR_CLOSE = 15 * 60 + 30
#: 장후 시간외단일가(분) — 평소 16:00~18:00.
_KR_AFTER_OPEN = 16 * 60
_KR_AFTER_CLOSE = 18 * 60


def _kr_market_state(now: Optional[datetime] = None) -> tuple[str, bool, Optional[str]]:
    """KST 기준 한국 시장 상태. ``(state, is_open, reason)``.

      state: 'regular' 정규장 / 'after' 장후 시간외 / 'closed' 기타·주말·휴장
      is_open: True 면 시세 push 가 뜻이 있다. False 면 폴링을 멈춘다.
      reason: 닫혀 있으면 사유('추석 연휴'·'주말'), 시간표가 옮겨진 날이면 그 사유('수능').

    ★이 판정이 고객 화면의 시세를 켜고 끈다★ `_run_poll_session` 이 `is_open`
    이 False 면 네이버 폴링을 통째로 멈춘다. 그래서 여기가 틀리면 **열린 장에서
    시세가 멈추거나, 닫힌 장에서 굳은 값이 실시간처럼 흐른다.**

    ★달력을 보지 않던 자리다★ 실측(2026-08-27, 수정 전):

        2026-09-24(목) 10:00 추석 연휴   state=regular open=True  ← 종일 폴링
        2026-10-09(금) 09:30 한글날      state=regular open=True
        2026-12-31(목) 11:00 연말 폐장일  state=regular open=True
        2027-02-08(월) 10:00 설날 연휴    state=regular open=True
        2026-11-19(목) 09:30 수능일      state=regular open=True  ← 아직 안 열렸다
        2026-11-19(목) 15:35 수능일      state=closed  open=False ← ★열린 장인데 멈춘다★
        2026-11-19(목) 16:00 수능일      state=after   open=True  ← 정규장인데 '시간외'

    수능일은 정규장이 10:00~16:30 으로 한 시간 순연된다(`market_holidays`).
    못박힌 15:30 마감 때문에 **15:30~16:00 삼십 분 동안 실시간 시세가 끊겼다** —
    같은 시각 예약매매 엔진은 그 장에 주문을 낸다(`9b297b8b`). 주문은 나가는데
    화면 가격은 15:30 에 멈춘 채였다.

    ★모르는 해는 예전 그대로★ `holiday_name`·`special_hours` 는 달력이 없는 해에
    None 을 준다. 모른다고 시세를 끄면 고객이 볼 수 있던 장을 잃는다(§178).

    ★시간외단일가 창도 그 날 옮겨진다★ 수능일 장후 시간외단일가는 평소
    16:00~18:00 이 **17:00~18:00** 이 된다(개시만 순연, 마감은 18:00 그대로 —
    `market_holidays._KR_SPECIAL_AFTER` 에 출처를 적었다). 이 표가 붙기 전에는
    정규장 마감(16:30) 직후인 **16:31~17:00 을 '시간외 개장' 으로 보고 폴링**해,
    거래가 한 건도 없는 창에서 굳은 값을 실시간처럼 흘렸다.
    ★모르는 해는 평소 창★ `special_after_hours` 가 None 이면 16:00~18:00 그대로다.
    """
    kst = (now or datetime.now(_KST)).astimezone(_KST)
    if kst.weekday() >= 5:
        return "closed", False, "주말"

    from app.services import market_holidays

    holiday = market_holidays.holiday_name("kr_stock", kst.date())
    if holiday:
        return "closed", False, holiday

    special = market_holidays.special_hours("kr_stock", kst.date())
    if special:
        reason, open_min, close_min = special
    else:
        reason, open_min, close_min = None, _KR_REGULAR_OPEN, _KR_REGULAR_CLOSE

    special_after = market_holidays.special_after_hours("kr_stock", kst.date())
    if special_after:
        reason = reason or special_after[0]
        after_open, after_close = special_after[1], special_after[2]
    else:
        after_open, after_close = _KR_AFTER_OPEN, _KR_AFTER_CLOSE

    minutes = kst.hour * 60 + kst.minute
    if open_min <= minutes <= close_min:
        return "regular", True, reason
    # 정규장이 뒤로 밀린 날은 시간외 창의 앞부분이 정규장과 겹칠 수 있다 — 정규장이 이긴다.
    if after_open <= minutes <= after_close and minutes > close_min:
        return "after", True, reason
    return "closed", False, reason


# ── ws_reconnect 배선 (S7) ──────────────────────────────────────────


async def _connect_session() -> httpx.AsyncClient:
    """'연결' = 네이버 폴링용 httpx 세션 생성 (기존 async with 블록과 동일 파라미터)."""
    return httpx.AsyncClient(timeout=5)


async def _restore_subscriptions(client: httpx.AsyncClient, subs: Dict[str, Any]) -> None:
    """재연결 직후 구독 복원 — 폴링 방식이므로 레지스트리 스냅샷 기준 폴링 재개.

    (실 WS 어댑터라면 여기서 subscribe 프레임을 재전송한다 — S8/S10 참고.)
    """
    logger.info(f"[quote-stream] 구독 {len(subs)}종목 폴링 재개 (자동 재등록)")


async def _run_poll_session(client: httpx.AsyncClient) -> str:
    """KST 시장 시간에만 네이버 시세 폴링 + WS broadcast (기존 루프 동일).

    ⚠️ 호가는 키움 OCX bridge (실데이터) 만 송출. 합성 호가는 자본시장법 §178 시세조종 오인
       소지가 있어 절대 금지. 호가 채널이 비면 프론트는 '데이터 없음' 표시.

    예기치 못한 예외는 감독자(ReconnectingWSClient)로 전파 → 백오프 후 새 세션.
    """
    from app.ws.realtime import manager as ws_manager

    last_state = None
    while True:
        state, is_open, reason = _kr_market_state()
        if state != last_state:
            logger.info(f"[quote-stream] market state -> {state}"
                        + (f" ({reason})" if reason else ""))
            try:
                # ★사유를 함께 보낸다(§178)★ 시세가 멈춘 것이 '휴장이라서'인지
                #   '연결이 끊겨서'인지 화면이 구분할 수 있어야 한다.
                msg: Dict[str, Any] = {"type": "market_status", "state": state, "open": is_open}
                if reason:
                    msg["reason"] = reason
                await ws_manager.broadcast_all(msg)
            except Exception:
                pass
            last_state = state

        if not is_open:
            # 장 외: polling 중단 (전일 종가만 캐시에 남기고 push 없음)
            await asyncio.sleep(30)
            continue

        # bridge live 종목 제외 — 키움 실시간이 더 정확
        all_codes = get_subscriptions()
        codes = [c for c in all_codes if not is_bridge_live(c)]
        if not codes:
            await asyncio.sleep(1)
            continue
        quotes = await _fetch_naver_quote(client, codes)
        for q in quotes:
            # 시세만 broadcast — 호가는 키움 bridge 가 담당 (합성 금지)
            msg_quote = {
                "type": "quote", "code": q["code"], "data": q,
                "source": "naver", "marketState": state,
            }
            try:
                await ws_manager.broadcast_all(msg_quote)
            except Exception as e:
                logger.debug(f"[quote-stream] broadcast: {e}")
        await asyncio.sleep(1)


def _make_streamer_client() -> ReconnectingWSClient:
    client = ReconnectingWSClient(
        name="quote-stream",
        connect=_connect_session,
        run_session=_run_poll_session,
        resubscribe=_restore_subscriptions,
        # 기존 bridge_relay 관례(1→2→4→8→16→30s)와 동일한 상한
        backoff=BackoffPolicy(initial=1.0, factor=2.0, max_delay=30.0, jitter_ratio=0.3),
    )
    for _c in DEFAULT_CODES:
        client.subscribe(_c)
    return client


# 모듈 싱글턴 — 구독 진실원장 (run 전에도 add_subscription 가능)
streamer_client: ReconnectingWSClient = _make_streamer_client()


def add_subscription(code: str) -> None:
    if code and code.strip().isdigit() and len(code.strip()) == 6:
        streamer_client.subscribe(code.strip())


def get_subscriptions() -> Set[str]:
    return streamer_client.subscription_keys()


def get_streamer_status() -> Dict[str, Any]:
    """스트리머 세션 상태 정직 노출(§178) — admin/health 등에서 참조 가능."""
    return streamer_client.get_status()


async def run_realtime_streamer() -> None:
    """시세 스트리머 진입점 — ws_reconnect 감독 루프에 위임.

    main.py lifespan 에서 asyncio.create_task() 로 등록.
    """
    logger.info("[quote-stream] 시세 스트리머 시작 (시장 시간 게이팅 + ws_reconnect 감독)")
    await streamer_client.run()
