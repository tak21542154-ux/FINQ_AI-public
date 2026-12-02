# -*- coding: utf-8 -*-
"""만료 예고 알림이 «고객이 산 등급 이름» 을 그대로 부르는지 못질한다 (2026-10-01).

── 무엇이 깨져 있었나 ──────────────────────────────────────────────────────
`license_reminder` 는 **제 이름표 넷**(`TYPE_LABELS` = trial·starter·pro·vip)을
들고 있었고, 「내 라이선스」 화면이 쓰는 한 벌(`instance_manager.get_license_label`)과
**이름이 서로 달랐다.** 아홉 값을 틀어 재니 **여덟이 어긋났다**(`trial` 만 같았다).

★돈을 낸 고객이 그 어긋남을 읽는다★ 골드(500만원) 결제의 라이선스 종류는
`starter` 다(`GRADE_TO_LICENSE_TYPE['gold']`). 그 고객의 화면은 「🥇 골드」인데
연장을 권하는 알림은 「등급: 🥉 스타터」였다 — 자기가 산 적 없는 동메달 등급이다.
그리고 월요금·이관 유료회원(`"paid"`) **전원**은 「등급: paid」를 읽었다.

★이 시험이 막는 것★ 이름표가 **다시 두 벌이 되는 것**. 한쪽만 고쳐 놓고 초록을
보는 일이 이 결함의 원인이었다.
"""
from __future__ import annotations

import inspect

import pytest

from app.services import license_reminder as lr
from app.services.instance_manager import LICENSE_TIERS, get_license_label
from app.services.license_reminder import NO_GRADE_PLACEHOLDER, _grade_label


#: `License.type` 에 **실제로** 들어오는 값 전부.
#:   여덟은 권한표(`LICENSE_TIERS`)의 키이고 `"paid"` 는 어드민 결제 등록·이관
#:   유료회원이 적는 값이다(`UNGRADED_LICENSE_TYPE`·`MIGRATED_LICENSE_TYPE`).
ALL_TYPES = (
    "trial", "master", "gold", "platinum",
    "starter", "pro", "vip", "diamond", "paid",
)


# ── 한 벌인가 ───────────────────────────────────────────────────────────────
def test_이름표가_두_벌이_아니다():
    """★이 파일이 제 등급 이름표를 다시 들면 빨강이다★"""
    assert not hasattr(lr, "TYPE_LABELS"), (
        "`license_reminder` 가 제 등급 이름표를 다시 들었다 — "
        "`get_license_label` 한 벌만 써야 두 자리가 갈라지지 않는다"
    )


def test_화면이_쓰는_함수를_그대로_부른다():
    """새 이름을 짓지 않았다 — 베끼면 다음 회차에 또 갈라진다."""
    src = inspect.getsource(lr._grade_label)
    assert "get_license_label" in src, "화면이 쓰는 한 벌을 부르지 않는다"


#: 어긋나 있던 **옛 이름표** 넷. ★어느 등급도 이 글자를 받지 않아야 한다★
#:   (`trial` 칸만 화면과 같아서 살아남는다 — 아래 시험이 따로 못 박는다.)
GONE_LABELS = ("🥉 스타터", "🏆 프로", "💎 VIP")


@pytest.mark.parametrize("license_type", ALL_TYPES)
def test_옛_이름표가_고객에게_나가지_않는다(license_type):
    """★소스가 아니라 «나가는 글자» 를 센다★

    주석이 옛 이름을 인용하는 것은 막지 않는다(이 파일도 인용한다) — 막는 것은
    그 글자가 **고객이 읽는 값**으로 돌아오는 것이다.
    """
    assert _grade_label(license_type) not in GONE_LABELS, (
        f"«{license_type}» 가 아직 옛 이름표를 받는다"
    )


@pytest.mark.parametrize("license_type", ALL_TYPES)
def test_아홉_등급이_화면과_같은_이름을_받는다(license_type):
    """★여덟이 어긋났던 자리다 — 전부 같아야 한다★"""
    assert _grade_label(license_type) == get_license_label(license_type), (
        f"«{license_type}» 의 알림 이름과 화면 이름이 다르다"
    )


# ── 돈을 낸 고객이 읽는 글 ──────────────────────────────────────────────────
@pytest.mark.parametrize("grade,price,expected", [
    ("gold", 5000000, "🥇 골드"),
    ("platinum", 8000000, "🥈 플래티넘"),
    ("diamond", 11000000, "💎 다이아"),
])
def test_결제한_등급_이름을_그대로_부른다(grade, price, expected):
    """★결제 등급 → 라이선스 종류 → 알림 이름이 한 줄로 이어지는지★"""
    from app.services.virtual_account import GRADE_TO_LICENSE_TYPE, LICENSE_PRICES

    assert LICENSE_PRICES[grade] == price, "가격표가 바뀌었다 — 시험을 다시 읽어라"
    license_type = GRADE_TO_LICENSE_TYPE[grade]
    assert _grade_label(license_type) == expected


def test_골드_고객이_동메달_스타터를_읽지_않는다():
    """★이 결함의 그 고객이다 — 500만원을 내고 「🥉 스타터」를 읽었다★"""
    from app.services.virtual_account import GRADE_TO_LICENSE_TYPE

    label = _grade_label(GRADE_TO_LICENSE_TYPE["gold"])
    assert "🥉" not in label and "스타터" not in label, f"동메달 등급을 아직 읽는다: {label}"


def test_유료회원이_영문_키를_읽지_않는다():
    """월요금 결제·이관 유료회원 **전원**이 「등급: paid」를 읽고 있었다."""
    from app.api.routes.admin_members import MIGRATED_LICENSE_TYPE
    from app.api.routes.admin_payment import UNGRADED_LICENSE_TYPE

    for key in {UNGRADED_LICENSE_TYPE, MIGRATED_LICENSE_TYPE}:
        label = _grade_label(key)
        assert label == "유료", f"«{key}» 가 「{label}」 로 나간다"
        # ★없는 등급으로 위장하지 않는다(§178)★ 어느 등급인지는 사람이 정할 몫이다.
        assert label not in ("🥇 골드", "🥈 플래티넘", "💎 다이아", "🎯 무료체험")


@pytest.mark.parametrize("license_type", ["master", "gold", "platinum", "diamond"])
def test_영문_키가_더_이상_새지_않는다(license_type):
    """넷은 이름표에 칸이 아예 없어 **영문 키**가 그대로 나갔다."""
    label = _grade_label(license_type)
    assert label != license_type, f"«{license_type}» 가 영문 키로 나간다"
    assert label == LICENSE_TIERS[license_type]["label"]


# ── 잃는 것이 0건인가 ───────────────────────────────────────────────────────
def test_무료체험은_종전_글자_그대로다():
    """★아홉 중 유일하게 맞던 칸 — 한 글자도 바뀌면 안 된다★"""
    assert _grade_label("trial") == "🎯 무료체험"


@pytest.mark.parametrize("empty", [None, "", "   ", "\t"])
def test_등급을_못_읽으면_자리표시자다(empty):
    """★이름을 지어내지 않는다(§178)★ 종전 동작(「—」)과 같다."""
    assert _grade_label(empty) == NO_GRADE_PLACEHOLDER == "—"


def test_모르는_등급은_받은_것을_그대로_돌려준다():
    """★「골드」로 위장하지 않는다★ `grade_names.of` 가 지키는 규율 그대로."""
    assert _grade_label("ghost_tier") == "ghost_tier"


# ── 한 통 안에서 같은 말을 하는가 ───────────────────────────────────────────
def test_알림함_본문이_같은_이름을_싣는다():
    """알림함·바깥 채널(embed)·화면이 **한 사건을 한 가지로** 말해야 한다."""
    label = _grade_label("starter")
    content = lr._inbox_content("본문입니다", label, "2026-10-08", -1)
    assert f"등급: {label}" in content
    assert "스타터" not in content


def test_발송부가_도우미를_쓴다():
    """★제 표를 다시 뒤지지 않는지★ — 배선이 빠지면 고침이 안 나간다."""
    src = inspect.getsource(lr.send_one_reminder)
    assert "_grade_label(" in src, "발송부가 한 벌을 부르지 않는다"
    assert "TYPE_LABELS" not in src
