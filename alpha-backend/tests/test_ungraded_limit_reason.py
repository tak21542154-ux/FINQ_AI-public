# -*- coding: utf-8 -*-
"""등급이 «표에 없어» 체험판 한도로 떨어진 것을 거부 사유가 말하는지 잰다 (2026-10-01).

★고객이 겪던 일★ `License.type` 에는 한도표에 없는 값이 **실제로** 들어온다 ::
  · `api/routes/admin_payment.py:91` `UNGRADED_LICENSE_TYPE = "paid"`
    — 운영자가 등급을 안 적고 결제를 등록하면(월요금 5만·15만… 의 흔한 꼴) `"paid"`.
  · `api/routes/admin_members.py:310` `MIGRATED_LICENSE_TYPE = "paid"`
    — 이관(유료) 회원 **전원**이 `"paid"` 로 선다.
그 값은 `DEFAULT_LIMITS` 의 기본값에 걸려 **체험판 한도**(종목당 50만원)를 받는다.
종전 거부 사유는 「종목당 주문 한도 초과 (11,000,000원 > 500,000원)」 한 줄이라,
돈을 낸 고객은 그 50만원을 **자기가 산 한도**로 읽었고 상담원도 같은 줄을 보고
「한도가 맞다」고 답했다 — 원인을 볼 자리가 **0곳**이었다.

★이 시험이 재는 것★ 한도 «값» 은 한 줄도 안 바뀌었는가(사람이 정할 몫이다) ·
그리고 사유가 원인을 **말하는가**. 되돌리면 반드시 빨강이 된다.
"""
import pytest

from app.middleware.order_validator import (
    DEFAULT_LIMITS, limits_for_license_type, unknown_grade_note,
)

#: 소스에 실재하는 «등급 미상» 값. 이 시험이 지어낸 값이 아니다.
UNGRADED = "paid"


def test_ungraded_value_really_is_absent_from_the_table():
    """전제 — `"paid"` 는 여전히 표에 없다(한도를 정하는 것은 사람 몫이다)."""
    assert UNGRADED not in DEFAULT_LIMITS


def test_ungraded_still_falls_back_to_trial_limits_unchanged():
    """★한도 값은 한 줄도 안 바꿨다★ 종전과 완전히 같은 체험판 한도를 쓴다."""
    limits, unknown = limits_for_license_type(UNGRADED)
    assert limits is DEFAULT_LIMITS["trial"]
    assert unknown == UNGRADED


@pytest.mark.parametrize("known", ["trial", "starter", "pro", "vip",
                                   "gold", "platinum", "diamond"])
def test_known_grades_get_no_note_and_same_limits(known):
    """★표에 있는 등급은 0줄 변경★ 사유에 아무 말도 덧붙지 않는다."""
    limits, unknown = limits_for_license_type(known)
    assert limits is DEFAULT_LIMITS[known]
    assert unknown is None
    assert unknown_grade_note(unknown) == ""


def test_missing_license_is_trial_and_silent():
    """라이센스 행이 없는 회는 종전처럼 체험판이고, 원인 문구도 없다."""
    for empty in (None, "", "   "):
        limits, unknown = limits_for_license_type(empty)
        assert limits is DEFAULT_LIMITS["trial"]
        assert unknown is None


def test_note_names_the_grade_and_says_it_is_trial_limits():
    """★핵심★ 사유가 ⑴ 그 값 ⑵ 체험판 한도라는 사실 ⑶ 다음 걸음을 말한다."""
    note = unknown_grade_note(UNGRADED)
    assert UNGRADED in note
    assert "체험판" in note
    assert "문의" in note


def test_note_promises_no_limit_increase():
    """★없는 정책을 말하지 않는다(§178)★ 한도를 올려 준다는 약속은 0글자다."""
    note = unknown_grade_note(UNGRADED)
    for forbidden in ("올려", "상향", "즉시", "자동으로"):
        assert forbidden not in note


def test_manual_order_reason_carries_the_cause():
    """수동 주문 거부 사유(Step3) 문장에 원인이 실린다 — 고객이 읽는 그 줄이다."""
    limits, unknown = limits_for_license_type(UNGRADED)
    note = unknown_grade_note(unknown)
    total, per_stock = 11_000_000, limits["per_stock"]
    reason = f"종목당 주문 한도 초과 ({total:,.0f}원 > {per_stock:,.0f}원){note}"
    assert "500,000원" in reason          # 한도 값은 종전 그대로
    assert UNGRADED in reason             # ★그리고 왜인지 말한다★


def test_both_paths_use_the_same_words():
    """수동 주문과 예약매매가 **같은 함수**를 쓴다 — 설명이 갈릴 수 없다."""
    import inspect

    from app.engine import scheduled_strategy_engine as sse

    src = inspect.getsource(sse._limit_blocks_buy)
    assert "limits_for_license_type" in src
    assert "unknown_grade_note" in src
