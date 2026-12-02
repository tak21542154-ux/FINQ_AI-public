"""
AI 종목 추천 — 6시그널 앙상블 (Nunchi auto-researchtrading 패턴)

6가지 시그널의 4/6 다수결 → BUY / SELL / HOLD + 동의율(이긴 쪽 표 비율)
"""

import math
from typing import List, Dict, Any, Optional
from dataclasses import dataclass
import logging

logger = logging.getLogger(__name__)


@dataclass
class SignalResult:
    name: str
    bullish: bool
    value: float
    description: str


@dataclass
class RecommendResult:
    stock_code: str
    action: str          # BUY / SELL / HOLD
    #: ★재는 것은 «동의율» 이다 — 여섯 신호 중 이긴 쪽 표 비율★
    #: 「신뢰도」가 아니다. 여섯이 다 같은 편이어도 여섯이 다 틀릴 수 있다(§178).
    confidence: float    # 동의율 0.0 ~ 1.0
    vote_count: int      # 강세 시그널 수 (0~6)
    signals: List[Dict[str, Any]]
    reasoning: str


# ── 보조지표 계산 (indicators.py 의존 없이 독립 구현) ──────────────────────────

def _ema(prices: List[float], period: int) -> List[Optional[float]]:
    if len(prices) < period:
        return [None] * len(prices)
    k = 2.0 / (period + 1)
    result: List[Optional[float]] = [None] * (period - 1)
    result.append(sum(prices[:period]) / period)
    for p in prices[period:]:
        result.append(p * k + result[-1] * (1 - k))  # type: ignore[operator]
    return result


def _rsi(prices: List[float], period: int = 8) -> Optional[float]:
    """최신 RSI 값 하나만 반환"""
    if len(prices) < period + 1:
        return None
    gains, losses = [], []
    for i in range(1, len(prices)):
        diff = prices[i] - prices[i - 1]
        gains.append(max(diff, 0.0))
        losses.append(max(-diff, 0.0))

    avg_gain = sum(gains[:period]) / period
    avg_loss = sum(losses[:period]) / period
    for i in range(period, len(gains)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / period
        avg_loss = (avg_loss * (period - 1) + losses[i]) / period

    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return round(100 - (100 / (1 + rs)), 2)


def _macd_histogram(prices: List[float], fast: int = 14, slow: int = 23, signal: int = 9) -> Optional[float]:
    """최신 MACD 히스토그램 값만 반환"""
    if len(prices) < slow + signal:
        return None
    ema_fast = _ema(prices, fast)
    ema_slow = _ema(prices, slow)

    macd_line = []
    for f, s in zip(ema_fast, ema_slow):
        if f is not None and s is not None:
            macd_line.append(f - s)

    if len(macd_line) < signal:
        return None

    sig_ema = _ema(macd_line, signal)
    last_sig = next((v for v in reversed(sig_ema) if v is not None), None)
    if last_sig is None:
        return None
    return round(macd_line[-1] - last_sig, 4)


def _bollinger_bandwidth(prices: List[float], period: int = 20) -> Optional[float]:
    """볼린저밴드 폭 (bandwidth) — 낮을수록 압축"""
    if len(prices) < period:
        return None
    window = prices[-period:]
    mid = sum(window) / period
    variance = sum((p - mid) ** 2 for p in window) / period
    std = math.sqrt(variance)
    if mid == 0:
        return None
    return round((2 * 2 * std) / mid, 4)  # (upper - lower) / middle


# ── 6시그널 계산 ───────────────────────────────────────────────────────────────

def _signal_momentum_12h(prices: List[float]) -> SignalResult:
    """12개 봉 모멘텀 (12시간 기준, 30분봉 24개 or 시간봉 12개)"""
    n = min(12, len(prices) - 1)
    if len(prices) < 2:
        return SignalResult("momentum_12h", False, 0.0, "데이터 부족")
    change = (prices[-1] - prices[-n - 1]) / prices[-n - 1] * 100
    bullish = change > 0
    return SignalResult(
        name="momentum_12h",
        bullish=bullish,
        value=round(change, 2),
        description=f"12봉 수익률 {change:+.2f}%",
    )


def _signal_momentum_6h(prices: List[float]) -> SignalResult:
    """6개 봉 단기 모멘텀"""
    n = min(6, len(prices) - 1)
    if len(prices) < 2:
        return SignalResult("momentum_6h", False, 0.0, "데이터 부족")
    change = (prices[-1] - prices[-n - 1]) / prices[-n - 1] * 100
    bullish = change > 0
    return SignalResult(
        name="momentum_6h",
        bullish=bullish,
        value=round(change, 2),
        description=f"6봉 수익률 {change:+.2f}%",
    )


def _signal_ema_crossover(prices: List[float]) -> SignalResult:
    """EMA(7) > EMA(26) 크로스오버"""
    ema7 = _ema(prices, 7)
    ema26 = _ema(prices, 26)
    last7 = next((v for v in reversed(ema7) if v is not None), None)
    last26 = next((v for v in reversed(ema26) if v is not None), None)
    if last7 is None or last26 is None:
        return SignalResult("ema_crossover", False, 0.0, "데이터 부족")
    diff = last7 - last26
    bullish = diff > 0
    return SignalResult(
        name="ema_crossover",
        bullish=bullish,
        value=round(diff, 2),
        description=f"EMA7({last7:.0f}) {'>' if bullish else '<'} EMA26({last26:.0f})",
    )


def _signal_rsi(prices: List[float]) -> SignalResult:
    """RSI(8) — 50 초과면 강세"""
    val = _rsi(prices, period=8)
    if val is None:
        return SignalResult("rsi_8", False, 0.0, "데이터 부족")
    bullish = val > 50
    return SignalResult(
        name="rsi_8",
        bullish=bullish,
        value=val,
        description=f"RSI(8)={val:.1f} ({'과매수권' if val > 70 else '과매도권' if val < 30 else '중립'})",
    )


def _signal_macd(prices: List[float]) -> SignalResult:
    """MACD(14,23,9) 히스토그램 양수면 강세"""
    val = _macd_histogram(prices, fast=14, slow=23, signal=9)
    if val is None:
        return SignalResult("macd_histogram", False, 0.0, "데이터 부족")
    bullish = val > 0
    return SignalResult(
        name="macd_histogram",
        bullish=bullish,
        value=val,
        description=f"MACD 히스토그램={val:+.4f}",
    )


def _signal_bb_compression(prices: List[float]) -> SignalResult:
    """볼린저밴드 압축 감지 — 밴드폭이 최근 최솟값에 근접하면 강세 (폭발 직전)"""
    if len(prices) < 40:
        return SignalResult("bb_compression", False, 0.0, "데이터 부족")

    bandwidths = []
    for i in range(20, len(prices) + 1):
        bw = _bollinger_bandwidth(prices[:i], period=20)
        if bw is not None:
            bandwidths.append(bw)

    if not bandwidths:
        return SignalResult("bb_compression", False, 0.0, "데이터 부족")

    current_bw = bandwidths[-1]
    min_bw = min(bandwidths[-20:]) if len(bandwidths) >= 20 else min(bandwidths)
    # 현재 밴드폭이 최근 최솟값의 120% 이내 → 압축 상태
    compressed = current_bw <= min_bw * 1.2
    return SignalResult(
        name="bb_compression",
        bullish=compressed,
        value=round(current_bw, 4),
        description=f"BB폭={current_bw:.4f} ({'압축 중' if compressed else '확장 중'})",
    )


# ── 메인 추천 클래스 ────────────────────────────────────────────────────────────

class AIStockRecommender:
    """
    6시그널 앙상블 종목 추천
    4/6 이상 강세 → BUY | 2/6 이하 → SELL | 나머지 → HOLD
    """

    BUY_THRESHOLD = 4
    SELL_THRESHOLD = 2

    def recommend(self, stock_code: str, price_history: List[float]) -> Dict[str, Any]:
        """
        Args:
            stock_code: 종목코드 (예: "005930")
            price_history: 종가 리스트 (오래된 순 → 최신)

        Returns:
            {
                "stock_code": str,
                "action": "BUY" | "SELL" | "HOLD",
                "confidence": float,  # 0.0 ~ 1.0
                "vote_count": int,
                "signals": [...],
                "reasoning": str,
            }
        """
        if len(price_history) < 2:
            return {
                "stock_code": stock_code,
                "action": "HOLD",
                "confidence": 0.0,
                "vote_count": 0,
                "signals": [],
                "reasoning": "데이터 부족 — 최소 2개 이상의 가격 데이터 필요",
            }

        signal_funcs = [
            _signal_momentum_12h,
            _signal_momentum_6h,
            _signal_ema_crossover,
            _signal_rsi,
            _signal_macd,
            _signal_bb_compression,
        ]

        results: List[SignalResult] = [fn(price_history) for fn in signal_funcs]
        vote_count = sum(1 for r in results if r.bullish)

        # ★세 갈래가 사실 «같은 식» 이다 — 다수 쪽이 몇 표인가(2026-09-17)★
        #   BUY 는 `vote/6`, SELL 은 `(6-vote)/6`, 둘 다 «이긴 쪽 비율» 이다.
        #   HOLD 만 `0.5` 를 손으로 박아 뒀는데, 그 값이 맞는 것은 지금 임계가
        #   BUY≥4·SELL≤2 라 HOLD 가 «정확히 3표» 일 때뿐이다. 누가 임계를 바꾸면
        #   (예: BUY≥5) HOLD 는 3표 또는 4표가 되고 0.5 는 **조용히 거짓**이 된다.
        #   같은 식 하나로 모아 그 어긋남을 없앤다 — 수는 지금과 한 자도 다르지 않다.
        agreement = round(max(vote_count, 6 - vote_count) / 6, 4)
        if vote_count >= self.BUY_THRESHOLD:
            action = "BUY"
        elif vote_count <= self.SELL_THRESHOLD:
            action = "SELL"
        else:
            action = "HOLD"
        confidence = agreement

        signals_detail = [
            {
                "name": r.name,
                "bullish": r.bullish,
                "value": r.value,
                "description": r.description,
                "icon": "✅" if r.bullish else "❌",
            }
            for r in results
        ]

        bullish_names = [r.name for r in results if r.bullish]
        bearish_names = [r.name for r in results if not r.bullish]
        reasoning = (
            f"강세 시그널 {vote_count}/6: {', '.join(bullish_names) or '없음'} | "
            f"약세 시그널: {', '.join(bearish_names) or '없음'}"
        )

        logger.debug(f"[{stock_code}] {action} {confidence:.0%} — {reasoning}")

        return {
            "stock_code": stock_code,
            "action": action,
            "confidence": confidence,
            "vote_count": vote_count,
            "signals": signals_detail,
            "reasoning": reasoning,
        }

    def recommend_batch(
        self, stocks: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """
        복수 종목 일괄 추천
        Args:
            stocks: [{"code": "005930", "prices": [...]}, ...]
        """
        results = []
        for s in stocks:
            r = self.recommend(s.get("code", ""), s.get("prices", []))
            results.append(r)
        # BUY 먼저, confidence 내림차순 정렬
        results.sort(key=lambda x: (x["action"] != "BUY", -x["confidence"]))
        return results
