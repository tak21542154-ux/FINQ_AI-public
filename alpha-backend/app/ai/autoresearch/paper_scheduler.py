"""실전 모의투자 자동 틱 스케줄러.

- KOSPI: 평일 09:00~15:30 KST (KRX 정규장)
- KOSPI + NXT 확장: 평일 08:00~20:00 KST (NXT 활성 시)
- Crypto: 24/7 30분 간격으로 틱

run_one_tick 은 백엔드 부하가 작음 (단 1바만 계산). 무리 없음.

환경변수 PAPER_VENUE 로 KOSPI 시장시간 결정:
  - 'krx' (기본) — 09:00 ~ 15:30 정규장만
  - 'nxt' — 08:00 ~ 20:00 NXT 확장시간
"""
from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timezone, timedelta

from app.ai.autoresearch.paper_trading import run_one_tick
from app.core.venues import is_market_open

logger = logging.getLogger(__name__)
KST = timezone(timedelta(hours=9))

PAPER_VENUE = os.getenv("PAPER_VENUE", "krx")   # 'krx' | 'nxt' | 'auto'


def _is_kospi_market_hours(now: datetime) -> bool:
    """KOSPI 시장시간 — 환경변수 PAPER_VENUE 에 따라 KRX 정규장 또는 NXT 확장시간."""
    return is_market_open(PAPER_VENUE, now)


async def run_paper_scheduler_loop() -> None:
    """평일 시장시간 + 24/7 코인 — 자동 틱 루프."""
    logger.info("[paper_scheduler] 시작 — KOSPI 15분, Crypto 30분")
    kospi_last_min = -1
    crypto_last_min = -1

    while True:
        try:
            now_kst = datetime.now(KST)
            now_min = now_kst.hour * 60 + now_kst.minute

            # KOSPI — 시장시간 + 15분 격
            if _is_kospi_market_hours(now_kst) and (now_min - kospi_last_min) >= 15:
                try:
                    r = await asyncio.to_thread(run_one_tick, "kospi")
                    logger.info(f"[paper_scheduler] KOSPI tick: trades={r['trades_done']}, equity={r['equity']:,.0f}, pnl={r['pnl_pct']}%")
                except Exception as e:
                    logger.error(f"[paper_scheduler] KOSPI 틱 실패: {e}")
                kospi_last_min = now_min

            # Crypto — 항상 + 30분 격
            if (now_min - crypto_last_min) >= 30:
                try:
                    r = await asyncio.to_thread(run_one_tick, "crypto")
                    logger.info(f"[paper_scheduler] Crypto tick: trades={r['trades_done']}, equity={r['equity']:,.2f}, pnl={r['pnl_pct']}%")
                except Exception as e:
                    logger.warning(f"[paper_scheduler] Crypto 틱 스킵 (ccxt 미설치 가능): {e}")
                crypto_last_min = now_min

            # 다음 분 시작까지 대기
            now2 = datetime.now(KST)
            wait_s = max(1.0, 60 - now2.second - now2.microsecond / 1_000_000)
            await asyncio.sleep(wait_s)
        except Exception as e:
            logger.error(f"[paper_scheduler] 루프 오류: {e}")
            await asyncio.sleep(60)
