"""
스마트 알림 필터 - AI 기반 중요 이벤트만 선별
2026-05-25

기능:
1. GPT-4로 알림 중요도 판단
2. 사용자별 관심사 학습
3. 알림 피로도 관리
4. 시간대별 필터링
"""
from typing import Dict, List, Optional
from openai import OpenAI
import os
import json
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import Column, Integer, String, Float, DateTime, JSON, ForeignKey
from app.db.database import Base
import logging

logger = logging.getLogger(__name__)
client = OpenAI(api_key=os.getenv("OPENAI_API_KEY", ""))


class SmartNotificationFilter:
    """스마트 알림 필터"""
    
    def __init__(self, db: Session):
        self.db = db
        self.model = "gpt-4-turbo-preview"
    
    async def should_send_notification(
        self,
        user_id: int,
        event_type: str,  # "price_alert", "news", "trade_signal", "license_expiry"
        event_data: Dict,
        force: bool = False
    ) -> Dict:
        """
        알림 발송 여부 판단
        
        Returns:
            {
                "should_send": True/False,
                "importance_score": 85,  # 0-100
                "reasoning": "...",
                "suggested_channel": "telegram",
                "suggested_time": "2026-05-25 10:00"
            }
        """
        if force:
            return {
                "should_send": True,
                "importance_score": 100,
                "reasoning": "강제 발송",
                "suggested_channel": "telegram"
            }
        
        # 1. 사용자 프로필 조회
        user_prefs = self._get_user_notification_preferences(user_id)
        
        # 2. 최근 알림 피로도 체크
        fatigue_check = self._check_notification_fatigue(user_id)
        if fatigue_check["is_fatigued"]:
            logger.info(f"알림 피로도 높음: user_id={user_id}, {fatigue_check['reason']}")
            # 매우 중요한 알림만 통과
            if event_type not in ["license_expiry", "account_security"]:
                return {
                    "should_send": False,
                    "importance_score": 0,
                    "reasoning": f"알림 피로도: {fatigue_check['reason']}"
                }
        
        # 3. GPT-4로 중요도 판단
        importance = await self._evaluate_importance(user_id, event_type, event_data, user_prefs)
        
        # 4. 임계값 비교
        threshold = user_prefs.get("importance_threshold", 60)
        should_send = importance["score"] >= threshold
        
        # 5. 시간대 체크 (야간에는 urgent만)
        current_hour = datetime.now().hour
        if not (9 <= current_hour <= 21) and importance["score"] < 90:
            should_send = False
            importance["reasoning"] += " (야간 시간대)"
        
        # 6. 로그 저장
        self._log_filter_decision(user_id, event_type, event_data, importance, should_send)
        
        return {
            "should_send": should_send,
            "importance_score": importance["score"],
            "reasoning": importance["reasoning"],
            "suggested_channel": importance.get("channel", "telegram"),
            "suggested_time": importance.get("time")
        }
    
    async def _evaluate_importance(
        self, 
        user_id: int, 
        event_type: str, 
        event_data: Dict,
        user_prefs: Dict
    ) -> Dict:
        """GPT-4로 중요도 평가"""
        
        # 사용자 컨텍스트 구성
        context = f"""사용자 프로필:
- 관심 종목: {', '.join(user_prefs.get('favorite_stocks', []))}
- 투자 스타일: {user_prefs.get('investment_style', '중립')}
- 리스크 선호: {user_prefs.get('risk_appetite', '중간')}
- 최근 30일 알림 클릭률: {user_prefs.get('click_rate', 0)}%
"""
        
        prompt = f"""{context}

이벤트 정보:
- 유형: {event_type}
- 데이터: {json.dumps(event_data, ensure_ascii=False)}

이 알림이 사용자에게 얼마나 중요한지 평가해주세요.

JSON 형식:
{{
  "score": 0-100 (숫자),
  "reasoning": "판단 근거 (2문장)",
  "channel": "telegram" | "email" | "sms",
  "urgency": "low" | "medium" | "high"
}}
"""
        
        try:
            response = client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": "알림 중요도를 평가하는 AI입니다."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.3,
                response_format={"type": "json_object"}
            )
            
            result = json.loads(response.choices[0].message.content)
            return result
        
        except Exception as e:
            logger.error(f"중요도 평가 실패: {e}")
            # 기본값 반환
            return {
                "score": 50,
                "reasoning": "자동 평가 실패, 기본 점수 적용",
                "channel": "telegram",
                "urgency": "medium"
            }
    
    def _get_user_notification_preferences(self, user_id: int) -> Dict:
        """사용자 알림 선호도 조회"""
        prefs = self.db.query(NotificationPreferences).filter(
            NotificationPreferences.user_id == user_id
        ).first()
        
        if not prefs:
            return {
                "importance_threshold": 60,
                "favorite_stocks": [],
                "investment_style": "중립",
                "risk_appetite": "중간",
                "click_rate": 50.0
            }
        
        return {
            "importance_threshold": prefs.importance_threshold,
            "favorite_stocks": prefs.favorite_stocks or [],
            "investment_style": prefs.investment_style,
            "risk_appetite": prefs.risk_appetite,
            "click_rate": prefs.click_rate
        }
    
    def _check_notification_fatigue(self, user_id: int) -> Dict:
        """알림 피로도 체크"""
        # 최근 1시간 알림 수
        one_hour_ago = datetime.now() - timedelta(hours=1)
        recent_count = self.db.query(NotificationLog).filter(
            NotificationLog.user_id == user_id,
            NotificationLog.created_at >= one_hour_ago
        ).count()
        
        # 최근 24시간 알림 수
        one_day_ago = datetime.now() - timedelta(days=1)
        daily_count = self.db.query(NotificationLog).filter(
            NotificationLog.user_id == user_id,
            NotificationLog.created_at >= one_day_ago
        ).count()
        
        if recent_count > 5:
            return {
                "is_fatigued": True,
                "reason": f"1시간 내 {recent_count}건 발송됨"
            }
        
        if daily_count > 30:
            return {
                "is_fatigued": True,
                "reason": f"24시간 내 {daily_count}건 발송됨"
            }
        
        return {"is_fatigued": False, "reason": ""}
    
    def _log_filter_decision(
        self, 
        user_id: int, 
        event_type: str, 
        event_data: Dict,
        importance: Dict,
        decision: bool
    ):
        """필터 결정 로그"""
        log = NotificationFilterLog(
            user_id=user_id,
            event_type=event_type,
            event_data=event_data,
            importance_score=importance["score"],
            reasoning=importance["reasoning"],
            decision="sent" if decision else "filtered",
            created_at=datetime.now()
        )
        self.db.add(log)
        self.db.commit()


# ==================== DB 모델 ====================

class NotificationPreferences(Base):
    """사용자 알림 선호도"""
    __tablename__ = "notification_preferences"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    
    # 필터링 설정
    importance_threshold = Column(Integer, default=60)  # 중요도 임계값 (0-100)
    enable_smart_filter = Column(Integer, default=True)  # 스마트 필터 ON/OFF
    
    # 관심사
    favorite_stocks = Column(JSON, nullable=True)  # ["005930", "000660", ...]
    investment_style = Column(String(50), default="중립")  # "공격적", "중립", "보수적"
    risk_appetite = Column(String(20), default="중간")  # "낮음", "중간", "높음"
    
    # 학습 데이터
    click_rate = Column(Float, default=50.0)  # 알림 클릭률 (%)
    dismiss_rate = Column(Float, default=50.0)  # 알림 무시율 (%)
    
    # 시간대 설정
    quiet_hours_start = Column(Integer, default=22)  # 22시
    quiet_hours_end = Column(Integer, default=8)  # 8시
    
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now)


class NotificationFilterLog(Base):
    """알림 필터 로그"""
    __tablename__ = "notification_filter_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    
    event_type = Column(String(50), nullable=False)
    event_data = Column(JSON, nullable=False)
    
    importance_score = Column(Integer, nullable=False)
    reasoning = Column(String(500), nullable=True)
    
    decision = Column(String(20), nullable=False)  # "sent", "filtered"
    
    created_at = Column(DateTime, default=datetime.now, index=True)


from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
class NotificationLog(Base):
    """알림 발송 로그 (재정의)"""
    __tablename__ = "notification_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    
    channel = Column(String(20), nullable=False)
    title = Column(String(200), nullable=True)
    message = Column(Text, nullable=False)
    
    status = Column(String(20), default="pending")
    created_at = Column(DateTime, default=datetime.now, index=True)


# FastAPI 엔드포인트 예시
"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.services.smart_notification_filter import SmartNotificationFilter

router = APIRouter(prefix="/notify", tags=["Smart Notifications"])

@router.post("/smart-send")
async def smart_send_notification(
    user_id: int,
    event_type: str,
    event_data: dict,
    force: bool = False,
    db: Session = Depends(get_db)
):
    filter_engine = SmartNotificationFilter(db)
    
    result = await filter_engine.should_send_notification(
        user_id=user_id,
        event_type=event_type,
        event_data=event_data,
        force=force
    )
    
    if result["should_send"]:
        # 실제 알림 발송
        from app.services.multi_notification import MultiChannelNotifier
        notifier = MultiChannelNotifier()
        # await notifier.send(...)
        
        return {"status": "sent", "result": result}
    else:
        return {"status": "filtered", "result": result}
"""
