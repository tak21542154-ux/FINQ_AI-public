"""fdr_budget.py — FDR(FinanceDataReader) 블로킹 호출에 «벽시계 예산» 을 준다.

★지어낸 문제가 아니다★ 2026-09-20 에 `app/api/routes/market.py` 의 FDR 세 자리에
타임아웃이 한 곳도 없어 2시간마다 도는 백엔드 전수가 통째로 멎었다(`aa9cdea43`).
그 회차가 **센 것은 그 라우터 하나뿐**이라 「같은 병이 다른 곳에도 있는지」를
BACKLOG `ᶠᵈʳ-c` 로 남겼고, 세어 보니 있었다 —

  · `app/ai/stock_matcher.py:_load_pairs`      → `fdr.StockListing("KRX")`
  · `app/ai/signal_scanner.py:_scan_stock_sync` → `fdr.DataReader(code, start)`

둘 다 `POST /api/ai/image-propose`(스크린샷 → 전략 제안)가 **요청 스레드에서 그대로**
부른다. FDR 상대가 답을 멈추면 그 요청은 영영 돌고, 그런 요청이 쌓이면 스레드풀이
말라 **주문·잔고를 포함한 백엔드 전체**가 답을 멈춘다(market.py 주석에 적힌 그 꼴).

`app/api/routes/market.py` 에 같은 성질의 helper 가 이미 있지만 그쪽은 라우터 모듈이고
자기 손잡이(`MARKET_FDR_*`)·자기 풀을 갖는다. **풀을 나눠 두는 것이 옳다** — 멎은
스캔 하나가 시세 화면의 예산까지 먹으면 안 된다.

★새 사유를 짓지 않는다(§178)★ 예산을 넘기면 예외를 올리거나 그 자리를 비울 뿐이고,
부르는 쪽은 이미 그에 대한 **정직한 길**을 갖고 있다 — 종목 마스터는 DB·고정
유니버스 폴백, 제안 항목은 「지표 데이터 부족 — 보수적 기본값(참고용 §178)」.
가짜 값은 한 칸도 만들지 않는다.
"""
from __future__ import annotations

import logging
import os
import threading
from concurrent.futures import (
    ThreadPoolExecutor,
    TimeoutError as _FuturesTimeout,
    wait as _futures_wait,
)
from typing import Any, Callable, Dict, List, Optional, Sequence

logger = logging.getLogger(__name__)

# 한 호출의 예산. `0` 이면 안전장치를 끄고 종전대로 그 자리에서 부른다.
TIMEOUT_SEC = float(os.environ.get("AI_FDR_TIMEOUT_SEC", "8"))
# 여러 종목을 한 번에 받을 때의 «전체» 예산(개당이 아니다).
BATCH_TIMEOUT_SEC = float(os.environ.get("AI_FDR_BATCH_TIMEOUT_SEC", "12"))
# 멎은 상대 하나가 스레드를 무한히 먹지 못하게 묶는다.
POOL_SIZE = int(os.environ.get("AI_FDR_POOL_SIZE", "4"))

# ★풀은 «일감별» 로 나눈다★ 이 모듈의 머리말이 market.py 와 풀을 나눈 것과 같은
# 이유다 — 멎은 백테스트 하나가 스크린샷 제안의 예산까지 먹으면 안 된다.
# 이름을 안 주면 종전 그대로 `ai` 풀이다(기존 호출부의 동작이 한 글자도 안 바뀐다).
_pools: Dict[str, ThreadPoolExecutor] = {}
_pool_lock = threading.Lock()


def _executor(pool: str = "ai") -> ThreadPoolExecutor:
    with _pool_lock:
        ex = _pools.get(pool)
        if ex is None:
            ex = ThreadPoolExecutor(max_workers=max(1, POOL_SIZE),
                                    thread_name_prefix=f"{pool}-fdr")
            _pools[pool] = ex
        return ex


def with_fdr_budget(producer: Callable[[], Any], timeout: Optional[float] = None,
                    pool: str = "ai") -> Any:
    """FDR 를 타는 `producer` 를 예산 안에 돌린다. 넘기면 `TimeoutError`.

    예산을 넘긴 호출은 `requests` 가 제 OS 타임아웃에 걸릴 때까지 배경에서 마저
    돈다 — 접을 수 없기 때문이다. 풀이 묶여 있어 그 사이 새 요청은 **빨리 실패해**
    부르는 쪽의 정직한 폴백으로 간다.
    """
    budget = TIMEOUT_SEC if timeout is None else timeout
    if budget <= 0:
        return producer()
    fut = _executor(pool).submit(producer)
    try:
        return fut.result(timeout=budget)
    except _FuturesTimeout as exc:
        fut.cancel()  # 아직 시작 안 했으면 여기서 접힌다(이미 도는 것은 못 접는다)
        raise TimeoutError(
            f"시세 데이터(FDR) 응답이 {budget:g}초 안에 오지 않았습니다"
        ) from exc


def map_with_fdr_budget(
    producer: Callable[[Any], Any],
    items: Sequence[Any],
    timeout: Optional[float] = None,
    pool: str = "ai",
) -> List[Any]:
    """`items` 각각에 `producer` 를 걸고 **전체 예산** 안에 받은 것만 돌려준다.

    반환은 `items` 와 **같은 길이**다. 예산 안에 못 받았거나 producer 가 던진
    자리는 `None` — 부르는 쪽이 그 자리를 자기 폴백으로 채운다(자리 자체를
    지우지 않는다: 고객이 올린 종목이 소리 없이 사라지면 안 된다).

    덤으로 순차 루프가 아니라 묶인 풀에서 **병렬**로 받는다.
    """
    if not items:
        return []
    budget = BATCH_TIMEOUT_SEC if timeout is None else timeout
    if budget <= 0:
        out: List[Any] = []
        for it in items:
            try:
                out.append(producer(it))
            except Exception as exc:  # noqa: BLE001 — 외부 데이터 장애
                logger.debug("[fdr-budget] 항목 실패: %s", exc)
                out.append(None)
        return out

    ex = _executor(pool)
    futs = [ex.submit(producer, it) for it in items]
    done, pending = _futures_wait(futs, timeout=budget)
    for f in pending:
        f.cancel()
    if pending:
        logger.warning(
            "[fdr-budget] %d/%d 종목이 %.1f초 예산 안에 안 왔다 — 그 자리는 폴백으로 간다",
            len(pending), len(futs), budget,
        )
    results: List[Any] = []
    for f in futs:
        if f not in done:
            results.append(None)
            continue
        try:
            results.append(f.result())
        except Exception as exc:  # noqa: BLE001 — 외부 데이터 장애
            logger.debug("[fdr-budget] 항목 실패: %s", exc)
            results.append(None)
    return results
