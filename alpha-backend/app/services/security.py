"""
보안 강화 시스템
2026-05-25

기능:
1. Rate Limiting (API 요청 제한)
2. IP 차단 (자동 + 수동)
3. 이상거래 탐지 (패턴 분석)
4. 계정 보안 (2FA, 세션 관리)
"""
from fastapi import Request, HTTPException, status
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from typing import Dict, List, Optional
from datetime import datetime, timedelta
from collections import defaultdict
import hashlib
import logging
import asyncio
from sqlalchemy import Column, Integer, String, DateTime, Boolean, Text, Float
from app.db.database import Base

logger = logging.getLogger(__name__)


# ==================== Rate Limiting ====================

class RateLimiter:
    """레이트 리미터"""
    
    def __init__(self):
        # ip -> [timestamp, timestamp, ...]
        self.requests: Dict[str, List[datetime]] = defaultdict(list)
        self.blocked_ips: Dict[str, datetime] = {}  # ip -> block_until
        
        # 제한 규칙
        self.rules = {
            "per_second": 10,   # 초당 10회
            "per_minute": 100,  # 분당 100회
            "per_hour": 1000,   # 시간당 1000회
        }
        
        # 차단 시간
        self.block_duration = timedelta(minutes=30)
    
    async def check_rate_limit(self, ip: str, endpoint: str) -> Dict:
        """
        레이트 리밋 체크
        
        Returns:
            {"allowed": True/False, "retry_after": 30, "reason": "..."}
        """
        now = datetime.now()
        
        # 1. 차단된 IP 체크
        if ip in self.blocked_ips:
            block_until = self.blocked_ips[ip]
            if now < block_until:
                retry_after = int((block_until - now).total_seconds())
                logger.warning(f"차단된 IP 접근 시도: {ip}, 해제까지 {retry_after}초")
                return {
                    "allowed": False,
                    "retry_after": retry_after,
                    "reason": "IP temporarily blocked due to rate limit violations"
                }
            else:
                # 차단 해제
                del self.blocked_ips[ip]
        
        # 2. 요청 기록 정리 (1시간 이전 기록 삭제)
        cutoff = now - timedelta(hours=1)
        self.requests[ip] = [ts for ts in self.requests[ip] if ts > cutoff]
        
        # 3. 시간대별 체크
        recent_requests = self.requests[ip]
        
        # 초당 체크
        one_sec_ago = now - timedelta(seconds=1)
        requests_per_sec = sum(1 for ts in recent_requests if ts > one_sec_ago)
        if requests_per_sec >= self.rules["per_second"]:
            self._block_ip(ip, reason=f"초당 {requests_per_sec}회 요청")
            return {
                "allowed": False,
                "retry_after": 60,
                "reason": "Too many requests per second"
            }
        
        # 분당 체크
        one_min_ago = now - timedelta(minutes=1)
        requests_per_min = sum(1 for ts in recent_requests if ts > one_min_ago)
        if requests_per_min >= self.rules["per_minute"]:
            self._block_ip(ip, reason=f"분당 {requests_per_min}회 요청")
            return {
                "allowed": False,
                "retry_after": 300,
                "reason": "Too many requests per minute"
            }
        
        # 시간당 체크
        if len(recent_requests) >= self.rules["per_hour"]:
            self._block_ip(ip, reason=f"시간당 {len(recent_requests)}회 요청")
            return {
                "allowed": False,
                "retry_after": 3600,
                "reason": "Too many requests per hour"
            }
        
        # 4. 요청 기록 추가
        self.requests[ip].append(now)
        
        return {"allowed": True}
    
    def _block_ip(self, ip: str, reason: str):
        """IP 차단"""
        block_until = datetime.now() + self.block_duration
        self.blocked_ips[ip] = block_until
        
        logger.warning(f"IP 차단: {ip}, 사유: {reason}, 해제: {block_until}")
        
        # TODO: DB에 기록
    
    def manual_block_ip(self, ip: str, duration_hours: int = 24):
        """수동 IP 차단"""
        block_until = datetime.now() + timedelta(hours=duration_hours)
        self.blocked_ips[ip] = block_until
        
        logger.info(f"수동 IP 차단: {ip}, {duration_hours}시간")


# FastAPI Middleware
class RateLimitMiddleware(BaseHTTPMiddleware):
    """레이트 리밋 미들웨어"""
    
    def __init__(self, app, limiter: RateLimiter):
        super().__init__(app)
        self.limiter = limiter
    
    async def dispatch(self, request: Request, call_next):
        # 클라이언트 IP
        client_ip = request.client.host
        endpoint = request.url.path
        
        # 레이트 리밋 체크
        result = await self.limiter.check_rate_limit(client_ip, endpoint)
        
        if not result["allowed"]:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={
                    "error": result["reason"],
                    "retry_after": result["retry_after"]
                },
                headers={"Retry-After": str(result["retry_after"])}
            )
        
        response = await call_next(request)
        return response


# ==================== 이상거래 탐지 ====================

class AnomalyDetector:
    """이상거래 탐지"""
    
    def __init__(self):
        self.user_baselines: Dict[int, Dict] = {}  # user_id -> 정상 패턴
    
    async def detect_anomaly(self, user_id: int, trade_data: Dict) -> Dict:
        """
        이상거래 탐지
        
        Returns:
            {
                "is_anomaly": True/False,
                "risk_score": 85,  # 0-100
                "reasons": ["비정상적으로 큰 금액", "평소와 다른 종목"],
                "action": "block" | "alert" | "allow"
            }
        """
        # 1. 사용자 정상 패턴 조회
        baseline = self._get_user_baseline(user_id)
        
        # 2. 의심 항목 체크
        anomalies = []
        risk_score = 0
        
        # 거래 금액 체크
        amount = trade_data.get("amount", 0)
        avg_amount = baseline.get("avg_amount", 1_000_000)
        
        if amount > avg_amount * 5:
            anomalies.append(f"평균 거래금액({avg_amount:,}원)의 {amount/avg_amount:.1f}배")
            risk_score += 30
        
        # 거래 시간 체크
        trade_hour = datetime.now().hour
        usual_hours = baseline.get("usual_hours", [9, 10, 11, 14, 15])
        
        if trade_hour not in usual_hours:
            anomalies.append(f"비정상 거래 시간대 ({trade_hour}시)")
            risk_score += 20
        
        # 종목 체크
        stock_code = trade_data.get("stock_code", "")
        favorite_stocks = baseline.get("favorite_stocks", [])
        
        if stock_code not in favorite_stocks and len(favorite_stocks) > 0:
            anomalies.append(f"평소 거래하지 않는 종목 ({stock_code})")
            risk_score += 25
        
        # 연속 거래 체크 (1분 내 5회 이상)
        recent_trades_count = self._count_recent_trades(user_id, minutes=1)
        if recent_trades_count >= 5:
            anomalies.append(f"1분 내 {recent_trades_count}회 연속 거래")
            risk_score += 35
        
        # 3. 액션 결정
        if risk_score >= 80:
            action = "block"
        elif risk_score >= 50:
            action = "alert"
        else:
            action = "allow"
        
        # 4. 로그 저장
        if anomalies:
            logger.warning(f"이상거래 감지: user_id={user_id}, risk={risk_score}, {anomalies}")
        
        return {
            "is_anomaly": len(anomalies) > 0,
            "risk_score": risk_score,
            "reasons": anomalies,
            "action": action
        }
    
    def _get_user_baseline(self, user_id: int) -> Dict:
        """사용자 정상 패턴 조회"""
        # TODO: DB에서 조회
        
        # 임시 데이터
        return {
            "avg_amount": 1_000_000,
            "usual_hours": [9, 10, 11, 14, 15],
            "favorite_stocks": ["005930", "000660", "035420"]
        }
    
    def _count_recent_trades(self, user_id: int, minutes: int = 1) -> int:
        """최근 거래 횟수"""
        # TODO: DB 조회
        return 0


# ==================== 2FA (Two-Factor Authentication) ====================

class TwoFactorAuth:
    """2단계 인증"""
    
    def __init__(self):
        self.pending_codes: Dict[int, Dict] = {}  # user_id -> {"code": "123456", "expires_at": ...}
    
    def generate_code(self, user_id: int) -> str:
        """인증 코드 생성 (6자리)"""
        import random
        code = str(random.randint(100000, 999999))
        
        self.pending_codes[user_id] = {
            "code": code,
            "expires_at": datetime.now() + timedelta(minutes=5),
            "attempts": 0
        }
        
        logger.info(f"2FA 코드 생성: user_id={user_id}, code={code}")
        return code
    
    def verify_code(self, user_id: int, input_code: str) -> bool:
        """인증 코드 확인"""
        if user_id not in self.pending_codes:
            logger.warning(f"2FA 코드 없음: user_id={user_id}")
            return False
        
        pending = self.pending_codes[user_id]
        
        # 만료 체크
        if datetime.now() > pending["expires_at"]:
            logger.warning(f"2FA 코드 만료: user_id={user_id}")
            del self.pending_codes[user_id]
            return False
        
        # 시도 횟수 체크 (5회 제한)
        pending["attempts"] += 1
        if pending["attempts"] > 5:
            logger.warning(f"2FA 시도 초과: user_id={user_id}")
            del self.pending_codes[user_id]
            return False
        
        # 코드 검증
        if input_code == pending["code"]:
            del self.pending_codes[user_id]
            logger.info(f"2FA 인증 성공: user_id={user_id}")
            return True
        else:
            logger.warning(f"2FA 코드 불일치: user_id={user_id}, attempts={pending['attempts']}")
            return False


# ==================== DB 모델 ====================

class SecurityLog(Base):
    """보안 로그"""
    __tablename__ = "security_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    
    event_type = Column(String(50), nullable=False, index=True)  # "rate_limit", "anomaly", "ip_block", "2fa"
    severity = Column(String(20), default="info")  # "info", "warning", "critical"
    
    user_id = Column(Integer, nullable=True, index=True)
    ip_address = Column(String(50), nullable=True)
    user_agent = Column(Text, nullable=True)
    
    details = Column(Text, nullable=True)
    action_taken = Column(String(50), nullable=True)  # "blocked", "alerted", "allowed"
    
    created_at = Column(DateTime, default=datetime.now, index=True)


class IPBlocklist(Base):
    """IP 차단 목록"""
    __tablename__ = "ip_blocklist"
    
    id = Column(Integer, primary_key=True, index=True)
    ip_address = Column(String(50), unique=True, nullable=False, index=True)
    
    reason = Column(String(200), nullable=False)
    blocked_by = Column(String(50), default="system")  # "system", "admin"
    
    block_until = Column(DateTime, nullable=True)  # None이면 영구 차단
    is_permanent = Column(Boolean, default=False)
    
    created_at = Column(DateTime, default=datetime.now)


class AnomalyLog(Base):
    """이상거래 로그"""
    __tablename__ = "anomaly_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)
    
    trade_data = Column(Text, nullable=False)  # JSON
    risk_score = Column(Integer, nullable=False)
    reasons = Column(Text, nullable=False)  # JSON array
    
    action = Column(String(20), nullable=False)  # "block", "alert", "allow"
    admin_reviewed = Column(Boolean, default=False)
    
    created_at = Column(DateTime, default=datetime.now, index=True)


# FastAPI 엔드포인트 예시
"""
from fastapi import APIRouter, Depends, HTTPException
from app.services.security import RateLimiter, AnomalyDetector, TwoFactorAuth

router = APIRouter(prefix="/security", tags=["Security"])

rate_limiter = RateLimiter()
anomaly_detector = AnomalyDetector()
two_factor = TwoFactorAuth()

@router.post("/2fa/generate")
async def generate_2fa_code(user_id: int):
    code = two_factor.generate_code(user_id)
    
    # TODO: SMS/Email로 코드 발송
    
    return {"message": "인증 코드가 발송되었습니다."}

@router.post("/2fa/verify")
async def verify_2fa_code(user_id: int, code: str):
    is_valid = two_factor.verify_code(user_id, code)
    
    if not is_valid:
        raise HTTPException(status_code=400, detail="인증 코드가 올바르지 않습니다.")
    
    return {"message": "인증 성공"}

@router.post("/check-trade")
async def check_trade_security(user_id: int, trade_data: dict):
    result = await anomaly_detector.detect_anomaly(user_id, trade_data)
    
    if result["action"] == "block":
        raise HTTPException(status_code=403, detail=f"의심 거래 차단: {', '.join(result['reasons'])}")
    
    return result
"""
