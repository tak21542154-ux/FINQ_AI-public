"""브로커 토큰 자동 갱신 — 만료 임박 세션 사전 재발급.

KIS 토큰은 24시간 유효. 매 5분 점검 → 1시간 이내 만료 토큰 자동 재발급.
24/7 백그라운드 태스크로 동작.
"""
from __future__ import annotations

import asyncio
import logging
import time

logger = logging.getLogger(__name__)

REFRESH_INTERVAL_SECONDS = 300       # 5분 주기 점검
REFRESH_THRESHOLD_SECONDS = 3600     # 1시간 이내 만료 → 재발급


async def run_broker_token_refresh_loop() -> None:
    """모든 활성 KIS 세션을 주기적으로 점검 → 만료 임박 토큰 사전 재발급.

    main.py lifespan 에서 asyncio.create_task() 로 시작.
    """
    logger.info("[BrokerTokenRefresh] 시작 — 5분 주기 점검, 1시간 임박 토큰 재발급")

    while True:
        try:
            from app.adapters.broker_registry import broker_registry
            from app.adapters.hantu_broker import HantuBroker

            refreshed = 0
            skipped = 0
            failed = 0
            now = time.time()

            for key, adapter in list(broker_registry._sessions.items()):
                if not isinstance(adapter, HantuBroker):
                    continue
                if not adapter.token_expires_at:
                    continue
                remaining = adapter.token_expires_at - now
                if remaining > REFRESH_THRESHOLD_SECONDS:
                    skipped += 1
                    continue

                # 재발급
                try:
                    ok = await adapter._issue_token()
                    if ok:
                        refreshed += 1
                        logger.info(
                            f"[BrokerTokenRefresh] {key} 토큰 재발급 완료 — "
                            f"이전 잔여 {int(remaining)}초"
                        )
                    else:
                        failed += 1
                        logger.warning(f"[BrokerTokenRefresh] {key} 재발급 실패")
                except Exception as e:
                    failed += 1
                    logger.error(f"[BrokerTokenRefresh] {key} 재발급 오류: {e}")

            if refreshed or failed:
                logger.info(
                    f"[BrokerTokenRefresh] cycle done — refreshed={refreshed}, "
                    f"skipped={skipped}, failed={failed}"
                )
        except Exception as e:
            logger.error(f"[BrokerTokenRefresh] 루프 오류: {e}")

        await asyncio.sleep(REFRESH_INTERVAL_SECONDS)
