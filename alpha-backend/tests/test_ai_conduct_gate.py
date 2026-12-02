"""핀큐AI 행동강령의 «런타임 배선» 을 못질한다 (2026-10-19).

★왜 이 시험이 있나★
행동강령 정본(`FINQ_AI_CONDUCT.md`)은 「대외 산출물」 전부에 적용되는데,
LLM 이 쓰는 문장은 사람이 쓰지 않는다 — 프롬프트에 규율을 붙여야 지켜진다.
그래서 백엔드 LLM 출구에 공통 규율 블록을 자동 부착한다(`app/ai/conduct.py`).

무엇을 못 박는가:
  ⑴ 규율 블록이 살아 있다 — 시스템트레이딩 용어·근거·프레이밍·면책.
  ⑵ 블록이 있는 파일 자신이 고객 문구 게이트(금지 표현)를 통과한다.
  ⑶ 부착은 멱등 — 출구 둘이 겹쳐 불러도 한 번만.
  ⑷ 출구가 «실제로» 부착한다 — Anthropic payload·무료 우선 라우터의 system.
  ⑸ OpenAI 직접 경로(레거시 포함)도 배선돼 있다.
"""
from __future__ import annotations

import asyncio
import pathlib

from app.ai.conduct import CONDUCT_MARKER, CONDUCT_RULES, with_conduct

BACKEND = pathlib.Path(__file__).resolve().parents[1]
APP = BACKEND / "app"

#: `test_customer_message_wording.py` 의 금지 목록과 같은 출처(CLAUDE.md 절대 원칙).
#: 그쪽 시험은 app/**/*.py 소스를 훑으므로, 새 모듈도 같은 잣대를 스스로 통과해야 한다.
_FORBIDDEN_IN_SOURCE = [
    "알파시스템",
    "분할 매수 기회", "대응 권장", "분할 대응", "관망 우위", "규율 대응",
    "추가 상승 기대", "기반 추천", "추천드립니다", "추천합니다", "권장드립니다",
]


def test_규율_블록이_살아_있다():
    for need in ("시스템트레이딩", "출처", "면책", "미래 수익을 보장하지 않"):
        assert need in CONDUCT_RULES, need


def test_규율_블록이_고객_문구_게이트를_통과한다():
    src = (APP / "ai" / "conduct.py").read_text(encoding="utf-8")
    for phrase in _FORBIDDEN_IN_SOURCE:
        assert phrase not in src, phrase


def test_부착은_멱등이다():
    once = with_conduct("SYS")
    assert once.startswith("SYS")
    assert CONDUCT_MARKER in once
    assert with_conduct(once) == once, "두 번 붙으면 블록이 두 벌이 된다"
    assert with_conduct(None).startswith(CONDUCT_MARKER)


def test_anthropic_출구가_payload에_부착한다(monkeypatch):
    from app.ai import anthropic_client as ac

    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")

    captured = []

    class _Resp:
        def raise_for_status(self):
            pass

        def json(self):
            return {
                "content": [{"type": "text", "text": "ok"}],
                "usage": {"input_tokens": 1, "output_tokens": 1},
                "model": "m",
            }

    class _FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, json=None, headers=None):
            captured.append(json)
            return _Resp()

    monkeypatch.setattr(ac.httpx, "AsyncClient", _FakeClient)
    out = asyncio.run(ac.complete("질문", system="SYS"))

    assert out and out["text"] == "ok"
    sent = captured[0]
    assert sent["system"].startswith("SYS")
    assert CONDUCT_MARKER in sent["system"]


def test_무료_우선_라우터도_부착한다(monkeypatch):
    from app.ai import llm_router

    seen = {}

    async def fake_openrouter(prompt, system, max_tokens):
        seen["system"] = system
        return "텍스트"

    monkeypatch.setattr(llm_router, "_try_openrouter", fake_openrouter)
    monkeypatch.setenv("LLM_PROVIDER_ORDER", "openrouter,rule")
    r = asyncio.run(llm_router.ai_text("질문", system="SYS"))

    assert r["provider"] == "openrouter"
    assert seen["system"].startswith("SYS")
    assert CONDUCT_MARKER in seen["system"]


def test_openai_레거시_경로도_배선돼_있다():
    for rel in ("ai/anthropic_client.py", "ai/llm_router.py", "services/ai_trading_advisor.py"):
        src = (APP / rel).read_text(encoding="utf-8")
        assert "with_conduct(" in src, rel
