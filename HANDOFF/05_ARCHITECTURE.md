# 05_ARCHITECTURE — 시스템 아키텍처 · 모듈맵 · 코딩 컨벤션

> 목적: 다른 AI 모델이 이 문서 하나로 알파시스템 전체 구조를 머릿속에 지도로 그리고,
> 어떤 파일이 어디서 무엇을 하는지 근거(파일경로:심볼)로 찾아 매일 코딩을 이어갈 수 있게 한다.
> 모든 서술은 **실제 코드를 읽고** 작성했다(추측 없음). 근거 파일은 각 절 끝에 명시.
>
> 상호참조: 연결계약 → `INTEGRATION_CONFIG.md` / 매매환경 → `HANDOFF/04_TRADING_ENV.md` /
> 작업지시 → `HANDOFF/02_WORK_ORDERS.md` / 법적모델 → `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md`
>
> 브랜치: `FINQ_AI` (라이브 `main`/`master` = 옛 v19, Render 자동배포).
> **검증 전 renewal → main 머지/배포 금지.**

---

## 0. 30초 요약

- **백엔드 1개**: `alpha-backend` (FastAPI, ~344개 route 데코레이터 / 목표 표기 371 routes). 로컬 SQLite(`alpha.db`), 운영 Render Postgres. 단일 URL `https://alpha-system-backend.onrender.com`.
- **클라이언트 5개**: `alpha-mobile`(Expo RN) · `alpha-desktop`(Electron+Vite) · `alpha-admin-web`(Vite React) · `alpha-web-trading`(Vite React) · `alpha-admin-mobile`(Capacitor). 전부 위 단일 백엔드로 배선, URL은 각자 `src/lib/config.ts`(admin-mobile은 `src/config.ts`)에만 정의.
- **브로커/거래소**: 5자산군(`stock`/`us_stock`/`crypto`/`spot`/`futures`)을 어댑터로 추상화. 실주문은 **합법 경로(ScheduledStrategy 사전동의)** 로만 자동 실행.
- **홈페이지**: Cafe24 그누보드 → 서버-투-서버 훅 → 백엔드 CRM 유입 → lifecycle 자동 반영.
- **DB 스키마 변경**: Alembic 미사용. `app/db/runtime_migrations.py`의 컬럼 추가 방식(앱 시작 시 idempotent 실행).

---

## 1. 시스템 다이어그램 (텍스트)

```
                        ┌──────────────────────────────────────────────────────────┐
   [고객 5클라이언트]     │             단일 백엔드 (FastAPI on Render)               │
                        │              alpha-system-backend.onrender.com        │
 ┌────────────────┐     │  main.py: 미들웨어 5종 + include_router(70+) + lifespan   │
 │ alpha-mobile   │     │  ┌─────────────┬──────────────┬─────────────────────┐    │
 │  (Expo RN)     │──┐  │  │ app/api      │ app/engine    │ app/services         │    │
 ├────────────────┤  │  │  │ (REST/WS)    │ (매매엔진)    │ (배치/알림/CRM)      │    │
 │ alpha-desktop  │  │  │  └──────┬───────┴──────┬───────┴──────────┬──────────┘    │
 │ (Electron)     │──┤  │         │              │                   │              │
 ├────────────────┤  ├──┼──REST──▶│  app/adapters (broker/exchange 어댑터 인벤토리)  │
 │ alpha-admin-web│  │  │  WS ───▶│  UnifiedRegistry ─ asset_class 라우팅            │
 │ (Vite React)   │──┤  │  /ws/*  └──────────────┬───────────────────┬────────────┘│
 ├────────────────┤  │  │                        │                   │             │
 │alpha-web-trading──┤  │      app/db (SQLAlchemy)│                   │             │
 │ (Vite React)   │  │  │      ┌──────────────────▼───┐          [브로커/거래소]     │
 ├────────────────┤  │  │      │ SQLite(로컬)/Postgres │          KIS·키움·업비트   │
 │alpha-admin-mob │──┘  │      │ (운영, Render)        │          빗썸·CCXT·Alpaca  │
 │ (Capacitor)    │     │      └───────────────────────┘                          │
 └────────────────┘     └──────────────────────────────────────────────────────────┘
        │                                        ▲                        ▲
        │(OCX 옵션)                              │ S2S 훅                  │ outbound WS
        ▼                                        │ /api/gnuboard/ingest/*  │ /ws/broker
 ┌────────────────┐                    ┌─────────┴──────────┐    ┌─────────┴──────────┐
 │ 고객 PC broker_ │                    │ Cafe24 그누보드     │    │ 고객 PC broker_    │
 │ bridge(5000/01)│                    │ 홈페이지(회원/결제) │    │ bridge (키움 OCX)  │
 └────────────────┘                    └────────────────────┘    └────────────────────┘
```

### 1.1 데이터 흐름 (4대 파이프라인)

| 흐름 | 경로 | 트리거 | 근거 |
|---|---|---|---|
| **주문(수동)** | 클라 → `POST /api/order` → `OrderEngine.create_and_enqueue` → `asyncio.Queue` → 워커 4개 → `broker_registry.get_adapter().buy/sell` → `OrderQueue.status=filled` + `Holding` 누적 | 사용자 클릭 | `app/engine/order_engine.py` |
| **주문(예약/자동)** | `ScheduledStrategy` 등록 → `run_scheduled_strategy_loop`(30s/10s) → `_evaluate_one` → `UnifiedRegistry.get_adapter_async` → 자산군별 매수/매도 → 감사로그 | 사전동의 조건 충족 | `app/engine/scheduled_strategy_engine.py` |
| **시세** | 브로커 REST/WS → `realtime_quote_streamer`(1s 폴링) / `kis_websocket` / `bridge_relay` → `ConnectionManager.broadcast_*` → 클라 `/ws/realtime` | 상시 루프 | `app/ws/realtime.py`, `app/services/realtime_quote_streamer.py`, `app/services/bridge_relay.py` |
| **CRM** | 홈페이지 훅 → `POST /api/gnuboard/ingest/signup` → `User` upsert + `CustomerLifecycle` 갱신 → `lifecycle_engine`(1h) + `automation_dispatcher`(5m) → 텔레그램/SMS 발송 | 가입/결제/문의 | `app/api/routes/gnuboard_ingest.py`, `app/services/v8_schedulers.py`, `app/services/lifecycle_engine.py` |
| **수익률** | 체결(`OrderEngine._apply_fill_to_holding`) + 예약청산(`ScheduledStrategy.realized_pnl`) → `profit_aggregator.recompute_all_profits`(5m 배치) → `Account.total_profit` → `/api/admin/profit` → 어드민/홈페이지 표시 | 5분 배치 | `app/services/profit_aggregator.py` |

근거: `alpha-backend/main.py` (lifespan L93-190, router L260-349), `INTEGRATION_CONFIG.md`.

---

## 2. 백엔드 모듈 맵 (`alpha-backend/`)

### 2.1 진입점 — `main.py`

- **앱 생성**: `FastAPI(title=settings.APP_NAME, ...)` — 설명/OpenAPI 태그 포함 (L193-237).
- **미들웨어 5종** (등록 역순 실행, L241-257):
  1. `CORSMiddleware` — `settings.CORS_ORIGINS` + `CORS_ORIGIN_REGEX`(Cloudflare Pages 프리뷰/Expo `exp://`)
  2. `AuditMiddleware` — 주문/관리자 API 로깅
  3. `SecurityMiddleware` — Rate Limit + 보안 헤더
  4. `DisclaimerMiddleware` — 모든 JSON 응답에 면책 조항 자동 삽입
  5. `PrometheusMiddleware` — `/metrics` 스크레이핑
- **라우터 등록**: `app.include_router(...)` 70+ 회 (L260-349). 신규 라우트는 여기에 반드시 추가해야 노출됨.
- **`lifespan`** (L93-190) — 앱 시작 시:
  - `Base.metadata.create_all(bind=engine)` → 테이블 자동 생성
  - `apply_runtime_migrations(engine)` → 컬럼 마이그레이션
  - `order_engine.start()` → **주문 워커 기동(이게 없으면 모든 주문 미체결)**
  - `ALPHA_SKIP_SCHEDULERS=1` 이면 여기서 조기 `yield`(테스트 경량 모드) — **테스트 시 필수 환경변수**
  - 아니면 배경 스케줄러 ~18종 `asyncio.create_task`: healthcheck / daily_report / trial_expiry / ai_scheduler / lifecycle_updater / automation_dispatcher / realtime_streamer / bridge_relay / instance_sync / **scheduled_strategy_loop** / market_briefing / workflow_scheduler / paper_scheduler / broker_token_refresh / stale_recovery / auto_start_runner / **profit_aggregation_loop(5m)**
  - 셧다운: `sniper_registry.shutdown_all()` (포지션 청산 + 고아 주문 취소)
- 정적 마운트: `alpha-mobile/dist` 존재 시 `/app` 로 서빙(폰 브라우저 테스트용, L354-358).

근거: `alpha-backend/main.py`.

### 2.2 `app/api/` — REST + WS 라우트

- `app/api/routes/` 아래 ~60개 라우트 모듈. `main.py`에서 각각 include.
- 라우트 파일 분류(대표):

| 도메인 | 파일 | 대표 프리픽스 |
|---|---|---|
| 인증/계정 | `auth.py` `account.py` `social_auth.py` `sso.py` `totp_auth.py` `email_verify.py` | `/api/auth/*` `/api/account/*` `/api/sso/*` |
| 시세/종목 | `market.py` `stocks.py` `live_prices.py` `stock_analysis.py` `venues.py` | `/api/market/*` `/api/stocks/*` `/api/live-prices/*` `/api/venues/*` |
| 주문/전략 | `order.py` `strategy.py` `scheduled_strategy.py` `strategy_library.py` `strategy_main_sub.py` `sniper.py` | `/api/order` `/api/strategies/scheduled/*` `/api/sniper/*` |
| 코인/선물 | `crypto.py` `crypto_backtest.py` `coin_portfolio.py` `futures.py` `futures_strategy.py` | `/api/crypto/*` `/api/futures/*` |
| 인스턴스 | `instances.py` `brokers_test.py` `broker_auth.py` `bridge_internal.py` | `/api/instances/*` `/api/broker/*` `/api/internal/bridge-push` |
| 포트폴리오/통계 | `portfolio.py` `daily_stats.py` `backtest.py` | `/api/portfolio/*` `/api/stats/daily/*` |
| AI | `ai.py` `ai_copilot.py` `ai_autoresearch.py` `ai_workflows.py` `ai_paper_trading.py` `briefing.py` | `/api/ai/*` `/api/briefing/*` |
| 어드민 | `admin.py` `admin_members.py` `admin_strategy.py` `admin_monitor.py` `admin_config.py` `admin_payment.py` `admin_lifecycle.py` `admin_export.py` `admin_cafe24.py` `v10_admin.py` | `/api/admin/*` |
| CRM/홈페이지 | `gnuboard_admin.py` `gnuboard_ingest.py` `consult.py` `cs.py` | `/api/gnuboard/*` |
| 알림/감사 | `notifications.py` `notification.py` `alert_channels.py` `push.py` `audit.py` `telegram_chatbot.py` | `/api/notifications` `/api/audit/*` `/api/telegram/*` |
| 결제/라이선스 | `payment.py` `trial.py` `license_reminder_admin.py` `onboarding.py` | `/api/payment/*` `/api/onboarding/*` |
| 기타 | `health.py` `download.py` `storage.py` `settings.py` `content_sync.py` `info.py` `messages.py` | `/health` `/download` `/api/storage/*` |

- **WebSocket 4종** (`@router.websocket`):

| 경로 | 파일 | 용도 |
|---|---|---|
| `/ws/realtime` | `app/ws/realtime.py` | 시세/체결/전략 브로드캐스트 (모바일/데스크톱/웹) |
| `/ws/ui` | `app/ws/broker_hub.py` | 브리지 중계 UI 채널 (OCX 시세) |
| `/ws/coin` | `app/ws/realtime.py`/broker_hub | 코인 실시간 |
| `/ws/broker` | `app/ws/broker_hub.py` | 고객 PC 브리지 **outbound 업링크** |

근거: `ls app/api/routes`, `grep '@router.websocket'`, `main.py` include 목록.

### 2.3 `app/engine/` — 매매 엔진 (핵심)

| 파일 | 역할 | 핵심 심볼 |
|---|---|---|
| **`order_engine.py`** | 수동 주문 실행 큐 (싱글턴, `asyncio.Queue`, 워커 4개, 재시도 3회 지수백오프) | `OrderEngine`, `order_engine`, `create_and_enqueue`, `_execute_order`, `_mark_order_filled`, `_apply_fill_to_holding` |
| **`scheduled_strategy_engine.py`** | 예약매매(합법 자동) 엔진 — 자산군별 분기 | `run_scheduled_strategy_loop`, `_evaluate_one`, `_get_current_price`, `_execute_entry`, `_execute_exit`, `_execute_dca_add`, `_execute_half_sell`, `_maybe_recurse` |
| `wild_sniper.py` | WILD_SNIPER — **시그널만**(추천 알림), 실주문 X | `sniper_registry`, `shutdown_all` |
| `indicators.py` | 기술지표 | `sma` `ema` `rsi` `macd` `bollinger_bands` `moving_averages` `atr` `stochastic` `williams_r` |
| `crypto_engine.py` `crypto_dca_strategy.py` `crypto_grid_strategy.py` `crypto_volatility_strategy.py` | 코인 전략 | — |
| `futures_strategy_engine.py` | 선물 전략 | — |
| `strategy_engine.py` `buy_strategy.py` `sell_strategy.py` `counterattack_strategy.py` | 주식 전략 | — |
| `backtester.py` `paper_trader.py` `risk_manager.py` `scheduler.py` `scheduled_preview.py` | 백테스트/모의/리스크/스케줄 | — |

**`scheduled_strategy_engine` 자산군 분기 (반드시 이해)**:
- `_get_current_price(broker, asset_class, symbol)` — `stock`/`us_stock`→`get_quote`, `crypto`/`spot`/`futures`→`fetch_ticker`/`get_ticker`. 코인 현재가는 `trade_price` 필드(2026-07 버그 수정, L74-81).
- `_place_buy` — `stock`/`us_stock`→`broker.buy(sym,int(qty),price,"limit")`, `crypto`→`broker.buy_limit(sym,price,qty)`, `spot`/`futures`→`broker.create_order(sym,"buy",qty,price,"limit")`.
- `_execute_exit` — 매도. 시장가 우선(`use_market_exit`). **2026-07 수정: `_order_ok(res)` 성공 확인 후에만 `status='exited'`** (이전엔 실패해도 청산 처리하던 버그, L370-387).
- 고급전략: `_dca_should_add`/`_execute_dca_add`(차수 물타기), `_execute_half_sell`(절반매도), `_maybe_recurse`(반복매매), `_is_past_close_kst`(종가매도), `hold_line_pct`(보유선, `_check_exit_condition` L165-170).

근거: `app/engine/order_engine.py`, `app/engine/scheduled_strategy_engine.py`, `grep indicators.py`.

### 2.4 `app/adapters/` — 브로커/거래소 인벤토리

**라우팅 계층**:
- `UnifiedRegistry` (`unified_registry.py`) — `asset_class_for(broker_type)`로 5자산군 분류 후 어댑터 디스패치.
  - `STOCK_BROKERS` = kiwoom, hantu, kis, ebest/ls, daishin, nh, samsung, mirae, toss, db, mock
  - `US_STOCK_BROKERS` = alpaca, tdameritrade, ibkr, schwab
  - `CRYPTO_BROKERS` = upbit, bithumb, coinone
  - `SPOT_BROKERS` = binance_spot, bybit_spot, okx_spot, coinbase, kraken, kucoin
  - `CCXT_BROKERS`(futures) = tapbit, bybit, okx, binance, binance_futures
  - `get_adapter`(sync, 캐시만) / **`get_adapter_async`**(연결 포함 — 예약매매 엔진이 사용)
  - **v19 수정(L203-206)**: 국내주식은 `connection_type` 존중 — `"ocx"`만 `KiwoomBridgeBroker`, 기본 `"openapi"`는 REST 어댑터(이전엔 무조건 OCX로 라우팅해 OpenAPI 키 고객 실거래 불가).
  - **2026-07 수정(L266-282)**: 코인은 키 있으면 `adapter.connect(api_key, api_secret)` 수행(이전엔 키 미주입으로 401).
- `broker_registry` (`broker_registry.py`) — 주식 어댑터 세션 풀. `BROKER_MAP`(broker_type→클래스). `_session_key(user,type,acct,is_mock)`로 **모의/실전 세션 분리**. `create_adapter(broker_type, is_mock)` — **is_mock 전파(2026-07 수정)**: 이전엔 인자 없이 생성해 실전 고객이 모의서버로 나가던 버그.
- `crypto_factory.get_crypto_exchange(exchange)` — upbit/bithumb/coinone 팩토리.

**어댑터 표준 시그니처** (베이스 = `broker_base.py`):
- 데이터클래스: `OrderResult(success, order_no, message, filled_qty, filled_price)`, `AccountBalance(total_asset, available_cash, ...)`, `StockQuote(code, name, price, ...)`.
- `BrokerAdapter(ABC)` 추상 메서드: `connect(app_key, app_secret, account_no)->bool`, `disconnect`, `get_balance`, `get_holdings`, `buy(code,qty,price,order_type="지정가")`, `sell(...)`, `modify_order(order_no,qty,price)`, `cancel_order(order_no)`, `get_quote(code)`, `get_orderbook(code)`.

| 자산군 | 어댑터 파일 | 주요 메서드 시그니처 |
|---|---|---|
| stock | `hantu_broker.py`(KIS) | `connect(app_key,app_secret,account_no)`, `buy/sell(code,qty,price,order_type="지정가")`, `modify_order(order_no,qty,price,...)`, `cancel_order(order_no, org_branch_no="")` (order-rvsecncl 정정취소 구현) |
| stock | `kiwoom_broker.py` `kiwoom_bridge_broker.py` `ebest/daishin/nh/samsung/mirae/toss/db_broker.py` `mock_broker.py` | 베이스 시그니처 준수 |
| us_stock | `alpaca_broker.py` | `connect(api_key,api_secret,account_no)`, `buy/sell`, `fetch_ticker` |
| crypto | `upbit_adapter.py` `bithumb_adapter.py` `coinone_adapter.py` | `connect(access_key,secret_key)`, `get_ticker(market)->CryptoTicker(trade_price)`, `buy_limit(market,price,volume)`, `sell_limit(market,price,volume)`, `sell_market(market,volume)`, `buy_market(market,amount_krw)`, `get_balance(currency=None)` |
| spot | `spot_ccxt_adapter.py`(`SpotCCXTAdapter`) | `create_order(sym,side,qty,price,type)`, `fetch_ticker` (defaultType=spot) |
| futures | `ccxt_adapter.py`(`CCXTAdapter`) | `create_order(...)`, `fetch_ticker`, `get_balance` (async) |
| 기타 | `koscom_adapter.py` `nexttrade.py` | 시세/ATS 라우팅 |

근거: `app/adapters/broker_base.py`, `unified_registry.py`, `broker_registry.py`, `grep` 어댑터 메서드.

### 2.5 `app/services/` — 배치/알림/CRM/인프라

| 그룹 | 파일 | 역할 |
|---|---|---|
| CRM/영업 | `lifecycle_engine.py` `automation_dispatcher.py` `v8_schedulers.py` `user_activity.py` `user_daily_digest.py` | 단계 갱신 + 액션 디스패치(**tz-aware, Postgres 크래시 해결**) |
| 수익률 | **`profit_aggregator.py`** | `recompute_account_profit`/`recompute_all_profits`/`profit_aggregation_loop` — 미실현(Holding)+실현(ScheduledStrategy) → `Account.total_profit` |
| 인스턴스 | `instance_manager.py` `instance_sync_engine.py` `auto_start_runner.py` | 인스턴스 CRUD + 키 암복호(`_encrypt`/`_decrypt`, `INSTANCE_ENCRYPT_KEY`) + 잔고/체결 동기화 |
| 브로커 | `broker_factory.py` `broker_token_refresh.py` `bridge_relay.py` | KIS 토큰 자동갱신, OCX bridge→backend relay |
| 시세 | `realtime_quote_streamer.py` `live_price_cache.py` `kis_websocket.py` `realtime_quote_streamer.py` `fx_rate.py` `portfolio_aggregator.py` | 실시간 시세/환율/포트폴리오 |
| 알림 | `telegram_alert.py` `telegram_chatbot.py` `trade_telegram_notifier.py` `discord_alert.py` `slack_alert.py` `multi_notification.py` `notification_service.py` `firebase_service.py` `kakao_sender.py` `alert_fanout.py` `smart_notification_filter.py` | 멀티채널 알림 |
| 감사/보안 | `audit_service.py` `admin_audit.py` `security.py` `totp.py` `auth_service.py` | 실주문 감사 `log_order_audit`, 관리자 감사 |
| AI | `ai_trading_advisor.py` `news_sentiment.py` `stock_analysis_service.py` `market_briefing.py` `claude_telegram.py` | AI 분석/브리핑 |
| 결제/라이선스 | `toss_payment_service.py` `license_service.py` `license_reminder.py` `trial_expiry_scheduler.py` `onboarding_service.py` `virtual_account.py` | 결제/라이선스/온보딩 |
| 기타 | `healthcheck.py` `daily_report.py` `risk_monitor.py` `r2_storage.py` `email_verification.py` `sentry_setup.py` `holding_accumulator.py`(`update_holding_from_fill`) `sync_service.py` | 헬스/리포트/스토리지 |

근거: `ls app/services`, `profit_aggregator.py`, `grep instance_manager`.

### 2.6 `app/models/` — 핵심 ORM

- **정의 파일**: `models.py`(메인), `crm.py`(CRM), `broker_credential.py`, `exchange_credential.py`, `payment.py`, `social_trading.py`. 전부 `Base = declarative_base()`(`app/db/database.py`) 상속.

| 모델 | 테이블 | 핵심 컬럼 | 파일 |
|---|---|---|---|
| `User` | users | username/email/hashed_password/is_admin, telegram/discord/slack, totp_*, email_verified_at, login_fail_count/locked_until | models.py |
| `Account` | accounts | user_id(unique), total_assets, cash_balance, **invested_amount**, **total_profit**, **total_profit_rate** | models.py |
| `Holding` | holdings | account_id, stock_code, quantity, avg_price, current_price, profit, profit_rate | models.py |
| `Order` | orders | order_number(unique), order_type(BUY/SELL), status(PENDING/EXECUTED/…), executed_price/quantity | models.py |
| `OrderQueue` | order_queue | order_number, status(pending/executing/filled/failed/cancelled), **broker_order_no**, **filled_qty**, **filled_price**(2026-07 추가) | models.py |
| `OrderLog` | order_logs | queue_id, action(validate_step*/execute_*/recover), message | models.py |
| `TradingInstance` | trading_instances | broker_type, **asset_class**, account_no, **is_mock**, status, **connection_type**(openapi/ocx), **auto_start**, api_key_enc/api_secret_enc(암호화), config(JSON) | models.py |
| `ScheduledStrategy` | scheduled_strategies | symbol/asset_class/**venue**, entry_condition_type(price_below/above/rsi_below/market), take_profit_pct/stop_loss_pct/trailing, **dca_***(물타기), **half_sell_pct**, **recursive**/cycle, **hold_line_pct**, **sell_at_close**/close_time_kst, status(pending_entry/entered/exited/expired/cancelled), realized_pnl, **user_consent_at/ip/text**(법적요건), expires_at | models.py |
| `License` | licenses | license_key(unique), type(trial/starter/pro/vip), status(active/expired/locked/cancelled), start/end_date | models.py |
| `CustomerLifecycle` | customer_lifecycle | user_id(PK), current_stage(visitor…churned, **String 저장**), churn_risk_score, next_action/at, total_paid/orders/profit | crm.py |
| `CustomerTouchpoint` | customer_touchpoints | channel/direction, content, meta_json, occurred_at | crm.py |
| `AutomationAction` | automation_actions | action_key, trigger_stage, trigger_offset_hours, channel, template(Jinja2) | crm.py |
| `BrokerCredential` | broker_credentials | broker_code, encrypted_app_key/secret, trading_mode(paper/real) — Fernet(`BROKER_ENCRYPT_KEY`) | broker_credential.py |
| `ExchangeCredential` | exchange_credentials | exchange, access_key_enc/secret_key_enc — Fernet(`CRYPTO_ENCRYPT_KEY`→`BROKER_ENCRYPT_KEY` fallback) | exchange_credential.py |
| 기타 | `Strategy`, `Stock`, `Watchlist`, `Message`, `DeviceToken`, `TrialRegistration`, `SniperBotConfig/Trade`, `SniperPendingSignal`(deprecated), `SocialAccount`, `InstanceStrategy`, `UserSettings`, `AdminAuditLog`, `UserActivityEvent`, `RiskAlert`, `DailyReportLog` | — | models.py |

**주의**: `CustomerLifecycle`/`CustomerTouchpoint`는 과거 `models.py`에 중복 정의됐다가 `crm.py`로 단일화(models.py L575-586 주석). 중복 정의하면 `"Table already defined"` 충돌.

근거: `app/models/models.py`, `app/models/crm.py`, `broker_credential.py`, `exchange_credential.py`.

### 2.7 `app/db/` — DB 계층 + 마이그레이션

- `database.py` — `engine = create_engine(settings.DATABASE_URL)`. **SQLite면 `check_same_thread=False`, Postgres면 `pool_pre_ping=True`+`pool_recycle=300`**(유휴 커넥션 끊김 대비). `SessionLocal`, `Base`, `get_db()`(FastAPI 의존성).
- `runtime_migrations.py` — **Alembic 대체**. `PENDING_COLUMNS` 튜플 `(table, column, ddl)` 목록을 앱 시작 시 `apply_runtime_migrations(engine)`로 idempotent 실행. `_add_column_safe`가 이미 존재하면 skip, Postgres는 `ADD COLUMN IF NOT EXISTS`. **새 컬럼 추가 시 여기 + 모델 양쪽에 넣는다.**
- `local_strategy.py` — 로컬 전략 저장.

근거: `app/db/database.py`, `app/db/runtime_migrations.py`.

### 2.8 `app/ws/` + `app/core/`

- `app/ws/realtime.py` — `ConnectionManager`(active_connections + 종목별 quote_subscribers), `broadcast_all`/`broadcast_quote`. `/ws/realtime`.
- `app/ws/broker_hub.py` — `/ws/ui`, `/ws/coin`, `/ws/broker`(고객 PC 브리지 outbound).
- `app/core/config.py` — `Settings(BaseSettings)`(pydantic). `settings` 싱글턴. CORS 파싱 커스터마이징.
- `app/core/security.py` — `verify_password`/`get_password_hash`(bcrypt), `create_access_token`, `decode_token`, `get_current_user`/`get_current_admin` (JWT HS256, RS256 옵션).
- `app/core/encryption.py` — `encrypt`/`decrypt`(Fernet, `ENCRYPTION_KEY` 32바이트 base64), `generate_encryption_key`, `encrypt_api_key`.
- `app/core/venues.py` — KRX/NXT 거래소 메타.

근거: `app/ws/realtime.py`, `grep core/security.py`, `grep core/encryption.py`.

---

## 3. 클라이언트 구조

공통 원칙(`INTEGRATION_CONFIG.md`): **URL은 각 클라의 config 모듈에만 정의**. 우선순위 = `빌드 주입 env` > `DEV분기 localhost` > `Render fallback`. 죽은 URL(Railway `e49e`, `api.alphasystem.kr`) 전부 제거.

| 앱 | 스택 | 디렉터리 특징 | config 파일 | env 변수 | 상태관리 |
|---|---|---|---|---|---|
| **alpha-mobile** | Expo RN | `app/`(Expo Router: `(tabs)`, `login.tsx`, `instance-add.tsx`, `ai-*.tsx`, `_layout.tsx`), `src/`(api/context/hooks/i18n/lib/services/**store**/ui), `constants/colors.ts`(디자인토큰) | `src/lib/config.ts` | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WS_URL` | `src/store` (zustand) |
| **alpha-desktop** | Electron + Vite + React | `electron/`, `src/`, `dist-electron`, `release`(빌드), zustand+lightweight-charts | `src/lib/config.ts` | `VITE_API_URL`, `VITE_WS_URL` (+브리지 `VITE_BRIDGE_URL`/`VITE_BRIDGE_WS_URL`) | zustand |
| **alpha-admin-web** | Vite React | `src/`(App.tsx/main.tsx, components/pages/hooks/**stores**/lib/styles), react-query+react-router+zustand | `src/lib/config.ts` (+`wsUrl(path)` 헬퍼) | `VITE_API_URL`, `VITE_WS_URL` | `src/stores/authStore.ts`(zustand) + `@tanstack/react-query`(`src/lib/queryClient.ts`) |
| **alpha-web-trading** | Vite React | `src/`, `e2e/`, `electron/`, react-router | `src/lib/config.ts` (백엔드 `/ws/ui` **+ 브리지 별도** `BRIDGE_URL`/`BRIDGE_WS_URL`) | `VITE_API_URL`, `VITE_WS_URL` (백엔드) / `VITE_BRIDGE_URL`·`VITE_BRIDGE_WS_URL` (브리지) | — |
| **alpha-admin-mobile** | Capacitor(Android) + Vite React | `android/`, `capacitor.config.ts`, `src/`, recharts | **`src/config.ts`**(예외 위치) | `VITE_API_URL` | react-router + localStorage 토큰(`TOKEN_KEY`/`REFRESH_KEY`) |

**공통 인증 계약**(모든 클라): `POST /api/auth/login {username,password}` → `{access_token, refresh_token, user:{is_admin,...}}`. `Authorization: Bearer` 헤더. 401 시 `/api/auth/refresh` 후 원요청 재시도, 실패 시에만 로그아웃. **로그인 우회 금지**(오프라인이면 입장 차단).

**브리지 URL 분리 규칙**(web-trading/desktop): 백엔드 WS(`VITE_WS_URL`)와 키움 OCX 브리지 WS(`VITE_BRIDGE_WS_URL`)를 겸용 금지. 브리지 기본값은 고객 PC 로컬 `localhost:5000`(REST)/`localhost:5001`(WS).

근거: 5개 config 파일(`alpha-mobile/src/lib/config.ts`, `alpha-web-trading/src/lib/config.ts`, `alpha-admin-web/src/lib/config.ts`, `alpha-desktop/src/lib/config.ts`, `alpha-admin-mobile/src/config.ts`), `ls` 클라 src.

---

## 4. 핵심 결정 / 제약

| 결정 | 내용 | 근거 |
|---|---|---|
| **단일 Render 백엔드** | 5클라 + 홈페이지 모두 `alpha-system-backend.onrender.com`. Render는 `main` 푸시 시 autoDeploy → **renewal 검증 전 머지 금지**. | `INTEGRATION_CONFIG.md` §1 |
| **SQLite ↔ Postgres** | 로컬=SQLite(`alpha.db`), 운영=Postgres. `database.py`가 드라이버별 분기. **SQLite는 tz-naive 저장** → 비교 시 `.replace(tzinfo=timezone.utc)` 보정 필수(안 하면 "can't compare offset-naive and offset-aware" 크래시 → 매매 미실행). | `database.py`, `scheduled_strategy_engine.py` L627-631 |
| **runtime_migrations (Alembic 미사용)** | Alembic이 설정 안 된 환경(SQLite/기존 Postgres)에서 신규 컬럼을 안전 추가하기 위해. 앱 시작 시 idempotent. 신규 Render Postgres는 `create_all`이 전체 스키마 생성 → 대부분 no-op. `alembic/` 디렉터리는 존재하나 런타임 마이그레이션이 실사용. | `runtime_migrations.py` docstring |
| **법적 모델** | 봇 임의 자동매매 금지(자본시장법). **사용자 사전동의 조건 자동실행(`ScheduledStrategy`)만 합법**. `WILD_SNIPER`=시그널만(`SniperPendingSignal` deprecated). 실주문은 `_audit_real_order`→`log_order_audit` 감사 필수. `ScheduledStrategy.user_consent_at/ip/text` 스냅샷. | `scheduled_strategy_engine.py` docstring, `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md` |
| **브랜치 전략** | `FINQ_AI`=작업, `main`/`master`=라이브 v19(자동배포). 원격 `origin/main`. 검증 완료 전 renewal→main 금지. | `git branch`, `INTEGRATION_CONFIG.md` §1 |
| **모의/실전 분리** | `broker_registry._session_key`가 `is_mock`을 세션키에 포함. `create_adapter(is_mock=...)` 전파(2026-07 버그 수정). | `broker_registry.py` L50-84 |

---

## 5. 코딩 컨벤션 (이번 리뉴얼에서 확립)

### 5.1 커밋 메시지
- 형식: `type(scope): 한글 요약`. 실제 예:
  - `fix(alpha): 전 자산군 예약매매 연동 — 코인 현재가 인식 버그 수정 + 검증`
  - `feat(mobile): 예약매매 성과 요약 카드 — 실현손익/승률`
  - `test(alpha): 고급 전략 E2E 검증 — 물타기/절반익절/반복/보유선/종가 실엔진 통과(13/13)`
  - `docs(alpha): ...`
- type: `feat`/`fix`/`test`/`docs`/`refactor`. scope: `alpha`(백엔드), `mobile`, `design` 등. 본문에 `— 무엇을/왜`.
- **쉘 주의**: PowerShell→`wsl.exe` 로 `|`·`(`·`&&`·한글 인용이 깨진다. 복잡한 커밋/명령은 **bash 스크립트 파일**로 저장 후 실행(괄호 포함 커밋 메시지도).

### 5.2 테스트 · 검증
- 테스트 위치: `alpha-backend/tests/` + 루트 `e2e_*.py`.
- 유닛: `ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q` (스케줄러 미기동으로 startup/teardown 가속 — `main.py` L114 + `conftest.py`).
- E2E: `cd alpha-backend && .venv/bin/python e2e_advanced_strategy.py`(고급전략+전자산군, 전부 PASS 기대), `e2e_kis_mock_trade.py`, `e2e_scheduled_trade.py`, `e2e_order_flow.py`.
- 임포트 스모크: `.venv/bin/python scripts/_verify_import.py` → `BACKEND IMPORT OK, routes: 371`.
- 로컬 실행: `cd alpha-backend && .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000` (또는 `watchdog.py`). Swagger `/docs`.

### 5.3 tz-aware datetime 규칙
- 저장/생성: `datetime.now(timezone.utc)` (naive `datetime.now()` 금지).
- SQLite에서 읽은 값은 naive일 수 있으므로 **비교 전 aware 보정**: `if dt.tzinfo is None: dt = dt.replace(tzinfo=timezone.utc)`.
- KST 계산: `_KST = timezone(timedelta(hours=9))`; `datetime.now(timezone.utc).astimezone(_KST)`.
- 이유: lifecycle_engine/automation_dispatcher가 tz-naive로 Postgres에서 크래시했던 이력.
- 근거: `scheduled_strategy_engine.py` L427-441, L627-631.

### 5.4 성공판정 기본 False 원칙 (실매매 안전)
- 주문 결과 판정은 **성공을 가정하지 않는다**. `_order_ok(res)`(`scheduled_strategy_engine.py` L184-194): `res None`→False, dict→`id/order_no/uuid` 존재해야 True, 객체→`success` 속성이 명시적 True.
- 매도는 **`_order_ok` 확인 후에만** `status='exited'`로 기록(실패 시 포지션 유지, 다음 폴링 재시도).
- `percent_balance` 진입은 잔고 조회 실패/0이면 **주문 보류**(오주문 방지, `_calc_qty` L257-263).
- 근거: `scheduled_strategy_engine.py`.

### 5.5 암호화 키 규칙
- 인스턴스 키: `INSTANCE_ENCRYPT_KEY`(Fernet 44자 base64). 미설정 시 dev 기본키 경고 → **운영 필수 주입**(`instance_manager._build_fernet`).
- 증권사: `BROKER_ENCRYPT_KEY`, 코인: `CRYPTO_ENCRYPT_KEY`(fallback `BROKER_ENCRYPT_KEY`). 공통 암호화: `ENCRYPTION_KEY`.
- `ExchangeCredential.decrypt`는 **Fernet import를 함수 안에** 둔다(v18.7 수정 — module-level 가정이 NameError→401 폭주 유발).
- 근거: `instance_manager.py`, `exchange_credential.py` L47-60, `broker_credential.py`.

### 5.6 신규 기능 추가 시 표준 절차
1. 모델 변경 필요 시 `app/models/*.py` + `app/db/runtime_migrations.py`의 `PENDING_COLUMNS`에 **양쪽** 반영.
2. 라우트 추가 시 `app/api/routes/`에 파일 → `main.py`의 `include_router`에 **반드시 등록**(안 하면 미노출).
3. 배경 작업이면 `main.py` lifespan에 `asyncio.create_task` 추가.
4. 실주문 경로면 `_audit_real_order`/`log_order_audit`로 감사 로그 남기고, 성공판정 기본 False.
5. 클라 연동 URL은 각 config 모듈에서만.

---

## 6. 완료 판정(acceptance) · 검증 커맨드 체크리스트

| 항목 | 완료 판정(acceptance) | 실행/검증 커맨드 |
|---|---|---|
| 백엔드 임포트 | `BACKEND IMPORT OK, routes: 371` | `cd alpha-backend && .venv/bin/python scripts/_verify_import.py` |
| 유닛 테스트 | 회귀 0건 (개별 파일 격리 시 통과) | `cd alpha-backend && ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q` |
| 전자산군 E2E | 전부 PASS (물타기/절반익절/반복/보유선/종가 포함) | `cd alpha-backend && .venv/bin/python e2e_advanced_strategy.py` |
| 로컬 서버 기동 | `/docs` 접속 + `/health` → `{"status":"ok"}` | `cd alpha-backend && .venv/bin/uvicorn main:app --port 8000` |
| 브랜치 확인 | `FINQ_AI` | `git branch --show-current` |
| 클라 URL 통일 | 5개 config에 Render fallback, 죽은 URL 0건 | `grep -rn "railway\|alphasystem.kr" alpha-*/src` → 매치 없어야 함 |
| WS 엔드포인트 | `/ws/realtime` `/ws/ui` `/ws/coin` `/ws/broker` 존재 | `grep -rn "@router.websocket" alpha-backend/app/ws` |

---

## 7. 상호참조

- `INTEGRATION_CONFIG.md` — URL/인증/WS/클라 env 계약(이 문서 §1·§3의 근거).
- `HANDOFF/00_START_HERE.md` — 진입점·매일 코딩 루프·완료 목록.
- `HANDOFF/02_WORK_ORDERS.md` — 기능별 정밀 작업지시(파일·API·완료판정).
- `HANDOFF/03_SCREEN_SPEC.md` — 화면기획 + 디자인시스템(`alpha-mobile/DESIGN_SYSTEM.md`, `constants/colors.ts`).
- `HANDOFF/04_TRADING_ENV.md` — 자산군×거래소, 환경변수, 실주문 경로, 배포(이 문서 §2.4의 매매환경 상세).
- `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md` — 법적 모델(이 문서 §4 법적 제약의 근거).

---

## 8. 부록 — 파일경로 빠른 색인

```
alpha-backend/
  main.py                              # 앱 진입점(미들웨어·라우터·lifespan)
  app/core/config.py                   # Settings(환경변수)
  app/core/security.py                 # JWT/비밀번호
  app/core/encryption.py               # Fernet 암복호(ENCRYPTION_KEY)
  app/db/database.py                   # engine/SessionLocal/Base/get_db
  app/db/runtime_migrations.py         # PENDING_COLUMNS(Alembic 대체)
  app/models/models.py                 # User/Account/Order/OrderQueue/ScheduledStrategy/TradingInstance/License...
  app/models/crm.py                    # CustomerLifecycle/Touchpoint/AutomationAction
  app/models/broker_credential.py      # 증권사 키(BROKER_ENCRYPT_KEY)
  app/models/exchange_credential.py    # 코인 키(CRYPTO_ENCRYPT_KEY)
  app/engine/order_engine.py           # 수동 주문 큐(order_engine 싱글턴)
  app/engine/scheduled_strategy_engine.py  # 예약매매(합법 자동) — 자산군 분기
  app/engine/wild_sniper.py            # 시그널만(추천)
  app/engine/indicators.py             # rsi/macd/ema/bollinger/sma...
  app/adapters/unified_registry.py     # asset_class 라우팅(get_adapter_async)
  app/adapters/broker_registry.py      # 주식 세션풀(is_mock 분리)
  app/adapters/broker_base.py          # BrokerAdapter/OrderResult 시그니처
  app/adapters/{hantu,kiwoom,...}_broker.py, {upbit,bithumb,coinone}_adapter.py, {ccxt,spot_ccxt}_adapter.py, alpaca_broker.py
  app/services/profit_aggregator.py    # 고객별 수익 집계(5m 배치)
  app/services/instance_manager.py     # 인스턴스 키 암복호(INSTANCE_ENCRYPT_KEY)
  app/api/routes/*.py                  # ~60개 라우트 모듈
  app/ws/realtime.py, broker_hub.py    # /ws/realtime, /ws/ui, /ws/coin, /ws/broker
broker_bridge/bridge_server.py         # 고객 PC 키움 OCX 브리지(5000/5001)
alpha-mobile/src/lib/config.ts         # 모바일 URL
alpha-desktop/src/lib/config.ts        # 데스크톱 URL(+브리지 분리)
alpha-admin-web/src/lib/config.ts      # 어드민웹 URL(+wsUrl 헬퍼)
alpha-web-trading/src/lib/config.ts    # PC웹 URL(+브리지 별도)
alpha-admin-mobile/src/config.ts       # 어드민모바일 URL(예외 위치)
```
