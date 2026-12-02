# 04 · 매매환경 (TRADING ENVIRONMENT)

> 인수인계 대상: 이 문서 하나로 알파시스템 백엔드의 **실매매 환경 전체**(자산군·거래소·어댑터·환경변수·주문경로·예약매매 파라미터·배포·검증)를 이해하고 실서비스까지 끌고 갈 수 있어야 한다.
> 모든 근거는 실제 코드(`파일경로:심볼`)에 기반한다. 브랜치 `FINQ_AI`, 백엔드 루트 `alpha-backend/`.
>
> **경고**: 라이브 `main` = 옛 v19 (Render 자동배포). **검증 전 renewal 을 main 에 머지/배포 금지.**
> 상호참조: `01_ARCHITECTURE.md`(전체구조), `02_CONNECTIONS/INTEGRATION_CONFIG.md`(클라이언트 배선), `03_STRATEGY.md`(전략 로직), `05_DEPLOY.md`(배포), `06_LEGAL.md`(법적준수). *(문서 번호는 프로젝트 컨벤션 기준 — 실제 파일명 상이 시 목차 참고)*

---

## 0. TL;DR — 실매매가 실제로 나가는 순간

| 경로 | 파일:함수 | 실브로커로 나가는가? | 비고 |
|---|---|---|---|
| `/api/order/buy`·`/sell` | `app/api/routes/order.py:_create_order` | ❌ (모의/페이퍼 계좌) | 로컬 `Account.cash_balance` 차감 + `order_engine` 큐. 실제 증권사 API 호출 아님. |
| `/api/instances/{id}/order` | `app/api/routes/instances.py:place_order_on_instance` | ✅ `is_mock=False` 이면 실주문 | UnifiedRegistry 로 자산군 어댑터 디스패치 → `broker.buy/sell/buy_limit/create_order`. |
| ScheduledStrategy 엔진 | `app/engine/scheduled_strategy_engine.py:_evaluate_one` | ✅ `inst.is_mock=False` 이면 실주문 | **합법 자동매매 경로**(사전동의). 30초/10초 폴링, `_execute_entry`/`_execute_exit`. |

**핵심 스위치**: `TradingInstance.is_mock` (`app/models/models.py:303`). `False` → 실전 서버·실전 TR ID. `True` → 모의 서버·모의 TR ID. 세션은 모의/실전을 절대 공유하지 않음 (`broker_registry.py:_session_key`, mode 접미사).

---

## 1. 자산군 × 거래소 매트릭스

라우팅 근거: `app/adapters/unified_registry.py:UnifiedRegistry.asset_class_for` + `get_adapter` / `get_adapter_async`.
자산군은 `TradingInstance.asset_class` (`stock`/`us_stock`/`crypto`/`spot`/`futures`) 또는 `broker_type` → `asset_class_for()` 로 결정.

### 1.1 stock — 국내주식

| 항목 | 내용 |
|---|---|
| broker_type | `kiwoom` `hantu`(=KIS 한투) `kis` `ebest`(LS증권) `daishin` `nh` `samsung` `mirae` `toss` `db` `mock` (`unified_registry.py:STOCK_BROKERS`) |
| 연결 방식 | `connection_type` 컬럼 (`models.py:306`): `openapi`(REST/WS, 키 직접입력) 또는 `ocx`(사용자 PC Bridge) |
| **openapi 어댑터** | KIS 한투: `app/adapters/hantu_broker.py:HantuBroker`. 표준 KIS 브로커: `app/brokers/koreainvestment.py:KoreaInvestment`. 그 외: `app/adapters/{kiwoom,ebest,daishin,nh,samsung,mirae,toss,db}_broker.py` |
| **ocx 어댑터** | `app/adapters/kiwoom_bridge_broker.py:KiwoomBridgeBroker` (모든 국내주식 공용 — `unified_registry.py:BRIDGE_OCX_BROKERS`) |
| 필요 키(openapi) | KIS: `app_key`, `app_secret`, `account_no`(계좌 8+2자리). 발급처: KIS 개발자센터(apiportal.koreainvestment.com), 각 증권사 오픈API 포털 |
| 필요 키(ocx) | **API 키 불필요.** 사용자 PC 에서 영웅문/eFriend Plus 로그인 + 공인인증서. Bridge 가 OCX 호출 대행 (`bridge_server.py`) |
| 모의 엔드포인트 | KIS `https://openapivts.koreainvestment.com:29443` (`hantu_broker.py:9 MOCK_URL`, `koreainvestment.py:48 BASE_URL_PAPER`) |
| 실전 엔드포인트 | KIS `https://openapi.koreainvestment.com:9443` (`hantu_broker.py:8 BASE_URL`) |
| is_mock 동작 | TR ID 분기: 매수 `VTTC0802U`(모의)/`TTTC0802U`(실전), 매도 `VTTC0801U`/`TTTC0801U`, 잔고 `VTTC8434R`/`TTTC8434R`, 정정취소 `VTTC0803U`/`TTTC0803U` (`hantu_broker.py:93~204`, `koreainvestment.py:62~71`). **DB증권**은 `VTTS*`/`TTTC*` (`db_broker.py:51~162`) |
| 정정·취소 | KIS `order-rvsecncl` (`RVSE_CNCL_DVSN_CD=01`정정 `=02`취소) — `hantu_broker.py:167`(modify)/`:198`(cancel), `db_broker.py:134`/`:157`. 실패 시 정직하게 `success=False` |

### 1.2 us_stock — 해외주식 (Alpaca)

| 항목 | 내용 |
|---|---|
| broker_type | `alpaca` `tdameritrade` `ibkr` `schwab` (`unified_registry.py:US_STOCK_BROKERS`) — **현재 구현: Alpaca 만** |
| 어댑터 | `app/adapters/alpaca_broker.py:AlpacaBroker` |
| 필요 키 | `app_key`(API Key ID), `app_secret`(Secret Key). 발급처: alpaca.markets 대시보드 |
| 모의 엔드포인트 | `https://paper-api.alpaca.markets` (`alpaca_broker.py:41 PAPER_BASE`) |
| 실전 엔드포인트 | `https://api.alpaca.markets` (`alpaca_broker.py:42 LIVE_BASE`) |
| 데이터 | `https://data.alpaca.markets` (`alpaca_broker.py:43 DATA_BASE`) |
| is_mock 동작 | `AlpacaBroker._base()` (`alpaca_broker.py:55`)가 `is_mock` 로 PAPER/LIVE 선택. `connect()`(`:67`)가 계좌조회로 인증 검증 |

### 1.3 crypto — 국내 코인 (업비트/빗썸/코인원)

| 항목 | 내용 |
|---|---|
| broker_type | `upbit` `bithumb` `coinone` (`unified_registry.py:CRYPTO_BROKERS`) |
| 팩토리 | `app/adapters/crypto_factory.py:get_crypto_exchange` |
| 어댑터 | `app/adapters/upbit_adapter.py:UpbitAdapter`, `bithumb_adapter.py:BithumbAdapter`, `coinone_adapter.py:CoinoneAdapter` |
| 필요 키 | `access_key`, `secret_key`(코인원은 access_token). 발급처: 각 거래소 Open API 페이지. **거래소에 서버 공인 IP 화이트리스트 등록 필수** |
| 엔드포인트 | 업비트 `https://api.upbit.com/v1` (WS `wss://api.upbit.com/websocket/v1`), 빗썸 `https://api.bithumb.com`, 코인원 `https://api.coinone.co.kr` (WS `wss://pub-api.coinone.co.kr/ws`) |
| is_mock 동작 | **코인 거래소는 모의서버 없음.** is_mock=True → 모의 어댑터(mock) 경로 또는 실주문 skip. 실거래는 `is_mock=False` + 실키. 현재가는 `CryptoTicker.trade_price` 필드 (`upbit_adapter.py:117`, `bithumb_adapter.py:113`, `coinone_adapter.py:114`) |
| ★ 버그 이력 | (2026-07 수정) sync `get_adapter` 는 `connect(async)` 불가 → 키만 주입(`_inject_crypto_keys`, `unified_registry.py:28`). async `get_adapter_async` (`:265`)는 `connect()` 수행 안 하면 **전 주문 401**. 반드시 async 경로/`/api/crypto/order` 사용. 현재가는 `trade_price` 우선 추출 (`scheduled_strategy_engine.py:74`) |

### 1.4 spot — 글로벌 코인 현물 (CCXT)

| 항목 | 내용 |
|---|---|
| broker_type | `binance_spot` `bybit_spot` `okx_spot` `coinbase` `kraken` `kucoin` (`unified_registry.py:SPOT_BROKERS`) |
| 어댑터 | `app/adapters/spot_ccxt_adapter.py:SpotCCXTAdapter` (`defaultType: "spot"`, `:59`) |
| broker_type 매핑 | `binance_spot` → ccxt id `binance` (`_spot` 접미사 제거, `unified_registry.py:170`) |
| 필요 키 | `api_key`, `secret`. 발급처: 각 거래소 API 관리 |
| is_mock 동작 | 표준 CCXT — 거래소 testnet/sandbox 지원 시 사용. `create_order`(`spot_ccxt_adapter.py:123`) |

### 1.5 futures — 글로벌 코인 선물/무기한 (CCXT)

| 항목 | 내용 |
|---|---|
| broker_type | `tapbit` `bybit` `okx` `binance` `binance_futures` (`unified_registry.py:CCXT_BROKERS`) |
| 어댑터 | `app/adapters/ccxt_adapter.py:CCXTAdapter` (`defaultType: "future"`, `:78`) |
| 필요 키 | `api_key`, `secret` |
| is_mock 동작 | CCXT sandbox/testnet. `create_order`(`ccxt_adapter.py:150`), `fetch_ticker` |

> **표준 메서드 규약** — 모든 어댑터가 통일 시그니처 제공(자산군별 분기는 엔진이 담당):
> - stock/us_stock: `buy(sym, qty:int, price, order_type)` / `sell(...)` / `get_quote(code)` / `get_balance()`
> - crypto: `buy_limit(market, price, vol)` / `buy_market(market, vol)` / `sell_limit` / `sell_market` / `get_ticker(market)` / `get_balance()`
> - spot/futures: `create_order(sym, side, qty, price, order_type)` / `fetch_ticker(sym)` / `get_balance()`
> 근거: `scheduled_strategy_engine.py:_place_buy(:271)`, `_execute_exit(:344)`, `instances.py:place_order_on_instance(:383~405)`.

---

## 2. 환경변수 전수 표

근거: `app/core/config.py:Settings` (pydantic-settings, `.env` 로드, `extra="ignore"`) + 전 코드 `os.getenv`/`os.environ` grep.
설정위치: 로컬은 `alpha-backend/.env`, 프로덕션은 **Render Dashboard → Environment**.

### 2.1 필수 (프로덕션에서 반드시 설정 — 미설정 시 보안/기능 사고)

| 이름 | 용도 | 미설정 시 동작 | 근거 |
|---|---|---|---|
| `SECRET_KEY` | JWT(HS256) 서명 키 | 하드코딩 dev 기본값 사용 → **토큰 위조 위험** | `config.py:52` |
| `ENCRYPTION_KEY` | 증권사 API Key 저장 암호화(AES-256) | None → 저장 암호화 불가/fallback | `config.py:65` |
| `BROKER_ENCRYPT_KEY` | 증권사 자격증명 암호화(자동로그인). 미설정 시 `ENCRYPTION_KEY` fallback | 하드코딩 `alphasystem2026key!` | `config.py:71`, `exchange_credential.py:31` |
| `INSTANCE_ENCRYPT_KEY` | **인스턴스 api_key/secret Fernet 암복호화** (44자 base64) | 고정 dev 기본키 사용(경고). **잘못된 키면 fail-fast 기동실패** | `instance_manager.py:26,_build_fernet` |
| `CRYPTO_ENCRYPT_KEY` | 코인 거래소 자격증명 암호화. 미설정 시 `BROKER_ENCRYPT_KEY` fallback | 하드코딩 기본값 | `exchange_credential.py:31` |
| `DATABASE_URL` | DB 연결. 로컬 SQLite / 프로덕션 Postgres | `sqlite:///./alpha.db` | `config.py:44` |
| `ALPHA_ADMIN_SERVER_TOKEN` | 어드민 서버 간 인증 토큰 | `""` → 어드민 서버 API 인증 실패 | `admin_config.py` 등 |
| `BRIDGE_INTERNAL_TOKEN` | 브리지 릴레이 내부 인증 | `dev-local` (약한 기본값) | `bridge_internal.py`/`bridge_relay.py` |

**Fernet 키 생성**: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` → `INSTANCE_ENCRYPT_KEY`/`BROKER_ENCRYPT_KEY`/`CRYPTO_ENCRYPT_KEY` 에 주입.

### 2.2 증권사/거래소 관련

| 이름 | 용도 | 기본값 | 근거 |
|---|---|---|---|
| `KIS_APP_KEY` `KIS_APP_SECRET` `KIS_ACCOUNT_NO` | KIS 시스템 계정(헬스체크/E2E/WS) | `""` | `healthcheck.py`, `brokers_test.py`, `kis_websocket.py`, `e2e_kis_mock_trade.py` |
| `KIS_USE_MOCK` | KIS 모의/실전 토글 | `true` | `brokers_test.py`, `kis_websocket.py` |
| `HANTU_API_URL` | KIS base URL override | `https://openapi.koreainvestment.com:9443` | `healthcheck.py`,`brokers_test.py` |
| `KIWOOM_API_URL` | 키움 base | `https://openapi.kiwoom.com` | grep |
| `EBEST_API_URL` | LS/이베스트 base | `https://openapi.ls-sec.co.kr:8080` | grep |
| `DAISHIN_API_URL` | 대신 base | `https://openapi.daishin.com` | grep |
| `NH_API_URL` | NH base | `https://apigw.nhqv.com` | grep |
| `SAMSUNG_API_URL` | 삼성 base | `https://openapi.samsungpop.com` | grep |
| `MIRAE_API_URL` | 미래 base | `https://openapi.miraeasset.com` | grep |
| `TOSS_API_URL` | 토스 base | `https://openapi.toss.im` | grep |
| `DBFIN_API_URL` | DB금투 base | `https://openapi.db-fi.com` | grep |
| `HEALTHCHECK_BROKERS_ENABLED` | 브로커 헬스체크 루프 on/off | `0` | grep |

### 2.3 브리지(OCX) 관련

| 이름 | 용도 | 기본값 | 근거 |
|---|---|---|---|
| `KIWOOM_BRIDGE_URL` | 사용자 PC Bridge HTTP | `http://localhost:5000` | `kiwoom_bridge_broker.py:31` |
| `KIWOOM_BRIDGE_HTTP` | Bridge HTTP(별칭) | `http://127.0.0.1:5000` | grep |
| `KIWOOM_BRIDGE_WS` | Bridge WebSocket | `ws://127.0.0.1:5001` | grep |
| `OCX_BRIDGE_URL` | OCX Bridge base | `http://localhost:5000` | grep |
| `OCX_BRIDGE_TIMEOUT_SEC` | OCX 호출 타임아웃(초) | `3` | grep |

### 2.4 그누보드 / 홈페이지 연동

| 이름 | 용도 | 기본값 | 근거 |
|---|---|---|---|
| `GNUBOARD_DB_URL` | 그누보드 MySQL(카페24). 미설정 시 `/api/gnuboard/*` **503** | None | `config.py:49` |
| `GNUBOARD_SECRET_KEY` | 그누보드 유입 훅 서명 검증 | `""` | grep |
| `SSO_COOKIE_DOMAIN` | SSO 쿠키 도메인 | `""` | grep |

### 2.5 알림 (선택 — 미설정 시 silent skip)

| 이름 | 용도 | 근거 |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` `TELEGRAM_ALERT_CHAT_ID` | 관리자 텔레그램 체결/시장 알림 | `config.py:74~75`, grep |
| `TELEGRAM_REPORT_CHAT_ID` `TELEGRAM_WEBHOOK_SECRET` | 리포트/웹훅 | grep |
| `SENDGRID_API_KEY` `SENDGRID_FROM_EMAIL` | 이메일(가입/인증). 기본 발신 `noreply@alphasystem.kr` | grep |
| `SMTP_HOST/PORT/USER/PASSWORD/FROM` | SMTP fallback | grep |
| `ALIGO_API_KEY` `ALIGO_USER_ID` `ALIGO_SENDER` | 알리고 문자(SMS) | grep |
| `FIREBASE_CREDENTIALS_JSON` `FCM_ADMIN_TOKENS` | FCM 푸시 | grep |
| `SLACK_WEBHOOK_URL` `DISCORD_WEBHOOK_URL` | 운영 알림 | grep |
| `SENTRY_DSN` `SENTRY_TRACES_SAMPLE_RATE` | 에러 트래킹(기본 0.1) | grep |

### 2.6 결제 / 소셜로그인 / 스토리지 / AI

| 이름 | 용도 | 근거 |
|---|---|---|
| `TOSS_PAYMENTS_SECRET_KEY` | 토스페이먼츠 결제 | grep |
| `SETTLEBANK_MID` `SETTLEBANK_KEY` | 세틀뱅크 결제 | grep |
| `KAKAO_*` `NAVER_*` `GOOGLE_*` (client_id/secret/redirect_uri) | 소셜 로그인 | grep |
| `AWS_S3_BUCKET` `AWS_ACCESS_KEY_ID` `AWS_SECRET_ACCESS_KEY` `AWS_REGION`(기본 ap-northeast-2) | **감사로그 S3 업로드**(설정 시 자동 활성) | `audit_service.py:59~72` |
| `R2_ENDPOINT/BUCKET/ACCESS_KEY/SECRET_KEY/PUBLIC_URL` | Cloudflare R2 스토리지 | grep |
| `ANTHROPIC_API_KEY` `ANTHROPIC_MODEL`(기본 claude-sonnet-4-5) `OPENAI_API_KEY` | AI 기능 | grep |
| `CORS_ORIGINS` `CORS_ORIGIN_REGEX` | CORS 허용(콤마/JSON). **프로덕션 `*` 금지** | `config.py:87~135` |
| `APK_FILE_PATH` `APK_DOWNLOAD_URL` `APK_FILENAME` | APK 배포 | `config.py:80~82` |
| `ALPHA_SKIP_SCHEDULERS` | `=1` 이면 lifespan 스케줄러 전부 skip(테스트) | `main.py:114` |

---

## 3. 실주문 경로 상세

### 3.1 `/api/order/*` — 모의/페이퍼 (실브로커 아님)
- `app/api/routes/order.py:_create_order(:31)`. 5단계 검증(`order_validator`) → 로컬 `Account.cash_balance` 차감 → `order_engine.create_and_enqueue` → WS 브로드캐스트.
- **증권사 API 를 직접 호출하지 않는다.** UI 데모/페이퍼용. 실거래에 쓰지 말 것.

### 3.2 `/api/instances/{id}/order` — 실전 (수동 실주문)
- `app/api/routes/instances.py:place_order_on_instance(:309)`.
- 흐름: 인스턴스 소유권 확인 → 런타임 broker 조회(`instance_manager._runtime`) → 없으면 `UnifiedRegistry.get_adapter`(sync) → 실패 시 `get_adapter_async`(자격증명 복호화 `_decrypt` 후 연결) → 자산군별 메서드 호출(`:383~405`).
- **`inst.is_mock=False` + 유효한 키면 실브로커로 실주문 나감.** 성공 판정: dict 는 `id/order_no/uuid` 존재, 객체는 `.success`(기본 False, 성공가정 금지, `:424~429`).
- mock 모드는 broker state 를 `instance.config['mock_state']` 로 영속(`:410`).

### 3.3 ScheduledStrategy 엔진 — 실전 자동매매 (합법 경로)
- `app/engine/scheduled_strategy_engine.py`. `main.py` lifespan 에서 `run_scheduled_strategy_loop`(`:787`) 를 `asyncio.create_task`(`main.py:151~152`) 로 상시 기동.
- 폴링: 활성전략 없으면 **30초**(`POLL_INTERVAL_SEC`), `entered` 있으면 **10초**(`ENTERED_POLL_SEC`, `:31~32`).
- `_evaluate_one(:620)`: 만료체크(tz-aware 보정 `:629`) → 인스턴스+broker 확보(`get_adapter_async`, `inst.is_mock`/`api_key_enc` 복호화 → **실전이면 실브로커**) → 현재가(`_get_current_price:49`) → 진입/매도 평가.
- 진입: `_entry_met(:138)` 충족 → `_execute_entry(:284)` → `_place_buy(:271)` 자산군 분기 → 성공 시 DB status=`entered`, 감사로그(`_audit_real_order:593`).
- 매도(entered): **순서 = 종가매도 → 물타기 → 절반매도 → 전량청산**(`:697~744`). `_execute_exit(:344)` 는 **주문 성공 확인 후에만** `exited` 기록(2026-07 수정 `:370`).

> **실브로커로 나가는 조건 한 줄 요약**: `inst.is_mock=False` AND (openapi: `api_key_enc`+`api_secret_enc` 존재 / ocx: 사용자 PC Bridge 가동). 아니면 mock 어댑터로 대체되어 실주문 안 나감.

---

## 4. 예약매매 조건 파라미터 전수

스키마 근거: `app/api/routes/scheduled_strategy.py:ScheduledStrategyCreate(:41)` (Pydantic 검증범위).
모델 근거: `app/models/models.py:ScheduledStrategy(:408)`.
실행 근거: `app/engine/scheduled_strategy_engine.py`.

### 4.1 종목/라우팅
| 파라미터 | 의미 | 기본 | 검증범위 | 실행 |
|---|---|---|---|---|
| `asset_class` | 자산군 | (필수) | `stock\|us_stock\|crypto\|spot\|futures` | 어댑터 라우팅 |
| `symbol` | 종목코드 | (필수) | — | `005930`/`BTC/KRW`/`BTCUSDT` |
| `venue` | 한국주식 거래소 라우팅 | `auto` | `krx\|nxt\|auto`(SOR) | stock 만 의미 |

### 4.2 진입 조건
| 파라미터 | 의미 | 기본 | 검증범위 | 실행 |
|---|---|---|---|---|
| `entry_condition_type` | 진입 조건 종류 | `price_below` | `price_below\|price_above\|rsi_below\|market` | `_check_entry_condition(:89)` / `_entry_met(:138)` |
| `entry_value` | 조건 기준값(가격 or RSI) | `0.0` | market 외 `>0` 필수 | `price_below`=현재가≤값, `price_above`=현재가≥값, `rsi_below`=RSI≤값(기본30), `market`=즉시 |
| `entry_size_type` | 진입 사이즈 단위 | `usdt` | `usdt\|krw\|shares\|percent_balance` | `_calc_qty(:244)` |
| `entry_size_value` | 진입 사이즈 값 | (필수, `>0`) | `>0` | `usdt/krw`=금액÷현재가, `shares`=주수, `percent_balance`=(잔고×%)÷현재가(잔고조회 실패시 **0=보류**, 오주문 방지) |

- **rsi_below**: 최근 종가로 RSI 계산. stock=FinanceDataReader 종가, crypto=어댑터 캔들. `_recent_closes(:103)` → `app/engine/indicators.py:rsi`. 데이터<16 이면 진입 보류.

### 4.3 매도 조건 (OR — 하나라도 충족 시 청산)
| 파라미터 | 의미 | 기본 | 검증범위 | 실행 |
|---|---|---|---|---|
| `take_profit_pct` | +N% 익절 | `2.0` | — | `_check_exit_condition(:152)` |
| `stop_loss_pct` | -N% 손절 | `1.5` | — | 보유선 미설정 시 적용 |
| `trailing_arm_pct` | +N% 도달 후 트레일링 활성 | None | — | 고가 추적(`_high_prices`) |
| `trailing_distance_pct` | 트레일링 되돌림 폭 | None | — | `trail_floor=고가×(1-dist%)` |
| `use_market_exit` | 매도 시장가 여부 | `True` | — | True=시장가(체결우선), False=지정가 |

### 4.4 차수 물타기 (DCA) — 구버전 tb_multi 이식
| 파라미터 | 의미 | 기본 | 검증범위 | 실행 |
|---|---|---|---|---|
| `dca_max_tiers` | 최대 차수(limit_step). 1=단발 | `1` | `1~10` | `_dca_should_add(:451)` |
| `dca_drop_pct` | 직전 차수 체결가 대비 하락% 트리거(dgap). 0=비활성 | `0.0` | `0~50` | `trigger=직전체결가×(1-drop%)` |
| `dca_multiplier` | 차수별 매수금액 배수(multi). N차 크기=entry×배수^(N-1) | `1.0` | `1~10` | `_execute_dca_add(:464)`, 가중평균 평단 `_weighted_avg(:443)` |
| `dca_current_tier`* | (런타임) 체결된 차수 | 0 | — | — |
| `dca_last_fill_price`* | (런타임) 마지막 차수 체결가 | 0.0 | — | — |

### 4.5 절반익절 / 반복 / 보유선 / 종가
| 파라미터 | 의미 | 기본 | 검증범위 | 실행 |
|---|---|---|---|---|
| `half_sell_pct` | 평단 +N% 도달 시 보유의 절반 매도(나머지 보유) | None | `0.1~100` | `_execute_half_sell(:521)`, `half_sold`* 플래그로 1회만 |
| `recursive` | 전량청산 후 만료 전 재무장(반복) | `False` | — | `_maybe_recurse(:747)` |
| `recursive_max_cycles` | 최대 사이클(0=무제한) | `0` | `0~100` | `cycle_count`* 도달 시 중단 |
| `hold_line_pct` | 진입가 -N% 보유선. 위에서는 버팀, 이하 하드스탑(설정 시 stop_loss 대체) | None | `0.1~90` | `_check_exit_condition(:165)` `hold_line_stop` |
| `sell_at_close` | 장 마감 시각 시장가 청산(데이트레이딩, stock 만) | `False` | — | `_is_past_close_kst(:430)` |
| `close_time_kst` | 마감시각 HH:MM (KRX 15:20 / NXT 20:00) | `15:20` | `^([01]?\d\|2[0-3]):[0-5]\d$` | 상동 |

### 4.6 만료 / 사전동의 (법적 필수)
| 파라미터 | 의미 | 기본 | 검증범위 | 근거 |
|---|---|---|---|---|
| `expires_in_days` | 만료(일). 등록시점+N일 | `5` | `1~30` | `scheduled_strategy.py:253` |
| `consent_accepted` | **동의 체크박스(필수 True)** | (필수) | — | `:236` 400 if False |
| `consent_signature` | **사용자 서명(이름, ≥2자)** | (필수) | `min_length=2` | `:238` |
| `note` | 메모 | `""` | — | — |

*런타임 필드는 사용자가 입력하지 않고 엔진이 갱신.
상태 전이: `pending_entry → entered → exited` / `expired`(미체결 만료) / `cancelled`(취소) / `paused`(일시정지, note 마커 `[paused_from=…]`로 복귀). 엔진은 `pending_entry`/`entered` 만 폴링(`:794`).

---

## 5. 배포 / 운영

### 5.1 Render 배포
- 실행: `Procfile` = `web: uvicorn main:app --host 0.0.0.0 --port $PORT`.
- Render URL(현행 프로덕션): `https://alpha-system-backend.onrender.com` (WS `wss://…`). 근거: `INTEGRATION_CONFIG.md:10~11`. 5개 클라이언트가 각 `src/lib/config.ts` 에서 이 URL 로 배선.
- **절차(renewal 검증 배포)**:
  1. renewal 브랜치를 별도 Render staging 서비스(또는 별 서비스)로 배포. **라이브 main 자동배포 건드리지 말 것.**
  2. §2.1 필수 env + §2.2 KIS + §2.4 그누보드 + 필요한 알림 env 등록.
  3. `DATABASE_URL` = Render Postgres. Postgres 연결 확인 → §5.2 마이그레이션.
  4. `/api/health/detailed` (`health.py:21`)로 브로커/DB 상태 확인, `/api/health/ready`(`:35`)로 DB readiness.
  5. E2E(§6) 통과 후에만 main 머지 검토.

### 5.2 DB / 마이그레이션
- 로컬 SQLite `alpha.db`, 프로덕션 Postgres.
- Alembic: `alpha-backend/alembic/`, `alembic.ini`. 예약매매 신규 컬럼 마이그레이션: `scripts/migrate_strategy_columns.py`, 브로커 자격증명: `scripts/migrate_broker_credentials.py`.
- ★ tz 주의: SQLite 는 tz-naive 저장 → 엔진이 `.replace(tzinfo=utc)` 보정(`:630`). Postgres 는 tz-aware — `lifecycle_engine`/`automation_dispatcher` tz-aware 처리로 크래시 해결됨.

### 5.3 브리지 (broker_bridge — OCX 클라우드 토폴로지)
- 목적: 국내주식 OCX(영웅문 등)는 사용자 PC 에서만 실행 → 백엔드(클라우드)가 사용자 PC 로 역방향 접근.
- 사용자 PC: `broker_bridge/bridge_server.py`(PyQt5 QAxWidget, REST `:5000` / WS `:5001`, OnReceiveTrData/RealData/ChejanData). 실시간: `broker_bridge/kis_realtime_bridge.py`.
- 백엔드: `app/adapters/kiwoom_bridge_broker.py:KiwoomBridgeBroker` 가 `KIWOOM_BRIDGE_URL`(기본 localhost:5000)로 HTTP 호출. `connect()`(`:91`)는 `/health` 로 가동만 확인(app_key 무시). 릴레이: `app/services/bridge_relay.py:run_bridge_relay`(`main.py:144`), 내부 API `app/api/routes/bridge_internal.py`(`BRIDGE_INTERNAL_TOKEN` 인증).
- **TODO(로드맵)**: 클라우드↔사용자PC 역방향 터널 토폴로지 확정(현재는 localhost 가정). Bridge 미가동 시 실전 주문은 `connected=False` 경고(`unified_registry.py:235`).

### 5.4 감사로그 (audit_service — compliance 필수)
- `app/services/audit_service.py:log_order_audit(:91)`. 3중 영속: ① append-only JSONL(`AUDIT_LOG_DIR`, 기본 `logs/audit/audit_YYYY-MM-DD.jsonl`), ② DB(`OrderLog`), ③ S3(`AWS_S3_BUCKET` 설정 시).
- 실주문마다 자동 기록: ScheduledStrategy 엔진 `_audit_real_order(:593)`, BUY/SELL/CANCEL·SUCCESS/FAILED/ERROR.
- 조회 API: `app/api/routes/audit.py` — 본인 `/api/audit/my-orders`, `/my-timeline`, 관리자 `/admin/*`.

### 5.5 헬스체크
- `app/api/routes/health.py`: `/api/health`(간단), `/api/health/detailed`(브로커 9종+DB), `/api/health/ready`(readiness, DB engine), `/api/health/live`(liveness). 루트 `/health`, `/`(`main.py:371,361`).
- 백그라운드 헬스루프: `run_health_loop`(`main.py:119`), 브로커 헬스는 `HEALTHCHECK_BROKERS_ENABLED=1` 시.

---

## 6. 실주문 검증 절차

### 6.1 로컬 실행 / 테스트 기본
```bash
cd alpha-backend
# 서버
.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000     # 또는 python watchdog.py
# 유닛테스트 (스케줄러 skip)
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q
# 전자산군 고급전략 E2E (mock 배선 증명)
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python e2e_advanced_strategy.py
```

### 6.2 배선 검증 (키 없이 — mock 으로 실거래 경로 증명)
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python e2e_scheduled_trade.py
```
- `e2e_scheduled_trade.py`: mock broker 를 '연결된 broker' 로 대입, `_evaluate_one` 이 실제 진입/청산 체결하는지 검증. **PASS = 키만 넣으면 실매매 된다는 증명.**
- 완료 판정: 전략 status 가 `pending_entry→entered→exited` 로 진행, `entry_fill_price`/`realized_pnl` 기록.

### 6.3 KIS 모의투자 실API 검증 (모의 앱키 필요)
```bash
KIS_APP_KEY=... KIS_APP_SECRET=... KIS_ACCOUNT_NO=5012345601 \
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python e2e_kis_mock_trade.py
```
- `e2e_kis_mock_trade.py`: 실제 KIS 모의투자 서버(openapivts)로 토큰발급→시세→인스턴스(hantu, is_mock=True)→예약전략(사전동의)→`_evaluate_one` 실주문.
- 선택 env: `KIS_TEST_SYMBOL`(기본 005930), `KIS_TEST_QTY`(기본 1).
- 완료 판정: 로그 `connect(토큰발급)=True`, 현재가>0, 전략 entered/exited. 실패 시 키·계좌·**모의투자 신청 여부** 확인.

### 6.4 자산군별 실거래 체크리스트

| 자산군 | 준비물 | 인스턴스 설정 | 검증 커맨드/방법 | 완료 판정 |
|---|---|---|---|---|
| stock (KIS openapi) | KIS 모의→실전 앱키, 계좌 | `broker_type=hantu, asset_class=stock, connection_type=openapi, is_mock` | `e2e_kis_mock_trade.py`(모의) → 실전은 `is_mock=False`+실키+소액 1주 | 감사로그 SUCCESS + KIS 거래내역 대사 |
| stock (OCX Bridge) | 사용자 PC 영웅문+공인인증서, `실행_키움.bat` | `connection_type=ocx` | `/api/health` Bridge ok → `/api/instances/{id}/order` 1주 | Bridge `/order` 응답 + 영웅문 체결 |
| us_stock (Alpaca) | Alpaca API Key/Secret | `broker_type=alpaca, asset_class=us_stock` | paper(`is_mock=True`) 매수 → live 소액 | paper-api 응답 order id |
| crypto (업비트/빗썸/코인원) | access/secret + **서버 IP 화이트리스트** | `broker_type=upbit…, asset_class=crypto, is_mock=False` | `/api/crypto/order` 또는 async 경로 최소수량 | 401 없이 order uuid, `trade_price` 시세 |
| spot (CCXT) | 거래소 API key/secret | `broker_type=binance_spot…, asset_class=spot` | testnet → 실계정 소액 | `create_order` id |
| futures (CCXT) | 거래소 선물 API key/secret | `broker_type=bybit/okx/binance…, asset_class=futures` | testnet → 실계정 소액 | `create_order` id |

> 공통: 실전 전 반드시 ① `is_mock=False`, ② 최소수량/소액, ③ 감사로그(`logs/audit/*.jsonl`) 확인, ④ 이중주문 방지(로드맵: KIS 접수=체결 대신 체결조회 TR/체결통보로 정밀화).

---

## 7. 법적 준수 체크리스트 (절대 위반 금지)

근거: `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md`, `scheduled_strategy.py:LEGAL_CONSENT_TEXT(:31)`.

- [ ] **봇 임의 자동매매 금지** (자본시장법 §6 무인가 일임매매). 종목 임의 발굴/추가매매 ✗.
- [ ] **ScheduledStrategy(사용자 사전동의 조건 자동실행)만 합법.** 등록 시 `consent_accepted=True` + `consent_signature`(서명) 필수, 미충족 시 400(`:236~239`).
- [ ] 동의 스냅샷 영속: `user_consent_text`+`user_consent_ip`+`user_consent_at` 저장(감사추적, `:255~262`, `models.py:493~496`).
- [ ] **WILD_SNIPER = 시그널만.** `SniperPendingSignal`(`models.py:506`)은 Deprecated/추천알림 전용. 자동실행 금지.
- [ ] **실주문은 감사로그 필수** — `_audit_real_order`/`log_order_audit` 우회 금지. BUY/SELL/CANCEL·성공/실패 모두 기록.
- [ ] 관리자 강제취소 등 관리자 액션도 `AdminAuditLog` 기록(`scheduled_strategy.py:669`, `admin_audit.record_admin_action`).
- [ ] 본 서비스는 투자자문 아님 — 투자판단은 사용자 책임(동의 문구 명시).

---

## 8. 다음 작업자를 위한 주의점 (함정)

- **모의/실전 세션 분리**: `broker_registry._session_key(:50)` 가 mode 접미사로 분리. 같은 계좌라도 모의/실전 세션 공유 금지(서버·TR·토큰 다름).
- **is_mock 전파 필수**: `create_adapter(broker_type, is_mock=…)`(`:67`) — 인자 누락 시 KIS 기본 is_mock=True 로 실전 고객키가 모의서버로 나가는 과거 버그 재발(`broker_registry.py:70` 주석).
- **코인 async connect**: crypto 실주문은 반드시 `get_adapter_async`(connect 수행) 경로. sync 경로는 키 주입만 → 실연결 lazy(401 위험).
- **percent_balance 오주문 방지**: 잔고조회 실패 시 qty=0 반환(`_calc_qty:257`). 절대 임의 진입 금지.
- **매도 성공 확인 후 청산 기록**: `_execute_exit(:373)` 는 `_order_ok` False 면 포지션 유지·재시도. 무조건 exited 금지.
- **sync get_adapter(stock, 실전)**: 캐시된 연결만 반환, 없으면 None → 반드시 `get_adapter_async` fallback(`instances.py:362`).
- **`_order_ok` 기본 False**: 성공을 가정하지 않음(`scheduled_strategy_engine.py:184`). 새 어댑터 추가 시 반드시 `id/order_no/uuid` 또는 `.success` 반환.

---

### 근거로 읽은 핵심 코드파일
`app/core/config.py`, `app/adapters/broker_registry.py`, `app/adapters/unified_registry.py`, `app/engine/scheduled_strategy_engine.py`, `app/models/models.py`(ScheduledStrategy·TradingInstance), `app/api/routes/scheduled_strategy.py`, `app/api/routes/order.py`, `app/api/routes/instances.py`, `app/services/audit_service.py`, `app/services/instance_manager.py`(암복호화), `app/adapters/{hantu,alpaca,db,upbit,bithumb,coinone,kiwoom_bridge,ccxt,spot_ccxt}_broker/adapter.py`, `app/brokers/koreainvestment.py`, `app/api/routes/health.py`, `app/services/bridge_relay.py`, `broker_bridge/bridge_server.py`, `main.py`(lifespan), `e2e_{scheduled_trade,kis_mock_trade,advanced_strategy}.py`, `INTEGRATION_CONFIG.md`.
