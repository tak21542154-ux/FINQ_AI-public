"""
Public API - 외부 개발자용 REST API
2026-05-25

기능:
1. API 키 발급 및 관리
2. API 문서 자동 생성 (Swagger/Redoc)
3. Webhook 시스템
4. SDK 예제 코드
"""
from fastapi import APIRouter, Depends, HTTPException, Header, Security
from fastapi.security import APIKeyHeader
from sqlalchemy.orm import Session
from sqlalchemy import Column, Integer, String, DateTime, Boolean, Text, JSON
from app.db.database import Base, get_db
from typing import List, Dict, Optional
from datetime import datetime, timedelta
import hashlib
import secrets
import logging

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["Public API"])

# API 키 인증
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)


# ==================== API 키 관리 ====================

class APIKey(Base):
    """API 키"""
    __tablename__ = "api_keys"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)
    
    key = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)  # "Production Key", "Test Key"
    
    # 권한
    scopes = Column(JSON, nullable=False)  # ["read:trades", "write:trades", "read:portfolio"]
    rate_limit = Column(Integer, default=1000)  # 시간당 요청 제한
    
    # 사용 통계
    total_requests = Column(Integer, default=0)
    last_used_at = Column(DateTime, nullable=True)
    
    # 상태
    is_active = Column(Boolean, default=True)
    expires_at = Column(DateTime, nullable=True)
    
    created_at = Column(DateTime, default=datetime.now)


class APIKeyService:
    """API 키 서비스"""
    
    def __init__(self, db: Session):
        self.db = db
    
    def generate_api_key(
        self, 
        user_id: int, 
        name: str,
        scopes: List[str],
        expires_days: int = 365
    ) -> APIKey:
        """API 키 생성"""
        # 32바이트 랜덤 → 64자 hex
        raw_key = secrets.token_hex(32)
        
        expires_at = datetime.now() + timedelta(days=expires_days) if expires_days > 0 else None
        
        api_key = APIKey(
            user_id=user_id,
            key=raw_key,
            name=name,
            scopes=scopes,
            expires_at=expires_at
        )
        
        self.db.add(api_key)
        self.db.commit()
        self.db.refresh(api_key)
        
        logger.info(f"API 키 생성: user_id={user_id}, name={name}, scopes={scopes}")
        
        return api_key
    
    def validate_api_key(self, key: str) -> Optional[APIKey]:
        """API 키 검증"""
        api_key = self.db.query(APIKey).filter(APIKey.key == key).first()
        
        if not api_key:
            return None
        
        if not api_key.is_active:
            logger.warning(f"비활성화된 API 키 사용 시도: {key[:16]}...")
            return None
        
        if api_key.expires_at and datetime.now() > api_key.expires_at:
            logger.warning(f"만료된 API 키 사용 시도: {key[:16]}...")
            return None
        
        # 사용 기록 업데이트
        api_key.total_requests += 1
        api_key.last_used_at = datetime.now()
        self.db.commit()
        
        return api_key
    
    def revoke_api_key(self, key_id: int):
        """API 키 폐기"""
        api_key = self.db.query(APIKey).filter(APIKey.id == key_id).first()
        if api_key:
            api_key.is_active = False
            self.db.commit()
            logger.info(f"API 키 폐기: key_id={key_id}")


# 의존성: API 키 인증
async def verify_api_key(
    api_key: str = Security(api_key_header),
    db: Session = Depends(get_db)
) -> APIKey:
    """API 키 검증 의존성"""
    if not api_key:
        raise HTTPException(status_code=401, detail="API key required")
    
    service = APIKeyService(db)
    validated_key = service.validate_api_key(api_key)
    
    if not validated_key:
        raise HTTPException(status_code=401, detail="Invalid or expired API key")
    
    return validated_key


# ==================== Public API 엔드포인트 ====================

@router.get("/portfolio")
async def get_portfolio(
    api_key: APIKey = Depends(verify_api_key),
    db: Session = Depends(get_db)
):
    """
    포트폴리오 조회

    **Scopes**: `read:portfolio`

    ⚠️ 이 엔드포인트는 아직 실제 포트폴리오 조회 로직에 연결되지 않았습니다(§178).
    실데이터 연동 전까지는 예시 응답 대신 `implemented: false` 상태를 정직하게 반환합니다.

    **Response (연동 전)**:
    ```json
    {
      "implemented": false,
      "message": "포트폴리오 조회가 아직 연동되지 않았습니다.",
      "total_value": null,
      "cash": null,
      "positions": []
    }
    ```
    """
    # 권한 체크
    if "read:portfolio" not in api_key.scopes:
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    # TODO: 실제 포트폴리오 조회 로직 연동 (연동 전까지는 가짜 수치를 반환하지 않는다 — §178)

    return {
        "implemented": False,
        "message": "포트폴리오 조회가 아직 연동되지 않았습니다.",
        "total_value": None,
        "cash": None,
        "positions": []
    }


@router.get("/trades")
async def get_trades(
    limit: int = 50,
    offset: int = 0,
    api_key: APIKey = Depends(verify_api_key),
    db: Session = Depends(get_db)
):
    """
    거래 내역 조회
    
    **Scopes**: `read:trades`
    
    **Parameters**:
    - `limit`: 조회 개수 (기본 50, 최대 100)
    - `offset`: 오프셋 (페이지네이션)

    ⚠️ 이 엔드포인트는 아직 실제 거래 내역 조회 로직에 연결되지 않았습니다(§178).
    실데이터 연동 전까지는 `implemented: false` 상태를 정직하게 반환합니다.
    """
    if "read:trades" not in api_key.scopes:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    
    # TODO: 거래 내역 조회 실연동 (연동 전까지는 가짜 total 수치를 반환하지 않는다 — §178)
    
    return {
        "implemented": False,
        "message": "거래 내역 조회가 아직 연동되지 않았습니다.",
        "total": 0,
        "trades": []
    }


@router.post("/trades")
async def create_trade(
    trade_data: dict,
    api_key: APIKey = Depends(verify_api_key),
    db: Session = Depends(get_db)
):
    """
    거래 생성 (시스템 트레이딩 API)
    
    **Scopes**: `write:trades`
    
    **Request Body**:
    ```json
    {
      "stock_code": "005930",
      "action": "BUY",
      "quantity": 10,
      "price_type": "market"
    }
    ```

    ⚠️ 이 엔드포인트는 아직 실제 주문 실행 로직에 연결되지 않았습니다(§178).
    실제 주문이 접수된 것처럼 가짜 `trade_id`/`status`를 반환하지 않고, 501로 정직하게 미구현을 알립니다.
    """
    if "write:trades" not in api_key.scopes:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    
    logger.info(f"API 거래 생성 요청 수신(미구현): user_id={api_key.user_id}, data={trade_data}")
    
    raise HTTPException(
        status_code=501,
        detail="거래 생성(주문 실행) API는 아직 구현되지 않았습니다. 실제 주문은 접수되지 않았습니다.",
    )


@router.get("/market/quote/{stock_code}")
async def get_stock_quote(
    stock_code: str,
    api_key: APIKey = Depends(verify_api_key)
):
    """
    실시간 시세 조회
    
    **Scopes**: `read:market`

    ⚠️ 이 엔드포인트는 아직 실시간 시세 조회 로직에 연결되지 않았습니다(§178).
    실데이터 연동 전까지는 `implemented: false` 상태를 정직하게 반환합니다.
    """
    if "read:market" not in api_key.scopes:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    
    # TODO: 실시간 시세 조회 실연동 (연동 전까지는 가짜 시세를 반환하지 않는다 — §178)
    
    return {
        "implemented": False,
        "message": "실시간 시세 조회가 아직 연동되지 않았습니다.",
        "stock_code": stock_code,
        "stock_name": None,
        "current_price": None,
        "change_rate": None,
        "volume": None,
        "timestamp": datetime.now().isoformat()
    }


# ==================== Webhook 시스템 ====================

class Webhook(Base):
    """Webhook"""
    __tablename__ = "webhooks"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)
    
    url = Column(String(500), nullable=False)
    secret = Column(String(64), nullable=False)  # 서명 검증용
    
    events = Column(JSON, nullable=False)  # ["trade.created", "trade.executed", "alert.triggered"]
    
    is_active = Column(Boolean, default=True)
    total_deliveries = Column(Integer, default=0)
    last_success_at = Column(DateTime, nullable=True)
    last_failure_at = Column(DateTime, nullable=True)
    
    created_at = Column(DateTime, default=datetime.now)


@router.post("/webhooks")
async def create_webhook(
    webhook_data: dict,
    api_key: APIKey = Depends(verify_api_key),
    db: Session = Depends(get_db)
):
    """
    Webhook 생성
    
    **Request**:
    ```json
    {
      "url": "https://example.com/webhook",
      "events": ["trade.created", "trade.executed"]
    }
    ```
    
    **Response**:
    ```json
    {
      "id": 1,
      "secret": "whsec_abc123...",
      "message": "Webhook created successfully"
    }
    ```
    """
    secret = secrets.token_hex(32)
    
    webhook = Webhook(
        user_id=api_key.user_id,
        url=webhook_data["url"],
        secret=secret,
        events=webhook_data["events"]
    )
    
    db.add(webhook)
    db.commit()
    db.refresh(webhook)
    
    return {
        "id": webhook.id,
        "secret": secret,
        "message": "Webhook created successfully"
    }


# ==================== SDK 예제 코드 ====================

PYTHON_SDK_EXAMPLE = """
# 알파시스템 Python SDK
# pip install alphasystem-sdk

from alphasystem import Client

client = Client(api_key="your_api_key_here")

# 포트폴리오 조회
portfolio = client.get_portfolio()
print(f"총 자산: {portfolio['total_value']:,}원")

# 매수 주문
trade = client.create_trade(
    stock_code="005930",
    action="BUY",
    quantity=10,
    price_type="market"
)
print(f"주문 ID: {trade['trade_id']}")

# 실시간 시세
quote = client.get_quote("005930")
print(f"삼성전자: {quote['current_price']:,}원 ({quote['change_rate']:+.2f}%)")
"""

JAVASCRIPT_SDK_EXAMPLE = """
// 알파시스템 JavaScript SDK
// npm install alphasystem-sdk

const AlphaSystem = require('alphasystem-sdk');

const client = new AlphaSystem({
  apiKey: 'your_api_key_here'
});

// 포트폴리오 조회
const portfolio = await client.getPortfolio();
console.log(`총 자산: ${portfolio.total_value.toLocaleString()}원`);

// 매수 주문
const trade = await client.createTrade({
  stockCode: '005930',
  action: 'BUY',
  quantity: 10,
  priceType: 'market'
});
console.log(`주문 ID: ${trade.trade_id}`);
"""

@router.get("/docs/sdk")
async def get_sdk_examples():
    """SDK 예제 코드"""
    return {
        "python": PYTHON_SDK_EXAMPLE,
        "javascript": JAVASCRIPT_SDK_EXAMPLE,
        "documentation_url": "https://docs.alphasystem.kr"
    }


# ==================== API 사용량 통계 ====================

class APIUsageLog(Base):
    """API 사용 로그"""
    __tablename__ = "api_usage_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    api_key_id = Column(Integer, nullable=False, index=True)
    
    endpoint = Column(String(200), nullable=False)
    method = Column(String(10), nullable=False)
    status_code = Column(Integer, nullable=False)
    
    response_time_ms = Column(Integer, nullable=False)
    
    created_at = Column(DateTime, default=datetime.now, index=True)


@router.get("/usage")
async def get_api_usage(
    api_key: APIKey = Depends(verify_api_key),
    db: Session = Depends(get_db)
):
    """
    API 사용량 조회
    
    **Response**:
    ```json
    {
      "total_requests": 12500,
      "today_requests": 450,
      "rate_limit": 1000,
      "remaining": 550,
      "reset_at": "2026-05-26T00:00:00"
    }
    ```
    """
    # 실사용량: APIUsageLog 실데이터 집계 (§178 — 지어낸 수치 반환 금지)
    today_start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    today_requests = (
        db.query(APIUsageLog)
        .filter(APIUsageLog.api_key_id == api_key.id, APIUsageLog.created_at >= today_start)
        .count()
    )
    remaining = max(0, api_key.rate_limit - today_requests)
    reset_at = today_start + timedelta(days=1)

    return {
        "total_requests": api_key.total_requests,
        "today_requests": today_requests,
        "rate_limit": api_key.rate_limit,
        "remaining": remaining,
        "reset_at": reset_at.isoformat()
    }
