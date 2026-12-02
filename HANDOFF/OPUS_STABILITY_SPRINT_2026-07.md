# 핀큐AI(FINQ AI) — 매매 안정성 스프린트 지시서 (Opus 4.8, 2026-07 v1)

> 작성: Fable5 · 대상: Opus 4.8 · 브랜치 `FINQ_AI`
> **근거 문서(필독)**: [`09_TRADING_STABILITY_RESEARCH.md`](09_TRADING_STABILITY_RESEARCH.md) — 딥리서치 3회(오픈소스 조사 → 코드레벨 후속 → 벤치마크)로 확보한 실전 검증 패턴. 이 지시서는 그 §10 우선순위 표를 실제 코드베이스에 매핑한 실행 계획이다.
> 선행 문서(여전히 유효): `00_START_HERE.md`(규칙·환경·코드지도), `OPUS_ROADMAP_30DAY_2026-07.md`(완료된 30일 로드맵 — 코드 가능분은 2026-07-08에 전부 완료·푸시됨, W1~W4 게이트 GREEN). **추측하지 말고 항상 실제 코드를 읽고 근거로 판단하라.**

---

## 0. 절대 규칙 (어기면 안 됨 — 기존 계승 + 이번 스프린트 추가)

1. **법적 모델**: 봇 임의 자동매매 금지(자본시장법 §6). 실주문은 **오직 `ScheduledStrategy`(사용자 사전동의) 경로**로만. 이번 스프린트의 조건검색(S8·S9)도 **새 매매 경로를 만들지 않고 기존 경로에 '신호원'만 추가**한다. 실주문 시 감사로그 필수.
2. **정직 원칙(§178)**: 주문/발송/검증 성공 판정 기본값 False. 가짜/랜덤 데이터 고객 노출 금지. 검증 결과 위조 금지 — 실제 명령을 실행하고 실제 출력을 보고하라.
3. **용어 규칙**: '자동매매' 금지 → '시스템트레이딩'. 일임/자문/수익보장 표현 금지. (내부 주석에서 금지규칙을 서술하는 인용은 예외.)
4. **브랜드**: 크림슨(`alpha-*` #8E0A23)·네이비. KRX색 = 매수/상승 **빨강** · 매도/하락 **파랑**(#3691FF) — 절대 불변.
5. **datetime**: 항상 tz-aware(UTC). `datetime.now(timezone.utc)`.
6. **DB**: alembic 아님. 컬럼 추가는 `app/db/runtime_migrations.py`의 `PENDING_COLUMNS`에 idempotent `ALTER TABLE ADD COLUMN`. **신규 테이블**은 이 저장소의 실제 테이블 생성 경로(`Base.metadata.create_all` 호출 위치)를 먼저 확인하고 등록하라.
7. **커밋**: `FINQ_AI`에 스프린트 단위 작은 커밋. main 머지/배포는 회장님 승인 후. **회귀 0 확인 후 커밋**(방법은 §4). 커밋 끝에 `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
8. **환경(Windows 로컬)**: git 루트=`D:/dev/openclaw-workspace`, 백엔드=`alpha_system/alpha-backend`(진입점 **`main:app`**, venv `.venv/Scripts/python.exe`). 검증 명령 앞에 `ALPHA_SKIP_SCHEDULERS=1 PYTHONUTF8=1`. 백엔드는 `--reload 없이` 기동. NAS push는 PowerShell로 UNC(`\\192.168.45.103\homes\애플 백업\_Git저장소\openclaw-workspace.git`) — Z: 문자는 도구 세션에서 안 보일 수 있음.
9. **🔴 실계좌 금지**: KIS는 **모의투자 키(A/B/C, `.env` `KIS_MOCK_*`)만** 사용해 실주문 검증. 실전 키·코인원 실계좌 주문은 회장님 직접. 시크릿 값은 어떤 출력/보고서에도 노출 금지.
10. **🔴 리서치 신뢰도 규칙**: 09 문서의 `[반박됨]` 표기 주장은 **사실로 인용·구현 근거로 사용 금지**. §11(후속 리서치)이 §1·§6과 충돌하면 **§11이 최신 결론**. 특히 ①키움 조건검색 4종은 **전부 WebSocket**(§11.1 — "일반=REST" 서술은 폐기됨) ②TradingCodex 멱등성은 **실코드 확인됨**(§11.2 — 1차 반박이 뒤집힘) ③Hummingbot에 circuit breaker는 **없음**(§11.3 — 우리가 직접 설계).

---

## 1. 왜 이 스프린트인가 (배경 요약)

30일 로드맵으로 기능·보안·§178은 완료됐지만, **실매매 API의 "안정성 구조"는 여전히 임시방편**이다:

| 현재 상태 (실코드 확인, 2026-07-09) | 문제 |
|---|---|
| 이중주문 방지 = "정정 후 원주문 취소가 '수량없음'으로 우연히 막히는" 구조 + pending 상태 가드 | **의도적 멱등키 없음** — 네트워크 재시도/재기동 시 이중주문 이론적 가능 |
| `OrderResult.success` = KIS **접수(ack)** 응답일 뿐, 체결(fill) 아님. `get_order_fills`는 1회 조회, 모의는 "조회할 내역 없음" 지연 이슈(미해결) | **ack≠fill 구분이 DB에 없음** |
| 주문 실패 시 다음 폴링 주기(30초)에 무한 재시도 | **circuit breaker 없음** |
| `hantu_broker._send_order` 재시도 = `"초당 거래건수" in msg1` **텍스트 매칭**(126~142행) | 에러코드(`EGW00201`) 명시 매칭 아님 — 문구 변경에 취약 |
| 서버 재기동 시 미체결 주문 대사(reconciliation) 없음 | 재기동 직후 상태 불일치 가능 |
| WS 재연결 로직이 어댑터마다 제각각/부재 | 공용 유틸 없음 |
| 키움 조건검색 = 스텁 | 갭1 (회원 요구 기능) |
| OCX 브릿지 = 사용자 PC가 서버(백엔드가 인바운드 호출) | NAT/방화벽 환경에서 실패 — outbound 릴레이 미완 |

참고 프로젝트(전부 09 문서에서 검증됨): `python-kis`(재연결·미체결 복구), `TradingCodex`(멱등 예약 실코드, §11.2), `NautilusTrader`(reconciliation 개념), `Hummingbot`(ack/fill 경로 분리, §11.3), `koapy`/`younghwan91/kiwoom-rest-api`(조건검색).

---

## 2. 스프린트 S1~S11 (의존성 순서)

> 각 항목: **목표 / 대상 파일 / 체크리스트 / 완료판정 / 검증 / 의존성**. 항목당 "빌드 안 깨지고 검증 통과" 상태로 커밋. 파일 소유가 겹치는 항목(S1→S2→S3→S4는 엔진/모델 연쇄)은 **순차**, 겹치지 않는 것(S7, S8, S10)은 병렬 가능.

### S1 — 멱등 실행예약 계층 (OrderExecution 모델 + reserve)

- **목표**: TradingCodex 검증 패턴(§11.2)을 이식한 "조회-후-생성 예약" 멱등 계층. 모든 실주문이 브로커 호출 **전에** 예약 행을 확보하게 만드는 기반.
- **대상**: `app/models/models.py`(신규 `OrderExecution` 테이블), `app/db/runtime_migrations.py`, 신규 `app/services/order_reservation.py`, `tests/test_order_reservation.py`(신규).
- **체크**:
  1. `OrderExecution`: `idempotency_key`(String, **unique 제약**), `strategy_id`, `user_id`, `action`(BUY/SELL), `boundary`(진입/차수N/절반/분할N/청산 등 실행경계 문자열), `qty`, `req_price`, `status`(`submitting→acked→filled/rejected/failed`), `broker_order_no`, `fill_qty`, `fill_price`, tz-aware `created_at/updated_at`.
  2. `execution_idempotency_key(strategy_id, action, boundary, trading_day, qty)`: 결정론적 직렬화(`json.dumps(sort_keys=True)`) → SHA256. **⚠️ timestamp를 키 재료에 넣지 말 것** — 재시도마다 키가 달라져 멱등성이 무의미해진다(09 문서 §2 제안문의 timestamp 언급은 이 이유로 채택하지 않는다. TradingCodex도 실행경계 기반 결정론 키다). 같은 실행경계의 정당한 재실행(예: 반복매매 재무장 후 재진입)은 `trading_day`+`boundary`가 달라지므로 구분된다 — 반복매매/차수/분할이 각각 고유 boundary 를 갖는지 설계로 보장하라.
  3. `reserve_execution(db, key, **fields)`: ①기존 행 조회(있으면 그대로 반환+`is_new=False`) → ②없으면 `transaction/commit`으로 생성 → ③유니크 충돌(IntegrityError) 시 잡아서 **재조회 반환**(신규 생성 아님).
  4. 신규 테이블 생성 경로 확인·등록(규칙 6). SQLite(로컬)와 Postgres(Render) 양쪽에서 유니크 제약이 실제로 동작하는지 테스트.
- **완료판정**: 동일 키 2회 reserve → 행 1개 + 두 번째는 `is_new=False`. 동시성(스레드 2개) 경합에서도 행 1개.
- **검증**: `pytest -q tests/test_order_reservation.py` + `import main` OK.
- **의존성**: 없음.

### S2 — 엔진 주문 지점 7곳에 예약 통합 + ack/fill 상태 분리

- **목표**: `scheduled_strategy_engine.py`의 모든 실주문 지점이 ①reserve → ②브로커 호출 → ③`acked`/`rejected` 기록 순서를 따르게. `OrderResult.success`가 **접수(ack)** 라는 사실을 상태 모델에 명문화.
- **대상**: `app/engine/scheduled_strategy_engine.py`(주문 지점: `_execute_entry` 353행, `_execute_exit` 433행, `_execute_dca_add` 553행, `_execute_half_sell` 611행, `_split_buy_tranche` 676행, `_split_sell_tranche` 737행 — 전부 `_place_buy`(325행) 또는 broker.sell 경유), `tests/`(신규).
- **체크**:
  1. 각 지점에서 boundary 명명 규칙 고정(예: `entry`, `dca_t{n}`, `half_sell`, `split_buy_{n}`, `split_sell_{n}`, `exit_{reason}`), reserve가 `is_new=False`(이미 submitting/acked/filled)를 돌려주면 **주문 스킵+경고 로그** — 이것이 멱등의 핵심.
  2. 브로커 접수 성공 → `acked`+`broker_order_no` 기록. 접수 실패 → `rejected`+원문 메시지. 예외 → `failed`.
  3. 기존 동작 보존: 라이센스 게이트(_execute_entry 최상단, 2026-07-08 추가)·감사로그(`_audit_real_order`)·pending 가드는 그대로. 모의(is_mock) 브로커도 예약 계층은 **통과시킨다**(멱등은 모의에서도 검증 가치가 있음) — 단 기존 e2e가 깨지지 않게 회귀 확인.
  4. `_evaluate_one`의 상태 전이(entered/exited 기록)는 기존 그대로 두되, OrderExecution 이 진실원장(주문 단위)·ScheduledStrategy 가 전략 상태(전략 단위)로 역할이 분리됨을 주석으로 명시.
- **완료판정**: 같은 전략·같은 boundary 로 `_execute_entry` 2회 연속 호출 시 브로커 buy 는 1회만 호출(mock으로 검증). `e2e_advanced_strategy.py` EXIT 0 유지.
- **검증**: `pytest -q -k "reservation or scheduled"` + `e2e_advanced_strategy.py; echo exit=$?` + `import main`.
- **의존성**: S1.

### S3 — 체결확인 재폴링 + 재기동 복구(reconciliation)

- **목표**: ack 이후 fill 을 **짧은 재폴링**으로 확정하고, 서버 재기동 시 미확정 주문을 대사(NautilusTrader reconciliation 개념 + python-kis `pending_orders()` 패턴).
- **대상**: `app/engine/scheduled_strategy_engine.py`(fill 확인 루프), `app/adapters/hantu_broker.py`(`get_order_fills` — 필요시 파라미터 보강), `main.py`(lifespan 복구 훅 — 이 항목에 한해 수정 허용), `tests/`.
- **체크**:
  1. fill 확인: 주문 acked 후 `get_order_fills`를 **3초 간격 × 최대 5회** 재폴링(엔진 폴링 루프를 블로킹하지 말 것 — `asyncio.create_task` 또는 다음 주기 pending 확인 방식 중 코드에 맞는 쪽). 확인되면 `filled`+fill_qty/price, 5회 미확인이면 `acked` 유지+로그(미체결 지정가는 정상 상황이므로 실패 아님 — §178 정직).
  2. "모의투자 조회할 내역 없음" 지연(기존 미해결)이 재폴링으로 해소되는지 장중 실측하고 결과를 기록(해소 안 되면 원인 그대로 보고 — 위조 금지).
  3. 재기동 복구: lifespan 시작 시 `submitting`/`acked` 상태 OrderExecution 을 조회 → KIS 체결조회로 대사 → `filled`/`rejected` 정리, 판단 불가면 그대로 두고 경고. `ALPHA_SKIP_SCHEDULERS=1`이면 복구 루프도 스킵(테스트 오염 방지).
- **완료판정**: mock 으로 재폴링·복구 유닛 통과 + (장중) 모의 시장가 1건 fill 확정 실측.
- **검증**: `pytest -q -k "fill or reconcil or recovery"` + 장중 스모크 스크립트.
- **의존성**: S2.

### S4 — Circuit Breaker (연속 실패 자동 정지)

- **목표**: 같은 전략이 주문에 연속 N회(기본 3) 실패하면 자동 `paused` + 알림. **자동 재개는 없다**(사용자가 확인 후 수동 재개 — 법적/안전. Hummingbot도 CB는 없어 우리가 직접 설계하는 것임, §11.3).
- **대상**: `app/engine/scheduled_strategy_engine.py`, `app/models/models.py`(ScheduledStrategy 에 `consecutive_failures` 컬럼 + PENDING_COLUMNS), 알림은 기존 `telegram_alert`/FillToast 경로 재사용, `tests/`.
- **체크**: ①`rejected`/`failed`마다 카운터 증가, `acked` 성공 시 0으로 리셋 ②N회 도달 → status=`paused`+`exit_reason='circuit_breaker'`류 사유 기록+알림 발송(발송 실패해도 paused 는 유지 — fail-safe) ③rate-limit(초당 건수)로 인한 재시도는 `_send_order` 내부에서 이미 처리되므로 CB 카운트에 **이중 계산하지 말 것**(최종 실패만 1회로) ④paused 전략은 폴링에서 제외됨을 확인.
- **완료판정**: mock 3연속 실패 → paused+알림 mock 호출 1회, 성공 개입 시 리셋.
- **검증**: `pytest -q -k "circuit or breaker"` + e2e 회귀.
- **의존성**: S2.

### S5 — KIS 에러코드 명시 매칭 + 백오프 정교화

- **목표**: `_send_order`의 텍스트 매칭(`"초당 거래건수" in msg1`, 현재 126~142행)을 **에러코드(`msg_cd`) 매칭 우선**으로 강화. KIS 공식 문서화된 `EGW00201`(초당 거래건수 초과) 명시(09 문서 §5, 확인 3-0).
- **대상**: `app/adapters/hantu_broker.py`, `tests/test_hantu_broker.py`(기존 확장).
- **체크**: ①응답의 `msg_cd == "EGW00201"` 매칭(텍스트 매칭은 폴백으로 유지) ②재시도 백오프를 지수+jitter 로(모의 ≈2~3/초, 실전 20/초 실측 기록 반영) ③토큰류 에러(`EGW00121` 등 발견 시)도 코드 매칭 정리 ④기존 hashkey/custtype/tick 로직 불변.
- **완료판정**: mock 으로 EGW00201 → 재시도, 일반 거절 → 즉시 실패(재시도 안 함) 검증.
- **검증**: `pytest -q -k "hantu"`.
- **의존성**: 없음 (S2와 파일 겹침 없음 — 병렬 가능하나 S2 커밋 후 권장).

### S6 — 장중 라이브 통합 검증 (KIS 모의)

- **목표**: S1~S5를 장중(평일 09:00~15:30 KST) KIS 모의 A/B/C 로 실검증.
- **대상**: 신규 `e2e_kis_stability.py`(루트, 기존 e2e 스타일·UTF-8 가드).
- **체크**: ①동일 boundary 이중 실행 → 실제 주문 1건만 접수(멱등 실증) ②지정가 acked→미체결 유지(정직) ③시장가 acked→재폴링 fill 확정 ④강제 실패 유도(예: 잘못된 종목코드) 3회 → CB paused 실증 ⑤rate-limit 구간(연속 호출) 백오프 동작. 계정 A/B/C 순환·토큰 발급 분당 제한 주의(기존 e2e_kis_mock_bulk.py 참고).
- **완료판정**: 위 5개 시나리오 실측 로그 전부 확보(성공/실패 정직 기록).
- **검증**: 장중 실행 로그.
- **의존성**: S1~S5, 장중 시간.

### S7 — WS 재연결 공용 유틸 (병렬 가능)

- **목표**: python-kis 의 `_run_forever()`/`_restore_subscriptions()` 패턴(확인 3-0)을 공용 유틸로 — "끊김 감지 → 지수 백오프+jitter 재연결 → **끊기기 전 구독 목록 자동 재등록**".
- **대상**: 신규 `app/services/ws_reconnect.py`, 적용 1호 `app/services/realtime_quote_streamer.py`, `tests/`.
- **체크**: ①재연결 시 구독 상태 복원 콜백 인터페이스 ②백오프 상한·무한루프 방지 ③연결 상태를 정직하게 노출(연결 끊김을 숨기고 마지막 시세를 계속 보여주지 말 것 — §178) ④기존 스트리머 동작 회귀 0.
- **완료판정**: mock WS 서버로 끊김→재연결→재구독 테스트 통과.
- **검증**: `pytest -q -k "ws_reconnect or streamer"`.
- **의존성**: 없음.

### S8 — 키움 조건검색 ①: WebSocket 클라이언트 (병렬 가능)

- **목표**: §11.1 **확정 사실** 기반 구현 — 조건검색 4종(`ka10171~74`)은 전부 **단일 WebSocket 세션**(`wss://api.kiwoom.com:10000/api/dostk/websocket`), `trnm` 프로토콜(`CNSRLST`=목록조회, `CNSRREQ`=검색요청, `CNSRCLR`=실시간 해제). "일반=REST 폴링" 서술은 폐기된 오류이므로 절대 REST 폴링으로 구현하지 말 것.
- **대상**: 신규 `app/adapters/kiwoom_condition_ws.py`, `tests/`(mock WS).
- **체크**:
  1. **공식 가이드에서 `ka10172~174` 개별 상세 스키마를 직접 열람해 확정 후 구현**(§11.1 의 남은 갭 — 지금 문서엔 `ka10171` 스키마만 완전함). 열람 결과를 코드 주석+09 문서 §11.1 에 보강 기록.
  2. 조건식 목록조회 → 검색 요청 → 실시간 편입/이탈 push 수신 → 해제, 전부 한 WS 세션. S7 의 ws_reconnect 유틸 사용(재연결 시 실시간 조건 재등록).
  3. **조건식은 HTS(영웅문)에서만 생성/편집 가능**(확인 3-0) — API 는 불러오기/실행만. 앱에서 조건식을 만들게 하는 UI/API 를 절대 설계하지 말 것.
  4. 참고 코드: `younghwan91/kiwoom-rest-api` 의 `condition_search.py`(dict 를 기존 WS 세션으로 전송하는 구조), 블로그 `quant.i-whale.com`(pykiwoom 예제). 참고만 하고 우리 어댑터 규약(BrokerAdapter/기존 kiwoom 어댑터 스타일)에 맞춰 작성.
- **완료판정**: mock WS 로 목록/요청/편입push/해제 전 흐름 유닛 통과. (라이브는 키움 REST 모의 앱키 필요 — 블로커 B-A, 키 오면 라이브 스모크.)
- **검증**: `pytest -q -k "condition"` + `import main`.
- **의존성**: S7(재연결 유틸). 라이브 검증만 B-A.

### S9 — 키움 조건검색 ②: `entry_condition_type='condition_search'` 편입

- **목표**: 조건검색 편입 이벤트를 **기존 사전동의 흐름의 진입조건**으로 추가 — `_INDICATOR_ENTRIES`(146행: rsi_below/macd_cross_up/ma_cross_up/bb_lower) 와 같은 계열로 `condition_search` 신호원 추가. **새 매매 경로 금지**(규칙 1).
- **대상**: `app/engine/scheduled_strategy_engine.py`(진입조건 판정), `app/models/models.py`(필요시 `entry_condition_value`에 조건식 ID/이름 저장 — 기존 컬럼 재사용 우선), 데스크톱 `StrategyForm`(조건식 불러오기 드롭다운 — 최소), `tests/`.
- **체크**: ①사용자가 등록 시 조건식을 선택(목록은 S8 클라이언트로 조회) ②편입 이벤트 도착 = 진입조건 충족 → 이후는 기존 pending_entry→entered 흐름 그대로(사전동의·감사·멱등 전부 기존 계층 통과) ③키움 인스턴스가 아닌 전략에는 이 옵션 비노출 ④WS 미연결 시 정직한 "감시 불가" 상태(§178).
- **완료판정**: mock 편입 이벤트 → 진입 실행(모의) E2E 유닛, tsc 0.
- **검증**: `pytest -q -k "condition or scheduled"` + `cd alpha-desktop && npx tsc --noEmit`.
- **의존성**: S8, S2.

### S10 — 브릿지 relay outbound-초기화 완성 (병렬 가능)

- **목표**: OCX 브릿지 토폴로지를 "백엔드→사용자PC 인바운드 호출"에서 **"사용자PC 브릿지가 백엔드 릴레이에 outbound WS 접속·세션 유지"** 로 — NAT/방화벽 우회(koapy 도 원격은 사용자 터널에 맡김 → 자체 릴레이가 우리 답, 09 문서 §3). 기존 `bridge_relay.py` 방향을 완성하는 것이지 신규 설계가 아니다.
- **대상**: `app/services/bridge_relay.py`, `broker_bridge/bridge_server.py`, `app/api/routes/bridge_internal.py`(READ 후 필요시), `tests/test_bridge_routing.py`(기존 확장).
- **체크**: ①브릿지가 백엔드 `/ws` 릴레이에 접속·인증(BRIDGE_INTERNAL_TOKEN)·유지(S7 재연결 유틸) ②백엔드가 주문/조회 요청을 릴레이 세션으로 라우팅, 타임아웃 시 정직 실패 ③Day8 의 `execution_location`/`check_bridge_health` 정합 유지 ④브릿지 미접속 = 기존대로 정직 스킵.
- **완료판정**: 스텁 브릿지(로컬 프로세스)로 outbound 접속→요청 왕복→끊김→재접속 통과.
- **검증**: `pytest -q -k "bridge or relay"`.
- **의존성**: S7. (OCX 실기기 검증은 회장님 B9 — 스텁까지가 이번 범위.)

### S12 — 조건검색식 메뉴 신설 (핀큐AI 자체 조건 빌더 + 프리셋) 【회장님 지시 2026-07-09】

- **목표**: 프로그램에 **조건검색 메뉴를 신설** — 사용자가 조건식을 **직접 만들어 입력**하고, 리서치에서 검증된 지표 패턴 **프리셋**도 기본 제공. 결과 종목은 기존 [예/아니오] 간편등록(사전동의 ScheduledStrategy)으로 연결.
- **⚠️ 설계 원칙(혼동 금지)**: 키움 API 로는 조건식 생성이 **불가능**(HTS 전용, 확인 3-0)이므로, "직접 입력"은 **핀큐AI 자체 조건검색 엔진**으로 구현한다(우리 `app/engine/indicators.py` + `signal_scanner.py` 데이터 파이프 재사용). 같은 메뉴 안에 소스 2개를 구분 표기: ①**내 조건식(핀큐AI)** — 앱에서 생성/편집/실행 ②**영웅문 조건식(키움)** — S8·S9 완성 시 불러오기/감시 전용(그 전까지 "연동 준비중" 정직 표기).
- **대상**: 신규 `app/models/condition_models.py`(`UserCondition`: user_id·name·rules JSON·universe·tz-aware — ★models.py/runtime_migrations.py 는 S1 소유이므로 건드리지 말고 별도 모듈로. Base.metadata 등록은 라우트 import 체인으로 보장★), 신규 `app/ai/condition_engine.py`(규칙 평가기), 신규 `app/api/routes/condition_search.py`(CRUD+scan, get_current_user 소유권), 데스크톱: `useLayoutStore.ts`(MainTab 에 `condition` 추가)·`TradingScreen.tsx`(탭 렌더)·신규 `components/condition/ConditionSearchPanel.tsx`, `tests/`.
- **체크**:
  1. 규칙 모델: `[{indicator: rsi|macd_hist|ma_cross|bb_pos|volume_surge|momentum|price|change_rate, op: <|>|cross_up|cross_down, value, params{period 등}}]` AND 조합(v1은 AND만 — OR 는 조건식 여러 개로). indicators.py 함수 재사용, 중복 구현 금지.
  2. 스캔: 유니버스(KOSPI/KOSDAQ 유동성 상위 + 코인)를 signal_scanner 와 동일한 실데이터(FDR/업비트)로 평가 → 충족 종목 리스트(근거 값 포함). 캐시(60초)로 과도한 외부호출 방지. 데이터 부족 종목은 정직 제외(§178).
  3. **프리셋 시드**(딥서치 확보 패턴 — 전부 우리 지표 라이브러리로 구현 가능한 검증된 조합): `RSI 과매도 반등`(RSI14<30 + 5일 모멘텀 반전), `골든크로스+거래량`(MA5>MA20 상향돌파 + 거래량 20일比 2배↑), `볼린저 하단 터치`(bb_pos<0.05 + RSI<40), `MACD 상향돌파`(macd_hist cross_up 0), `거래량 급증 모멘텀`(volume_surge≥3 + 등락률 0~15%) — signal_scanner 가중치 로직과 §11.4 조건검색 블로그(quant.i-whale.com 계열) 패턴 기반. 프리셋은 수정 불가 원본+복제 후 편집 가능.
  4. UI: 조건 빌더(지표 드롭다운+연산자+값+기간), 저장 목록, [실행] → 결과 테이블(종목·현재가·근거값), 각 행 [예/아니오] 간편등록(AIRecommendations 패턴 재사용). **§178 법적 문구**("조건검색 결과는 매수추천이 아닙니다") 명시. 용어: '조건검색'·'시스템트레이딩'(자동매매 금지).
  5. 실행/등록 모두 기존 사전동의 경로만 사용 — 조건 충족 시 자동 주문하는 신규 경로 금지(감시→사용자 승인→등록). ※조건검색을 진입 신호원으로 쓰는 건 S9 의 `entry_condition_type` 확장(`finq_condition` 값 추가)으로 — 등록 시 사용자가 명시 선택하는 사전동의 구조는 동일.
- **완료판정**: 조건 생성→스캔→결과→[예] 등록 E2E(모의) + 프리셋 5종 시드 + tsc 0.
- **검증**: `pytest -q -k "condition_engine or condition_search"` + `cd alpha-desktop && npx tsc --noEmit` + `import main`.
- **의존성**: 없음(S8·S9 와 병렬 가능 — 키움 소스는 자리만).

### S13 — 차트 인디케이터 커스터마이징 (MACD·RSI 등) 【회장님 지시 2026-07-09】

- **목표**: 차트에서 사용자가 지표를 **켜고 끄고 파라미터를 조절**할 수 있게 — 현재 `ChartPanel.tsx`(246줄, lightweight-charts)는 MA5 고정선 하나뿐.
- **대상**: `alpha-desktop/src/components/trading/ChartPanel.tsx`, `CoinChartPanel.tsx`(공용 로직은 신규 훅 `src/hooks/useChartIndicators.ts` 로 추출), 신규 지표 설정 스토어(`useChartSettingsStore` — localStorage persist, `useEnvSettingsStore` 패턴), 설정 UI(차트 우상단 ⚙ 팝오버).
- **체크**:
  1. 오버레이 지표: **MA(기간 커스텀, 다중 — 예: 5/20/60/120 토글)**, **볼린저밴드(기간/표준편차 조절)**, EMA. 캔들 위 라인/밴드.
  2. 하단 서브패널 지표: **RSI(기간 조절, 30/70 기준선)**, **MACD(fast/slow/signal 조절, 히스토그램+시그널선)**, 거래량. lightweight-charts 는 멀티페인이 없으므로 **차트 인스턴스 스택 + timeScale 동기화**(`subscribeVisibleLogicalRangeChange`)로 구현 — 크로스헤어/줌 연동.
  3. 지표 계산은 **클라이언트 사이드**(캔들 데이터가 이미 있음 — 단순 수식, 백엔드 왕복 불필요). 계산식은 백엔드 `app/engine/indicators.py` 와 동일 수식으로(값 불일치 방지 — 주석에 대응 함수 명시).
  4. 설정은 localStorage 영속(종목 바뀌어도 유지), 기본값 = 현재와 동일(MA5 만 ON — 기존 사용자 화면 급변 방지).
  5. 색상: 브랜드/KRX 규칙 준수 — 캔들 상승 빨강/하락 파랑 불변, 지표선은 기존 `CHART_*` 토큰 계열에서 확장.
- **완료판정**: MA 다중/볼린저/RSI/MACD/거래량 토글+파라미터 조절 실동작(주식·코인 차트 양쪽), tsc 0, vite build 0.
- **검증**: `cd alpha-desktop && npx tsc --noEmit && npx vite build 2>&1 | tail -3` + 렌더러 육안(가능 시).
- **의존성**: 없음.

### S11 — 최종 회귀 게이트 + 문서 갱신

- **목표**: 스프린트 전체 회귀 0 확인 + 산출물 문서화.
- **체크**: ①전체 pytest — **stash-diff 방식**(§4)으로 신규 실패 0 증명(베이스라인 ~39개는 기존 환경성) ②`e2e_advanced_strategy.py` EXIT 0 ③`import main` OK ④admin build·모바일/데스크톱 tsc 0(건드렸으면) ⑤09 문서에 구현 결과 역기록(§10 표에 완료 표시, §11.1 스키마 보강) ⑥`project_alpha_rebuild.md` 메모리 갱신 ⑦**09 문서에 §12 벤치마크 비교표가 추가돼 있으면**(별도 세션이 백그라운드로 생성 중이었음) 읽고 이 지시서와 모순되는 결론이 있는지 검토·보고.
- **⚠️ 상시 규칙**: `09_TRADING_STABILITY_RESEARCH.md` 는 벤치마크 세션이 **계속 갱신 중**이다. **매 스프린트 착수 전에 파일 mtime/새 섹션(§12~)을 체크**하고, 새 결론이 현재 작업과 관련되면 반영 여부를 판단해 기록하라.
- **검증**: 위 전부의 실제 출력.
- **의존성**: S1~S10.

---

## 3. 회장님(사용자)만 가능한 블로커 — 미리 요청

| # | 블로커 | 관련 |
|---|---|---|
| B-A | **키움 REST API 모의 앱키** 발급(`openapi.kiwoom.com`) + 영웅문 HTS 에서 테스트용 조건식 1개 생성 | S8·S9 라이브 검증 |
| B-B | (선택) 유튜브 시리즈 "키움증권 REST API 자동매매 프로그램 실시간 제작" 시청 검토 — 09 문서 §11.4 링크. TR 요청제한·실시간등록 97개 제한 등 실전 팁 | S8 참고 |
| B-C | OCX 32bit 실기기 (스텁 검증 후 실검증) | S10 |
| B-D | 코인원 소액 입금 + 실주문 1클릭 (D4 완결 — 지난 스프린트에서 경로 검증 완료) | 별건 |

---

## 4. 검증 표준 (매 커밋 전)

```
1) 대상 pytest + 신규 테스트 통과
2) 전체 회귀는 stash-diff 로 증명:
   - 전체 실행: ALPHA_SKIP_SCHEDULERS=1 PYTHONUTF8=1 .venv/Scripts/python.exe -m pytest -q --tb=no -p no:cacheprovider
     → FAILED 목록을 파일 A 로 저장
   - 변경 소스만 git stash push → 같은 명령 → 파일 B → git stash pop
   - comm -23 A B 가 비어야 회귀 0 (⚠️ pytest unraisableexception 경고가 FAILED 줄에 붙어
     오탐을 만들 수 있음 — 오탐 의심 시 해당 테스트를 단독 2회 실행해 사전존재 여부 확인)
3) e2e_advanced_strategy.py EXIT 0 · import main OK
4) 장중 검증(S3/S6)은 KST 09:00~15:30 · 모의키 A/B/C 순환 · 토큰 분당 1회 제한 주의
```

**핵심 불변식**: 실주문은 ScheduledStrategy(사전동의)+감사로그로만 · 멱등키에 timestamp 금지 · `[반박됨]` 주장 인용 금지 · 모의키만 사용 · 검증 없이 넘어가지 않는다 · main 머지는 회장님 승인.
