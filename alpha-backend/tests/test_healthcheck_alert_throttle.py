"""CRITICAL 알림 쓰로틀링 회귀 고정 (§178 · 관제).

★결함 1 — 재시작 후 1시간 알림 실명★
    `last = _alert_last_sent.get(key, 0)` + `time.monotonic() - last < 3600`.
    `time.monotonic()` 은 **부팅 이후 경과 초**다. 프로세스가 뜬 지 1시간이
    안 됐으면 그 값 자체가 3600 미만이므로 **모든 최초 알림이 "쿨다운 중"으로
    판정돼 한 건도 나가지 않았다.** Render 는 배포·크래시마다 재시작하므로
    장애가 가장 잘 나는 재시작 직후 한 시간이 통째로 사각지대였다.
    (test_healthcheck_brokers.py 의 알림 테스트 7건이 이 때문에 실패하고 있었다 —
     테스트가 먼저 알려줬는데 "환경 탓"으로 넘겨져 있었다.)

★결함 2 — transient 영구 묵살★
    "Connection refused" 등을 발송 대상에서 아예 제외했다. 개발 PC 에선
    잡음이지만 운영에선 **증권사·거래소 연결이 끊겼다는 바로 그 신호**다.
    → 묵살 대신 긴 쿨다운(6시간). 첫 발생은 반드시 알린다.
"""

import pytest

from app.services import healthcheck as hc


@pytest.fixture(autouse=True)
def _clean_throttle_state():
    """모듈 전역 쓰로틀 상태를 테스트마다 초기화."""
    hc._alert_last_sent.clear()
    yield
    hc._alert_last_sent.clear()


class TestFirstAlertAlwaysSent:
    def test_first_occurrence_is_sent(self):
        assert hc._should_send_alert("키움증권", "타임아웃") is True

    def test_first_occurrence_sent_even_right_after_boot(self, monkeypatch):
        """★핵심★ 부팅 직후(monotonic 이 작을 때)에도 발송돼야 한다.

        과거 코드는 monotonic() 이 쿨다운(3600)보다 작은 동안 전부 묵살했다.
        """
        monkeypatch.setattr(hc.time, "monotonic", lambda: 5.0)  # 부팅 5초 후
        assert hc._should_send_alert("DB", "Connection pool exhausted") is True

    @pytest.mark.parametrize("uptime", [0.0, 1.0, 60.0, 1800.0, 3599.0])
    def test_sent_at_any_uptime(self, monkeypatch, uptime):
        monkeypatch.setattr(hc.time, "monotonic", lambda: uptime)
        hc._alert_last_sent.clear()
        assert hc._should_send_alert("C", "detail") is True, f"uptime={uptime}s 에서 묵살됨"

    def test_transient_first_occurrence_is_sent(self):
        """★핵심★ 연결 거부도 첫 건은 알려야 한다 — 운영에선 이게 진짜 장애다."""
        assert hc._should_send_alert("업비트", "Connection refused") is True


class TestRepeatIsThrottled:
    def test_second_identical_alert_is_throttled(self, monkeypatch):
        t = {"v": 10_000.0}
        monkeypatch.setattr(hc.time, "monotonic", lambda: t["v"])
        assert hc._should_send_alert("키움", "타임아웃") is True
        t["v"] += 60
        assert hc._should_send_alert("키움", "타임아웃") is False

    def test_resends_after_cooldown(self, monkeypatch):
        t = {"v": 10_000.0}
        monkeypatch.setattr(hc.time, "monotonic", lambda: t["v"])
        hc._should_send_alert("키움", "타임아웃")
        t["v"] += hc._ALERT_COOLDOWN_SEC + 1
        assert hc._should_send_alert("키움", "타임아웃") is True

    def test_transient_uses_longer_cooldown(self, monkeypatch):
        """transient 는 6시간 — 1시간 지났다고 다시 보내지 않는다."""
        t = {"v": 10_000.0}
        monkeypatch.setattr(hc.time, "monotonic", lambda: t["v"])
        hc._should_send_alert("업비트", "Connection refused")
        t["v"] += hc._ALERT_COOLDOWN_SEC + 1
        assert hc._should_send_alert("업비트", "Connection refused") is False
        t["v"] += hc._TRANSIENT_COOLDOWN_SEC
        assert hc._should_send_alert("업비트", "Connection refused") is True

    def test_different_components_are_independent(self, monkeypatch):
        monkeypatch.setattr(hc.time, "monotonic", lambda: 10_000.0)
        assert hc._should_send_alert("키움", "타임아웃") is True
        assert hc._should_send_alert("업비트", "타임아웃") is True

    def test_different_details_are_independent(self, monkeypatch):
        monkeypatch.setattr(hc.time, "monotonic", lambda: 10_000.0)
        assert hc._should_send_alert("키움", "타임아웃") is True
        assert hc._should_send_alert("키움", "인증 실패") is True


class TestTransientClassification:
    @pytest.mark.parametrize(
        "detail",
        ["Connection refused", "getaddrinfo failed", "[Errno -2] Name or service not known"],
    )
    def test_known_transient(self, detail):
        assert hc._is_transient(detail) is True

    def test_business_error_is_not_transient(self):
        assert hc._is_transient("주문 거부: 잔고 부족") is False
