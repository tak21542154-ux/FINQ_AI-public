"""예약매매 진입값 대조 — `entry_value` 를 쓰지 않는 조건까지 값을 요구하던 문제.

★이 테스트가 고정하는 것★
  ① MACD 골든크로스·볼린저 하단·즉시(market) 는 `entry_value` 없이 등록된다.
     (모바일 등록 폼이 이 셋에는 입력칸을 내주지 않고 0 을 보낸다 —
      여태 등록이 100% 400 이었다.)
  ② 값을 쓰는 조건은 여전히 값을 요구한다(기존 동작 보존).
  ③ 엔진이 **조용히 다른 값으로 바꿔 쓰는** 범위는 등록에서 거절한다.
     RSI>100 은 항상 충족(즉시 매수), 장기 MA 5~120 밖은 엔진이 20 으로 대체.
"""
import pytest
from fastapi import HTTPException

from app.api.routes.scheduled_strategy import _entry_value_guard


class TestEntryValueGuard:
    @pytest.mark.parametrize("t", ["macd_cross_up", "bb_lower", "market"])
    def test_value_free_entries_pass_with_zero(self, t):
        _entry_value_guard(t, 0.0)          # 예외가 나면 실패

    @pytest.mark.parametrize("t", ["price_below", "price_above", "rsi_below", "ma_cross_up"])
    def test_value_using_entries_still_require_value(self, t):
        with pytest.raises(HTTPException) as e:
            _entry_value_guard(t, 0.0)
        assert e.value.status_code == 400

    def test_error_message_names_the_field(self):
        with pytest.raises(HTTPException) as e:
            _entry_value_guard("rsi_below", 0.0)
        assert "RSI" in str(e.value.detail)

    def test_rsi_over_100_rejected(self):
        # RSI 는 100 을 넘을 수 없다 — 150 이하는 항상 참이라 즉시 매수가 된다.
        with pytest.raises(HTTPException):
            _entry_value_guard("rsi_below", 150.0)
        _entry_value_guard("rsi_below", 100.0)
        _entry_value_guard("rsi_below", 30.0)

    def test_ma_period_out_of_engine_range_rejected(self):
        # 엔진 `_entry_met` 은 5~120 밖이면 조용히 20 을 쓴다.
        for bad in (3.0, 200.0):
            with pytest.raises(HTTPException):
                _entry_value_guard("ma_cross_up", bad)
        for ok in (5.0, 20.0, 120.0):
            _entry_value_guard("ma_cross_up", ok)

    def test_price_entries_unchanged(self):
        _entry_value_guard("price_below", 70000.0)
        _entry_value_guard("price_above", 0.0000012)   # 1원 미만 코인도 통과
