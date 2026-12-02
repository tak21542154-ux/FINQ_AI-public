# 한국투자증권 Broker 구현 테스트 리포트

**날짜**: 2026-05-25  
**테스트 대상**: `app/brokers/koreainvestment.py`  
**테스트 스크립트**: `test_broker_kis_structure.py`, `test_broker_kis.py`

---

## ✅ 테스트 결과 요약

### 1. 구조 검증 (완료)

| 항목 | 상태 | 비고 |
|------|------|------|
| 클래스 초기화 | ✅ 통과 | `KoreaInvestmentBroker` 인스턴스 생성 성공 |
| 필수 메서드 존재 | ✅ 통과 | 7개 메서드 모두 구현됨 |
| 메서드 시그니처 | ✅ 통과 | 타입 힌팅 적절히 적용 |
| API 상수 | ✅ 통과 | URL, PATH, TR_ID 모두 정의됨 |
| Enum 타입 | ✅ 통과 | OrderSide, OrderType, TradingMode |
| 예외 처리 | ✅ 통과 | BrokerError 클래스 정의 |

---

## 📋 구현 상세

### 클래스 초기화

```python
broker = KoreaInvestmentBroker(
    app_key="DUMMY_APP_KEY",
    app_secret="DUMMY_APP_SECRET",
    account_no="12345678-01",
    trading_mode=TradingMode.PAPER,
)
```

**확인된 속성**:
- ✅ `app_key`: 앱 키 저장
- ✅ `account_no`: 계좌번호 (8자리-2자리 형식)
- ✅ `trading_mode`: 거래 모드 (paper/real)
- ✅ `base_url`: 모의투자/실전투자 URL 자동 설정
- ✅ `cano`: 계좌번호 앞 8자리 (종합계좌번호)
- ✅ `acnt_prdt_cd`: 계좌번호 뒤 2자리 (계좌상품코드)

### 필수 메서드

#### 1. `authenticate() -> str`
- OAuth 2.0 토큰 발급
- 반환: Access Token (문자열)

#### 2. `get_current_price(symbol: str) -> Dict[str, Any]`
- 실시간 시세 조회
- 파라미터:
  - `symbol`: 종목코드 (예: "005930" - 삼성전자)
- 반환: 시세 정보 딕셔너리
  ```python
  {
      'price': int,           # 현재가
      'change': int,          # 전일대비
      'change_rate': float,   # 등락률
      'volume': int,          # 거래량
      'high': int,            # 고가
      'low': int,             # 저가
  }
  ```

#### 3. `place_order(...) -> Dict[str, Any]`
- 주식 주문 (매수/매도)
- 파라미터:
  - `symbol`: 종목코드
  - `side`: OrderSide (BUY / SELL)
  - `quantity`: 주문 수량
  - `order_type`: OrderType (MARKET / LIMIT, 기본값: MARKET)
  - `price`: 지정가 (limit 주문 시 필수)
- 반환: 주문 결과 딕셔너리
  ```python
  {
      'order_id': str,      # 주문번호
      'symbol': str,        # 종목코드
      'quantity': int,      # 주문 수량
      'order_type': str,    # 주문 유형
      'side': str,          # 매수/매도
      'status': str,        # 주문 상태
      'message': str,       # 메시지
  }
  ```

#### 4. `cancel_order(order_id: str, symbol: str, quantity: int = 0) -> Dict[str, Any]`
- 주문 취소/정정
- 파라미터:
  - `order_id`: 주문번호
  - `symbol`: 종목코드
  - `quantity`: 취소/정정 수량 (0 = 전량 취소)

#### 5. `get_balance() -> Dict[str, Any]`
- 잔고 조회
- 반환: 잔고 정보 딕셔너리
  ```python
  {
      'cash': float,                # 현금 잔고
      'total_asset': float,         # 총 자산
      'positions': [                # 보유 종목 리스트
          {
              'symbol': str,        # 종목코드
              'name': str,          # 종목명
              'quantity': int,      # 보유 수량
              'avg_price': float,   # 평균 매입가
              'current_price': float,  # 현재가
              'profit_loss': float,    # 평가손익
              'profit_loss_rate': float,  # 수익률
          }
      ]
  }
  ```

#### 6. `get_orders(...) -> List[Dict[str, Any]]`
- 주문 내역 조회
- 파라미터:
  - `symbol`: 종목코드 (선택, 없으면 전체 조회)
  - `start_date`: 조회 시작일 (선택)
  - `end_date`: 조회 종료일 (선택)
- 반환: 주문 내역 리스트

#### 7. `get_executions(...) -> List[Dict[str, Any]]`
- 체결 내역 조회
- 파라미터:
  - `symbol`: 종목코드 (선택)
  - `start_date`: 조회 시작일 (선택)
  - `end_date`: 조회 종료일 (선택)
- 반환: 체결 내역 리스트

### API 상수

```python
# 엔드포인트
BASE_URL_REAL = "https://openapi.koreainvestment.com:9443"
BASE_URL_PAPER = "https://openapivts.koreainvestment.com:29443"

# API 경로
PATH_CURRENT_PRICE = "/uapi/domestic-stock/v1/quotations/inquire-price"
PATH_ORDER = "/uapi/domestic-stock/v1/trading/order-cash"
PATH_BALANCE = "/uapi/domestic-stock/v1/trading/inquire-balance"
PATH_DAILY_ORDERS = "/uapi/domestic-stock/v1/trading/inquire-daily-ccld"

# 거래 ID (TR_ID)
TR_ID_BUY_ORDER_PAPER = "VTTC0802U"    # 모의 매수
TR_ID_SELL_ORDER_PAPER = "VTTC0801U"   # 모의 매도
TR_ID_BALANCE_PAPER = "VTTC8434R"      # 모의 잔고
```

### Enum 타입

```python
class OrderSide(Enum):
    BUY = "buy"
    SELL = "sell"

class OrderType(Enum):
    MARKET = "market"
    LIMIT = "limit"

class TradingMode(Enum):
    PAPER = "paper"  # 모의투자
    REAL = "real"    # 실전투자
```

---

## 🔒 실제 API 테스트 (보류)

### 필요 환경변수

실제 API 테스트를 위해서는 `.env` 파일에 다음 환경변수 추가 필요:

```bash
KIS_APP_KEY=<한국투자증권 앱 키>
KIS_APP_SECRET=<한국투자증권 앱 시크릿>
KIS_ACCOUNT_NO=<계좌번호 (예: 12345678-01)>
```

### 테스트 시나리오 (`test_broker_kis.py`)

1. **인증 (OAuth 토큰 발급)**
   - OAuth 2.0 방식으로 Access Token 발급
   - 토큰 만료 시간 확인

2. **실시간 시세 조회 (삼성전자)**
   - 종목코드: 005930
   - 확인 항목: 현재가, 전일대비, 등락률, 거래량, 고가, 저가

3. **잔고 조회 (매수 전)**
   - 현금 잔고 확인
   - 총 자산 확인
   - 보유 종목 확인

4. **매수 주문 (삼성전자 1주, 시장가)**
   - 주문 번호 발급 확인
   - 주문 상태 확인

5. **잔고 조회 (매수 후)**
   - 삼성전자 보유 수량 확인
   - 평균 매입가 확인

6. **주문 내역 조회**
   - 오늘 주문 내역 확인
   - 체결 수량 확인

7. **체결 내역 조회**
   - 체결 가격 확인
   - 체결 금액 확인

8. **매도 주문 (보유 수량 전량, 시장가)**
   - 매도 주문 성공 확인

9. **최종 잔고 조회**
   - 삼성전자 수량 0 확인
   - 현금 잔고 변화 확인

---

## 📝 테스트 결과

### 구조 검증 테스트 (✅ 완료)

```bash
$ python test_broker_kis_structure.py

================================================================================
한국투자증권 Broker 구조 검증
================================================================================

[1] 클래스 초기화 검증
--------------------------------------------------------------------------------
✅ 클래스 인스턴스 생성 성공
   - app_key: DUMMY_APP_...
   - account_no: 12345678-01
   - trading_mode: paper
   - base_url: https://openapivts.koreainvestment.com:29443
   - cano: 12345678
   - acnt_prdt_cd: 01

[2] 필수 메서드 존재 확인
--------------------------------------------------------------------------------
✅ authenticate() -> str
✅ get_current_price(symbol: str) -> Dict[str, Any]
✅ place_order(symbol: str, side: app.brokers.base.OrderSide, quantity: int, order_type: app.brokers.base.OrderType = <OrderType.MARKET: 'market'>, price: Optional[float] = None) -> Dict[str, Any]
✅ cancel_order(order_id: str, symbol: str, quantity: int = 0) -> Dict[str, Any]
✅ get_balance() -> Dict[str, Any]
✅ get_orders(symbol: Optional[str] = None, start_date: Optional[datetime.datetime] = None, end_date: Optional[datetime.datetime] = None) -> List[Dict[str, Any]]
✅ get_executions(symbol: Optional[str] = None, start_date: Optional[datetime.datetime] = None, end_date: Optional[datetime.datetime] = None) -> List[Dict[str, Any]]

[3] 메서드 시그니처 검증
--------------------------------------------------------------------------------
✅ authenticate() -> str
   반환 타입: <class 'str'>
✅ get_current_price(symbol: str) -> Dict[str, Any]
   파라미터: ['symbol']
✅ place_order(symbol: str, side: app.brokers.base.OrderSide, quantity: int, order_type: app.brokers.base.OrderType = <OrderType.MARKET: 'market'>, price: Optional[float] = None) -> Dict[str, Any]
   파라미터: ['symbol', 'side', 'quantity', 'order_type', 'price']
✅ get_balance() -> Dict[str, Any]
✅ get_orders(symbol: Optional[str] = None, start_date: Optional[datetime.datetime] = None, end_date: Optional[datetime.datetime] = None) -> List[Dict[str, Any]]
   파라미터: ['symbol', 'start_date', 'end_date']
✅ get_executions(symbol: Optional[str] = None, start_date: Optional[datetime.datetime] = None, end_date: Optional[datetime.datetime] = None) -> List[Dict[str, Any]]
   파라미터: ['symbol', 'start_date', 'end_date']

[4] API 상수 확인
--------------------------------------------------------------------------------
✅ BASE_URL_REAL: https://openapi.koreainvestment.com:9443
✅ BASE_URL_PAPER: https://openapivts.koreainvestment.com:29443
✅ PATH_CURRENT_PRICE: /uapi/domestic-stock/v1/quotations/inquire-price
✅ PATH_ORDER: /uapi/domestic-stock/v1/trading/order-cash
✅ PATH_BALANCE: /uapi/domestic-stock/v1/trading/inquire-balance
✅ TR_ID_BUY_ORDER_PAPER: VTTC0802U
✅ TR_ID_SELL_ORDER_PAPER: VTTC0801U
✅ TR_ID_BALANCE_PAPER: VTTC8434R

[5] Enum 타입 확인
--------------------------------------------------------------------------------
✅ OrderSide: ['buy', 'sell']
✅ OrderType: ['market', 'limit']
✅ TradingMode: ['paper', 'real']

[6] 예외 클래스 확인
--------------------------------------------------------------------------------
✅ BrokerError: 증권사 API 기본 에러

================================================================================
✅ 모든 구조 검증 완료!
================================================================================
```

### 실제 API 테스트 (⏸️ 환경변수 없음으로 보류)

**상태**: 환경변수 미설정으로 실행하지 않음  
**이유**: `.env` 파일에 `KIS_APP_KEY`, `KIS_APP_SECRET`, `KIS_ACCOUNT_NO` 없음

**실행 방법**:
1. 한국투자증권에서 API 앱 키/시크릿 발급
2. `.env` 파일에 환경변수 추가
3. `python test_broker_kis.py` 실행

---

## 🎯 결론

### ✅ 완료된 항목
1. ✅ **Broker 구현 완료**
   - `app/brokers/koreainvestment.py` 구현됨
   - 모든 필수 메서드 구현 확인
   - 타입 힌팅 및 문서화 적절

2. ✅ **구조 검증 완료**
   - 클래스 초기화 정상
   - 메서드 시그니처 검증 완료
   - API 상수 정의 확인
   - Enum 타입 정의 확인

3. ✅ **테스트 스크립트 작성**
   - `test_broker_kis_structure.py`: 구조 검증 (완료)
   - `test_broker_kis.py`: 실제 API 테스트 (보류)

### 📋 다음 단계

1. **환경변수 설정**
   ```bash
   # .env 파일에 추가
   KIS_APP_KEY=<앱 키>
   KIS_APP_SECRET=<앱 시크릿>
   KIS_ACCOUNT_NO=<계좌번호>
   ```

2. **실제 API 테스트 실행**
   ```bash
   python test_broker_kis.py
   ```

3. **통합 테스트**
   - 실제 모의투자 계좌로 전체 플로우 테스트
   - 에러 핸들링 검증
   - 성능 측정

---

## 📚 참고 문서

- **공식 문서**: https://apiportal.koreainvestment.com
- **구현 파일**: `app/brokers/koreainvestment.py`
- **Base 클래스**: `app/brokers/base.py`
- **테스트 스크립트**: 
  - `test_broker_kis_structure.py` (구조 검증)
  - `test_broker_kis.py` (실제 API 테스트)

---

**작성일**: 2026-05-25  
**작성자**: Hermes AI Agent
