> **⚠️ 2026-10-27 정정 (토니 지시)**: 핀큐AI 작업 위치는 **`E:/FINQ_AI` 단독 git 루트**입니다(2026-10-23 이관). 이 문서와 하위 문서(`10_프로그램.md`, `20_홈페이지.md`, `30_숏폼.md`, `40_고객DB_CRM.md`, `omp_전역지침_AGENTS.md`) 안의 `D:\dev\openclaw-workspace` 경로는 **이관 전 낡은 값**이며 핀큐AI 작업용으로 따라서는 안 됩니다. `.ai-team` 도 `E:/FINQ_AI/.ai-team/` 입니다. 메모리 색인은 `C:/Users/user/.claude/projects/E--FINQ-AI/memory/MEMORY.md` 입니다.

# 핀큐AI_리뉴얼 — Paseo → Orca 이관 인수인계 (2026-10-22)

> 토니 지시(2026-10-22): 핀큐AI 리뉴얼 작업 전체를 Paseo 에서 Orca 로 옮긴다. 프로젝트명 「핀큐AI_리뉴얼」, 하위 워크스페이스 4개(프로그램·홈페이지·숏폼·고객DB/CRM). 이후 Paseo 에서는 핀큐AI 작업을 하지 않고 Paseo 프로젝트를 삭제한다.
>
> 이 폴더의 문서: `00`(이 문서·전체) · `10_프로그램` · `20_홈페이지` · `30_숏폼` · `40_고객DB_CRM`. 영역 문서는 2026-10-22 전수 인벤토리(요원 15명, 읽기 전용)와 Paseo 대화 원문을 근거로 썼다.

> **2026-10-22 밤 변경 (토니 결정)**
> - **폴더명 변경**: 핀큐AI 본체 폴더 `alpha_system` → **`FINQ_AI`** (알파시스템 리뉴얼 신규 명칭). 커밋 `0ad3fba76`. 이 문서의 경로는 모두 새 이름 기준이다. 이름 변경 전 커밋은 옛 경로(`alpha_system/...`)로 남으므로 `git log -- 경로` 로 이력을 셀 때는 `':(top)alpha_system/...' ':(top)FINQ_AI/...'` 두 경로를 함께 준다. 앱 저장키 `alpha_system_settings_v1`·prometheus `app_name` 은 고객 설정·대시보드 연속성 때문에 **일부러 안 바꿨다**.
>   - 워크트리: `finq-homepage` 는 병합 완료. `finq-shortform`·`finq-crm` 은 미커밋 변경이 있어 건드리지 않았다 — 각 담당이 커밋한 뒤 `git merge FINQ_AI` 로 맞춘다(그 전에는 폴더가 아직 `alpha_system`).
>   - 새 Claude 메모리 키: `D--dev-openclaw-workspace-FINQ-AI`(메모리 11건 복사). 옛 키 `...-alpha-system` 은 그대로 둔다.
> - **기본 에이전트는 `omp` 유지**(§8-② 결정 완료 — 토니 직접 결정).
> - **`EXPO_TOKEN`**: 이 PC 에서 값을 찾지 못했다(사용자·시스템 환경변수 · GitHub 시크릿 · Expo/EAS 로그인 상태 · Windows 자격 증명 관리자 · 저장소 `.env*` 모두 비어 있음, 「Not logged in」). 이전에 넣었다면 EAS 서버 환경변수나 다른 기기·비밀번호 관리자일 수 있다 — 토니가 expo.dev → Access tokens 에서 새로 발급해 환경변수 `EXPO_TOKEN` 으로 넣으면 `build-apk.ps1` 이 바로 돈다.
> - 등급·가격·인스턴스 기획안: [`../기획_등급_가격_인스턴스_v0.md`](../기획_등급_가격_인스턴스_v0.md) — 토니 결정 대기.
> - 디벨롭 루프(`41c36fb9`)는 **꺼 둔 상태**다. 사전점검이 HEAD 이동 시 자동 push 하는데, 이름 변경 커밋을 토니 확인 없이 올리지 않으려는 것 — push 시점을 정해 주시면 켠다.

---

## 1. Orca 구조

| 워크스페이스 | 경로 | 브랜치 | 맡는 것 |
|---|---|---|---|
| **프로그램** (기본·부모) | `D:\dev\openclaw-workspace` (메인 체크아웃) | `FINQ_AI` | 앱·백엔드 전반(`FINQ_AI\alpha-*`). 배포·dev-loop·venv·node_modules·`.env` 가 전부 여기 있다 |
| **홈페이지** | `C:\Users\user\orca\workspaces\openclaw-workspace\finq-homepage` | `finq-homepage` | `FINQ_AI\_homepage_cafe24\` (카페24 그누보드5, finqai.php) |
| **숏폼** | `...\finq-shortform` | `finq-shortform` | `FINQ_AI\content\shortform\` (기획·대본·파이프라인·컴플라이언스 린트) |
| **고객DB/CRM** | `...\finq-crm` | `finq-crm` | 코드: `alpha-backend` CRM 모델·자동화·어드민 CRM 화면 / 데이터: `D:\한국AI투자센터_고객DB`(**git 아님·개인정보 — 절대 커밋 금지**, 절대경로로만) |

- Orca repo id `821fe695-033f-4c5b-ba72-230961055204`, 프로젝트 id `github:tak21542154-ux/openclaw-workspace`, 표시명 「핀큐AI_리뉴얼」, 새 워크트리 기준 브랜치 `FINQ_AI`.
- 워크트리 3개는 프로그램의 하위(lineage). 폴더·브랜치 이름을 영문(`finq-*`)으로 한 이유: Claude 대화 폴더 이름이 한글을 `-`로 바꿔서, 글자 수가 같은 한글 이름(예: 프로그램·홈페이지)이 같은 폴더로 겹친다.
- 레포는 모노레포(`openclaw-workspace`: 핀큐AI 외에 이에스이·올림포스 등 포함)다. 분리 여부는 토니 결정 대기(§8).

## 2. Orca 에서 일할 때 반드시 알 것 (Paseo 와 다른 점)

1. **시작 위치가 다르다.** Paseo 는 에이전트를 `FINQ_AI\` 에서 띄웠다. Orca 는 레포를 git 루트로 정규화해 **모노레포 루트(또는 워크트리 루트)** 에서 띄운다.
   - 루트에는 CLAUDE.md 가 없다 → **핀큐 작업 전 `FINQ_AI\CLAUDE.md` 와 루트 `FINQ_AI_CONDUCT.md` 를 직접 읽는다.** 상대경로는 `FINQ_AI\` 기준.
   - 루트 `AGENTS.md` 는 2026-07 의 옛 OpenClaw 범용 페르소나 문서다(SOUL.md·USER.md·일지를 매 세션 읽으라는 지시 포함). **Claude Code 는 자동으로 안 읽지만 omp 는 자동으로 읽는다** — 그래서 omp 전역 지침(§2-5)에 「핀큐AI 작업에는 적용하지 않는다」를 박아 뒀다(2026-10-22 무료 모델로 시험: SOUL.md 를 읽지 않겠다고 답함). omp 는 하위 폴더의 `FINQ_AI/CLAUDE.md` 도 자동으로 안 읽는다 → 전역 지침이 「시작할 때 직접 읽어라」라고 시킨다.
2. **`.ai-team` 상태 파일은 메인 체크아웃 절대경로로만.** `API_STATUS.md`·`TASKS.md`·`DAILY_REPORT.md`·`DEV_LOOP.md`·`PROD_SMOKE.md` 등은 gitignore 라서 워크트리에 없다 → `D:\dev\openclaw-workspace\FINQ_AI\.ai-team\` 를 쓴다. 루트의 `D:\dev\openclaw-workspace\.ai-team\` 은 2026-09-06 에 잘못 생긴 낡은 사본이다.
3. **Claude 메모리는 git 루트 기준.** Orca 4개 워크스페이스는 모두 `C:\Users\user\.claude\projects\D--dev-openclaw-workspace\memory\` 를 쓴다(2026-10-22 에 핀큐 핵심 메모리 9개 + 이관 메모리를 여기로 합쳤다). 메인 체크아웃에서 `FINQ_AI\` 으로 시작한 세션(dev-loop 등)은 떠돌이 `FINQ_AI\.git` 때문에 `D--dev-openclaw-workspace-alpha-system` 메모리를 쓴다 — 핀큐 메모리를 고치면 두 곳 다 맞춘다.
4. **권한 프롬프트가 없다.** Orca 의 claude 기본 인자는 `--dangerously-skip-permissions`. 금지 규칙(카페24 FTP 라이브 배포·`git push`·실주문 경로 수정·`.env` 커밋)은 CLAUDE.md 와 프롬프트로만 지킨다.
5. **Paseo 전역 시스템 프롬프트(호칭 토니·요원 체계·모델 등급·작업 원칙, 2,318자)**는 Orca 에서 에이전트 종류별로 다르게 옮겼다.
   - **omp (토니가 쓰는 에이전트 · 설정 불필요)**: `C:\Users\user\.omp\agent\AGENTS.md` 에 Paseo 지침 원문 + Orca/omp 보정(핀큐 규칙 파일·메모리 색인을 직접 읽기, 옛 AGENTS.md 무시, 요원 정본 위치)을 넣었다. omp 는 이 파일을 **모든 세션에 사용자 전역 지침으로 자동 로드**한다(omp 소스 `discovery/builtin.ts` 확인). **이미 떠 있던 세션에는 적용되지 않고 새로 띄우는 세션부터** 적용된다. 시험: 모노레포 루트에서 `omp -p --no-session --model ollama-cloud/gpt-oss:120b "…" < NUL` → 토니 호칭·습니다체·SOUL.md 미독·핀큐 규칙 파일 안내 확인.
   - Claude Code 를 쓸 경우: `C:\Users\user\.claude\orca-append-system-prompt.md`(Paseo 원문과 바이트 동일)를 Orca 설정 › 에이전트 › Claude Code › 인수에 `--append-system-prompt-file C:/Users/user/.claude/orca-append-system-prompt.md` 로 더한다(슬래시 경로·따옴표 없이).
6. **Paseo 도구가 없다.** `mcp__paseo__*`(에이전트·스케줄 관리)·Paseo 브라우저 도구가 사라졌다. 웹 확인은 gstack `/browse` 스킬, 스케줄은 `orca automations`, 다른 워크스페이스에 일 넘기기는 `orca worktree create --agent …` / `orca agent launch`.
7. **에이전트는 omp 를 쓴다(토니 결정 2026-10-22).** 알아둘 것: ⓐ omp 는 Claude Code 의 자동 메모리를 읽지 않는다 → 전역 지침이 `MEMORY.md` 를 직접 읽게 시킨다 ⓑ omp 는 하위 폴더 CLAUDE.md·`~/.claude/agents` 요원을 자동 주입하지 않는다(요원 소속은 표기만 하고 직접 처리) ⓒ omp 의 Claude 모델 연결은 2026-10-21 진단 메모(`omp-claude-subscription-blocked`, 개인 메모리)에 「Claude Code 로 위장 → extra usage 과금·약관 금지·Max 계정 제재 위험」으로 기록돼 있다. 2026-10-22 실측으로는 `anthropic/claude-sonnet-5-5` 가 오늘 517턴 정상 응답 중이라 지금은 기술적으로 동작한다(과금 방식이 바뀐 것인지는 확인 못 함). **무인 자동화 13개는 아직 Claude Code 로 돈다** — omp 로 옮길지는 토니 결정(§8-②).

## 3. 브랜치·병합 흐름

- 홈페이지·숏폼·고객DB/CRM 은 각자 `finq-*` 브랜치에서 일하고 커밋한다(서로·메인과 작업 트리가 분리돼, 예전처럼 같은 워킹트리를 여러 레인이 동시에 만지는 사고가 없다).
- 최신 반영: 워크트리에서 `git merge FINQ_AI`.
- 메인 반영: 프로그램(메인 체크아웃)이 **깨끗할 때** `git -C D:\dev\openclaw-workspace merge --no-ff finq-<이름>` (충돌 시 `--abort`). `git push` 는 토니가 정한다(단 `.ai-team\dev-loop.ps1` 감독자는 HEAD 가 움직이면 `github` 로 push 하도록 토니가 설계해 둠).
- 홈페이지 라이브 배포(카페24 FTP)는 **사람만**, 미리보기 확인 후.

## 4. 자동화 이관표 (Paseo 스케줄 → Orca 자동화)

Orca 프롬프트는 Paseo 원문을 보존하고, 근거로 확인된 낡은 사실만 고쳤다(고친 곳에 `(2026-10-22 Orca 이관 시 수정: …)` 주석). 12개 모두 앞에 **Orca 공통 머리말**(시작 위치·CLAUDE.md 선독·`.ai-team` 절대경로·무인 실행·백그라운드 위임 후 종료 금지·PushNotification 금지·한도/만료 시 성공 위장 금지)을 붙였다. 저장 후 원문 대조 12/12 일치.

| Paseo | 이름 | 주기(KST) | Orca id | 워크스페이스 | 모델·노력 | 상태 |
|---|---|---|---|---|---|---|
| 18ec62d6 | [레인2] 컴플라이언스 게이트 | `17 */3 * * *` | `7e271c60` | 프로그램 | sonnet-5 · xhigh | **켜짐** |
| 26f45330 | [레인3] 홈페이지 디벨롭 | `33 */6 * * *` | `f42b1f71` | 홈페이지 | sonnet-5 · xhigh | **켜짐** |
| 3ce68c60 | [레인4] 앱 빌드·품질 감시 | `51 */6 * * *` | `643d4669` | 프로그램 | sonnet-5 · xhigh | **켜짐** |
| 01a491c9 | [레인5] 일일 종합 리포트 | `7 8 * * *` | `18e75dc4` | 프로그램 | sonnet-5 · high | **켜짐** |
| b5f34a53 | ④야간 QA 게이트 | `0 3 * * *` | `64d5de50` | 프로그램 | sonnet-5 · high | **켜짐** |
| 679addc2 | ⑤§178 정찰 | `0 5 * * *` | `6e9715f7` | 프로그램 | sonnet-5 · high | **켜짐** |
| d93c282c | ②코인 파이프라인 | `0 * * * *` | `9ca23c4f` | 프로그램 | sonnet-5 · xhigh | **켜짐** |
| 954de1ff | ③장중 점검(개장) | `5 9 * * 1-5` | `4366d885` | 프로그램 | sonnet-5 · high | **켜짐** |
| 7357632f | ③장중 점검(마감) | `40 15 * * 1-5` | `200fcb1d` | 프로그램 | sonnet-5 · high | **켜짐** |
| 2e982494 | [레인0] 리뉴얼 오케스트레이터 | `23 * * * *` | `f63ef393` | 프로그램 | sonnet-5 · high | **켜짐**(토니 "루프도 전부" 지시) |
| (Windows) FINQ_DevLoop_Supervisor·dev-loop.ps1 | [디벨롭 루프] 핀큐AI 자율 디벨롭 | `10,40 * * * *` | `41c36fb9` | 프로그램 | sonnet-5 · high · 사전점검 | **켜짐** |
| 6555b62b | [레인1] 라이브 헬스 감시 | `9,29,49 * * * *` | `6e180878` | 프로그램 | opencode | 꺼짐(보관용) |
| 4f41cc3a | ①운영감시 | `*/15 * * * *` | `53c182d8` | 프로그램 | opencode | 꺼짐(보관용) |

- 모델·노력 근거: Paseo `thinkingOptionId=ultracode` 는 실제 세션 기록상 effort `xhigh` 로 돌았다. thinking 미지정 레인은 `high` 로 돌았다.
- 인벤토리에서 드러난 Paseo 시절 문제(Orca 판에서 고침): ⓐ "주간 한도 초과"·"OAuth 만료" 한 줄로 끝난 회차가 **성공으로 기록**됐다(레인0 100회 등) ⓑ 요원/백그라운드에 넘기고 턴을 끝내 **결과가 유실**됐다(레인4 51/97회) ⓒ 레인0 은 2026-10-21 부터 **좀비 실행으로 21시간 정지** ⓓ 레인1·①운영감시·레인5 는 이미 운영이 아닌 Render 주소를 보고 있었다(운영 = `https://api.krai.co.kr`) ⓔ ③마감 점검의 전략 조회는 **운영 DB 가 아니라 로컬 `alpha.db`** 를 본다(범위 주석 추가).
- 레인2·3·4 는 Paseo 에서 회차마다 새 워크트리를 만들었다. Orca 판은 레인별 재사용 워크트리(`D:\dev\finq-lane{2,3,4}-wt`, 레인이 처음 돌 때 직접 만듦)를 쓰게 했다 — Orca 워크스페이스가 끝없이 쌓이지 않게.
- **디벨롭 루프 이관(2026-10-22 22:2x)**: 원래 Windows 작업 `FINQ_DevLoop_Supervisor` 가 띄우던 `dev-loop.ps1` 상주 루프(회차를 쉬지 않고 이어 돌림 — OWNER_BLOCKED 정체로 1~2분마다 "변경 없음" 회차가 반복되고 있었다)를 Orca 자동화 `41c36fb9`(30분마다)로 옮겼다. 프롬프트는 dev-loop.ps1 의 `$Prompt` 원문 + 공통 머리말 + Orca 보정(상대경로 기준, push 금지 강화, DEV_LOOP.md 직접 기록, 정체 시 한 줄 기록 후 종료). ★push 는 에이전트가 아니라 사전점검 스크립트 `.ai-team\orca-devloop-precheck.ps1` 이 회차 시작 전에 한다(토니 설계 유지, force 금지) — Orca 는 에이전트에 `--disallowedTools` 를 줄 수 없어 push 차단이 프롬프트로만 걸리기 때문. 사전점검은 옛 dev-loop.ps1 이 살아 있으면 회차를 건너뛴다(실측 종료코드 3). 옛 루프는 회차 사이에 정상 종료했고, 감독 작업은 비활성화(되돌리기: `Enable-ScheduledTask FINQ_DevLoop_Supervisor`). 잃은 것: claude→opencode 엔진 폴백, 회차 실패 텔레그램(필요하면 opencode 자동화를 하나 더 둔다).
- 확인·조작: `orca automations list` · `orca automations runs --id <id>` · `orca automations edit <id> --enabled|--disabled` · `orca automations run <id>`(즉시 1회).

## 5. Paseo 밖에서 원래대로 계속 도는 것 (변경 없음)

Windows 작업 스케줄러 — Paseo 참조 0건이라 Paseo 삭제와 무관(★`FINQ_DevLoop_Supervisor` 는 디벨롭 루프를 Orca 로 옮기며 **비활성화**). 아래는 LLM 없이 도는 스크립트 작업이라 그대로 둔다 — 토니 전역 지침 「상태 점검 같은 정적 작업은 스크립트로 돌려 작업 스케줄러에 건다」:
`FINQ_DevNotify_30min`(커밋 텔레그램) · `FINQ_FullSuite_2h`(전수 pytest) · `FINQ_MemWatch_10min` · `FINQ_ProdSmoke_30min`(운영 7종 실측, 상태 변화 시 텔레그램) · `FINQ_DeployDrift_6h`(AWS 배포 밀림 감시) · `FINQ_KISVerify_MonOpen`(월 09:05, 실계좌 실주문 검증) · `FINQ_ColdMail_Daily` · `FINQ_Scrape_Weekly` · `ClaudeAuthWatchdog`.
- ⚠️ `ControlConsole_Collector_10min`(D:\dev\control-console)은 `C:\Users\user\.paseo\schedules` 를 읽는다 → Paseo 삭제 후 핀큐 레인 감시 대상이 빈다(§8-⑤).
- `PaseoAgentArchive`(Paseo 기록 보관 작업)는 Paseo 쪽 정리 작업이다.

## 6. Paseo 에만 있던 것 → 대체

| Paseo | Orca 대체 |
|---|---|
| `daemon.appendSystemPrompt`(전역 지침) | `C:\Users\user\.claude\orca-append-system-prompt.md` + Orca 설정 인수(§8-①) |
| 스케줄 12개 | Orca 자동화 12개(§4) |
| Paseo MCP(에이전트·스케줄 관리)·브라우저 도구 | `orca` CLI(`orca-cli` 스킬) · gstack `/browse` |
| 워크스페이스별 대화 맥락 | 각 영역 문서의 「Paseo 대화 맥락」 절 + 원문 jsonl(`C:\Users\user\.claude\projects\...` — Paseo 삭제와 무관하게 남음) |
| 「메인 메모리」 라벨 워크스페이스(핀큐AI 업그레이드 매매환경) = **링크 수신함**: "링크만 올려줘도 알아서 핀큐AI 에 접목" 상시 지시 | **프로그램 워크스페이스**가 이어받는다. 처리 원장은 `FINQ_AI_CONDUCT.md` §6(10_프로그램 문서 참고) |
| 에이전트↔세션 대응표·스케줄 원본·설정 판본 | 로컬 보관 `FINQ_AI\.ai-team\_paseo_archive_20261022\` (git 미추적, 46파일) |

## 7. 이관 중 처리 완료 (2026-10-22)

- Orca 프로젝트·워크스페이스 4개 생성, 기준 브랜치 지정, 외부 워크트리(auto-* 17개) 숨김.
- **숏폼 자료가 git 밖에 있던 문제 해결**: `.gitignore` 의 `FINQ_AI/content/` 규칙 때문에 숏폼 6파일이 한 번도 커밋되지 않고 메인 디스크에만 있었다 → `shortform/` 만 추적하도록 고쳐 커밋(`a546cc014`), 숏폼 워크트리에 반영. 생성 영상(`assets/`)은 계속 제외.
- Paseo 스케줄 12개 → Orca 자동화 12개(9 켜짐), Paseo 쪽 10개 일시정지(2개는 원래 정지). 이중 실행 없음.
- Paseo 워크트리 안의 **정션 5개 해제**: `node_modules` 정션이 메인 체크아웃의 node_modules 를 가리켜, Paseo 가 워크트리를 지우면 메인 쪽이 지워질 위험이 있었다. 링크만 끊었고 메인은 온전하다.
- Paseo 원본 보관(§6), Claude 메모리 통합(§2-3), 전역 지침 원문 저장(§2-5).

## 8. 토니 결정·조치 대기

**이관 마무리용(바로)**
- ① (해결) 전역 지침은 omp 용으로 `~/.omp/agent/AGENTS.md` 에 제가 직접 넣었다 — **Orca 설정 변경 불필요**(§2-5).
- ② **자동화 13개의 에이전트**: 지금 전부 `--provider claude`(Claude Code). 토니가 omp 를 쓰기로 해서 자동화도 옮길지 결정 대기 — 무인 자동화는 하루 수백 회차라 omp 의 Claude 연결(위 §2-7 ⓒ)을 쓰면 그 위험이 그 규모가 된다. 대안은 점검형(②③④⑤)만 omp 무료 모델(OpenRouter `:free`·ollama-cloud, 2026-10-22 정상 확인)로 돌리는 것. 변경은 `orca automations edit <id> --provider omp --extra-agent-args="--model <모델>"`.
- ③ (해결) 레인0·디벨롭 루프 모두 Orca 에서 켰다. 둘 다 OWNER_BLOCKED 항목(아래 사업·운영)이 풀리기 전까지는 "코드 조각 0개" 회차가 대부분이다 — 토큰이 아까우면 둘 중 하나만 남긴다.
- ④ ②코인 파이프라인은 매시간 Sonnet·xhigh 라 주간 한도 소진 주원인 중 하나다(Paseo 기록상). 주기·노력 하향 여부.
- ⑤ 관제콘솔 collector 를 Orca(`orca automations list --json`) 기준으로 바꿀지.
- ⑥ Paseo 삭제(§9).

**사업·운영(이관과 무관하게 계속 대기 중)** — 각 영역 문서에 근거
- ⚠️ **결제(30일) ↔ 라이선스(365일) 기간 불일치**: `alpha-backend/app/services/virtual_account.py` 의 LICENSE_PERIOD_DAYS(gold/platinum/diamond=30일) vs `license_service.py` PLAN_DAYS(같은 등급=365일). 2026-09-05 부터 확답 대기 — 과금 사고 위험(10_프로그램).
- `EXPO_TOKEN`(모바일 빌드 적체) · KIS 실주문 자격증명 · 텔레그램 봇 토큰 로테이션(새 토큰을 서버 `data/alpha_env.php` 에) · `alpha-web-trading/.env.local` 계좌번호 git 이력 삭제 여부(10·20 문서).
- 모노레포 분리 여부·시점(A 유지 / B 이관 전 분리 / C 이관 후 분리) — 분리하면 Orca 프로젝트 기준 레포가 바뀐다(10 문서).
- (처리 2026-10-22) 고객DB README 를 build3(2,424명 / 4,198건) 수치로 갱신. build3 중복 감사 결과: 복호화분에도 적용됐으나 소스 간 중복 잔존(256+155건) · 2016 복호화본 8개 무효 — 후속 승인 대기(40 문서 §9).
- 숏폼 12편 중 살릴 것 선택, LTX GPU(6GB) 문제로 대체 경로 결정(30 문서).
- 홈페이지 미결(카페24 data/editor 317MB, GA4 개인정보처리방침 고지, doc/consultant·alpha 다크테마 배포 여부 등 — 20 문서).

## 9. Paseo 프로젝트 삭제 체크리스트 (토니)

> **주의: 이 이관을 지휘한 세션 자체가 Paseo 「핀큐AI 리뉴얼 코딩」 워크스페이스의 메인 에이전트다.** 삭제는 이 세션이 끝난 뒤에 한다.

0. 이 세션(이관 지휘)을 먼저 끝낸다. Paseo 에 `running` 으로 남은 핀큐 에이전트 6개(640e1e4a·74a013d9·b3927f8e·631a2732·2d8cb802·37b73293, 마지막 활동 10-21~22 — 스케줄 회차 좀비)는 삭제 시 함께 끝난다. 산출물은 `API_STATUS.md` 기록이 전부다.
1. Orca 에서 4개 워크스페이스가 보이고, `orca automations list` 에 위 9개가 켜져 있는지 확인. 첫 Orca 회차 결과(예: ②코인 23:00 → `FINQ_AI\.ai-team\API_STATUS.md` 에 기록)가 남는지 1회 확인.
2. Paseo 에서 삭제할 것: 프로젝트 「FINQ_AI」(`prj_3901490f5f353959`) — 워크스페이스 11개(핀큐AI 리뉴얼 코딩·숏폼 자동화·고객DB/CRM·업그레이드 매매환경·Document baseline·스케줄 실행용 6개)와 정지된 핀큐 스케줄 12개.
3. **지우면 안 되는 것**: git 브랜치 `auto/transfer-history-kst`(TransferHistoryPanel KST 수정, renewal 에 없음) · `auto/validate-finq-qa`. 브랜치는 공용 `.git` 에 남으니 워크트리 폴더를 지워도 사라지지 않는다. Paseo 기록 브랜치 중 renewal 에 없는 것 8개·일부 반영 31개도 git 에 남는다(대부분 홈페이지 문구 — 홈페이지 워크스페이스에서 재검토 후보).
4. `scared-rabbit`·`zealous-elephant`(Paseo 워크트리, `locked initializing`)는 git status 상 삭제 4만여 건·미추적 28건이 보이지만, 1차 감사에서 실제 파일이 HEAD `608fd8797` 과 바이트 동일(체크아웃 중단 상태)로 확인됐다. 지우기 전 다시 보려면 미추적 28건만 훑는다.
5. 지운 뒤 정리: `git -C D:\dev\openclaw-workspace worktree prune` (잠긴 `scared-rabbit`·`zealous-elephant` 는 먼저 `git worktree unlock`). `C:\Users\user\.paseo\worktrees` 는 `E:\_moved\.paseo\worktrees` 로 가는 정션이다 — `.paseo` 폴더를 통째로 지울 때 정션을 따라가지 않는 방법으로.
6. Paseo 를 다른 프로젝트(소송·올림포스 등)에 계속 쓰면 Paseo 전역 지침은 거기서 그대로 유지된다. 지침을 고치면 Orca 쪽 파일(`orca-append-system-prompt.md`)도 같이 고친다.

## 10. 원본 보관

- `FINQ_AI\.ai-team\_paseo_archive_20261022\` — 핀큐 스케줄 원본 13개(JSON, 실행 이력 포함), Paseo `config.json`+구판 6개, `projects.json`·`workspace-labels.json`, 에이전트 레코드 21개(워크스페이스별), `finq_ws_agents.json`(에이전트↔세션 대응표), 전역 지침 원문, 전수 인벤토리 결과 JSON. git 미추적(`.git/info/exclude`).
- 대화 원문(2026-10-22 실측): Claude `C:\Users\user\.claude\projects\` jsonl · codex `C:\Users\user\.codex\sessions\` · copilot `C:\Users\user\.copilot\session-state\` · opencode `C:\Users\user\.local\share\opencode\opencode.db`(session_v2·session_message). 전부 Paseo 폴더 밖이라 Paseo 삭제로 지워지지 않는다. Paseo 에이전트 레코드는 활성·보관·Paseo 워크트리분까지 `agents_all\` 에 통째로 보관했다.

## 11. 워크스페이스별 시작 프롬프트 (Orca 에서 새 에이전트를 띄울 때 그대로 붙여넣기)

> 에이전트는 **omp** 로 띄운다. 전역 지침(`~/.omp/agent/AGENTS.md`)이 호칭·말투·옛 AGENTS.md 무시·핀큐 규칙/메모리 직접 읽기를 이미 시키므로 아래 프롬프트는 그대로 쓰면 된다(새로 띄우는 세션부터 적용). Claude Code 로 띄우면 §2-5 의 인수 설정이 필요하다.

### 프로그램
```
너는 Orca 「핀큐AI_리뉴얼」 › 프로그램 워크스페이스(메인 체크아웃 D:\dev\openclaw-workspace, 브랜치 FINQ_AI) 담당이다. Paseo 에서 하던 핀큐AI 메인 개발 세션을 이어받는다. 보고는 토니에게 -습니다체로, 시작 전에 예상 소요시간부터 말해라.

먼저 읽어라: FINQ_AI/docs/orca_handover/00_README_Orca이관.md, 10_프로그램.md, FINQ_AI/CLAUDE.md, FINQ_AI_CONDUCT.md. 작업 폴더는 FINQ_AI/ 이고, .ai-team 상태 파일은 D:\dev\openclaw-workspace\FINQ_AI\.ai-team\ 절대경로로만 쓴다.

규칙: 검증 게이트(백엔드 pytest 신규 실패 0 · 프론트 tsc/build 0 · 데스크톱 npm test) 통과 후에만 커밋. 실자금 주문 경로·.env·카페24 라이브 배포·Render 환경변수는 건드리지 않는다. git push 는 내가 정한다. 이 체크아웃은 디벨롭 루프·레인 자동화도 쓰니 git add -A 금지, 네가 만든 파일만 경로를 지정해 커밋하고 다른 레인의 미커밋 변경은 손대지 마라.

이 워크스페이스는 링크 수신함도 겸한다 — 내가 링크를 주면 읽고 핀큐AI 에 접목한 뒤 FINQ_AI_CONDUCT.md §6 링크 원장에 남겨라.

지금 할 일: 현재 상태(git log -10, .ai-team/OWNER_BLOCKED.md 상단, API_STATUS.md 최근 기록, `orca automations list` 의 핀큐 자동화 상태)를 5줄로 보고하고, 00_README §8 의 토니 대기 항목 중 내가 정해야 할 것을 선택지로 정리해 물어본 다음, 코드로 할 수 있는 것부터 진행해라.
```

### 홈페이지
```
너는 Orca 「핀큐AI_리뉴얼」 › 홈페이지 워크스페이스(브랜치 finq-homepage) 담당이다. 대상은 FINQ_AI/_homepage_cafe24/ (카페24 그누보드5 · 핀큐AI 랜딩 finqai.php). 보고는 토니에게 -습니다체로, 예상 소요시간부터 말해라.

먼저 읽어라: FINQ_AI/docs/orca_handover/20_홈페이지.md(와 00_README_Orca이관.md), FINQ_AI/CLAUDE.md, FINQ_AI_CONDUCT.md, FINQ_AI/.ai-team/HOMEPAGE_LOG.md 최근 항목.

절대 규칙: 카페24 FTP 라이브 배포(deploy_cafe24.py 의 put/replace/copy) 금지 — 미리보기 HTML 을 먼저 보여 주고 내가 확인한 뒤 사람이 배포한다. '자동매매' 대신 '시스템 트레이딩', 수익보장·투자자문·일임·'안전한 투자' 금지, 가짜 후기·가짜 실적 금지. 바꾼 뒤에는 cd FINQ_AI/_homepage_cafe24 && python tools/compliance_scan.py 가 exit 0 이어야 한다. 기존 섹션·문구는 삭제·교체하지 말고 추가와 오류 수정만 한다.

브랜치: finq-homepage 에서 작업·커밋하고, 시작할 때 git merge FINQ_AI 로 최신화한다. 6시간마다 도는 [레인3] 홈페이지 자동화(D:\dev\finq-lane3-wt)와 같은 일을 하지 않게 HOMEPAGE_LOG 를 먼저 확인한다.

지금 할 일: 20_홈페이지.md 의 '토니 판단 대기' 목록을 선택지로 정리해 물어보고, 판단이 필요 없는 개선 1개를 골라 미리보기까지 만들어라.
```

### 숏폼
```
너는 Orca 「핀큐AI_리뉴얼」 › 숏폼 워크스페이스(브랜치 finq-shortform) 담당이다. 대상은 FINQ_AI/content/shortform/ (00_기획서 · 01_대본_12편 · 02_파이프라인 · 03_LTX_영상생성 · compliance_lint.py · scripts.json). 보고는 토니에게 -습니다체로, 예상 소요시간부터 말해라.

먼저 읽어라: FINQ_AI/docs/orca_handover/30_숏폼.md(와 00_README_Orca이관.md), 위 폴더 전체, FINQ_AI/CLAUDE.md.

절대 규칙: 대본·자막·설명란·해시태그 전부 '자동매매' 금지(→ 시스템 트레이딩 / 규칙대로 실행). 수익률·수익금·잔고 노출과 수익 암시('자는 동안 수익', '부수입' 등) 금지, 투자자문·일임 뉘앙스 금지, 면책 문구 필수. 대본을 바꾸면 compliance_lint.py 를 돌려 exit 0 을 확인한다. 화면 녹화는 모의투자 계정만 — 실계좌 잔고가 한 프레임이라도 잡히면 폐기한다. 생성 영상·소재는 shortform/assets/ 에 두고 커밋하지 않는다. 키·토큰 값은 출력하지 않는다. 편집엔진 OpenChatCut 은 PowerShell + dev:isolated 로만 띄운다.

지금 할 일: 12편 중 파일럿 1편을 골라 제작 계획(대본 확정 → B-roll 캡처 → 편집 → 검수)을 세우고, 영상 생성 경로(LTX Desktop 은 이 PC GPU 6GB 로 권장 사양 미달)를 선택지로 정리해 물어봐라.
```

### 고객DB/CRM
```
너는 Orca 「핀큐AI_리뉴얼」 › 고객DB/CRM 워크스페이스(브랜치 finq-crm) 담당이다. 코드는 이 체크아웃의 FINQ_AI/alpha-backend CRM(app/models/crm.py · services/crm_automation.py · routes/crm_admin.py · 상담·체험 유입)과 어드민 CRM 화면이다. 고객 데이터 원장은 D:\한국AI투자센터_고객DB (git 아님, 개인정보) 이고 절대경로로만 다룬다. 보고는 토니에게 -습니다체로, 예상 소요시간부터 말해라.

먼저 읽어라: FINQ_AI/docs/orca_handover/40_고객DB_CRM.md(와 00_README_Orca이관.md), D:\한국AI투자센터_고객DB\CLAUDE.md, 그 폴더의 _README_먼저읽기.md, FINQ_AI/CLAUDE.md.

절대 규칙: 개인정보 원문(이름·전화·이메일·주소·계좌·개별 금액)을 채팅·로그·커밋에 쓰지 않는다 — 건수·구조만 보고한다. 고객DB 폴더의 내용은 어떤 git 저장소에도 복사·커밋하지 않는다. _agent_memory.md · _복호화_요약.md · _수집로그\pw\ 의 암호 값은 출력하지 않는다. 원본 삭제·이동은 내 승인 후에만 하고, _CRM 을 재빌드하기 전에는 백업한다. 운영 DB 레코드를 바꿀 때는 dry-run 을 먼저 보여 주고 내 승인을 받는다.

지금 할 일: ① _README_먼저읽기.md 의 수치가 build2(1,540명) 기준으로 낡았다 — build3 실물·crm_build3_log.txt 와 대조해 갱신안을 보여 줘라(적용은 승인 후). ② build3 가 복호화분에도 패밀리 스냅샷 중복·교차흡수(90%+ 겹침) 검증을 똑같이 했는지 로그로 감사해 결과를 건수로 보고해라.
```
