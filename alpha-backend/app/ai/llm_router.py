"""무료 우선 LLM 라우터 (2026-07, Fable5)

목표: 유료 토큰/키가 없어도 시황·리포트·시장분석 코멘트를 "항상" 생성한다.
공급자를 순서대로 시도하고, 전부 불가하면 규칙기반 폴백으로 텍스트를 만든다.

우선순위 (LLM_PROVIDER_ORDER env, 기본 "openrouter,ollama,anthropic,rule"):
  1. openrouter — 무료 모델(:free). OPENROUTER_API_KEY 만 있으면 됨. (사장이 로그인 후 발급)
  2. ollama     — 사장 PC/서버 로컬(localhost:11434). 완전 무료·오프라인.
  3. anthropic  — 기존 유료 경로(anthropic_client). 예산 한도 존재.
  4. rule       — 규칙기반 폴백. 키가 하나도 없어도 내부적으로 항상 동작.

사용:
    from app.ai.llm_router import ai_text
    r = await ai_text("삼성전자 오늘 흐름 한 줄 코멘트", system="한국어 시황 애널리스트",
                      rule_fallback=lambda: "거래량 증가, 단기 관망 권장.")
    r["text"], r["provider"]   # provider 로 어디서 생성됐는지 추적

무료 AI 제공업체는 계속 바뀌므로 전부 env 로 교체 가능. 여러 무료 키를 콤마로 주면 라운드로빈.
"""
from __future__ import annotations

import logging
import os
from typing import Callable, Optional

import httpx

from app.ai.conduct import with_conduct

logger = logging.getLogger(__name__)

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
# 2026-07 기준 대표 무료 모델(:free). 바뀌면 env OPENROUTER_MODEL 로 교체.
DEFAULT_OPENROUTER_MODEL = "meta-llama/llama-3.3-70b-instruct:free"
DEFAULT_OLLAMA_MODEL = "llama3"


def _order() -> list[str]:
    raw = os.environ.get("LLM_PROVIDER_ORDER", "openrouter,ollama,anthropic,rule")
    return [p.strip().lower() for p in raw.split(",") if p.strip()]


def _openrouter_keys() -> list[str]:
    raw = os.environ.get("OPENROUTER_API_KEY", "")
    return [k.strip() for k in raw.split(",") if k.strip()]


# 여러 무료 키 라운드로빈용 커서 (프로세스 메모리 — 재시작 시 0)
_rr = {"i": 0}


async def _try_openrouter(prompt: str, system: Optional[str], max_tokens: int) -> Optional[str]:
    keys = _openrouter_keys()
    if not keys:
        return None
    key = keys[_rr["i"] % len(keys)]
    _rr["i"] += 1
    model = os.environ.get("OPENROUTER_MODEL", DEFAULT_OPENROUTER_MODEL)
    msgs = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
    try:
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.post(OPENROUTER_URL, headers={
                "Authorization": f"Bearer {key}",
                "HTTP-Referer": os.environ.get("OPENROUTER_REFERER", "https://alphasystem.ai"),
                "X-Title": "AlphaSystem",
            }, json={"model": model, "messages": msgs, "max_tokens": max_tokens})
            if r.status_code != 200:
                logger.info("[llm] openrouter %s: %s", r.status_code, r.text[:120])
                return None
            data = r.json()
            return (data["choices"][0]["message"]["content"] or "").strip() or None
    except Exception as e:  # noqa: BLE001
        logger.info("[llm] openrouter 예외: %s", e)
        return None


async def _try_ollama(prompt: str, system: Optional[str], max_tokens: int) -> Optional[str]:
    base = os.environ.get("OLLAMA_BASE_URL", "").strip()
    if not base:
        return None
    model = os.environ.get("OLLAMA_MODEL", DEFAULT_OLLAMA_MODEL)
    full = (f"{system}\n\n{prompt}" if system else prompt)
    try:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(f"{base.rstrip('/')}/api/generate", json={
                "model": model, "prompt": full, "stream": False,
                "options": {"num_predict": max_tokens},
            })
            if r.status_code != 200:
                return None
            return (r.json().get("response") or "").strip() or None
    except Exception as e:  # noqa: BLE001
        logger.info("[llm] ollama 예외(미기동일 수 있음): %s", e)
        return None


async def _try_anthropic(prompt: str, system: Optional[str], max_tokens: int) -> Optional[str]:
    try:
        from app.ai import anthropic_client
        if not anthropic_client.is_available():
            return None
        res = await anthropic_client.complete(prompt, system=system, max_tokens=max_tokens)
        if not res:
            return None
        return (res.get("text") or "").strip() or None
    except Exception as e:  # noqa: BLE001
        logger.info("[llm] anthropic 예외: %s", e)
        return None


async def ai_text(
    prompt: str,
    *,
    system: Optional[str] = None,
    max_tokens: int = 500,
    rule_fallback: Optional[Callable[[], str]] = None,
) -> dict:
    """공급자 순서대로 생성 시도 → {"text", "provider"}. 전부 실패해도 규칙기반으로 반환."""
    # ★핀큐AI 공통 규율 부착(2026-10-19)★ 무료 우선 경로 전부가 이 출구를 지난다.
    system = with_conduct(system)
    for provider in _order():
        text = None
        if provider == "openrouter":
            text = await _try_openrouter(prompt, system, max_tokens)
        elif provider == "ollama":
            text = await _try_ollama(prompt, system, max_tokens)
        elif provider == "anthropic":
            text = await _try_anthropic(prompt, system, max_tokens)
        elif provider == "rule":
            text = (rule_fallback() if rule_fallback else "")
            return {"text": text, "provider": "rule"}
        if text:
            return {"text": text, "provider": provider}
    # order 에 rule 이 없더라도 항상 안전한 문자열 반환
    return {"text": (rule_fallback() if rule_fallback else ""), "provider": "rule"}


def available_providers() -> dict:
    """어드민 모니터링용 — 현재 사용 가능한 무료/유료 공급자 상태."""
    anthropic_ok = False
    try:
        # 이 모듈에는 클래스가 없다 — 모듈 수준 `is_available()` 하나뿐이다.
        # 2026-09-19 까지 없는 `AnthropicClient` 를 불러 ImportError 가 아래 except 에
        # 삼켜졌고, 그래서 이 칸은 키가 있어도 늘 False 였다(§178).
        from app.ai.anthropic_client import is_available as _anthropic_available
        anthropic_ok = bool(_anthropic_available())
    except Exception:  # noqa: BLE001
        pass
    return {
        "order": _order(),
        "openrouter": bool(_openrouter_keys()),
        "openrouter_keys": len(_openrouter_keys()),
        "ollama": bool(os.environ.get("OLLAMA_BASE_URL", "").strip()),
        "anthropic": anthropic_ok,
        "rule": True,  # 항상 가능
    }
