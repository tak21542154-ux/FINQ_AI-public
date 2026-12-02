# 06 — 차기 모델 인수인계 지시문 (Fable5 → Opus 4.8)

> 작성: 2026-07-03, Claude Fable 5. Fable5 제공 종료(2026-07 둘째 주) 대비.
> **이 문서는 "모델이 어떻게 일해야 하는가"를 담는다.** 무엇을 만들지는 00~05 문서에 있다.
> 읽는 순서: 이 문서 → `00_START_HERE.md` → `01_ROADMAP_30DAY.md` 해당 주차.

---

## 1. 첫 30분에 할 일

```
1) 브랜치 확인: FINQ_AI (main 은 라이브 Render 자동배포 — 절대 직접 커밋 금지)
2) git log --oneline -15 로 마지막 작업 파악
3) HANDOFF/00_START_HERE.md 의 '완료된 것 / 남은 것' 섹션 읽기
4) 백엔드 헬스: cd alpha-backend && .venv/bin/python scripts/_verify_import.py
   → "BACKEND IMPORT OK, routes: 372+" 나와야 정상
5) 메모리 파일 확인: 사용자 메모리의 alpha-system-* 3개 (위치/법적모델/리뉴얼 상태)
```

## 2. 절대 규칙 (법적·안전)

- **자본시장법 §6**: 봇 임의 자동매매 금지. 합법 경로는 **사전동의 ScheduledStrategy 엔진뿐**.
  새 매매 기능은 반드시 이 엔진 안에서, 사용자 동의 파라미터로만. WILD_SNIPER 는 신호 전용.
  텔레그램 입금봇 등 관리 도구에 **주문 기능을 절대 넣지 말 것**.
- **주문 성공을 가정하지 않는다**: OrderResult.success 기본 False. 실패는 정직하게 반환.
- **tz-aware datetime**: naive `datetime.now()` 는 Postgres 에서 크래시. 항상 `datetime.now(timezone.utc)`.
  DB 에서 읽은 값이 naive 일 수 있으니 비교 전 `replace(tzinfo=timezone.utc)` 방어.
- **시크릿 하드코딩 금지**: env / data/alpha_env.php 만. 커밋 전 토큰·비번 grep 습관화.
- **브랜드**: 매수/상승=빨강 #FF231F, 매도/하락=파랑 #3691FF (KRX 관행 — 서구식으로 뒤집지 말 것).
  다크네이비 #1a1a2e 배경, 토큰은 `alpha-mobile/constants/colors.ts` / 어드민웹 tailwind.

## 3. 환경 함정 (이걸 몰라서 시간 날린다)

| 함정 | 대처 |
|---|---|
| 워크스페이스는 WSL(`\\wsl.localhost\ubuntu\home\kai4989\.openclaw\workspace`) | Read/Edit/Grep 은 UNC 경로로. **쉘 명령은 bash 스크립트를 scratchpad 에 쓰고 PowerShell 로 `wsl.exe -d ubuntu -e bash /mnt/c/...script.sh` 실행** (인라인은 `|`,`(`,한글에서 깨짐. Git Bash 는 /mnt 경로를 변환해버림 — PowerShell 경유 필수) |
| UNC 경로 Glob/Grep 이 느리거나 타임아웃 | 넓은 검색은 WSL 스크립트의 grep 으로 |
| WSL 이 무거운 병렬작업+빌드 동시 실행 시 재시작, 마운트 소실 | 데이터는 안전(/dev/sdd). `wsl --shutdown` 후 재진입하면 부팅훅이 재마운트. **자주 커밋+푸시**, 무거운 워크플로우와 무거운 로컬 명령 동시 실행 금지 |
| 커밋 메시지의 한글/특수문자 | 커밋도 스크립트 파일로 (`git -c commit.gpgsign=false commit -m "..."` 를 파일에 넣어 실행) |
| WSL 에 php 미설치 | PHP 는 문법 수동 검토 + `display_errors=1` 이라 notice 도 JSON 오염 — `??` 연산자로 방어 |
| **Windows 네이티브 실행 시 ccxt 전멸** (`Could not contact DNS servers`) | aiodns(c-ares)가 Windows DNS 를 못 읽음 → `pip uninstall aiodns -y` (aiohttp 가 시스템 DNS ThreadedResolver 로 폴백). DESKTOP-8OPR335 에서 2026-07-04 확인 |
| Windows 콘솔 cp949 로 E2E/스크립트 UnicodeEncodeError | 실행 전 `PYTHONUTF8=1` 환경변수 |
| 전체 pytest 는 로그인 rate-limit(429) 아티팩트로 ~54 fail | 관련 모듈만 `-k` 로 격리 실행해 회귀 판단 (기준선: 3684 pass) |

## 4. 검증 기준 (이하 미달이면 커밋 금지)

```
백엔드: scripts/_verify_import.py (372+ routes) + 관련 pytest -k + E2E 스크립트
  - 전략 엔진 변경 시: e2e_advanced_strategy.py (21+ 체크 ALL PASS 필수)
  - 수익/홈페이지 변경 시: TestClient 로 인증/스키마 실검증 (예: scratchpad e2e_profit_api.py 패턴)
프론트: 해당 앱 tsc --noEmit 0 에러. admin-web/desktop 은 vite build 까지
커밋: feat(alpha)/fix(alpha)/style(alpha)/docs(handoff) + 검증 결과를 본문에 기재
      끝에 Co-Authored-By: Claude Fable 5 <noreply@anthropic.com> (모델명은 본인 것으로)
```

## 5. 코드 지형 요약 (상세 → 05_ARCHITECTURE)

- **심장**: `alpha-backend/app/engine/scheduled_strategy_engine.py` — 진입(가격/RSI/MACD/이평/볼린저)
  → entering(분할매수) → entered(종가→DCA→절반매도→청산, 보유선) → exiting(분할매도) → recursive 재무장.
  지표는 FinanceDataReader **완결봉** 기준(`_recent_closes`), 현재가를 series 에 append 하지 말 것 (E2E 왜곡 전례).
- **어댑터**: `app/adapters/` — hantu(신용 order-credit 포함)/kiwoom/upbit/bithumb/coinone/ccxt/alpaca.
  `broker_registry._session_key` 는 `user:broker:account:real|mock` — is_mock 전파 버그 재발 주의.
- **등급 게이트**: `app/services/instance_manager.py` LICENSE_TIERS.
  ⚠️ `is_mock_only()` 기본값 True — **새 등급 추가 시 mock_only=False 명시 안 하면 유료 고객이 모의로 잠긴다** (gold/platinum 에서 실제 발생, 2026-07-03 수정).
- **입금봇**: `app/services/deposit_telegram_bot.py` — getUpdates 폴링(409 백오프), 어드민 화이트리스트,
  License(연장/등급/investment_amount/broker_name) + cafe24 `update_license` 동기.
- **홈페이지 연동**: `admin_monitor.py /api/admin/profit` (공유키 CAFE24_API_KEY 또는 JWT),
  `cafe24_push.py` (청산→alpha_trade_history), PHP 수신부 `_homepage_cafe24/adm/alpha_license_api.php`.
- **마이그레이션**: alembic 없음 — `app/db/runtime_migrations.py` PENDING_COLUMNS 에 컬럼 추가 (idempotent).
- **원웨이 원칙**: 백엔드 DB가 단일 진실 소스. 클라 5종은 전부 같은 백엔드 (INTEGRATION_CONFIG.md).
  홈페이지(cafe24 MySQL)만 예외적으로 양방향 동기 (ingest/signup ←, profit·license push →).

## 6. 이어서 할 일 (우선순위 — 상세 절차는 02_WORK_ORDERS)

1. **사용자가 KIS 모의앱키를 주면**: 실주문 왕복 검증 → `order-rvsecncl` 정정/취소 실계좌 확인
   → 체결조회(TTTC8001R)로 "접수=체결" 가정 제거 + 이중주문 방지. 시작점: `hantu_broker.py`, `order_engine.py`.
2. **결제**: PG(토스페이먼츠) 계약이 나오면 `admin_payment.py` 의 수동 결제 흐름을 PG 웹훅으로 확장.
   입금봇(`deposit_telegram_bot.py`)이 이미 수동 입금 반영을 처리하므로 웹훅 → `apply_deposit()` 재사용.
3. **staging 배포**: 사용자가 Render env 를 넣으면 renewal 브랜치 배포 → 클라 5종 재빌드 (EAS는 사용자 계정).
4. **키움 조건검색/테마매매**: OCX 장비(B9)·테마 데이터소스 확보 후. 설계는 04_TRADING_ENV 참고.
5. **출시 체크리스트**: 01_ROADMAP W4.

## 7. 사용자(사장)만 할 수 있는 것 — 막히면 즉시 요청

증권사/거래소 API 키, Render 대시보드(env/Postgres/배포), Cafe24 FTP(PHP 업로드 + data/alpha_env.php 작성),
EAS(Expo) 계정, PG 계약.
토큰 로테이션: **사장 결정(2026-07-03) — 기존 토큰 유지, 재발급 보류** (저장소 비공개라 위험 수용.
공개 전환·외부 개발자 합류 시 재검토). 코드는 이미 전부 env 참조라 값만 바꾸면 즉시 적용됨.

**배포 방침(2026-07-03)**: 테스트는 Render 무료(리뉴얼 브랜치로 별도 서비스 생성 — 15분 유휴 시
슬립되므로 실매매/전략 검증 시엔 Starter 전환 또는 keep-alive ping 필요). 고객 이전 시점에
AWS Lightsail 컨테이너+DB(서울 리전)로 이전(Docker 기반이라 1일 작업). IDC 사용 안 함.
KIS 모의 실주문 검증: `scripts/verify_kis_mock.py` (키 3개 env 로 넣고 실행, 평일 장중 권장).

## 8. 사용자 소통 스타일

- 한국어. 결론 먼저, 간결하게. "판매용" 품질 기준 — 허접한 디자인/동작 불가.
- 실매매가 목표 (모의투자 아님). 고객 입력은 최소화가 원칙.
- 진행 중 질문으로 막지 말 것 — 할 수 있는 것부터 끝내고 사용자 블로커만 정리해 요청.
- 텔레그램 보고 봇: env `TELEGRAM_BOT_TOKEN_CLAUDE` + `TELEGRAM_CLAUDE_CHAT_ID` (alpha-backend/.env).
