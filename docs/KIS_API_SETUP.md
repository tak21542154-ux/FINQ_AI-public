# 한국투자증권 KIS REST API 설정 가이드

> 알파시스템 v9.4 — 실 계좌 매매 게이트
> 자본시장법 §6 준수: 실거래는 사용자 사전 동의(ScheduledStrategy) 경로만 허용

## 1. 발급 절차 (모의투자 계좌 — 무료)

1. **https://apiportal.koreainvestment.com/** 접속
2. 회원가입 → 로그인
3. **개인 신청** 메뉴 → "REST API 신청" → **모의투자** 선택
4. 모의계좌 개설 (가상 시드머니 1억원 자동 입금)
5. APP Key + APP Secret 확인 (마이페이지)

소요 시간: ~10분. 비용: 0원.

## 2. 환경변수 설정

`alpha-backend/.env` 또는 배포 환경에 다음을 추가:

```bash
# ── 모의투자 (sandbox) ──
KIS_APP_KEY=PA...XXXXXXXXXXXX           # 발급 받은 APP Key (50자)
KIS_APP_SECRET=YYYYYYYYYY...            # 발급 받은 APP Secret (180자)
KIS_ACCOUNT_NO=50012345-01              # 계좌번호 (8자리 + - + 상품코드 2자리)
KIS_USE_MOCK=true                        # 모의투자 모드 (실 계좌 영향 ✗)
```

설정 후 백엔드 재시작.

## 3. 연결 검증 — 3 단계

### Step 1: 환경 상태 확인
```bash
GET /api/admin/brokers/kis/status
```

응답 예시 (정상):
```json
{
  "configured": true,
  "env": {
    "KIS_APP_KEY": true,
    "KIS_APP_SECRET": true,
    "KIS_ACCOUNT_NO": true,
    "KIS_USE_MOCK": "true"
  },
  "mode": "mock (모의투자)"
}
```

### Step 2: 토큰 발급 + 잔고 조회
```bash
POST /api/admin/brokers/kis/test
```

응답 예시:
```json
{
  "connected": true,
  "mode": "mock",
  "balance": {
    "total_asset": 100000000,
    "available_cash": 100000000,
    "stock_value": 0,
    "total_pnl": 0
  }
}
```

### Step 3: 모의 매수 1주 시뮬
```bash
POST /api/admin/brokers/kis/test-order?code=005930&qty=1
```

응답 예시:
```json
{
  "success": true,
  "order_no": "0000123456",
  "filled_qty": 1,
  "message": "주문 완료"
}
```

## 4. 실전 계좌 전환 (운영 시)

⚠ **실전 전환 전 필수 체크리스트**:
- [ ] 모의투자에서 최소 1주일 이상 검증 완료
- [ ] 알파시스템 ScheduledStrategy 동작 검증 (모의계좌)
- [ ] 손실 한도 + 일일 거래 한도 설정
- [ ] 환경변수 `KIS_USE_MOCK=false`
- [ ] 백엔드 재시작
- [ ] **첫 거래는 소액 (10만원 이내)으로 검증**

```bash
# .env (실전)
KIS_APP_KEY=...                          # 실전 APP Key (별도 발급)
KIS_APP_SECRET=...
KIS_ACCOUNT_NO=계좌번호-상품코드
KIS_USE_MOCK=false                       # ★ 실 계좌
```

## 5. 호출 가능 작업

알파시스템이 KIS REST API 로 수행하는 작업:

| 동작 | TR ID (모의/실전) | 호출 시점 |
|------|------------------|----------|
| OAuth 토큰 발급 | `/oauth2/tokenP` | connect() 시점 (24시간 캐시) |
| 잔고 조회 | VTTC8434R / TTTC8434R | get_balance() |
| 보유 종목 조회 | (output1 파싱) | get_holdings() |
| 매수 주문 | VTTC0802U / TTTC0802U | ScheduledStrategy 진입 |
| 매도 주문 | VTTC0801U / TTTC0801U | ScheduledStrategy 청산 |
| 주문 취소 | VTTC0803U / TTTC0803U | 만료 강제 청산 |
| 시세 조회 | FHKST01010100 | 실시간 시세 (Optional) |

## 6. 법적 준수

- 알파시스템은 **사용자 사전 동의 기반 자동 실행** 만 합법 (자본시장법 §6)
- 일임매매(완전 자동 매매) ✗ 금지
- 모든 ScheduledStrategy 등록 시:
  - 종목 + 진입 조건 + 청산 조건 + 만료일을 사용자가 명시
  - 동의 문구 체크 + 서명(이름) 입력
  - 백엔드가 동의 로그 영속 보관

## 7. 비용

- **모의투자**: 0원 (무제한)
- **실전 API 호출**: 0원 (한투 REST API 무료 제공)
- **거래 수수료**: 사용 계좌 등급에 따라 (개별 협의 / 평균 KRX 2.5bps, NXT 1.7bps)

## 8. 트러블슈팅

| 증상 | 원인 / 대응 |
|------|------------|
| `configured: false` | `.env` 변수 누락 — KIS_APP_KEY/SECRET/ACCOUNT_NO 모두 채우기 |
| `토큰 발급 실패` | APP Key 또는 Secret 오류 — 마이페이지에서 재발급 |
| `403 모의/실전 불일치` | KIS_USE_MOCK 값과 발급 키 환경 불일치 (모의 키로 실전 호출 등) |
| `잔고 조회 실패` | KIS_ACCOUNT_NO 형식 오류 (예: 50012345-01 — 하이픈 포함 10자리) |
| `주문 거부 — 시장시간 외` | 한국 정규장 09:00~15:30 만 매매 가능 (NXT 확장시간은 별도) |

## 참조

- API 문서: https://apiportal.koreainvestment.com/apiservice
- 발급 신청: https://apiportal.koreainvestment.com/personal/intro
- 알파시스템 어댑터: `alpha-backend/app/adapters/hantu_broker.py`
- 검증 라우터: `alpha-backend/app/api/routes/brokers_test.py`
