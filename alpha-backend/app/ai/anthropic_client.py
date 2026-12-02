"""Anthropic Claude REST 클라이언트 (httpx 기반, 새 의존성 ✗).

환경변수:
  ANTHROPIC_API_KEY — 미설정 시 모든 호출은 None 반환 (caller 가 더미 fallback)
  ANTHROPIC_MODEL   — 기본 'claude-sonnet-4-5-20250929'
"""
from __future__ import annotations

import logging
import os
from typing import Optional

import httpx

logger = logging.getLogger(__name__)

API_URL = "https://api.anthropic.com/v1/messages"
DEFAULT_MODEL = os.getenv("ANTHROPIC_MODEL", "claude-sonnet-4-5-20250929")
ANTHROPIC_VERSION = "2023-06-01"


def is_available() -> bool:
    """API 키가 설정되어 있는지 확인."""
    return bool(os.getenv("ANTHROPIC_API_KEY"))


async def complete(
    user_prompt: str,
    system: Optional[str] = None,
    *,
    model: Optional[str] = None,
    max_tokens: int = 2048,
    temperature: float = 0.7,
    timeout: float = 60.0,
) -> Optional[dict]:
    """Claude messages API 단일 턴 호출.

    Returns:
        dict 형식: {"text": str, "tokens_in": int, "tokens_out": int} 또는 None (실패/미설정)
    """
    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        logger.warning("[anthropic] ANTHROPIC_API_KEY 미설정 — 더미 fallback")
        return None

    # ★핀큐AI 공통 규율 부착(2026-10-19)★ 고객 문장이 나가는 출구 — 행동강령 블록을 건다.
    from app.ai.conduct import with_conduct

    system = with_conduct(system)

    payload: dict = {
        "model": model or DEFAULT_MODEL,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "messages": [{"role": "user", "content": user_prompt}],
    }
    if system:
        payload["system"] = system

    headers = {
        "x-api-key": api_key,
        "anthropic-version": ANTHROPIC_VERSION,
        "content-type": "application/json",
    }

    from app.monitoring.prometheus_metrics import (
        ANTHROPIC_REQUESTS_TOTAL, ANTHROPIC_TOKENS_TOTAL,
    )
    model_name = payload["model"]
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(API_URL, json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()
    except httpx.HTTPStatusError as e:
        body = e.response.text[:300] if e.response else ""
        logger.error(f"[anthropic] HTTP {e.response.status_code}: {body}")
        ANTHROPIC_REQUESTS_TOTAL.labels(model=model_name, result="failure").inc()
        return None
    except Exception as e:
        logger.error(f"[anthropic] 호출 실패: {e}")
        ANTHROPIC_REQUESTS_TOTAL.labels(model=model_name, result="failure").inc()
        return None

    blocks = data.get("content") or []
    text = "".join(b.get("text", "") for b in blocks if b.get("type") == "text")
    usage = data.get("usage", {}) or {}
    tokens_in = usage.get("input_tokens", 0)
    tokens_out = usage.get("output_tokens", 0)
    actual_model = data.get("model", model_name)
    ANTHROPIC_REQUESTS_TOTAL.labels(model=actual_model, result="success").inc()
    ANTHROPIC_TOKENS_TOTAL.labels(model=actual_model, direction="input").inc(tokens_in)
    ANTHROPIC_TOKENS_TOTAL.labels(model=actual_model, direction="output").inc(tokens_out)

    # 사용량 추적 (JSONL 영속) — Step 3 의존 모듈
    try:
        from app.ai.anthropic_usage import record_usage
        record_usage(model=actual_model, tokens_in=tokens_in, tokens_out=tokens_out)
    except Exception:
        pass  # usage 추적 실패는 호출 결과에 영향 ✗

    return {
        "text": text,
        "tokens_in": tokens_in,
        "tokens_out": tokens_out,
        "model": actual_model,
    }
