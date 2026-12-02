"""AI Autoresearch — auto-researchtrading 패턴 이식.

외부 참조: /home/kai4989/.openclaw/workspace/alpha_system/external/auto-researchtrading/
기획: FINQ_AI/PLAN_AI_INTEGRATION_v9.2.md
"""
from app.ai.autoresearch.scorer import BacktestResult, compute_score, grade, HARD_FAIL
from app.ai.autoresearch.experiment_ledger import (
    record_experiment,
    list_experiments,
    get_champion,
    update_champion,
    seed_baseline,
)
from app.ai.autoresearch.autoresearch_loop import run_one_cycle, random_mutation, MUTABLE_PARAMS

__all__ = [
    "BacktestResult", "compute_score", "grade", "HARD_FAIL",
    "record_experiment", "list_experiments", "get_champion", "update_champion", "seed_baseline",
    "run_one_cycle", "random_mutation", "MUTABLE_PARAMS",
]
