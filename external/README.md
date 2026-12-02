# 외부 레퍼런스 (External References)

알파시스템 AI 매매법 확장에 참고하는 오픈소스 프로젝트 스냅샷.

| 디렉토리 | 출처 | 용도 |
|---------|------|------|
| `auto-researchtrading/` | [github.com/Nunchi-trade/auto-researchtrading](https://github.com/Nunchi-trade/auto-researchtrading) | Karpathy-style autoresearch — LLM이 strategy.py 를 반복 수정하며 백테스트 점수 개선 |
| `clawflows/` | [github.com/nikilster/clawflows](https://github.com/nikilster/clawflows) | OpenClaw 워크플로우 시스템 — 사전 정의 워크플로우를 스케줄/온디맨드로 실행 |

## 통합 기획 → `FINQ_AI/PLAN_AI_INTEGRATION_v9.2.md`

핵심: **고객은 OpenClaw / Claude Code 를 설치하지 않는다.** 따라서 두 프로젝트의 패턴을 알파시스템 백엔드에 서버 차원으로 이식한다:

- **autoresearch** → `alpha-backend/app/ai/autoresearch/`
  - LLM (Anthropic API) 가 백엔드에서 직접 전략 후보를 생성/수정
  - 백테스트 엔진은 백엔드 컨테이너에서 실행
  - 모바일 AI 버튼 → "AI 매매 연구 시작" → 결과 카드 표시
- **clawflows** → `alpha-backend/app/ai/workflows/`
  - 워크플로우 YAML 레지스트리 + 서버측 cron 스케줄러
  - 모바일에서 토글 → 결과 푸시/텔레그램으로 발송

## 라이선스
- auto-researchtrading: MIT (저작자 Nunchi)
- clawflows: MIT (저작자 nikilster / Nikil Viswanathan)

## 갱신 방법

원본 갱신을 반영하려면:
```bash
cd /tmp
git clone --depth=1 https://github.com/Nunchi-trade/auto-researchtrading.git nunchi-fresh
git clone --depth=1 https://github.com/nikilster/clawflows.git claw-fresh
rsync -av --delete --exclude='.git' nunchi-fresh/ /home/kai4989/.openclaw/workspace/alpha_system/external/auto-researchtrading/
rsync -av --delete --exclude='.git' claw-fresh/ /home/kai4989/.openclaw/workspace/alpha_system/external/clawflows/
```
