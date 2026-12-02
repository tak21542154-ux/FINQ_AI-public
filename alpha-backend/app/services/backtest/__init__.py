"""백테스트 서비스 패키지 — 온디맨드 성과 시뮬레이션(신규 DB 컬럼 없음).

engine.py 의 순수 함수는 외부 네트워크 없이 주입된 캔들만으로 동작한다.
"""
from app.services.backtest.engine import (  # noqa: F401
    BacktestError,
    DISCLAIMER,
    MIN_BARS,
    max_drawdown_pct,
    run_backtest,
)
