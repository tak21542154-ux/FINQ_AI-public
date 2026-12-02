"""quote_cache.py — 짧은 TTL 캐시 + 동시요청 합치기(coalescing).

왜 필요한가(2026-11-02 · 코인 호가 HTTP 429)
--------------------------------------------
`app/api/routes/crypto.py` 의 ticker/tickers/orderbook 세 엔드포인트는 캐싱 없이
요청마다 그대로 거래소(coinone/upbit/bithumb) 공개 API 를 두드렸다. 프론트
여러 컴포넌트(메인 호가창·멀티호가·모의투자 패널·코인 차트)가 같은 심볼을
각자 4~5초 간격으로 폴링하면서, 같은 유저 세션 안에서도 동일 (거래소, 심볼)
조합에 중복 호출이 쌓였고 — 여러 유저가 겹치면 더 심해져 코인원이 HTTP 429 로
끊었다.

이 모듈이 하는 일 둘:
  · `(exchange, symbol)` 같은 키로 짧은 TTL 안의 결과를 재사용한다 — 체감
    실시간성은 유지하면서 거래소 호출 횟수를 줄인다.
  · 캐시가 비어 있을 때 **같은 키**로 동시에 여러 요청이 들어오면 `asyncio.Lock`
    으로 하나만 실제로 `fetch()` 하고 나머지는 그 결과를 기다렸다 받는다
    (coalescing) — 429 를 막는 핵심이다.

§178 — 실패를 캐시하지 않는다는 뜻이 아니다
-------------------------------------------
`fetch()` 가 예외를 내면 캐시에 담지 않고 그대로 올려 보낸다 — 호출자가 기존
그대로 사유를 판단해 503 을 낸다. 반면 `fetch()` 가 **예외 없이 돌려준 값**
(가격 0인 빈 티커, HTTP 429 상태를 담은 응답 등)은 "거래소가 실제로 준 응답"
이므로 그대로 TTL 만큼 재사용한다 — 그 값을 가짜로 바꾸는 것이 아니라, 아주
짧은 창 안에서 같은 실측 응답을 다시 쓰는 것뿐이다.
"""
from __future__ import annotations

import asyncio
import time
from typing import Awaitable, Callable, Dict, Hashable, Tuple, TypeVar

T = TypeVar("T")

#: 키 → (값, 만료 시각). 만료 시각은 `time.monotonic()` 기준(벽시계 보정 영향을 안 받는다).
_entries: Dict[Hashable, Tuple[object, float]] = {}
#: 키별 락 — 같은 키로 동시에 들어온 캐시미스 요청을 하나로 합친다.
_locks: Dict[Hashable, asyncio.Lock] = {}


def clear() -> None:
    """프로세스 전역 캐시를 비운다. ★테스트 전용★ — `tests/conftest.py` 가
    매 회차 자동으로 부른다(이 모듈은 `fx_rate._cache`·`real_order_gate._recent`
    와 같은 모양의 프로세스 전역 상태라 비우지 않으면 앞 회차 값이 다음 회차의
    mock 호출을 가로챈다).
    """
    _entries.clear()
    _locks.clear()


async def get_or_fetch(key: Hashable, ttl_sec: float, fetch: Callable[[], Awaitable[T]]) -> T:
    """`key` 캐시가 있고 아직 안 지났으면 그 값을, 아니면 `fetch()` 결과를 돌려준다.

    `fetch()` 로 얻은 값은 `ttl_sec` 초 동안 같은 `key` 호출에 재사용된다.
    캐시가 비어 있는 상태에서 같은 `key` 로 여러 호출이 겹치면, 그중 하나만
    실제로 `fetch()` 를 실행하고 나머지는 락을 기다렸다가 그 결과를 받는다 —
    거래소에 중복 호출이 나가지 않는다.

    `fetch()` 가 예외를 내면 캐시에 저장하지 않고 그대로 전파한다 — 호출자가
    기존 에러 처리(503 사유 등)를 그대로 쓸 수 있게 한다.
    """
    now = time.monotonic()
    hit = _entries.get(key)
    if hit is not None and hit[1] > now:
        return hit[0]  # type: ignore[return-value]

    lock = _locks.setdefault(key, asyncio.Lock())
    async with lock:
        # 락을 기다리는 동안 다른 요청이 이미 채워 놨을 수 있다 — 다시 본다.
        now = time.monotonic()
        hit = _entries.get(key)
        if hit is not None and hit[1] > now:
            return hit[0]  # type: ignore[return-value]
        value = await fetch()
        _entries[key] = (value, time.monotonic() + ttl_sec)
        return value
