# LOOP_STATE — 핀큐AI 자율 개발 루프 상태 (단일 파일, 매 회차 이것만 읽고 시작)

## 체크포인트 (2026-10-28 · 헤임달 이관 완료)
- 작업 루트: `E:\FINQ_AI` (git 루트, 브랜치 `FINQ_AI`, 원격 `github`). **D:\dev\openclaw-workspace 는 핀큐와 무관(ESE·올림포스 모노레포) — 읽지도 쓰지도 않는다.**
- 마지막 커밋: `06bb210 chore: fix CLAUDE.md conduct path and ignore .ai-team scratch files` 직후 이 파일 추가 커밋.
- 의존성: `alpha-backend/.venv`(py 3.12, `pip check` 이상 없음) · `alpha-mobile`·`alpha-desktop`·`alpha-admin-web`·`alpha-web-trading` `npm ls` 정상.
- 프리체크: `pwsh -File .ai-team/orca-devloop-precheck.ps1` exit 0 (Windows PowerShell 5.1 아님, **pwsh 7** 필수).
- 워크트리: 메인 `E:\FINQ_AI` + 자식 `finq-crm`·`finq-homepage`·`finq-shortform`(브랜치 `tak21542154-ux/finq-*`) + 레인 `finq-devloop-wt`·`finq-lane0/2/3/4-wt`. 물리 위치 `C:\Users\user\orca\workspaces\FINQ_AI\`.
- 자동화: **2026-11-15 01:xx 토니 결정으로 재가동 완료.**
  - 작업 스케줄러 `FINQ_*` 9건 = 전부 `Ready` (`schtasks /Change /ENABLE`).
  - Orca 자동화 FINQ 11건 = `enabled` (디벨롭 루프·레인0/2/3/4/5·②코인·③장중×2·④야간QA·⑤§178). 전부 `--model claude-sonnet-5` 명시 확인.
  - **보관용 2건은 꺼 둔다** — `[레인1] 라이브 헬스 감시`, `①운영감시 15분`. 상위 레인이 대신하며, 켜면 중복 감시만 늘어난다(무료 모델이라 비용 0).
  - `nextRunAt` 이 과거에 멈춰 있던 3건(③마감·④야간QA·⑤§178)은 `--trigger` 재설정으로 재계산됨.
- **옛 상주 루프는 2026-11-15 01:17 토니 결정으로 중지했다**(Orca 루프로 일원화).
  - 중지 대상: `dev-loop.ps1`(PID 42972) 트리 + 회차 claude 자식 프로세스 전부. `FINQ_DevLoop_Supervisor` 작업은 `Disabled`.
  - 이후 개발 루프는 **Orca `[디벨롭 루프]`(41c36fb9, 01:40 슬롯)** 하나만 돈다. precheck 의 "옛 루프 감지" 스킵은 이제 풀린다.
  - 중지 시점 회차가 쓰던 변경은 취소되지 않고 작업 트리에 남아 있다(아래 잔여 항목).

## 다음 회차가 집을 자리
- **미커밋 잔여 38건**(2026-11-15 01:20 실측, `git status --porcelain` = 수정 20 + 신규 18): 수정 = `signal_scanner`·`workflows/{executor,registry,scheduler}`·`workflows/definitions/{news-watch,post-market-debrief,weekly-portfolio-review}`·`market_dashboard`·`payment`·`market_ai_agent`·`main.py`·`requirements.txt`·`tests/{test_ai_workflow_spec,test_api_integration,test_va_issue_alert_await}`·`desktop/backend.ts`·`InvestmentDashboard.tsx`·`.ai-team/BACKLOG.md`; 신규 = `workflows/context.py`·`workflows/definitions/*.yaml` 8개·`economic_calendar`·`fundamentals`·`market_intel`·`market_regime`·`superinvestors`·`test_market_regime`·`test_no_committed_secrets`. 중지된 옛 루프 회차가 남긴 것 — `DEV_LOOP.md` 로 어느 회차 것인지 확인한 뒤 이어받는다.
- `.ai-team/OWNER_BLOCKED.md` 의 토니 판단 대기 항목(EXPO_TOKEN·KIS 실주문 키·킬스위치 승인·admin-mobile 존폐·웹 코인 주문 오픈·올림포스봇 자격증명)이 열리기 전까지 코드 레인이 혼자 집을 자리는 없음(회차 642 기준).
- 판단이 나오면 `.ai-team/BACKLOG.md` 맨 위부터.

## 중단 규칙
- 같은 에러 3회 → 루프 중단, 원인·시도·선택지 보고.
- `git push` 금지(사람이 결정). 커밋만.
