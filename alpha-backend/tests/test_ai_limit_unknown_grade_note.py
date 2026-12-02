"""AI 한도 429 가 ★돈을 낸 고객에게 «등급을 올려 주세요» 라고 말하지 않는다★

★지어낸 문제가 아니다 — 소스와 함수를 직접 불러 쟀다 (2026-10-01 · 추측 0건)★
  · `LICENSE_TIERS` 의 여덟 등급 중 `ai_monthly_limit=100` 인 것은 **`trial` 하나**다
    (gold·pro 500 · starter 200 · master·platinum·vip·diamond 무제한).
  · 그런데 `get_ai_monthly_limit` 의 **기본값이 100** 이라, 표에 없는 `License.type`
    은 전부 체험 한도를 받는다 — `get_ai_monthly_limit("paid") == 100` 이다.
  · `"paid"` 는 ⓐ 월요금 결제(`admin_payment.UNGRADED_LICENSE_TYPE`) ⓑ 이관
    유료회원(`admin_members.MIGRATED_LICENSE_TYPE`) 이 **실제로** 적는 값이다.
  · ★이 한도는 «실제로 막는» 자리다★ `ai_copilot.py` 가 `used >= limit` 에서 429 로
    끊고, 그 사유가 폰 `app/copilot.tsx` 의 `Alert.alert('AI 응답 실패',
    apiErrorText(…))` 로 글자 그대로 나간다. 거기 적혀 있던 말이 「그 전에 쓰시려면
    **등급을 올려 주세요**」였다 — 이미 돈을 낸 고객이 읽는다.

★이 시험이 못 박는 것 — 셋★
  ⑴ 표에 있는 여덟 등급은 **0글자도 안 바뀐다**(종전 문장 그대로).
  ⑵ 표에 없는 등급(`"paid"`)에는 권유가 **0글자**이고 원인이 적힌다.
  ⑶ 그 원인 문장은 인스턴스 생성 거부·「내 라이선스」와 **같은 함수**에서 온다.
"""
from __future__ import annotations

import ast
import inspect
import textwrap
from datetime import datetime, timezone

import pytest

from app.services.ai_usage import AI_USAGE_WINDOW_DAYS, ai_limit_exceeded_detail
from app.services.instance_manager import (
    LICENSE_TIERS,
    get_ai_monthly_limit,
    unknown_grade_tier,
    unknown_grade_tier_note,
)

#: 돈을 낸 고객에게 하면 안 되는 말 — 네 자리에서 이미 없앤 어휘다
#: (`fab6f9924`·`12a166c08`·`167e73469`·`f31258c0f`).
FORBIDDEN_WORDS = ("올려", "상향", "업그레이드", "스타터", "골드", "결제하시면", "구매")

RELEASE_AT = datetime(2026, 10, 28, 9, 0, tzinfo=timezone.utc)
PAID_NOTE = unknown_grade_tier_note("paid")


def _runtime_string_literals(func) -> list[str]:
    """이 함수가 **실행할 때 쓰는** 문자열만 — docstring 은 뺀다.

    까닭을 적은 docstring 에는 「권한표」 같은 낱말을 써도 된다(설명이다).
    금지하고 싶은 것은 **고객에게 나가는 문장을 여기서 또 짓는 것**이라
    그 둘을 섞어 세면 시험이 엉뚱한 곳에서 빨강이 된다.
    """
    tree = ast.parse(textwrap.dedent(inspect.getsource(func)))
    fn = tree.body[0]
    body = fn.body[1:] if ast.get_docstring(fn) is not None else fn.body
    out: list[str] = []
    for stmt in body:
        for node in ast.walk(stmt):
            if isinstance(node, ast.Constant) and isinstance(node.value, str):
                out.append(node.value)
    return out


# ─────────────────── ⑴ 왜 이 조각이 필요한가 (실측을 못 박는다) ───────────────────

def test_only_trial_has_the_100_limit_so_the_default_is_the_trial_limit():
    """표에서 100회는 체험 하나뿐이다 — 기본값 100 은 곧 «체험 한도» 다."""
    hundreds = [t for t, m in LICENSE_TIERS.items() if m.get("ai_monthly_limit") == 100]
    assert hundreds == ["trial"], hundreds


def test_paid_gets_the_trial_ai_limit_by_default():
    """★돈을 낸 회원이 체험과 똑같은 100회를 받는다★ (한도 값은 이 조각이 안 바꾼다)"""
    assert get_ai_monthly_limit("paid") == 100
    assert get_ai_monthly_limit("trial") == 100
    assert unknown_grade_tier("paid") == "paid"


# ─────────────────── ⑵ 표에 있는 등급은 0글자 변경 ───────────────────

class TestKnownGradesUnchanged:
    def test_no_note_keeps_the_old_sentence_with_date(self):
        msg = ai_limit_exceeded_detail(100, 100, RELEASE_AT)
        assert "부터 다시 쓸 수 있습니다 — 그 전에 쓰시려면 등급을 올려 주세요." in msg

    def test_no_note_keeps_the_old_sentence_without_date(self):
        msg = ai_limit_exceeded_detail(100, 100, None)
        assert msg.endswith("지금 더 쓰시려면 등급을 올려 주세요.")

    @pytest.mark.parametrize("grade", sorted(LICENSE_TIERS.keys()))
    def test_every_tier_in_the_table_reads_exactly_as_before(self, grade):
        """여덟 등급 전부 — 이 조각 때문에 새로 시끄러워지는 등급이 0개다."""
        note = unknown_grade_tier_note(grade)
        assert note == "", f"{grade} 가 표에 없다고 읽혔다"
        assert ai_limit_exceeded_detail(100, 100, RELEASE_AT, unknown_grade_note=note) == (
            ai_limit_exceeded_detail(100, 100, RELEASE_AT)
        )

    @pytest.mark.parametrize("empty", ["", "   ", None])
    def test_blank_note_is_the_old_sentence(self, empty):
        """낡은 호출부·빈 문자열·공백 — 종전 갈래 그대로다."""
        assert ai_limit_exceeded_detail(100, 100, RELEASE_AT, unknown_grade_note=empty) == (
            ai_limit_exceeded_detail(100, 100, RELEASE_AT)
        )


# ─────────────────── ⑶ 표에 없는 등급 — 권유 0글자 · 원인을 말한다 ───────────────────

class TestUnknownGrade:
    def test_does_not_tell_a_paying_customer_to_upgrade(self):
        for release in (RELEASE_AT, None):
            msg = ai_limit_exceeded_detail(100, 100, release, unknown_grade_note=PAID_NOTE)
            for word in FORBIDDEN_WORDS:
                assert word not in msg, f"{word!r} 가 남아 있다 ({release=})"

    def test_names_the_cause_and_where_to_go(self):
        msg = ai_limit_exceeded_detail(100, 100, None, unknown_grade_note=PAID_NOTE)
        assert "«paid»" in msg
        assert "권한표에서 찾지 못했습니다" in msg
        assert "고객센터에 문의해 주세요" in msg

    def test_still_keeps_the_used_count_and_the_window(self):
        """세어 둔 참인 것을 빼지 않는다 — 몇 회 썼는지·창이 며칠인지."""
        msg = ai_limit_exceeded_detail(137, 100, None, unknown_grade_note=PAID_NOTE)
        assert "137/100회" in msg
        assert f"최근 {AI_USAGE_WINDOW_DAYS}일" in msg

    def test_still_names_the_release_time_when_it_is_known(self):
        """풀리는 시각은 **참**이다 — 원인을 말하면서 그것을 숨기지 않는다."""
        msg = ai_limit_exceeded_detail(100, 100, RELEASE_AT, unknown_grade_note=PAID_NOTE)
        assert "2026-10-28" in msg
        assert "부터 다시 쓸 수 있습니다" in msg
        assert msg.endswith("고객센터에 문의해 주세요.")

    def test_invents_no_date_when_it_is_unknown(self):
        """§178 — 모르는 날짜를 지어내지 않는다."""
        msg = ai_limit_exceeded_detail(100, 100, None, unknown_grade_note=PAID_NOTE)
        assert "부터 다시 쓸 수 있습니다" not in msg

    def test_promises_no_new_limit(self):
        """§178 — 없는 정책(「자동으로 늘려 드립니다」)을 말하지 않는다."""
        msg = ai_limit_exceeded_detail(100, 100, RELEASE_AT, unknown_grade_note=PAID_NOTE)
        for word in ("자동으로", "즉시", "늘려", "무제한"):
            assert word not in msg


# ─────────────────── ⑷ 같은 사실을 한 벌로 말한다 ───────────────────

def test_the_sentence_comes_from_the_shared_helper_not_a_second_copy():
    """★상담이 갈라질 수 없게 한 벌만 둔다★

    인스턴스 생성 거부(`instance_manager._check_license_limits`)·PC·폰
    「내 라이선스」가 쓰는 `unknown_grade_tier_note` 와 **같은 함수**여야 한다.
    `ai_usage` 가 자기 문장을 따로 지으면 같은 고객이 화면마다 다른 말을 듣는다.
    """
    src = inspect.getsource(
        __import__("app.api.routes.ai_copilot", fromlist=["x"])
    )
    assert "unknown_grade_tier_note" in src
    assert "unknown_note = unknown_grade_tier_note(lic_type)" in src

    # ★`ai_usage` 는 «등급 미상» 문장을 **짓지 않는다**★ — 받아서 붙이기만 한다.
    #   까닭을 적은 주석·docstring 은 그 낱말을 써도 되니, **실행되는 문자열**만 센다.
    for literal in _runtime_string_literals(ai_limit_exceeded_detail):
        for piece in ("권한표", "고객센터", "결제 등급이"):
            assert piece not in literal, f"{piece!r} 문장을 여기서 또 짓고 있다: {literal!r}"


def test_the_limit_decision_itself_is_untouched():
    """★한도를 올리지도 내리지도 않았다★ 막는 판정은 종전 그대로여야 한다."""
    src = inspect.getsource(
        __import__("app.api.routes.ai_copilot", fromlist=["x"])
    )
    assert "if used >= limit:" in src
    assert LICENSE_TIERS["trial"]["ai_monthly_limit"] == 100
    assert get_ai_monthly_limit("paid") == 100  # 바뀌지 않았다
