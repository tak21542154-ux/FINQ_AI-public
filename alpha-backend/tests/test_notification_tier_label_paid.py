"""메일·푸시·알림함의 등급 이름이 「내 라이선스」 화면과 같은 한 벌을 쓰는가.

── 무엇을 못 박나 (2026-10-01 · BACKLOG `ᵈʳᵛ-ʳᵐᵈᵏᵃᵉˡᵃᵇᵉˡ¹` ㈐⑴) ────────────────
`notification_service._tier_label` 은 `LICENSE_TIERS`(여덟 낱말) **만** 보고 있었다.
그런데 `License.type` 에는 그 밖의 값이 **실제로** 들어온다 — `"paid"` 다
(`admin_payment.UNGRADED_LICENSE_TYPE` = 등급을 안 적은 월요금 결제 ·
 `admin_members.MIGRATED_LICENSE_TYPE` = 이관 유료회원 **전원**).
그래서 그 고객에게 나가는 글에서 **등급이 통째로 빠졌다** ::
  · 만료 예고 메일 제목·표·알림함 · 결제 확인 메일 제목·표·푸시·알림함
★한 화면 안에서 갈라져 보였다★ 만료 예고를 알림함에 적는 길이 둘이라
(`trial_expiry_scheduler` ↔ `license_reminder`), 앞 조각(`ef7ec739e`)이 뒤쪽을
화면과 맞춘 뒤로 같은 고객의 같은 알림함에 「등급: 유료」 가 있는 줄과 **없는 줄**이
나란히 섰다. 그리고 「내 라이선스」 화면은 「유료」라고 말한다.
★«모르면 뺀다» 는 종전 그대로여야 한다★ 어느 표에도 없는 값은 여전히 빈 문자열이고
부르는 자리가 그 줄을 **아예 뺀다** — 고객이 읽는 메일에 영문 키를 흘리지 않는다.
"""
from __future__ import annotations

import pytest

from app.services import grade_names
from app.services.instance_manager import LICENSE_TIERS, get_license_label
from app.services.license_reminder import _grade_label
from app.services.notification_service import (
    _expired_template,
    _expiry_inbox_content,
    _expiry_warning_subject,
    _expiry_warning_template,
    _payment_confirmed_inbox_content,
    _payment_confirmed_subject,
    _payment_confirmed_template,
    _tier_label,
)

#: `License.type` 에 실제로 들어오는 값 전부 — 여덟 tier + `"paid"`.
ALL_TYPES = sorted(LICENSE_TIERS.keys()) + ["paid"]

#: 등급 이름을 쓰지 않는 자리(어느 표에도 없는 값) — 종전과 같이 줄을 뺀다.
UNKNOWN_TYPES = ["weird_grade", "enterprise", "zzz"]


# ──────────────────────────────────────────────────────────
# ① 이 파일은 제 이름표를 들지 않는다 — 화면이 쓰는 한 벌을 그대로 쓴다
# ──────────────────────────────────────────────────────────

@pytest.mark.parametrize("license_type", ALL_TYPES)
def test_tier_label_matches_my_license_screen(license_type):
    """아홉 값 전부 — 메일 등급 이름 == 「내 라이선스」 화면 등급 이름."""
    assert _tier_label(license_type) == get_license_label(license_type), (
        f"{license_type!r}: 메일과 화면의 등급 이름이 갈라졌다"
    )


@pytest.mark.parametrize("license_type", ALL_TYPES)
def test_tier_label_matches_expiry_reminder(license_type):
    """아홉 값 전부 — 메일 등급 이름 == 어드민 만료 예고(`license_reminder`) 이름.

    같은 고객의 **같은 알림함**에 두 길로 줄이 적힌다. 갈라지면 한 사건이 두
    가지로 읽힌다.
    """
    assert _tier_label(license_type) == _grade_label(license_type), (
        f"{license_type!r}: 두 만료 예고 경로의 등급 이름이 갈라졌다"
    )


def test_paid_label_is_the_name_this_repo_already_uses():
    """★`"paid"` 는 «모르는 값» 이 아니다★ 이 저장소가 이미 쓰는 이름을 쓴다."""
    assert grade_names.GRADE_NAMES["paid"] == "유료"
    assert _tier_label("paid") == "유료"


def test_paid_label_is_not_disguised_as_a_bought_grade():
    """★없는 등급으로 위장하지 않는다(§178)★ 골드·플래티넘·다이아가 아니다."""
    label = _tier_label("paid")
    for disguise in ("골드", "플래티넘", "다이아", "무료체험", "스타터", "프로", "VIP"):
        assert disguise not in label


def test_paid_label_does_not_leak_the_english_key():
    """영문 키 「paid」 가 고객이 읽는 글에 그대로 새지 않는다."""
    assert "paid" not in _tier_label("paid").lower()


@pytest.mark.parametrize("raw", ["paid", "PAID", " Paid ", "  paid"])
def test_paid_label_is_case_and_space_insensitive(raw):
    """`License.type` 의 대소문자·공백이 등급 이름을 바꾸지 않는다."""
    assert _tier_label(raw) == "유료"


# ──────────────────────────────────────────────────────────
# ② «모르면 뺀다» 는 종전 그대로다 — 메일에 영문 키를 흘리지 않는다
# ──────────────────────────────────────────────────────────

@pytest.mark.parametrize("license_type", UNKNOWN_TYPES)
def test_unknown_type_still_yields_empty_label(license_type):
    """어느 표에도 없는 값은 종전과 같이 빈 문자열이다."""
    assert _tier_label(license_type) == ""


@pytest.mark.parametrize("license_type", UNKNOWN_TYPES)
def test_unknown_type_row_is_omitted_not_blank(license_type):
    """모르는 회에는 「등급」 줄·행이 **아예 없다**(빈칸을 그리지 않는다)."""
    inbox = _expiry_inbox_content("본문", "FINQ-X", license_type, "2026-10-20")
    assert "등급:" not in inbox
    html = _expiry_warning_template("홍길동", 3, "FINQ-X", license_type)
    assert "이용 등급" not in html
    assert license_type not in html
    subject = _expiry_warning_subject(3, license_type)
    assert license_type not in subject


@pytest.mark.parametrize("license_type", ["", "   ", None])
def test_blank_type_yields_empty_label(license_type):
    """비어 있으면 종전과 같이 빈 문자열이다."""
    assert _tier_label(license_type) == ""


# ──────────────────────────────────────────────────────────
# ③ 돈을 낸 고객(`"paid"`)이 읽는 자리 여덟 — 등급이 실제로 적히는가
# ──────────────────────────────────────────────────────────

def test_paid_expiry_inbox_row_names_the_grade():
    """만료 예고 알림함 — 종전엔 「등급」 줄이 아예 없었다."""
    content = _expiry_inbox_content(
        "만료되면 시스템 트레이딩이 정지됩니다.", "FINQ-X", "paid", "2026-10-20"
    )
    assert "등급: 유료" in content


def test_paid_expiry_subject_names_the_grade():
    """만료 예고 메일 제목 — 받은 편지함 첫 줄에 등급이 선다."""
    subject = _expiry_warning_subject(3, "paid")
    assert "유료" in subject
    assert "구독 갱신 3일 전" in subject


def test_paid_expiry_mail_has_a_grade_row():
    """만료 예고 메일 표 — 「이용 등급 | 유료」 행이 생긴다."""
    html = _expiry_warning_template("홍길동", 3, "FINQ-X", "paid")
    assert "이용 등급" in html
    assert "유료" in html


def test_paid_expired_mail_names_the_grade():
    """만료 완료 메일 — 「이용하시던 유료 구독 …」."""
    html = _expired_template("홍길동", "paid")
    assert "유료" in html


def test_paid_payment_confirmed_subject_names_the_grade():
    """결제 확인 메일 제목 — 돈이 닿았다는 **유일한 영수증**의 첫 줄이다."""
    assert "유료" in _payment_confirmed_subject("paid", is_new=False)
    assert "유료" in _payment_confirmed_subject("paid", is_new=True)


def test_paid_payment_confirmed_mail_has_a_grade_row():
    """결제 확인 메일 표 — 「등급 | 유료」 행이 생긴다."""
    html = _payment_confirmed_template(
        "홍길동", "FINQ-X", "paid", "2026-11-01", is_new=False, prev_end_date="2026-10-01"
    )
    assert "등급" in html
    assert "유료" in html


def test_paid_payment_confirmed_inbox_row_names_the_grade():
    """결제 확인 알림함 — 앱 안에서 **다시 볼 수 있는** 유일한 자리다."""
    content = _payment_confirmed_inbox_content(
        "본문", "FINQ-X", "paid", "2026-11-01", ""
    )
    assert "등급: 유료" in content


# ──────────────────────────────────────────────────────────
# ④ 고객이 잃는 것이 0건이다 — 종전 글자가 한 자도 안 바뀐 것을 센다
# ──────────────────────────────────────────────────────────

def test_trial_wording_is_byte_for_byte_unchanged():
    """무료체험 고객의 글은 **한 글자도** 안 바뀐다."""
    assert _tier_label("trial") == "🎯 무료체험"
    assert _expiry_warning_subject(3, "trial") == (
        "⚠️ 핀큐AI 체험 종료 3일 전 — 지금 업그레이드하세요"
    )
    assert _expiry_inbox_content("x", "FINQ-X", "trial", "2026-10-20") == (
        "x\n\n라이센스 키: FINQ-X\n등급: 🎯 무료체험\n만료일: 2026-10-20"
    )


@pytest.mark.parametrize(
    "license_type,expected",
    [
        ("trial", "🎯 무료체험"),
        ("starter", "🥇 골드"),
        ("pro", "🥈 플래티넘"),
        ("vip", "💎 다이아"),
        ("master", "👑 마스터"),
        ("gold", "🥇 골드 (500만)"),
        ("platinum", "🥈 플래티넘 (800만)"),
        ("diamond", "💎 다이아 (1100만)"),
    ],
)
def test_eight_tiers_keep_their_exact_names(license_type, expected):
    """표에 있는 여덟 등급은 종전 이름 **그대로** — 이 조각이 닿는 것은 `"paid"` 뿐이다."""
    assert _tier_label(license_type) == expected


def test_only_paid_changed_among_all_real_types():
    """★센다★ 아홉 값 가운데 종전과 달라지는 것은 `"paid"` **하나뿐**이다.

    종전 구현(=`LICENSE_TIERS` 만 보던 것)을 그대로 재현해 맞대어 본다.
    """
    def _old(license_type):
        key = str(license_type or "").strip().lower()
        if not key:
            return ""
        meta = LICENSE_TIERS.get(key)
        if not isinstance(meta, dict):
            return ""
        return str(meta.get("label") or "")

    changed = [t for t in ALL_TYPES if _old(t) != _tier_label(t)]
    assert changed == ["paid"], f"바뀐 값이 `paid` 말고 더 있다: {changed}"


def test_no_upgrade_promise_was_added():
    """★없는 정책을 말하지 않는다(§178)★ 「올려·상향」을 0글자 더하지 않았다.

    `"paid"` 가 **어느 한도·권한인가**는 여전히 사람이 정할 몫이다
    (`ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`). 이 조각이 바꾼 것은 고객이 읽는 **등급 이름** 하나뿐이다.
    """
    label = _tier_label("paid")
    for word in ("올려", "상향", "업그레이드", "즉시", "자동으로"):
        assert word not in label
