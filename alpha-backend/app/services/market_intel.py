"""market_intel.py — 경제지표 일정·대가 보유 캐시를 데우는 백그라운드 루프.

`economic_calendar`(15분 캐시)와 `superinvestors`(6시간 캐시)는 요청 경로에서
`peek_*()` 만 쓰도록 설계됐다. 그러려면 누군가 미리 받아 둬야 하고, 그 역할이
이 루프다. 기동 직후 첫 회를 한 번 받아 앱이 빈 카드로 뜨지 않게 하고, 이후
15분마다 갱신한다(두 소스 모두 이보다 자주 바뀌지 않는다).

`MARKET_INTEL_ENABLED=0` 으로 끈다. 실패해도 루프는 계속 돈다 — 캐시가 낡으면
`peek_*()` 가 None 을 돌려주고 화면은 그 블록을 그리지 않는다(가짜 값 금지).
"""
from __future__ import annotations

import asyncio
import logging
import os

logger = logging.getLogger(__name__)


async def market_intel_loop() -> None:
    from app.services.economic_calendar import get_calendar_async
    from app.services.superinvestors import get_index_async

    if os.getenv("MARKET_INTEL_ENABLED", "1") != "1":
        logger.info("[market-intel] MARKET_INTEL_ENABLED=0 — 루프를 띄우지 않습니다")
        return
    interval = max(300, int(os.getenv("MARKET_INTEL_REFRESH_SEC", "900")))
    await asyncio.sleep(15)  # 기동 직후 다른 초기화와 겹치지 않게
    while True:
        for name, coro in (
            ("calendar", get_calendar_async(force=True)),
            ("superinvestors", get_index_async(force=True)),
        ):
            try:
                payload = await coro
                if not payload.get("available"):
                    logger.warning("[market-intel] %s 비어 있음: %s",
                                   name, (payload.get("notes") or [""])[0])
            except Exception as exc:  # 루프는 계속 돈다
                logger.warning("[market-intel] %s 갱신 실패: %r", name, exc)
        await asyncio.sleep(interval)
