"""알파시스템 전략 라이브러리 v1 (2026-05-22)
================================================

한국 자본시장법 §6 (무인가 일임매매 금지) 준수 시스템트레이딩 전략 모음.

★ 법적 가드 ★
- 모든 전략은 ScheduledStrategy 와 동일한 모델로 **사용자 사전 동의** 후에만 실행.
- 봇이 임의 종목을 발굴하거나 추가 매매 ✗ — `evaluate()` 는 신호만 반환.
- 주문 실행 권한은 ScheduledStrategyEngine 또는 사용자 명시 호출이 가짐.

사용 방법:
    from app.strategies.library import get_strategy, list_strategies

    strat = get_strategy("volatility_breakout")
    signal = strat.evaluate(symbol="BTC/KRW", candles=df, params={"k": 0.5})
    if signal.action == "buy":
        ...   # ScheduledStrategy 엔진이 사용자 사전 동의 기반으로 주문

내장 전략 목록:
    - volatility_breakout : 래리 윌리엄스 변동성 돌파 (k=0.5)
    - rsi_bollinger      : RSI 과매도 + 볼린저 하단 진입
    - ma_crossover       : 이동평균 골든/데드 크로스
    - grid_trading       : 코인 그리드 매매 (CCXT)
    - dca                : Dollar Cost Averaging
    - pair_trading       : 페어 트레이딩 (KODEX 200 vs KODEX 인버스 등)

참조:
    - Larry Williams Volatility Breakout: https://www.quantifiedstrategies.com/larry-williams-volatility-strategy/
    - sharebook-kr/larry_simple: https://github.com/sharebook-kr/larry_simple
    - CCXT Grid Trading: https://github.com/jordantete/grid_trading_bot
    - Pairs Trading & Cointegration: https://blog.quantinsti.com/pairs-trading-basics/
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Protocol

# ── 공용 데이터 구조 ─────────────────────────────────────────────────────────


@dataclass
class Signal:
    """전략 평가 결과 신호. 주문 실행은 호출자(엔진)가 결정.

    Attributes:
        action: 'buy' | 'sell' | 'hold'
        price: 신호 발생 시점 기준 가격 (지정가 또는 참고 시장가)
        qty: 권장 수량 (0 이면 호출자가 자체 계산)
        reason: 사람이 읽을 수 있는 신호 근거 (로그/UI 표시용)
        confidence: 0.0 ~ 1.0 신호 강도 (0.5 = 약, 1.0 = 강)
        meta: 전략별 부가 정보 (백테스트 디버깅용)
    """
    action: str = "hold"
    price: float = 0.0
    qty: float = 0.0
    reason: str = ""
    confidence: float = 0.0
    meta: Dict[str, Any] = field(default_factory=dict)


@dataclass
class BacktestResult:
    """백테스트 실행 결과.

    Attributes:
        trades: 체결 내역 [{ts, side, price, qty, pnl}, ...]
        total_return_pct: 총 수익률 %
        win_rate: 승률 0.0 ~ 1.0
        max_drawdown_pct: 최대 낙폭 % (음수)
        sharpe: 샤프 비율 (간이 계산)
        trade_count: 거래 횟수
        final_equity: 최종 자본
    """
    trades: List[Dict[str, Any]] = field(default_factory=list)
    total_return_pct: float = 0.0
    win_rate: float = 0.0
    max_drawdown_pct: float = 0.0
    sharpe: float = 0.0
    trade_count: int = 0
    final_equity: float = 0.0
    initial_equity: float = 0.0


# ── 전략 프로토콜 ────────────────────────────────────────────────────────────


class StrategyProtocol(Protocol):
    """모든 전략 모듈이 만족해야 하는 인터페이스.

    각 전략은 module-level 함수 4가지 노출:
      - evaluate(symbol, candles, params) -> Signal     실시간 신호 평가
      - backtest(candles, params)         -> BacktestResult   백테스트
      - default_params()                  -> dict              기본 파라미터
      - meta()                            -> dict              전략 메타데이터
    """
    name: str
    requires_user_consent: bool

    def evaluate(self, symbol: str, candles: Any, params: Dict[str, Any]) -> Signal: ...
    def backtest(self, candles: Any, params: Dict[str, Any]) -> BacktestResult: ...
    def default_params(self) -> Dict[str, Any]: ...
    def meta(self) -> Dict[str, Any]: ...


# ── 레지스트리 ───────────────────────────────────────────────────────────────


_REGISTRY: Dict[str, "StrategyModule"] = {}


@dataclass
class StrategyModule:
    """전략 모듈 래퍼 — 함수 4개를 묶어서 보관."""
    name: str
    evaluate: Callable[..., Signal]
    backtest: Callable[..., BacktestResult]
    default_params: Callable[[], Dict[str, Any]]
    meta: Callable[[], Dict[str, Any]]
    requires_user_consent: bool = True


def register(
    name: str,
    *,
    evaluate: Callable[..., Signal],
    backtest: Callable[..., BacktestResult],
    default_params: Callable[[], Dict[str, Any]],
    meta: Callable[[], Dict[str, Any]],
    requires_user_consent: bool = True,
) -> None:
    """전략을 레지스트리에 등록. 동일 이름 재등록 시 덮어쓰기."""
    _REGISTRY[name] = StrategyModule(
        name=name,
        evaluate=evaluate,
        backtest=backtest,
        default_params=default_params,
        meta=meta,
        requires_user_consent=requires_user_consent,
    )


def get_strategy(name: str) -> StrategyModule:
    """이름으로 전략 모듈을 조회. 없으면 KeyError."""
    if name not in _REGISTRY:
        raise KeyError(
            f"전략 '{name}' 를 찾을 수 없음. 사용 가능: {list(_REGISTRY.keys())}"
        )
    return _REGISTRY[name]


def list_strategies() -> List[Dict[str, Any]]:
    """등록된 전체 전략 메타데이터 목록."""
    return [
        {
            "name": m.name,
            "requires_user_consent": m.requires_user_consent,
            **m.meta(),
        }
        for m in _REGISTRY.values()
    ]


def has_strategy(name: str) -> bool:
    return name in _REGISTRY


# ── 자동 등록 ─ submodule import 시 register() 호출 ─────────────────────────
# Why: from app.strategies.library import get_strategy 한 번에 모든 전략 사용 가능.

from . import (  # noqa: E402,F401
    volatility_breakout,
    rsi_bollinger,
    ma_crossover,
    grid_trading,
    dca,
    pair_trading,
    # v2 (2026-05-22) — 6개 추가
    donchian_channel,
    rsi_divergence,
    stochastic_oscillator,
    bollinger_squeeze,
    time_separated_dca,
    opening_range_breakout,
    # v3 (2026-10-06) — 1개 추가
    macd_trend_volume,
)


__all__ = [
    "Signal",
    "BacktestResult",
    "StrategyModule",
    "register",
    "get_strategy",
    "list_strategies",
    "has_strategy",
]
