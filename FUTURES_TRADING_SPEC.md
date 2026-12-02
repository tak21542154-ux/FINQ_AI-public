# 코인선물 거래 통합 스펙 v1.0
> 작성: 2026-03-25  
> 목표: 알파시스템에 코인선물 기능 추가 (CCXT 기반 멀티거래소 지원)

---

## 📊 지원 거래소

### 1. **탭비트 (Tapbit)** — 메인 ⭐
> "The Finest Crypto Derivatives Platform"
- 선물 전문 거래소, 토니 현재 사용 중
- 현물 + 선물 + 무기한(perpetual)
- API: https://openapi.tapbit.com
- 인증: HMAC-SHA256 (api_key + api_secret)
- CCXT ID: `tapbit`

### 2. **바이비트 (Bybit)** — 보조
- 현물 + 선물 + 무기한(perpetual)
- 한국 접속 가능
- API: https://api.bybit.com
- 인증: HMAC-SHA256
- CCXT ID: `bybit`

### 3. **OKX** — 보조
- 현물 + 선물 + 옵션
- API: https://www.okx.com/api/v5
- 인증: HMAC-SHA256 + passphrase
- CCXT ID: `okx`

### 4. **바이낸스 (Binance)** — 보조
- 세계 최대 거래소
- CCXT ID: `binance`

---

## 🔧 CCXT 기반 통합 구조

모든 거래소를 `CCXTAdapter` 하나로 통합 지원:

```python
# alpha-backend/app/adapters/ccxt_adapter.py
import ccxt.async_support as ccxt

class CCXTAdapter(CryptoBase):
    def __init__(self, exchange_id: str, api_key: str, secret: str):
        self.exchange = getattr(ccxt, exchange_id)({
            'apiKey': api_key,
            'secret': secret,
            'enableRateLimit': True,
        })
```

---

## 📈 코인선물 기능 목록

### 포지션 관리
- **롱/숏 포지션 진입** — 방향 선택 후 원클릭 주문
- **레버리지 설정** — 1x ~ 100x (실시간 청산가 재계산)
- **청산가 실시간 계산** — `진입가 × (1 ± 1/레버리지)` 공식
- **마진 모드** — 교차(Cross) / 격리(Isolated) 선택
- **포지션 전체 청산** — close_position()

### 리스크 관리
- **TP/SL 자동 설정** — 주문 시 Take Profit / Stop Loss 동시 설정
- **청산가 경고** — 청산가 ±5% 이내 접근 시 UI 경고
- **⚠️ 고위험 경고 배너** — UI 최상단 필수 표시

### 시장 데이터
- **펀딩비 표시** — 8시간마다 갱신, 양수/음수 색상 구분
- **마크가 / 인덱스가** — 실시간 표시
- **미결제약정 (OI)** — 시장 유동성 지표
- **포지션 현황** — 진입가 / 현재가 / 미실현손익 / 수익률(%)

### 주문 유형
- 시장가 (Market)
- 지정가 (Limit)
- 조건부 (Stop Market / Stop Limit)

---

## 🤖 선물 자동매매 전략

### 1. 추세추종 (EMA Cross)
```
EMA(9) > EMA(21) → 롱 진입
EMA(9) < EMA(21) → 숏 진입
손절: 진입가 ±2%
```

### 2. 그리드 선물 (Neutral Grid)
- 중립 전략 (롱/숏 동시 그리드)
- 횡보장 최적
- 펀딩비 수익 포함 계산

### 3. 펀딩비 차익 (Funding Rate Arbitrage)
- 펀딩비 > 0.1% → 현물 매수 + 선물 숏 (펀딩비 수취)
- 펀딩비 < -0.1% → 현물 매도 + 선물 롱

---

## 💻 청산가 계산식

```
롱 청산가 = 진입가 × (1 - 1/레버리지 + 유지증거금율)
숏 청산가 = 진입가 × (1 + 1/레버리지 - 유지증거금율)
```

유지증거금율: 일반적으로 0.5% (거래소별 상이)

---

## 📁 구현 파일 목록

| 파일 | 상태 |
|------|------|
| `alpha-backend/app/adapters/ccxt_adapter.py` | ✅ |
| `alpha-backend/requirements.railway.txt` (ccxt 추가) | ✅ |
| `alpha-web-trading/src/components/FuturesTrading.tsx` | ✅ |
| `alpha-web-trading/src/components/Portfolio.tsx` (선물 탭) | ✅ |
| `FUTURES_TRADING_SPEC.md` | ✅ |
