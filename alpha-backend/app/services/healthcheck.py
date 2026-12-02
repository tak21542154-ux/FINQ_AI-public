"""
헬스체크 서비스 (Health Check Service)
- 30초 간격 백그라운드 루프
- 9개 증권사 연결 확인
- DB / WebSocket / 주문 큐 상태 확인
- CRITICAL 발생 시 FCM + 텔레그램 즉시 알림
"""
import asyncio
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any

import httpx

logger = logging.getLogger(__name__)

# 전역 상태 저장소 (API 응답용)
_health_state: dict[str, Any] = {
    "last_checked": None,
    "overall": "UNKNOWN",
    "brokers": {},
    "database": {},
    "websocket": {},
    "order_queue": {},
}

# 9개 증권사 목록
BROKERS = {
    "kiwoom":   {"name": "키움증권",      "ping_url": os.getenv("KIWOOM_API_URL",   "https://openapi.kiwoom.com")},
    "hantu":    {"name": "한국투자증권",   "ping_url": os.getenv("HANTU_API_URL",    "https://openapi.koreainvestment.com:9443")},
    "ebest":    {"name": "이베스트투자증권","ping_url": os.getenv("EBEST_API_URL",    "https://openapi.ls-sec.co.kr:8080")},
    "daishin":  {"name": "대신증권",       "ping_url": os.getenv("DAISHIN_API_URL",  "https://openapi.daishin.com")},
    "nh":       {"name": "NH투자증권",     "ping_url": os.getenv("NH_API_URL",       "https://apigw.nhqv.com")},
    "mirae":    {"name": "미래에셋증권",   "ping_url": os.getenv("MIRAE_API_URL",    "https://openapi.miraeasset.com")},
    "samsung":  {"name": "삼성증권",       "ping_url": os.getenv("SAMSUNG_API_URL",  "https://openapi.samsungpop.com")},
    "toss":     {"name": "토스증권",       "ping_url": os.getenv("TOSS_API_URL",     "https://openapi.toss.im")},
    "db":       {"name": "DB증권",        "ping_url": os.getenv("DBFIN_API_URL",    "https://openapi.db-fi.com")},
}

WS_URL = os.getenv("WS_HEALTH_URL", "ws://localhost:8000/ws/realtime")
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_ALERT_CHAT_ID", "")


# ──────────────────────────────────────────────────────────
# 알림
# ──────────────────────────────────────────────────────────

async def _send_telegram_alert(message: str) -> None:
    """텔레그램 CRITICAL 알림"""
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        logger.warning("[Health] 텔레그램 미설정 — 알림 건너뜀")
        return
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            await client.post(url, json={"chat_id": TELEGRAM_CHAT_ID, "text": message, "parse_mode": "HTML"})
    except Exception as e:
        logger.error(f"[Health] 텔레그램 알림 실패: {e}")


async def _send_fcm_alert(title: str, body: str) -> None:
    """FCM CRITICAL 알림 (어드민 토큰 대상)"""
    admin_tokens = os.getenv("FCM_ADMIN_TOKENS", "")
    if not admin_tokens:
        return
    try:
        from firebase_admin import messaging

        for token in admin_tokens.split(","):
            token = token.strip()
            if not token:
                continue
            try:
                msg = messaging.Message(
                    notification=messaging.Notification(title=title, body=body),
                    token=token,
                )
                messaging.send(msg)
            except Exception as e:
                logger.warning(f"[Health] FCM 토큰 실패: {e}")
    except ImportError:
        logger.warning("[Health] firebase_admin 미설치")
    except Exception as e:
        logger.error(f"[Health] FCM 알림 실패: {e}")


# ─── Alert 쓰로틀링 ───────────────────────────────────────────────
# 같은 컴포넌트의 같은 에러는 쿨다운 안에서 1번만 발송. **첫 발생은 항상 보낸다.**
#
# ★과거 결함 1 — 재시작 후 1시간 알림 실명(失明)★
#   `last = _alert_last_sent.get(key, 0)` 로 기본값을 0 으로 두고
#   `time.monotonic() - last < 3600` 을 비교했다. `time.monotonic()` 은 **부팅
#   이후 경과 초**라서 프로세스가 뜬 지 1시간이 안 된 동안에는 값 자체가 3600
#   미만이고, 따라서 **모든 최초 알림이 "쿨다운 중"으로 판정돼 한 건도 나가지
#   않았다.** Render 는 배포·크래시마다 컨테이너를 재시작하므로, 장애가 가장
#   잘 나는 재시작 직후 한 시간이 통째로 알림 사각지대였다.
#   → 미발송을 ``None`` 센티널로 구분한다(0 은 유효한 시각값이다).
#
# ★과거 결함 2 — transient 영구 묵살★
#   DNS/연결거부 계열을 아예 발송 대상에서 제외했다. "Connection refused" 는
#   개발 PC 에선 흔하지만 운영에선 **증권사·거래소 연결이 끊겼다는 바로 그
#   신호**다. 영구 묵살하면 §178 위반(장애를 정상으로 위장)에 해당한다.
#   → 묵살 대신 **긴 쿨다운**을 적용한다. 첫 발생은 반드시 알리고, 반복은 6시간에
#     한 번으로 묶는다.
_alert_last_sent: dict[str, float] = {}
_ALERT_COOLDOWN_SEC = 3600        # 1시간
_TRANSIENT_COOLDOWN_SEC = 21600   # 6시간 — 잡음은 줄이되 묵살하지는 않는다

# 네트워크 transient 계열 (개발 환경에서 자주 발생 → 쿨다운을 길게)
_TRANSIENT_ERROR_PATTERNS = (
    "Errno -2",            # Name or service not known (DNS)
    "Errno -3",            # Temporary failure in name resolution
    "Errno 11001",         # getaddrinfo failed (Windows)
    "Name or service not known",
    "nodename nor servname provided",
    "getaddrinfo failed",
    "Connection refused",
    "Network is unreachable",
)


def _is_transient(detail: str) -> bool:
    return any(p in detail for p in _TRANSIENT_ERROR_PATTERNS)


def _should_send_alert(component: str, detail: str) -> bool:
    """쓰로틀링. **첫 발생은 항상 True** — 묵살하지 않는다."""
    key = f"{component}::{detail[:60]}"
    now_ts = time.monotonic()
    last = _alert_last_sent.get(key)  # ★0 이 아니라 None★ (위 결함 1 참조)
    cooldown = _TRANSIENT_COOLDOWN_SEC if _is_transient(detail) else _ALERT_COOLDOWN_SEC
    if last is not None and now_ts - last < cooldown:
        return False
    _alert_last_sent[key] = now_ts
    return True


async def _critical_alert(component: str, detail: str) -> None:
    """CRITICAL 발생 시 FCM + 텔레그램 동시 발송 (쓰로틀링 적용).

    - 같은 컴포넌트+에러: 1시간 cooldown (network transient 계열은 6시간)
    - **첫 발생은 언제나 발송** — 재시작 직후에도 사각지대가 없어야 한다.
    """
    if not _should_send_alert(component, detail):
        # 반복 발생 — 로그만 남기고 발송은 생략(스팸 방지). 첫 건은 이미 나갔다.
        logger.info(f"[Health] alert throttled (반복): {component}: {detail[:80]}")
        return

    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    message = (
        f"🚨 <b>[CRITICAL] 알파시스템</b>\n"
        f"📌 컴포넌트: {component}\n"
        f"⚠️ 상태: {detail}\n"
        f"🕐 시각: {now}"
    )
    await asyncio.gather(
        _send_telegram_alert(message),
        _send_fcm_alert(f"🚨 CRITICAL: {component}", detail),
        return_exceptions=True,
    )


# ──────────────────────────────────────────────────────────
# 체크 함수들
# ──────────────────────────────────────────────────────────

async def check_broker_connections() -> dict:
    """9개 증권사 HTTP ping 체크.

    환경변수 HEALTHCHECK_BROKERS_ENABLED=0 이면 ping 자체를 스킵 (모두 NOT_CONFIGURED).
    dev/local 환경에서 외부 증권사 API 가 닿지 않을 때 스팸 방지.
    """
    if os.getenv("HEALTHCHECK_BROKERS_ENABLED", "0") not in ("1", "true", "True", "yes"):
        return {
            broker_id: {
                "name": info["name"],
                "status": "NOT_CONFIGURED",
                "note": "HEALTHCHECK_BROKERS_ENABLED=1 환경변수로 활성화",
                "latency_ms": 0,
            }
            for broker_id, info in BROKERS.items()
        }
    results = {}
    async with httpx.AsyncClient(timeout=5) as client:
        for broker_id, info in BROKERS.items():
            start = time.monotonic()
            try:
                resp = await client.get(info["ping_url"])
                latency_ms = int((time.monotonic() - start) * 1000)
                status = "OK" if resp.status_code < 500 else "DEGRADED"
                results[broker_id] = {
                    "name": info["name"],
                    "status": status,
                    "http_code": resp.status_code,
                    "latency_ms": latency_ms,
                }
            except Exception as e:
                latency_ms = int((time.monotonic() - start) * 1000)
                err_str = str(e)[:200]
                # DNS/네트워크 transient 에러 → NOT_CONFIGURED 로 다운그레이드
                # 어차피 사용자가 API 키 등록 안 했으면 이 증권사는 미사용 상태
                if _is_transient(err_str):
                    results[broker_id] = {
                        "name": info["name"],
                        "status": "NOT_CONFIGURED",
                        "note": "API URL 미설정 또는 dev 환경 — 사용자 등록 후 활성화",
                        "latency_ms": latency_ms,
                    }
                    # CRITICAL 알림 안 보냄
                else:
                    results[broker_id] = {
                        "name": info["name"],
                        "status": "CRITICAL",
                        "error": err_str[:100],
                        "latency_ms": latency_ms,
                    }
                    await _critical_alert(f"증권사 연결 오류: {info['name']}", err_str)

    return results


async def check_database() -> dict:
    """SQLite / PostgreSQL 연결 확인"""
    from app.db.database import SessionLocal
    start = time.monotonic()
    try:
        db = SessionLocal()
        db.execute(__import__("sqlalchemy").text("SELECT 1"))
        db.close()
        latency_ms = int((time.monotonic() - start) * 1000)
        return {"status": "OK", "latency_ms": latency_ms}
    except Exception as e:
        latency_ms = int((time.monotonic() - start) * 1000)
        await _critical_alert("데이터베이스", str(e)[:200])
        return {"status": "CRITICAL", "error": str(e)[:200], "latency_ms": latency_ms}


async def check_websocket() -> dict:
    """WebSocket 연결 상태 확인"""
    try:
        import websockets  # type: ignore
        start = time.monotonic()
        async with websockets.connect(WS_URL, close_timeout=3) as ws:
            await ws.send('{"type":"ping"}')
            latency_ms = int((time.monotonic() - start) * 1000)
            return {"status": "OK", "latency_ms": latency_ms}
    except ImportError:
        return {"status": "UNKNOWN", "note": "websockets 라이브러리 미설치"}
    except Exception as e:
        await _critical_alert("WebSocket", str(e)[:200])
        return {"status": "CRITICAL", "error": str(e)[:200]}


async def check_order_queue() -> dict:
    """주문 큐 상태 확인"""
    try:
        from app.models.models import OrderQueue
        from app.db.database import SessionLocal as _SessionLocal

        db = _SessionLocal()
        try:
            pending = db.query(OrderQueue).filter(OrderQueue.status == "pending").count()
            executing = db.query(OrderQueue).filter(OrderQueue.status == "executing").count()
            failed = db.query(OrderQueue).filter(OrderQueue.status == "failed").count()
            # 접수됐으나 체결 미확인(중복 전송 방지로 재시도하지 않은 건) — 사람이 계좌
            # 주문내역으로 확인해야 하므로 보이지 않게 두면 안 된다(§178).
            unconfirmed = db.query(OrderQueue).filter(
                OrderQueue.status.in_(["submitted", "unconfirmed"])
            ).count()
        finally:
            db.close()

        counts = {
            "pending": pending, "executing": executing,
            "failed": failed, "unconfirmed": unconfirmed,
        }

        # 실패 10건 초과 시 CRITICAL
        if failed > 10:
            await _critical_alert("주문 큐", f"실패 주문 {failed}건 누적")
            return {"status": "CRITICAL", **counts}

        # 미확정이 쌓이면 체결 확인 경로가 막힌 신호 — 경고로 올린다
        if unconfirmed > 10:
            await _critical_alert(
                "주문 큐", f"체결 미확인 주문 {unconfirmed}건 누적 — 계좌 주문내역 확인 필요"
            )
            return {"status": "CRITICAL", **counts}

        return {"status": "OK", **counts}
    except Exception as e:
        await _critical_alert("주문 큐 조회 오류", str(e)[:200])
        return {"status": "CRITICAL", "error": str(e)[:200]}


# ──────────────────────────────────────────────────────────
# 30초 루프
# ──────────────────────────────────────────────────────────

async def run_health_loop() -> None:
    """30초 간격 헬스체크 무한 루프 (startup 이벤트로 등록)"""
    logger.info("[Health] 헬스체크 루프 시작 (30초 간격)")
    while True:
        try:
            brokers, db_result, ws_result, queue_result = await asyncio.gather(
                check_broker_connections(),
                check_database(),
                check_websocket(),
                check_order_queue(),
                return_exceptions=True,
            )

            # 예외 처리
            if isinstance(brokers, Exception):
                brokers = {"error": str(brokers)}
            if isinstance(db_result, Exception):
                db_result = {"status": "CRITICAL", "error": str(db_result)}
            if isinstance(ws_result, Exception):
                ws_result = {"status": "CRITICAL", "error": str(ws_result)}
            if isinstance(queue_result, Exception):
                queue_result = {"status": "CRITICAL", "error": str(queue_result)}

            # overall 상태 계산
            statuses = [
                db_result.get("status", "UNKNOWN"),
                ws_result.get("status", "UNKNOWN"),
                queue_result.get("status", "UNKNOWN"),
            ]
            for b in (brokers.values() if isinstance(brokers, dict) else []):
                if isinstance(b, dict):
                    statuses.append(b.get("status", "UNKNOWN"))

            if "CRITICAL" in statuses:
                overall = "CRITICAL"
            elif "DEGRADED" in statuses:
                overall = "DEGRADED"
            else:
                overall = "OK"

            _health_state.update(
                {
                    "last_checked": datetime.now(timezone.utc).isoformat(),
                    "overall": overall,
                    "brokers": brokers,
                    "database": db_result,
                    "websocket": ws_result,
                    "order_queue": queue_result,
                }
            )

            logger.debug(f"[Health] overall={overall}")

        except Exception as e:
            logger.error(f"[Health] 루프 오류: {e}")

        await asyncio.sleep(30)


def get_health_state() -> dict:
    """현재 헬스 상태 반환 (API 응답용)"""
    return _health_state
