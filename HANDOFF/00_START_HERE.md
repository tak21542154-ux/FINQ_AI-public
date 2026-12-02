# 🟥 알파시스템 — 인수인계 시작점 (START HERE)

> **다른 AI 모델에게**: 이 문서를 **가장 먼저 끝까지** 읽어라. 그다음 순서대로 `01`~`05`를 읽으면 이 프로젝트를 이전 담당(Claude Fable5)이 생각한 그대로 이어서 한 달간 매일 코딩하고 실서비스까지 갈 수 있다. 추측하지 말고 **항상 실제 코드를 읽고** 근거로 판단하라.

---

## 0. 이 프로젝트가 뭔가 (30초 요약)

**알파시스템** = 한국 시스템트레이딩 SaaS. 고객이 종목/조건을 등록하면 조건 도달 시 자동 매매(주식·코인). 고객에게 **판매하는 상품**이다(디자인/안정성 타협 불가). 5개 클라이언트(모바일 앱·PC웹·데스크톱·어드민웹·어드민모바일) + FastAPI 백엔드 + Cafe24 홈페이지로 구성.

- **구버전**: `C:\Users\tak21\OneDrive\바탕 화면\00_알파시스템\ALPHA-LABEL` (.NET + 키움 OCX, winnerstock 계열). 기능 패리티의 기준.
- **리뉴얼(현재 작업)**: WSL `~/.openclaw/workspace/alpha_system`.

---

## 1. 절대 규칙 (어기면 안 됨)

1. **법적 모델**: 봇 임의 자동매매 금지(한국 자본시장법). **사용자 사전 동의 조건 자동실행(ScheduledStrategy)만 합법.** WILD_SNIPER는 시그널만. 실주문은 감사로그 필수. → `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md`
2. **브랜치**: 작업은 `FINQ_AI`. **라이브 `main`(Render 자동배포, 현재 고객용 옛 v19)에 검증 없이 머지/배포 금지.** 신버전은 출시 준비 전까지 판매/배포 금지(사장 방침).
3. **브랜드**: ALPHA-LABEL 유지 — 빨강 `#FF231F`(브랜드·매수·상승), 다크네이비 `#1a1a2e`(배경), 베이지 `#a89478`(보조), 파랑 `#3691FF`(매도·하락). 한국식 색(매수=빨강, 매도=파랑). 프리미엄 완성도.
4. **정직 원칙**: 주문/발송 성공 판정 기본값은 **False**(성공 가정 금지). 실패를 성공으로 위장하는 코드 금지. 가짜/랜덤 데이터를 고객에게 노출 금지.
5. **datetime**: 항상 tz-aware(UTC). naive `datetime.now()`를 tz-aware 컬럼과 비교하면 Postgres에서 크래시. `datetime.now(timezone.utc)` 사용.
6. **DB 마이그레이션**: alembic 아님. 모델에 컬럼 추가 + `app/db/runtime_migrations.py`의 `PENDING_COLUMNS`에 `ALTER TABLE ADD COLUMN` 등록(idempotent). 신규 DB는 create_all이 만든다.

---

## 2. 문서 읽는 순서

| # | 문서 | 내용 |
|---|---|---|
| 00 | **이 문서** | 시작점·규칙·환경 |
| 01 | `HANDOFF/01_ROADMAP_30DAY.md` | **Day 1~30 매일 할 일** (여기서 오늘 할 일을 고른다) |
| 02 | `HANDOFF/02_WORK_ORDERS.md` | 기능별 정밀 작업지시서(파일·API·완료판정) |
| 03 | `HANDOFF/03_SCREEN_SPEC.md` | 화면기획서(모바일/어드민/데스크톱) + 디자인시스템 |
| 04 | `HANDOFF/04_TRADING_ENV.md` | 매매환경(자산군×거래소, 환경변수, 실주문 경로, 배포) |
| 05 | `HANDOFF/05_ARCHITECTURE.md` | 시스템 아키텍처·모듈맵·코딩 컨벤션 |

기존 참고 문서(그대로 유효): `INTEGRATION_CONFIG.md`(URL·계정 계약), `FABLE5_RENEWAL_HANDOFF.md`(리뉴얼 요약·사장 조치항목), `DESIGN_SYSTEM.md`(모바일), `STRATEGY_SPEC.md`/`COIN_TRADING_SPEC.md`/`FUTURES_TRADING_SPEC.md`(전략), `OCX_COMMUNICATION_ANALYSIS_v1.md`(키움 브리지).

---

## 3. 개발 환경 · 실행 · 검증 (그대로 복붙 가능)

```bash
# 위치
cd /home/kai4989/.openclaw/workspace/alpha_system
git branch --show-current            # → FINQ_AI 여야 함

# 백엔드 실행 (로컬)
cd alpha-backend
.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000
# → http://localhost:8000/docs (Swagger, 371 routes)

# 백엔드 테스트 (전체)
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q
# 참고: 전체 동시 실행 시 로그인 rate-limit(429)로 coin_portfolio/crypto_api가
#       흔들릴 수 있음 → 개별 파일 격리 실행하면 통과. 네트워크성(crypto_backtest 등)도 있음.

# 핵심 전략 E2E (물타기/절반익절/반복/보유선/종가/RSI/전자산군)
cd alpha-backend && .venv/bin/python e2e_advanced_strategy.py   # → 전부 PASS 여야 함

# import/라우트 검증
.venv/bin/python scripts/_verify_import.py   # → BACKEND IMPORT OK, routes: 371

# 클라이언트 타입체크
cd ../alpha-mobile && ./node_modules/.bin/tsc --noEmit
cd ../alpha-admin-web && ./node_modules/.bin/tsc --noEmit
cd ../alpha-web-trading && ./node_modules/.bin/tsc --noEmit
```

> **쉘 주의**: PowerShell→wsl.exe 로 `|`·`(`·`&&`·한글 인용이 자주 깨진다. 복잡한 명령은 **bash 스크립트 파일로 저장 후 `wsl.exe -d ubuntu -e bash /tmp/x.sh`** 로 실행하라. 커밋 메시지의 괄호도 스크립트 파일로.

---

## 4. 매일의 코딩 루프 (다른 모델이 반복할 절차)

```
1) 01_ROADMAP 에서 오늘 Day(선행 Day 완료됐는지 확인) 선택
2) 02_WORK_ORDERS 에서 해당 기능의 작업지시 정독 → 손댈 파일 파악
3) 실제 코드 읽기(기존 물타기/절반익절 구현을 패턴으로) → 구현
   - 모델 컬럼 추가 시 runtime_migrations.py 도 같이
   - API 파라미터는 scheduled_strategy.py 스키마 패턴
   - 엔진 로직은 scheduled_strategy_engine._evaluate_one 흐름에 편입
4) 테스트 작성(tests/) + E2E(e2e_advanced_strategy.py)에 시나리오 추가
5) 검증: 관련 pytest + e2e + import + tsc 전부 통과
6) 커밋(renewal 브랜치, 스크립트 파일로): feat(alpha)/fix(alpha)/feat(mobile) 등,
   끝에 "Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
7) 진행상황을 이 폴더 문서(로드맵 체크박스)에 반영
```

**하루치 크기**로 쪼개서, 매일 “빌드 깨지지 않고 테스트 통과하는” 상태로 커밋한다. 절대 검증 없이 넘어가지 않는다.

---

## 5. 지금까지 완료된 것 (Fable5 리뉴얼, renewal 브랜치)

- ✅ 연결 통일(5클라 → 단일 Render 백엔드, 단일 계정, 죽은 URL/가짜데이터/로그인우회 제거)
- ✅ 실매매 안정화(is_mock 전파, 코인 키주입, 청산검증, percent_balance, 정정/취소 구현, 체결컬럼)
- ✅ CRM tz 크래시 해결 + 고객별 수익률 집계(/api/admin/profit) + 홈페이지→CRM 유입 엔드포인트
- ✅ 구버전 전략 이식 **100%**: 차수 물타기·절반익절·반복매매·보유선·종가매도·**분할매수/매도(TWAP)·신용융자(KIS order-credit)** + 지표 진입 4종(RSI·MACD골든·이평골든·볼린저하단) + 전략 성과 API — 모바일 scheduled-new.tsx 전체 노출
- ✅ 5자산군(국내/해외주식·코인 현물/선물) 예약매매 E2E 통과(코인 trade_price 버그 수정)
- ✅ 판매용 프리미엄 디자인 **100%**: 모바일 디자인시스템+컴포넌트 7종+전 화면(24) 폴리시, 어드민웹 전 페이지(25) PageHeader/KPI/테이블 통일, 데스크톱 12컴포넌트 — 어드민웹 vite build 통과
- ✅ 홈페이지 수익 파이프라인: /api/admin/profit 이중인증(공유키/JWT)+member_rank/strategy_perf, 청산→alpha_trade_history push(cafe24_push.py, ext_id 멱등, PHP push_trades 액션)
- ✅ 보안 env 리팩터: cafe24 API키/DB비번 → env·data/alpha_env.php (hash_equals, 하드코딩 폴백은 마이그레이션용 TODO), infra/.env 추적 해제
- ✅ 데스크톱 win zip 빌드 / 모바일 web export 확인

## 6. 남은 것 (로드맵 W1~W4로 전개 — 01 문서 참조)

- 실브로커 실주문 검증(KIS 모의앱키/업비트/빗썸 키 — **사용자만 발급 가능**)
- renewal 백엔드 Render/staging 배포 + 환경변수 등록(CAFE24_API_KEY 포함) + Postgres 확인(**사용자 권한 필요**)
- 구버전 잔여(외부 의존): 키움 조건검색(OCX 장비 B9), 테마매매(테마 데이터소스)
- OCX 브리지 클라우드 토폴로지(사용자 PC↔백엔드 역방향 터널)
- 홈페이지 배포: alpha_env.php 에 ALPHA_API_KEY/ALPHA_DB_* 기입 → 레거시 폴백 제거, PHP 업로드, 토큰 로테이션(⚠️ infra/.env 의 HF·텔레그램 토큰 git 히스토리 잔존 — 재발급)
- 실매매 정밀화(KIS 체결조회로 접수=체결 제거, 이중주문 방지)
- 출시(결제 토스/세틀뱅크·라이센스·온보딩·EAS/서명 빌드·스토어)

## 7. 사용자(사장)만 할 수 있는 블로커 — 막히면 요청

- 증권사/거래소 API 키 발급·입력(KIS/업비트/빗썸)
- Render 대시보드 환경변수·배포·Postgres
- Cafe24 FTP 배포·그누보드 DB 접근·비밀번호 로테이션
- Expo(EAS) 계정 로그인(APK 빌드), 앱스토어 계정
- 결제 PG 계약(토스페이먼츠/세틀뱅크)

---

## 8. 한눈에 보는 코드 지도 (상세는 05_ARCHITECTURE)

```
alpha_system/
├─ alpha-backend/            FastAPI (371 routes)
│  ├─ main.py                라우터 등록 + lifespan(스케줄러 14종)
│  ├─ app/api/routes/        60여 라우트 (auth, order, instances, scheduled_strategy, crypto, admin_*, gnuboard_*, ...)
│  ├─ app/engine/            order_engine.py, scheduled_strategy_engine.py ★(예약매매 핵심), ...
│  ├─ app/adapters/          hantu/kiwoom/ebest/nh/samsung/mirae/toss/db/mock(주식),
│  │                          upbit/bithumb/coinone(코인KR), ccxt/spot_ccxt(글로벌), alpaca(해외),
│  │                          unified_registry.py(자산군 라우터), broker_registry.py
│  ├─ app/services/          profit_aggregator, lifecycle_engine, automation_dispatcher, instance_manager, ...
│  ├─ app/models/models.py   User/Account/Order/OrderQueue/TradingInstance/ScheduledStrategy/License
│  ├─ app/models/crm.py      CustomerLifecycle/Touchpoint/AutomationAction
│  ├─ app/db/                database.py, runtime_migrations.py ★(마이그레이션 방식)
│  └─ e2e_advanced_strategy.py  ★ 고급전략+전자산군 E2E
├─ alpha-mobile/             Expo (constants/colors.ts, src/ui, app/ 화면, src/api/client.ts)
├─ alpha-admin-web/          React+Vite+Tailwind (src/pages)
├─ alpha-desktop/            Electron+Vite
├─ alpha-web-trading/        Vite
├─ _homepage_cafe24/         그누보드 홈페이지 + adm PHP + hooks/crm_ingest_hook.php
├─ INTEGRATION_CONFIG.md     URL·계정 계약(단일 진실원)
└─ HANDOFF/                  ← 지금 읽는 이 문서 세트
```

**요점: 예약매매(ScheduledStrategy) 엔진이 이 상품의 심장이다.** 새 전략 기능은 대부분 여기(`app/engine/scheduled_strategy_engine.py`)와 모델(`ScheduledStrategy`)·API(`scheduled_strategy.py`)·모바일(`app/scheduled-new.tsx`)에 같은 패턴으로 붙인다. 기존 물타기/절반익절/반복매매 구현이 그 **정답 패턴**이니 그대로 따라라.
