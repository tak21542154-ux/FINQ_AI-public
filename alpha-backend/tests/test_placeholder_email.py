"""자리채움 메일 주소를 가리는 한 벌 — `app/services/placeholder_email.py`.

★왜 이 시험이 필요한가★ 만료 안내 세 갈래의 문(`if not already_sent and email:`)은
**언제나 열린다** — 가입 경로가 빈 칸을 `.local` 주소로 채우기 때문이다. 그래서
「메일 주소가 등록되어 있다」 와 「메일이 도착한다」 가 **다른 말**인데, 폰 화면은
그 둘을 한 말로 적고 있었다. 이 시험은 ⑴ 가리는 셈 ⑵ ★저장소에 새로 생긴 자리채움
도메인이 표에서 빠지는 것★ ⑶ 응답 칸의 뜻 — 셋을 못 박는다.
"""

import re
from pathlib import Path

import pytest

from app.services.placeholder_email import (
    PLACEHOLDER_EMAIL_DOMAINS,
    is_placeholder_email,
)

APP_DIR = Path(__file__).resolve().parents[1] / "app"


# ── ⑴ 가리는 셈 ────────────────────────────────────────────────────────────
@pytest.mark.parametrize("email", [
    "hong@trial.alpha-system.local",      # auth.py:163
    "01012345678@trial.alpha.local",      # trial.py:440
    "01012345678_hong@trial.alpha.local",  # trial.py:474
    "hong@payment.alpha.local",           # admin_payment.py:192 — ★유료 회원★
    "deleted_7@deleted.alpha-system.local",  # auth.py:332
])
def test_placeholder_addresses_are_unreachable(email):
    """가입 경로가 지어 넣은 주소는 전부 「메일 0통」 이다."""
    assert is_placeholder_email(email) is True


@pytest.mark.parametrize("email", [
    "hong@gmail.com",
    "hong.gil@naver.com",
    "a+tag@sub.example.co.kr",
])
def test_real_addresses_are_left_alone(email):
    """고객이 손으로 적은 주소는 건드리지 않는다 — 화면 글자가 종전 그대로다."""
    assert is_placeholder_email(email) is False


def test_domain_match_is_case_insensitive():
    """메일 도메인은 대소문자를 가리지 않는다(RFC) — 표도 그래야 한다."""
    assert is_placeholder_email("A@Payment.Alpha.Local") is True


@pytest.mark.parametrize("bad", [None, "", "   ", 123, 0, [], {}, True,
                                 "no-at-sign", "@trial.alpha.local"])
def test_unknown_values_stay_silent(bad):
    """★모르면 침묵한다(§178)★ 빈 값·이상한 값에 「보낼 수 없다」고 단정하지 않는다."""
    assert is_placeholder_email(bad) is False


def test_subdomain_is_not_a_placeholder():
    """표에 있는 도메인의 **하위** 도메인은 자리채움이 아니다 — 넓게 잡지 않는다."""
    assert is_placeholder_email("x@sub.trial.alpha.local") is False


def test_every_domain_in_table_is_dot_local():
    """표의 모든 도메인은 `.local` 이어야 한다 — 실제로 배달되는 도메인을
    실수로 「보낼 수 없다」 쪽에 넣으면 고객에게 거짓을 적는다."""
    for d in PLACEHOLDER_EMAIL_DOMAINS:
        assert d.endswith(".local"), d
        assert d == d.lower(), d


# ── ⑵ ★저장소를 훑어 빠진 도메인을 잡는다★ ─────────────────────────────────
def test_no_placeholder_domain_in_sources_is_missing_from_table():
    """★새 가입 경로가 생기면 이 시험이 먼저 빨강이 된다★

    `app/` 안에서 코드가 **지어 만드는** `…@….local` 주소를 전부 긁어, 표에 없는
    도메인이 하나라도 있으면 실패한다. 그 도메인이 빠지면 그 경로로 만들어진 고객은
    화면에서 「메일이 옵니다」 를 그대로 읽는다(영영 안 온다).
    """
    found: dict[str, str] = {}
    pat = re.compile(r"@([A-Za-z0-9.\-]+\.local)\b")
    for py in APP_DIR.rglob("*.py"):
        if "__pycache__" in py.parts or py.name == "placeholder_email.py":
            continue
        text = py.read_text(encoding="utf-8", errors="ignore")
        for ln in text.splitlines():
            stripped = ln.strip()
            # 주석·독스트링 설명줄은 제외 — 실제로 주소를 **만드는** 줄만 센다.
            if stripped.startswith("#") or stripped.startswith("*"):
                continue
            for m in pat.finditer(ln):
                found.setdefault(m.group(1).lower(), f"{py.name}: {stripped[:80]}")

    missing = {d: where for d, where in found.items()
               if d not in PLACEHOLDER_EMAIL_DOMAINS}
    assert not missing, (
        "자리채움 도메인이 표에서 빠졌다 — `PLACEHOLDER_EMAIL_DOMAINS` 에 더해야 "
        f"그 고객 화면이 참을 적는다: {missing}"
    )


def test_table_has_no_dead_entries():
    """표에 있는데 저장소가 더는 만들지 않는 도메인은 **없어야** 한다 —
    죽은 칸을 들고 있으면 다음 사람이 그것을 근거로 읽는다(§178)."""
    blob = "\n".join(
        py.read_text(encoding="utf-8", errors="ignore")
        for py in APP_DIR.rglob("*.py")
        if "__pycache__" not in py.parts and py.name != "placeholder_email.py"
    )
    for d in PLACEHOLDER_EMAIL_DOMAINS:
        assert f"@{d}" in blob, f"표에만 있고 소스에 0건이다: {d}"


# ── ⑶ 응답 칸의 뜻 ─────────────────────────────────────────────────────────
def test_response_field_is_the_negation():
    """`expiry_mail_reachable` 은 이 한 벌의 **반대**다 — 뜻이 뒤집히면 화면이
    「메일이 옵니다」 를 자리채움 고객에게 적는다."""
    src = (APP_DIR / "api" / "routes" / "account.py").read_text(encoding="utf-8")
    assert '"expiry_mail_reachable": not is_placeholder_email(' in src


def test_response_does_not_carry_the_address():
    """★주소를 응답에 싣지 않는다★ 불리언 하나뿐이어야 한다(PII).

    `my_license` 가 돌려주는 dict 에 `"email"` **키**가 없어야 한다 —
    주소를 읽어 가리는 것(`getattr(current_user, "email", ...)`)은 괜찮지만,
    그 값을 화면까지 내려보내면 응답에 PII 가 한 칸 늘어난다.
    """
    src = (APP_DIR / "api" / "routes" / "account.py").read_text(encoding="utf-8")
    body = src.split("def my_license(")[1].split("\ndef ")[0]
    keys = re.findall(r'^\s*"(\w+)"\s*:', body, re.MULTILINE)
    assert "email" not in keys, f"응답에 주소 칸이 생겼다: {keys}"
    assert "expiry_mail_reachable" in keys
