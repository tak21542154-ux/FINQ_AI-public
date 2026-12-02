"""Anthropic API 사용량 추적 — JSONL 영속화 + 일일 예산 한도 + 어드민 조회.

매 호출마다 (timestamp, model, tokens_in, tokens_out, estimated_cost_usd) 기록.
일일 토큰/비용 합산 + 한도 초과 시 예외.

비용 추정 — Claude Sonnet 4.5 (2026-05 기준 가격):
  input: $3 / 1M tokens
  output: $15 / 1M tokens
"""
from __future__ import annotations

import json
import logging
import os
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)
KST = timezone(timedelta(hours=9))

USAGE_DIR = Path(os.getenv("ANTHROPIC_USAGE_DIR", "/tmp/alpha_anthropic_usage"))
USAGE_DIR.mkdir(parents=True, exist_ok=True)
USAGE_FILE = USAGE_DIR / "usage.jsonl"

# 가격 — 1M tokens 당 USD (Claude Sonnet 4.5 기준)
PRICING_USD_PER_M = {
    "claude-sonnet-4-5": {"input": 3.0, "output": 15.0},
    "claude-sonnet-4-5-20250929": {"input": 3.0, "output": 15.0},
    "claude-opus-4-7": {"input": 15.0, "output": 75.0},
    "claude-haiku-4-5": {"input": 0.8, "output": 4.0},
    "claude-haiku-4-5-20251001": {"input": 0.8, "output": 4.0},
}

# 일일 한도 — 환경변수로 오버라이드 가능
DAILY_TOKEN_LIMIT = int(os.getenv("ANTHROPIC_DAILY_TOKEN_LIMIT", "1000000"))   # 100만 토큰
DAILY_COST_LIMIT_USD = float(os.getenv("ANTHROPIC_DAILY_COST_LIMIT_USD", "10.0"))  # $10


class BudgetExceeded(Exception):
    """일일 예산 초과."""
    pass


def estimate_cost_usd(model: str, tokens_in: int, tokens_out: int) -> float:
    """모델별 토큰 가격으로 비용 추정."""
    # 정확한 모델명 → 패밀리 fallback
    pricing = PRICING_USD_PER_M.get(model)
    if pricing is None:
        # 'claude-sonnet-4-5-20250929' 같은 dated 버전 → 'claude-sonnet-4-5' fallback
        for key, val in PRICING_USD_PER_M.items():
            if model.startswith(key):
                pricing = val
                break
        if pricing is None:
            pricing = {"input": 3.0, "output": 15.0}   # 기본 sonnet 가격
    return (tokens_in * pricing["input"] + tokens_out * pricing["output"]) / 1_000_000


def record_usage(*, model: str, tokens_in: int, tokens_out: int) -> dict:
    """사용량 1건 기록 → JSONL append."""
    cost = estimate_cost_usd(model, tokens_in, tokens_out)
    entry = {
        "ts": int(time.time()),
        "datetime_kst": datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S"),
        "date_kst": datetime.now(KST).strftime("%Y-%m-%d"),
        "model": model,
        "tokens_in": tokens_in,
        "tokens_out": tokens_out,
        "cost_usd": round(cost, 6),
    }
    USAGE_DIR.mkdir(parents=True, exist_ok=True)
    with USAGE_FILE.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    return entry


def list_usage(*, days: int = 7, model_filter: Optional[str] = None) -> list[dict]:
    """최근 N일 사용 이력."""
    if not USAGE_FILE.exists():
        return []
    since_ts = int(time.time()) - days * 86400
    out: list[dict] = []
    for line in USAGE_FILE.read_text(encoding="utf-8").splitlines():
        try:
            entry = json.loads(line)
            if entry["ts"] < since_ts:
                continue
            if model_filter and not entry["model"].startswith(model_filter):
                continue
            out.append(entry)
        except Exception:
            pass
    return out


def daily_summary(*, days: int = 30) -> list[dict]:
    """일자별 사용량 집계."""
    entries = list_usage(days=days)
    agg: dict[str, dict] = defaultdict(lambda: {"requests": 0, "tokens_in": 0, "tokens_out": 0, "cost_usd": 0.0})
    for e in entries:
        d = e["date_kst"]
        agg[d]["requests"] += 1
        agg[d]["tokens_in"] += e["tokens_in"]
        agg[d]["tokens_out"] += e["tokens_out"]
        agg[d]["cost_usd"] += e["cost_usd"]

    out = []
    for d in sorted(agg.keys()):
        a = agg[d]
        out.append({
            "date": d,
            "requests": a["requests"],
            "tokens_in": a["tokens_in"],
            "tokens_out": a["tokens_out"],
            "tokens_total": a["tokens_in"] + a["tokens_out"],
            "cost_usd": round(a["cost_usd"], 4),
        })
    return out


def today_usage() -> dict:
    """오늘 KST 기준 사용량 합산 + 한도 대비 백분율."""
    today = datetime.now(KST).strftime("%Y-%m-%d")
    summary = daily_summary(days=1)
    today_row = next((r for r in summary if r["date"] == today), None)
    if today_row is None:
        today_row = {
            "date": today, "requests": 0,
            "tokens_in": 0, "tokens_out": 0, "tokens_total": 0,
            "cost_usd": 0.0,
        }
    return {
        **today_row,
        "limits": {
            "daily_token_limit": DAILY_TOKEN_LIMIT,
            "daily_cost_limit_usd": DAILY_COST_LIMIT_USD,
        },
        "usage_pct": {
            "tokens": round(today_row["tokens_total"] / max(DAILY_TOKEN_LIMIT, 1) * 100, 2),
            "cost": round(today_row["cost_usd"] / max(DAILY_COST_LIMIT_USD, 0.01) * 100, 2),
        },
    }


def check_budget() -> None:
    """일일 예산 초과 시 예외. autoresearch run 등 비싼 작업 직전 호출."""
    today = today_usage()
    if today["tokens_total"] > DAILY_TOKEN_LIMIT:
        raise BudgetExceeded(
            f"일일 토큰 한도 초과 — {today['tokens_total']:,} / {DAILY_TOKEN_LIMIT:,}"
        )
    if today["cost_usd"] > DAILY_COST_LIMIT_USD:
        raise BudgetExceeded(
            f"일일 비용 한도 초과 — ${today['cost_usd']:.4f} / ${DAILY_COST_LIMIT_USD:.2f}"
        )
