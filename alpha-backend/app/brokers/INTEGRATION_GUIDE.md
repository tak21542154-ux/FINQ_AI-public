# 한국투자증권 API 통합 가이드

## 🚀 빠른 시작 (5분 완성)

### 1단계: 한국투자증권 API 신청

1. [한국투자증권 OpenAPI 포털](https://apiportal.koreainvestment.com) 접속
2. 회원가입 및 로그인
3. **모의투자 신청**
   - 상단 메뉴 > 모의투자 신청
   - 앱 키 (App Key) 및 앱 시크릿 (App Secret) 발급
4. **계좌번호 확인**
   - 모의투자 계좌번호: `50123456-01` 형식

### 2단계: 환경 변수 설정

`.env` 파일에 추가:

```bash
# 증권사 API 암호화 키
BROKER_ENCRYPT_KEY=your-32-char-encryption-key-here

# 한국투자증권 API (테스트용)
KIS_APP_KEY=PSxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
KIS_APP_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
KIS_ACCOUNT_NO=50123456-01
```

### 3단계: DB 마이그레이션

```bash
cd /home/kai4989/.openclaw/workspace/alpha_system/alpha-backend

# 새로운 컬럼 추가
python scripts/migrate_broker_credentials.py
```

### 4단계: 테스트 실행

```bash
# 통합 테스트 실행
python test_broker_kis.py
```

**기대 결과:**

```
================================================================================
한국투자증권 REST API 통합 테스트
================================================================================

📌 계좌번호: 50123456-01
📌 거래모드: 모의투자 (PAPER)

[1] 인증 (OAuth 2.0 토큰 발급)
--------------------------------------------------------------------------------
✅ 인증 성공!
   토큰: eyJ0eXAiOiJKV1QiLCJh...

[2] 실시간 시세 조회 (삼성전자 005930)
--------------------------------------------------------------------------------
✅ 시세 조회 성공!
   종목: 005930
   현재가: 71,200원
   ...
```

---

## 📚 FastAPI 통합

### 1. 라우터 등록

`main.py` 또는 `app/api/__init__.py`에 추가:

```python
from app.api import broker_router

app.include_router(broker_router.router)
```

### 2. API 라우터 생성

`app/api/broker_router.py` 생성:

```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.core.auth import get_current_user
from app.brokers.example_usage import create_broker_instance, save_broker_credentials
from app.brokers.base import BrokerError, OrderSide, OrderType

router = APIRouter(prefix="/api/broker", tags=["Broker"])


@router.post("/credentials")
async def register_broker_credentials(
    app_key: str,
    app_secret: str,
    account_no: str,
    trading_mode: str = "paper",
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """증권사 API 인증 정보 등록"""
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
    """실시간 주식 시세 조회"""
    broker = await create_broker_instance(db, current_user.id)
    
    if not broker:
        raise HTTPException(status_code=400, detail="증권사 인증 정보가 없습니다")
    
    try:
        price_info = await broker.get_current_price(symbol)
        return price_info
    except BrokerError as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/balance")
async def get_balance(
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """잔고 조회"""
    broker = await create_broker_instance(db, current_user.id)
    
    if not broker:
        raise HTTPException(status_code=400, detail="증권사 인증 정보가 없습니다")
    
    try:
        balance = await broker.get_balance()
        return balance
    except BrokerError as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/order")
async def place_order(
    symbol: str,
    side: str,  # "buy" or "sell"
    quantity: int,
    order_type: str = "market",
    price: float = None,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """주식 주문"""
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
```

### 3. API 테스트

```bash
# 서버 실행
uvicorn main:app --reload

# API 테스트 (curl)
curl -X POST "http://localhost:8000/api/broker/credentials" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "app_key": "PSxxxxxx...",
    "app_secret": "xxxxxxxx...",
    "account_no": "50123456-01",
    "trading_mode": "paper"
  }'

curl -X GET "http://localhost:8000/api/broker/price/005930" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"

curl -X GET "http://localhost:8000/api/broker/balance" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"

curl -X POST "http://localhost:8000/api/broker/order" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "symbol": "005930",
    "side": "buy",
    "quantity": 1,
    "order_type": "market"
  }'
```

---

## 🔧 프로젝트별 커스터마이징

### 자동매매 봇 통합

```python
# app/services/trading_bot.py
from app.brokers.example_usage import create_broker_instance
from app.brokers.base import OrderSide, OrderType

async def execute_trade_signal(
    db: Session,
    user_id: int,
    symbol: str,
    signal: str,  # "buy" or "sell"
    quantity: int,
):
    """트레이딩 시그널을 실제 주문으로 실행"""
    broker = await create_broker_instance(db, user_id)
    
    if not broker:
        raise ValueError("증권사 인증 정보 없음")
    
    side = OrderSide.BUY if signal == "buy" else OrderSide.SELL
    
    order = await broker.place_order(
        symbol=symbol,
        side=side,
        quantity=quantity,
        order_type=OrderType.MARKET,
    )
    
    return order
```

### 실시간 시세 모니터링

```python
# app/services/price_monitor.py
import asyncio
from app.brokers.example_usage import create_broker_instance

async def monitor_price(
    db: Session,
    user_id: int,
    symbol: str,
    interval: int = 5,  # 5초마다
):
    """실시간 시세 모니터링"""
    broker = await create_broker_instance(db, user_id)
    
    while True:
        try:
            price_info = await broker.get_current_price(symbol)
            print(f"{symbol}: {price_info['price']:,}원 "
                  f"({price_info['change_rate']:+.2f}%)")
            
            # 알림 로직, DB 저장 등
            
        except Exception as e:
            print(f"시세 조회 에러: {e}")
        
        await asyncio.sleep(interval)
```

---

## 📊 주요 종목 코드

| 종목명 | 코드 |
|--------|------|
| 삼성전자 | 005930 |
| SK하이닉스 | 000660 |
| NAVER | 035420 |
| 카카오 | 035720 |
| LG에너지솔루션 | 373220 |
| 현대차 | 005380 |
| 삼성바이오로직스 | 207940 |
| 기아 | 000270 |
| 셀트리온 | 068270 |
| POSCO홀딩스 | 005490 |

---

## 🛠️ 트러블슈팅

### 문제 1: "증권사 인증 정보가 없습니다"

**원인:**
- DB에 인증 정보가 저장되지 않음
- `is_active=False`로 설정됨

**해결:**
```python
# 인증 정보 재등록
await save_broker_credentials(...)

# 또는 DB에서 직접 확인
SELECT * FROM broker_credentials WHERE user_id=1;
```

---

### 문제 2: "HTTP 429: Too Many Requests"

**원인:**
- API 호출 제한 초과 (초당 20건)

**해결:**
- 호출 간격 조절 (`await asyncio.sleep(0.1)`)
- 캐싱 적용 (시세는 1초마다만 갱신)

---

### 문제 3: 모의투자 계좌 잔고 부족

**원인:**
- 모의투자 계좌 초기 금액 소진

**해결:**
1. 한국투자증권 포털 로그인
2. 모의투자 > 계좌 관리
3. 계좌 초기화 (100,000,000원으로 리셋)

---

## 📞 지원

- **한국투자증권 고객센터**: 1544-5000
- **API 기술 지원**: [apiportal@koreainvestment.com](mailto:apiportal@koreainvestment.com)
- **OpenAPI 포털**: https://apiportal.koreainvestment.com

---

**작성일**: 2026-05-25  
**버전**: 1.0.0
