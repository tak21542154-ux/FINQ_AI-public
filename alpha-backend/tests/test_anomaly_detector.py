"""
AnomalyDetector 단위 테스트

커버리지:
- VolumeSurge (거래량 급증 감지) — 7개
- PriceSpike (가격 급변 감지) — 8개
- CorrelatedMove (연관 종목 동반 움직임 감지) — 7개
- DetectAll (일괄 감지) — 6개
- DetectBatch (복수 종목 배치 감지) — 6개
- AnomalyEvent (데이터 모델) — 3개

총 37개 테스트
"""

import pytest
from datetime import datetime
from unittest.mock import patch

from app.ai.anomaly_detector import (
    AnomalyDetector,
    AnomalyEvent,
    VOLUME_SURGE_THRESHOLD,
    PRICE_CHANGE_THRESHOLD,
    CORRELATION_MIN_STOCKS,
    CORRELATION_MOVE_PCT,
)


# ──────────────────────────────────────────────
# 헬퍼 팩토리
# ──────────────────────────────────────────────

def _flat_volumes(n: int, val: int = 100) -> list:
    """모두 동일한 거래량 리스트"""
    return [val] * n


def _flat_prices(n: int, val: float = 1000.0) -> list:
    """모두 동일한 가격 리스트"""
    return [val] * n


# ══════════════════════════════════════════════
# 1. AnomalyEvent 데이터 모델
# ══════════════════════════════════════════════

class TestAnomalyEvent:
    def test_default_fields(self):
        """detected_at 자동 생성 확인"""
        ev = AnomalyEvent(
            anomaly_type="VOLUME_SURGE",
            stock_code="005930",
            severity="HIGH",
            message="테스트",
        )
        assert ev.anomaly_type == "VOLUME_SURGE"
        assert ev.stock_code == "005930"
        assert ev.severity == "HIGH"
        assert ev.message == "테스트"
        assert ev.details == {}
        assert ev.detected_at  # ISO 형식 존재

    def test_details_populated(self):
        """details 필드 커스텀 값 저장 확인"""
        ev = AnomalyEvent(
            anomaly_type="PRICE_SPIKE",
            stock_code="000660",
            severity="MEDIUM",
            message="급등",
            details={"change_pct": 3.5},
        )
        assert ev.details["change_pct"] == 3.5

    def test_detected_at_iso_format(self):
        """detected_at 이 ISO 형식 문자열인지 확인"""
        ev = AnomalyEvent(
            anomaly_type="CORRELATED_MOVE",
            stock_code="035420",
            severity="LOW",
            message="연관",
        )
        # ISO 형식 파싱 가능 여부
        dt = datetime.fromisoformat(ev.detected_at)
        assert isinstance(dt, datetime)


# ══════════════════════════════════════════════
# 2. detect_volume_surge
# ══════════════════════════════════════════════

class TestDetectVolumeSurge:
    def setup_method(self):
        self.detector = AnomalyDetector()
        self.code = "005930"

    def test_no_surge_returns_none(self):
        """급증 없으면 None 반환"""
        vols = _flat_volumes(22, 100)
        result = self.detector.detect_volume_surge(self.code, vols)
        assert result is None

    def test_insufficient_data_returns_none(self):
        """데이터 부족 시 None 반환 (avg_window + 1 미만)"""
        vols = _flat_volumes(15, 100)  # avg_window=20 → 최소 21개 필요
        result = self.detector.detect_volume_surge(self.code, vols, avg_window=20)
        assert result is None

    def test_medium_surge_detected(self):
        """평균 3배 이상 → MEDIUM severity"""
        avg = 100
        vols = [avg] * 21
        vols[-1] = int(avg * VOLUME_SURGE_THRESHOLD)  # 정확히 3배
        result = self.detector.detect_volume_surge(self.code, vols)
        assert result is not None
        assert result.anomaly_type == "VOLUME_SURGE"
        assert result.stock_code == self.code
        assert result.severity in ("MEDIUM", "HIGH")

    def test_high_surge_detected(self):
        """평균 5배 이상 → HIGH severity"""
        avg = 100
        vols = [avg] * 21
        vols[-1] = avg * 6  # 6배
        result = self.detector.detect_volume_surge(self.code, vols)
        assert result is not None
        assert result.severity == "HIGH"

    def test_zero_avg_volume_returns_none(self):
        """평균 거래량 0 → 나누기 0 방지, None 반환"""
        vols = [0] * 22
        result = self.detector.detect_volume_surge(self.code, vols)
        assert result is None

    def test_details_contain_required_keys(self):
        """details 에 current_volume / avg_volume / ratio 포함"""
        avg = 100
        vols = [avg] * 21
        vols[-1] = avg * 4
        result = self.detector.detect_volume_surge(self.code, vols)
        assert result is not None
        assert "current_volume" in result.details
        assert "avg_volume" in result.details
        assert "ratio" in result.details

    def test_custom_avg_window(self):
        """avg_window 커스텀 지정"""
        avg = 200
        vols = [avg] * 6  # window=5 → 최소 6개 필요
        vols[-1] = avg * 4
        result = self.detector.detect_volume_surge(self.code, vols, avg_window=5)
        assert result is not None


# ══════════════════════════════════════════════
# 3. detect_price_spike
# ══════════════════════════════════════════════

class TestDetectPriceSpike:
    def setup_method(self):
        self.detector = AnomalyDetector()
        self.code = "000660"

    def test_no_spike_returns_none(self):
        """변동 없으면 None 반환"""
        prices = _flat_prices(7, 50000.0)
        result = self.detector.detect_price_spike(self.code, prices)
        assert result is None

    def test_insufficient_data_returns_none(self):
        """데이터 부족 → None"""
        prices = _flat_prices(4, 50000.0)  # window=5 → 최소 6개 필요
        result = self.detector.detect_price_spike(self.code, prices)
        assert result is None

    def test_upward_spike_detected(self):
        """급등 감지"""
        base = 50000.0
        prices = [base] * 6
        prices[-1] = base * 1.03  # 3% 급등
        result = self.detector.detect_price_spike(self.code, prices)
        assert result is not None
        assert result.anomaly_type == "PRICE_SPIKE"
        assert "급등" in result.message

    def test_downward_spike_detected(self):
        """급락 감지"""
        base = 50000.0
        prices = [base] * 6
        prices[-1] = base * 0.97  # 3% 급락
        result = self.detector.detect_price_spike(self.code, prices)
        assert result is not None
        assert "급락" in result.message

    def test_high_severity_on_large_move(self):
        """5% 이상 → HIGH severity"""
        base = 50000.0
        prices = [base] * 6
        prices[-1] = base * 1.06  # 6%
        result = self.detector.detect_price_spike(self.code, prices)
        assert result is not None
        assert result.severity == "HIGH"

    def test_medium_severity_on_moderate_move(self):
        """2~5% → MEDIUM severity"""
        base = 50000.0
        prices = [base] * 6
        prices[-1] = base * 1.03  # 3%
        result = self.detector.detect_price_spike(self.code, prices)
        assert result is not None
        assert result.severity == "MEDIUM"

    def test_zero_base_price_returns_none(self):
        """기준 가격 0 → 나누기 0 방지"""
        prices = [0.0] * 6
        result = self.detector.detect_price_spike(self.code, prices)
        assert result is None

    def test_custom_threshold(self):
        """임계값 커스텀 지정"""
        base = 10000.0
        prices = [base] * 6
        prices[-1] = base * 1.005  # 0.5% — 기본 2% 임계값 미달이지만 0.3% 커스텀이면 통과
        result = self.detector.detect_price_spike(self.code, prices, threshold_pct=0.3)
        assert result is not None


# ══════════════════════════════════════════════
# 4. detect_correlated_move
# ══════════════════════════════════════════════

class TestDetectCorrelatedMove:
    def setup_method(self):
        self.detector = AnomalyDetector()
        self.target = "005930"
        self.base = 70000.0

    def _make_prices(self, base, change_pct, n=4):
        """base에서 change_pct% 변동한 가격 리스트 생성"""
        prices = [base] * n
        prices[-1] = base * (1 + change_pct / 100)
        return prices

    def test_no_peers_returns_none(self):
        """peer_stocks 없으면 None 반환"""
        target_prices = self._make_prices(self.base, 2.0)
        result = self.detector.detect_correlated_move(
            self.target, target_prices, peer_stocks=[], window=3
        )
        assert result is None

    def test_target_insufficient_move_returns_none(self):
        """대상 종목 자체가 threshold 미만으로 움직이면 None"""
        target_prices = self._make_prices(self.base, 0.5)  # 0.5% — CORRELATION_MOVE_PCT(1.5%) 미달
        peers = [
            {"code": "000660", "prices": self._make_prices(50000.0, 2.0)},
            {"code": "035420", "prices": self._make_prices(80000.0, 2.0)},
        ]
        result = self.detector.detect_correlated_move(
            self.target, target_prices, peer_stocks=peers
        )
        assert result is None

    def test_correlated_up_move_detected(self):
        """연관 동반 상승 감지"""
        target_prices = self._make_prices(self.base, 2.0)
        peers = [
            {"code": "000660", "prices": self._make_prices(50000.0, 2.0)},
            {"code": "035420", "prices": self._make_prices(80000.0, 2.0)},
        ]
        result = self.detector.detect_correlated_move(
            self.target, target_prices, peer_stocks=peers, min_peers=2
        )
        assert result is not None
        assert result.anomaly_type == "CORRELATED_MOVE"
        assert "동반 상승" in result.message

    def test_correlated_down_move_detected(self):
        """연관 동반 하락 감지"""
        target_prices = self._make_prices(self.base, -2.0)
        peers = [
            {"code": "000660", "prices": self._make_prices(50000.0, -2.0)},
            {"code": "035420", "prices": self._make_prices(80000.0, -2.0)},
        ]
        result = self.detector.detect_correlated_move(
            self.target, target_prices, peer_stocks=peers, min_peers=2
        )
        assert result is not None
        assert "동반 하락" in result.message

    def test_not_enough_correlated_peers_returns_none(self):
        """연관 종목 수 min_peers 미달 → None"""
        target_prices = self._make_prices(self.base, 2.0)
        peers = [
            {"code": "000660", "prices": self._make_prices(50000.0, 2.0)},
        ]
        result = self.detector.detect_correlated_move(
            self.target, target_prices, peer_stocks=peers, min_peers=2
        )
        assert result is None

    def test_opposite_direction_peer_excluded(self):
        """반대 방향 종목은 연관으로 집계 안 됨"""
        target_prices = self._make_prices(self.base, 2.0)
        peers = [
            {"code": "000660", "prices": self._make_prices(50000.0, -2.0)},  # 반대 방향
            {"code": "035420", "prices": self._make_prices(80000.0, -2.0)},  # 반대 방향
        ]
        result = self.detector.detect_correlated_move(
            self.target, target_prices, peer_stocks=peers, min_peers=2
        )
        assert result is None

    def test_details_contain_correlated_stocks(self):
        """details.correlated_stocks 필드 존재 확인"""
        target_prices = self._make_prices(self.base, 2.0)
        peers = [
            {"code": "000660", "prices": self._make_prices(50000.0, 2.0)},
            {"code": "035420", "prices": self._make_prices(80000.0, 2.0)},
        ]
        result = self.detector.detect_correlated_move(
            self.target, target_prices, peer_stocks=peers, min_peers=2
        )
        assert result is not None
        assert "correlated_stocks" in result.details
        assert len(result.details["correlated_stocks"]) == 2


# ══════════════════════════════════════════════
# 5. detect_all
# ══════════════════════════════════════════════

class TestDetectAll:
    def setup_method(self):
        self.detector = AnomalyDetector()
        self.code = "005930"

    def test_no_anomaly_returns_empty(self):
        """이상 없으면 빈 리스트"""
        prices = _flat_prices(22, 70000.0)
        volumes = _flat_volumes(22, 100)
        result = self.detector.detect_all(self.code, prices, volumes)
        assert result == []

    def test_volume_surge_included(self):
        """거래량 급증만 있을 때 1개 이벤트"""
        prices = _flat_prices(22, 70000.0)
        volumes = _flat_volumes(22, 100)
        volumes[-1] = 600  # 6배
        result = self.detector.detect_all(self.code, prices, volumes)
        types = [e["anomaly_type"] for e in result]
        assert "VOLUME_SURGE" in types

    def test_price_spike_included(self):
        """가격 급변만 있을 때 1개 이벤트"""
        base = 70000.0
        prices = [base] * 22
        prices[-1] = base * 1.04  # 4%
        volumes = _flat_volumes(22, 100)
        result = self.detector.detect_all(self.code, prices, volumes)
        types = [e["anomaly_type"] for e in result]
        assert "PRICE_SPIKE" in types

    def test_multiple_anomalies_returned(self):
        """거래량 + 가격 동시 이상 → 2개 이벤트"""
        base = 70000.0
        prices = [base] * 22
        prices[-1] = base * 1.06  # 6% 급등
        volumes = _flat_volumes(22, 100)
        volumes[-1] = 700  # 7배
        result = self.detector.detect_all(self.code, prices, volumes)
        assert len(result) >= 2

    def test_result_is_dict_list(self):
        """반환 타입이 dict 리스트인지 확인"""
        prices = _flat_prices(22, 70000.0)
        volumes = _flat_volumes(22, 100)
        volumes[-1] = 600
        result = self.detector.detect_all(self.code, prices, volumes)
        for item in result:
            assert isinstance(item, dict)
            assert "anomaly_type" in item
            assert "stock_code" in item
            assert "severity" in item
            assert "message" in item

    def test_with_peers_adds_correlated_event(self):
        """peer_stocks 추가 시 CORRELATED_MOVE 감지"""
        base = 70000.0
        prices = [base] * 22
        prices[-1] = base * 1.03
        volumes = _flat_volumes(22, 100)
        peers = [
            {"code": "000660", "prices": [50000.0] * 3 + [50000.0 * 1.03]},
            {"code": "035420", "prices": [80000.0] * 3 + [80000.0 * 1.03]},
        ]
        result = self.detector.detect_all(self.code, prices, volumes, peer_stocks=peers)
        types = [e["anomaly_type"] for e in result]
        assert "CORRELATED_MOVE" in types


# ══════════════════════════════════════════════
# 6. detect_batch
# ══════════════════════════════════════════════

class TestDetectBatch:
    def setup_method(self):
        self.detector = AnomalyDetector()

    def test_empty_stocks_returns_empty(self):
        """종목 없으면 빈 리스트"""
        result = self.detector.detect_batch([])
        assert result == []

    def test_single_stock_no_anomaly(self):
        """이상 없는 종목 1개 → 빈 리스트"""
        stocks = [
            {
                "code": "005930",
                "prices": _flat_prices(22, 70000.0),
                "volumes": _flat_volumes(22, 100),
            }
        ]
        result = self.detector.detect_batch(stocks)
        assert result == []

    def test_multiple_stocks_anomalies_collected(self):
        """복수 종목 이상 수집"""
        base = 70000.0
        stocks = [
            {
                "code": "005930",
                "prices": _flat_prices(22, base) + [base * 1.06],
                "volumes": _flat_volumes(22, 100),
            },
            {
                "code": "000660",
                "prices": _flat_prices(22, 50000.0),
                "volumes": _flat_volumes(21, 100) + [700],
            },
        ]
        result = self.detector.detect_batch(stocks)
        codes = {e["stock_code"] for e in result}
        assert len(codes) >= 1  # 최소 1개 종목에서 이상 감지

    def test_high_severity_sorted_first(self):
        """HIGH severity 가 결과 최상단에 위치"""
        base = 70000.0
        # 종목 1: 가격 6% 급등 → HIGH
        p1 = [base] * 22
        p1[-1] = base * 1.07
        # 종목 2: 가격 3% 급등 → MEDIUM
        p2 = [base] * 22
        p2[-1] = base * 1.03
        stocks = [
            {"code": "005930", "prices": p2, "volumes": _flat_volumes(22, 100)},
            {"code": "000660", "prices": p1, "volumes": _flat_volumes(22, 100)},
        ]
        result = self.detector.detect_batch(stocks)
        if len(result) >= 2:
            severity_order = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}
            orders = [severity_order[e["severity"]] for e in result]
            assert orders == sorted(orders)

    def test_peer_lookup_applied(self):
        """peer_lookup 적용 시 CORRELATED_MOVE 감지"""
        base = 70000.0
        prices = [base] * 3 + [base * 1.03]
        stocks = [
            {
                "code": "005930",
                "prices": prices,
                "volumes": _flat_volumes(4, 100),
            }
        ]
        peer_lookup = {
            "005930": [
                {"code": "000660", "prices": [50000.0] * 3 + [50000.0 * 1.03]},
                {"code": "035420", "prices": [80000.0] * 3 + [80000.0 * 1.03]},
            ]
        }
        result = self.detector.detect_batch(stocks, peer_lookup=peer_lookup)
        types = [e["anomaly_type"] for e in result]
        assert "CORRELATED_MOVE" in types

    def test_result_dict_keys_complete(self):
        """배치 결과 dict 에 모든 필수 키 존재"""
        base = 70000.0
        p = [base] * 22
        p[-1] = base * 1.06
        stocks = [{"code": "005930", "prices": p, "volumes": _flat_volumes(22, 100)}]
        result = self.detector.detect_batch(stocks)
        required_keys = {"anomaly_type", "stock_code", "severity", "message", "details", "detected_at"}
        for item in result:
            assert required_keys.issubset(item.keys())
