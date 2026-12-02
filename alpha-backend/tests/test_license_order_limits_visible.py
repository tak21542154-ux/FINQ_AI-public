# -*- coding: utf-8 -*-
"""「내 라이선스」가 **주문 한도**를 말하는지 잰다 (2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ¹ ㈐).

★고객이 겪던 일★ 앞 조각(`7d52c115f`)이 고친 것은 **주문 거부 사유**라, 고객은
⑴ 주문을 내고 ⑵ 막힌 뒤에야 「내 등급이 한도표에 없어 체험판 한도(종목당 50만원)가
걸려 있다」를 알았다. `GET /api/account/license` 의 `limits` 는 인스턴스·AI·
백테스트·자산군만 말하고 ★주문 금액 한도는 한 칸도 없었다★ — 돈을 낸 회원이
자기 한도를 **미리** 볼 자리가 PC·폰 어디에도 0곳이었다.

★이 시험이 재는 것★
  · 그 네 수가 응답에 실리는가, 그리고 그것이 **주문 검증이 쓰는 바로 그 수**인가
    (화면 전용 표를 새로 짓지 않았다 — 갈라질 수 없다).
  · 표에 있는 등급에는 «등급 미상» 문장이 **안 붙는가**(새로 시끄러워진 회 0건).
  · 표에 없는 등급에는 붙는가, 그리고 그 문장이 **거부 사유와 글자까지 같은가**.
  · ★한도 값은 0줄 변경★ — 사람이 정할 몫(`ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`)을 이 조각이 안 건드렸다.
"""
import inspect

import pytest

from app.middleware.order_validator import (
    DEFAULT_LIMITS,
    limits_for_license_type,
    unknown_grade_note,
    unknown_grade_text,
)

#: 소스에 실재하는 «등급 미상» 값(`admin_payment.py` · `admin_members.py`).
UNGRADED = "paid"

ORDER_LIMIT_KEYS = ("per_stock", "daily", "max_stocks", "daily_loss")


def _license_route_source() -> str:
    from app.api.routes import account as account_routes
    return inspect.getsource(account_routes.my_license)


# ── 응답이 네 수를 싣는가 ─────────────────────────────────────────

def test_route_puts_order_limits_into_the_response():
    """`limits.order_limits` 에 네 칸이 다 실린다."""
    src = _license_route_source()
    assert '"order_limits"' in src
    for key in ORDER_LIMIT_KEYS:
        assert f'"{key}"' in src, key


def test_route_reads_the_same_function_the_order_validator_uses():
    """★화면 전용 표를 새로 짓지 않았다★ 수도 문장도 주문 검증과 같은 자리에서 온다."""
    src = _license_route_source()
    assert "limits_for_license_type" in src
    assert "unknown_grade_text" in src
    # 화면이 제 표를 들고 있으면 안 된다 — 숫자를 직접 적은 자리가 0곳이어야 한다.
    assert "500_000" not in src and "500000" not in src


def test_route_marks_whether_the_grade_was_missing_from_the_table():
    src = _license_route_source()
    assert '"unknown_grade"' in src
    assert '"unknown_grade_note"' in src


# ── 표에 있는 등급: 아무 말도 붙지 않는다 ─────────────────────────

@pytest.mark.parametrize(
    "known", ["trial", "starter", "pro", "vip", "gold", "platinum", "diamond"]
)
def test_known_grades_get_their_own_limits_and_no_note(known):
    limits, unknown = limits_for_license_type(known)
    assert limits is DEFAULT_LIMITS[known]          # 같은 dict 객체 — 종전과 같은 한도
    assert unknown is None
    assert unknown_grade_text(unknown) == ""        # 화면에 붙을 문장이 0글자


# ── 표에 없는 등급: 붙는다, 그리고 거부 사유와 같은 글자다 ────────

def test_ungraded_grade_gets_trial_limits_and_a_note():
    limits, unknown = limits_for_license_type(UNGRADED)
    assert limits is DEFAULT_LIMITS["trial"]        # ★한도 값은 0줄 변경★
    assert unknown == UNGRADED
    text = unknown_grade_text(unknown)
    assert UNGRADED in text
    assert "등급별 한도를 찾지 못했습니다" in text
    assert "고객센터" in text


def test_screen_text_and_reject_reason_are_the_same_sentence():
    """★같은 사실을 화면과 거부 사유가 다르게 말하지 않는다★"""
    text = unknown_grade_text(UNGRADED)
    note = unknown_grade_note(UNGRADED)
    assert note == f" — {text}"                     # 사유는 « — » 만 앞에 붙인다
    # 화면에 실리는 쪽은 그 이음표로 시작하지 않는다(한 문장으로 읽힌다).
    assert not text.startswith(" ")
    assert not text.startswith("—")


def test_note_promises_no_upgrade():
    """★§178 — 없는 정책을 말하지 않는다★ 한도를 올려 준다는 약속은 0글자."""
    text = unknown_grade_text(UNGRADED)
    for forbidden in ("올려", "상향", "즉시", "자동으로"):
        assert forbidden not in text, forbidden


# ── 한도 «값» 은 사람이 정할 몫이라 그대로다 ──────────────────────

def test_limit_numbers_follow_owner_decision():
    """한도 «값» 은 사람이 정할 몫 — 지금 값은 2026-10-28 토니 결정(§5-A-3)이다."""
    assert DEFAULT_LIMITS["trial"] == {
        "per_stock": 500_000, "daily": 10_000_000,
        "max_stocks": 3, "daily_loss": 100_000,
    }
    assert UNGRADED not in DEFAULT_LIMITS           # 여전히 사람이 정할 몫
