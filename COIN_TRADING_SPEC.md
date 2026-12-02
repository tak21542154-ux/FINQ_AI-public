# 코인 자동매매 통합 스펙 v1.0
> 작성: 2026-03-25  
> 목표: 주식 + 코인을 하나의 알파시스템 프로그램에서 통합 운영

---

## 📊 현재 어댑터 구현 현황

| 어댑터 | 파일 | 상태 |
|--------|------|------|
| 공통 인터페이스 | `alpha-backend/app/adapters/crypto_base.py` | ✅ 완료 |
| 업비트 | `alpha-backend/app/adapters/upbit_adapter.py` | ✅ 완료 |
| 빗썸 | `alpha-backend/app/adapters/bithumb_adapter.py` | ✅ 완료 |

### 구현된 기능
- **CryptoExchangeAdapter** (ABC) — 공통 인터페이스
  - `connect()` / `disconnect()`
  - `get_ticker()` / `get_orderbook()`
  - `get_balance()`
  - `buy_market()` / `buy_limit()` / `sell_market()` / `sell_limit()`
  - `cancel_order()` / `get_open_orders()`
  - `subscribe_ticker()` — WebSocket 실시간 시세
- **업비트**: JWT 인증, REST + WebSocket 완전 구현
- **빗썸**: HMAC-SHA512 인증, REST + WebSocket 완전 구현

---

## 🎯 코인 자동매매 전략

### 1. 그리드 전략 (Grid Trading)
> 일정 간격으로 분할매수/분할매도 — 횡보장에 최적

**동작 방식:**
- 기준가 대비 ±1%, ±2%, ±3% 에 분할 주문 설정
- 매도 체결 → 동일 간격 아래에 다시 매수 주문
- 매수 체결 → 동일 간격 위에 다시 매도 주문
- 무한 루프로 스프레드 수익 확보

**파라미터:**
```json
{
  "strategy": "grid",
  "market": "KRW-BTC",
  "exchange": "upbit",
  "grid_count": 10,
  "grid_interval_pct": 1.0,
  "per_grid_amount_krw": 100000,
  "total_invest_krw": 1000000,
  "price_upper": 100000000,
  "price_lower": 80000000
}
```

---

### 2. DCA 전략 (Dollar Cost Averaging)
> 매일/매주 정해진 금액 자동매수 — 장기 적립식 투자

**동작 방식:**
- 설정한 주기(매일/매주/매월)에 정해진 금액 시장가 매수
- 가격 무관 — 평균 단가 분산 효과
- 하락장에서 더 많이 매수, 상승장에서 더 적게 매수

**파라미터:**
```json
{
  "strategy": "dca",
  "market": "KRW-BTC",
  "exchange": "upbit",
  "interval": "daily",
  "buy_time": "09:00",
  "amount_krw": 50000,
  "start_date": "2026-04-01",
  "end_date": null
}
```

---

### 3. 변동성 돌파 전략 (Volatility Breakout)
> 전일 변동폭 × 0.5 돌파 시 매수 — 래리 윌리엄스 공식

**동작 방식:**
```
목표가 = 전일 종가 + (전일 고가 - 전일 저가) × 0.5
```
- 매일 09:00 전일 변동폭 계산
- 현재가가 목표가 돌파 시 시장가 매수
- 당일 종가(23:59) 또는 목표수익률 달성 시 매도

**파라미터:**
```json
{
  "strategy": "volatility_breakout",
  "market": "KRW-BTC",
  "exchange": "upbit",
  "k_value": 0.5,
  "invest_ratio": 0.3,
  "take_profit_pct": 3.0,
  "stop_loss_pct": 2.0,
  "sell_at_close": true
}
```

---

### 4. 모멘텀 전략 (RSI/MACD 기반)
> 기술적 지표 기반 추세 추종 — 추세장에 최적

**동작 방식:**
- **RSI**: RSI < 30 과매도 → 매수, RSI > 70 과매수 → 매도
- **MACD**: MACD선이 시그널선 상향돌파 → 매수, 하향돌파 → 매도
- 두 지표 동시 충족 시 매수/매도 신호 발생

**파라미터:**
```json
{
  "strategy": "momentum",
  "market": "KRW-ETH",
  "exchange": "bithumb",
  "rsi_period": 14,
  "rsi_oversold": 30,
  "rsi_overbought": 70,
  "macd_fast": 12,
  "macd_slow": 26,
  "macd_signal": 9,
  "candle_interval": "1h",
  "invest_ratio": 0.2
}
```

---

## 🔌 API 레퍼런스

### 업비트 API
- **REST Base**: `https://api.upbit.com`
- **WebSocket**: `wss://api.upbit.com/websocket/v1`

| 엔드포인트 | 설명 |
|-----------|------|
| `GET /v1/ticker?markets=KRW-BTC` | 현재가 |
| `GET /v1/orderbook?markets=KRW-BTC` | 호가창 |
| `GET /v1/accounts` | 잔고 조회 (인증) |
| `POST /v1/orders` | 주문 (인증) |
| `DELETE /v1/order` | 주문 취소 (인증) |
| `GET /v1/orders?state=wait` | 미체결 주문 (인증) |
| `GET /v1/candles/minutes/{unit}` | 분봉 데이터 |
| `GET /v1/candles/days` | 일봉 데이터 |

**WebSocket 구독 예시:**
```json
[
  {"ticket": "unique-ticket-id"},
  {"type": "ticker", "codes": ["KRW-BTC", "KRW-ETH"]}
]
```

### 빗썸 API
- **REST Base**: `https://api.bithumb.com`
- **WebSocket**: `wss://pubwss.bithumb.com/pub/ws`

| 엔드포인트 | 설명 |
|-----------|------|
| `GET /public/ticker/{coin}_{currency}` | 현재가 |
| `GET /public/orderbook/{coin}_{currency}` | 호가창 |
| `POST /info/balance` | 잔고 조회 (인증) |
| `POST /trade/place` | 주문 (인증) |
| `POST /trade/cancel` | 주문 취소 (인증) |
| `POST /info/orders` | 미체결 주문 (인증) |
| `GET /public/candlestick/{coin}_{currency}/{interval}` | 캔들 데이터 |

**WebSocket 구독 예시:**
```json
{
  "type": "ticker",
  "symbols": ["BTC_KRW", "ETH_KRW"],
  "tickTypes": ["24H"]
}
```

---

## 🏗️ 통합 구조 설계

### 아키텍처
```
[알파시스템 통합]
  ├─ 주식 자동매매 (기존)
  │   ├─ 증권사 어댑터 (키움/이베스트/NH/DB 등)
  │   ├─ 전략: dgap / 분할매수 / 손절추적 / 모멘텀
  │   └─ StrategyConfigModal → 기본/매수/매도/리스크 탭
  │
  └─ 코인 자동매매 (신규 통합)
      ├─ 거래소 어댑터 (업비트/빗썸)
      ├─ 전략: 그리드 / DCA / 변동성돌파 / 모멘텀
      └─ StrategyConfigModal → "코인" 탭 추가
```

### 백엔드 확장

**1. Strategy 모델 확장 (SQLAlchemy)**
```python
class Strategy(Base):
    __tablename__ = "strategies"
    
    id = Column(Integer, primary_key=True)
    name = Column(String)
    asset_type = Column(String)  # "stock" | "coin" ← 신규
    strategy_type = Column(String)  # "dgap" | "split_buy" | "grid" | "dca" | ...
    exchange = Column(String, nullable=True)  # "upbit" | "bithumb" ← 신규
    market = Column(String, nullable=True)    # "KRW-BTC" ← 신규
    settings = Column(JSON)
    is_active = Column(Boolean, default=False)
```

**2. 코인 전략 라우터 (신규)**
```
POST /api/coin/strategy          — 코인 전략 저장
GET  /api/coin/strategy/{id}     — 전략 조회
PUT  /api/coin/strategy/{id}     — 전략 수정
DELETE /api/coin/strategy/{id}   — 전략 삭제
POST /api/coin/strategy/{id}/run — 전략 실행
POST /api/coin/strategy/{id}/stop— 전략 중지
GET  /api/coin/balance           — 코인 잔고
GET  /api/coin/ticker/{market}   — 현재가
```

**3. API Key 보안 저장**
```python
# 암호화: AES-256-GCM (Fernet)
from cryptography.fernet import Fernet

class ExchangeCredential(Base):
    user_id = Column(Integer, ForeignKey("users.id"))
    exchange = Column(String)   # "upbit" | "bithumb"
    access_key_enc = Column(String)  # 암호화된 API 키
    secret_key_enc = Column(String)  # 암호화된 시크릿
```

### 프론트엔드 확장

**StrategyConfigModal.tsx 코인 탭 추가:**
```
[기본설정] [매수조건] [매도조건] [리스크관리] [코인전략] ← 신규 탭
```

코인 탭 구성:
- 자산 유형: 주식 ↔ 코인 토글
- 거래소 선택: 업비트 / 빗썸
- 코인 선택: BTC / ETH / XRP / SOL / ADA / DOGE ...
- 전략 선택: 그리드 / DCA / 변동성돌파 / 모멘텀
- 전략별 파라미터 동적 렌더링
- API KEY 입력 (암호화 저장)

---

## 📋 지원 코인 목록

| 심볼 | 이름 | 업비트 | 빗썸 | **선물(CCXT)** |
|------|------|--------|------|----------------|
| BTC | 비트코인 | ✅ KRW-BTC | ✅ BTC_KRW | ✅ 탭비트/바이비트/OKX/바이낸스 |
| ETH | 이더리움 | ✅ KRW-ETH | ✅ ETH_KRW | ✅ 탭비트/바이비트/OKX/바이낸스 |
| XRP | 리플 | ✅ KRW-XRP | ✅ XRP_KRW | ✅ 탭비트/바이비트/OKX/바이낸스 |
| SOL | 솔라나 | ✅ KRW-SOL | ✅ SOL_KRW | ✅ 탭비트/바이비트/OKX/바이낸스 |
| ADA | 에이다 | ✅ KRW-ADA | ✅ ADA_KRW | ✅ 탭비트/바이비트/OKX/바이낸스 |
| DOGE | 도지코인 | ✅ KRW-DOGE | ✅ DOGE_KRW | ✅ 탭비트/바이비트/OKX/바이낸스 |
| AVAX | 아발란체 | ✅ KRW-AVAX | ❌ | ✅ 탭비트/바이비트/OKX/바이낸스 |
| DOT | 폴카닷 | ✅ KRW-DOT | ✅ DOT_KRW | ✅ 탭비트/바이비트/OKX/바이낸스 |
| MATIC | 매틱 | ✅ KRW-MATIC | ❌ | ✅ 탭비트/바이비트/OKX/바이낸스 |
| LINK | 체인링크 | ✅ KRW-LINK | ✅ LINK_KRW | ✅ 탭비트/바이비트/OKX/바이낸스 |

> **신규 v6**: ccxt_adapter.py를 통한 4개 거래소 선물 연동 완료 (탭비트 메인, 바이비트, OKX, 바이낸스). `FuturesTrading.tsx` UI에서 레버리지/롱숏/TP/SL/청산가 설정 가능.

---

## 🚀 개발 로드맵

| 단계 | 작업 | 우선순위 |
|------|------|----------|
| 1 | Strategy 모델 asset_type 컬럼 추가 | 🔴 최우선 |
| 2 | 코인 전략 API 라우터 구현 | 🔴 최우선 |
| 3 | StrategyConfigModal 코인 탭 추가 | 🔴 최우선 |
| 4 | 그리드 전략 엔진 구현 | 🟡 1주차 |
| 5 | DCA 전략 엔진 + 스케줄러 | 🟡 1주차 |
| 6 | 변동성 돌파 전략 엔진 | 🟡 2주차 |
| 7 | RSI/MACD 모멘텀 전략 엔진 | 🟡 2주차 |
| 8 | API KEY 암호화 저장 | 🟢 2주차 |
| 9 | 코인 포트폴리오 대시보드 | 🔵 3주차 |
| 10 | 백테스트 (코인 과거 데이터) | 🔵 3주차 |

---

## 💰 차별화 포인트

- **주식 + 코인 통합 ONE-STOP** — 별도 앱 불필요
- **기존 회원 API 재활용** — 추가 로그인 없음
- **실시간 WebSocket** — 지연 없는 체결
- **다중 거래소** — 업비트/빗썸 동시 운용
- **서버 기반 24시간** — PC 꺼도 돌아감
- **모바일 알림** — FCM Push로 체결 즉시 알림
