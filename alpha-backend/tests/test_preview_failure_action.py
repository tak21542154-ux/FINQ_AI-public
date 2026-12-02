"""미리보기가 못 냈을 때 **다음 행동**을 말하는지 회귀 (2026-08-28).

수정 전 고객이 받던 문장은 사실뿐이었다 —
  "미리보기를 낼 수 없습니다 — 실제 일봉을 받지 못해 가격 조건을 판정할 수
   없습니다. (실일봉 실패: 차트 데이터를 가져오지 못했습니다.)"
종목코드를 고쳐야 하는지, 잠시 뒤 다시 눌러야 하는지, 아예 안 되는 자산군인지
알 수 없어 같은 버튼을 반복해 누르거나 멀쩡한 종목을 포기했다.

여기서 고정하는 계약 넷:
  ① 실측한 사유 **다섯 갈래 전부**가 다음 행동을 받는다(빈 문장이 없다).
  ② 갈래마다 **다른** 행동이다 — '기다려라' 와 '종목을 고쳐라' 가 섞이면
     안내가 없느니만 못하다.
  ③ 모르는 사유에는 **지어내지 않는다** — 빈 문자열이라 문장이 전과 같다.
  ④ 성공한 미리보기의 note 는 **한 글자도 안 바뀐다**.
"""

import asyncio

import pytest

from app.api.routes import scheduled_strategy as ss
from app.api.routes.scheduled_strategy import (
    ScheduledStrategyPreviewBody,
    preview_scheduled,
)
from app.engine.preview_failure_action import next_action

# ── 2026-08-28 전수 실측: 이 문자열들을 만드는 곳은 두 함수뿐이다 ──────────
#   `scheduled_strategy._preview_real_candles` 와 `paper_trading._chart_impl`.
UNSUPPORTED_CLASS = "kr_futures 자산군은 일봉 소스가 없습니다"
UNSUPPORTED_CHART = (
    "kr_futures 자산군은 일봉 차트를 제공하지 않습니다 "
    "(지원: kr_stock, us_stock)."
)
FETCH_EXC = "일봉 조회에 실패했습니다"
GLOBAL_ALL_FAIL = "차트 데이터를 가져오지 못했습니다 (거래소 공개 일봉에 모두 실패)."
UPBIT_FAIL = "차트 데이터를 가져오지 못했습니다 (업비트 공개 일봉 조회 실패)."
STOCK_FAIL = "차트 데이터를 가져오지 못했습니다."
TOO_FEW = "일봉이 2봉 미만입니다"

ALL_REASONS = [
    UNSUPPORTED_CLASS, UNSUPPORTED_CHART, FETCH_EXC,
    GLOBAL_ALL_FAIL, UPBIT_FAIL, STOCK_FAIL, TOO_FEW,
]


class TestEveryMeasuredReasonGetsAnAction:
    """① 실측한 사유 전부가 다음 행동을 받는다."""

    @pytest.mark.parametrize("reason", ALL_REASONS)
    def test_action_is_not_empty(self, reason):
        assert next_action(reason).strip(), f"사유에 다음 행동이 없다: {reason}"

    @pytest.mark.parametrize("reason", ALL_REASONS)
    def test_action_is_a_sentence_to_the_customer(self, reason):
        # 고객에게 나가는 문장이다 — 내부 식별자나 코드가 새면 안 된다.
        action = next_action(reason)
        assert "_" not in action and "None" not in action


class TestBranchesDoNotBlur:
    """② 갈래마다 다른 행동. 섞이면 안내가 없느니만 못하다."""

    def test_unsupported_asset_class_says_waiting_will_not_help(self):
        for reason in (UNSUPPORTED_CLASS, UNSUPPORTED_CHART):
            action = next_action(reason)
            assert "기다려도" in action
            assert "잠시 뒤" not in action  # 기다리라고 하면 안 된다

    def test_source_down_says_the_symbol_is_fine(self):
        # 업비트는 상장 목록 대조(`_crypto_market_guard`)를 이미 통과했고,
        # 글로벌은 '거래소 후보를 모두 돌고도 실패' 다 — 종목 문제가 아니다.
        for reason in (FETCH_EXC, GLOBAL_ALL_FAIL, UPBIT_FAIL):
            action = next_action(reason)
            assert "잠시 뒤" in action
            assert "종목코드가 맞는지" not in action  # 멀쩡한 코드를 의심시키지 않는다

    def test_no_history_does_not_tell_the_customer_to_wait_a_moment(self):
        action = next_action(TOO_FEW)
        assert "다른 종목" in action
        assert "잠시 뒤" not in action

    def test_stock_failure_names_both_causes_in_order(self):
        # ★억지로 한쪽으로 가르지 않는다(§178)★ 국내·해외 주식은 상장 목록
        # 대조가 없어 '없는 종목코드' 와 'FDR 다운' 이 같은 문자열로 온다.
        action = next_action(STOCK_FAIL)
        assert "종목코드가 맞는지" in action
        assert "잠시 뒤" in action
        assert action.index("종목코드가 맞는지") < action.index("잠시 뒤")

    def test_tagged_stock_failures_do_not_fall_into_the_bare_branch(self):
        # 꼬리표가 붙은 둘은 같은 접두사를 갖지만 '종목을 의심하라' 로 가면 안 된다.
        assert next_action(GLOBAL_ALL_FAIL) != next_action(STOCK_FAIL)
        assert next_action(UPBIT_FAIL) != next_action(STOCK_FAIL)


class TestUnknownReasonInventsNothing:
    """③ 모르는 사유에는 문장을 지어내지 않는다."""

    @pytest.mark.parametrize("reason", ["", "   ", None, "엔진이 새로 만든 사유"])
    def test_returns_empty(self, reason):
        assert next_action(reason) == ""


# ── 라우트까지 실제로 나가는가 ──────────────────────────────────────────────
def _preview(**kw):
    return asyncio.run(preview_scheduled(ScheduledStrategyPreviewBody(**kw), _current=None))


def _price_body(asset_class="stock", symbol="999999"):
    return dict(
        asset_class=asset_class, symbol=symbol,
        entry_condition_type="price_below", entry_value=340.0,
        take_profit_pct=2.0, stop_loss_pct=1.5, days=30,
    )


@pytest.fixture
def candles_fail_with(monkeypatch):
    def _install(reason):
        async def _fail(symbol, asset_class, days, warmup=0):
            return [], [], reason
        monkeypatch.setattr(ss, "_preview_real_candles", _fail)
    return _install


class TestActionReachesTheCustomer:
    def test_note_carries_the_action(self, candles_fail_with):
        candles_fail_with(STOCK_FAIL)
        r = _preview(**_price_body())
        # 사실은 그대로 두고 행동만 덧붙는다 — 기존 문장을 빼앗지 않는다.
        assert "미리보기를 낼 수 없습니다" in r["note"]
        assert f"(실일봉 실패: {STOCK_FAIL})" in r["note"]
        assert next_action(STOCK_FAIL) in r["note"]
        # 숫자는 여전히 하나도 나가지 않는다(`00e7cd4f` 계약).
        assert r["data_source"] == "none"
        assert r["entry_hit"] is False

    def test_unknown_reason_leaves_the_note_unchanged(self, candles_fail_with):
        candles_fail_with("엔진이 새로 만든 사유")
        note = _preview(**_price_body())["note"]
        assert note.endswith("(실일봉 실패: 엔진이 새로 만든 사유)")

    def test_no_reason_at_all_leaves_the_note_unchanged(self, candles_fail_with):
        candles_fail_with("")
        note = _preview(**_price_body())["note"]
        assert note == "미리보기를 낼 수 없습니다 — 실제 일봉을 받지 못해 가격 조건을 판정할 수 없습니다."


class TestSuccessfulPreviewIsUntouched:
    """④ 되던 미리보기는 한 글자도 안 바뀐다."""

    def test_real_candles_note_has_no_action_sentence(self, monkeypatch):
        rows = [
            {"date": f"2026-07-{i + 1:02d}", "open": 100.0, "high": 101.0,
             "low": 99.0, "close": 100.0}
            for i in range(30)
        ]

        async def _ok(symbol, asset_class, days, warmup=0):
            return rows, [], ""
        monkeypatch.setattr(ss, "_preview_real_candles", _ok)
        r = _preview(**_price_body())
        assert r["data_source"] == "real"
        assert "실제 일봉 30봉" in r["note"]
        for phrase in ("잠시 뒤", "종목코드가 맞는지", "기다려도", "다른 종목"):
            assert phrase not in r["note"]
