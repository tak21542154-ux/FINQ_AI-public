"""실시간 시세 캐시 (v9.4).

KIS WebSocket → on_tick() 으로 갱신. 모든 컨슈머 (paper_trading, scheduled_strategy_engine,
ws/realtime broadcast 등) 가 동일 캐시 조회.

매우 가벼운 in-memory dict — Prometheus PAPER_EQUITY 와 별도, 종목 단위 가격만 추적.
"""
from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Optional


@dataclass
class LivePrice:
    symbol: str
    price: float
    volume: int
    updated_at: float           # epoch
    source: str = "kis_ws"      # 'kis_ws' / 'paper' / 'rest'
    sequence: int = 0           # v14 — 종목별 단조증가 시퀀스 (누락 감지용)


# 종목 → LivePrice
_cache: dict[str, LivePrice] = {}

# 종목별 시퀀스 카운터 (v14 명세서 3.2.2 — 누락 감지)
_sequence_counters: dict[str, int] = {}

# 구독자 콜백 (sync 함수) — 가격 변경 시 호출
_subscribers: list = []


# v14 — stale 판정 임계값 (초)
STALE_THRESHOLD_SEC = 30.0    # 30초 이상 업데이트 없으면 stale
FRESH_THRESHOLD_SEC = 5.0     # 5초 이내 = fresh


def update_price(symbol: str, price: float, volume: int = 0, source: str = "kis_ws") -> None:
    """시세 갱신 + 동기 구독자 + WS broadcast (async, fire-and-forget)."""
    _sequence_counters[symbol] = _sequence_counters.get(symbol, 0) + 1
    _cache[symbol] = LivePrice(
        symbol=symbol, price=price, volume=volume,
        updated_at=time.time(), source=source,
        sequence=_sequence_counters[symbol],
    )
    for fn in list(_subscribers):
        try:
            fn(symbol, price)
        except Exception:
            pass

    # WS broadcast — 이벤트 루프 없는 환경 (테스트) 에서는 조용히 skip
    #
    # ★참조를 붙든다 (2026-09-17 · BACKLOG ᵇᵍˡ-c¹ᵇ)★ 종전에는 맨몸 `loop.create_task`
    # 였다. 이벤트 루프는 태스크를 **약한 참조로만** 들고 있어서, 구독자에게
    # `send_text` 하느라 await 로 넘어간 사이 GC 가 **보내는 중인** 브로드캐스트를
    # 가져갈 수 있었다 — 그 틱의 시세는 아무 흔적 없이 사라진다(재전송도 없다).
    # 게다가 위 `except` 는 «예약» 실패만 잡으므로 브로드캐스트 안에서 터진 예외는
    # Task 에 갇혀 여태 아무 데도 안 찍혔다.
    # ★틱마다 뜨는 자리라 «묶어서» 말한다★ 같은 사유는 60초에 한 줄만 나가고 그
    # 사이 삼킨 건수를 함께 적는다. 종목코드가 이름에 들어가므로 `throttle_key` 로
    # 한 묶음에 넣는다 — 안 그러면 고장 하나에 종목 수만큼 줄이 나간다.
    try:
        import asyncio
        from app.core.background_tasks import spawn
        from app.ws.realtime import manager
        loop = asyncio.get_event_loop()
        if loop.is_running():
            spawn(
                manager.broadcast_quote(symbol, {
                    "price": price,
                    "volume": volume,
                    "source": source,
                    "updated_at": _cache[symbol].updated_at,
                }),
                f"quote-broadcast:{symbol}",
                loop=loop,
                throttle_sec=60.0,
                throttle_key="quote-broadcast",
            )
    except Exception:
        pass


def get_price(symbol: str) -> Optional[LivePrice]:
    return _cache.get(symbol)


def get_all() -> dict[str, dict]:
    """모든 캐시된 종목 — API 응답용."""
    now = time.time()
    return {
        sym: {
            "symbol": p.symbol,
            "price": p.price,
            "volume": p.volume,
            "updated_at": p.updated_at,
            "age_seconds": round(now - p.updated_at, 1),
            "source": p.source,
            "sequence": p.sequence,
            "freshness": _freshness(now - p.updated_at),
        }
        for sym, p in _cache.items()
    }


def _freshness(age_sec: float) -> str:
    """age 초로 freshness 판정 (fresh/aging/stale)."""
    if age_sec < FRESH_THRESHOLD_SEC:
        return "fresh"
    if age_sec < STALE_THRESHOLD_SEC:
        return "aging"
    return "stale"


def get_freshness(symbol: str) -> str:
    """특정 종목의 freshness 반환. 캐시에 없으면 'missing'."""
    p = _cache.get(symbol)
    if p is None:
        return "missing"
    return _freshness(time.time() - p.updated_at)


def get_health_summary() -> dict:
    """v14 명세서 3.2.2 — 전체 시세 캐시 헬스.

    Returns:
        {
            "total": N,
            "fresh": N,
            "aging": N,
            "stale": N,
            "oldest_age_sec": float,
            "stale_symbols": ["005930", ...],
        }
    """
    if not _cache:
        return {"total": 0, "fresh": 0, "aging": 0, "stale": 0, "oldest_age_sec": 0.0, "stale_symbols": []}
    now = time.time()
    counts = {"fresh": 0, "aging": 0, "stale": 0}
    stale_symbols: list[str] = []
    max_age = 0.0
    for sym, p in _cache.items():
        age = now - p.updated_at
        max_age = max(max_age, age)
        f = _freshness(age)
        counts[f] = counts.get(f, 0) + 1
        if f == "stale":
            stale_symbols.append(sym)
    return {
        "total": len(_cache),
        "fresh": counts["fresh"],
        "aging": counts["aging"],
        "stale": counts["stale"],
        "oldest_age_sec": round(max_age, 1),
        "stale_symbols": stale_symbols,
    }


def request_resync(symbol: str) -> bool:
    """stale 종목 재동기화 트리거.

    KIS WS 가 살아있으면 재구독 신호. 실패하면 다음 cron 에서 처리.
    """
    try:
        from app.services.kis_websocket import resubscribe_symbol  # type: ignore
        return bool(resubscribe_symbol(symbol))
    except Exception:
        return False


# v14 명세서 3.2.2 — stale 종목 자동 복구 cron
# 통계: 마지막 cron tick 결과 (Prometheus + 어드민 조회용)
_last_recovery_stats: dict = {
    "ticks": 0,
    "last_run_at": 0.0,
    "last_stale_count": 0,
    "last_resync_attempts": 0,
    "last_resync_successes": 0,
    "total_resync_attempts": 0,
    "total_resync_successes": 0,
}


def get_recovery_stats() -> dict:
    """auto-recovery cron 누적 통계."""
    return dict(_last_recovery_stats)


async def run_stale_recovery_loop(interval_sec: float = 60.0) -> None:
    """주기적으로 stale 종목 발견 + 자동 resync 트리거.

    Args:
        interval_sec: 점검 주기 (기본 60초)

    안전성: 모든 예외 silent — cron task 자체가 죽지 않도록.
    """
    import asyncio as _asyncio
    import logging
    logger = logging.getLogger(__name__)

    while True:
        try:
            await _asyncio.sleep(interval_sec)
            summary = get_health_summary()
            stale_syms: list[str] = summary.get("stale_symbols", [])

            _last_recovery_stats["ticks"] += 1
            _last_recovery_stats["last_run_at"] = time.time()
            _last_recovery_stats["last_stale_count"] = len(stale_syms)
            _last_recovery_stats["last_resync_attempts"] = 0
            _last_recovery_stats["last_resync_successes"] = 0

            # Prometheus 메트릭 — 항상 업데이트 (stale 없어도 0 기록)
            try:
                from app.monitoring.prometheus_metrics import (
                    LIVE_PRICE_TOTAL_GAUGE,
                    LIVE_PRICE_FRESH_GAUGE,
                    LIVE_PRICE_AGING_GAUGE,
                    LIVE_PRICE_STALE_GAUGE,
                    LIVE_PRICE_OLDEST_AGE,
                    LIVE_PRICE_RECOVERY_ATTEMPTS,
                    LIVE_PRICE_RECOVERY_SUCCESSES,
                )
                LIVE_PRICE_TOTAL_GAUGE.set(summary["total"])
                LIVE_PRICE_FRESH_GAUGE.set(summary["fresh"])
                LIVE_PRICE_AGING_GAUGE.set(summary["aging"])
                LIVE_PRICE_STALE_GAUGE.set(summary["stale"])
                LIVE_PRICE_OLDEST_AGE.set(summary["oldest_age_sec"])
            except Exception:
                pass

            if not stale_syms:
                continue

            for sym in stale_syms:
                _last_recovery_stats["last_resync_attempts"] += 1
                _last_recovery_stats["total_resync_attempts"] += 1
                try:
                    from app.monitoring.prometheus_metrics import (
                        LIVE_PRICE_RECOVERY_ATTEMPTS as _ATT,
                        LIVE_PRICE_RECOVERY_SUCCESSES as _SUC,
                    )
                    _ATT.inc()
                except Exception:
                    _ATT = _SUC = None
                try:
                    ok = request_resync(sym)
                    if ok:
                        _last_recovery_stats["last_resync_successes"] += 1
                        _last_recovery_stats["total_resync_successes"] += 1
                        if _SUC:
                            _SUC.inc()
                except Exception as e:  # noqa: BLE001
                    logger.debug("[stale-recovery] %s resync 예외: %s", sym, e)

            logger.info(
                "[stale-recovery] stale=%d, resync attempts=%d, success=%d",
                len(stale_syms),
                _last_recovery_stats["last_resync_attempts"],
                _last_recovery_stats["last_resync_successes"],
            )
        except _asyncio.CancelledError:
            break
        except Exception as e:  # noqa: BLE001
            logger.warning("[stale-recovery] loop 예외 (계속): %s", e)
            # 예외 시에도 멈추지 않고 다음 tick 대기
            try:
                await _asyncio.sleep(interval_sec)
            except _asyncio.CancelledError:
                break


def subscribe(fn) -> None:
    """가격 변경 시 호출될 콜백 등록 — fn(symbol, price)."""
    _subscribers.append(fn)


def unsubscribe(fn) -> None:
    if fn in _subscribers:
        _subscribers.remove(fn)


def clear() -> None:
    _cache.clear()
