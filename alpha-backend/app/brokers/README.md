# 증권사 API 연동 레이어

한국투자증권 REST API를 통합한 증권사 API 추상화 레이어입니다.

## 📋 목차

- [기능](#기능)
- [구조](#구조)
- [설치](#설치)
- [사용법](#사용법)
- [테스트](#테스트)
- [API 문서](#api-문서)
- [에러 핸들링](#에러-핸들링)
- [확장 가능성](#확장-가능성)

---

## ✨ 기능

### 구현된 기능

- ✅ **OAuth 2.0 인증** - 자동 토큰 발급 및 갱신
- ✅ **실시간 시세 조회** - 주식 현재가, 등락률, 거래량 등
- ✅ **주문 실행** - 매수/매도, 시장가/지정가
- ✅ **주문 취소** - 미체결 주문 취소
- ✅ **잔고 조회** - 현금 잔고, 보유 종목, 평가손익
- ✅ **주문 내역 조회** - 일별 주문 내역
- ✅ **체결 내역 조회** - 일별 체결 내역
- ✅ **모의투자 / 실전투자 모드** - 안전한 테스트 환경
- ✅ **에러 핸들링** - 자동 재시도 및 상세 에러 정보
- ✅ **DB 암호화 저장** - 사용자별 API 키 안전 보관

---

## 🏗️ 구조

```
app/brokers/
├── __init__.py              # 패키지 진입점
├── base.py                  # 추상 인터페이스 (BaseBroker)
├── koreainvestment.py       # 한국투자증권 구현체
├── example_usage.py         # FastAPI 통합 예제
└── README.md               # 이 문서

app/models/
└── broker_credential.py    # 증권사 인증 정보 DB 모델

test_broker_kis.py          # 통합 테스트 스크립트
```

### 클래스 다이어그램

```
BaseBroker (추상 클래스)
    ├── authenticate()
    ├── get_current_price()
    ├── place_order()
    ├── cancel_order()
    ├── get_balance()
    ├── get_orders()
    └── get_executions()
        ↑
        │ (상속)
        │
KoreaInvestmentBroker
    └── 한국투자증권 REST API 구현
```

---

## 📦 설치

### 1. 의존성 설치

이미 `requirements.txt`에 포함된 패키지:
- `httpx` - 비동기 HTTP 클라이언트
- `cryptography` - 암호화 (API 키 보안)

추가 설치 필요 없음 ✅

### 2. 환경 변수 설정

`.env` 파일에 추가:

```bash
# 증권사 API 암호화 키 (32자 이상 권장)
BROKER_ENCRYPT_KEY=your-secure-encryption-key-here

# 테스트용 (선택)
KIS_APP_KEY=your_korea_investment_app_key
KIS_APP_SECRET=your_korea_investment_app_secret
KIS_ACCOUNT_NO=12345678-01
```

---

## 🚀 사용법

### 기본 사용법

```python
from app.brokers.koreainvestment import KoreaInvestmentBroker
from app.brokers.base import OrderSide, OrderType, TradingMode

# 1. Broker 인스턴스 생성
broker = KoreaInvestmentBroker(
    app_key="YOUR_APP_KEY",
    app_secret="YOUR_APP_SECRET",
    account_no="12345678-01",
    trading_mode=TradingMode.PAPER,  # 모의투자
)

# 2. 인증 (자동으로 처리되지만 명시적으로 호출 가능)
await broker.authenticate()

# 3. 실시간 시세 조회 (삼성전자)
price = await broker.get_current_price("005930")
print(f"현재가: {price['price']:,}원")

# 4. 매수 주문 (시장가)
order = await broker.place_order(
    symbol="005930",
    side=OrderSide.BUY,
    quantity=1,
    order_type=OrderType.MARKET,
)
print(f"주문번호: {order['order_id']}")

# 5. 잔고 조회
balance = await broker.get_balance()
print(f"현금: {balance['cash']:,}원")
print(f"보유 종목: {len(balance['positions'])}개")

# 6. 매도 주문 (지정가)
order = await broker.place_order(
    symbol="005930",
    side=OrderSide.SELL,
    quantity=1,
    order_type=OrderType.LIMIT,
    price=70000,  # 지정가
)
```

### FastAPI 통합

`app/brokers/example_usage.py` 참고:

```python
from app.brokers.example_usage import create_broker_instance, save_broker_credentials

# 1. 사용자 인증 정보 저장
await save_broker_credentials(
    db=db,
    user_id=current_user.id,
    app_key="YOUR_APP_KEY",
    app_secret="YOUR_APP_SECRET",
    account_no="12345678-01",
    trading_mode="paper",
)

# 2. Broker 인스턴스 생성
broker = await create_broker_instance(db, user_id=current_user.id)

# 3. API 사용
if broker:
    price = await broker.get_current_price("005930")
```

---

## 🧪 테스트

### 통합 테스트 실행

```bash
# 환경 변수 설정 (또는 .env 파일 사용)
export KIS_APP_KEY="your_app_key"
export KIS_APP_SECRET="your_app_secret"
export KIS_ACCOUNT_NO="12345678-01"

# 테스트 실행
python test_broker_kis.py
```

### 테스트 시나리오

1. ✅ OAuth 2.0 인증
2. ✅ 삼성전자 시세 조회
3. ✅ 매수 전 잔고 조회
4. ✅ 삼성전자 1주 매수 (시장가)
5. ✅ 매수 후 잔고 조회
6. ✅ 주문 내역 조회
7. ✅ 체결 내역 조회
8. ✅ 보유 수량 전량 매도 (시장가)
9. ✅ 최종 잔고 조회

**예상 출력:**

```
================================================================================
한국투자증권 REST API 통합 테스트
================================================================================

📌 계좌번호: 12345678-01
📌 거래모드: 모의투자 (PAPER)

[1] 인증 (OAuth 2.0 토큰 발급)
--------------------------------------------------------------------------------
✅ 인증 성공!
   토큰: eyJ0eXAiOiJKV1QiLCJh...
   만료: 2026-05-26 14:05:30

[2] 실시간 시세 조회 (삼성전자 005930)
--------------------------------------------------------------------------------
✅ 시세 조회 성공!
   종목: 005930
   현재가: 71,200원
   전일대비: +800원 (+1.14%)
   거래량: 15,234,567주
   고가: 71,500원
   저가: 70,800원

...
```

---

## 📖 API 문서

### BaseBroker (추상 인터페이스)

모든 증권사 구현체가 준수해야 할 표준 메서드:

#### `authenticate() -> str`

OAuth 인증을 수행하고 액세스 토큰을 반환합니다.

**Returns:**
- `str`: 액세스 토큰

**Raises:**
- `BrokerAuthError`: 인증 실패 시

---

#### `get_current_price(symbol: str) -> Dict`

실시간 현재가를 조회합니다.

**Parameters:**
- `symbol` (str): 종목코드 (예: "005930")

**Returns:**
```python
{
    "symbol": "005930",
    "price": 71200.0,
    "change": 800.0,
    "change_rate": 1.14,
    "volume": 15234567,
    "high": 71500.0,
    "low": 70800.0,
    "open": 71000.0,
    "timestamp": datetime(2026, 5, 25, 14, 5, 30)
}
```

**Raises:**
- `BrokerAPIError`: API 호출 실패 시

---

#### `place_order(...) -> Dict`

주식 주문을 실행합니다.

**Parameters:**
- `symbol` (str): 종목코드
- `side` (OrderSide): 매수/매도 (`OrderSide.BUY` / `OrderSide.SELL`)
- `quantity` (int): 수량
- `order_type` (OrderType): 주문 유형 (`OrderType.MARKET` / `OrderType.LIMIT`)
- `price` (float, optional): 주문가격 (지정가 주문 시 필수)

**Returns:**
```python
{
    "order_id": "0123456789",
    "symbol": "005930",
    "side": "buy",
    "quantity": 1,
    "price": 71200.0,
    "order_type": "market",
    "status": "pending",
    "message": "주문이 접수되었습니다",
    "timestamp": datetime(2026, 5, 25, 14, 5, 30)
}
```

**Raises:**
- `BrokerAPIError`: 주문 실패 시

---

#### `cancel_order(order_id: str, symbol: str) -> Dict`

주문을 취소합니다.

**Parameters:**
- `order_id` (str): 주문번호
- `symbol` (str): 종목코드

**Returns:**
```python
{
    "order_id": "0123456789",
    "status": "cancelled",
    "message": "주문이 취소되었습니다",
    "timestamp": datetime(2026, 5, 25, 14, 5, 30)
}
```

**Raises:**
- `BrokerAPIError`: 취소 실패 시

---

#### `get_balance() -> Dict`

계좌 잔고를 조회합니다.

**Returns:**
```python
{
    "cash": 1000000.0,
    "total_asset": 1500000.0,
    "total_equity": 500000.0,
    "profit_loss": 50000.0,
    "profit_loss_rate": 10.0,
    "positions": [
        {
            "symbol": "005930",
            "name": "삼성전자",
            "quantity": 10,
            "avg_price": 70000.0,
            "current_price": 71200.0,
            "profit_loss": 12000.0,
            "profit_loss_rate": 1.71
        }
    ],
    "timestamp": datetime(2026, 5, 25, 14, 5, 30)
}
```

**Raises:**
- `BrokerAPIError`: 조회 실패 시

---

#### `get_orders(...) -> List[Dict]`

주문 내역을 조회합니다.

**Parameters:**
- `symbol` (str, optional): 종목코드 (None이면 전체)
- `start_date` (datetime, optional): 조회 시작일
- `end_date` (datetime, optional): 조회 종료일

**Returns:**
```python
[
    {
        "order_id": "0123456789",
        "symbol": "005930",
        "name": "삼성전자",
        "side": "buy",
        "quantity": 10,
        "price": 71000.0,
        "executed_quantity": 10,
        "executed_amount": 710000.0,
        "status": "체결",
        "timestamp": datetime(2026, 5, 25, 9, 30, 0)
    }
]
```

**Raises:**
- `BrokerAPIError`: 조회 실패 시

---

#### `get_executions(...) -> List[Dict]`

체결 내역을 조회합니다.

**Parameters:**
- `symbol` (str, optional): 종목코드 (None이면 전체)
- `start_date` (datetime, optional): 조회 시작일
- `end_date` (datetime, optional): 조회 종료일

**Returns:**
```python
[
    {
        "execution_id": "0123456789",
        "order_id": "0123456789",
        "symbol": "005930",
        "side": "buy",
        "quantity": 10,
        "price": 71000.0,
        "amount": 710000.0,
        "fee": 0.0,
        "timestamp": datetime(2026, 5, 25, 9, 30, 0)
    }
]
```

**Raises:**
- `BrokerAPIError`: 조회 실패 시

---

## 🛡️ 에러 핸들링

### 에러 클래스 계층

```
BrokerError (기본 에러)
├── BrokerAuthError (인증 실패)
└── BrokerAPIError (API 호출 실패)
```

### 자동 재시도 로직

- **기본 재시도 횟수**: 3회 (`max_retries`)
- **재시도 조건**: HTTP 에러 발생 시
- **재인증**: 재시도 전 토큰 자동 갱신

### 에러 처리 예제

```python
from app.brokers.base import BrokerError, BrokerAuthError, BrokerAPIError

try:
    price = await broker.get_current_price("005930")
except BrokerAuthError as e:
    print(f"인증 실패: {e}")
    # 재인증 필요
except BrokerAPIError as e:
    print(f"API 에러: {e}")
    print(f"에러 코드: {e.code}")
    print(f"응답: {e.raw_response}")
except BrokerError as e:
    print(f"기타 에러: {e}")
```

---

## 🔧 확장 가능성

### 다른 증권사 추가 방법

1. **`base.py`의 `BaseBroker` 상속**
2. **모든 추상 메서드 구현**
3. **`__init__.py`에 등록**

**예제: 키움증권 추가**

```python
# app/brokers/kiwoom.py
from .base import BaseBroker, OrderSide, OrderType, TradingMode

class KiwoomBroker(BaseBroker):
    async def authenticate(self) -> str:
        # 키움증권 인증 로직
        pass
    
    async def get_current_price(self, symbol: str) -> Dict[str, Any]:
        # 키움증권 시세 조회 로직
        pass
    
    # ... 나머지 메서드 구현
```

```python
# app/brokers/__init__.py
from .kiwoom import KiwoomBroker

__all__ = [
    # ...
    "KiwoomBroker",
]
```

---

## 📝 참고 자료

- [한국투자증권 OpenAPI 포털](https://apiportal.koreainvestment.com)
- [한국투자증권 API 문서](https://apiportal.koreainvestment.com/apiservice)
- [한국투자증권 모의투자 신청](https://apiportal.koreainvestment.com/virtual)

---

## 🔒 보안 주의사항

1. **API 키 보안**
   - 절대 코드에 하드코딩하지 마세요
   - 환경 변수 또는 암호화된 DB에 저장
   - `.env` 파일은 `.gitignore`에 포함

2. **암호화**
   - `BrokerCredential` 모델의 `encrypt/decrypt` 메서드 사용
   - `BROKER_ENCRYPT_KEY`는 32자 이상의 강력한 키 사용

3. **모의투자 우선**
   - 실전투자 전 반드시 모의투자로 충분히 테스트
   - `TradingMode.PAPER` → `TradingMode.REAL` 순서로 진행

4. **API 호출 제한**
   - 한국투자증권 API는 초당 호출 제한이 있습니다
   - 과도한 호출 시 일시적으로 차단될 수 있습니다

---

## 🐛 트러블슈팅

### 1. 인증 실패 (`BrokerAuthError`)

**증상:**
```
BrokerAuthError: HTTP 401: Unauthorized
```

**해결:**
- API 키, 시크릿이 올바른지 확인
- 모의투자/실전투자 모드가 올바른지 확인
- 한국투자증권 포털에서 API 신청 상태 확인

---

### 2. 주문 실패 (`BrokerAPIError`)

**증상:**
```
BrokerAPIError: API Error [40020000]: 주문가능수량 부족
```

**해결:**
- 계좌 잔고 확인 (`get_balance()`)
- 모의투자 계좌에 충분한 금액이 있는지 확인
- 주문 수량, 가격이 올바른지 확인

---

### 3. 토큰 만료

**증상:**
```
BrokerAPIError: API Error [40310000]: 토큰이 만료되었습니다
```

**해결:**
- 자동으로 재인증됩니다 (`_ensure_authenticated()`)
- 수동 재인증: `await broker.authenticate()`

---

## 📞 문의

구현 관련 문의:
- GitHub Issue: [프로젝트 저장소]
- Email: [개발자 이메일]

---

**Last Updated**: 2026-05-25  
**Version**: 1.0.0
