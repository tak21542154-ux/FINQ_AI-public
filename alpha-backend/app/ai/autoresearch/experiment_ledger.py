"""실험 결과 영속화 — JSON 파일 기반 (DB 모델 도입 전 단계).

각 실험: 파라미터 + 점수 + LLM 변경 사유 + 타임스탬프.
챔피언 갱신 시 자산군별 파일(`champion_{asset_class}.json`)에 기록.

자산군별 챔피언 분리 — KOSPI 일봉 / Crypto 시봉은 점수 스케일이 달라
하나의 챔피언으로 비교 무의미. 자산군별로 독립 추적.
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Optional

LEDGER_DIR = Path(os.getenv("AUTORESEARCH_DIR", "/tmp/alpha_autoresearch"))
LEDGER_DIR.mkdir(parents=True, exist_ok=True)

LEDGER_FILE = LEDGER_DIR / "experiments.jsonl"
# Legacy 단일 파일 — 마이그레이션 호환용 (자산군 미지정 시 kospi 로 간주)
CHAMPION_FILE = LEDGER_DIR / "champion.json"


def _champion_file(asset_class: str) -> Path:
    return LEDGER_DIR / f"champion_{asset_class}.json"


def record_experiment(
    *,
    branch: str,
    status: str,
    score: float,
    sharpe: float,
    max_drawdown_pct: float,
    num_trades: int,
    params: dict,
    rationale: str = "",
    parent_branch: Optional[str] = None,
    asset_class: str = "kospi",
) -> dict:
    entry = {
        "branch": branch,
        "parent": parent_branch,
        "asset_class": asset_class,
        "status": status,                # proposed/running/kept/discarded
        "score": round(score, 4),
        "sharpe": round(sharpe, 4),
        "max_drawdown_pct": round(max_drawdown_pct, 3),
        "num_trades": num_trades,
        "params": params,
        "rationale": rationale,
        "timestamp": int(time.time()),
    }
    LEDGER_DIR.mkdir(parents=True, exist_ok=True)
    with LEDGER_FILE.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    return entry


def list_experiments(limit: int = 100, asset_class: Optional[str] = None) -> list[dict]:
    if not LEDGER_FILE.exists():
        return []
    lines = LEDGER_FILE.read_text(encoding="utf-8").splitlines()
    out = []
    for line in lines[-limit * 5:]:   # asset_class 필터링 대비 여유 로드
        try:
            entry = json.loads(line)
            if asset_class and entry.get("asset_class") != asset_class:
                continue
            out.append(entry)
        except Exception:
            pass
    return out[-limit:]


def get_champion(asset_class: str = "kospi") -> Optional[dict]:
    """자산군별 챔피언 — kospi 인 경우 legacy champion.json 도 fallback 으로 시도."""
    path = _champion_file(asset_class)
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            return None
    # KOSPI 만 legacy 호환 — crypto 는 별도 시드
    if asset_class == "kospi" and CHAMPION_FILE.exists():
        try:
            return json.loads(CHAMPION_FILE.read_text(encoding="utf-8"))
        except Exception:
            return None
    return None


def update_champion(entry: dict, asset_class: Optional[str] = None) -> dict:
    """현재 챔피언보다 점수가 높을 때만 갱신. 반환은 새 챔피언."""
    ac = asset_class or entry.get("asset_class", "kospi")
    current = get_champion(ac)
    if current is None or entry["score"] > current.get("score", -999):
        LEDGER_DIR.mkdir(parents=True, exist_ok=True)
        _champion_file(ac).write_text(json.dumps(entry, ensure_ascii=False, indent=2), encoding="utf-8")
        return entry
    return current


# 자산군별 베이스라인 시드 — KOSPI 는 보수적, Crypto 는 exp102 원본
_BASELINES = {
    "kospi": {
        "branch": "exp_kospi_seed",
        "score": 8.0,   # FDR 일봉 KOSPI 5종 600일 backtest 결과 ~Sharpe 8 수준
        "sharpe": 8.0,
        "max_drawdown_pct": 1.5,
        "num_trades": 900,
        "rationale": "KOSPI 5종(삼성/SK하이닉스/LG에솔/NAVER/카카오) 600일 backtest 기준 시드.",
    },
    "crypto": {
        "branch": "exp102",
        "score": 20.634,
        "sharpe": 20.634,
        "max_drawdown_pct": 0.3,
        "num_trades": 7605,
        "rationale": "auto-researchtrading exp102 baseline (Hyperliquid BTC/ETH/SOL 시봉).",
    },
}


def seed_baseline(asset_class: str = "kospi") -> dict:
    """챔피언 파일이 없을 때 자산군별 베이스라인을 시드."""
    path = _champion_file(asset_class)
    if path.exists():
        return get_champion(asset_class)
    # 한 번도 시드 안 했으면 legacy champion.json 도 체크
    if asset_class == "kospi" and CHAMPION_FILE.exists():
        return get_champion(asset_class)

    from app.ai.autoresearch.strategy_template import CHAMPION_PARAMS
    base = _BASELINES.get(asset_class, _BASELINES["kospi"])
    seeded = {
        "branch": base["branch"],
        "parent": None,
        "asset_class": asset_class,
        "status": "kept",
        "score": base["score"],
        "sharpe": base["sharpe"],
        "max_drawdown_pct": base["max_drawdown_pct"],
        "num_trades": base["num_trades"],
        "params": dict(CHAMPION_PARAMS),
        "rationale": base["rationale"],
        "timestamp": int(time.time()),
    }
    LEDGER_DIR.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(seeded, ensure_ascii=False, indent=2), encoding="utf-8")
    return seeded
