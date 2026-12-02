"""CRM 단계기반 자동화 엔진 — AutomationAction 실동작 (2026-07-12).

기존 automation_dispatcher.dispatch_automation_actions() 는 CustomerLifecycle.next_action
(lifecycle_engine.schedule_next_action 가 세팅한 renew_/churn_ 리마인더)만 처리하고,
AutomationAction 테이블(어드민 CRM 패널이 CRUD 하고, 아래 기본 룰이 시드되는 곳)은
전혀 읽지 않았다 → 시드/어드민 룰이 실발송으로 이어지지 못하는 단절.

이 모듈이 그 단절을 메운다:
  dispatch_stage_automations()
    (a) 각 활성 AutomationAction 의 trigger_stage 에 진입한 고객을 찾고
    (b) trigger_offset_hours 경과(단계 진입 = stage_started_at 기준) 후
    (c) 채널(telegram/sms/email)로 template(Jinja2) 렌더해 발송하고
    (d) CustomerTouchpoint 를 기록 + 중복발송 방지(이미 보낸 action 은 재발송 안 함).

§178 정직: 실제 발송 자격(텔레그램 토큰/chat_id, SMS 발신키/전화번호 등)이 없거나
발송이 실패하면 성공을 위장하지 않는다. 대신 touchpoint 의 meta_json 에
delivery="sent"|"mock" 을 남겨 실발송 여부를 정직하게 기록한다(mock 은 로깅만 한 것).

컴플라이언스: 문구는 '자동매매' 대신 '시스템 트레이딩', 수익보장·투자권유 표현 없음.
발송은 알림 목적임을 전제로 한다.

수정 허용 범위(신규 컬럼 없음): 중복발송 방지는 별도 컬럼 없이 CustomerTouchpoint.meta_json
안의 action_key 로 판정한다.
"""

from __future__ import annotations

import json
import logging
from typing import Optional, Set

from sqlalchemy.orm import Session
from jinja2 import Template

from app.db.database import SessionLocal
from app.models.crm import (
    AutomationAction,
    CustomerLifecycle,
    CustomerTouchpoint,
    LifecycleStage,
    TouchpointChannel,
    TouchpointDirection,
)
from app.models.models import User
from app.services.lifecycle_engine import _now, _aware
# 실발송 함수 재사용 — 테스트는 이 모듈 네임스페이스의 이름을 monkeypatch 로 가로챈다.
from app.services.automation_dispatcher import (
    send_telegram_message,
    send_sms,
    send_email,
)

logger = logging.getLogger(__name__)


# ── 기본 자동화 룰 (idempotent 시드) ─────────────────────────────────────────────
# action_key 존재 시 건너뜀. 문구 컴플라이언스: 시스템 트레이딩·알림 목적 명시,
# 수익보장/투자권유 없음.
DEFAULT_AUTOMATIONS = [
    {
        "action_key": "welcome_trial",
        "trigger_stage": LifecycleStage.TRIAL.value,
        "trigger_offset_hours": 0,
        "channel": TouchpointChannel.TELEGRAM.value,
        "template": "{{name}}님, 핀큐AI 7일 무료체험을 시작하셨습니다! "
                    "시스템 트레이딩을 모의투자로 편하게 체험해보세요.",
    },
    {
        "action_key": "trial_d3_reminder",
        "trigger_stage": LifecycleStage.TRIAL.value,
        "trigger_offset_hours": 96,  # 단계 진입 후 4일차 즈음
        "channel": TouchpointChannel.TELEGRAM.value,
        "template": "{{name}}님, 무료체험이 곧 종료됩니다. "
                    "실계좌 연동 시 실매매를 이어갈 수 있어요.",
    },
    {
        "action_key": "winback_churned",
        "trigger_stage": LifecycleStage.CHURNED.value,
        "trigger_offset_hours": 168,  # 이탈 7일 후
        "channel": TouchpointChannel.TELEGRAM.value,
        "template": "{{name}}님, 다시 찾아주시면 재시작을 도와드리겠습니다.",
    },
]


def seed_default_automations(db: Optional[Session] = None) -> int:
    """기본 AutomationAction 을 idempotent 하게 삽입. 반환: 신규 삽입 개수.

    action_key 가 이미 있으면 건너뛴다(문구/설정을 덮어쓰지 않음 — 어드민 수정 보존).
    """
    own = db is None
    if own:
        db = SessionLocal()
    inserted = 0
    try:
        for spec in DEFAULT_AUTOMATIONS:
            exists = (
                db.query(AutomationAction)
                .filter(AutomationAction.action_key == spec["action_key"])
                .first()
            )
            if exists:
                continue
            db.add(
                AutomationAction(
                    action_key=spec["action_key"],
                    trigger_stage=spec["trigger_stage"],
                    trigger_offset_hours=spec["trigger_offset_hours"],
                    channel=spec["channel"],
                    template=spec["template"],
                    is_active=1,
                )
            )
            inserted += 1
        if inserted:
            db.commit()
            logger.info("[crm-auto] 기본 자동화 룰 %d개 시드 완료", inserted)
        return inserted
    except Exception as e:  # noqa: BLE001
        db.rollback()
        logger.error("[crm-auto] 시드 실패: %s", e)
        return 0
    finally:
        if own:
            db.close()


# ── 중복발송 방지 ────────────────────────────────────────────────────────────────
def _like_escape(s: str) -> str:
    """LIKE 특수문자(%, _, \\) 이스케이프 — action_key 의 밑줄이 와일드카드로 오작동하지 않도록."""
    return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _already_sent_user_ids(db: Session, action_key: str) -> Set[int]:
    """이 action_key 로 이미 touchpoint 가 남은 user_id 집합(sent/mock 모두 포함).

    meta_json 은 json.dumps({"action_key": ..., ...}) 형태라 그 부분문자열로 매칭.
    """
    pattern = f'%"action_key": "{_like_escape(action_key)}"%'
    rows = (
        db.query(CustomerTouchpoint.user_id)
        .filter(CustomerTouchpoint.meta_json.like(pattern, escape="\\"))
        .all()
    )
    return {r[0] for r in rows}


def _lookup_phone(db: Session, user_id: int) -> Optional[str]:
    """SMS 발송용 전화번호 — TrialRegistration 최신 1건에서 조회(User 엔 phone 없음)."""
    try:
        from app.models.models import TrialRegistration

        tr = (
            db.query(TrialRegistration)
            .filter(TrialRegistration.user_id == user_id)
            .order_by(TrialRegistration.id.desc())
            .first()
        )
        return getattr(tr, "phone", None) if tr else None
    except Exception:  # noqa: BLE001
        return None


def _deliver(user: User, channel: str, message: str, db: Session) -> bool:
    """룰의 채널로 실제 발송 시도. 성공 True / 미발송(자격없음·실패) False.

    성공위장 금지: 발송자격(토큰/chat_id/전화번호)이 없으면 실제 호출 없이 False.
    채널 자동 스위칭(폴백) 안 함 — touchpoint 에 남는 channel 과 실제 시도 채널을 일치시켜
    감사 추적을 정직하게 유지한다.
    """
    ch = (channel or "").strip().lower()

    if ch == TouchpointChannel.TELEGRAM.value:
        chat_id = getattr(user, "telegram_chat_id", None)
        if not chat_id:
            return False
        return send_telegram_message(chat_id, message)

    if ch == TouchpointChannel.SMS.value:
        phone = _lookup_phone(db, user.id)
        if not phone:
            return False
        return send_sms(phone, message)

    if ch == TouchpointChannel.EMAIL.value:
        email = getattr(user, "email", None)
        if not email:
            return False
        return send_email(email, "[핀큐AI] 안내", message)

    # call/kakao/manual/system 등은 이 디스패처가 자동발송하지 않음(사람 액션) → mock 처리.
    return False


def dispatch_stage_automations(db: Optional[Session] = None) -> int:
    """활성 AutomationAction 을 단계 진입·offset 경과 고객에게 발사.

    반환: 이번 실행에서 새로 처리(touchpoint 생성)한 건수(sent + mock).

    흐름:
      각 활성 룰마다 trigger_stage 고객을 훑어, stage_started_at 기준 offset 경과 &
      아직 이 action 을 안 받은 고객에게 template 렌더 → 발송 시도 → touchpoint 기록.
      발송 성공 여부는 meta_json.delivery(sent|mock)로 정직하게 남긴다.
    """
    own = db is None
    if own:
        db = SessionLocal()

    sent_count = 0
    mock_count = 0
    try:
        actions = (
            db.query(AutomationAction)
            .filter(AutomationAction.is_active == 1)
            .all()
        )
        for action in actions:
            offset_hours = int(action.trigger_offset_hours or 0)

            candidates = (
                db.query(CustomerLifecycle)
                .filter(CustomerLifecycle.current_stage == action.trigger_stage)
                .all()
            )
            if not candidates:
                continue

            already = _already_sent_user_ids(db, action.action_key)

            try:
                tmpl = Template(action.template or "")
            except Exception as e:  # noqa: BLE001 — 잘못된 템플릿 1개가 전체를 막지 않도록
                logger.error("[crm-auto] 템플릿 파싱 실패 action=%s: %s", action.action_key, e)
                continue

            for lc in candidates:
                uid = lc.user_id
                if uid in already:
                    continue  # 중복발송 방지

                # offset 경과 판정 — tz 안전(_aware/_now, Python-side).
                started = _aware(lc.stage_started_at)
                if started is not None:
                    elapsed_h = (_now() - started).total_seconds() / 3600.0
                    if elapsed_h < offset_hours:
                        continue
                elif offset_hours > 0:
                    # 진입시각 미상 + offset 필요 → 판단불가로 스킵(성급 발송 금지).
                    continue

                user = db.query(User).filter(User.id == uid).first()
                if not user:
                    continue

                context = {
                    "name": user.full_name or user.username or "",
                    "username": user.username or "",
                    "stage": action.trigger_stage,
                }
                try:
                    message = tmpl.render(**context)
                except Exception as e:  # noqa: BLE001
                    logger.error(
                        "[crm-auto] 렌더 실패 action=%s user=%s: %s", action.action_key, uid, e
                    )
                    continue

                try:
                    delivered = _deliver(user, action.channel, message, db)
                except Exception as e:  # noqa: BLE001 — 발송 예외는 mock 으로 강등(성공 위장 금지)
                    logger.error(
                        "[crm-auto] 발송 예외 action=%s user=%s: %s", action.action_key, uid, e
                    )
                    delivered = False

                delivery = "sent" if delivered else "mock"
                if delivered:
                    sent_count += 1
                else:
                    mock_count += 1
                    logger.info(
                        "[crm-auto][MOCK] user=%s action=%s channel=%s 미발송(자격없음/실패) — 로깅만: %s",
                        uid,
                        action.action_key,
                        action.channel,
                        message.strip().replace("\n", " ")[:80],
                    )

                meta = json.dumps(
                    {
                        "action_key": action.action_key,
                        "delivery": delivery,
                        "channel": action.channel,
                    },
                    ensure_ascii=False,
                )
                tp = CustomerTouchpoint(
                    user_id=uid,
                    lifecycle_id=uid,
                    channel=action.channel,
                    direction=TouchpointDirection.OUT.value,
                    content=message,
                    created_by="crm_automation",
                    meta_json=meta,
                )
                db.add(tp)
                db.commit()
                already.add(uid)  # 같은 실행 내 재처리 방지

        total = sent_count + mock_count
        if total:
            logger.info("[crm-auto] dispatch 완료 — sent=%d mock=%d", sent_count, mock_count)
        return total
    except Exception as e:  # noqa: BLE001
        logger.error("[crm-auto] dispatch 실패: %s", e)
        return sent_count + mock_count
    finally:
        if own:
            db.close()
