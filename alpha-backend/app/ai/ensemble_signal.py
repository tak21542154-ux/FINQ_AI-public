"""
6시그널 앙상블 매매 엔진 (AI_TRADING_SPEC 구현)

6개 기술 지표 다수결로 매수/매도 시그널 결정:
  1. 모멘텀 (장기)
  2. 단기 모멘텀
  3. EMA 크로스
  4. RSI(8)
  5. MACD
  6. 볼린저 밴드 압축 (BB Squeeze)

서버사이드 실행 — 고객 PC에 설치 불필요
"""

from __future__ import annotations

import math
import logging
from dataclasses import dataclass, field
from enum import Enum
from typing import List, Optional, Tuple

logger = logging.getLogger(__name__)


# ── 시그널 방향 ────────────────────────────────────────────────────────────────

class SignalVote(str, Enum):
    BUY = "buy"
    SELL = "sell"
    NEUTRAL = "neutral"


@dataclass
class IndividualSignal:
    """개별 지표 시그널"""
    name: str
    vote: SignalVote
    strength: float        # 0.0 ~ 1.0
    reason: str


@dataclass
class EnsembleResult:
    """앙상블 최종 결과"""
    final_vote: SignalVote
    buy_votes: int
    sell_votes: int
    neutral_votes: int
    #: ★이름이 «신뢰도» 로 읽히지만 재는 것은 «동의율» 이다★
    #: `buy_votes / len(signals)` — 여섯 신호 중 같은 편에 선 비율.
    #: 「이 판단이 맞을 확률」이 아니다. 사람이 읽는 문장에서는 «동의율» 이라
    #: 부른다(`summary`). 칸 이름은 API 호환 때문에 그대로 둔다.
    confidence: float      # 동의율 (0.0 ~ 1.0)
    signals: List[IndividualSignal] = field(default_factory=list)
    summary: str = ""

    @property
    def is_buy(self) -> bool:
        return self.final_vote == SignalVote.BUY

    @property
    def is_sell(self) -> bool:
        return self.final_vote == SignalVote.SELL


# ── 개별 지표 계산 유틸 ────────────────────────────────────────────────────────

def _sma(prices: List[float], period: int) -> Optional[float]:
    if len(prices) < period:
        return None
    return sum(prices[-period:]) / period


def _ema(prices: List[float], period: int) -> Optional[float]:
    if len(prices) < period:
        return None
    k = 2 / (period + 1)
    ema_val = sum(prices[:period]) / period
    for price in prices[period:]:
        ema_val = price * k + ema_val * (1 - k)
    return ema_val


def _rsi(prices: List[float], period: int = 8) -> Optional[float]:
    """RSI 계산 (기본 period=8, AI_TRADING_SPEC)"""
    if len(prices) < period + 1:
        return None
    deltas = [prices[i] - prices[i - 1] for i in range(1, len(prices))]
    recent = deltas[-(period):]
    gains = [d for d in recent if d > 0]
    losses = [abs(d) for d in recent if d < 0]
    avg_gain = sum(gains) / period if gains else 0.0
    avg_loss = sum(losses) / period if losses else 0.0
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return round(100 - (100 / (1 + rs)), 2)


def _macd(
    prices: List[float],
    fast: int = 12,
    slow: int = 26,
    signal: int = 9,
) -> Optional[Tuple[float, float]]:
    """MACD 라인 & 시그널 라인 (최신값만)"""
    if len(prices) < slow + signal:
        return None

    def ema_series(p: List[float], n: int) -> List[float]:
        k = 2 / (n + 1)
        result = [sum(p[:n]) / n]
        for x in p[n:]:
            result.append(x * k + result[-1] * (1 - k))
        return result

    ema_f = ema_series(prices, fast)
    ema_s = ema_series(prices, slow)
    # ema_s 가 기준 — 인덱스 맞추기
    offset = slow - fast
    macd_line = [ema_f[i + offset] - ema_s[i] for i in range(len(ema_s))]

    if len(macd_line) < signal:
        return None

    sig_line = ema_series(macd_line, signal)
    return macd_line[-1], sig_line[-1]


def _bollinger(
    prices: List[float],
    period: int = 20,
    num_std: float = 2.0,
) -> Optional[dict]:
    """볼린저 밴드 최신값"""
    if len(prices) < period:
        return None
    window = prices[-period:]
    mid = sum(window) / period
    variance = sum((p - mid) ** 2 for p in window) / period
    std = math.sqrt(variance)
    bandwidth = (2 * num_std * std) / mid if mid else 0  # 밴드폭 비율
    return {
        "upper": mid + num_std * std,
        "middle": mid,
        "lower": mid - num_std * std,
        "bandwidth": bandwidth,
        "price": prices[-1],
    }


# ── 6개 시그널 평가 ────────────────────────────────────────────────────────────

class EnsembleSignalEngine:
    """
    6시그널 앙상블 엔진

    사용법:
        engine = EnsembleSignalEngine()
        result = engine.evaluate(prices)
        if result.is_buy and result.confidence >= 0.6:
            execute_buy()
    """

    # 기본 파라미터 (최적화 가능)
    DEFAULT_CONFIG = {
        "momentum_period": 20,          # 장기 모멘텀 기간
        "short_momentum_period": 5,     # 단기 모멘텀 기간
        "ema_fast": 5,                  # EMA 크로스 단기
        "ema_slow": 20,                 # EMA 크로스 장기
        "rsi_period": 8,                # RSI 기간 (AI_TRADING_SPEC 기준)
        "rsi_oversold": 30,             # RSI 과매도 기준
        "rsi_overbought": 70,           # RSI 과매수 기준
        "macd_fast": 12,
        "macd_slow": 26,
        "macd_signal": 9,
        "bb_period": 20,                # 볼린저 밴드 기간
        "bb_squeeze_threshold": 0.03,   # BB 압축 임계값 (밴드폭 비율)
        "min_buy_votes": 4,             # 매수 최소 동의 수 (6개 중)
        "min_sell_votes": 4,            # 매도 최소 동의 수
    }

    def __init__(self, config: Optional[dict] = None):
        self.config = {**self.DEFAULT_CONFIG, **(config or {})}

    # ── 1. 장기 모멘텀 ─────────────────────────────────────────────────────────

    def _signal_momentum(self, prices: List[float]) -> IndividualSignal:
        period = self.config["momentum_period"]
        if len(prices) < period + 1:
            return IndividualSignal("모멘텀(장기)", SignalVote.NEUTRAL, 0.0, "데이터 부족")

        current = prices[-1]
        past = prices[-period - 1]
        mom = (current - past) / past * 100

        if mom > 2.0:
            strength = min(mom / 10.0, 1.0)
            return IndividualSignal("모멘텀(장기)", SignalVote.BUY, strength,
                                    f"장기 모멘텀 +{mom:.1f}% (강세)")
        elif mom < -2.0:
            strength = min(abs(mom) / 10.0, 1.0)
            return IndividualSignal("모멘텀(장기)", SignalVote.SELL, strength,
                                    f"장기 모멘텀 {mom:.1f}% (약세)")
        else:
            return IndividualSignal("모멘텀(장기)", SignalVote.NEUTRAL, 0.0,
                                    f"장기 모멘텀 {mom:.1f}% (중립)")

    # ── 2. 단기 모멘텀 ─────────────────────────────────────────────────────────

    def _signal_short_momentum(self, prices: List[float]) -> IndividualSignal:
        period = self.config["short_momentum_period"]
        if len(prices) < period + 1:
            return IndividualSignal("모멘텀(단기)", SignalVote.NEUTRAL, 0.0, "데이터 부족")

        current = prices[-1]
        past = prices[-period - 1]
        mom = (current - past) / past * 100

        if mom > 1.0:
            strength = min(mom / 5.0, 1.0)
            return IndividualSignal("모멘텀(단기)", SignalVote.BUY, strength,
                                    f"단기 모멘텀 +{mom:.1f}%")
        elif mom < -1.0:
            strength = min(abs(mom) / 5.0, 1.0)
            return IndividualSignal("모멘텀(단기)", SignalVote.SELL, strength,
                                    f"단기 모멘텀 {mom:.1f}%")
        else:
            return IndividualSignal("모멘텀(단기)", SignalVote.NEUTRAL, 0.0,
                                    f"단기 모멘텀 {mom:.1f}% (중립)")

    # ── 3. EMA 크로스 ──────────────────────────────────────────────────────────

    def _signal_ema_cross(self, prices: List[float]) -> IndividualSignal:
        fast_p = self.config["ema_fast"]
        slow_p = self.config["ema_slow"]

        if len(prices) < slow_p + 1:
            return IndividualSignal("EMA크로스", SignalVote.NEUTRAL, 0.0, "데이터 부족")

        ema_fast_curr = _ema(prices, fast_p)
        ema_slow_curr = _ema(prices, slow_p)
        ema_fast_prev = _ema(prices[:-1], fast_p)
        ema_slow_prev = _ema(prices[:-1], slow_p)

        if None in (ema_fast_curr, ema_slow_curr, ema_fast_prev, ema_slow_prev):
            return IndividualSignal("EMA크로스", SignalVote.NEUTRAL, 0.0, "계산 불가")

        if ema_fast_prev <= ema_slow_prev and ema_fast_curr > ema_slow_curr:
            gap = (ema_fast_curr - ema_slow_curr) / ema_slow_curr
            return IndividualSignal("EMA크로스", SignalVote.BUY, min(gap * 50, 1.0),
                                    f"골든크로스: EMA{fast_p}({ema_fast_curr:.0f}) > EMA{slow_p}({ema_slow_curr:.0f})")

        if ema_fast_prev >= ema_slow_prev and ema_fast_curr < ema_slow_curr:
            gap = (ema_slow_curr - ema_fast_curr) / ema_slow_curr
            return IndividualSignal("EMA크로스", SignalVote.SELL, min(gap * 50, 1.0),
                                    f"데드크로스: EMA{fast_p}({ema_fast_curr:.0f}) < EMA{slow_p}({ema_slow_curr:.0f})")

        # 크로스 없음 — 현재 포지션으로 약한 시그널
        if ema_fast_curr > ema_slow_curr:
            return IndividualSignal("EMA크로스", SignalVote.BUY, 0.3,
                                    f"EMA 단기 > 장기 (상승 추세 유지)")
        else:
            return IndividualSignal("EMA크로스", SignalVote.SELL, 0.3,
                                    f"EMA 단기 < 장기 (하락 추세 유지)")

    # ── 4. RSI(8) ──────────────────────────────────────────────────────────────

    def _signal_rsi(self, prices: List[float]) -> IndividualSignal:
        period = self.config["rsi_period"]
        oversold = self.config["rsi_oversold"]
        overbought = self.config["rsi_overbought"]

        rsi_val = _rsi(prices, period)
        if rsi_val is None:
            return IndividualSignal(f"RSI({period})", SignalVote.NEUTRAL, 0.0, "데이터 부족")

        if rsi_val <= oversold:
            strength = (oversold - rsi_val) / oversold
            return IndividualSignal(f"RSI({period})", SignalVote.BUY, min(strength, 1.0),
                                    f"RSI 과매도: {rsi_val:.1f} ≤ {oversold}")
        elif rsi_val >= overbought:
            strength = (rsi_val - overbought) / (100 - overbought)
            return IndividualSignal(f"RSI({period})", SignalVote.SELL, min(strength, 1.0),
                                    f"RSI 과매수: {rsi_val:.1f} ≥ {overbought}")
        else:
            # 중립 구간 — 방향성으로 약한 시그널
            if rsi_val < 50:
                return IndividualSignal(f"RSI({period})", SignalVote.BUY, 0.2,
                                        f"RSI {rsi_val:.1f} (중립 하단)")
            else:
                return IndividualSignal(f"RSI({period})", SignalVote.SELL, 0.2,
                                        f"RSI {rsi_val:.1f} (중립 상단)")

    # ── 5. MACD ────────────────────────────────────────────────────────────────

    def _signal_macd(self, prices: List[float]) -> IndividualSignal:
        result = _macd(
            prices,
            fast=self.config["macd_fast"],
            slow=self.config["macd_slow"],
            signal=self.config["macd_signal"],
        )
        if result is None:
            return IndividualSignal("MACD", SignalVote.NEUTRAL, 0.0, "데이터 부족")

        macd_val, signal_val = result
        histogram = macd_val - signal_val

        if histogram > 0 and macd_val > 0:
            strength = min(abs(histogram) / max(abs(macd_val), 1) * 5, 1.0)
            return IndividualSignal("MACD", SignalVote.BUY, strength,
                                    f"MACD 히스토그램 양수: {histogram:.2f}")
        elif histogram < 0 and macd_val < 0:
            strength = min(abs(histogram) / max(abs(macd_val), 1) * 5, 1.0)
            return IndividualSignal("MACD", SignalVote.SELL, strength,
                                    f"MACD 히스토그램 음수: {histogram:.2f}")
        elif histogram > 0:
            return IndividualSignal("MACD", SignalVote.BUY, 0.4,
                                    f"MACD 히스토그램 양수 (약): {histogram:.2f}")
        else:
            return IndividualSignal("MACD", SignalVote.SELL, 0.4,
                                    f"MACD 히스토그램 음수 (약): {histogram:.2f}")

    # ── 6. 볼린저 밴드 압축 (BB Squeeze) ──────────────────────────────────────

    def _signal_bb_squeeze(self, prices: List[float]) -> IndividualSignal:
        bb = _bollinger(prices, self.config["bb_period"])
        if bb is None:
            return IndividualSignal("BB압축", SignalVote.NEUTRAL, 0.0, "데이터 부족")

        price = bb["price"]
        bw = bb["bandwidth"]
        squeeze_threshold = self.config["bb_squeeze_threshold"]
        is_squeeze = bw < squeeze_threshold

        if is_squeeze:
            # BB 압축 = 방향 돌파 임박 — 가격 위치로 방향 판단
            mid = bb["middle"]
            if price > mid:
                return IndividualSignal("BB압축", SignalVote.BUY, 0.7,
                                        f"BB 압축({bw:.3f}) + 가격 밴드 상단 → 상향 돌파 기대")
            else:
                return IndividualSignal("BB압축", SignalVote.SELL, 0.7,
                                        f"BB 압축({bw:.3f}) + 가격 밴드 하단 → 하향 돌파 기대")
        else:
            # 밴드 확장 구간 — 현재 위치로 판단
            if price >= bb["upper"]:
                return IndividualSignal("BB압축", SignalVote.SELL, 0.6,
                                        f"가격({price:.0f}) ≥ 상단밴드({bb['upper']:.0f}) → 과열")
            elif price <= bb["lower"]:
                return IndividualSignal("BB압축", SignalVote.BUY, 0.6,
                                        f"가격({price:.0f}) ≤ 하단밴드({bb['lower']:.0f}) → 과매도")
            else:
                return IndividualSignal("BB압축", SignalVote.NEUTRAL, 0.0,
                                        f"BB 정상 범위 (밴드폭 {bw:.3f})")

    # ── 앙상블 집계 ────────────────────────────────────────────────────────────

    def evaluate(
        self,
        prices: List[float],
        config_override: Optional[dict] = None,
    ) -> EnsembleResult:
        """
        6개 지표 평가 → 다수결 앙상블 결과 반환

        Args:
            prices: 종가 리스트 (오래된 순 → 최신)
            config_override: 파라미터 일시 덮어쓰기

        Returns:
            EnsembleResult (final_vote, confidence, signals 포함)
        """
        if config_override:
            original = self.config.copy()
            self.config.update(config_override)

        try:
            signals = [
                self._signal_momentum(prices),
                self._signal_short_momentum(prices),
                self._signal_ema_cross(prices),
                self._signal_rsi(prices),
                self._signal_macd(prices),
                self._signal_bb_squeeze(prices),
            ]

            buy_votes = sum(1 for s in signals if s.vote == SignalVote.BUY)
            sell_votes = sum(1 for s in signals if s.vote == SignalVote.SELL)
            neutral_votes = len(signals) - buy_votes - sell_votes

            min_buy = self.config["min_buy_votes"]
            min_sell = self.config["min_sell_votes"]

            if buy_votes >= min_buy and buy_votes > sell_votes:
                final = SignalVote.BUY
                confidence = buy_votes / len(signals)
            elif sell_votes >= min_sell and sell_votes > buy_votes:
                final = SignalVote.SELL
                confidence = sell_votes / len(signals)
            else:
                final = SignalVote.NEUTRAL
                confidence = neutral_votes / len(signals)

            # 요약 텍스트
            signal_names = [f"{s.name}:{s.vote.value}" for s in signals]
            summary = (
                f"[{final.value.upper()}] "
                f"매수:{buy_votes} 매도:{sell_votes} 중립:{neutral_votes} "
                # ★이 값은 «동의율» 이지 신뢰도가 아니다(2026-09-17)★
                #   `buy_votes / len(signals)` — 여섯 신호 중 몇이 같은 편에 섰나다.
                #   「신뢰도」라고 부르면 «이 판단이 맞을 확률» 로 읽힌다. 우리는 그것을
                #   재지 않는다 — 여섯이 다 같은 편이어도 여섯이 다 틀릴 수 있다(§178).
                #   데스크톱은 같은 이유로 지어낸 확신도를 이미 지웠다(`aiSignal.ts`).
                f"동의율:{confidence:.0%} | "
                + " / ".join(signal_names)
            )

            result = EnsembleResult(
                final_vote=final,
                buy_votes=buy_votes,
                sell_votes=sell_votes,
                neutral_votes=neutral_votes,
                confidence=confidence,
                signals=signals,
                summary=summary,
            )

            logger.info(f"[앙상블] {summary}")
            return result

        except Exception as e:
            logger.error(f"[앙상블] 평가 오류: {e}")
            return EnsembleResult(
                final_vote=SignalVote.NEUTRAL,
                buy_votes=0, sell_votes=0, neutral_votes=6,
                confidence=0.0,
                summary=f"오류: {e}",
            )

        finally:
            if config_override:
                self.config = original


# ── 싱글톤 ────────────────────────────────────────────────────────────────────

ensemble_engine = EnsembleSignalEngine()
