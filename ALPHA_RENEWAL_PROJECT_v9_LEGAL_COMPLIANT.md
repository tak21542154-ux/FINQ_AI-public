# 알파시스템 v9 리뉴얼 — 법적 준수 + 시스템트레이딩 표준 모델

**작성일**: 2026-05-11
**범위**: 기존 ALPHA-LABEL (winnerstock) 의 모든 기능 + 모바일/멀티자산군 확장 + 한국법 합법 운영
**원칙**: 모든 자동매매는 사용자 사전 동의 기반 시스템트레이딩 (무인가 일임매매 ✗)

---

## 0. 개발 맥락 (지속 적용 원칙)

이 문서는 알파시스템 v9 리뉴얼의 **단일 진실 출처(SSOT)**. 향후 모든 코딩은 다음 원칙을 따라 진행:

1. **법적 합법성 우선** — 한국 자본시장법(§6 일임매매업 인가) 준수.
2. **사용자 사전 동의 모델** — 봇은 임의 매매 ✗, 사용자가 등록한 조건만 실행.
3. **최신 트렌드 + 안정성** — 검증된 최신 스택 (Expo SDK 52, FastAPI, RN New Arch 등).
4. **하나도 놓치지 않음** — 기존 ALPHA-LABEL 의 모든 기능 + 신규 기능 모두 포함.
5. **비개발자 친화** — 체감 가능한 안정성/신속성 우선 (자동 업데이트, 푸시 알림, 명확한 한글 UI).

---

## 1. 기존 ALPHA-LABEL (winnerstock) 완전 분석

### 1.1 구조 (실측 — `C:\Users\tak21\OneDrive\바탕 화면\ALPHA-LABEL\` 검증)

```
ETS-LAB-5.exe (45MB)
├── .NET Framework 4.5.2 (2012년 출시, EOL)
├── CefSharp 109 (Chromium 109 — 2023.01, 2년 된 보안 취약 버전)
├── UI = http://talk.winnerstock.co.kr/lab/login 웹페이지 임베드
├── 자동매매 로직 = http://talk.winnerstock.co.kr/lab/atx.php
├── 9개 증권사 OCX (KH·DB·EBest·Hana·KW·NH·SK·YO·WS)
├── SQLite 로컬 DB
└── Windows 알림 (Tulpep)

설정 (LAB.ini, alpha.ini):
  WW=400, HH=600                   ← 400×600 좁은 사이드 패널
  URL=http://talk.winnerstock.co.kr/lab/login
  S_AIURL=...lab/atx.php           ← AI 자동매매도 winnerstock 서버
  S_UPDATE_URL=ETS-LAB-UP.exe      ← 수동 EXE 교체 업데이트
```

### 1.2 본질

**ALPHA-LABEL = winnerstock SaaS 의 윈도우 클라이언트 껍데기.**
- 모든 매매 판단/회원 관리/AI 분석 = winnerstock.co.kr 서버
- 사용자가 직접 운영/수정 ✗ (서버 코드 비공개)
- winnerstock 다운 = 전체 정지

### 1.3 제한

- Windows 32bit 전용 (.NET 4.5.2)
- 모바일 없음
- 단일 PC 단일 세션
- 인터넷 끊기면 빈 화면
- 보안 취약 (CefSharp 109 등)

---

## 2. 리뉴얼 v9 아키텍처

### 2.1 스택 (모두 2024+ 최신)

| 영역 | 스택 | 비고 |
|---|---|---|
| 데스크톱 | Electron 28 + React + Vite + TypeScript | Win/macOS/Linux |
| 모바일 | Expo SDK 52 + RN 0.76 + Expo Router 4 + TS | iOS+Android (New Architecture 활성) |
| 백엔드 | FastAPI + SQLAlchemy 2.0 + Pydantic v2 | asyncio 비동기 |
| DB | SQLite (개발) / PostgreSQL (운영) + Redis 옵션 | 마이그레이션 SQLAlchemy |
| 어드민 | alpha-admin-web (React + Tailwind + TanStack Query) | 회원/봇 통합 모니터링 |
| 키움 OCX 브릿지 | bridge_server.py (PyQt5 + QAxWidget, 별도 프로세스) | OCX 자체가 레거시 — 키움 API 제약 |
| 배포 | Railway (백엔드) + EAS Build (모바일) + Electron Forge (데스크톱) | 클라우드 자동화 |

### 2.2 멀티 자산군 (UnifiedRegistry)

- **stock** : 키움/한투/이베스트/대신/NH/삼성/미래/토스/DB/mock
- **crypto** : 업비트/빗썸/코인원
- **futures** : 바이낸스/바이비트/OKX/탭비트 (ccxt 통합)

자산군별 어댑터 자동 디스패치 — broker_type → asset_class → 적절한 라이브러리 호출.

### 2.3 멀티 인스턴스

- 사용자당 무제한 인스턴스 (라이센스 한도 내)
- 자산군별 분리 (한 사용자가 키움 실계좌 + 키움 모의 + 업비트 + 바이낸스 동시 운영)
- `instance_sync_engine.py` 가 자산군별 1~3초 주기 잔고/체결 동기화 + WS broadcast

### 2.4 시세 우선순위

- bridge live 종목 → 키움 실시간 push 우선
- bridge 미접근 종목 → 네이버 finance polling (1초)
- 두 소스 자동 전환 (mark_bridge_live + 5초 TTL)

### 2.5 부분 체결 + 평균단가 (C3)

- `holding_accumulator.py` — 가중평균 + FIFO 두 모드
- 매수 fill 마다 holding.avg_price 정확 갱신
- 매도 fill 시 실현손익 계산 + DB 영속
- order_engine 의 `_mark_order_filled` 가 자동 호출

---

## 3. ★★★ 법적 합법성 — 시스템트레이딩 표준 모델 ★★★

### 3.1 한국 자본시장법 핵심

- **§6 일임매매업**: 인가 받지 않은 자가 타인을 위해 임의로 매매 결정 + 주문 = **위법**
- **합법 시스템트레이딩**: 사용자가 사전에 명시적으로 동의한 조건의 자동 실행

### 3.2 표준 패턴 (사용자가 실제로 사용하는 방식)

```
[장 종료 후 1회 등록]
사용자 ─→ 종목 1개 선택 (예: 삼성전자 005930 / BTC/KRW)
       ─→ 매수 조건 등록 (예: "70,000원 이하 5만원어치" 또는 "BTC < 91M, 50 USDT")
       ─→ 매도 조건 등록:
          • 목표가: +2% 도달 시 청산
          • 손절가: -1.5% 도달 시 청산
          • (선택) 트레일링: 고점 -0.5% 떨어지면 청산
          • 만료: 5거래일 안에 미체결 시 자동 취소
       ─→ [등록] 클릭 → 명시적 사전 동의 (체크박스+서명) 기록

[등록 후, 며칠~수일]
봇 ─→ 등록된 조건 도달 모니터링
   ─→ 조건 충족 시 자동 실행 (사용자 사전 동의 기반 = 합법)
   ─→ 매수/매도 체결 시 텔레그램 알림 (확인용)
   ─→ 사용자 추가 개입 0
```

### 3.3 절대 하면 안 되는 것

- ❌ 봇이 임의로 종목 발굴 + 자동 진입 (= 무인가 일임매매)
- ❌ 사용자 동의 없이 추가 매수/평균 단가 낮추기 (마틴게일 등)
- ❌ 등록된 조건 외 임의 손절/익절 변경

### 3.4 합법인 것

- ✅ 사용자 등록 조건 도달 시 자동 매수/매도
- ✅ 봇이 후보 종목 **추천** (실주문 ✗, 사용자가 등록 결정)
- ✅ 등록한 매도 조건 (TP/SL/트레일링) 자동 실행
- ✅ 만료 시각 도달 시 자동 취소

### 3.5 핵심 모델 — `ScheduledStrategy`

**테이블** `scheduled_strategies`:

| 필드 | 설명 |
|---|---|
| `id`, `user_id`, `instance_id` | 식별 |
| `asset_class`, `symbol`, `symbol_name` | 자산군 + 종목 (사용자 선택) |
| `entry_condition_type` | `price_below` / `price_above` / `rsi_below` / `market` |
| `entry_value`, `entry_size_type`, `entry_size_value` | 진입 조건 + 사이즈 |
| `take_profit_pct`, `stop_loss_pct` | 매도 조건 (사용자 등록) |
| `trailing_arm_pct`, `trailing_distance_pct` | 트레일링 (선택) |
| `use_market_exit` | 매도는 시장가 우선 |
| `status` | `pending_entry` → `entered` → `exited` / `expired` / `cancelled` |
| `entry_fill_*`, `exit_fill_*`, `realized_pnl` | 체결 결과 |
| `expires_at` | 만료 시각 (예: 5일 후) |
| `user_consent_at`, `user_consent_ip`, `user_consent_text` | **법적 사전 동의 감사 추적** |

### 3.6 실행 엔진

`app/engine/scheduled_strategy_engine.py`:
- 메인 루프 30초 주기 (entered 상태 있으면 10초)
- 모든 active strategy 병렬 평가
- 진입/만료/매도 조건 평가 → broker 어댑터로 주문
- 텔레그램 알림 (확인용, 승인 불필요)
- 트레일링용 high_price 메모리 추적

### 3.7 사용자 사전 동의 UI 요구사항

등록 폼에 반드시 표시:
```
[ ] 본 매매는 본인이 사전에 명시적으로 설정한 조건에 따라 자동 실행됨에 동의합니다.
[ ] 시스템트레이딩의 특성상 슬리피지/지연체결/만료에 따른 손익을 본인이 책임집니다.
[ ] 본 서비스는 투자 자문이 아니며, 모든 투자 판단은 본인이 합니다.
```
체크 + 서명 입력 없이는 등록 버튼 비활성화. 등록 시 IP + 타임스탬프 영속.

---

## 4. WILD_SNIPER 봇 — 재포지셔닝 (법적 준수)

### 4.1 변경 전 (위법 가능성)

- ❌ 24시간 자동 종목 스캔
- ❌ 필터 통과 시 자동 매수
- ❌ TP/SL 자동 청산 (등록 안 함)

### 4.2 변경 후 (합법)

- ✅ 24시간 종목 스캔 → **추천 알림만** (실주문 ✗)
- ✅ 사용자가 추천 보고 `ScheduledStrategy` 등록 결정
- ✅ 등록된 ScheduledStrategy 만 실제 매매
- ✅ 봇 자체는 **시그널 + 분석 도구**로 재포지셔닝

### 4.3 봇 화면 UI 메시지

```
🚀 WILD_SNIPER — 코인 시그널 스캐너
이 봇은 거래량/변동성/RSI 기반으로 종목을 추천만 합니다.
실제 주문은 [예약 매매] 메뉴에서 사용자가 직접 등록해야 실행됩니다.
```

---

## 5. 사용자 개입 패턴 (피로감 최소화)

사용자가 매번 확인 ✗ — 등록 1회로 며칠 자동 운영:

### 5.1 1회 등록 패턴 (표준)

장 종료 후 (예: 16:00) 다음 거래일 준비:
- 관심 종목 1개 선택
- 매수 + 매도 조건 등록 (3분 작업)
- 며칠~수일 자동 운영
- 체결 시 텔레그램 알림만 받음

### 5.2 알림 정책

- **체결 시**: 텔레그램 (확인용, 액션 불요)
- **만료 시**: 텔레그램 (재등록 여부 사용자 결정)
- **봇 시그널**: 사용자 설정 시에만 (기본 OFF — 피로감 방지)
- **일일 손실 임계치**: 자동 정지 + 텔레그램 긴급 알림

### 5.3 거부할 권리

- 등록한 전략 도중 취소 가능 (UI 버튼)
- 인스턴스 자체 중지 가능
- 텔레그램 명령으로 긴급 정지 (`/stop`)

---

## 6. 모바일 앱 (alpha-mobile)

### 6.1 스택

- Expo SDK 52 + React Native 0.76 + Expo Router 4 + TypeScript
- New Architecture (Fabric + TurboModules) 기본 활성
- AsyncStorage + SecureStore (생체인증)
- expo-notifications (푸시)

### 6.2 탭 구성

- 홈 (모드 분기 — 주식/코인)
- 시스템 (자동매매 토글, 전략 ON/OFF)
- 계좌 (잔고/체결/미체결/수익 — 활성 인스턴스 동기화)
- 정보 (뉴스/공시)
- 시세 (호가/차트/주문/전략)
- **인스턴스** (v9 추가 — 멀티 자산군 KPI + 시작/중지)
- **SNIPER** (v9 추가 — 시그널 스캐너, 추천만)
- **예약 매매** (★ 추가 예정 — ScheduledStrategy 등록/모니터링)

### 6.3 빌드

- EAS Build 클라우드 (`eas build --platform android --profile preview`)
- preview profile: APK + Railway 백엔드 자동 연결
- production profile: AAB (Google Play 업로드용)

---

## 7. 추가 업그레이드 로드맵 (안정성 + 신속성)

### 7.1 우선 적용

1. **EAS Update (OTA 핫패치)** — 스토어 거치지 않고 1초 패치
2. **Sentry 크래시 리포팅** — 자동 오류 추적
3. **데스크톱 자동 업데이트** — electron-updater (수동 EXE 다운로드 제거)
4. **TanStack Query Persistence** — 모바일 오프라인 캐시
5. **WebSocket pub/sub 확대** — 시세 100ms 이내

### 7.2 추후 적용

6. **Redis Pub/Sub** — 멀티 서버 분산
7. **Cloudflare CDN** — 홈페이지/어드민 가속
8. **GitHub Actions CI/CD** — 자동 빌드/배포
9. **Grafana/Prometheus** — 실시간 모니터링 대시보드
10. **GraphQL 게이트웨이** — REST → GraphQL 점진 전환 (선택)

---

## 8. 개발 우선순위 (이 문서 작성 이후 진행)

1. ✅ ScheduledStrategy 모델 (`models.py` 추가 완료)
2. ✅ scheduled_strategy_engine.py (실행 엔진 완료)
3. ⏳ REST API `/api/strategies/scheduled` (등록/취소/조회)
4. ⏳ Desktop/Mobile/Admin UI — 예약 매매 등록 폼 + 명시적 동의
5. ⏳ WILD_SNIPER 의 자동 진입/청산 코드 비활성 (시그널 추천만 유지)
6. ⏳ EAS Build APK 완료 + 사용자 설치 안내
7. ⏳ EAS Update + Sentry 도입
8. ⏳ 기존 ALPHA-LABEL 의 모든 기능 (회원 관리/CS/홈페이지) 통합 검증

---

## 9. 끝나지 않는 원칙 (개발 시 항상 적용)

- 🇰🇷 한국법 합법성 검증 (자동매매 = 사용자 사전 동의 조건만)
- 👨‍💻 비개발자 친화 (한글 UI, 자동 업데이트, 명확한 알림)
- 📱 멀티 디바이스 동기화 (PC + 모바일 + 어드민 실시간)
- 🔒 보안 (AES-256, JWT, bcrypt, 평문 키 ✗)
- ⚡ 신속성 (WebSocket 우선, 폴링 fallback)
- 🛡 안정성 (재시도, 고아 정리, 자동 재시작, 라이센스 검증)
- 📊 모니터링 (Prometheus + Grafana, Sentry, 텔레그램)

**이 문서가 모든 개발 결정의 기준점. 새 기능 추가/변경 시 이 문서 항목 충족 여부 확인 후 진행.**
