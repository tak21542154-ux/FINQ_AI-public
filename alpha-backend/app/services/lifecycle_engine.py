"""
CRM 라이프사이클 자동화 엔진
2026-05-25

주요 기능:
1. 고객 단계 자동 전환 (visitor → lead → trial → paid → active → churn)
2. 이탈 위험 점수 계산
3. 다음 액션 스케줄링
4. 터치포인트 자동 기록
"""
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_
from app.models.crm import CustomerLifecycle, CustomerTouchpoint, AutomationAction, LifecycleStage, TouchpointChannel, TouchpointDirection
from app.models.models import User, License, Order
from app.services.license_service import days_left_kst
from typing import Optional, Dict, List
import logging

logger = logging.getLogger(__name__)


def _now() -> datetime:
    """tz-aware(UTC) 현재시각. Postgres(DateTime(timezone=True))와 안전 비교."""
    return datetime.now(timezone.utc)


def _aware(dt: Optional[datetime]) -> Optional[datetime]:
    """naive datetime 을 UTC aware 로 승격(이미 aware면 그대로).

    ★ 2026-07: 이전엔 datetime.now()(naive)를 tz-aware 컬럼과 빼기/비교해
    Postgres(프로덕션)에서 'can't subtract offset-naive and offset-aware'
    TypeError 로 전 사용자 lifecycle 동기화·이탈점수·액션 스케줄이 전부 실패했다.
    """
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


class LifecycleEngine:
    """고객 라이프사이클 자동화 엔진"""
    
    def __init__(self, db: Session):
        self.db = db
    
    def sync_user_stage(self, user_id: int) -> LifecycleStage:
        """
        사용자의 현재 상태를 기반으로 라이프사이클 단계 동기화
        
        로직:
        - License가 있고 is_active=True → ACTIVE
        - License가 있고 만료 7일 이내 → RENEW
        - License가 있고 만료됨 → CHURNED
        - License가 없고 TrialRegistration 있음 → TRIAL
        - 그 외 → LEAD
        """
        user = self.db.query(User).filter(User.id == user_id).first()
        if not user:
            return None
        
        # License 조회
        from app.models.models import License
        license = self.db.query(License).filter(
            License.user_id == user_id
        ).order_by(License.end_date.desc()).first()
        
        new_stage = LifecycleStage.LEAD  # 기본값
        
        if license:
            now = _now()
            end = _aware(license.end_date)
            # 남은 일수는 `days_left_kst` 하나로만 센다(화면·알림과 같은 자).
            # 만료 판정은 여전히 **정확한 시각**(end > now) — D-day 는 아직 살아 있다.
            days_left = days_left_kst(end, now) if end and end > now else -999
            # License 모델엔 is_active 컬럼이 없음 — status 로 활성 판정 (코드베이스 전반 규약: status == "active")
            active = license.status == "active"
            is_trial = (getattr(license, "type", "") or "").lower() == "trial"

            if not active or days_left < 0:
                # 만료/비활성
                new_stage = LifecycleStage.CHURNED

            elif is_trial:
                # 무료체험 라이선스(활성) → TRIAL (유료 갱신구간과 구분)
                new_stage = LifecycleStage.TRIAL

            elif days_left > 7:
                # 유료 활성 + 7일 이상 남음
                total_paid = self.db.query(License).filter(
                    License.user_id == user_id,
                    License.type != "trial",
                ).count()
                new_stage = LifecycleStage.LOYAL if total_paid >= 3 else LifecycleStage.ACTIVE

            else:
                # 유료 활성 + 만료 7일 이내 → 갱신 구간
                new_stage = LifecycleStage.RENEW
        
        else:
            # License 없음 - 체험/리드 판단
            from app.models.models import TrialRegistration
            trial = self.db.query(TrialRegistration).filter(
                TrialRegistration.user_id == user_id
            ).first()
            new_stage = LifecycleStage.TRIAL if trial else LifecycleStage.LEAD
        
        # DB 업데이트
        lifecycle = self.db.query(CustomerLifecycle).filter(
            CustomerLifecycle.user_id == user_id
        ).first()
        
        if not lifecycle:
            lifecycle = CustomerLifecycle(
                user_id=user_id,
                current_stage=new_stage,
                stage_started_at=_now()
            )
            self.db.add(lifecycle)
        else:
            if lifecycle.current_stage != new_stage:
                prev_stage = lifecycle.current_stage
                lifecycle.current_stage = new_stage
                lifecycle.stage_started_at = _now()
                logger.info(f"User {user_id} stage changed: {prev_stage} → {new_stage}")
        
        self.db.commit()
        return new_stage
    
    def calculate_churn_risk(self, user_id: int) -> int:
        """
        이탈 위험 점수 계산 (0-100)
        
        점수 요소:
        - 라이센스 만료 임박: +30
        - 최근 7일 미로그인: +20
        - 최근 30일 미거래: +30
        - 총 거래 횟수 < 10: +10
        - 누적 손실: +10
        """
        score = 0
        
        # License 체크
        from app.models.models import License
        license = self.db.query(License).filter(
            License.user_id == user_id
        ).order_by(License.end_date.desc()).first()
        
        if license and license.end_date:
            days_left = days_left_kst(license.end_date)
            if 0 <= days_left <= 7:
                score += 30
            elif days_left < 0:
                score += 50  # 이미 만료
        
        # 로그인 체크
        lifecycle = self.db.query(CustomerLifecycle).filter(
            CustomerLifecycle.user_id == user_id
        ).first()
        
        if lifecycle and lifecycle.last_login_at:
            days_since_login = (_now() - _aware(lifecycle.last_login_at)).days
            if days_since_login > 7:
                score += 20

        # 거래 체크
        if lifecycle and lifecycle.last_trade_at:
            days_since_trade = (_now() - _aware(lifecycle.last_trade_at)).days
            if days_since_trade > 30:
                score += 30
        
        # 거래 횟수
        if lifecycle and (lifecycle.total_orders or 0) < 10:
            score += 10

        # 손익
        if lifecycle and (lifecycle.total_profit or 0) < 0:
            score += 10
        
        # 업데이트
        if lifecycle:
            lifecycle.churn_risk_score = min(score, 100)
            self.db.commit()
        
        return score
    
    def schedule_next_action(self, user_id: int):
        """
        다음 자동 액션 스케줄링
        
        규칙:
        - RENEW 단계: D-7, D-3, D-1, D+3 알림
        - CHURNED: 재유입 캠페인 (D+7, D+30)
        - TRIAL: D+3 체험 만족도
        """
        lifecycle = self.db.query(CustomerLifecycle).filter(
            CustomerLifecycle.user_id == user_id
        ).first()
        
        if not lifecycle:
            return
        
        stage = lifecycle.current_stage
        
        # RENEW: 라이센스 만료일 기준
        if stage == LifecycleStage.RENEW:
            from app.models.models import License
            license = self.db.query(License).filter(
                License.user_id == user_id
            ).order_by(License.end_date.desc()).first()
            
            if license and license.end_date:
                # ★리마인더(D-7/3/1 발송)와 **같은 날** 걸려야 한다★ 예전엔 여기만
                #   경과시간 floor 라, 새벽 만료 라이선스에서 액션과 발송이 하루
                #   어긋났다.
                days_left = days_left_kst(license.end_date)
                if days_left == 7:
                    lifecycle.next_action = "renew_d7_sms"
                    lifecycle.next_action_at = _now()
                elif days_left == 3:
                    lifecycle.next_action = "renew_d3_telegram"
                    lifecycle.next_action_at = _now()
                elif days_left == 1:
                    lifecycle.next_action = "renew_d1_call"
                    lifecycle.next_action_at = _now()

        # CHURNED: 이탈 후 재접촉
        elif stage == LifecycleStage.CHURNED:
            days_since_stage = (_now() - _aware(lifecycle.stage_started_at)).days if lifecycle.stage_started_at else 0
            if days_since_stage == 7:
                lifecycle.next_action = "churn_d7_comeback"
                lifecycle.next_action_at = _now()
            elif days_since_stage == 30:
                lifecycle.next_action = "churn_d30_special"
                lifecycle.next_action_at = _now()

        # TRIAL: 체험 만족도
        elif stage == LifecycleStage.TRIAL:
            days_since_stage = (_now() - _aware(lifecycle.stage_started_at)).days if lifecycle.stage_started_at else 0
            if days_since_stage == 3:
                lifecycle.next_action = "trial_d3_survey"
                lifecycle.next_action_at = _now()
        
        self.db.commit()
    
    def log_touchpoint(
        self, 
        user_id: int, 
        channel: TouchpointChannel, 
        direction: TouchpointDirection,
        content: str,
        created_by: str = "system",
        metadata: Optional[str] = None
    ):
        """터치포인트 기록"""
        touchpoint = CustomerTouchpoint(
            user_id=user_id,
            lifecycle_id=user_id,
            channel=channel,
            direction=direction,
            content=content,
            created_by=created_by,
            meta_json=metadata
        )
        self.db.add(touchpoint)
        self.db.commit()
        logger.info(f"Touchpoint logged: user={user_id}, channel={channel}, direction={direction}")
    
    def get_pending_actions(self, limit: int = 50) -> List[Dict]:
        """
        실행 대기 중인 자동화 액션 조회
        
        Returns:
            [{"user_id": 123, "action": "renew_d7_sms", "scheduled_at": "2026-05-25 10:00"}, ...]
        """
        now = _now()

        pending = self.db.query(CustomerLifecycle).filter(
            and_(
                CustomerLifecycle.next_action.isnot(None),
                CustomerLifecycle.next_action_at <= now
            )
        ).limit(limit).all()
        
        return [
            {
                "user_id": lc.user_id,
                "action": lc.next_action,
                "scheduled_at": lc.next_action_at,
                "churn_risk": lc.churn_risk_score
            }
            for lc in pending
        ]
    
    def bulk_sync_all_users(self):
        """전체 사용자 단계 동기화 (배치)"""
        users = self.db.query(User).filter(User.is_active == True).all()
        
        synced = 0
        for user in users:
            try:
                self.sync_user_stage(user.id)
                self.calculate_churn_risk(user.id)
                self.schedule_next_action(user.id)
                synced += 1
            except Exception as e:
                logger.error(f"Failed to sync user {user.id}: {e}")
        
        logger.info(f"Bulk sync completed: {synced}/{len(users)} users")
        return synced


def update_user_activity(db: Session, user_id: int, activity_type: str):
    """
    사용자 활동 추적 헬퍼
    
    activity_type: "login", "trade", "payment"
    """
    lifecycle = db.query(CustomerLifecycle).filter(
        CustomerLifecycle.user_id == user_id
    ).first()
    
    if not lifecycle:
        lifecycle = CustomerLifecycle(user_id=user_id)
        db.add(lifecycle)

    now = _now()
    lifecycle.total_orders = lifecycle.total_orders or 0  # None 방지

    if activity_type == "login":
        lifecycle.last_login_at = now
    elif activity_type == "trade":
        lifecycle.last_trade_at = now
        lifecycle.total_orders += 1
    elif activity_type == "payment":
        lifecycle.total_orders += 1

    db.commit()


def trigger_expiry_notification(db: Session, user_id: int, dry_run=None) -> dict:
    """만료임박 트리거 — 라이프사이클/라이센스 기준으로 이메일·SMS 통지.

    라이센스 잔여일(days_left)을 계산해 만료임박 템플릿으로 발송(또는 dry-run).
    발신키 미설정/ dry_run 이면 실제 전송 없이 planned 반환(§178 — 가짜 성공 금지).

    Returns:
        multi_notification.dispatch_notification_event 결과 dict
        (라이센스/유저 없으면 {"event": "expiry", "results": []}).
    """
    from app.services.multi_notification import dispatch_notification_event

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return {"event": "expiry", "results": []}

    license = (
        db.query(License)
        .filter(License.user_id == user_id)
        .order_by(License.end_date.desc())
        .first()
    )
    if not license or not license.end_date:
        return {"event": "expiry", "results": []}

    # 이 숫자가 그대로 고객 문구가 된다("{days_left}일 후 만료") — 텔레그램
    # 리마인더와 같은 자를 써야 한 사람이 두 숫자를 듣지 않는다.
    days_left = days_left_kst(license.end_date)
    license_key = getattr(license, "license_key", "") or ""
    full_name = user.full_name or user.username or ""
    email = getattr(user, "email", "") or ""

    phone = ""
    try:
        from app.models.models import TrialRegistration
        tr = (
            db.query(TrialRegistration)
            .filter(TrialRegistration.user_id == user_id)
            .order_by(TrialRegistration.id.desc())
            .first()
        )
        phone = getattr(tr, "phone", "") or "" if tr else ""
    except Exception:  # noqa: BLE001
        phone = ""

    return dispatch_notification_event(
        "expiry",
        email=email,
        phone=phone,
        context={
            "full_name": full_name,
            "days_left": days_left,
            "license_key": license_key,
        },
        dry_run=dry_run,
    )
