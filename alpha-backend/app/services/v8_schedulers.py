"""v8 스케줄러 — lifecycle 갱신 + automation dispatch 백그라운드 루프."""

from __future__ import annotations

import asyncio
import logging

logger = logging.getLogger(__name__)


async def run_lifecycle_updater_loop() -> None:
    """매 1시간마다 모든 활성 사용자의 lifecycle 단계 갱신.

    CRM 리뉴얼(2026-06)에서 lifecycle_engine 이 클래스 API(LifecycleEngine)로
    재작성됨 — bulk_sync_all_users() 가 구 update_all_lifecycles() 를 대체한다.
    """
    logger.info("[v8] lifecycle_updater_loop 시작 (1시간 주기)")
    from app.db.database import SessionLocal
    from app.services.lifecycle_engine import LifecycleEngine

    while True:
        await asyncio.sleep(60)  # 첫 실행 1분 대기 (서비스 안정화)
        try:
            db = SessionLocal()
            try:
                count = LifecycleEngine(db).bulk_sync_all_users()
                logger.info(f"[v8/lifecycle] {count}명 갱신")
            finally:
                db.close()
        except Exception as e:
            logger.error(f"[v8/lifecycle] 오류: {e}")
        await asyncio.sleep(3600 - 60)  # 매시간


async def run_automation_dispatcher_loop() -> None:
    """매 5분마다 (1) next_action 도달 사용자 + (2) 단계기반 AutomationAction 을 발사.

    두 갈래를 모두 처리한다(서로 독립·상보):
      (1) dispatch_automation_actions() — CustomerLifecycle.next_action(renew_/churn_ 리마인더).
          lifecycle_engine.schedule_next_action 가 세팅한 예약 액션을 하드코딩 TEMPLATES 로 발송.
      (2) dispatch_stage_automations() — AutomationAction 테이블(어드민 CRM 패널·기본 시드 룰).
          trigger_stage 진입 + trigger_offset_hours 경과 고객에게 template 렌더 발송 + 중복방지.
    각각 자체 DB 세션을 생성/종료하며, 한쪽 예외가 다른 쪽을 막지 않는다.
    """
    logger.info("[v8] automation_dispatcher_loop 시작 (5분 주기)")
    from app.services.automation_dispatcher import dispatch_automation_actions
    from app.services.crm_automation import dispatch_stage_automations

    while True:
        await asyncio.sleep(120)  # 첫 실행 2분 대기
        try:
            count = dispatch_automation_actions()
            if count:
                logger.info(f"[v8/dispatch] {count}건 처리")
        except Exception as e:
            logger.error(f"[v8/dispatch] 오류: {e}")
        try:
            stage_count = dispatch_stage_automations()
            if stage_count:
                logger.info(f"[v8/dispatch-stage] {stage_count}건 처리")
        except Exception as e:
            logger.error(f"[v8/dispatch-stage] 오류: {e}")
        await asyncio.sleep(300 - 120)  # 매 5분
