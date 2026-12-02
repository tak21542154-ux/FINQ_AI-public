"""서킷브레이커 — 휴장은 '고장'이 아니다.

★고친 문제★
    서킷브레이커는 주문이 연속 3회 최종 실패하면 전략을 `paused` 로 바꾼다.
    ★자동 재개가 없다★ — 고객이 직접 재개해야 한다(법적/안전 요건).

    그런데 엔진은 **휴장일을 알지 못한다.** 한국 증시는 연 15일 안팎의 공휴일이
    있고, `Venue.is_open()` 은 '평일이면 개장' 으로만 판단한다. 게다가 예약매매
    엔진은 주문 전에 장 시간을 확인하지도 않는다.

    그래서 공휴일에 진입 조건이 맞으면:
        주문 → 거부("장 시작 전") → 3회 반복 → **전략 영구 정지**
    고객은 장이 열린 뒤에도 자기 전략이 죽어 있는 것을 모른다.

    → 거부 사유가 '지금 장이 아니다' 이면 기록만 하고 카운터는 올리지 않는다.
      시간이 지나면 저절로 풀리는 환경 조건이기 때문이다.
"""

import pytest

from app.engine.scheduled_strategy_engine import _is_market_closed_reason


class TestMarketClosedDetection:
    @pytest.mark.parametrize(
        "reason",
        [
            "장 시작 전입니다",
            "장시작전 주문 불가",
            "정규장 시간이 아닙니다",
            "거래시간이 아닙니다",
            "매매 시간 외 주문입니다",
            "오늘은 휴장일입니다",
            "영업일이 아닙니다",
            "장 종료 후에는 주문할 수 없습니다",
            "Market closed",
            "order rejected: outside trading hours",
        ],
    )
    def test_environmental_rejections_are_recognized(self, reason):
        assert _is_market_closed_reason(reason) is True

    @pytest.mark.parametrize(
        "reason",
        [
            "주문가능금액이 부족합니다",
            "보유 수량이 부족합니다",
            "계좌 권한이 없습니다",
            "종목코드 오류",
            "일일 매수 한도 초과",
            "라이센스가 만료되었습니다",
            "API 키가 유효하지 않습니다",
            "호가단위 오류",
        ],
    )
    def test_real_failures_are_not_excused(self, reason):
        """★과소차단 방지★ 진짜 실패까지 봐주면 서킷브레이커가 무력해진다."""
        assert _is_market_closed_reason(reason) is False

    @pytest.mark.parametrize("reason", [None, "", "   "])
    def test_empty_reason_counts_as_failure(self, reason):
        """사유를 모르면 실패로 센다 — 애매할 때는 막는 쪽이 안전하다."""
        assert _is_market_closed_reason(reason) is False


class TestCircuitBreakerWiring:
    def test_counter_skips_environmental_reasons(self):
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng._apply_circuit_breaker)
        assert "_is_market_closed_reason" in src, (
            "휴장 사유가 서킷브레이커에서 걸러지지 않는다 — 공휴일에 전략이 영구 정지된다"
        )
        # 걸러내는 분기가 카운터 증가보다 **앞에** 있어야 한다
        i_guard = src.find("_is_market_closed_reason")
        i_inc = src.find("consecutive_failures = int(")
        assert i_guard < i_inc, "카운터를 올린 뒤에 걸러내면 의미가 없다"

    def test_reason_is_still_recorded(self):
        """카운트는 안 해도 **무슨 일이 있었는지는 남겨야** 한다(§178)."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng._apply_circuit_breaker)
        guard = src.split("_is_market_closed_reason", 1)[1][:700]
        assert "last_fail_reason" in guard, "사유가 기록되지 않는다"
        assert "_record_check" in guard, "화면에 '왜 안 샀는지' 가 안 보인다"

    def test_real_failures_still_trip_the_breaker(self):
        """★안전장치를 약화시키지 않았는지★ — 진짜 실패는 여전히 정지시킨다."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng._apply_circuit_breaker)
        assert "CB_MAX_CONSECUTIVE_FAILURES" in src
        assert 's.status = "paused"' in src

    def test_no_auto_resume(self):
        """자동 재개는 여전히 없어야 한다 — 원인 확인은 사람이 한다."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng._apply_circuit_breaker)
        assert "자동 재개 없음" in src
