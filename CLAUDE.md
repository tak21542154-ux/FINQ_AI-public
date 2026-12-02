# CLAUDE.md — 핀큐AI (FINQ_AI) 프로젝트 지침

핀큐AI(FINQ AI, AI 시스템 트레이딩 SaaS) 코드베이스입니다.
구성: `alpha-backend/`(FastAPI), `alpha-desktop/`(Electron), `alpha-mobile/`(Expo),
`alpha-admin-web/`(React·Cloudflare), `_homepage_cafe24/`(Cafe24 그누보드5).
브랜치: `FINQ_AI` (원격 `github`).

## 절대 원칙
- **통합 행동강령(필독)**: 핀큐AI 설계·개발·문구 작업 착수 전 워크스페이스 루트 `FINQ_AI_CONDUCT.md`(`E:\FINQ_AI\FINQ_AI_CONDUCT.md`)를 로드한다 — 흩어진 규정·하드안전규칙·인바운드 링크 조사 결론의 통합 정본 (2026-10-18).
- **행동강령 런타임 강제(2026-10-19)**: 백엔드 LLM 출구(코파일럿·워크플로우·종합분석·시황·인사이트·리서치)에 공통 규율 블록이 자동 부착된다 — 단일 소스 `alpha-backend/app/ai/conduct.py` · 회귀 `tests/test_ai_conduct_gate.py`. 새 LLM 호출은 출구 둘(`anthropic_client`·`llm_router`)을 사용하고 직접 SDK 호출은 피한다.
- 컴플라이언스: '자동매매' 금지 → '시스템 트레이딩'. 수익보장·투자자문·일임 표현 금지.
  **부정·면책 문구("자동매매가 아닙니다")는 정상이므로 위반으로 세지 않는다.**
- §178 정직: 가짜 데이터·성공 위장 금지. 실데이터 없으면 빈상태+사유.
- 보안: `.env` 커밋 금지, 시크릿 값 출력 금지. 실자금 주문은 소유자만.
- **카페24 FTP 라이브 배포 절대 금지** (`_homepage_cafe24/deploy_cafe24.py` 의 put/replace/copy).
  토니가 미리보기로 확인한 뒤 사람이 배포한다.
- **어드민 웹 Cloudflare 자동배포는 토니가 의도적으로 멈춰뒀다**(2026-10-17 확인).
  멈춰둔 수단이 리포지토리 시크릿 미등록이라, Actions 이력이 전부 failure 로 보인다 —
  **빌드 스텝은 success 이므로 코드 문제가 아니다.** 고장으로 오진해 시크릿을 등록하거나
  `gh workflow run`/`gh run rerun` 으로 깨우지 않는다. 재개는 토니의 명시적 지시가 있을 때만.
  (배포 트리거는 이 브랜치의 `FINQ_AI/alpha-admin-web/**` 경로 변경에만 걸린다.)
- **`git push` 는 사람이 결정한다.** 단 `.ai-team/dev-loop.ps1` 493~507행의 감독자 코드는
  2026-10-07 토니 지시로 설계된 것이다(에이전트는 `--disallowedTools` 로 막힌 채,
  회차 종료 후 HEAD 가 실제로 움직였을 때만 스크립트가 `github` 로 push). 보안 구멍으로 오진하지 않는다.
- **원격은 `github` 하나뿐이다**(2026-11-15 실측: `git remote` → `github`,
  upstream → `github/FINQ_AI`). 따라서 `git status` 의 ahead/behind 는 GitHub 기준이다.
  (과거 문서의 `nas`(`Z:` bare)·`origin`(`Z:` 의 1.2GB bundle) 은 이 클론에 등록돼 있지 않다 —
  다른 PC·NAS 쪽 사본의 구성이다. bundle 은 push 대상이 아니라 `git bundle create` 로 갱신한다.)
- 검증 게이트: 백엔드 pytest 신규 실패 0, 프론트 tsc/build 0 통과해야 커밋.
  데스크톱은 `npm test`(vitest) 도 통과해야 한다 — 실계좌 이중주문 방지 가드가 여기 걸려 있다.

## .ai-team 공유 게시판
여러 AI 에이전트(메인 Fable / Claude 클러스터 / Copilot API 감시 레인)가 **비동기로 협업**하는 공유 폴더가 `/.ai-team/` 에 있습니다. 사람이 매번 지시하지 않아도 각 레인이 파일을 읽고/쓰며 협력합니다.

- `.ai-team/README.md` — 게시판 사용법(레인·파일·실행/중단).
- `.ai-team/TASKS.md` — **메인(Fable)이 각 레인에 지시를 적는 곳.** 새 지시는 여기에.
- `.ai-team/API_STATUS.md` — Copilot API 감시 레인(`watch-api.ps1`)의 점검·자동수정 결과 로그(append).
- `.ai-team/RESEARCH.md` — 정보수집 레인 결과.
- `.ai-team/watch-api.ps1` — API 감시 레인 실행 스크립트(PowerShell 7). 백엔드 API 테스트를 주기 실행하고 실패 시 Copilot CLI로 최소수정, 결과를 API_STATUS.md에 기록. **git push는 절대 안 함**(--deny-tool 강제).

**실행/중단**:
```powershell
cd E:\FINQ_AI\.ai-team
pwsh -File .\watch-api.ps1            # 기본 10분 주기 (중단: Ctrl+C)
pwsh -File .\watch-api.ps1 -IntervalSec 300 -Model gpt-5
```

**협업 규칙**: `.ai-team/`의 상태 파일·`copilot-session-*.md`·로그는 git 추적 제외(협업용 임시 상태이지 소스가 아님). 자동 수정은 최소 변경만 하고 반드시 결과를 남긴다. 새 작업을 시키려면 `TASKS.md`의 해당 레인 섹션에 지시를 적는다.
