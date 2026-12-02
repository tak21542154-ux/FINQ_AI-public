"""만료 안내가 «체험» 과 «유료 갱신» 을 가르는지 못질한다.

── 왜 이 파일이 생겼나 ──────────────────────────────────────────────────────
2026-09-16. 발송기 `trial_expiry_scheduler` 는 **활성 라이센스 전수**를 돈다 —
체험만이 아니라 유료 고객도 같은 길로 지나간다. 그런데 문구는
「⚠️ 알파시스템 체험 종료 N일 전」한 벌뿐이었다. 즉 500만원을 낸 골드 고객이
갱신 사흘 전에 「체험이 끝납니다」를 받았다. 자기 얘기가 아니라고 여겨
갱신을 놓치게 만드는 문구다.

여기서 재는 것은 «등급에 따라 다른 말을 하는가» 하나다.
"""
import inspect

import pytest

from app.services import notification_service as ns
from app.services import trial_expiry_scheduler as sched


PAID_TYPES = ["gold", "platinum", "diamond", "starter", "pro", "vip"]


# ── 제목 ────────────────────────────────────────────────────────────────────

def test_체험_고객_제목은_체험이라고_말한다():
    subject = ns._expiry_warning_subject(3, "trial")
    assert "체험" in subject


@pytest.mark.parametrize("license_type", PAID_TYPES)
def test_유료_고객_제목에는_체험이라는_말이_없다(license_type):
    subject = ns._expiry_warning_subject(3, license_type)
    assert "체험" not in subject, f"{license_type} 고객이 「체험」이라는 말을 듣는다: {subject}"
    assert "갱신" in subject


def test_유료_제목에_가격_꼬리표는_안_붙는다():
    """등급 label 은 「🥇 골드 (500만)」이다 — 받은 편지함 첫 줄이 가격표면 안 된다."""
    assert "(" not in ns._expiry_warning_subject(3, "gold")
    assert "골드" in ns._expiry_warning_subject(3, "gold")


@pytest.mark.parametrize("license_type", PAID_TYPES)
def test_만료_제목도_등급을_가른다(license_type):
    assert "체험" not in ns._expired_subject(license_type)
    assert "체험" in ns._expired_subject("trial")


# ── 본문 ────────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("days_left", [3, 1])
def test_유료_본문에는_체험이라는_말이_없고_등급이_보인다(days_left):
    html = ns._expiry_warning_template("홍길동", days_left, "AL-TEST", "gold")
    assert "체험" not in html
    assert "골드" in html


def test_만료_본문도_등급을_가른다():
    assert "체험" not in ns._expired_template("홍길동", "gold")
    assert "무료체험" in ns._expired_template("홍길동", "trial")


# ── 되돌아가지 않게 ─────────────────────────────────────────────────────────

@pytest.mark.parametrize("unknown", [None, ""])
def test_등급을_못_읽으면_종전대로_체험_문구다(unknown):
    """License.type 기본값이 'trial' 이다. 모르는 회에 「갱신」을 말하지 않는다."""
    assert ns._is_trial_license(unknown) is True
    assert "체험" in ns._expiry_warning_subject(3, unknown)


def test_발송기가_등급을_실제로_넘긴다():
    """문구를 갈라 놔도 발송기가 등급을 안 넘기면 전부 체험 문구로 되돌아간다."""
    src = inspect.getsource(sched._run_expiry_check)
    assert src.count("license_type=") == 3, (
        "D-3 · D-1 · 만료 세 갈래 모두 license_type 을 넘겨야 한다"
    )


def test_컴플라이언스_수익보장_표현이_없다():
    """'수익을 계속 이어가세요' 같은 문구는 금지다(CLAUDE.md 절대원칙)."""
    for html in (
        ns._expiry_warning_template("홍길동", 3, "AL-TEST", "trial"),
        ns._expiry_warning_template("홍길동", 1, "AL-TEST", "gold"),
        ns._expired_template("홍길동", "trial"),
        ns._expired_template("홍길동", "gold"),
    ):
        assert "수익" not in html
        assert "자동매매" not in html
