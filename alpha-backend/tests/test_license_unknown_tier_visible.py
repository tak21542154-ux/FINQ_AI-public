# -*- coding: utf-8 -*-
"""「내 라이선스」가 돈을 낸 고객에게 «업그레이드하세요» 라고 말하지 않는지 잰다
(2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ² ㈏).

★고객이 겪던 일★ 커밋 `fab6f9924` 는 **인스턴스 생성 거부 사유**에서
「유료 등급 (스타터 이상) 으로 업그레이드하세요」를 없앴다. 그런데 같은 고객이
「내 라이선스」 창을 열면 그 말이 **그대로 남아 있었다** — PC `MyLicenseModal` 은
`mock_only=true` 한 가지만 보고 `liveUpgradeHint`(「실계좌 매매가 되는 등급 —
스타터 …」)를 그렸다. 이미 월요금을 낸 회원(`License.type="paid"`)이 읽는 것은
★낸 돈을 또 내라는 말★ 이고, 상담원도 같은 창을 보고 「등급이 맞다」고 답한다.

★왜 응답에 칸이 필요했나★ 그 세 칸(`mock_only`·`max_instances`·`asset_classes`)은
권한표 `LICENSE_TIERS` 에서 오는데, 응답에는 «그 표가 이 등급을 몰랐다»를 적을
자리가 0개였다. 이미 있던 `order_limits.unknown_grade` 는 **다른 표**(주문 금액
한도 `DEFAULT_LIMITS`)라 그것을 근거로 쓰면 두 표가 갈라지는 날 거짓이 된다.

★이 시험이 재는 것★
  · 응답이 권한표 기준 «등급 미상»을 싣는가.
  · 그 판정·문장이 **인스턴스 생성 거부 사유와 같은 두 함수**에서 오는가.
  · 표에 있는 등급에는 안 붙는가(새로 시끄러워진 회 0건).
  · ★권한 값은 0줄 변경★ — 사람이 정할 몫(`ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`)을 안 건드렸다.
  · ★「올려 준다」는 약속이 0글자인가★ (§178 — 없는 정책을 말하지 않는다)
"""
import inspect

import pytest

from app.services.instance_manager import (
    LICENSE_TIERS,
    get_max_instances,
    is_mock_only,
    unknown_grade_tier,
    unknown_grade_tier_note,
)

#: 소스에 실재하는 «등급 미상» 값(`admin_payment.py` · `admin_members.py`).
UNGRADED = "paid"

KNOWN_GRADES = ["trial", "starter", "pro", "vip", "gold", "platinum", "diamond", "master"]


def _license_route_source() -> str:
    from app.api.routes import account as account_routes
    return inspect.getsource(account_routes.my_license)


# ── 응답이 «등급 미상» 을 싣는가 ──────────────────────────────────

def test_route_marks_whether_the_grade_was_missing_from_the_tier_table():
    src = _license_route_source()
    assert "unknown_grade_tier" in src
    assert "unknown_grade_tier_note" in src
    # `limits` 바로 밑 칸으로 실린다 — `order_limits` 안이 아니다(다른 표다).
    assert "_unknown_tier" in src and "_unknown_tier_note" in src


def _code_lines(src: str) -> str:
    """주석을 걷어낸 **실행되는 줄**만. 이 파일의 주석은 표 이름을 설명으로 적는다."""
    out = []
    for line in src.splitlines():
        stripped = line.strip()
        if stripped.startswith("#"):
            continue
        out.append(line)
    return "\n".join(out)


def test_route_does_not_invent_its_own_tier_table():
    """★화면 전용 판정을 새로 짓지 않았다★ 거부 사유가 쓰는 그 두 함수뿐이다."""
    code = _code_lines(_license_route_source())
    assert "LICENSE_TIERS" not in code


def test_route_keeps_the_two_tables_apart():
    """주문 금액 한도표(`order_limits`)의 칸을 권한 쪽 근거로 돌려쓰지 않는다."""
    src = _license_route_source()
    # 둘 다 살아 있어야 한다 — 하나로 합치면 표가 갈라지는 날 거짓이 된다.
    assert "limits_for_license_type" in src
    assert "unknown_grade_text" in src


# ── 표에 있는 등급: 아무 말도 붙지 않는다 ─────────────────────────

@pytest.mark.parametrize("known", KNOWN_GRADES)
def test_known_grades_get_no_note(known):
    assert known in LICENSE_TIERS, known
    assert unknown_grade_tier(known) is None
    assert unknown_grade_tier_note(known) == ""


def test_no_license_row_is_silent_too():
    """라이센스 행이 없으면 `license_type` 이 `"trial"` 이다 — 그 회도 조용하다."""
    for empty in (None, "", "   "):
        assert unknown_grade_tier(empty) is None
        assert unknown_grade_tier_note(empty) == ""


# ── 표에 없는 등급: 원인을 말한다 ─────────────────────────────────

def test_ungraded_paid_member_is_told_why_not_to_upgrade():
    assert unknown_grade_tier(UNGRADED) == UNGRADED
    note = unknown_grade_tier_note(UNGRADED)
    assert note.strip()
    assert UNGRADED in note
    assert "고객센터" in note


def test_note_never_tells_a_paying_customer_to_upgrade():
    """★이것이 이 조각의 전부다★ 돈을 낸 고객에게 «업그레이드» 를 말하지 않는다."""
    note = unknown_grade_tier_note(UNGRADED)
    for forbidden in ("업그레이드", "스타터 이상", "올려", "상향"):
        assert forbidden not in note, forbidden


def test_note_promises_nothing(
):
    """§178 — 없는 정책을 말하지 않는다. 「열어 준다·즉시·자동으로」가 0글자다."""
    note = unknown_grade_tier_note(UNGRADED)
    for forbidden in ("즉시", "자동으로", "열어 드립니다", "해결됩니다"):
        assert forbidden not in note, forbidden


# ── 권한 값은 0줄 변경 ────────────────────────────────────────────

def test_tier_values_are_untouched():
    """★한 개도 열어 주지 않았다★ 사람이 정할 몫(`ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`)은 그대로다."""
    assert is_mock_only(UNGRADED) is True
    assert get_max_instances(UNGRADED) == 1
    # 표에 있는 등급도 종전 그대로다.
    assert is_mock_only("trial") is False
    assert get_max_instances("trial") is None


def test_same_words_as_the_instance_creation_refusal():
    """★거부 사유와 화면이 **같은 한 벌**을 쓴다★ 상담이 갈라질 수 없다."""
    from app.services import instance_manager
    src = inspect.getsource(instance_manager.InstanceManager._check_license_limit)
    assert "unknown_grade_tier_note" in src
