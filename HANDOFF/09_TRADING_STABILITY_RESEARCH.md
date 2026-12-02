# 09 · 시스템트레이딩 안정성 오픈소스 리서치 (2026-07-09)

> 목적: 핀큐AI의 실매매 API 연동 불안정 문제를 해결하기 위해, GitHub 공개 오픈소스·기술 블로그·유튜브를 조사해 실전 검증된 설계 패턴을 확보한다.
> 방법: 딥리서치 하네스(6개 검색 앵글 병렬 → 25개 소스 수집 → 97개 주장 추출 → 상위 25개 3자 교차검증(2/3 다수결) → 종합).
> **신뢰도 표기**: `[확인 3-0]`=만장일치 확인, `[확인 2-1]`=다수 확인(소수 이견 있음), `[반박됨]`=검증 결과 근거 부족으로 기각(사실로 인용 금지, 참고만).
> **범위 제약(회사 정책)**: 이 리서치와 제안은 전부 "사용자가 사전 설정·동의한 조건을 안정적·정확하게 실행하는 엔진"의 안정성/보안 고도화에 한정한다. AI/봇이 스스로 종목·매매를 판단해 임의 실행하는 완전자동(일임형) 매매 설계는 자본시장법 §6 위반 리스크로 조사·제안 대상에서 제외했다.
> 상호참조: [`04_TRADING_ENV.md`](04_TRADING_ENV.md)(현재 매매환경 실태), [`OPUS_ROADMAP_30DAY_2026-07.md`](OPUS_ROADMAP_30DAY_2026-07.md)(진행 중인 개발 로드맵) — 이 문서는 로드맵을 대체하지 않고 갭별 기술 근거를 보강한다.
> **⚠️ §11(후속 리서치, 2026-07-09)에서 §1·§6의 일부 결론이 정정/보강됨** — 특히 키움 조건검색 프로토콜(§1→§11.1)과 TradingCodex 멱등성 평가(§6→§11.2)는 §11이 최신 결론이니 그쪽을 우선 참고할 것.
> **📊 §12에 21개 프로젝트 상세 벤치마크 비교표 추가됨(2026-07-09)** — 한국 증권사 생태계·코인/글로벌·해외 프레임워크 3그룹, 정량(별점/라이선스/활성도) + 정성(멱등성/ack-fill/WS재연결/circuit breaker/보안) 지표.

---

## 0. 한눈에 보기 — 갭 6개 × 참고 프로젝트

| # | 우리 갭 (`04_TRADING_ENV.md` 기준) | 가장 쓸만한 참고 | 신뢰도 |
|---|---|---|---|
| 1 | 키움 조건검색식 연동 스텁 | `koapy`(gRPC 브릿지), `kw_condition`(OCX 콜백 패턴), `younghwan91/kiwoom-rest-api`(REST 래퍼) | 확인 3-0 |
| 2 | 주문 멱등성/중복주문 방지 임시방편 | `python-kis`(미체결 조회·복구), `NautilusTrader`(execution reconciliation) | 확인 3-0, 단 세부는 일부 반박 |
| 3 | 체결확인(접수≠체결) 부정확 | `python-kis`(KisOrder.pending), `NautilusTrader`(reconciliation 개념) | 확인 3-0 (세부 3단계 분류는 반박) |
| 4 | OCX↔클라우드 브릿지 토폴로지 미확정 | `koapy`(32bit gRPC 서버 분리), 키움 REST 전환(OCX 자체 회피) | 확인 3-0 |
| 5 | WS 재연결/heartbeat/circuit breaker 미비 | `python-kis`(자동 재연결+재구독) | 확인 3-0 |
| 6 | 다중계좌/키 로테이션 확장 | KIS 공식 레포의 EGW00201 문서화 + 계정 순환은 우리가 이미 구현 중(A/B/C) | 확인 3-0 |

---

## 1. 갭 1 — 키움 조건검색식

### 조사 결과
- **조건식은 항상 HTS(영웅문)에 저장**되고, API/앱 쪽에서는 조건식을 **생성·편집할 수 없다** — 불러오기·실행만 가능. 이 제약은 레거시 OCX부터 최신 REST까지 일관됨. `[확인 3-0]` (`elbakramer/koapy`, `coreanq/kw_condition`, 키움 공식 개발가이드)
  - **의미**: 핀큐AI가 "조건식을 앱 안에서 만들게" 설계하면 안 되고, 회원이 영웅문 HTS에서 미리 만들어둔 조건식을 **불러와서 감시·트리거로만** 쓰는 UX여야 한다.
- **키움 REST API 공식 TR 4종**: 조건검색 목록조회(`ka10171`), 조건검색 요청 일반(`ka10172`, `trnm='CNSRREQ'`), 조건검색 요청 실시간(`ka10173`), 조건검색 실시간 해제(`ka10174`, `trnm='CNSRCLR'`). `[확인 3-0]` (키움 공식 가이드, `younghwan91/kiwoom-rest-api`)
  - ⚠️ **반박됨**: "`ka10172`=REST 폴링형, `ka10173/74`=WebSocket형"이라는 단순 이분법 해석은 검증에서 기각(`0-3`). `ka10172`도 `trnm` 기반 프로토콜(`CNSRREQ`)을 쓰는 것으로 보여 4개 TR이 실제로는 같은 트랜잭션 프로토콜 계열(단발 HTTP인지 지속 WebSocket 세션인지 불명확)일 가능성이 있다. **코드 레벨로 직접 재확인 필요** — 공식 SDK 예제를 실행해 프로토콜 계층(HTTP vs WS 세션)을 캡처해볼 것.
- **구현 패턴 2가지**:
  - `koapy`(gRPC): 32bit 전용 OCX를 32bit gRPC 서버가 감싸고, 클라이언트(64bit/원격)가 gRPC로 호출. 조건식 목록·단순검색·실시간검색(`GetCodeListByConditionAsStream`)을 모두 지원. **갭4(OCX 브릿지)와 갭1을 동시에 푸는 구조.**
  - `kw_condition`: REST/WS가 아닌 **OCX 콜백 + Qt 이벤트루프 폴링**으로 동기식처럼 보이게 결과를 받는 패턴 (`request_condition()` → `common_util.process_qt_events()`로 콜백 대기 → `get_transaction_result('condition')`).
  - `younghwan91/kiwoom-rest-api`: OCX 없이 REST로 207개 엔드포인트 커버, `api.condition_search` 모듈에 조건식 목록/일반검색/실시간 등록·해제 구현.

### 핀큐AI 적용 제안
- 우리 하이브리드 아키텍처(REST=서버 자동실행, OCX=사용자 PC 브릿지)와 정확히 맞물리는 건 **koapy식 gRPC 서버-클라이언트 분리**다. 다만 신규 구축이면 OCX 자체를 걷어내고 **키움 REST 전환**(`ka10171~74`)이 장기적으로 더 낫다 — OS/클라우드 독립적이라 우리 서버 실행 구조(ScheduledStrategy 엔진)에 자연스럽게 편입된다.
- 실행 순서 제안: ① `ka1017x` 4개 TR을 공식 SDK로 직접 호출해 프로토콜 확정(반박된 이분법 재검증) → ② `app/adapters/kiwoom_bridge_broker.py`에 조건검색 결과 폴링/구독 메서드 추가 → ③ 조건검색 편입 이벤트를 `ScheduledStrategy`의 `entry_condition_type`에 `condition_search` 옵션으로 새로 추가(기존 `price_below/rsi_below`와 동일한 사전동의 흐름에 편입 — 새 매매 경로를 만들지 않고 기존 합법 경로에 신호원만 추가).

---

## 2. 갭 2·3 — 주문 멱등성 / 체결확인(ack vs fill)

### 조사 결과
- `python-kis`: 웹소켓이 끊기면 **자동 재연결 + 끊기기 전 실시간 구독(시세/호가/체결) 자동 재등록**. 주문 객체(`KisOrder`)는 `pending`/`pending_order.pending_qty`로 미체결 상태 조회, v2.1.0부터 **미체결 주문이 프로토콜을 지원해 프로세스 재시작 후에도 주문 객체 복구 가능**, `account.pending_orders()`로 계좌 전체 미체결 순회. `[확인 3-0]` — 소스코드(`pykis/client/websocket.py`)의 `_run_forever()`/`_restore_subscriptions()`까지 확인됨.
- `NautilusTrader`(Rust 네이티브, 프로덕션급, 백테스트/페이퍼/라이브를 단일 코어로 통합): **execution reconciliation** — 거래소의 실제 주문/포지션 상태와 시스템 내부 상태를 대사(align). 캐시가 있으면 누락 이벤트를 생성해 정렬, 캐시가 없으면 거래소 데이터로 처음부터 재구성. `[확인 3-0]`
  - ⚠️ **반박됨**: "모든 실행 이벤트를 캐시 DB에 완전 영속화" 및 "주문 결과를 Confirmed/Definitively rejected/Denied locally 3단계로 명확히 구분"이라는 세부 주장은 근거 부족으로 기각. NautilusTrader GitHub 이슈(#3176)에 **재연결 시 중복주문 생성 버그** 리포트가 있어, reconciliation이 실전에서도 완벽하지 않을 수 있음을 참고할 것.
- **현실 체크**: 실제 한국 증권사 소규모 실전 봇(`geongi-im/kis-us-auto-trading`, 5 stars)은 클라이언트 주문ID 멱등키가 아니라 **"해당 종목 미체결 주문 존재 여부 확인 후 신규주문 스킵"** 수준의 단순 로직만 구현. `[확인 3-0]` — 즉 핀큐AI의 현재 임시방편 상태가 업계 소규모 프로젝트에서도 흔하다. 우리가 이미 갖고 있는 "정정 후 취소=수량없음으로 이중주문 차단" 수준도 이들보단 낫다.
- `Hummingbot`: 이번 조사에서 README/랜딩페이지 수준으로는 멱등성·circuit breaker 구현 근거를 확보하지 못함(`0-3` 반박) — **코드 레벨 후속조사 필요**(`hummingbot/connector` 디렉토리).

### 핀큐AI 적용 제안 (`app/engine/scheduled_strategy_engine.py`, `app/adapters/hantu_broker.py` 대상)
1. **클라이언트 주문ID 멱등키 도입**: 주문 생성 시 `strategy_id + tier + timestamp` 조합의 UUID를 클라이언트 주문 참조값으로 생성해 DB에 선기록(`status=submitting`) 후 브로커 호출. 재시도 시 동일 UUID로 "이미 제출됨" 체크 — 지금처럼 "정정취소 부작용으로 우연히 막히는" 구조에서 **의도적 멱등키 구조**로 전환.
2. **접수(ack)와 체결(fill) 상태를 DB 컬럼으로 분리**: 현재 `_execute_exit`가 "주문 성공 확인 후에만 exited 기록"하도록 이미 수정된 건 맞는 방향(`04_TRADING_ENV.md` §3.3). 여기에 `order_status`를 `submitted → acked → filled/rejected` 3단계로 세분화하고, `get_order_fills`(KIS `inquire-daily-ccld`)를 즉시 1회가 아니라 **짧은 간격 재폴링(예: 3초×5회)**으로 확인 — "모의투자 당일체결 반영 지연" 이슈(메모리에 이미 기록된 미해결 항목)에 대응.
3. **재시작 시 미체결 주문 복구**: `python-kis`의 `pending_orders()` 패턴을 참고해, 서버 재시작 시 `entered` 상태이면서 최근 주문의 fill 여부가 불명확한 `ScheduledStrategy` 레코드를 기동 시 재조회하는 복구 루프를 `main.py` lifespan에 추가.
4. **circuit breaker**: 동일 인스턴스에서 연속 N회(예: 3회) 주문 실패 시 해당 인스턴스의 `ScheduledStrategy` 폴링을 자동 `paused` 전환 + 텔레그램/토스트 알림. 지금은 실패해도 다음 폴링 주기(10~30초)에 계속 재시도하는 구조로 보임 — 무한 재시도 방지 필요.

---

## 3. 갭 4 — OCX↔클라우드 브릿지 토폴로지

### 조사 결과
- `koapy`가 정확히 이 문제(32bit 전용 OCX를 원격/64bit에서 제어)를 겨냥한 **gRPC 서버-클라이언트 분리** 검증 사례. `[확인 3-0]`
- 업계 전반 흐름: 32bit OCX(OpenAPI+) 기반 자동매매는 **"클라우드 배포가 구조적으로 불가능"** 하다는 점이 반복적으로 지적되며, REST API로의 전환이 "OCX 탈출" 경로로 소개됨(`algolab.co.kr` 블로그, `[확인 근거 있음, 세부 반박 일부]`).

### 핀큐AI 적용 제안
- 현재 우리 구조(`broker_bridge/bridge_server.py`가 사용자 PC에서 REST `:5000`/WS `:5001` 노출, 백엔드가 `KIWOOM_BRIDGE_URL`로 호출)는 **개념적으로 koapy의 gRPC 분리와 동일한 패턴**이라 방향은 맞다. 미확정 항목(`04_TRADING_ENV.md` §5.3 TODO)인 "클라우드↔사용자PC 역방향 터널"만 남은 것 — koapy도 로컬 네트워크를 벗어나는 원격 연결은 사용자가 직접 SSH 터널/VPN을 구성해야 한다고 안내하는 것으로 보아, **자체 프로토콜을 새로 설계하기보다 검증된 릴레이 방식(예: WebSocket 릴레이 서버를 백엔드에 두고 브릿지가 outbound로 접속해 세션을 유지하는 방식 — NAT/방화벽 우회에 유리)**을 권장. 이미 `app/services/bridge_relay.py`가 이 방향으로 시작된 것으로 보이니, 신규 설계보다는 기존 relay를 outbound-초기화 방식으로 완성하는 쪽이 리스크가 적다.
- 중기적으로는 키움도 REST API 전환 흐름이 있으므로, **OCX 브릿지는 "레거시 지원"으로 유지하고 신규 회원 온보딩은 REST 우선으로 유도**하는 것이 "브릿지 미가동=실전 불가" 리스크를 구조적으로 줄인다.

---

## 4. 갭 5 — WebSocket 재연결 / heartbeat / circuit breaker

`python-kis`의 자동 재연결+구독 복구, `NautilusTrader`의 reconciliation이 가장 구체적인 참고 사례(내용은 §2와 동일). 핀큐AI의 실시간 시세/호가 WS 배선(모바일 시세탭, 코인 틱차트 등)에도 동일하게 "연결 끊김 감지 → 지수 백오프 재연결 → 끊기기 전 구독 목록 재등록" 패턴을 표준 유틸리티로 뽑아서(`app/services/ws_reconnect.py` 등) 여러 어댑터가 공유하도록 하는 걸 제안.

---

## 5. 갭 6 — 다중 계좌 / 레이트리밋

- KIS 공식 저장소가 **`EGW00201`(초당 거래건수 초과)** 에러코드를 명시적으로 문서화하며, **모의투자 계좌가 실전투자 계좌보다 호출 제한이 더 낮다**고 공식 언급. `[확인 3-0]` (`koreainvestment/open-trading-api` 공식 README + 독립 블로그 2건)
  - 우리가 겪은 "모의투자 100회 테스트에서 초당 2~3회 제한, 실계좌는 20회 여유"라는 실측(`project_alpha_rebuild.md` 기록)과 정확히 일치 — 공식 근거로 재확인됨. 계정 A/B/C 순환 방식은 이미 올바른 대응이었다는 것도 확인.

### 적용 제안
- `EGW00201` 에러코드를 우리 `hantu_broker.py`의 재시도 로직에서 **명시적으로 매칭**(현재 텍스트 매칭 방식이면 코드 매칭으로 강화)해 백오프 시간을 정교화.
- 다계좌 순환을 지금처럼 "테스트용 A/B/C"에 머물지 말고, 실서비스에서도 **회원별 요청을 계정 풀에 라운드로빈**하는 구조로 일반화할지는 사업 결정 필요(회원마다 자기 계좌를 쓰므로 이 갭은 사실 "우리 시스템 계정"보다 "회원 개별 계좌의 레이트리밋 방어"가 더 중요 — 이 부분은 이미 아키텍처상 회원별 독립이라 자연 해소됨을 확인).

---

## 6. 레퍼런스 레포 심층분석 — TradingAgents / TradingCodex

회장님이 지목하신 두 프로젝트를 깊이 분석한 결과, **둘 다 "의사결정 조직 구조" 참고용이지 "체결 엔진 안정성" 참고용은 아니다.**

### TauricResearch/TradingAgents
- 애널리스트팀(펀더멘털/감정/뉴스/기술) → 리서처팀(Bull/Bear 토론) → 트레이더 → 리스크관리팀+포트폴리오 매니저(최종 승인/거절)로 이어지는 멀티에이전트 구조. 실제 투자회사 조직을 모방했다고 스스로 설명. `[확인 3-0]` (GitHub README + arXiv 논문 2412.20138)
- ⚠️ **핵심 한계**: 승인이 나도 주문은 **"시뮬레이션 거래소"**로만 전송된다. 실계좌 실행·멱등키·재시도/circuit breaker·특정 브로커 API 연동이 **전혀 없는 연구용(백테스트) 프레임워크**다. `[확인 2-1/3-0]` — 제3자 포크(AlpacaTradingAgent 등)가 실거래 기능을 별도로 "추가"한 것 자체가 원본에 없었다는 방증.
- **결론**: "애널리스트→리서처(토론)→트레이더→리스크게이트" 라는 **역할 분리 구조 자체**는 우리 AI 자산운용본부 기획(보류 중)에 참고 가치가 있지만, 체결 안정성 관련해선 가져올 게 없다.

### monarchjuno/tradingcodex
- `head-manager` 에이전트(intake/workflow dispatch/coordination/artifact acceptance/synthesis/validation-audit 담당) + 전문 애널리스트 에이전트(fundamental/technical/news/macro/instrument/valuation) 분리, `risk-manager`가 policy readiness·approval readiness·approval receipts로 구성된 "리스크 게이트"를 둠. `[확인 3-0]` — Apache-2.0, ~281 stars, 활발히 개발 중(최근 릴리스 2026-07-08). self-described **pre-1.0/early-stage**이며 README에 "자율매매봇이 아니다"라고 명시.
- ⚠️ **중요 — 반박됨**: README에 "Order tickets, approvals, policy checks, **idempotency**, broker connections... stay behind Django service-layer gates"라는 문구가 있지만, **이것이 실제로 멱등성을 강제하는 구현이라는 근거는 검증 과정에서 확보하지 못했다(`1-2` 반박)**. 즉 **문서상 언급은 있으나 실제 코드 검증은 안 됨** — README를 실전 구현 근거로 오인하면 안 된다.
- **결론**: 조직 설계(승인 게이트 개념)는 참고할 수 있으나, "TradingCodex가 멱등성을 이미 잘 구현했으니 그대로 가져오면 된다"는 판단은 시기상조. 실제로 가져오려면 GitHub에서 `models.py`/`views.py`/migrations를 직접 열람해 재검증 필요(아래 미해결 질문 참고).

---

## 7. 보안 실무 (참고, 검증 얕음 — 후속조사 권장)

- `insight.infograb.net`(Vault 블로그)이 시크릿 관리 앵글에서 상위 소스로 잡혔으나 개별 주장이 상위 25개 검증 대상에는 들지 못해 신뢰도 등급을 매기지 못했다. 다만 **우리가 이미 갖춘 것**(Fernet 암호화 저장, `.env`/Render Environment 분리, 3중 감사로그, JWT+rate limit)은 이번 조사에서 나온 "필수 체크리스트" 항목들과 방향이 일치한다.
- **후속조사 제안**: HashiCorp Vault류 시크릿 매니저로의 이관(현재는 `.env`/Render Dashboard 수동 입력 — 회장님이 8종 키를 Blueprint 폼에 직접 입력하는 방식, `project_alpha_rebuild.md` 기록)이 시크릿 로테이션 자동화 관점에서 가치가 있는지는 별도 라운드로 조사할 것.

---

## 8. 유튜브 조사 — 사실상 미확보 (정직한 한계 고지)

이번 라운드에서 유튜브 영상은 **직접 시청이 불가능**했고, 검색으로 잡힌 영상 URL 3개 중 2개는 검증 불가(unreliable)로 탈락, 1개만 블로그 등급으로 약하게 통과했다. **"자동매매 시스템 구축", "퀀트 트레이딩 봇", "키움 조건검색 자동매매" 관련 한국어 채널/영상 목록은 이번 조사로 확보하지 못했다.** 필요하시면 이 주제만 별도로 웹서치 라운드를 한 번 더 돌리거나, 특정 채널/영상 링크를 주시면 그 영상의 설명란·자막·댓글 기반으로 조사하겠다.

---

## 9. 미해결 질문 (후속 조사 필요 — 우선순위순)

1. **키움 `ka10171~74`가 실제로 단발 HTTP REST인지 지속 WebSocket 세션(trnm 프로토콜)인지** — 공식 SDK 예제를 직접 실행/캡처해 프로토콜 계층 확정. (갭1 설계 전 필수)
2. **TradingCodex의 리스크 게이트가 실제 Django 코드에서 멱등성을 어떻게 구현하는지** — README 대신 `models.py`/`views.py`/migrations 직접 열람. (참고 여부 판단 전 필수)
3. **Hummingbot/freqtrade의 실제 소스코드에서 idempotency key·circuit breaker·ack/fill 구분 로직** — README 수준에서 막힘, `hummingbot/connector` 디렉토리 코드 검색 필요.
4. **한국어 유튜브 채널/영상 목록** — 별도 라운드 필요(§8).

---

## 10. 다음 단계 제안 (실행은 회장님 확인 후)

이 문서는 리서치 산출물이며, **실제 코드 변경은 아직 하지 않았다.** 아래는 §1~5의 적용 제안을 `OPUS_ROADMAP_30DAY_2026-07.md` 흐름에 끼워 넣을 경우의 우선순위 초안이다 — 착수 전 확인 부탁드린다.

| 순위 | 작업 | 대상 파일 | 근거 갭 |
|---|---|---|---|
| 1 | 주문 멱등키 도입(클라이언트 주문 UUID + `submitting→acked→filled` 상태 분리) | `scheduled_strategy_engine.py`, `models.py`(ScheduledStrategy) | 갭2·3 |
| 2 | circuit breaker(연속 N회 실패 시 자동 `paused`+알림) | `scheduled_strategy_engine.py` | 갭2·5 |
| 3 | `EGW00201` 등 KIS 에러코드 명시적 매칭 재시도 | `hantu_broker.py` | 갭6 |
| 4 | 키움 `ka1017x` 프로토콜 확정 후 조건검색 어댑터 구현 → `entry_condition_type=condition_search` 추가 | `kiwoom_bridge_broker.py`, `scheduled_strategy.py` | 갭1 |
| 5 | WS 재연결 공용 유틸(`ws_reconnect.py`) 추출 | 신규 파일, 기존 WS 배선 리팩터 | 갭5 |
| 6 | 브릿지 relay를 outbound-초기화 방식으로 완성(NAT/방화벽 우회) | `bridge_relay.py`, `bridge_server.py` | 갭4 |

---

### 근거 소스 전체 목록

**GitHub**: `koreainvestment/open-trading-api`(공식) · `Soju06/python-kis` · `tauricresearch/tradingagents` · `monarchjuno/tradingcodex` · `elbakramer/koapy` · `geongi-im/kis-us-auto-trading` · `younghwan91/kiwoom-rest-api` · `coreanq/kw_condition` · `smallfish06/krsec` · `nautechsystems/nautilus_trader` · `hummingbot/hummingbot`
**공식문서**: 키움 REST API 가이드(`openapi.kiwoom.com`), `nautilustrader.io/docs`, arXiv 2412.20138
**블로그**: `algolab.co.kr`(키움 REST 전환 가이드), `insight.infograb.net`(Vault), `pabburi.co.kr`(키움 조건검색)
**리서치 통계**: 6개 검색 앵글 · 25개 소스 수집 · 97개 주장 추출 · 상위 25개 검증(19 확인/6 반박) · 종합 후 9개 핵심 발견.

---

## 11. 후속 리서치 (2026-07-09, §9 미해결 질문 4개 코드/원문 레벨 재검증)

> 1차 리서치가 README/랜딩페이지 요약에 머물렀던 4개 질문을 이번엔 **실제 소스코드·공식 원문을 직접 fetch**해서 재검증했다. 결론이 1차와 달라진 항목(특히 Q1, Q2)은 **1차 문서(§1, §6)의 해당 서술을 이 섹션 내용으로 갱신해서 읽을 것.**

### 11.1 [Q1 확정] 키움 조건검색 4종(ka10171~74)은 전부 WebSocket — REST/WS 이분법은 틀렸다

- **결론**: `ka10171`(목록조회)·`ka10172`(요청 일반)·`ka10173`(요청 실시간)·`ka10174`(실시간 해제) **4개 전부가 단일 WebSocket 세션**(`wss://api.kiwoom.com:10000/api/dostk/websocket`) 기반이다. `[확인 3-0]`
- **근거**: 키움 공식 가이드 원문(`jobTpCode=15`)에서 `ka10171`이 통신방식 `WEBSOCKET`, URL `/api/dostk/websocket`, 요청바디 `{"trnm":"CNSRLST"}`로 명시됨. 대조군으로 REST 카테고리 TR(차트 등, `jobTpCode=07`)을 같이 열람하니 거기엔 `REST(POST)`로 명확히 구분 표기되어 있어 — **사이트 자체가 REST/WebSocket을 카테고리로 나누는데, 조건검색 4종은 전부 WebSocket 카테고리에 있다.** 오픈소스 래퍼 `younghwan91/kiwoom-rest-api`의 실제 소스(`condition_search.py`)도 4개 메서드 모두 HTTP 호출 코드 없이 dict만 만들어 기존 WebSocket 세션(`self._ws`)으로 전송하는 구조이고, 모듈 docstring이 스스로 "WebSocket endpoints... rather than making direct REST calls"라고 밝힘.
- **1차 리서치 정정**: §1의 "일반=REST 폴링형/실시간=WebSocket형" 서술은 **폐기**. `ka10171`·`ka10172`도 WebSocket 요청/응답이며, 조건검색 편입/이탈 실시간 이벤트도 이 동일 WebSocket 채널로 push 수신된다.
- ⚠️ 남은 갭: `ka10172~174`의 개별 상세 요청/응답 스키마(특히 실시간 편입/이탈 push 메시지의 정확한 필드 구조)는 `ka10171`만큼 원문으로 완전히 재현하지 못함 — **핀큐AI 구현 착수 시 공식 가이드에서 개별 TR 상세 스키마를 직접 열람해 확정할 것.**

### 11.2 [Q2 확정] TradingCodex는 멱등성을 실제 Django 코드로 구현한다 — 1차 반박을 뒤집음

- **결론**: 1차에서 "README 언급만 있고 구현 검증 안 됨"으로 반박됐던 것과 달리, 이번엔 **실제 소스코드 3개 독립 경로(raw fetch, GitHub Contents API, 마이그레이션 파일 대조)**로 교차검증해 구현이 확인됐다. `[확인 3-0]`
- **근거**(`apps/orders/models.py`, `apps/orders/services.py`):
  - `ExecutionResult.idempotency_key = CharField(max_length=220, unique=True, ...)` — DB 유니크 제약으로 실제 적용(마이그레이션에도 반영).
  - `execution_idempotency_key()`: 주문티켓ID+포트폴리오ID+계좌ID+전략ID+실행경계를 `json.dumps(sort_keys=True)` 정렬 직렬화 후 `SHA256` 해시 → 결정론적 키 생성.
  - `reserve_execution()`: ①먼저 기존 실행 조회(있으면 즉시 반환) → ②없을 때만 `transaction.atomic()`으로 생성 → ③동시생성 경합 시 `IntegrityError`를 잡아 재조회(신규생성 아님) — 반환 dataclass명이 `ExecutionReservation`.
  - `BrokerOrder`에 별도 `UniqueConstraint(['ticket','broker_order_id'])`도 있음(단, 이건 브로커 응답값 기반이라 "제출 단계" 멱등성과는 성격이 다름 — 네트워크 재시도로 인한 이중 제출 자체를 막는 게 아니라 브로커가 이미 준 주문번호의 중복 저장만 막음).
- **적용 가치 재평가**: 1차에서 "체결엔진 참고 불가"로 결론냈던 것을 **일부 정정** — 조직구조뿐 아니라 **"조회-후-생성 예약 + SHA256 결정론적 키 + IntegrityError 경합처리" 패턴 자체는 핀큐AI의 갭2(멱등키 도입)에 그대로 이식 가능한 실전 코드 레퍼런스**다. 단, 281 stars 규모의 소형 프로젝트(v0.3.6, pre-1.0)로 실거래소 프로덕션 검증까지는 근거가 없으니 패턴만 참고하고 그대로 복붙하진 말 것.

### 11.3 [Q3 확정] Hummingbot — ack/fill 구분은 있으나 "이름 그대로의" 멱등키·circuit breaker는 없음

- **결론**: `client_order_id` 기반 in-flight order 딕셔너리 트래킹(`ClientOrderTracker._in_flight_orders`), 주문 생성(ack, `_trigger_order_creation`)과 체결(fill, `_trigger_order_fills`)의 **코드 경로 완전 분리**는 실코드로 확인. 다만 명시적 "idempotency key" 데이터구조나 정식 circuit breaker(오류율 기반 트립)는 **소스코드·공식문서 어디에도 없음**. `[확인 3-0]`
- **장애 허용 로직**: 바이낸스 커넥터는 주문 제출 시 503/Unknown 에러를 받으면 `UNKNOWN` 플레이스홀더를 넣고 이후 user-stream/폴링으로 사후 채움(reconciliation). `process_order_not_found()`는 미발견 카운터가 기본 3회를 넘어야 `FAILED` 처리 — "즉시 실패"가 아니라 "허용 후 실패" 패턴.
- **1차 조사 오염 주의**: 1차에서 참고했을 가능성이 있는 `CoinAlpha/hummingbot`(구식 포크)의 `in_flight_order_base.pyx` 관련 주장 2건은 이번 검증에서 명확히 반박(`1-2`, `0-3`)됐다 — 현재 활성 저장소가 아닌 스테일 포크였을 가능성. **Hummingbot을 인용할 땐 반드시 `hummingbot/hummingbot`(현재) 기준으로 할 것.**
- **적용 제안**: circuit breaker는 Hummingbot에도 없으므로 핀큐AI가 직접 설계해야 한다(§10 우선순위 2번 그대로 유효). ack/fill 코드 경로 분리 패턴은 참고 가치 있음.

### 11.4 [Q4 부분 확인] 한국어 유튜브 — 실재하는 시리즈 1건 + 영상 1건 + 블로그 2건 확보 (채널명 미확정)

1차·2차 모두 유튜브 직접 시청 불가로 애를 먹었으나, 추가로 후보 URL을 직접 열람해 아래는 **실재를 확인**했다(단, YouTube 페이지가 스크립트 렌더링이라 채널명까지는 못 얻었다 — 링크로 직접 확인 권장):

- **재생목록 "키움증권 REST API 자동매매 프로그램 실시간 제작"** — <https://www.youtube.com/playlist?list=PLlbsy38S8CCyrbpIg_xhvAsm4dIzcUloG> `[페이지 타이틀로 실재 확인]`. 최소 6편·9편까지 존재(연계 블로그로 확인, 아래). 다루는 내용: TR 요청제한·실시간등록 최대 97개 제한 구현, 매매시간대(09:00~15:30 KRX) 설정, 실시간 체결 웹소켓 수신+수익률 계산, Deque 기반 동시요청 관리, 실전 매수/매도/스탑로스 테스트. **갭1·2·3·5 전부와 맞닿는 실전 시리즈** — 핀큐AI 개발자가 직접 시청 검토할 가치 높음.
  - 연계 블로그(같은 시리즈 텍스트 정리로 추정): `myip.co.kr` 게시판 `id=1843`(9편), `id=2189`(6편) — 채널/저자명은 게시글에 명시 안 됨.
- **영상 "왕초보도 가능한! 내 조건검색식으로 자동매매를 해주는 프로그램을 하루 만에 만들어 보자!"** — <https://www.youtube.com/watch?v=_BAdI9THvYc> `[제목 실재 확인]`. 조건검색식 기반 자동매매 프로그램을 하루 만에 만드는 초보자 대상 컨텐츠로 추정(설명란 내용은 확보 못함).
- **블로그 "The Quant Investor"(저자: 인천고래)** — "파이썬 자동매매 기초: 조건검색식 가져오기" (`quant.i-whale.com`). `pykiwoom` 라이브러리의 `GetConditionNameList()`(조건식 목록조회)·`SendCondition()`(조건검색 결과 종목코드 획득) 실제 코드 예제 수록 — **갭1(조건검색) 구현 시 가장 바로 참고할 만한 코드 레벨 블로그.**
- **블로그(저자 닉네임 "퀀트코딩")** — `myip.co.kr` 게시판 `id=229`. 키움 API 조건검색+알고리즘 자동매매, 소스코드 공개 예정이라고 밝힘(채널/영상 링크는 게시글 자체엔 없음).
- **정직한 한계**: 위 항목들의 **정확한 채널명은 이번 조사로 확정하지 못했다** — YouTube 페이지가 JS 렌더링이라 fetch로는 하단 메타 정보만 잡히고 채널명은 안 잡힌다. 필요하면 위 URL을 직접 클릭해서 확인하거나, 브라우저 도구로 재조사할 수 있다.

---

## 12. 상세 벤치마크 비교표 (2026-07-09, 21개 프로젝트)

> 표기: `✅`=확인됨(구현/문서로 근거 있음) · `❌`=부재 확인됨 · `N/A`=구조상 해당없음 · `△`=부분적/불확실 · `?`=이번 조사로 미확인(지어내지 않음).
> 별점·활동시점은 **2026-07-09 확인 기준**(추후 변동 가능). 출처는 §10 이전 섹션 및 아래 각주 참고.

### 12.1 한국 증권사 생태계 (국내주식)

| 프로젝트 | 대상증권사 | 언어 | 별점/라이선스 | 활성도 | 조건검색 | 멱등성 | ack/fill구분 | WS재연결 | Circuit Breaker | 실전수준 |
|---|---|---|---|---|---|---|---|---|---|---|
| `koreainvestment/open-trading-api` | KIS(공식) | Python 등(샘플) | 공식 저장소 | 활발(공식 유지) | N/A | ❌ | ❌ | ? | ❌ | 샘플코드(참고용) |
| `Soju06/python-kis` | KIS | Python | ? | ? | N/A | △(미체결복구) | ✅(pending 속성) | ✅(자동재연결+구독복구) | ❌ | 실전 지향 |
| `elbakramer/koapy` | 키움(OCX) | Python(gRPC) | ? | ? | ✅(gRPC로 전체 지원) | ❌ | ❌ | ? | ❌ | 브릿지 인프라 |
| `coreanq/kw_condition` | 키움(COM/OCX) | Python 32bit | ? | ? | ✅(HTS조건 로드) | ❌(미확인, 반박됨) | ❌(미확인, 반박됨) | N/A(WS 아님) | ❌ | 콘솔앱 수준 |
| `sharebook-kr/pykiwoom` | 키움(OCX) | Python | ? | ? | ? | ❌ | ❌ | N/A | ❌ | 단일브로커 래퍼 |
| `younghwan91/kiwoom-rest-api` | 키움(REST) | Python | ⭐6·MIT | 활동중 | ✅(WS기반 4메서드) | ❌ | ❌ | ✅(429 백오프 재시도) | ❌ | 개인 소형 |
| `smallfish06/krsec` | 키움 | ? | ? | ? | ✅(언급) | ? | ? | ? | ? | 미상세조사 |
| `geongi-im/kis-us-auto-trading` | KIS(해외) | Python | ⭐5 | 소규모 | N/A | △(미체결조회만) | ❌ | ? | ❌ | 실전(개인) |
| `xorrhks0216/LsApiHelper` | LS증권(이베스트) | Python | ⭐1 | 커밋4개(초기) | ? | ❌ | ❌ | △(연결레벨만) | ❌ | 초기단계 |
| `gobenpark/lssec-go` | LS증권(이베스트) | Go | ⭐3 | 커밋54개, 최신릴리스 2023-09 | ? | ❌ | ❌ | ✅(지수백오프) | ❌ | 개인 소형 |
| `teranum/eBEST.OpenApi.DevCenter` | LS증권(이베스트) | ? | 아카이브됨(2025-03-02) | 중단 | ❌ | ❌ | ❌ | ? | ❌ | 개발/테스트 도구 |
| `ghts/ghts` | LS증권(구 Xing API) | ? | ? | ? | ? | ❌ | ❌ | ? | ❌ | "실거래 적용중" 자칭 |
| `sm0514sm/DaishinTradingBot` | 대신증권(크레온) | ? | ⭐0, 라이선스 없음 | 2021-08 이후 방치 | ? | ❌ | ❌ | ? | ❌ | 방치됨(재사용 부적합) |

### 12.2 코인/글로벌 거래소

| 프로젝트 | 대상 | 언어 | 별점/라이선스 | 조건검색/스크리닝 | 멱등성 | ack/fill구분 | WS재연결 | Circuit Breaker | 보안(키관리) | 실전수준 |
|---|---|---|---|---|---|---|---|---|---|---|
| `sharebook-kr/pyupbit` | 업비트 | Python | ⭐571·Apache-2.0 | N/A | ❌ | ❌ | ❌(문서상 미언급) | ❌ | ? | 단순래퍼(학습용) |
| `ccxt/ccxt` | 104개 글로벌거래소 | JS/Python/PHP | ⭐43.3k·MIT | N/A | ❌(라이브러리 자체엔 없음, 소비자 구현 필요) | ❌ | △(`enableRateLimit` 내장 스로틀은 일반적으로 알려짐 — 이번 세션 원문 재확인 실패, 별도 확인 권장) | ? | 소비자 책임 | 인프라 라이브러리 |
| `hummingbot/hummingbot` | 다수 코인거래소 | Python | ? | N/A | ❌(이름그대로는 없음) | ✅(ack/fill 코드경로 분리) | ? | ❌(정식 없음, "허용후실패"만) | ? | 프로덕션 봇 |
| `freqtrade/freqtrade` | 다수 코인거래소(ccxt기반) | Python | ⭐52.2k·GPL-3.0 | N/A(대신 "Protections" 존재) | ? | ? | ? | △(**Protections**=StoplossGuard/MaxDrawdown/CooldownPeriod/LowProfitPairs — 연속손실시 자동거래중단, circuit breaker와 사실상 동일 개념. 일반에 잘 알려진 기능이나 이번 세션엔 공식문서 URL 접근 실패로 원문 재확인은 못함, freqtrade.io/en/stable/plugins/ 직접 확인 권장) | ? | 프로덕션 봇(가장 큰 커뮤니티) |
| `mementum/backtrader` | IB/Oanda/VisualChart(제한적) | Python | ⭐22.4k·GPL-3.0 | N/A | ❌ | ❌ | ? | ❌ | ? | 백테스트 중심, 라이브는 구식·제한적 |
| `stefan-jansen/zipline-reloaded` | (원 Zipline은 Quantopian 라이브엔진) | Python | ⭐1.8k·Apache-2.0 | N/A | ❌ | ❌ | ❌ | ❌ | ? | **불확실 — 현재 유지보수판은 실질적으로 백테스트 전용에 가까움(원문에 라이브지원 명시 없음), 라이브 매매용으로 채택 비권장** |

### 12.3 해외 프레임워크 / 멀티에이전트 (프로덕션 엔진·의사결정구조)

| 프로젝트 | 성격 | 별점/라이선스 | 조건검색 | 멱등성 | ack/fill구분 | WS재연결 | Circuit Breaker | 보안(키관리) | 실전수준 |
|---|---|---|---|---|---|---|---|---|---|
| `nautechsystems/nautilus_trader` | 프로덕션 엔진(Rust core) | ? | N/A | △(reconciliation 개념, 완전영속화는 반박됨) | △(reconciliation, 3단계분류는 반박됨) | ? | ❌ | ? | "production-grade" 자칭하나 "활발한 개발중·breaking change 가능" 공식 경고 |
| `QuantConnect/Lean` | 프로덕션 엔진(C#) | ? | N/A | ❌ | ✅(**유일하게 OrderStatus enum으로 명확 구분**: New→Submitted→Filled/PartiallyFilled) | ❌(base클래스엔 없음, 브로커별 서브클래스 위임) | ❌(base클래스엔 없음) | ❌(**API키 평문 문자열 보관** 확인) | 프로덕션(단, 보안은 별도 강화 필요) |
| `TauricResearch/TradingAgents` | 멀티에이전트 LLM 의사결정 | ? | N/A | ❌ | ❌ | N/A | ❌ | N/A | **시뮬레이션 거래소 전용 — 실계좌 실행 자체 없음** |
| `monarchjuno/tradingcodex` | 멀티에이전트+승인게이트 | ⭐281·Apache-2.0(pre-1.0) | N/A | ✅(**SHA256 결정론적 키+조회-후-예약+IntegrityError 경합처리, 실코드 확인**) | △(모델 구조는 있음, 브로커 통합검증은 안됨) | ? | ? | ? | 소형·검증되지 않은 pre-1.0 |

### 12.4 우리가 실제로 코드/패턴을 가져다 쓸 만한 후보 Top 5

1. **`Soju06/python-kis`** — KIS를 그대로 쓰는 우리와 브로커가 100% 겹친다. 웹소켓 자동재연결+구독복구, 미체결주문 프로세스재시작복구 패턴을 **가장 낮은 이식비용**으로 가져올 수 있다. `hantu_broker.py` 리팩터 시 1순위 참고.
2. **`monarchjuno/tradingcodex`의 `reserve_execution()` 패턴** — SHA256 결정론적 멱등키 + "조회 → 없으면 생성 → 경합 시 재조회" 구조는 브로커 무관하게 그대로 이식 가능한 순수 설계 패턴. 갭2(멱등성) 해결의 가장 직접적인 청사진.
3. **`younghwan91/kiwoom-rest-api`** — 키움 조건검색을 REST(사실은 WS) 4메서드로 이미 구현해놓은 유일한 오픈소스. 코드 규모가 작아(⭐6) 통째로 참고하며 우리 아키텍처에 맞게 재작성하기 좋다.
4. **`freqtrade`의 Protections 개념(StoplossGuard/CooldownPeriod)** — circuit breaker를 "손절가드/연속손실 후 냉각기간"이라는 트레이딩 도메인 언어로 구체화한 사례. 우리 갭5(circuit breaker) 설계 시 이름/파라미터 체계를 참고할 만하다(단, 원문 재확인 필요 — freqtrade.io 직접 열람 권장).
5. **`QuantConnect/Lean`의 `OrderStatus` enum 구조** — `New → Submitted → PartiallyFilled/Filled/Canceled/Invalid`라는 상태기계는 우리 갭3(ack vs fill)의 상태 컬럼 설계 그대로 차용 가능. 단 LEAN 자체의 WS재연결·키보안은 오히려 우리보다 허술하니 **상태기계 설계만** 참고하고 나머지는 안 가져와도 됨.

**비추천(코드 재사용 부적합)**: `DaishinTradingBot`(방치+라이선스없음), `eBEST.OpenApi.DevCenter`(아카이브), `ghts`(레거시 32bit Xing API), `zipline-reloaded`(라이브매매 근거 불명확), `TradingAgents`(실계좌 실행 자체가 없음).

---


## 12. 구현 결과 역기록 (2026-07-09, 안정성 스프린트 S1~S13 완료)

> 이 문서의 §10 우선순위·갭 제안을 실제 코드로 구현했다. 지시서 = [`OPUS_STABILITY_SPRINT_2026-07.md`](OPUS_STABILITY_SPRINT_2026-07.md). 브랜치 `FINQ_AI`(github+NAS 푸시). 매 웨이브 stash-diff 로 회귀 0 증명 + 어드버서리얼 검증.

| 갭/제안(§10) | 구현 | 커밋 |
|---|---|---|
| 멱등키 도입(갭2·3) | S1 `OrderExecution`+SHA256 결정론키(★timestamp 금지★)+경합처리, S2 엔진 7개 주문지점 통합 | 1e7c2d46·cf3f8b89 |
| circuit breaker(갭2·5) | S4 `consecutive_failures` 3회→paused(자동재개 없음)+알림 | 6e7a2072 |
| KIS 에러코드 매칭(갭6) | S5 `EGW00201`/`EGW00121` msg_cd 매칭+지수백오프. ★disconnect 재전송 금지(이중주문 방지)★ | f9f84ea6 |
| 키움 조건검색(갭1) | S8 WebSocket 클라이언트(§11.1 확정: 전부 WS), S9 `entry_condition_type='finq_condition'`+영웅문 자리, S12 자체 조건 빌더 메뉴 | 5f66a3a6·c76d7d48·e48f6b8c |
| WS 재연결 유틸(갭5) | S7 `ws_reconnect.py`(백오프+재구독 복구) | a42046fe |
| 브릿지 outbound(갭4) | S10 릴레이(사용자PC→백엔드 outbound, NAT 우회, fail-closed) | 5abe611d |
| 체결확인 ack≠fill(갭3) | S3 재폴링(3초×5)+재기동 대사+★이중주문 창구 3건 봉쇄★ | 6e7a2072 |

**어드버서리얼 검증이 스프린트 중 잡은 실전 이중주문 창구 4건(전부 수정·테스트 고정):**
1. disconnect(응답 유실) 맹목 재전송 → 재전송 금지+DISCONNECTED 식별실패(S5).
2. percent/krw 사이징 qty 변동 시 멱등키 우회 → (strategy,action,boundary,trading_day) 동일 미확정 행 qty 무관 선차단(S3).
3. exit 사유 변경(TP→SL) 시 중복 매도 → 미확정 SELL exit 존재 시 신규 exit 스킵(S3).
4. `list_day_orders` 연속조회 미추적(당일 100건 초과 시 '없음=rejected' 오확정→재무장) → 전 페이지 추적+불완전=판단불가(S3).

**§8·③(모의 당일체결 조회 지연) 해소**: S6 라이브에서 "체결됐으나 VTTC8001R 미반영"을 확인(주식평가로 증명) → S3에 **잔고 교차확인 fill 폴백**(다중소스 대사, §2 권고) 추가 — `get_holding_qty`로 초기진입 매수 체결을 corroborate(`fill_source='balance'` 추정 명시). 라이브 `get_holding_qty('005930')=121주` 즉시 반영 확인(commit 89cb4671).

**S6 장중 라이브 실측(2026-07-09, KIS 모의 A/B/C)**: ①멱등 이중실행 차단(buy 1회) ②지정가 acked 유지 ③시장가 fill(잔고 폴백으로 해소) ④CB paused(3연속 실패) ⑤rate-limit EGW00201 감지 — 전 시나리오 검증.

**남은 라이브 검증(회장님 블로커)**: 키움 REST 모의 앱키+영웅문 조건식 1개(B-A) → S8·S9 라이브. KIS 실전키·코인원 실주문은 회장님 직접(Claude 실자금 거래 금지).
