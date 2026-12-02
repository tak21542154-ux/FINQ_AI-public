# 핀큐AI(FINQ AI) — Opus 4.8 30일 코딩 지시서 (2026-07 v2)

> 작성: Fable5 · 대상: Opus 4.8 · 브랜치 `FINQ_AI`
> 이 문서는 **2026-07-06 대규모 세션 직후**의 실제 코드 상태를 점검·반영해 만든 후속 30일 로드맵이다.
> 선행 문서(여전히 유효): `HANDOFF/00_START_HERE.md`(규칙·환경·코드지도), `01_ROADMAP_30DAY.md`(구 로드맵, 다수 완료), `02_WORK_ORDERS.md`, `INTEGRATION_CONFIG.md`(URL·계정 SSOT). **추측하지 말고 항상 실제 코드를 읽고 근거로 판단하라.**

---

## 0. 절대 규칙 (어기면 안 됨 — 00_START_HERE 계승)

1. **법적 모델**: 봇 임의 자동매매 금지(자본시장법 §6). 실주문은 **오직 `ScheduledStrategy`(사용자 사전동의) 경로**로만. AI/포착/이미지 흐름은 **후보 제시 + 사용자 [예] 동의 등록**까지만(AI가 스스로 주문 X). 실주문 시 감사로그 필수.
2. **정직 원칙(§178)**: 주문/발송 성공 판정 기본값 False. 가짜/랜덤 데이터를 고객에게 노출 금지. 빈 데이터는 정직한 빈상태.
3. **용어 규칙(컴플라이언스)**: '자동매매' 금지 → '시스템트레이딩'. 일임/자문/수익보장 표현 금지.
4. **브랜드**: 핀큐AI 크림슨(`alpha-*` #8E0A23 계열)·네이비(`navy-*`) 배경. KRX색 = 매수/상승 **빨강**(profit) · 매도/하락 **파랑**(loss #3691FF) — 절대 바꾸지 말 것.
5. **datetime**: 항상 tz-aware(UTC). `datetime.now(timezone.utc)`.
6. **DB 마이그레이션**: alembic 아님. 모델 컬럼 추가 + `app/db/runtime_migrations.py`의 `PENDING_COLUMNS`에 idempotent `ALTER TABLE ADD COLUMN` 등록.
7. **커밋**: `FINQ_AI`에 작은 단위. main 머지/배포는 사장님 승인 후. 회귀 0 확인 후 커밋. 커밋 끝에 `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
8. **환경(Windows 로컬)**: 저장소 루트 git=`D:/dev/openclaw-workspace`, 프로젝트=`alpha_system/`. 백엔드 진입점=`main:app`(루트 `main.py`), venv=`.venv`(`.venv/Scripts/python.exe`). 백엔드는 항상 `--reload 없이` 기동(좀비 소켓 방지). e2e 스크립트는 UTF-8 가드 있음.

---

## 1. 2026-07-06 세션에서 완료된 것 (기반 — 다시 만들지 말 것)

- **전략매매 폼·환경설정** 구 알파 레이아웃 재구성(`StrategyForm`·신규 `EnvSettingsModal` 2단·`useEnvSettingsStore` localStorage·`dcaPreview`·⚙설정 버튼). 매수·매도전략은 **환경설정에서 전체 1회 설정→종목 등록 시 자동적용, 상세설정은 확인용**(회차별 개별 매도 불필요=전 회차 공통).
- **AI 포착종목**(`/api/ai/scan`, `signal_scanner`): 코인(업비트)+주식(FDR) 실지표(RSI/MA/거래량/모멘텀) 기반 후보 + 종목별 **제안 전략(`suggested`: drop/tiers/multiplier/tp/sl)**. `AIRecommendations`에서 카드별 **[예/아니오] 간편 등록**(§178 문구).
- **체결 알림**: `GET /api/instances/fills/recent`(READ-ONLY) + `FillToast`(우측 하단, 서버 체결 폴링).
- **텔레그램 [예/아니오] 봇**: `strategy_proposal_bot`(제안 TTL 6h + 인라인버튼 + 콜백→createScheduled) + `POST /api/ai/telegram-propose`. 봇 폴러(메인봇 webhook 미등록 확인). §178·용어규칙.
- **이미지 대량등록**: `ocr_engine`(pytesseract→easyocr→**텍스트 폴백**, 엔진 미설치) + `stock_matcher`(FDR KRX 매칭, 실패 제외) + `POST /api/ai/image-propose` + 배치 [예]→N개 일괄. 앱(`ImageProposeModal`·`📷` 버튼) + 어드민(`StrategyImagePropose` 페이지).
- **로컬 전략 캐시**: `useScheduledCacheStore` + `ScheduledStrategyPanel`("장 시작 자동매수 대기" 뱃지·안내).
- **다중사용자 텔레그램 링크**: `telegram_link`(인증 6자리 코드) + `POST /api/user/telegram/link-code`·`link-status` + `TelegramModal` 연동 UI. 콜백 인가 = 마스터 화이트리스트 ∪ DB-링크 사용자.
- **KIS 모의 3버그 수정**: `unified_registry` is_mock 도메인 전파(openapivts) + `hantu_broker` connect 멱등 + buy/sell/get_quote `ensure_token` 가드. (모의 토큰·시세 검증됨.)
- **.env 로더**(`main.py` 최상단): pydantic env_file은 os.environ을 안 채워 텔레그램/알림이 죽어있던 근본 문제 해결.
- **🔒 보안 종합 수정(`41af1287` 등)**: broker_auth/futures/futures_strategy/trial/cs/payment/storage/backtest/messages/user_settings 인증·소유권; config SECRET_KEY 하드코딩 제거(랜덤+경고); sso/telegram-webhook/bridge_internal/admin_config **fail-closed**; gnuboard_admin SQLi 화이트리스트; strategy_proposal_bot 콜백 chat_id 화이트리스트; PUT telegram 무검증 차단. **재기동 후 403 실검증.**

## 2. 세션 직후 점검 결과 (이 로드맵의 출발점)

- ✅ **매매 엔진 정상**: `e2e_advanced_strategy.py` EXIT 0. 청산 우선순위 정확 — `_evaluate_one`(853): ①종가매도(sell_at_close) → ②절반매도(half_sell_pct, half_sold 1회) → ③`_check_exit_condition`(204: TP `take_profit_pct` → 보유선 `hold_line_pct`(설정 시 손절 대체) → 손절 `stop_loss_pct` → 트레일링 `trailing_arm/distance`). DCA(물타기)·분할매수/매도(`split_buy/sell_*`)·지표진입(`_INDICATOR_ENTRIES`) 전부 통과.
- ⚠️ **테스트 회귀(최우선 복구 대상)**: `pytest -k "scheduled or strategy or ..."` 에서 **49 실패 중 ~47개가 이번 보안 인증추가로 깨짐**(`test_futures_strategy_api.py` 45 + `test_cs_api.py` 2 — 토큰 없이 호출 → 403 → `KeyError:'strategy_id'` 등). **제품 버그 아님, 테스트가 인증을 안 보냄.** 그 외 베이스라인(~52: user_timeline sqlalchemy, crypto_backtest 네트워크성, healthcheck 계열)은 이전부터 존재.
- ⚠️ **미완/블로커**: OCR 엔진 미설치(텍스트 폴백만), KIS 실체결 미확인(장 마감), 모바일 기능 패리티 없음, 결제/라이센스 미연결, 사장님 env키·시크릿 로테이션 미완.

---

## 3. 30일 로드맵 (Day 1~30)

> 각 Day: **목표 / 대상 파일 / 체크리스트 / 완료판정 / 검증 / 의존성**. 하루치 크기로 쪼개 매일 "빌드 안 깨지고 검증 통과" 상태로 커밋.

### W1 — 안정화·테스트 복구·실주문 검증 (D1~D7)

**Day 1 — 보안 인증추가로 깨진 테스트 복구 (futures_strategy)**
- 목표: `test_futures_strategy_api.py`(45 실패)가 인증 헤더를 보내도록 수정 → 회귀 0.
- 대상: `tests/test_futures_strategy_api.py`, `tests/conftest.py`(인증 fixture — 있으면 재사용, 없으면 로그인→토큰 헤더 헬퍼 추가).
- 체크: TestClient가 `Authorization: Bearer <user token>` 보내도록 fixture. `get_current_user` 의존성 통과. create→id 반환 정상.
- 완료판정: `pytest -q tests/test_futures_strategy_api.py` 전건 통과.
- 검증: `PYTHONUTF8=1 ALPHA_SKIP_SCHEDULERS=1 .venv/Scripts/python.exe -m pytest -q tests/test_futures_strategy_api.py`.
- 의존성: 없음.

**Day 2 — 나머지 인증 회귀 테스트 복구 (cs·기타)**
- 목표: `test_cs_api.py`(admin 인증) + 인증추가된 다른 라우트 테스트 전수 복구. 베이스라인 실패 수로 회귀 0 재정의.
- 대상: `tests/test_cs_api.py`, 그리고 `pytest -q --tb=no` 로 전체 실패 목록 뽑아 인증탓/기존탓 분류.
- 체크: admin 토큰 fixture(`get_current_admin`). 인증탓 실패 전부 수정. 기존 베이스라인(user_timeline/crypto_backtest/healthcheck)은 별도 표기.
- 완료판정: 인증추가로 새로 깨진 테스트 0. 문서에 "새 베이스라인 실패 수" 기록.
- 검증: `pytest -q` 전체 실패 수 ≤ 세션 전 베이스라인.
- 의존성: D1.

**Day 3 — KIS 모의 실주문 장중 검증 (100회)**
- 목표: 평일 장중(09:00~15:30 KST) KIS 모의로 실주문→체결→체결알림 E2E. 회장님 지시 "오늘 100회".
- 대상: `e2e_kis_mock_trade.py`, `app/adapters/hantu_broker.py`(buy/sell/get_order_fills), 신규 `e2e_kis_mock_bulk.py`(100회, 호가 간격 ≥0.5s로 초당 거래건수 회피).
- 체크: 모의키 A/B/C(`.env` KIS_MOCK_*) 순환 사용해 rate-limit 분산. 시장가/지정가 각각. 체결조회(`get_order_fills`)로 실체결 확인. `/api/instances/fills/recent`에 반영되어 FillToast 뜨는지.
- 완료판정: 100회 중 대다수 접수/체결 성공(rate-limit·미체결은 정직 집계), 체결알림 파이프라인 동작. 감사로그 기록.
- 검증: 장중 `e2e_kis_mock_bulk.py` 실행 로그.
- 의존성: 장중 시간. (Opus가 장중에 실행)

**Day 4 — 코인 실주문 경로 검증 (업비트/빗썸)**
- 목표: 코인 자산군 실주문·잔고·체결 경로 검증. 키 오면 소액 실매수→매도.
- 대상: `app/adapters/upbit_adapter.py`·`bithumb_adapter.py`·`coinone_adapter.py`, `unified_registry`(코인 키주입 401 방지), `scheduled_strategy_engine._get_current_price/_available_cash/_calc_qty`.
- 체크: 현재가 파싱·가용잔고·percent_balance 안전(잔고 실패 시 0). 코인원은 검증됨(잔고 0). 업비트/빗썸 키 도착 시 실주문.
- 완료판정: 어댑터별 주문/잔고 경로 검증 + 회귀 테스트.
- 검증: `pytest -q -k "crypto or upbit or bithumb"` + (키) 소액 실거래.
- 의존성: 업비트/빗썸 키(사장님).

**Day 5 — 정정/취소 + 이중주문 방지 통합 검증**
- 목표: KIS·코인 정정/취소 실동작 + 멱등 가드(같은 strategy pending 시 재주문 X).
- 대상: `hantu_broker.modify_order/cancel_order`, `kiwoom_bridge_broker`, `order_engine`(OrderQueue 체결컬럼), `scheduled_strategy_engine._execute_entry`(pending 재진입 방어).
- 체크: 취소 잔량 전부(RVSE_CNCL_DVSN_CD=02), 정정 org_branch_no 경로, OrderQueue 체결/미체결 정확성.
- 완료판정: 정정/취소 유닛+통합 통과, 이중주문 방지 시나리오 통과.
- 검증: `pytest -q -k "cancel or modify or order_queue or rvsecncl"`.
- 의존성: D3.

**Day 6 — 전략 규칙 엣지케이스 E2E 확장**
- 목표: 청산 규칙 충돌·경계 케이스를 E2E에 추가(회귀 보호).
- 대상: `e2e_advanced_strategy.py`(시나리오 추가), `scheduled_strategy_engine._evaluate_one`·`_check_exit_condition`.
- 체크: ①TP와 SL 동시 근접 시 우선순위(TP 먼저) ②절반매도 후 잔량 트레일링 ③분할매수 진행 중 청산신호 ④반복매매 재무장(청산→pending_entry 복귀) ⑤종가매도 우선순위 ⑥보유선 vs 손절 동시.
- 완료판정: 신규 6+ 시나리오 포함 `e2e_advanced_strategy.py` EXIT 0.
- 검증: `.venv/Scripts/python.exe e2e_advanced_strategy.py; echo exit=$?`.
- 의존성: 없음.

**Day 7 — futures_strategy 사용자 격리 + 리스크 가드**
- 목표: 선물 전략이 in-memory·user_id 없음 → 사용자별 소유권/격리. 파생 리스크(레버리지·명목가) 가드.
- 대상: `app/api/routes/futures_strategy.py`, 선물 전략 registry(엔진), `app/adapters/ccxt_adapter`.
- 체크: 전략에 user_id 부여 + 조회/정지/삭제 소유권 필터. `dry_run:false` 실거래는 사전동의+감사. 레버리지 상한·명목가 검증.
- 완료판정: 사용자 A가 B 선물전략 접근 불가, 실거래 게이트.
- 검증: `pytest -q -k "futures"`.
- 의존성: D1.

> **W1 게이트**: 인증 테스트 회귀 0 + KIS 모의 실주문 성공 + 정정/취소·이중주문 방지 + 전략 엣지 E2E 통과.

### W2 — 하이브리드 실행·OCR·텔레그램/이미지 실검증 (D8~D14)

**Day 8 — 하이브리드 실행 경로 명확화 (서버 vs OCX 로컬)**
- 목표: KIS REST=서버 엔진 자동실행, 키움 OCX=고객 로컬 브리지. 라우팅·상태표시 정합.
- 대상: `unified_registry`(connection_type openapi/ocx), `broker_bridge/bridge_server.py`, `bridge_relay`, `scheduled_strategy_engine`(브리지 어댑터 경로).
- 체크: OCX 인스턴스는 로컬 브리지로만 실행, REST는 서버. 프론트에 실행위치 표시. 브리지 미가동 시 정직 안내.
- 완료판정: 두 경로 라우팅 검증(스텁 포함), 상태 정직.
- 검증: 스텁 브리지 + `pytest -k "bridge or registry"`.
- 의존성: OCX 실기기는 사장님(B9), 스텁 선행.

**Day 9 — OCR 엔진 설치·통합 (1/2)**
- 목표: 실제 이미지 OCR 동작(현재 텍스트 폴백만). `ocr_engine.py`의 폴백 체인 실화.
- 대상: `app/ai/ocr_engine.py`, `requirements.txt`.
- 체크: `pytesseract`+tesseract(kor 언어팩) 또는 `easyocr`(Reader(['ko','en'])) 설치. 무거운 torch 주의 — easyocr 택 시 requirements/도커에 반영. `ocr_available()=True` 확인.
- 완료판정: 종목명 이미지 → 실제 텍스트 추출 성공(샘플 이미지).
- 검증: 샘플 종목명 이미지로 `image-propose` 호출 → matched 종목.
- 의존성: 없음(설치는 Opus가 pip/도커).

**Day 10 — OCR 통합 (2/2) + 이미지 대량등록 실검증**
- 목표: 어드민/앱 이미지 업로드 → OCR → 매칭 → 제안 → 텔레그램/앱 배치 [예] → N개 등록 E2E.
- 대상: `app/api/routes/ai_propose.py`, `stock_matcher.py`, `strategy_proposal_bot`(배치), 프론트 `ImageProposeModal`·어드민 `StrategyImagePropose`.
- 체크: 10+종목 이미지 → 인식·제외 정직 → 배치 발송 → [예] 일괄 등록. 크기상한(10MB) 동작.
- 완료판정: 실이미지로 대량등록 E2E(등록까지, 실주문 X).
- 검증: 실봇 발송 + 앱 인앱 배치 등록.
- 의존성: D9.

**Day 11 — 텔레그램 예/아니오 전 흐름 실검증**
- 목표: `/api/ai/telegram-propose`·`image-propose` → 실봇 인라인버튼 → [예] 콜백 → 등록 → "✅ 등록완료" edit. 다중사용자.
- 대상: `strategy_proposal_bot`, `telegram_chatbot.process_update`, `telegram_link`.
- 체크: 마스터 + 링크된 일반 사용자 각각 [예]로 본인 계정 등록. C7(콜백 chat_id 화이트리스트)·`_recipient_ok` 실동작. 만료/중복클릭 방어.
- 완료판정: 2명 이상 실계정으로 텔레그램 등록 성공.
- 검증: 실봇(장중/모의).
- 의존성: D10.

**Day 12 — 모바일 텔레그램 연동 + AI포착 간편등록 이식**
- 목표: 데스크톱 기능을 모바일(alpha-mobile Expo)에 이식 시작 — 텔레그램 링크 UI + AI포착 [예/아니오].
- 대상: `alpha-mobile/app/*`, `src/api/client.ts`, `src/ui`.
- 체크: `/api/user/telegram/link-code`·`link-status` 모바일 UI. AI포착 카드 + 예/아니오 등록. 브랜드 토큰(빨강 매수/파랑 매도).
- 완료판정: 모바일 tsc 0, 두 기능 동작.
- 검증: `cd alpha-mobile && npx tsc --noEmit`.
- 의존성: D11.

**Day 13 — 모바일 체결알림·전략목록·로컬 캐시**
- 목표: 모바일에 체결알림(푸시/인앱) + 예약매매 목록 + 로컬 캐시.
- 대상: `alpha-mobile`(푸시=`app/services/firebase`/expo-notifications), `/api/instances/fills/recent`.
- 체크: 체결 시 모바일 알림. 전략목록 캐시. "다음날 자동매수" 안내.
- 완료판정: 모바일 tsc 0, 알림/목록 동작(dry-run 가능).
- 검증: tsc + 실기기/에뮬.
- 의존성: D12.

**Day 14 — AI 스캐너 튜닝 + 백테스트 연동**
- 목표: `signal_scanner` 유니버스 확대(코인/주식)·지표 가중치 개선·`suggested` 정교화. 백테스트로 검증.
- 대상: `app/ai/signal_scanner.py`, `app/engine/backtester.py`, `/api/backtest`.
- 체크: 유니버스 크기/캐시 성능, 지표(RSI/MACD/MA/BB/거래량/모멘텀) 가중, 과최적화 방지. 제안 전략을 백테스트로 sanity check(가짜 수익 금지).
- 완료판정: 스캐너 응답 품질↑ + 백테스트 리포트(실데이터).
- 검증: `/api/ai/scan` + 백테스트 실행.
- 의존성: 없음.

> **W2 게이트**: 하이브리드 라우팅 + 실 OCR 이미지 대량등록 + 텔레그램 다중사용자 등록 + 모바일 핵심 기능 이식.

### W3 — 어드민/CRM/알림/수익 파이프라인 (D15~D21)

**Day 15 — 어드민 이미지→고객 대량 발송 실플로우**
- 목표: 어드민이 종목 이미지 업로드 → 대상 고객(세그먼트)에게 텔레그램 배치 제안 발송.
- 대상: `StrategyImagePropose`(어드민), `ai_propose`(발송 대상 확장 — 링크된 고객 목록), `strategy_proposal_bot`.
- 체크: 발송 대상 선택(전체/세그먼트), 링크된 chat_id로만 발송, 발송 결과 집계.
- 완료판정: 어드민 1회 업로드 → 다수 고객 발송(dry-run→실).
- 검증: 어드민 UI + 발송 로그.
- 의존성: D10~D11.

**Day 16 — 고객별 수익 집계 파이프라인 안정화**
- 목표: 체결→고객별 PnL→`Account.total_profit`→어드민 실데이터. tz 크래시 회귀 0.
- 대상: `app/services/profit_aggregator.py`, `app/api/routes/admin_monitor.py`(/profit/by-member).
- 체크: 청산 realized_pnl 반영, 집계 루프(300초), 성능(계좌↑). `account.py:279 /profit`의 random 가짜수익 제거(실집계로).
- 완료판정: 회원별 수익 API 실값(0 아님), 가짜 제거.
- 검증: `recompute_all_profits(db)` + `/profit/by-member` curl.
- 의존성: 없음(로컬 검증 가능, 47계좌 정상 확인됨).

**Day 17 — 수익 파이프라인 → 홈페이지(Cafe24) 노출**
- 목표: `alpha_profit.php`가 `/api/admin/cafe24/*` 프록시로 실집계 수익 표시.
- 대상: `_homepage_cafe24/`(수익 PHP), `app/api/routes/admin_cafe24.py`, `content_sync.py`.
- 체크: MySQL 직결(`/api/gnuboard/*`) 대신 프록시. 수익공증 콘텐츠 연결. 캐시/빈상태.
- 완료판정: 홈페이지 수익 페이지 실데이터(또는 프록시 200).
- 검증: 프록시 curl.
- 의존성: D16, Cafe24 접근(사장님 B5).

**Day 18 — 알림 3채널 (이메일/SMS) 실발송부**
- 목표: SendGrid 이메일 + 알리고 SMS 발송(dry-run→키 오면 실). 트리거 연결.
- 대상: `app/services/multi_notification.py`·`notification_service.py`·`alert_fanout.py`, `automation_dispatcher`·`lifecycle_engine`.
- 체크: 템플릿(가입/만료/체결), dry-run 안전, 키 env. 카카오 알림톡(playwright/채널)은 별도.
- 완료판정: 발송 함수 dry-run 정상, 키 있으면 실발송 1건.
- 검증: `pytest -q -k "notification or email or sms or alert_fanout"`.
- 의존성: 발신키(사장님 B10).

**Day 19 — 카카오 알림톡 + 텔레그램 알림 통합**
- 목표: 카카오 알림톡(승인 템플릿) + 텔레그램 체결/긴급정지 통합.
- 대상: `app/services/kakao_sender.py`(playwright), `telegram_alert.py`·`trade_telegram_notifier.py`.
- 체크: playwright 설치(또는 API 방식), 템플릿 코드. 텔레그램 `/stop` 긴급정지. 채널 우선순위·폴백.
- 완료판정: 카카오/텔레그램 발송(dry-run 또는 실).
- 검증: `pytest -q -k "kakao or telegram"`.
- 의존성: D18, 카카오 채널·발신프로필(사장님).

**Day 20 — 그누보드 가입훅 → CRM 유입 실검증**
- 목표: 홈페이지 회원가입 → `/api/gnuboard/ingest/signup` → CRM lifecycle 즉시 유입.
- 대상: `_homepage_cafe24/hooks/crm_ingest_hook.php`, `app/api/routes/gnuboard_ingest.py`(서버토큰 검증).
- 체크: 훅 include 지점, X-Admin-Server-Token 검증, 로컬 curl 시뮬.
- 완료판정: 가입 1건(또는 curl) → CRM Account/lifecycle 유입.
- 검증: curl `POST /api/gnuboard/ingest/signup`.
- 의존성: Cafe24(사장님 B5), 로컬 시뮬 선행.

**Day 21 — 어드민 분석 화면(수익/회원/CS) + 온보딩 퍼널**
- 목표: 어드민웹 분석 페이지 실API 연결 + 온보딩/활성화 퍼널·첫 실거래 소요.
- 대상: `alpha-admin-web/src/`(수익/회원/CS), `admin_monitor`·`admin_members`·`cs`·`onboarding_service`.
- 체크: 인증 추가된 CS API에 어드민 토큰 전송(내 보안수정 반영), 수익 정렬, 퍼널 지표.
- 완료판정: 3개 분석 페이지 실데이터 + `admin-web build` 통과.
- 검증: `cd alpha-admin-web && npm run build`.
- 의존성: D16~D17, 보안수정 후속(어드민 토큰).

> **W3 게이트**: 어드민 대량발송 + 수익 실데이터(어드민/홈페이지) + 알림 채널 dry-run + 가입훅 유입.

### W4 — 결제·라이센스·출시 준비 (D22~D30)

**Day 22 — 모바일 5화면 폴리시 + 오프라인/인증**
- 목표: 모바일 홈/계좌/시세/포트폴리오/인스턴스 상태 표준화 + 로그인 우회 없음.
- 대상: `alpha-mobile/app/(tabs)/*`, `src/lib/config.ts`, 인증 흐름.
- 체크: 오프라인 "연결 실패" 차단, 401→refresh→재시도, 빈/로딩/에러 일관.
- 완료판정: 모바일 tsc 0, 우회 코드 0.
- 검증: tsc + `grep -rn "bypass\|mockLogin"`.
- 의존성: D12~D13.

**Day 23 — 결제 연동 (토스 빌링키/세틀뱅크 가상계좌) 백엔드**
- 목표: 구독 결제 → 라이센스 발급 연결(테스트 키).
- 대상: `app/services/toss_payment_service.py`, `app/api/routes/payment.py`(내 보안수정으로 admin 인증됨 — 웹훅 제외), `app/models/payment.py`.
- 체크: 빌링키 발급→정기결제→라이센스, 세틀뱅크 웹훅(서명), 실패/취소/환불, 가격표.
- 완료판정: 테스트 키로 결제 1건→라이센스 E2E.
- 검증: `pytest -q -k "payment or toss or settlebank or billing"`.
- 의존성: PG 테스트키(사장님 B7).

**Day 24 — 라이센스 발급→만료잠금→갱신**
- 목표: 라이센스 수명주기 + 만료 시 예약매매/인스턴스 정지(법적/안전).
- 대상: `app/services/license_service.py`, `trial_expiry_scheduler`, `trial.py`(내 보안수정: convert=current_user).
- 체크: 결제→create/renew, 만료 임박 알림, `lock_expired_accounts` 정지, 업그레이드 프로레이션.
- 완료판정: 발급→만료→잠금→갱신 E2E, 만료 시 실주문 차단.
- 검증: `pytest -q -k "license or trial or expiry"`.
- 의존성: D23.

**Day 25 — 온보딩 + 첫 실거래 유도**
- 목표: 가입→키등록→첫 예약매매 온보딩 기록·측정 + UI.
- 대상: `app/services/onboarding_service.py`, `onboarding.py`, 모바일/어드민 온보딩.
- 체크: 스텝 이벤트, 진행률 API, 활성화 퍼널·첫 실거래 소요.
- 완료판정: 스텝 기록·조회 + 퍼널 지표.
- 검증: `pytest -q -k "onboarding or activation or funnel"`.
- 의존성: D21.

**Day 26 — EAS 빌드 + 데스크톱 자동업데이트**
- 목표: 모바일 preview/production 빌드 + 데스크톱 electron-updater.
- 대상: `alpha-mobile/eas.json`·`app.json`, `alpha-desktop`(electron-builder), CI.
- 체크: Render URL 주입, 권한/버전, 서명(keystore=사장님 B8), 자동업데이트 피드.
- 완료판정: preview APK 산출 + 데스크톱 자동업데이트 스테이징.
- 검증: `eas build --profile preview --no-wait` 링크.
- 의존성: EAS 계정(사장님 B8).

**Day 27 — 보안 마무리 (코드측) + 시크릿 로테이션 가이드**
- 목표: 남은 보안 하드닝(코드) + 사장님 조치 체크리스트 자동화.
- 대상: 보안감사 리포트 잔여 Medium(social_auth OAuth state/email/URL토큰), rate-limit XFF 신뢰프록시, `.env.example` 갱신.
- 체크: OAuth state 검증, 토큰 URL→쿠키/프래그먼트, 로그인 IP 레이트리밋, 시크릿 스캐너 CI.
- 완료판정: Medium 취약점 해소 + `.env.example`에 필수키 전량 + 배포 체크리스트.
- 검증: 재감사(security-review) 또는 수동.
- 의존성: 없음.

**Day 28 — 전체 회귀 + 실주문 최종 스모크**
- 목표: 출시 전 전체 pytest/E2E + 실KIS 모의/코인 최종 스모크 + 감사로그 완비.
- 대상: 전 백엔드 + `e2e_*.py` 전부.
- 체크: pytest 실패 ≤ 베이스라인(회귀 0), 고급전략 E2E exit 0, 실모의 주문→체결→취소, 감사로그.
- 완료판정: 회귀 0 + E2E 통과 + 실모의 성공 + 감사 완비.
- 검증: `pytest -q; e2e_advanced_strategy.py`.
- 의존성: D1~D27.

**Day 29 — staging 배포 + 부하/안정성**
- 목표: renewal staging Render 가동 + Postgres 영속 + 스케줄러 + 슬립 방지.
- 대상: `Dockerfile`·`Procfile`·`.env.example`·`database.py`(postgres URL 정규화)·`runtime_migrations`.
- 체크: env 전량(SECRET_KEY 등), Postgres 재배포 후 데이터 유지, 스케줄러 기동, keep-alive.
- 완료판정: staging `/api/health` 200 + 데이터 유지 + 예약매매 실루프.
- 검증: `curl https://<staging>/api/health`.
- 의존성: Render/env(사장님 B1/B2), 로컬 Postgres 대체 가능.

**Day 30 — 출시 체크리스트 + main 머지 게이트**
- 목표: 출시 체크리스트 100% + renewal→main 승인 게이트(사장님 최종 승인 후).
- 대상: 배포 스크립트, 이 로드맵 체크박스.
- 체크: W1~W4 게이트 GREEN, 프로덕션 env·Postgres 유료, 실브로커 소액 1건+감사, 결제/라이센스 프로덕션키, 빌드/서명, 보안(시크릿 0·로테이션·CORS), 법적(전 실주문 ScheduledStrategy+감사).
- 완료판정: 체크리스트 100% + 사장님 승인 → main 머지 → 프로덕션 200 + 실거래 정상.
- 검증: 프로덕션 `/api/health` + 실계좌 스모크.
- 의존성: D29 + 모든 사장님 블로커 + 승인.

---

## 4. 사장님(사용자)만 가능한 블로커 — 착수 전 미리 요청

| # | 블로커 | 관련 Day |
|---|---|---|
| B1 | Render env 키 전량(**SECRET_KEY·INSTANCE/BROKER/CRYPTO_ENCRYPT_KEY·GNUBOARD_SECRET_KEY·TELEGRAM_WEBHOOK_SECRET·BRIDGE_INTERNAL_TOKEN·ALPHA_ADMIN_SERVER_TOKEN**) | 전 구간·D29 |
| B2 | staging Render 서비스 + Postgres(`DATABASE_URL=postgres://`) + autoDeploy renewal | D29 |
| B3 | KIS 모의/실 앱키(장중 검증) | D3 |
| B4 | 업비트/빗썸 API 키 | D4 |
| B5 | Cafe24 FTP/DB + 가입훅 배포 | D17·D20 |
| B6 | **git 이력 시크릿 재발급**(Cafe24 FTP비번·결제키·텔레그램토큰) | D27 |
| B7 | 토스/세틀뱅크 가맹점 키(테스트→실) | D23 |
| B8 | EAS/Android keystore/스토어 계정 | D26 |
| B9 | 키움 OCX 32bit 실기기 | D8 |
| B10 | SendGrid/알리고/카카오 발신 계정·키 | D18·D19 |

---

## 5. 매일 루프 (반복 절차)

```
1) 이 문서에서 오늘 Day 선택(선행 완료 확인)
2) 대상 파일 실제 코드 읽기 → 기존 패턴(물타기/절반익절/분할 구현, get_current_user 소유권 필터) 따라 구현
   - 모델 컬럼 추가 시 runtime_migrations.py 도 같이
   - 인증 추가 엔드포인트는 프론트/테스트 토큰 배선도 함께
3) 테스트 작성 + E2E 시나리오 추가
4) 검증: 관련 pytest + e2e + tsc(3앱) + import main 전부 통과, 회귀 0
5) 커밋(renewal, Co-Authored-By: Claude Opus 4.8) + 백엔드 변경 시 --reload 없이 재기동
6) 진행상황을 이 문서 체크박스/후속 문서에 반영
```

**핵심 불변식**: 실주문은 ScheduledStrategy(사전동의)로만 · 정직 원칙 · 크림슨/KRX색 · 검증 없이 넘어가지 않는다 · main 배포는 사장님 승인.
