# -*- coding: utf-8 -*-
"""전량 청산 푸시의 ⟪수량⟫ 한 칸 — 라벨과 단위 (조각 `ᵈʳᵛ-ᵉⁿᵗʰʷˢˡ ㊁`).

★고친 문제 (2026-10-17 · 소스로 셌다 · 추측 0건)★
    「🔻 예약 매도 체결」 푸시 셋째 줄이 이랬다 ::

        f"보유 기간: {strategy.entry_fill_qty:.6f} 주 · 인스턴스 #… · 전략 #…"

    한 줄에 ★거짓이 둘★ 이었다 ::

    ⑴ ★라벨이 다른 것을 가리켰다★ 「보유 기간」 이라고 적고 ⟪수량⟫ 을 실었다 —
      이 푸시는 보유 기간을 ★한 번도 안 잰다★(`entry_filled_at` 를 0회 읽는다).
      40주를 팔고 「보유 기간: 40.000000」 을 읽은 고객은 그것을 날짜·시간으로
      읽을 길밖에 없다.
    ⑵ ★단위를 「주」 로 못 박았다★ 그런데 이 갈래는 자산군을 ★가리지 않는다★ —
      `_check_exit_condition` 은 자산군을 0회 보고, 바로 윗줄의 `venue_tag` 는
      `asset_class == "stock"` 을 보면서도 이 칸만 「주」 였다. 그래서 코인
      0.004521 BTC 를 팔면 「0.004521 주」 · 국내 선물 2계약을 팔면 「2 주」 다.

    ★정본은 이미 서 있었다★ `app/services/asset_class_label.asset_class_qty_unit`
    이 일곱 칸(주·개·계약)을 쥐고 있고 그 docstring 이 ★「소수 수량이 나가는
    계좌(코인)를 『주』 로 세는 것이 종전의 결함이었다」★ 고 적어 두었다.
    등록 거절 사유 두 자리(`routes/scheduled_strategy:904`·`:995`)는 그것을
    부르는데 ★이 푸시만 안 불렀다★ — BACKLOG 가 되풀이해 적어 온
    「판정이 한쪽만 자랐다」 부류 그대로다.

여기서 못질하는 계약:
  · 그 줄은 ⟪수량⟫ 이라고 적는다 — 「보유 기간」 은 0글자다.
  · 단위는 ★정본 한 벌★ 에서 온다(손으로 박은 「주」 0건).
  · 자산군마다 고객이 세는 그 낱말이다 — 코인 「개」·국내 선물·옵션 「계약」.
  · 숫자·사유·카테고리·그 밖의 글자는 ★한 글자도 안 바뀐다★.
  · 실자금 주문 경로는 ★0줄★ 이다.
"""

import inspect

from app.services.asset_class_label import asset_class_qty_unit
import app.engine.scheduled_strategy_engine as eng


#: 이 푸시에 닿을 수 있는 자산군과, 고객이 그것을 세는 낱말.
#  ★왜 전부 적는가★ 「주」 하나로 박혀 있던 것이 결함이었으므로, 어느 하나가
#  빠지면 그 자산군이 다시 「주」 로 돌아가도 아무도 모른다.
EXPECTED = {
    "stock": "주",
    "us_stock": "주",
    "crypto": "개",
    "spot": "개",
    "futures": "개",
    "kr_futures": "계약",
    "kr_options": "계약",
}


def _code_only(fn) -> str:
    """주석을 걷어낸 소스 — ★고객에게 가는 글자만 센다★

    이 파일의 시험 하나는 「보유 기간」 이 ⟪사라졌는가⟫ 를 묻는데, 고친 자리에
    ⟪왜 뗐는지⟫ 를 적은 주석이 그 낱말을 그대로 인용한다. 주석을 센 채로 묻으면
    설명을 적을 수 없게 되므로(그리고 주석은 고객에게 0픽셀이므로) 걷어낸다.
    """
    out = []
    for line in inspect.getsource(fn).splitlines():
        if line.lstrip().startswith("#"):
            continue
        out.append(line)
    return chr(10).join(out)


class TestTheLineNoLongerSaysHoldingPeriod:
    """⑴ 라벨 — 「보유 기간」 이 ⟪수량⟫ 을 가리키고 있었다."""

    def test_holding_period_label_is_gone(self):
        assert "보유 기간" not in _code_only(eng._evaluate_one), (
            "「보유 기간」 이 돌아왔다 — 이 푸시는 보유 기간을 재지 않는다(§178)"
        )

    def test_it_says_quantity_instead(self):
        src = inspect.getsource(eng._evaluate_one)
        assert "f\"수량 {strategy.entry_fill_qty:.6f}" in src, (
            "그 칸이 ⟪수량⟫ 이라고 적지 않는다"
        )

    def test_the_word_is_the_one_the_sibling_pushes_already_use(self):
        """★새 어휘 0글자★ 「수량」 은 형제 푸시 둘이 이미 쓰는 그 낱말이다."""
        src = inspect.getsource(eng._evaluate_one)
        assert src.count("수량 {strategy.entry_fill_qty:.6f}") >= 2, (
            "형제 푸시(예약 진입·종가매수)와 다른 낱말을 쓰고 있다"
        )

    def test_holding_period_is_not_measured_here_at_all(self):
        """★라벨이 거짓이었다는 근거★ 이 함수는 체결 시각을 0회 읽는다."""
        src = inspect.getsource(eng._evaluate_one)
        assert "entry_filled_at" not in src, (
            "체결 시각을 읽기 시작했다 — 그렇다면 보유 기간을 적을 근거가 "
            "생긴 것이니 이 시험을 다시 써야 한다"
        )


class TestTheUnitComesFromTheOneSource:
    """⑵ 단위 — 손으로 박은 「주」 가 아니라 정본 한 벌에서 온다."""

    def test_the_push_calls_the_canonical_helper(self):
        src = inspect.getsource(eng._evaluate_one)
        assert "asset_class_qty_unit(strategy.asset_class)" in src, (
            "단위를 정본(`asset_class_qty_unit`)에서 가져오지 않는다"
        )

    def test_no_hardcoded_shares_unit_left_on_that_line(self):
        src = inspect.getsource(eng._evaluate_one)
        assert "{strategy.entry_fill_qty:.6f} 주" not in src, (
            "손으로 박은 「주」 가 남아 있다 — 코인·선물 고객이 그 글자를 받는다"
        )

    def test_the_engine_imports_it(self):
        """정본을 ⟪이 파일이⟫ 들고 있는가 — 사본을 새로 짓지 않았는가."""
        assert eng.asset_class_qty_unit is asset_class_qty_unit


class TestEveryAssetClassGetsItsOwnWord:
    """정본이 자산군마다 고객이 세는 그 낱말을 내는가 — ★실제로 돌려서★ 센다."""

    def test_each_asset_class_that_reaches_this_push(self):
        for ac, want in EXPECTED.items():
            assert asset_class_qty_unit(ac) == want, (
                f"{ac} 의 수량 단위가 「{asset_class_qty_unit(ac)}」 이다 — "
                f"「{want}」 여야 한다"
            )

    def test_crypto_is_not_counted_in_shares(self):
        """★이 조각이 겨눈 그 한 칸★ 소수 수량이 나가는 계좌다."""
        assert asset_class_qty_unit("crypto") != "주"
        assert asset_class_qty_unit("spot") != "주"
        assert asset_class_qty_unit("futures") != "주"

    def test_unknown_asset_class_does_not_get_shares(self):
        """★모르는 값에 「주」 를 붙이지 않는다(§178)★ 기본은 소수 쪽이다."""
        assert asset_class_qty_unit(None) == "개"
        assert asset_class_qty_unit("") == "개"
        assert asset_class_qty_unit("some_new_class") == "개"


class TestNothingElseOnThatPushChanged:
    """★이 조각은 ⟪글자⟫ 한 칸만 바꾼다★ 숫자·사유·카테고리는 종전 그대로다."""

    def test_the_numbers_are_untouched(self):
        src = inspect.getsource(eng._evaluate_one)
        # 진입가 → 청산가 · 손익 두 수 · 수량 — 식이 한 글자도 안 바뀐다.
        assert "f\"진입 {strategy.entry_fill_price:.4f} → 청산 {current_price:.4f}" in src
        assert "f\"손익 {pnl:+,.0f} ({pnl_pct:+.2f}%)" in src
        assert "{strategy.entry_fill_qty:.6f}" in src

    def test_the_reason_label_and_category_are_untouched(self):
        src = inspect.getsource(eng._evaluate_one)
        assert "_exit_reason_label(exit_reason)" in src
        assert "exit_push_category(exit_reason)" in src

    def test_the_tail_of_that_line_is_untouched(self):
        src = inspect.getsource(eng._evaluate_one)
        assert "· 인스턴스 #{strategy.instance_id} · 전략 #{strategy.id}" in src


class TestLiveOrderPathUntouched:
    """★실자금 주문 경로 0줄★ 이 조각은 ⟪글자⟫ 만 바꾼다."""

    def test_the_sell_order_call_is_untouched(self):
        src = inspect.getsource(eng._evaluate_one)
        # 청산은 여전히 `_execute_exit` 한 벌을 거친다 — 주문 호출을 새로 짓지 않았다.
        assert "_execute_exit(strategy, broker, current_price, exit_reason)" in src

    def test_the_unit_helper_sends_no_orders(self):
        """정본은 ⟪표 한 장⟫ 이다 — 주문·DB·네트워크를 0회 건드린다."""
        src = inspect.getsource(asset_class_qty_unit)
        for forbidden in ("broker", "order", "commit", "requests", "httpx"):
            assert forbidden not in src, f"정본에 `{forbidden}` 가 들어왔다"


class TestCompliance:
    """CLAUDE.md 절대 원칙 — 이 줄에 금지표현이 0건이다."""

    def test_no_forbidden_words_on_that_push(self):
        src = inspect.getsource(eng._evaluate_one)
        for bad in ("자동매매", "수익보장", "수익 보장", "투자자문", "일임", "원금보장"):
            assert bad not in src, f"금지표현 「{bad}」 가 들어왔다"
