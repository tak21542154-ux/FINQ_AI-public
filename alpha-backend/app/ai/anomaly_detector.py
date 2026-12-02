"""
AI 이상 감지 모듈

세 가지 이상 패턴 감지:
1. 거래량 급증 — 평균 대비 3배 이상
2. 가격 급변 — 최근 5봉 내 2% 이상 변동
3. 연관 종목 동반 움직임
"""

import logging
from dataclasses import dataclass, field
from typing import List, Dict, Any, Optional
from datetime import datetime

logger = logging.getLogger(__name__)

VOLUME_SURGE_THRESHOLD = 3.0   # 평균 대비 3배
PRICE_CHANGE_THRESHOLD = 2.0   # 5봉 내 2%
CORRELATION_MIN_STOCKS = 2     # 연관 종목 최소 동반 수
CORRELATION_MOVE_PCT = 1.5     # 연관 종목 최소 움직임 %


@dataclass
class AnomalyEvent:
    anomaly_type: str          # VOLUME_SURGE | PRICE_SPIKE | CORRELATED_MOVE
    stock_code: str
    severity: str              # LOW | MEDIUM | HIGH
    message: str
    details: Dict[str, Any] = field(default_factory=dict)
    detected_at: str = field(default_factory=lambda: datetime.now().isoformat())


class AnomalyDetector:
    """
    거래량·가격·연관 이상 감지기
    순수 Python 통계 기반 — 외부 라이브러리 불필요
    """

    # ── 1. 거래량 급증 감지 ────────────────────────────────────────────────────

    def detect_volume_surge(
        self,
        stock_code: str,
        volumes: List[int],
        avg_window: int = 20,
    ) -> Optional[AnomalyEvent]:
        """
        Args:
            stock_code: 종목코드
            volumes: 최근 거래량 리스트 (오래된 순, 마지막이 최신)
            avg_window: 평균 계산 기간 (기본 20봉)
        """
        if len(volumes) < avg_window + 1:
            return None

        history = volumes[-(avg_window + 1):-1]
        current = volumes[-1]
        avg_volume = sum(history) / len(history)

        if avg_volume == 0:
            return None

        ratio = current / avg_volume

        if ratio >= VOLUME_SURGE_THRESHOLD:
            severity = "HIGH" if ratio >= 5.0 else "MEDIUM"
            return AnomalyEvent(
                anomaly_type="VOLUME_SURGE",
                stock_code=stock_code,
                severity=severity,
                message=f"{stock_code} 거래량 급증 — 평균 대비 {ratio:.1f}배",
                details={
                    "current_volume": current,
                    "avg_volume": round(avg_volume),
                    "ratio": round(ratio, 2),
                    "threshold": VOLUME_SURGE_THRESHOLD,
                },
            )
        return None

    # ── 2. 가격 급변 감지 ────────────────────────────────────────────────────

    def detect_price_spike(
        self,
        stock_code: str,
        prices: List[float],
        window: int = 5,
        threshold_pct: float = PRICE_CHANGE_THRESHOLD,
    ) -> Optional[AnomalyEvent]:
        """
        Args:
            stock_code: 종목코드
            prices: 가격 리스트 (마지막이 최신)
            window: 감지 봉 수 (기본 5봉 = 5분봉 기준 5분)
            threshold_pct: 변동 임계값 (기본 2%)
        """
        if len(prices) < window + 1:
            return None

        recent = prices[-(window + 1):]
        base_price = recent[0]
        current_price = recent[-1]

        if base_price == 0:
            return None

        change_pct = abs((current_price - base_price) / base_price * 100)

        if change_pct >= threshold_pct:
            direction = "급등" if current_price > base_price else "급락"
            signed_pct = (current_price - base_price) / base_price * 100
            severity = "HIGH" if change_pct >= 5.0 else "MEDIUM"
            return AnomalyEvent(
                anomaly_type="PRICE_SPIKE",
                stock_code=stock_code,
                severity=severity,
                message=f"{stock_code} 가격 {direction} — {window}봉 내 {signed_pct:+.2f}%",
                details={
                    "base_price": base_price,
                    "current_price": current_price,
                    "change_pct": round(signed_pct, 2),
                    "window_bars": window,
                    "threshold_pct": threshold_pct,
                },
            )
        return None

    # ── 3. 연관 종목 동반 움직임 감지 ────────────────────────────────────────

    def detect_correlated_move(
        self,
        target_code: str,
        target_prices: List[float],
        peer_stocks: List[Dict[str, Any]],
        window: int = 3,
        move_pct: float = CORRELATION_MOVE_PCT,
        min_peers: int = CORRELATION_MIN_STOCKS,
    ) -> Optional[AnomalyEvent]:
        """
        Args:
            target_code: 감지 대상 종목코드
            target_prices: 대상 종목 가격 리스트
            peer_stocks: [{"code": "005935", "prices": [...]}, ...]
            window: 비교 봉 수
            move_pct: 동반 움직임 최소 %
            min_peers: 최소 동반 종목 수
        """
        if len(target_prices) < window + 1:
            return None

        # 대상 종목 방향 파악
        target_change = (target_prices[-1] - target_prices[-(window + 1)]) / target_prices[-(window + 1)] * 100
        if abs(target_change) < move_pct:
            return None  # 대상 자체가 충분히 움직이지 않음

        target_direction = 1 if target_change > 0 else -1

        # 같은 방향으로 움직인 연관 종목 카운트
        correlated = []
        for peer in peer_stocks:
            p_prices = peer.get("prices", [])
            p_code = peer.get("code", "")
            if len(p_prices) < window + 1:
                continue
            p_change = (p_prices[-1] - p_prices[-(window + 1)]) / p_prices[-(window + 1)] * 100
            p_direction = 1 if p_change > 0 else -1

            if p_direction == target_direction and abs(p_change) >= move_pct:
                correlated.append({"code": p_code, "change_pct": round(p_change, 2)})

        if len(correlated) >= min_peers:
            direction_str = "동반 상승" if target_direction > 0 else "동반 하락"
            return AnomalyEvent(
                anomaly_type="CORRELATED_MOVE",
                stock_code=target_code,
                severity="MEDIUM",
                message=(
                    f"{target_code} 연관 종목 {direction_str} — "
                    f"{len(correlated)}개 종목 동반 ({', '.join(c['code'] for c in correlated)})"
                ),
                details={
                    "target_change_pct": round(target_change, 2),
                    "correlated_stocks": correlated,
                    "direction": "UP" if target_direction > 0 else "DOWN",
                    "window_bars": window,
                },
            )
        return None

    # ── 일괄 감지 ─────────────────────────────────────────────────────────────

    def detect_all(
        self,
        stock_code: str,
        prices: List[float],
        volumes: List[int],
        peer_stocks: Optional[List[Dict[str, Any]]] = None,
    ) -> List[Dict[str, Any]]:
        """
        한 종목에 대해 모든 이상 감지 실행

        Returns:
            감지된 AnomalyEvent 리스트 (dict 변환)
        """
        events: List[AnomalyEvent] = []

        # 거래량 급증
        ev = self.detect_volume_surge(stock_code, volumes)
        if ev:
            events.append(ev)

        # 가격 급변
        ev = self.detect_price_spike(stock_code, prices)
        if ev:
            events.append(ev)

        # 연관 종목 동반 움직임
        if peer_stocks:
            ev = self.detect_correlated_move(stock_code, prices, peer_stocks)
            if ev:
                events.append(ev)

        result = []
        for e in events:
            result.append({
                "anomaly_type": e.anomaly_type,
                "stock_code": e.stock_code,
                "severity": e.severity,
                "message": e.message,
                "details": e.details,
                "detected_at": e.detected_at,
            })
            logger.warning(f"[ANOMALY] {e.message}")

        return result

    def detect_batch(
        self,
        stocks: List[Dict[str, Any]],
        peer_lookup: Optional[Dict[str, List[Dict[str, Any]]]] = None,
    ) -> List[Dict[str, Any]]:
        """
        복수 종목 일괄 이상 감지

        Args:
            stocks: [{"code": "005930", "prices": [...], "volumes": [...]}, ...]
            peer_lookup: {"005930": [{"code": "000660", "prices": [...]}, ...], ...}
        """
        all_events = []
        for s in stocks:
            code = s.get("code", "")
            prices = s.get("prices", [])
            volumes = s.get("volumes", [])
            peers = (peer_lookup or {}).get(code)
            events = self.detect_all(code, prices, volumes, peers)
            all_events.extend(events)

        # HIGH 먼저 정렬
        severity_order = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}
        all_events.sort(key=lambda x: severity_order.get(x["severity"], 9))
        return all_events
