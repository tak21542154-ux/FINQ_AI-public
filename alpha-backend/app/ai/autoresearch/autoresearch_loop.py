"""Autoresearch 1 사이클 — Karpathy 패턴의 파라미터 변형 버전.

흐름:
  1. 챔피언 파라미터 로드 (없으면 시드)
  2. 파라미터 변형 제안 (LLM 또는 manual override)
  3. 변형된 Strategy 로 백테스트
  4. 점수가 챔피언보다 높으면 새 챔피언, 아니면 discard
  5. 결과는 ledger 에 기록

⚠ 코드 전체 재작성은 보안 위험(LLM 이 임의 코드 실행) → 현재는 파라미터 변형만.
   향후 RestrictedPython sandbox 도입 후 전체 재작성 활성화 검토.
"""
from __future__ import annotations

import asyncio
import copy
import json
import logging
import random
import time
from typing import Optional

from app.ai import anthropic_client
from app.ai.autoresearch import strategy_template as _st
from app.ai.autoresearch.backtest_engine import run_backtest
from app.ai.autoresearch.data_source import load_universe, default_universe
from app.monitoring.prometheus_metrics import (
    AUTORESEARCH_CYCLES_TOTAL,
    AUTORESEARCH_CYCLE_DURATION,
    AUTORESEARCH_CHAMPION_SCORE,
)
from app.ai.autoresearch.experiment_ledger import (
    record_experiment, get_champion, update_champion, seed_baseline,
)
from app.ai.autoresearch.scorer import grade
from app.ai.autoresearch.strategy_template import Strategy

logger = logging.getLogger(__name__)


# 변형 가능 파라미터 + 허용 범위 (LLM 폭주 방지)
MUTABLE_PARAMS = {
    "RSI_PERIOD":            (4, 21),
    "ATR_STOP_MULT":         (2.0, 8.0),
    "BASE_POSITION_PCT":     (0.02, 0.20),
    "COOLDOWN_BARS":         (0, 8),
    "MIN_VOTES":             (3, 6),
    "BB_PCTILE_THRESHOLD":   (50, 100),
    "BASE_THRESHOLD":        (0.005, 0.025),
    "EMA_FAST":              (3, 15),
    "EMA_SLOW":              (15, 40),
    "MACD_FAST":             (8, 20),
    "MACD_SLOW":             (18, 35),
    "BB_PERIOD":             (5, 20),
}


def random_mutation(seed: Optional[int] = None) -> dict:
    """LLM 미사용 시 fallback — 1~2개 파라미터를 무작위 변형."""
    rng = random.Random(seed)
    keys = rng.sample(list(MUTABLE_PARAMS.keys()), k=rng.randint(1, 2))
    out: dict = {}
    for k in keys:
        lo, hi = MUTABLE_PARAMS[k]
        cur = getattr(_st, k)
        if isinstance(cur, int):
            out[k] = rng.randint(int(lo), int(hi))
        else:
            out[k] = round(rng.uniform(float(lo), float(hi)), 3)
    return out


async def llm_propose(champion: dict, recent_experiments: list[dict]) -> Optional[dict]:
    """LLM 에게 다음 변형 후보 요청. 키 미설정 시 None."""
    if not anthropic_client.is_available():
        return None

    history_summary = "\n".join(
        f"- {e['branch']}: score={e['score']}, sharpe={e['sharpe']}, dd={e['max_drawdown_pct']}%"
        for e in recent_experiments[-10:]
    )
    system = (
        "당신은 시스템 트레이딩 전략 연구원입니다. 다음 파라미터 중 1~3개를 변경해 "
        "백테스트 점수를 개선할 후보를 제안하세요. 허용 범위 밖 값은 금지."
    )
    user = (
        f"# 현재 챔피언\n"
        f"branch: {champion.get('branch')}\n"
        f"score: {champion.get('score')}\n"
        f"params: {json.dumps(champion.get('params', {}), ensure_ascii=False)}\n\n"
        f"# 최근 실험 (성공/실패)\n{history_summary or '(이력 없음)'}\n\n"
        f"# 변형 가능 파라미터 + 허용 범위\n"
        f"{json.dumps(MUTABLE_PARAMS, ensure_ascii=False)}\n\n"
        f"# 응답 형식 — JSON 만 (설명 없이)\n"
        f'{{"params": {{"RSI_PERIOD": 9, "ATR_STOP_MULT": 6.0}}, "rationale": "변경 이유 (한국어 1-2줄)"}}'
    )
    result = await anthropic_client.complete(user, system=system, max_tokens=512, temperature=0.5)
    if result is None:
        return None
    try:
        # JSON 블록만 추출 (마크다운 fence 제거)
        text = result["text"].strip()
        if text.startswith("```"):
            text = text.split("```", 2)[1].lstrip("json\n")
            text = text.rsplit("```", 1)[0]
        parsed = json.loads(text)
        proposed = parsed.get("params", {})
        rationale = parsed.get("rationale", "")
        # 허용 범위 검증
        valid: dict = {}
        for k, v in proposed.items():
            if k not in MUTABLE_PARAMS:
                continue
            lo, hi = MUTABLE_PARAMS[k]
            if not (lo <= v <= hi):
                continue
            valid[k] = v
        return {"params": valid, "rationale": rationale, "tokens": result["tokens_in"] + result["tokens_out"]}
    except Exception as e:
        logger.error(f"[autoresearch] LLM 응답 파싱 실패: {e}")
        return None


def _apply_params(params: dict) -> dict:
    """strategy_template 모듈 속성을 일시 변경 → 백테스트 후 복원."""
    saved = {k: getattr(_st, k) for k in params}
    for k, v in params.items():
        setattr(_st, k, v)
    return saved


def _restore_params(saved: dict) -> None:
    for k, v in saved.items():
        setattr(_st, k, v)


def run_one_cycle(
    *,
    universe: Optional[list[str]] = None,
    asset_class: str = "kospi",
    n_bars: int = 800,
    proposal: Optional[dict] = None,
    rationale: str = "",
) -> dict:
    """1 사이클 실행 — 결과 반환.

    asset_class: 'kospi' (FDR 일봉) | 'crypto' (ccxt 시봉) | 'auto'
    proposal: dict 직접 지정 (테스트/수동). None 이면 LLM 시도 → 실패 시 random.
    """
    champ = get_champion(asset_class) or seed_baseline(asset_class)
    syms = universe or default_universe(asset_class)

    # 변형 결정
    tokens_used = 0
    if proposal is None:
        # LLM 시도 (이 함수는 sync — 별도 이벤트 루프)
        recent = []  # ledger 조회 생략 — 간소화
        try:
            llm_out = asyncio.run(llm_propose(champ, recent))
        except RuntimeError:
            llm_out = None
        if llm_out:
            proposal = llm_out["params"]
            rationale = llm_out.get("rationale", "")
            tokens_used = llm_out.get("tokens", 0)
        else:
            proposal = random_mutation(seed=int(time.time()) % 10_000)
            rationale = rationale or "random mutation (LLM 미가용)"

    # 백테스트 — ACTIVE_SYMBOLS 도 universe 로 임시 오버라이드 (원본 BTC/ETH/SOL 고정)
    cycle_start = time.time()
    saved_params = _apply_params(proposal)
    saved_syms = _st.ACTIVE_SYMBOLS
    saved_weights = _st.SYMBOL_WEIGHTS
    _st.ACTIVE_SYMBOLS = syms
    weight = 1.0 / max(len(syms), 1)
    _st.SYMBOL_WEIGHTS = {s: weight for s in syms}
    try:
        series = load_universe(syms, n_bars=n_bars, asset_class=asset_class)
        strategy = Strategy()
        # KOSPI 일봉 → 짧은 history_window
        hw = 100 if asset_class == "kospi" else 500
        result = run_backtest(strategy, series, history_window=hw)
    finally:
        _restore_params(saved_params)
        _st.ACTIVE_SYMBOLS = saved_syms
        _st.SYMBOL_WEIGHTS = saved_weights
        AUTORESEARCH_CYCLE_DURATION.labels(asset_class=asset_class).observe(time.time() - cycle_start)

    # 점수 비교 + ledger 기록
    new_score = result.score
    champ_score = champ.get("score", -999)
    keeps = new_score > champ_score
    branch = f"exp{int(time.time()) % 100_000}"

    full_params = dict(champ.get("params", {}))
    full_params.update(proposal)

    entry = record_experiment(
        branch=branch,
        status="kept" if keeps else "discarded",
        score=new_score,
        sharpe=result.sharpe,
        max_drawdown_pct=result.max_drawdown_pct,
        num_trades=result.num_trades,
        params=full_params,
        rationale=rationale,
        parent_branch=champ.get("branch"),
        asset_class=asset_class,
    )

    if keeps:
        update_champion(entry, asset_class=asset_class)
        AUTORESEARCH_CHAMPION_SCORE.labels(asset_class=asset_class).set(new_score)

    AUTORESEARCH_CYCLES_TOTAL.labels(
        asset_class=asset_class,
        result="kept" if keeps else "discarded",
    ).inc()

    return {
        "branch": branch,
        "keeps": keeps,
        "score": new_score,
        "champion_score": champ_score,
        "grade": grade(new_score),
        "proposal": proposal,
        "rationale": rationale,
        "result": {
            "sharpe": round(result.sharpe, 3),
            "total_return_pct": round(result.total_return_pct, 2),
            "max_drawdown_pct": round(result.max_drawdown_pct, 3),
            "num_trades": result.num_trades,
        },
        "tokens_used": tokens_used,
    }
