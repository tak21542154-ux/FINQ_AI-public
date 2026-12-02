# 알파시스템 리뉴얼 — 30일 실행 로드맵 (Day 1 ~ Day 30)

> 브랜치: `FINQ_AI` · 라이브 `main` = 옛 v19(Render 자동배포). **검증 전 renewal → main 머지/배포 금지.**
> 이 문서만 읽고 매일 코딩을 이어가도록, 각 Day에 **목표 / 대상 파일 / 세부 체크리스트 / 완료판정(acceptance) / 검증 커맨드 / 선행 의존성**을 넣었다.
> 상호참조: `HANDOFF/00_*`(있으면 개요), 근거 문서 = `FABLE5_RENEWAL_HANDOFF.md`, `INTEGRATION_CONFIG.md`, `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md`.

---

## 0. 실행 환경 규약 (매 Day 공통)

| 항목 | 값 |
|---|---|
| 루트 | `/home/kai4989/.openclaw/workspace/alpha_system` (WSL Ubuntu) |
| 백엔드 | `alpha-backend` (FastAPI, 371 routes) |
| 로컬 실행 | `cd alpha-backend && .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000` (또는 `python watchdog.py`) |
| 테스트 | `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q` (148 test 파일, 베이스라인 ≈ 3672 PASS / 52 FAIL) |
| 고급전략 E2E | `cd alpha-backend && .venv/bin/python e2e_advanced_strategy.py` (exit 0 = 17/17 통과) |
| 실KIS 모의 E2E | `cd alpha-backend && KIS_APP_KEY=.. KIS_APP_SECRET=.. KIS_ACCOUNT_NO=.. ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python e2e_kis_mock_trade.py` |
| 로컬 DB | SQLite `alpha-backend/alpha.db` · 운영 = Render Postgres |
| 파일 읽기 | Read(UNC `\\wsl.localhost\ubuntu\home\kai4989\.openclaw\workspace\alpha_system\...`) |
| 목록/실행 | PowerShell → `wsl.exe -d ubuntu -e bash -c "..."` (node_modules/.venv/__pycache__/dist 검색 금지) |
| 스케줄러 등록 지점 | `alpha-backend/main.py` startup(약 L111~L181): 새 백그라운드 루프는 여기 `asyncio.create_task(...)` 로 등록, `ALPHA_SKIP_SCHEDULERS=1` 가드 아래에 둔다 |

**법적 불변식(절대 위반 금지):** 봇 임의 자동매매 X(자본시장법 §6). 실주문은 오직 `ScheduledStrategy`(사용자 사전동의) 경로로만. `WILD_SNIPER` = 시그널/추천만. 실주문 시 감사로그 필수(`scheduled_strategy_engine._audit_real_order`, `app/services/audit_service.py`). 근거: `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md §3`.

**작업 커밋 규칙:** 매 Day 종료 시 `FINQ_AI` 에 커밋(작은 단위). 회귀 0건 확인(pytest 실패 수가 베이스라인보다 늘지 않음) 후 커밋. main 푸시 금지.

---

## 1. 전체 마일스톤 표

| 주차 | 테마 | Day | 핵심 산출물 | 종료 게이트(주차 완료판정) |
|---|---|---|---|---|
| **W1** | 실브로커 실주문 검증 + staging 배포 + 분할매매 | D1–D7 | 실KIS모의/업비트 실주문 통과, renewal staging Render 가동, 분할매수/매도(bsec·bcnt/ssec·scnt) ScheduledStrategy 이식 | staging `/api/health` 200 + 실KIS 모의 1주문 체결 확인 + `e2e_advanced_strategy.py` 여전히 통과 + 분할 E2E 추가 통과 |
| **W2** | 조건검색 + 신용거래 + 지표(MACD/MA/BB) + OCX 토폴로지 | D8–D14 | 키움 조건검색(OnReceiveCondition), 신용거래(loandt/singb), MACD/MA교차/볼린저 진입조건, OCX 역방향 터널(`/ws/broker`) 검증 | 신규 진입조건 3종 엔진+API+E2E 통과 + 조건검색 시그널 브리지→백엔드 흐름 데모 |
| **W3** | 홈페이지 완성 + 어드민 분석 + 알림(SMS/이메일/카카오) | D15–D21 | 그누보드 가입훅 배포, 체결→고객별→cafe24 수익 파이프라인, FTP/API키 로테이션, 어드민 분석 화면, 알림 3채널 | 홈페이지 가입 1건이 CRM에 유입 + 수익페이지가 실데이터 표시 + 하드코딩 시크릿 0건 |
| **W4** | 모바일 폴리시 + EAS/서명빌드 + 결제/라이센스/온보딩 + 출시 준비 | D22–D30 | 모바일 예약매매 UI 폴리시, EAS preview/production 빌드+서명, 토스/세틀뱅크 결제 연동, 라이센스/온보딩, 출시 체크리스트 | APK/AAB 산출 + 결제 1건 E2E(모의) + 라이센스 발급→만료잠금 흐름 + 출시 체크리스트 100% |

---

## 2. 리스크 / 블로커 (사용자만 가능한 것)

> 코드로 못 푸는 것 = 사장님(사용자) 액션 필요. 해당 Day 착수 전 **미리 요청**하고, 없으면 아래 "차선(코드로 진행 가능한 부분)"으로 우회.

| # | 블로커 | 누가 | 없으면 우회 | 관련 Day |
|---|---|---|---|---|
| B1 | Render 환경변수 등록(SECRET_KEY/ENCRYPTION_KEY/BROKER_ENCRYPT_KEY/INSTANCE_ENCRYPT_KEY/CRYPTO_ENCRYPT_KEY/ALPHA_ADMIN_SERVER_TOKEN/BRIDGE_INTERNAL_TOKEN) | 사장님(Render 대시보드) | 로컬 `.env` 로 staging 대체 검증 | D5–D7 |
| B2 | staging Render 서비스 생성 + Postgres 연결(`DATABASE_URL=postgres://`) + autoDeploy를 renewal 브랜치로 | 사장님(배포권한) | 로컬 uvicorn + 로컬 Postgres 컨테이너로 검증 | D5–D6 |
| B3 | KIS 모의 앱키(KIS_APP_KEY/KIS_APP_SECRET/KIS_ACCOUNT_NO, USE_MOCK) | 사장님(KIS 개발자센터 발급) | MockBroker E2E(`e2e_advanced_strategy.py`)로 로직만 검증, 실주문은 키 도착 후 | D1–D3 |
| B4 | 업비트/빗썸 API 키(read+trade) | 사장님(거래소 발급) | CCXT paper/샌드박스로 로직 검증 | D3–D4 |
| B5 | Cafe24 그누보드 FTP/DB 접속 정보 + 가입훅 배포 권한 + `GNUBOARD_SECRET_KEY` | 사장님(Cafe24 계정) | `/api/gnuboard/ingest/signup` 을 로컬 curl 로 시뮬레이션 | D15–D17 |
| B6 | Cafe24 FTP 비번 변경(`rhkd****` — git 이력 잔존, 회원 PII 위험) + `alpha_pay_****` API키 교체 | 사장님(보안) | ✅ 코드 env 리팩터 완료(2026-07-03) — 값 교체만 남음 | D18 |
| B7 | 토스페이먼츠/세틀뱅크 가맹점 키(clientKey/secretKey) | 사장님(PG 계약) | 테스트 키(`test_sk_*`)로 결제 흐름 E2E | D25–D26 |
| B8 | EAS(Expo) 계정 로그인 + Android keystore(서명) + Google Play/App Store 계정 | 사장님(스토어 계정) | `eas build --profile preview` 로 unsigned APK, 서명은 계정 도착 후 | D27–D28 |
| B9 | 사용자 PC 브리지 실기기(키움 OCX 32bit Windows) | 사장님/고객 PC | `broker_bridge/bridge_server.py` 를 mock OCX 스텁으로 프로토콜만 검증 | D12–D14 |
| B10 | 텔레그램/SendGrid/알리고(ALIGO) 발신 계정·API키 | 사장님 | 발송부는 dry-run(로그) 모드로 검증 | D19–D20 |

**공통 리스크:** Render Free 플랜 = 유휴 슬립 시 24시간 예약매매 정지 + Postgres free 90일 만료 → 실운영은 유료 플랜 필요(D30 출시 체크리스트에 명시).

---

# W1 — 실브로커 실주문 검증 + staging 배포 + 분할매매 (D1–D7)

---

## Day 1 — 실주문 경로 코드 감사 + 실KIS 모의 E2E 하네스 정비

- **목표(1줄):** 실주문이 실제로 나가는 코드 경로를 끝까지 추적·문서화하고 실KIS 모의 E2E를 구동 준비.
- **대상 파일:**
  - `alpha-backend/e2e_kis_mock_trade.py` (실KIS 모의 주문 하네스 — 이미 존재)
  - `alpha-backend/app/engine/scheduled_strategy_engine.py` (`_execute_entry` L284, `_execute_exit` L344, `_place_buy` L271, `_audit_real_order` L593)
  - `alpha-backend/app/adapters/hantu_broker.py` (`buy` L122, `sell` L143)
  - `alpha-backend/app/adapters/broker_registry.py` (`create_adapter` L67, `get_or_create` L93 — is_mock 전파)
  - `alpha-backend/app/adapters/unified_registry.py` (`get_adapter_async`)
- **세부 체크리스트:**
  - [ ] `_evaluate_one`(L620) → `_execute_entry` → `_place_buy` → adapter.buy 호출 체인을 주석 없이 실제로 추적, 자산군 분기(stock/us_stock/crypto/spot/futures) 확인.
  - [ ] `broker_registry.create_adapter(is_mock=...)` 가 hantu에 실제로 `is_mock` 을 넘기는지 재확인(실전이 모의서버 가던 버그 회귀 방지).
  - [ ] 감사로그가 실주문 시 반드시 남는지(`_audit_real_order` L593 호출 지점) 확인.
  - [ ] `e2e_kis_mock_trade.py` 를 키 없이 실행 → "환경변수 필요" 정상 종료(exit 2) 확인.
  - [ ] (키 도착 시) 실KIS 모의로 005930 1주 매수→체결/취소 시나리오 실행.
- **완료판정:** 실주문 코드 경로가 파일:함수 목록으로 정리됨. 키 없이 하네스가 정상 안내 종료(exit 2). MockBroker E2E(`e2e_advanced_strategy.py`) 여전히 통과.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python e2e_kis_mock_trade.py; echo exit=$?` 그리고 `.venv/bin/python e2e_advanced_strategy.py`
- **의존성:** 없음(키 없이 착수 가능). 실주문 실행분은 **B3**.

## Day 2 — KIS 접수=체결 → 실제 체결 확인(체결조회 TR)으로 정밀화

- **목표:** `buy()`/`sell()` 가 `rt_cd=="0"`(접수)만으로 `filled_qty/filled_price` 를 확정 반환하는 문제를, 체결조회 TR로 실체결 확인 후 확정하도록 개선.
- **대상 파일:** `alpha-backend/app/adapters/hantu_broker.py` (`buy` L122·`sell` L143 — 현재 접수를 체결로 간주하여 `filled_qty=qty, filled_price=price` 반환).
- **세부 체크리스트:**
  - [ ] KIS 체결조회 TR(`inquire-daily-ccld`, 국내주식 주문체결조회) 호출 메서드 `get_order_fill(order_no)` 신설.
  - [ ] `buy/sell` 는 우선 `order_no` 만 확정 반환(접수), 체결수량/체결가는 pending으로 표시.
  - [ ] `scheduled_strategy_engine._execute_entry`(L284)에서 접수 후 체결조회로 실체결 폴링(짧은 재시도) → 미체결 시 상태 유지, 만료/취소 로직과 충돌 없게.
  - [ ] 모의/실전 TR_ID 분기 유지(현재 `VTTC0802U`/`TTTC0802U` 패턴).
  - [ ] 이중주문 방지: 동일 strategy에 대해 접수된 order_no 있으면 재접수 금지(멱등 가드).
- **완료판정:** 접수와 체결이 분리됨. 미체결이 체결로 오인되지 않음. 기존 pytest 회귀 0.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q tests/test_adapters.py tests/test_scheduled_strategy*.py 2>/dev/null; .venv/bin/python e2e_advanced_strategy.py`
- **의존성:** D1. 실주문 검증은 **B3**.

## Day 3 — 코인 실주문 경로(업비트/빗썸) 검증 + 잔고/체결 확인

- **목표:** 코인 자산군 실주문(업비트/빗썸)과 잔고·현재가·체결가 확인 경로를 실키 없이 최대한, 있으면 실주문으로 검증.
- **대상 파일:** `alpha-backend/app/adapters/upbit_adapter.py`, `bithumb_adapter.py`, `coinone_adapter.py`, `crypto_factory.py`; `scheduled_strategy_engine._get_current_price`(L49), `_available_cash`(L209), `_calc_qty`(L244).
- **세부 체크리스트:**
  - [ ] 코인 현재가 `trade_price` 파싱 버그(이미 수정) 회귀 테스트 추가/확인.
  - [ ] `_available_cash` 가 코인 잔고 리스트(KRW/USDT)에서 가용액 뽑는 경로(L221) 검증.
  - [ ] 401 방지: `unified_registry` 코인 키주입 경로 확인(리뉴얼로 수정된 부분).
  - [ ] `percent_balance` 사이즈 타입이 잔고 조회 실패 시 0 반환(안전) 확인(L244~).
  - [ ] (키 도착 시) 업비트 소액 실매수→실매도.
- **완료판정:** 코인 주문/잔고 경로가 어댑터별로 검증됨. 현재가 파싱 회귀 테스트 통과.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q tests/test_adapters.py -k "crypto or upbit or bithumb"`
- **의존성:** D1. 실주문은 **B4**.

## Day 4 — 정정/취소 + 이중주문 방지 통합 테스트

- **목표:** KIS·코인 정정/취소가 실제로 동작하고 이중주문이 방지되는지 통합 검증.
- **대상 파일:** `hantu_broker.py`(`modify_order` L165, `cancel_order` L197 — order-rvsecncl 구현됨), `db_broker.py`(정정취소), `app/adapters/kiwoom_bridge_broker.py`(`cancel_order` L224, `modify_order` L233); OrderQueue 체결컬럼 관련 `order_engine.py`.
- **세부 체크리스트:**
  - [ ] `modify_order` 의 `org_branch_no`(KRX_FWDG_ORD_ORGNO) 미지정 시 동작 경로 확인·문서화.
  - [ ] 취소(RVSE_CNCL_DVSN_CD=02, QTY_ALL_ORD_YN=Y) 잔량 전부 취소 시나리오.
  - [ ] 멱등 가드: 같은 strategy가 pending order 있는데 다시 진입 트리거되면 재주문 안 함(D2에서 심은 가드 재확인).
  - [ ] OrderQueue 체결컬럼(리뉴얼 추가)로 체결/미체결 구분 정확성.
- **완료판정:** 정정/취소 유닛/통합 테스트 통과, 이중주문 방지 시나리오 통과.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "cancel or modify or order_queue or rvsecncl"`
- **의존성:** D2.

## Day 5 — renewal 백엔드 staging 배포 준비(Dockerfile/env/Postgres)

- **목표:** renewal 브랜치를 별도 staging Render 서비스로 올릴 준비 완료(코드/설정 측면).
- **대상 파일:** `alpha-backend/Dockerfile`, `alpha-backend/Procfile`, `alpha-backend/.env.example`, `alpha-backend/requirements.txt`, `alpha-backend/main.py`(startup schedulers), `alpha-backend/app/db/database.py`(Postgres URL 정규화), `alpha-backend/app/db/runtime_migrations.py`.
- **세부 체크리스트:**
  - [ ] `.env.example` 의 필수 키 목록을 staging 체크리스트로 추출(SECRET_KEY/ENCRYPTION_KEY/BROKER_ENCRYPT_KEY/INSTANCE_ENCRYPT_KEY/CRYPTO_ENCRYPT_KEY/ALPHA_ADMIN_SERVER_TOKEN/BRIDGE_INTERNAL_TOKEN/KIS_*/GNUBOARD_*/SENDGRID/ALIGO/TELEGRAM).
  - [ ] `postgres://` → `postgresql+psycopg2://` 정규화가 database.py에 있는지 확인(없으면 추가).
  - [ ] `apply_runtime_migrations` 가 Postgres에서도 스키마(예: scheduled_strategies 신규 컬럼 dca_*, hold_line_pct 등)를 만드는지 확인.
  - [ ] Free 플랜 슬립 대비 keep-alive/health 문서화.
  - [ ] staging용 `CORS_ORIGINS` 에 staging 도메인 추가.
- **완료판정:** Docker 로컬 빌드 성공 + Postgres(로컬 컨테이너)로 부팅 + `/api/health` 200. env 체크리스트 문서화.
- **검증:** `cd alpha-backend && docker build -t alpha-staging . && docker run --rm -e DATABASE_URL=... -e ALPHA_SKIP_SCHEDULERS=1 -p 8000:8000 alpha-staging` → `curl localhost:8000/api/health`
- **의존성:** D1–D4. 실제 Render 서비스 생성 = **B2**.

## Day 6 — staging 배포 실행 + 환경변수 등록 + Postgres 연결 확인

- **목표:** staging Render(또는 로컬 Postgres 대체)에서 renewal 백엔드가 실제로 뜨고 DB 영속.
- **대상 파일:** Render 대시보드(코드 아님) + `alpha-backend/app/db/runtime_migrations.py` + `main.py`.
- **세부 체크리스트:**
  - [ ] staging 서비스 생성, autoDeploy = `FINQ_AI`.
  - [ ] env 전량 등록(B1), `DATABASE_URL` = Render Postgres.
  - [ ] 재배포 후 데이터 증발 안 함 확인(레코드 1건 넣고 재배포 후 조회).
  - [ ] 스케줄러 14종 기동 로그 확인(`ALPHA_SKIP_SCHEDULERS` 미설정).
  - [ ] `/api/health`, `/api/auth/login`(테스트 계정) 200.
- **완료판정:** staging `/api/health` 200 + 재배포 후 데이터 유지 + 스케줄러 기동 로그.
- **검증:** `curl https://<staging>.onrender.com/api/health` + 로그인 토큰 발급 curl.
- **의존성:** D5, **B1/B2**. 없으면 로컬 Postgres로 대체 검증.

## Day 7 — 분할매수/매도(bsec·bcnt/ssec·scnt) ScheduledStrategy 이식 (1/2: 모델·엔진)

- **목표:** 구버전 시간분할 주문(분할 회수 bcnt/scnt + 간격 bsec/ssec)을 **합법 경로 ScheduledStrategy**에 이식(모델+엔진). 기존 `SellStrategyEngine._check_split_sell`(sell_strategy.py L191) 로직을 참고하되, 실주문은 반드시 예약매매 엔진에서.
- **대상 파일:**
  - `alpha-backend/app/models/models.py`(`ScheduledStrategy` L408 — 신규 컬럼 추가: `entry_split_count`/`entry_split_interval_sec`/`exit_split_count`/`exit_split_interval_sec` + 런타임 진행 컬럼).
  - `alpha-backend/app/db/runtime_migrations.py`(신규 컬럼 add).
  - `alpha-backend/app/engine/scheduled_strategy_engine.py`(`_execute_entry` L284/`_execute_exit` L344 를 분할 실행으로 확장, 간격은 next-eval 시각으로 스케줄).
  - 참고: `alpha-backend/app/engine/sell_strategy.py`(`_check_split_sell` L191, `split_sell_count`/`split_sell_interval`).
- **세부 체크리스트:**
  - [ ] 모델에 분할 필드 추가(진입 N분할/간격, 청산 N분할/간격, 런타임 진행 카운터).
  - [ ] runtime_migrations로 SQLite/Postgres 자동 컬럼 추가.
  - [ ] `_execute_entry`: N분할이면 1분할씩 주문 후 다음 분할 트리거 시각 기록(엔진 30초 루프에서 재평가).
  - [ ] `_execute_exit`: 청산 분할도 동일 패턴(마지막 분할에 잔량 전부 — sell_strategy와 동일 규칙).
  - [ ] DCA(dca_max_tiers L453)와의 상호작용 정의(분할 진입 vs 물타기 차수는 별개 개념 — 문서화).
- **완료판정:** 모델·마이그레이션·엔진 분할 실행 코드 반영. import OK. 기존 E2E 통과.
- **검증:** `cd alpha-backend && .venv/bin/python -c "import app.engine.scheduled_strategy_engine" && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -c "from app.db.runtime_migrations import apply_runtime_migrations; from app.db.database import engine; apply_runtime_migrations(engine); print('mig ok')" && .venv/bin/python e2e_advanced_strategy.py`
- **의존성:** D1–D2(주문/체결 경로 확정 후).

> **W1 종료 게이트:** staging `/api/health` 200 + (키 도착 시)실KIS 모의 1주문 체결 + `e2e_advanced_strategy.py` 통과 + 분할 필드 마이그레이션 성공.

---

# W2 — 조건검색 + 신용거래 + 지표(MACD/MA/BB) + OCX 토폴로지 (D8–D14)

---

## Day 8 — 분할매매 이식 (2/2: API·프리뷰·E2E)

- **목표:** D7 분할 필드를 등록 API/프리뷰/E2E로 마감.
- **대상 파일:**
  - `alpha-backend/app/api/routes/scheduled_strategy.py`(`ScheduledStrategyCreate` L41, `POST ""` L221, `POST /preview` L187, `ScheduledStrategyOut` L90).
  - `alpha-backend/app/engine/scheduled_preview.py`(프리뷰 시뮬).
  - `alpha-backend/e2e_advanced_strategy.py`(분할 케이스 추가).
- **세부 체크리스트:**
  - [ ] Create 스키마에 분할 필드 + 검증(count≥1, interval≥0, 자산군 제약).
  - [ ] preview가 분할 시나리오를 설명 텍스트로 노출.
  - [ ] E2E: 진입 3분할 → 각 분할 체결 상태전이 검증, 청산 2분할 검증 케이스 추가.
  - [ ] `ScheduledStrategyOut` 에 분할 상태 필드 노출.
- **완료판정:** `e2e_advanced_strategy.py` 가 분할 케이스 포함해 전부 통과(exit 0).
- **검증:** `cd alpha-backend && .venv/bin/python e2e_advanced_strategy.py; echo exit=$?`
- **의존성:** D7.

## Day 9 — 추가 진입지표: MACD 진입조건

- **목표:** `entry_condition_type` 에 `macd_cross_up`(MACD선이 시그널선 상향돌파) 추가. 지표 함수는 이미 존재.
- **대상 파일:**
  - `alpha-backend/app/engine/indicators.py`(`macd` L53 — 이미 있음: fast/slow/signal dict 반환).
  - `alpha-backend/app/engine/scheduled_strategy_engine.py`(`_entry_met` L138, `_recent_closes` L103 — 캔들 확보 경로 재사용).
  - `alpha-backend/app/api/routes/scheduled_strategy.py`(entry_condition_type enum·검증).
- **세부 체크리스트:**
  - [ ] `_entry_met` 에 `macd_cross_up` 분기: 최근 종가로 macd 계산, 직전 봉 대비 교차 판정.
  - [ ] `_recent_closes`(stock=FinanceDataReader, crypto=broker 캔들)로 시계열 확보 재사용.
  - [ ] Create 스키마 enum 확장 + consent-text에 지표 설명 반영(선택).
  - [ ] 데이터 부족/조회 실패 시 진입 보류(False) — 기존 rsi_below 패턴과 동일.
- **완료판정:** MACD 진입조건이 엔진에서 판정되고 등록 API가 수락. 유닛테스트 추가.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "indicator or macd or entry"` + 짧은 스크립트로 `_entry_met` 호출.
- **의존성:** 없음(indicators.py 준비됨).

## Day 10 — 추가 진입지표: 이동평균 교차(MA cross) + 볼린저(BB)

- **목표:** `ma_cross_up`(단기 MA가 장기 MA 상향돌파), `bollinger_lower`(현재가 ≤ 하단밴드) 진입조건 추가.
- **대상 파일:** `indicators.py`(`sma` L6/`ema` L14/`moving_averages` L98/`bollinger_bands` L80 — 이미 있음), `scheduled_strategy_engine.py`(`_entry_met` L138), `scheduled_strategy.py`(enum).
- **세부 체크리스트:**
  - [ ] `ma_cross_up`: entry_value로 (단기,장기) 기간 파라미터화(예: 5/20). 파라미터 저장 위치 결정(indicators_snapshot 또는 신규 필드).
  - [ ] `bollinger_lower`: period/num_std 기본(20/2.0), 현재가 ≤ lower band 시 진입.
  - [ ] 세 지표(MACD/MA/BB) 공통 캔들 확보 실패 처리 일원화.
  - [ ] preview에 지표 진입조건 설명.
- **완료판정:** 진입조건 3종(MACD/MA/BB) 모두 엔진 판정 + API 수락 + 유닛테스트.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "indicator or bollinger or ma_cross"`
- **의존성:** D9.

## Day 11 — 신용거래(loandt/singb) 지원 — 모델·주문 파라미터

- **목표:** 구버전 신용거래(신용매수/대출일 loandt, 신용구분 singb)를 KIS 주문 파라미터로 지원(합법 예약매매 경로 내, 명시적 동의 필요).
- **대상 파일:**
  - `alpha-backend/app/models/models.py`(`ScheduledStrategy` — `credit_order`/`credit_type` 필드 추가).
  - `alpha-backend/app/adapters/hantu_broker.py`(`buy` L122 — ORD_DVSN/신용 관련 KIS TR·파라미터 분기; KIS 신용주문 TR 확인).
  - `alpha-backend/app/api/routes/scheduled_strategy.py`(Create 스키마 + 동의 문구 강화).
- **세부 체크리스트:**
  - [ ] KIS 신용주문 TR/파라미터 조사(신용매수는 별도 TR_ID 또는 CRDT_TYPE) — 문서화.
  - [ ] 모델·마이그레이션에 신용 필드.
  - [ ] 신용은 리스크 큼 → 동의 문구(user_consent_text)에 신용 위험 고지 필수, 미동의 시 등록 거부.
  - [ ] mock/실전 분기 안전(모의 미지원 시 명시적 실패).
- **완료판정:** 신용 필드 저장·전달 경로 완성. 동의 없이는 등록 거부. import/pytest 회귀 0.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "scheduled or credit or consent"`
- **의존성:** D2(주문 경로). 실검증은 **B3**(신용가능 계좌).

## Day 12 — 키움 조건검색(OnReceiveCondition) — 브리지 측

- **목표:** 사용자 PC 브리지에 키움 OCX 조건검색(GetConditionLoad/SendCondition/OnReceiveCondition/OnReceiveRealCondition)을 추가해 조건검색 종목을 백엔드로 업링크.
- **대상 파일:**
  - `broker_bridge/bridge_server.py`(현재 OnReceiveTrData/RealData/ChejanData 콜백만 있음 L165~168 — 조건검색 콜백 없음).
  - `alpha-backend/app/adapters/kiwoom_bridge_broker.py`(`class KiwoomBridgeBroker` L34 — 조건검색 요청/수신 메서드 신설).
  - `alpha-backend/app/ws/`(브리지 업링크 `/ws/broker` 채널 — INTEGRATION_CONFIG §3).
- **세부 체크리스트:**
  - [ ] bridge_server에 `GetConditionLoad()` 로드 → `GetConditionNameList()` 파싱 → `SendCondition(screen, name, index, search_type)`.
  - [ ] `OnReceiveCondition`(단발) / `OnReceiveRealCondition`(실시간 편입/이탈) 콜백 → 종목코드 리스트를 `/ws/broker` 로 백엔드 전송.
  - [ ] OCX 스레드 안전(메인스레드 submit — 기존 `submit_main_thread` L137 재사용).
  - [ ] 실기기 없으면 mock OCX 스텁으로 콜백 형태만 검증.
- **완료판정:** 조건검색 목록 로드 + 조건 실행 → 종목 리스트가 브리지→백엔드로 전달되는 경로 코드 완성(스텁 검증).
- **검증:** 브리지 스텁 유닛테스트(조건검색 콜백 → 백엔드 payload 형태 검사).
- **의존성:** 실OCX = **B9**. 코드/스텁은 선행 가능.

## Day 13 — 키움 조건검색 — 백엔드 수신 → 시그널(추천만, 실주문 X)

- **목표:** 브리지가 보낸 조건검색 편입 종목을 백엔드가 받아 **시그널/추천**으로만 노출(법적: 실주문 X, 사용자가 예약매매로 등록).
- **대상 파일:**
  - `alpha-backend/app/api/routes/sniper.py`(추천 시그널 경로) 또는 신규 `condition_search` 라우트.
  - `alpha-backend/app/models/models.py`(`SniperPendingSignal` L506 — "추천 종목 알림" 용도로 보존됨, 재사용 검토).
  - `alpha-backend/app/api/routes/bridge_internal.py`(브리지 내부 수신 인증 `BRIDGE_INTERNAL_TOKEN`).
- **세부 체크리스트:**
  - [ ] 브리지 payload 수신 엔드포인트(인증: BRIDGE_INTERNAL_TOKEN) → 조건검색 편입 종목 저장.
  - [ ] 편입 종목을 "추천 시그널"로 모바일/웹에 노출(실주문 버튼 X, "예약매매 등록" 유도).
  - [ ] WILD_SNIPER 재포지셔닝 원칙 준수(추천만, `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md §4`).
- **완료판정:** 조건검색 종목이 추천 시그널로 노출됨(실주문 경로 없음 확인). 유닛테스트.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "sniper or bridge_internal or condition"`
- **의존성:** D12.

## Day 14 — OCX 브리지 클라우드 토폴로지(역방향 터널) 검증

- **목표:** 사용자 PC 브리지가 백엔드 `/ws/broker` 로 **outbound 접속**하고 백엔드가 사용자별 세션으로 중계하는 하이브리드 토폴로지 검증(localhost 고정 제거).
- **대상 파일:**
  - `broker_bridge/bridge_server.py`(업링크 클라이언트), `alpha-backend/app/services/bridge_relay.py`(`run_bridge_relay` — main.py L144 등록), `alpha-backend/app/ws/`(`/ws/broker`, `/ws/ui`).
  - `alpha-backend/app/api/routes/bridge_internal.py`.
  - 근거 분석: `alpha_system/OCX_COMMUNICATION_ANALYSIS_v1.md`.
- **세부 체크리스트:**
  - [ ] 브리지가 `VITE_BRIDGE_WS_URL` 아닌 백엔드 `wss://.../ws/broker` 로 접속(사용자별 세션 매핑) 확인.
  - [ ] 백엔드가 주문/시세 요청을 해당 사용자 브리지 세션으로 라우팅, 응답 중계.
  - [ ] 재접속/세션 만료/다중 사용자 격리.
  - [ ] 시세 우선순위(bridge live → 네이버 폴링 fallback, 5초 TTL) 동작 확인.
- **완료판정:** 브리지→백엔드 역방향 터널로 요청/응답 왕복 데모(스텁 또는 실기기). 세션 격리 확인.
- **검증:** 로컬에서 브리지 스텁 실행 → `/ws/broker` 접속 → 백엔드가 세션 인식 로그. `pytest -k "bridge_relay or ws_broker"`.
- **의존성:** D12–D13, **B9**(실OCX). 스텁으로 토폴로지 검증 가능.

> **W2 종료 게이트:** 진입조건 3종(MACD/MA/BB) E2E 통과 + 신용 필드/동의 경로 완성 + 조건검색 브리지→백엔드→추천 시그널 흐름 데모 + 역방향 터널 세션 격리 확인.

---

# W3 — 홈페이지 완성 + 어드민 분석 + 알림 (D15–D21)

---

## Day 15 — 그누보드 가입훅 배포 + `/api/gnuboard/ingest/signup` 마감

- **목표:** 홈페이지(Cafe24 그누보드) 회원가입이 즉시 CRM으로 유입되게 훅 배포·검증.
- **대상 파일:**
  - `alpha_system/_homepage_cafe24/hooks/crm_ingest_hook.php`(46줄, 이미 존재 — 가입 완료 지점에 include).
  - `alpha_system/_homepage_cafe24/data/alpha_env.php.template`(Render URL + ALPHA_ADMIN_SERVER_TOKEN).
  - `alpha-backend/app/api/routes/gnuboard_ingest.py`(`ingest_signup` L47, 서버토큰 검증 `_verify_server_token` L29).
- **세부 체크리스트:**
  - [ ] `alpha_env.php` 실값으로 채워 Cafe24 `/www/data/` 업로드(B5).
  - [ ] 그누보드 `bbs/register_form_update.php` 등 가입완료 지점에 훅 include.
  - [ ] 백엔드 `ingest_signup` 이 X-Admin-Server-Token 헤더 검증 후 CRM lifecycle 반영 확인.
  - [ ] 로컬 curl로 payload 시뮬레이션(키 없이 로직 검증).
- **완료판정:** 홈페이지 가입 1건(또는 curl 시뮬)이 CRM Account/lifecycle로 유입.
- **검증:** `curl -X POST https://<staging>/api/gnuboard/ingest/signup -H "X-Admin-Server-Token: <token>" -d '{...}'` → 어드민에서 신규 회원 확인.
- **의존성:** D6(백엔드 staging), **B5**.

## Day 16 — 체결 → 고객별 수익 집계 파이프라인 검증

- **목표:** 매매 체결 → 고객별 PnL 집계 → `Account.total_profit`/전용 집계 → 어드민 노출 파이프라인 안정화.
- **대상 파일:**
  - `alpha-backend/app/services/profit_aggregator.py`(`recompute_account_profit` L33, `recompute_user_profit` L82, `recompute_all_profits` L92, `profit_aggregation_loop` L115 — main.py L181 등록, 300초 주기).
  - `alpha-backend/app/api/routes/admin_monitor.py`(`/profit/by-member` L220 — 조회 시 재집계).
- **세부 체크리스트:**
  - [ ] 체결(청산 포함)이 realized_pnl에 반영되고 집계 루프가 Account.total_profit 갱신 확인.
  - [ ] `/api/admin/monitor/profit/by-member` 가 실데이터 반환(0 아님).
  - [ ] tz-aware 크래시 회귀 없음(lifecycle_engine/automation_dispatcher tz 수정분).
  - [ ] 집계 성능(계좌 수↑) 확인.
- **완료판정:** 회원별 수익 API가 실체결 기반 값 반환. 집계 루프 정상.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -c "from app.db.database import SessionLocal; from app.services.profit_aggregator import recompute_all_profits; print(recompute_all_profits(SessionLocal()))"` + `/profit/by-member` curl.
- **의존성:** D6.

## Day 17 — 수익 파이프라인 → cafe24 홈페이지 노출

- **목표:** 홈페이지 수익 페이지(`alpha_profit.php`)가 실제 `/api/admin/profit`(=`/api/admin/monitor/profit/*`) 또는 프록시로 실데이터 표시.
- **대상 파일:**
  - `alpha_system/_homepage_cafe24/`(수익 페이지 PHP), `alpha-backend/app/api/routes/admin_cafe24.py`(작동 프록시 `/api/admin/cafe24/*`), `content_sync.py`(`/profits` L172 수익공증 보드).
- **세부 체크리스트:**
  - [ ] 홈페이지 수익 페이지가 `/api/admin/cafe24/*` 프록시 사용(MySQL 직결 `/api/gnuboard/*` 대신 — 외부접속 제약 회피).
  - [ ] 수익공증 콘텐츠(content_sync `/profits`)와 실집계 수익 구분/연결.
  - [ ] 캐시/에러 시 빈상태 처리.
- **완료판정:** 홈페이지 수익 페이지가 실집계 데이터 렌더(또는 프록시 200).
- **검증:** `curl https://<staging>/api/admin/cafe24/profit...` + 홈페이지 페이지 로드 확인.
- **의존성:** D15–D16.

## Day 18 — 보안: FTP 비번/API키 하드코딩 제거 + 로테이션

- **상태 (2026-07-03): 코드 리팩터 ✅ 완료.** 활성 코드의 시크릿은 env/`alpha_env.php` 우선으로 이전됨.
  잔여는 (a) **값 교체(B6, 사장님)** — FTP 비번 변경·API키 재발급·텔레그램 토큰 재발급,
  (b) 값 교체 후 `TODO(보안)` 표시된 레거시 폴백 제거(`alpha_license_api.php`, `alpha_renewal.php`, `sync_*.py`),
  (c) `_homepage_backup_*` 스냅샷 2벌은 과거 라이브 백업이라 미수정(이력 잔존 — 토큰 재발급이 실질 해결).
- **세부 체크리스트:**
  - [x] 하드코딩 시크릿 전수 grep → env(`getenv()`/`alpha_env.php`) 참조로 치환 (FTP 스크립트·e2e·sync·expiry cron·alpha_push/renewal/license_api PHP·cs_telegram_bot).
  - [ ] FTP 비번·API키·텔레그램 토큰 값 교체(B6, 사장님) 후 레거시 폴백 제거.
  - [x] git 이력 노출 경고 문서화 (infra/.env 추적 해제 + openclaw.json.bak 추적 해제).
- **완료판정:** 활성 코드 내 평문 시크릿 0건(레거시 폴백 TODO 2곳 제외). 배포/API 여전히 동작.
- **검증:** `grep -rn 'rhkdry\|alpha_pay_2026' _homepage_cafe24 --include='*.py' | grep -v 'CAFE24_API_KEY'` → FTP/e2e 스크립트 0건.
- **의존성:** **B6**(값 교체는 사장님, 코드 리팩터는 선행 완료).

## Day 19 — 알림 채널: 이메일(SendGrid) + SMS(알리고)

- **목표:** 체결/만료/라이센스/CRM 자동화 알림을 이메일·SMS로 발송(dry-run→실발송).
- **대상 파일:** `alpha-backend/app/services/multi_notification.py`, `notification_service.py`, `email_verification.py`, `alert_fanout.py`; `alpha_system/popbill_sms.py`(SMS 참고), ALIGO 연동.
- **세부 체크리스트:**
  - [ ] SendGrid 이메일 발송부(API키 env) + 템플릿(가입환영/만료임박/체결).
  - [ ] 알리고 SMS 발송부(API키 env).
  - [ ] dry-run 모드(키 없을 때 로그만) — 안전.
  - [ ] `automation_dispatcher`/`lifecycle_engine` 트리거와 연결.
- **완료판정:** 이메일·SMS 발송 함수가 dry-run 로그 정상, 키 있으면 실발송 1건.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "notification or email or sms or alert_fanout"`
- **의존성:** **B10**(키). 로직은 선행.

## Day 20 — 알림 채널: 카카오 알림톡 + 텔레그램 통합

- **목표:** 카카오 알림톡(발신프로필/템플릿)과 텔레그램(체결/긴급정지 `/stop`) 통합.
- **대상 파일:** `alpha-backend/app/services/kakao_sender.py`, `telegram_alert.py`, `trade_telegram_notifier.py`, `telegram_chatbot.py`; `alpha_system/kakao_sender_pc.py`(참고).
- **세부 체크리스트:**
  - [ ] 카카오 알림톡 템플릿(승인된 템플릿 코드) 발송부.
  - [ ] 텔레그램 체결 알림(`scheduled_strategy_engine._notify` L577 와 연결) + `/stop` 긴급정지 명령.
  - [ ] 채널 우선순위/실패 폴백(`smart_notification_filter.py`).
- **완료판정:** 카카오/텔레그램 발송 함수 정상(dry-run 또는 실발송). 긴급정지 명령 처리.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "kakao or telegram"`
- **의존성:** D19, **B10**.

## Day 21 — 어드민 분석 화면(수익/회원/CS) 데이터 연결 마감

- **목표:** 어드민웹 분석 페이지(수익/홈페이지회원/CS)를 실API로 연결하고 프리미엄 UI 마감.
- **대상 파일:**
  - `alpha-admin-web/src/`(수익/회원/CS 페이지), `src/lib/config.ts`(단일 백엔드 배선).
  - 백엔드: `admin_monitor.py`(`/profit/by-member`), `admin_members.py`, `admin_cafe24.py`, `cs.py`, `onboarding_service.py`(`activation_funnel` L145, `time_to_first_real_trade` L202).
- **세부 체크리스트:**
  - [ ] 수익 페이지: `/profit/by-member` 정렬(total_profit/rate) 연결.
  - [ ] 회원 페이지: 그누보드 유입 회원 + 백엔드 계정 병합 뷰.
  - [ ] 온보딩/활성화 퍼널·첫 실거래 소요시간 지표 노출.
  - [ ] 미정의 CSS 클래스(연결점/빈상태/스켈레톤) 근본 해결 확인(리뉴얼 반영분).
- **완료판정:** 어드민 3개 분석 페이지가 실데이터 렌더 + `admin-web vite build` 성공.
- **검증:** `wsl.exe -d ubuntu -e bash -c "cd /home/kai4989/.openclaw/workspace/alpha_system/alpha-admin-web && npm run build"` (EXIT 0).
- **의존성:** D16–D17.

> **W3 종료 게이트:** 홈페이지 가입 1건 CRM 유입 + 수익페이지 실데이터 + 하드코딩 시크릿 0건 + 알림 3채널 dry-run 통과 + 어드민 분석 빌드 성공.

---

# W4 — 모바일 폴리시 + EAS/서명빌드 + 결제/라이센스/온보딩 + 출시 (D22–D30)

---

## Day 22 — 모바일 예약매매 UI 폴리시(빌더 + 성과 카드)

- **목표:** 모바일 예약매매 등록/모니터링 UI를 신규 전략(분할/MACD/MA/BB/신용)까지 반영해 폴리시.
- **대상 파일:**
  - `alpha-mobile/app/scheduled-new.tsx`(등록 빌더 — 물타기/절반익절/반복/보유선/종가 토글 이미 있음), `alpha-mobile/app/(tabs)/scheduled.tsx`(목록/모니터링).
  - `alpha-mobile/src/lib/config.ts`(단일 백엔드), `alpha-mobile/src/ui/`(프리미엄 컴포넌트 7종), `alpha-mobile/constants/colors.ts`.
  - 백엔드 계약: `scheduled_strategy.py`(`/consent-text` L162, `/performance` L343, `/preview` L187).
- **세부 체크리스트:**
  - [ ] W1–W2 신규 진입조건(MACD/MA/BB)·분할·신용을 빌더 토글/필드로 추가.
  - [ ] 법적 동의 UI(체크박스+서명, 미동의 시 등록 비활성 — `LEGAL_COMPLIANT §3.7`).
  - [ ] 성과 카드(`/performance`: 실현손익/승률/사이클) 노출.
  - [ ] 브랜드 토큰(빨강 매수/파랑 매도 #3691FF) 준수.
- **완료판정:** 모바일 tsc EXIT 0 + 신규 전략 등록 가능 + 동의 없이는 등록 불가.
- **검증:** `wsl.exe -d ubuntu -e bash -c "cd /home/kai4989/.openclaw/workspace/alpha_system/alpha-mobile && npx tsc --noEmit"` (EXIT 0).
- **의존성:** D8–D11.

## Day 23 — 모바일 5화면 최종 폴리시 + 연결상태/오프라인 처리

- **목표:** 홈/계좌/시세/포트폴리오/인스턴스 5화면의 연결상태 Pill·빈/로딩/에러 표준화 마감, 로그인 우회 없음 재확인.
- **대상 파일:** `alpha-mobile/app/(tabs)/*`, `src/ui/ConnectionPill/EmptyState/Skeleton`, `src/lib/config.ts`, 인증 흐름(`/api/auth/login`·refresh).
- **세부 체크리스트:**
  - [ ] 오프라인 시 "연결 실패" 표시 + 입장 차단(우회 금지, INTEGRATION_CONFIG §2).
  - [ ] 401 → refresh → 재시도, 실패 시에만 로그아웃.
  - [ ] 빈/로딩/에러 상태 컴포넌트 일관 적용.
- **완료판정:** 5화면 표준 상태 처리 + tsc EXIT 0 + 로그인 우회 코드 0건.
- **검증:** tsc + `grep -rn "bypass\|mockLogin\|가짜" alpha-mobile/src alpha-mobile/app | wc -l` → 0(또는 주석만).
- **의존성:** D22.

## Day 24 — EAS 빌드(preview APK) — 서명 전

- **목표:** EAS preview 프로필로 unsigned/디버그 서명 APK 산출(스토어 전 배포·테스트용).
- **대상 파일:** `alpha-mobile/eas.json`(preview/production 프로필), `alpha-mobile/app.json`(권한/아이콘/스플래시), `.github/workflows/mobile-ci.yml`(`eas build --platform android --profile preview` L68 이미 있음).
- **세부 체크리스트:**
  - [ ] `eas.json` preview 프로필에 Render URL(`EXPO_PUBLIC_API_URL`/`EXPO_PUBLIC_WS_URL`) 주입 확인.
  - [ ] app.json 권한/버전코드/패키지명 정리.
  - [ ] `eas build --platform android --profile preview` 실행(계정 로그인 필요).
  - [ ] APK 설치→로그인→예약매매 등록 스모크.
- **완료판정:** preview APK 산출물 URL 확보 + 실기기 설치 후 로그인 성공.
- **검증:** `wsl.exe -d ubuntu -e bash -c "cd .../alpha-mobile && eas build --platform android --profile preview --non-interactive --no-wait"` → 빌드 링크.
- **의존성:** D23, **B8**(EAS 계정).

## Day 25 — 결제 연동(토스페이먼츠 빌링키/세틀뱅크 가상계좌) — 백엔드

- **목표:** 구독 결제(정기 빌링키 또는 가상계좌 입금)를 라이센스 발급과 연결.
- **대상 파일:**
  - `alpha-backend/app/services/toss_payment_service.py`(`issue_billing_key` L79, `charge_billing_key` L107, `confirm_payment` L151, `cancel_payment` L180).
  - `alpha-backend/app/api/routes/payment.py`(`/virtual-account/issue` L39, `/webhook/settlebank` L57, `/prices` L124, `/manual-extend` L109).
  - `alpha-backend/app/models/payment.py`.
- **세부 체크리스트:**
  - [ ] 토스 빌링키 발급→정기결제→라이센스 생성 연결(테스트 키 `test_sk_*`).
  - [ ] 세틀뱅크 가상계좌 발급 + 입금 웹훅(`/webhook/settlebank`) 검증(서명 확인).
  - [ ] 결제 실패/취소/환불 흐름.
  - [ ] 가격표(`/prices`)와 플랜 매핑.
- **완료판정:** 테스트 키로 결제 1건 승인 → 라이센스 발급까지 E2E.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "payment or toss or settlebank or billing"`
- **의존성:** D6, **B7**(실키는 나중, 테스트키 선행).

## Day 26 — 라이센스 발급 → 만료 잠금 → 갱신 흐름 마감

- **목표:** 라이센스 수명주기(발급/만료 임박 알림/만료 계정 잠금/갱신)를 결제·알림과 연결.
- **대상 파일:**
  - `alpha-backend/app/services/license_service.py`(`create_license` L26, `check_expiry_status` L66, `lock_expired_accounts` L96, `renew_license` L191, `upgrade_subscription` L160).
  - `alpha-backend/app/services/license_reminder.py`, `trial_expiry_scheduler.py`(`run_trial_expiry_loop` — main.py L125), `app/api/routes/trial.py`·`license_reminder_admin.py`.
- **세부 체크리스트:**
  - [ ] 결제(D25) 성공 → `create_license`/`renew_license` 호출.
  - [ ] 만료 임박 알림(D19–D20 채널) 연결.
  - [ ] `lock_expired_accounts` 가 만료 계정의 예약매매/인스턴스 정지.
  - [ ] 업그레이드(플랜 상향) 프로레이션.
- **완료판정:** 발급→만료→잠금→갱신 E2E 통과. 만료 시 실주문 차단 확인(법적/안전).
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "license or trial or expiry"`
- **의존성:** D25.

## Day 27 — 온보딩 플로우 + 첫 실거래 유도

- **목표:** 신규 가입→키 등록→첫 예약매매 등록까지 온보딩 스텝을 기록·측정하고 UI에 반영.
- **대상 파일:**
  - `alpha-backend/app/services/onboarding_service.py`(`record_step` L49, `get_user_progress` L87, `activation_funnel` L145, `time_to_first_real_trade` L202).
  - `alpha-backend/app/api/routes/onboarding.py`, 모바일 온보딩 화면.
- **세부 체크리스트:**
  - [ ] 온보딩 스텝(가입/이메일인증/브로커키/첫전략) 기록 이벤트 연결.
  - [ ] 진행률 API를 모바일/어드민에 노출.
  - [ ] 활성화 퍼널·첫 실거래 소요 지표(어드민 D21과 연동).
- **완료판정:** 온보딩 스텝 기록·조회 동작 + 퍼널 지표 산출.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q -k "onboarding or activation or funnel"`
- **의존성:** D22.

## Day 28 — EAS production 빌드(AAB) + 서명 + 데스크톱 자동업데이트

- **목표:** production AAB(Google Play용) 서명 빌드 + 데스크톱 electron-updater 자동업데이트.
- **대상 파일:** `alpha-mobile/eas.json`(production 프로필), Android keystore(B8), `alpha-desktop/`(electron-builder), `alpha_system/electron-builder.yml`, `.github/workflows/desktop-ci.yml`.
- **세부 체크리스트:**
  - [ ] production 프로필 AAB 빌드 + 서명(keystore).
  - [ ] 데스크톱 electron-updater 연결(수동 EXE 교체 제거 — 구버전 대비 개선).
  - [ ] 버전코드/빌드번호 증가 규칙.
- **완료판정:** 서명된 AAB 산출 + 데스크톱 자동업데이트 동작(스테이징 피드).
- **검증:** `eas build --platform android --profile production` 링크 + 데스크톱 빌드 산출물.
- **의존성:** D24, **B8**.

## Day 29 — 전체 회귀 + 실주문 최종 스모크 + 스테이징 부하 확인

- **목표:** 출시 전 전체 회귀(pytest/E2E) + 실KIS 모의/코인 실주문 최종 스모크 + staging 안정성.
- **대상 파일:** 전 백엔드 + `e2e_advanced_strategy.py`·`e2e_kis_mock_trade.py`·`e2e_order_flow.py`·`e2e_scheduled_trade.py`·`e2e_renewal_test.py`.
- **세부 체크리스트:**
  - [ ] `pytest -q` 실패 수 ≤ 베이스라인(52) — 리뉴얼 회귀 0.
  - [ ] `e2e_advanced_strategy.py` exit 0(신규 전략 포함).
  - [ ] (키) `e2e_kis_mock_trade.py` 실모의 주문→체결→취소 성공.
  - [ ] staging에서 예약매매 실루프가 슬립 없이 도는지(유료 플랜/keep-alive).
  - [ ] 감사로그가 모든 실주문에 기록됨 확인.
- **완료판정:** 회귀 0 + 고급전략 E2E 통과 + 실모의 주문 성공 + 감사로그 완비.
- **검증:** `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q; .venv/bin/python e2e_advanced_strategy.py; echo exit=$?`
- **의존성:** D1–D28.

## Day 30 — 출시 준비 마감 + main 머지 게이트 체크리스트

- **목표:** 출시 체크리스트 100% 채우고, renewal → main 머지/프로덕션 배포 승인 게이트 통과(사장님 최종 승인 후 실행).
- **대상 파일:** `INTEGRATION_CONFIG.md`, `FABLE5_RENEWAL_HANDOFF.md`, 이 로드맵, 배포 스크립트(`deploy.sh`), Render main 서비스.
- **세부 체크리스트(출시 게이트):**
  - [ ] staging 전 기능 검증 완료(W1–W4 종료 게이트 전부 GREEN).
  - [ ] 프로덕션 env 전량 등록 + Postgres 유료 + 유휴 슬립 없음.
  - [ ] 실브로커 실주문(실계좌 소액) 1건 성공 + 감사로그.
  - [ ] 결제/라이센스/온보딩 프로덕션 키 전환.
  - [ ] 모바일 AAB 스토어 업로드 + 데스크톱 서명/배포 + 어드민/웹 CI env 주입.
  - [ ] 보안: 하드코딩 시크릿 0, 키 로테이션 완료, CORS 정리.
  - [ ] 법적: 모든 실주문이 ScheduledStrategy(사전동의) 경로 + 감사로그 확인.
  - [ ] **사장님 최종 승인** 후에만 `FINQ_AI` → `main` 머지(Render autoDeploy).
- **완료판정:** 출시 체크리스트 100% + 사장님 승인 → main 머지 → 프로덕션 `/api/health` 200 + 실거래 정상.
- **검증:** `curl https://alpha-system-backend.onrender.com/api/health` (프로덕션) + 실계좌 스모크 주문.
- **의존성:** D29 + **모든 B 블로커 해소** + 사장님 승인(배포권한).

> **W4 종료 게이트 = 출시:** APK/AAB 서명 산출 + 결제 1건 E2E + 라이센스 수명주기 + 출시 체크리스트 100% + 사장님 승인 후 main 머지.

---

## 3. 코드 근거 요약 (남은 작업이 실제로 걸려있는 위치)

| 남은 작업 | 현재 상태(파일:함수) | 해야 할 것 |
|---|---|---|
| KIS 접수=체결 정밀화 | `hantu_broker.py:buy L122/sell L143` — `rt_cd=="0"` 시 `filled_qty=qty` 반환(접수를 체결로 간주) | 체결조회 TR 추가(D2) |
| 분할매수/매도 | 로직은 `sell_strategy.py:_check_split_sell L191`(구 SellStrategyEngine, 예약매매 미연결) | ScheduledStrategy로 이식(D7–D8) |
| 신용거래 | `hantu_broker.py:buy L122`(신용 파라미터 없음), 모델 필드 없음 | 모델·TR 파라미터(D11) |
| MACD/MA/BB 진입 | `indicators.py:macd L53/sma L6/ema L14/bollinger_bands L80`(함수 준비됨), `scheduled_strategy_engine.py:_entry_met L138`(rsi_below만 처리) | `_entry_met` 분기 추가(D9–D10) |
| 키움 조건검색 | `bridge_server.py`(OnReceiveCondition 콜백 없음 — L165~168엔 TrData/RealData/ChejanData만), `kiwoom_bridge_broker.py:class L34` | 조건검색 콜백·업링크(D12–D13) |
| OCX 역방향 터널 | `bridge_relay.py:run_bridge_relay`(main.py L144 등록), `/ws/broker`(INTEGRATION_CONFIG §3) | 세션 매핑 검증(D14) |
| 홈페이지 가입훅 | `_homepage_cafe24/hooks/crm_ingest_hook.php`(46줄), `gnuboard_ingest.py:ingest_signup L47` | 배포·검증(D15) |
| 고객별 수익 | `profit_aggregator.py:recompute_all_profits L92 / loop L115`(main.py L181), `admin_monitor.py:/profit/by-member L220` | 파이프라인 검증(D16–D17) |
| 보안 로테이션 | ✅ 코드 env 이전 완료(D18) — 남은 것: 값 교체(FTP 비번·API키·텔레그램 토큰, B6) 후 TODO 폴백 제거 | 값 교체(사장님) |
| 결제 | `toss_payment_service.py`(billing/confirm/cancel 준비), `payment.py:/webhook/settlebank L57` | 라이센스 연결(D25–D26) |
| EAS 빌드 | `.github/workflows/mobile-ci.yml:eas build preview L68`, `alpha-mobile/eas.json` | preview→production 서명(D24/D28) |

---

## 4. 상호참조

- 근거 문서: `alpha_system/FABLE5_RENEWAL_HANDOFF.md`, `alpha_system/INTEGRATION_CONFIG.md`, `alpha_system/ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md`, `alpha_system/OCX_COMMUNICATION_ANALYSIS_v1.md`.
- 후속 HANDOFF 문서(작성 시 참조 권장): `02_*`(아키텍처/데이터모델), `03_*`(브로커/실매매 상세), `04_*`(홈페이지/CRM), `05_*`(빌드/배포/출시). 이 로드맵의 각 Day는 그 문서들의 해당 섹션과 1:1로 연결되도록 파일:함수 근거를 명시했다.
