"""전략 파라미터 자동 튜닝(Autoresearch) — 주기적으로 1 사이클씩 돌리는 루프.

★왜 필요해졌나★ `app/ai/autoresearch/` 의 `run_one_cycle`(propose → backtest →
keep/discard → ledger 기록)은 이미 완성돼 있고 수동으로는 정상 작동한다
(`POST /api/admin/ai/autoresearch/run`). 그런데 이걸 자동으로 돌리는 경로가
**전혀 없었다** — 운영 서버의 `champion_*.json` 이 시드값 그대로 멈춰 있고
`experiments.jsonl` 자체가 없다(한 번도 실행된 적 없음). 이 모듈이 그 구멍을
메운다 — 동작 자체는 손대지 않고(기존 `autoresearch_loop.py` 등은 범위 밖),
주기적으로 불러 주는 스케줄러만 추가한다.

★자산군별 독립 간격★ kospi 와 crypto 는 점수 스케일이 달라 챔피언을 따로
추적한다(`experiment_ledger.py`). 간격도 따로 가져서 한쪽을 조정해도
다른 쪽에 영향이 없게 한다.

★왜 2시간인가★ 백테스트 자체는 가볍다(800바×5종목, CPU로 수 초).
그렇다고 매분 돌릴 이유는 없다 — 챔피언이 그렇게 자주 바뀔 일도 없고,
LLM 제안 호출이 쌓이면(사이클당 작지만) 공유 예산을 갉아먹는다.
2시간 간격이면 자산군당 하루 12회, 총 24회 — 느리지도 과하지도 않다.
필요하면 환경변수로 조정한다(아래 상수 참조).

★예산 가드★ `POST /admin/run` 은 호출 전에 `anthropic_usage.check_budget()`
(일일 $10/1M토큰 공유 예산)을 부른다. 이 자동 루프도 똑같이 사이클마다
호출 전에 체크한다 — 안 하면 수동 경로만 막히고 자동 루프는 예산을 무시하는
구멍이 생긴다. 초과 시 그 사이클만 건너뛰고 로그만 남긴다 — 루프는 죽지 않는다.

★§178★ 이 루프가 바꾸는 건 전략 파라미터(RSI_PERIOD 등)뿐이고, 결과는
"백테스트 점수가 더 높았다"는 사실 하나다. 투자자문·매수매도 추천이 아니며
실거래 주문을 직접 내지 않는다 — `/api/ai/autoresearch/best` 의 disclaimer와
같은 톤("본 정보는 백테스트 결과이며 투자자문·매수추천이 아닙니다").
"""
from __future__ import annotations

import asyncio
import logging
import os
import time
from typing import Dict

from app.ai.anthropic_usage import BudgetExceeded, check_budget
from app.ai.autoresearch.autoresearch_loop import run_one_cycle

logger = logging.getLogger(__name__)

#: 자산군별 사이클 간격(초) — 환경변수로 오버라이드 가능. 기본 2시간.
ASSET_CLASSES: Dict[str, int] = {
    "kospi": int(os.getenv("AUTORESEARCH_INTERVAL_SEC_KOSPI", str(2 * 60 * 60))),
    "crypto": int(os.getenv("AUTORESEARCH_INTERVAL_SEC_CRYPTO", str(2 * 60 * 60))),
}

#: 백테스트 바 수 — 수동 `/admin/run` 기본값과 동일(토니가 직접 실행해 확인한 값).
N_BARS = 800

#: 메인 루프가 깨어나 due 여부를 점검하는 주기(초). 간격이 시간 단위라
#: 1분 정밀도면 충분하다.
POLL_SEC = 60


async def _run_cycle_once(asset_class: str) -> None:
    """한 자산군 1 사이클 — 예산 확인 → 스레드풀에서 백테스트 → 결과 로그.

    ★예외를 전부 이 함수 안에서 삼킨다★ 호출자(루프)는 절대 죽지 않는다.
    """
    try:
        check_budget()
    except BudgetExceeded as e:
        logger.warning(
            "[autoresearch-scheduler] asset_class=%s 일일 예산 초과로 이번 사이클 건너뜀 — %s",
            asset_class, e,
        )
        return
    except Exception:  # noqa: BLE001
        # 사용량 집계 모듈 자체 오류는 차단 사유가 아니다 — admin_run 과 같은 방침.
        logger.exception(
            "[autoresearch-scheduler] asset_class=%s 예산 확인 실패 — 차단하지 않고 진행",
            asset_class,
        )

    try:
        # run_one_cycle 은 동기·CPU바운드(백테스트) — 이벤트 루프를 막지 않게
        # 스레드풀에서 돌린다(paper_scheduler.py 의 run_one_tick 과 같은 패턴).
        result = await asyncio.to_thread(run_one_cycle, asset_class=asset_class, n_bars=N_BARS)
    except Exception:  # noqa: BLE001
        logger.exception("[autoresearch-scheduler] asset_class=%s 사이클 실행 실패", asset_class)
        return

    status = "채택" if result.get("keeps") else "기각"
    logger.info(
        "[autoresearch-scheduler] asset_class=%s %s branch=%s score=%.4f "
        "champion_score=%.4f grade=%s",
        asset_class, status, result.get("branch"),
        float(result.get("score", 0.0)), float(result.get("champion_score", 0.0)),
        result.get("grade"),
    )


async def _run_due_cycles(now: float, last_run: Dict[str, float]) -> None:
    """now(monotonic 초) 기준으로 due 인 자산군만 1 사이클씩 돌린다.

    ★한 자산군의 실패가 다른 자산군에 번지지 않는다★ 각각 따로 감싼다.
    `_run_cycle_once` 가 이미 내부에서 예외를 삼키지만, 예기치 못한 오류까지
    이중으로 막아 둔다.
    """
    for asset_class, interval in ASSET_CLASSES.items():
        if now - last_run.get(asset_class, 0.0) < interval:
            continue
        last_run[asset_class] = now
        try:
            await _run_cycle_once(asset_class)
        except Exception:  # noqa: BLE001
            logger.exception(
                "[autoresearch-scheduler] asset_class=%s 처리 중 예기치 못한 오류", asset_class)


async def run_autoresearch_loop() -> None:
    """main.py lifespan 에서 `_spawn` 으로 띄우는 상시 루프.

    기동 즉시 각 자산군 1회씩 실행하고(운영 서버가 9월 11일 시드값으로 멈춰
    있던 공백을 바로 메운다), 이후 자산군별 간격을 지킨다.
    """
    logger.info(
        "[autoresearch-scheduler] 시작 — kospi %d분 / crypto %d분 간격",
        ASSET_CLASSES["kospi"] // 60, ASSET_CLASSES["crypto"] // 60,
    )
    last_run: Dict[str, float] = {}
    while True:
        try:
            await _run_due_cycles(time.monotonic(), last_run)
        except Exception:  # noqa: BLE001
            logger.exception("[autoresearch-scheduler] 루프 오류")
        await asyncio.sleep(POLL_SEC)
