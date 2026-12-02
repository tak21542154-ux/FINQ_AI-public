# -*- coding: utf-8 -*-
"""종가매수(`buy_at_close`)가 실패하면 그것을 카드에 남겨야 한다.

★고친 문제(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ᵃ¹ᵃ¹ᵃ²)★
    `_handle_strategy` 의 종가매수 갈래는 `_execute_entry` 가 False 를 돌려줘도
    `_record_check` 를 **아예 안 했다** — `if ok:` 만 있고 `else` 가 없었다.
    형제인 일반 진입 갈래는 같은 자리에서 「진입 조건은 충족했으나 주문이
    체결되지 않았습니다」 + 증권사 원문을 남긴다.

    하필 15:20 에 **시각으로** 발동하는 주문이라 고객은 그 시간에 화면을 보고
    있지도 않다. 카드에는 직전 점검의 옛 문장이 그대로 남아 있어, 사지도 못한
    전략이 「감시 중」 처럼 읽힌다(§178: 사유 없는 실패는 장애와 구분되지 않는다).

    → 실패 갈래에 `_record_check` 를 붙이고, 증권사 원문은 형제와 **같은 한 벌**
      (`_order_fail_suffix`)로 그대로 잇는다. 사유가 비면 한 글자도 더 안 적는다.
"""

import inspect

import app.engine.scheduled_strategy_engine as eng


class _S:
    """`_order_fail_suffix` 가 읽는 것만 가진 최소 전략."""

    def __init__(self, note=""):
        self._order_fail_note = note


def _note(close_time, reason=""):
    """화면에 실제로 나가는 문장을 코드와 **같은 꼴**로 만든다."""
    return (
        f"종가매수({close_time or '15:20'}) 주문이 "
        f"체결되지 않았습니다. 마감 후 15분 창 안에서만 다시 "
        f"시도합니다." + eng._order_fail_suffix(_S(reason))
    )


class TestTheSentenceFitsTheCard:
    def test_broker_wording_is_appended_verbatim(self):
        n = _note("15:20", "주문가능금액이 부족합니다")
        assert n.endswith(" — 주문가능금액이 부족합니다")
        assert "종가매수(15:20)" in n

    def test_no_reason_means_no_extra_words(self):
        """★없는 사유를 지어내지 않는다(§178)★"""
        assert _note("15:20") .endswith("다시 시도합니다.")

    def test_longest_possible_reason_is_not_truncated(self):
        """`last_check_note` 는 200자다 — 사유가 잘리면 고객이 증권사에 물을 근거가 반쪽이다.

        `_set_order_fail_note` 가 원문을 120자로 자르므로 suffix 는 최대 123자다.
        """
        s = _S()
        eng._set_order_fail_note(s, res=type("R", (), {"message": "가" * 500})())
        assert len(s._order_fail_note) == 120
        n = _note("15:20", s._order_fail_note)
        assert len(n) <= 200, "화면에 닿기 전에 잘린다"
        assert n.startswith("종가매수(")

    def test_missing_close_time_does_not_print_none(self):
        """`close_time_kst` 가 비어 있어도 «None» 을 고객에게 보여주지 않는다."""
        n = _note(None)
        assert "None" not in n
        assert "종가매수(15:20)" in n


class TestWiring:
    """★배선이 조용히 빠지는 것을 잡는다★ 문장만 재면 «만들어 두고 안 부르는» 꼴이
    전부 초록이다. 종가매수 갈래의 그 자리를 소스에서 잘라 확인한다."""

    def test_buy_at_close_branch_records_the_failure(self):
        src = inspect.getsource(eng)
        needle = 'if getattr(strategy, "buy_at_close", False) and strategy.asset_class == "stock":'
        assert src.count(needle) == 1, f"종가매수 갈래를 하나로 못 골랐다({src.count(needle)}건)"
        i = src.find(needle)
        # 갈래는 `return  # 종가매수 모드는 …` 로 닫힌다. 그 사이만 본다.
        j = src.find("# 종가매수 모드는 일반 진입조건을 평가하지 않는다", i)
        assert j > i
        block = src[i:j]
        assert "_record_check" in block and "_order_fail_suffix(strategy)" in block, (
            "종가매수가 실패해도 카드에 아무 말도 안 남는다 — "
            "고객은 15:20 에 조용히 안 사진 것을 모른다"
        )
        # 성공 갈래(`if ok:`)가 아니라 **실패 갈래**에 붙었는지까지 본다.
        k = block.find("else:")
        assert k > 0 and "_order_fail_suffix(strategy)" in block[k:], (
            "사유가 성공 갈래에 붙어 있다 — 실패는 여전히 조용하다"
        )

    def test_the_sentence_in_the_source_matches_this_test(self):
        """화면 문장이 바뀌면 이 테스트도 같이 바뀌게 묶어 둔다(사본이 갈리지 않게)."""
        src = inspect.getsource(eng)
        assert "마감 후 15분 창 안에서만 다시 " in src
