"""
증권사 API 사용 예제

FastAPI 서비스에서 증권사 API를 통합하는 방법을 보여줍니다.
"""

from typing import Optional
from sqlalchemy.orm import Session
from app.models.broker_credential import BrokerCredential
from app.brokers.koreainvestment import KoreaInvestmentBroker
from app.brokers.base import BrokerError, TradingMode, OrderSide, OrderType


async def create_broker_instance(
    db: Session,
    user_id: int,
    broker_code: str = "korea_investment",
) -> Optional[KoreaInvestmentBroker]:
    """
    DB에서 사용자 증권사 인증 정보를 조회하여 Broker 인스턴스 생성
    
    Args:
        db: DB 세션
        user_id: 사용자 ID
        broker_code: 증권사 코드 (기본: korea_investment)
        
    Returns:
        KoreaInvestmentBroker 인스턴스 또는 None
        
    Example:
        broker = await create_broker_instance(db, user_id=1)
        if broker:
            price = await broker.get_current_price("005930")
    """
    # DB에서 증권사 인증 정보 조회
    credential = db.query(BrokerCredential).filter(
        BrokerCredential.user_id == user_id,
        BrokerCredential.broker_code == broker_code,
        BrokerCredential.is_active == True,
    ).first()
    
    if not credential:
        return None
    
    # 암호화된 정보 복호화
    app_key = BrokerCredential.decrypt(credential.encrypted_app_key)
    app_secret = BrokerCredential.decrypt(credential.encrypted_app_secret)
    account_no = credential.account_no
    trading_mode = TradingMode.PAPER if credential.trading_mode == "paper" else TradingMode.REAL
    
    if not all([app_key, app_secret, account_no]):
        return None
    
    # Broker 인스턴스 생성
    broker = KoreaInvestmentBroker(
        app_key=app_key,
        app_secret=app_secret,
        account_no=account_no,
        trading_mode=trading_mode,
    )
    
    return broker


async def save_broker_credentials(
    db: Session,
    user_id: int,
    app_key: str,
    app_secret: str,
    account_no: str,
    trading_mode: str = "paper",
    broker_code: str = "korea_investment",
) -> BrokerCredential:
    """
    증권사 인증 정보를 DB에 저장 (암호화)
    
    Args:
        db: DB 세션
        user_id: 사용자 ID
        app_key: API 앱키
        app_secret: API 시크릿
        account_no: 계좌번호
        trading_mode: "paper" 또는 "real"
        broker_code: 증권사 코드
        
    Returns:
        BrokerCredential 인스턴스
        
    Example:
        credential = await save_broker_credentials(
            db=db,
            user_id=1,
            app_key="YOUR_APP_KEY",
            app_secret="YOUR_APP_SECRET",
            account_no="12345678-01",
            trading_mode="paper",
        )
    """
    # 기존 인증 정보 확인
    existing = db.query(BrokerCredential).filter(
        BrokerCredential.user_id == user_id,
        BrokerCredential.broker_code == broker_code,
    ).first()
    
    if existing:
        # 업데이트
        existing.encrypted_app_key = BrokerCredential.encrypt(app_key)
        existing.encrypted_app_secret = BrokerCredential.encrypt(app_secret)
        existing.account_no = account_no
        existing.trading_mode = trading_mode
        existing.is_active = True
        db.commit()
        db.refresh(existing)
        return existing
    else:
        # 새로 생성
        credential = BrokerCredential(
            user_id=user_id,
            broker_code=broker_code,
            account_no=account_no,
            encrypted_app_key=BrokerCredential.encrypt(app_key),
            encrypted_app_secret=BrokerCredential.encrypt(app_secret),
            trading_mode=trading_mode,
            is_active=True,
        )
        db.add(credential)
        db.commit()
        db.refresh(credential)
        return credential


# ============================================================
# FastAPI 라우트 예제
# ============================================================

"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.core.auth import get_current_user

router = APIRouter(prefix="/broker", tags=["Broker"])


@router.post("/credentials")
async def register_broker_credentials(
    app_key: str,
    app_secret: str,
    account_no: str,
    trading_mode: str = "paper",
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    '''증권사 API 인증 정보 등록'''
    credential = await save_broker_credentials(
        db=db,
        user_id=current_user.id,
        app_key=app_key,
        app_secret=app_secret,
        account_no=account_no,
        trading_mode=trading_mode,
    )
    return {"message": "등록 성공", "id": credential.id}


@router.get("/price/{symbol}")
async def get_stock_price(
    symbol: str,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    '''실시간 주식 시세 조회'''
    broker = await create_broker_instance(db, current_user.id)
    
    if not broker:
        raise HTTPException(status_code=400, detail="증권사 인증 정보가 없습니다")
    
    try:
        price_info = await broker.get_current_price(symbol)
        return price_info
    except BrokerError as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/order")
async def place_order(
    symbol: str,
    side: str,  # "buy" or "sell"
    quantity: int,
    order_type: str = "market",  # "market" or "limit"
    price: Optional[float] = None,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    '''주식 주문'''
    broker = await create_broker_instance(db, current_user.id)
    
    if not broker:
        raise HTTPException(status_code=400, detail="증권사 인증 정보가 없습니다")
    
    try:
        order_side = OrderSide.BUY if side.lower() == "buy" else OrderSide.SELL
        order_type_enum = OrderType.MARKET if order_type.lower() == "market" else OrderType.LIMIT
        
        order = await broker.place_order(
            symbol=symbol,
            side=order_side,
            quantity=quantity,
            order_type=order_type_enum,
            price=price,
        )
        return order
    except BrokerError as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/balance")
async def get_balance(
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    '''잔고 조회'''
    broker = await create_broker_instance(db, current_user.id)
    
    if not broker:
        raise HTTPException(status_code=400, detail="증권사 인증 정보가 없습니다")
    
    try:
        balance = await broker.get_balance()
        return balance
    except BrokerError as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/orders")
async def get_orders(
    symbol: Optional[str] = None,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    '''주문 내역 조회'''
    broker = await create_broker_instance(db, current_user.id)
    
    if not broker:
        raise HTTPException(status_code=400, detail="증권사 인증 정보가 없습니다")
    
    try:
        orders = await broker.get_orders(symbol=symbol)
        return {"orders": orders, "total": len(orders)}
    except BrokerError as e:
        raise HTTPException(status_code=500, detail=str(e))
"""
