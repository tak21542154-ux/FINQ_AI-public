"""점검 기록 현재가 표기 — 국내 선물·옵션만 pt, 나머지는 종전 그대로.

★이 파일이 잡으려는 회귀★
① 국내 선물·옵션의 현재가에 단위가 없어 '원' 으로 읽히던 것(값을 25만분의 1 로
   잘못 말한다).
② 그것을 고치면서 **다른 자산군의 문장이 한 글자라도 바뀌는 것.**
③ 옵션 0.01pt 호가가 소수 2자리 반올림으로 0.00 이 되는 것.
"""
import math

import pytest

from app.engine.scheduled_check_price import check_note_price


class TestPointQuoted:
    """국내 선물·옵션 — pt 를 붙인다."""

    @pytest.mark.parametrize("ac", ["kr_futures", "kr_options"])
    def test_adds_pt_unit(self, ac):
        assert check_note_price(ac, 385.2) == "385.20pt"

    @pytest.mark.parametrize("ac", ["KR_FUTURES", " kr_options "])
    def test_asset_class_is_normalized(self, ac):
        assert check_note_price(ac, 385.2).endswith("pt")

    def test_thousands_separator_kept(self):
        # 코스피200 이 네 자리로 갈 일은 없지만 표기 규칙은 금액과 같다.
        assert check_note_price("kr_futures", 1234.5) == "1,234.50pt"

    def test_option_penny_tick_survives(self):
        # ★2자리 고정이면 0.01 이 '0.01' 로 남지만 0.0123 은 잘린다★
        assert check_note_price("kr_options", 0.01) == "0.01pt"
        assert check_note_price("kr_options", 0.0123) == "0.0123pt"

    def test_sub_one_keeps_at_least_two_decimals(self):
        assert check_note_price("kr_options", 0.5) == "0.50pt"

    def test_zero_is_not_dressed_up(self):
        # 값이 없는데 '있다' 처럼 보이게 하지 않는다(§178). 0 은 0 이다.
        assert check_note_price("kr_futures", 0.0) == "0.00pt"

    def test_non_finite_does_not_raise(self):
        # 시세가 NaN 으로 오는 회에도 점검 기록이 터지면 안 된다(기록은 매매를 막지 않는다).
        assert check_note_price("kr_futures", float("nan")).endswith("pt")


class TestOtherAssetClassesUnchanged:
    """★다른 자산군은 종전과 바이트까지 같다★ — 범위를 넓히지 않았다."""

    @pytest.mark.parametrize("ac", ["stock", "us_stock", "crypto", "spot", "futures", "", None])
    def test_identical_to_previous_format(self, ac):
        for px in (71900.0, 189.42, 0.0123, 1234567.891):
            assert check_note_price(ac, px) == f"{px:,.2f}"


class TestEngineUsesIt:
    """엔진이 실제로 이 한 벌을 쓰는지 — 사본을 만들면 여기서 깨진다."""

    def test_engine_imports_helper(self):
        from app.engine import scheduled_strategy_engine as eng

        assert eng.check_note_price is check_note_price

    def test_unsupported_note_still_names_the_asset(self):
        # 문구 자체는 종전 그대로다(이 조각은 단위만 붙였다).
        from app.api.routes.scheduled_strategy import LIVE_ORDER_UNSUPPORTED

        assert set(LIVE_ORDER_UNSUPPORTED) == {"kr_futures", "kr_options"}
        for note in LIVE_ORDER_UNSUPPORTED.values():
            assert "주문은 나가지 않습니다" in note
