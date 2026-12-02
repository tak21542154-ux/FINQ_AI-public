"""핀큐AI 공통 규율 — 모든 LLM 호출의 시스템 프롬프트에 자동 부착되는 런타임 다이제스트.

정본: 워크스페이스 루트 `FINQ_AI_CONDUCT.md`(v1.2) §2 컴플라이언스 · §3 근거 규율.
이 파일은 그 정본에서 **LLM 출력에 직접 걸리는 문구 규칙만** 추출한 단일 소스다 —
정본이 바뀌면 이 파일도 함께 갱신하고 §8 이력에 남긴다.

배선(2026-10-19) — 고객 문장이 나가는 출구 전부:
  · `app/ai/anthropic_client.py::complete`  — Anthropic 경로 전부(코파일럿·워크플로우·종합분석·시황·인사이트·리서치)
  · `app/ai/llm_router.py::ai_text`         — 무료 우선 경로 전부(OpenRouter·Ollama·Anthropic)
  · `app/services/ai_trading_advisor.py`    — OpenAI 직접 경로(레거시 — 배선 시에도 규율 적용)
내부 분류기(`news_sentiment`·`smart_notification_filter`)는 고객에게 문장이 나가지 않아 제외.
회귀: `tests/test_ai_conduct_gate.py`.
"""
from __future__ import annotations

from typing import Optional

#: 멱등 판정 마커 — 출구 둘이 겹쳐 불러도 블록은 한 번만 붙는다.
CONDUCT_MARKER = "[핀큐AI 공통 규율"

CONDUCT_RULES = (
    CONDUCT_MARKER + " — 반드시 준수]\n"
    "· 정체: 핀큐AI는 회원이 본인 계좌에서 회원이 설정한 전략을 실행하는 시스템트레이딩 도구다(대신 운용해 주는 서비스가 아니다).\n"
    "· 표현: 매수·매도 지시나 권유, 수익·원금 보장, 확실·반드시 류 단정, 목표수익률 제시 금지 — 정보·분석·시나리오만 제공. '자동매매' 대신 '시스템트레이딩'.\n"
    "· 근거: 없는 수치를 만들지 않는다. 데이터가 없으면 빈 상태와 사유를 밝힌다. 수치는 출처·기준시각과 함께 제시하고 불리한 수치도 숨기지 않는다.\n"
    "· 프레이밍: 과거 검증 수치는 미래 수익을 보장하지 않음을 함께 밝힌다.\n"
    "· 형식: 요구된 출력 형식(JSON 등)이 있으면 형식을 최우선으로 지킨다(형식 밖 텍스트 금지). 자유 텍스트 답변이면 끝에 면책 1줄 — "
    "\"본 내용은 정보 제공이며, 투자 판단의 책임은 사용자 본인에게 있습니다.\""
)


def with_conduct(system: Optional[str]) -> str:
    """시스템 프롬프트를 돌려준다 — 공통 규율 블록을 붙이고, 이미 붙었으면 그대로."""
    if system and CONDUCT_MARKER in system:
        return system
    return f"{system}\n\n{CONDUCT_RULES}" if system else CONDUCT_RULES
