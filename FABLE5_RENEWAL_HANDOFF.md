# 알파시스템 리뉴얼 — Fable5 작업 핸드오프

> 작성: 2026-07-02 · 브랜치 `FINQ_AI` (라이브 `main` 미변경 · Render 자동배포 영향 없음)
> 목표: 앱·웹·데스크톱·어드민·홈페이지를 단일 백엔드로 원웨이 연결 + 실제 매매 + 고객관리/수익률 연동

---

## 1. 완료된 작업 (커밋 순)

| 커밋 | 내용 |
|---|---|
| `7fa3b08` | v20·6/25 미커밋 작업 안전 보존(스냅샷) |
| `e4eab4a` | **연결 통일** — 클라이언트 5종 단일 Render 백엔드+단일 계정 배선, 죽은 Railway/가짜데이터/로그인우회 제거, CORS 정비 |
| `761c465` | **실매매 안정화** — is_mock 전파(실전 KIS가 모의서버로 가던 버그), 코인 키 주입(401), 예약매매 청산검증/수량버그, KIS/DB 정정·취소 구현, OrderQueue 체결컬럼 |
| `c65b4df` | **CRM tz 크래시 해결 + 고객별 수익률 집계** (프로덕션 CRM 정지 해결, Account.total_profit 실계산) |
| `796e849` | **홈페이지→CRM 유입 엔드포인트** (`/api/gnuboard/ingest/signup`) |
| `3eda854` | 수익 recompute 파라미터 회귀 수정 |

**검증**: 백엔드 import OK(370 routes), 브로커 테스트 61 PASS, 어드민모니터 18 PASS, 수익 재계산 38계좌 정상, 로컬+프로덕션 `/api/health` 정상.
**전체 pytest**: 3672 PASS / 52 FAIL — 시작 베이스라인(3665/58) 대비 +7 통과·-6 실패, **리뉴얼로 인한 회귀 0건**(잔여 실패는 전부 이전부터 존재: user_timeline sqlalchemy, crypto_backtest, healthcheck 계열 — 별도 정리 대상).

---

## 2. 지금 시스템이 할 수 있게 된 것

- **연결**: 모바일/데스크톱/PC웹/어드민웹/어드민모바일이 전부 단일 Render 백엔드(`alpha-system-backend.onrender.com`)를 바라봄. 단일 JWT 계정. 로그인 우회 제거.
- **실매매**: 예약매매(합법 자동매매)와 인스턴스 주문이 실전 KIS(REST)·업비트/빗썸로 **실제 나감**. 정정/취소 가능. (키 등록 필요 — 아래 3번)
- **고객관리/수익률**: 프로덕션 CRM 동기화 정상 작동, 고객별 수익률이 보유+청산 기반으로 실계산되어 어드민에 표시. 홈페이지 가입이 CRM으로 유입 가능(훅 배포 필요 — 4번).

---

## 3. 사장님 조치 필요 — 실매매 활성화

### 3-1. Render 환경변수 (대시보드 → Environment)
아래는 채팅으로 전달한 생성값을 넣으세요(문서엔 이름만):
```
SECRET_KEY, ENCRYPTION_KEY, BROKER_ENCRYPT_KEY, INSTANCE_ENCRYPT_KEY,
CRYPTO_ENCRYPT_KEY, ALPHA_ADMIN_SERVER_TOKEN, BRIDGE_INTERNAL_TOKEN
```
추가로:
```
KIS_APP_KEY, KIS_APP_SECRET, KIS_ACCOUNT_NO, KIS_USE_MOCK=true   # 모의부터
GNUBOARD_DB_URL=mysql+pymysql://...   # (Cafe24 외부접속 허용 시. 불가하면 프록시 사용)
CORS_ORIGINS=...   # 필요 시 추가 도메인(콤마구분)
```
- **PostgreSQL 연결 확인**: `DATABASE_URL`이 `postgres://...`인지. 없으면 재배포마다 데이터 증발 → Render에서 Postgres 연결 필수.
- **Free 플랜 주의**: 유휴 슬립 시 24시간 예약매매가 멈춤 + Postgres free 90일 만료. 실운영 시 유료 플랜 권장.

### 3-2. 증권사/거래소 키 (실매매 검증)
- KIS 모의 앱키를 위 Render env 또는 앱의 인스턴스 등록 UI에 입력 → 예약매매/인스턴스 주문으로 검증.
- 업비트/빗썸 키는 앱의 코인 자격증명 등록(`/api/crypto/credentials`)으로.

---

## 4. 사장님 조치 필요 — 홈페이지(Cafe24) 연동

1. **`data/alpha_env.php` 배포**: 아래 템플릿(`_homepage_cafe24/data/alpha_env.php.template`)을 실제 값으로 채워 Cafe24 `/www/data/`에 업로드 (Render URL + ALPHA_ADMIN_SERVER_TOKEN).
2. **가입 훅**: 그누보드 회원가입 완료 지점(`bbs/register_form_update.php` 등)에 `_homepage_cafe24/hooks/crm_ingest_hook.php` 스니펫을 include → 가입 즉시 `/api/gnuboard/ingest/signup` 호출.
3. **수익 페이지**: `alpha_profit.php`가 이제 존재하는 `/api/admin/profit`를 호출하도록 수정(아래 5번 참고).
4. **어드민웹 홈페이지 탭**: `/api/gnuboard/*`(MySQL 직결, 외부접속 막히면 503) 대신 작동하는 `/api/admin/cafe24/*` 프록시 사용 권장.

---

## 5. 보안 — 즉시 권장 (하드코딩 시크릿)

⚠️ git 이력에 평문 노출됐던 항목 (2026-07-03 코드는 env 이전 완료 — **값 교체는 사장님 몫**):
- **Cafe24 FTP 비밀번호** (`rhkd****`) — 코드 하드코딩 제거됨(env `CAFE24_FTP_PASS`/`ALPHA_DB_PASS`). **비밀번호 자체 변경 필수** (git 이력 잔존, 회원 4,630명 PII 위험).
- `alpha_license_api.php` API 키(`alpha_pay_****`) — env/`alpha_env.php` 우선으로 이전됨. 새 키 발급 후 레거시 폴백(TODO 표시) 제거.
- 텔레그램 봇 토큰 — 코드 하드코딩 제거됨. **재발급 필요** (이력 잔존).

---

## 6. 클라이언트 재빌드 (연결 통일 반영)

- 모바일: `eas build --profile production` (production 프로필에 Render URL 주입됨)
- 데스크톱: electron 빌드 시 `VITE_API_URL`/`VITE_WS_URL` 주입(미주입해도 PROD fallback=Render)
- 어드민웹: Cloudflare Pages/CI에 `VITE_API_URL=https://alpha-system-backend.onrender.com` 주입
- PC웹: 죽은 Railway 제거됨 — 재빌드/재배포

---

## 7. 구버전 전략 기능 패리티

**이식 완료** (예약매매 = 합법 사전동의 경로에 통합):
- ✅ 차수 물타기(DCA) — 하락 시 추가 매수(최대 10차), 차수별 배수, 가중평균 평단 자동 갱신
- ✅ 절반매도(target_gravity) — 평단 +N% 도달 시 절반 익절 후 잔량 보유
- (기존) 목표가/손절/트레일링스탑

- ✅ 반복매매(recursive) — 청산 후 만료 전까지 자동 재시작(사이클 한도 설정)
- ✅ 보유선(hold_line_pct) — 설정 시 손절 대체(보유선 위 버팀 → 이하 하드스탑)
- ✅ 종가매도(sell_at_close/close_time_kst) — 장 마감 시각 시장가 청산(KRX 15:20/NXT 20:00 지정 가능)
- ✅ **모바일 전략 빌더** — 위 전체(물타기/절반익절/반복/보유선/종가)를 토글 UI로 등록 (scheduled-new.tsx)

- ✅ **RSI 진입조건** 실구현(rsi_below) — 기존엔 미동작이던 조건을 FinanceDataReader 종가 기반 RSI로 실제 판정
- ✅ **전략 성과 분석 API** (/api/strategies/scheduled/performance) — 실현손익/승률/평균/사이클/베스트·워스트 + 모바일 성과 카드
- ✅ **고급 전략 E2E 검증** (e2e_advanced_strategy.py) — 물타기·절반익절·반복·보유선·종가·RSI·성과 **17/17 실엔진 통과**

**남은 구버전 기능** (후속 이식 대상):
- 분할매수/매도(bsec·bcnt/ssec·scnt) — 시간 분할 주문
- 키움 조건검색, 신용거래

**판매용 디자인 (완료)**:
- 모바일 디자인시스템: Elevation/Gradient/상태틴트 토큰 + 프리미엄 컴포넌트 7종(src/ui) + DESIGN_SYSTEM.md
- 모바일 5화면(홈/계좌/시세/포트폴리오/인스턴스) 폴리시 — 연결상태 Pill/KPI 카드/빈·로딩·에러 표준화
- 어드민웹: 미정의 CSS 클래스(연결점/빈상태/스켈레톤) 근본 해결 + 수익/홈페이지회원/CS 페이지 프리미엄 재구성
- PC웹: 토큰 정렬 + 패널/상태 표준화. 검증: 3앱 tsc EXIT=0, admin-web vite build 성공

## 8. 기타 남은 개선 (선택)

- 앱의 수동 매수/매도 버튼을 실전 인스턴스 주문(`/api/instances/{id}/order`)으로 연결하는 UX (백엔드는 준비됨 — 실전은 인스턴스 경로, `/api/order`는 모의).
- KIS 체결 확인을 접수=체결 대신 체결조회 TR/웹소켓 체결통보로 정밀화.
- 키움 OCX 브리지 클라우드 토폴로지(사용자 PC ↔ 백엔드 역방향 터널) — 하이브리드에서 OCX 옵션 사용 시.
- 유령 증권사 어댑터(삼성/미래/토스) UI 노출 정리.
- alembic 정식 마이그레이션 체계 정착(현재 runtime_migrations 병행).
