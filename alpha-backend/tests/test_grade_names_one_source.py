"""고객이 «돈을 낼 때 읽는 등급 이름» 을 못질한다 (2026-09-17).

── 앞 회차가 상호만 고쳤다 ─────────────────────────────────────────────────
`9557f8579` 가 결제·입금 주문명의 상호를 「알파시스템」→「핀큐AI」로 바꿨다.
그런데 고친 **바로 그 줄**이 이랬다.

    "ordNm": f"핀큐AI {grade} 라이센스"

`grade` 는 ``gold`` 같은 **영문 키**다. 상호는 맞았지만 등급은 여전히 고객이
모르는 말이라, 입금 통장에는 **「핀큐AI gold 라이센스」** 가 찍혔다.

한글 이름표는 **이미 두 벌** 있었다(`deposit_telegram_bot` · `weekly_report`).
세 번째를 만들지 않고 `grade_names` 한 벌로 모았다.

── 같이 고친 것 ───────────────────────────────────────────────────────────
수기 모드 안내가 **지어낸 계좌번호**를 돌려주고 있었다 —
「국민은행 123-456-789012 (주)레벨인베스트먼트」. 번호는 자리표시자였고 상호는
오타였다(정본 ㈜라벨인베스트먼트 · 사업자등록번호 222-87-00902).
★지금 이 값을 읽는 화면은 없다★ 그래서 「고객이 가짜 계좌를 보고 있었다」 는
아니다. 다만 이 경로가 화면에 붙는 순간 그렇게 된다.
"""
from __future__ import annotations

import inspect

import pytest

from app.services import grade_names
from app.services.grade_names import GRADE_NAMES, license_order_name, of


# ── 한 벌인가 ───────────────────────────────────────────────────────────────
def test_등급_이름표가_한_벌이다():
    """★두 벌이면 한쪽만 고쳐 놓고 초록을 볼 수 있다★"""
    from app.services.deposit_telegram_bot import GRADE_LABEL as bot
    from app.services.weekly_report import GRADE_LABEL as weekly

    assert bot is GRADE_NAMES, "입금 봇이 제 표를 따로 들고 있다"
    assert weekly is GRADE_NAMES, "주간 리포트가 제 표를 따로 들고 있다"


#: 이 표에서 **빠지면 안 되는** 일곱 — 결제 등급만 남기면 체험·스타터·프로·VIP
#: 자리가 영문 키를 내보낸다. ★이것은 바닥선이지 천장이 아니다★ 칸이 늘어나는 것은
#: 막지 않는다(2026-09-30 에 `paid` 가 늘었다 — 아래 시험이 그 까닭을 든다).
MUST_KEEP = {
    "trial": "체험", "starter": "스타터", "pro": "프로", "vip": "VIP",
    "gold": "골드", "platinum": "플래티넘", "diamond": "다이아",
}


def test_칸을_줄이지_않았다():
    """★결제 등급만 남기면 체험·스타터·프로·VIP 자리가 영문 키를 내보낸다★"""
    missing = {k: v for k, v in MUST_KEEP.items() if GRADE_NAMES.get(k) != v}
    assert not missing, f"이름표가 사라졌거나 바뀌었다: {missing}"


def test_돈을_낸_회원의_등급_미상_칸이_있다():
    """`License.type` 에 실제로 들어오는 `"paid"` — 어드민 결제 등록·이관 유료회원.

    이 칸이 없으면 `account.py` 의 「내 라이선스」가 영문 키 `paid` 를 그대로 그린다.
    ★어느 «등급» 인지는 여전히 사람이 정할 몫이라 골드·플래티넘·다이아로 위장하지
    않는다★ — 「유료」는 등급이 아니라 «돈은 냈고 등급은 모른다» 는 사실이다.
    """
    from app.api.routes.admin_members import MIGRATED_LICENSE_TYPE
    from app.api.routes.admin_payment import UNGRADED_LICENSE_TYPE

    for key in {UNGRADED_LICENSE_TYPE, MIGRATED_LICENSE_TYPE}:
        assert of(key) == "유료"
        assert of(key) not in ("골드", "플래티넘", "다이아", "체험")


# ── 주문명 ──────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(
    "grade, expect",
    [
        ("gold", "핀큐AI 골드 라이선스"),
        ("platinum", "핀큐AI 플래티넘 라이선스"),
        ("diamond", "핀큐AI 다이아 라이선스"),
        ("GOLD", "핀큐AI 골드 라이선스"),
        (" gold ", "핀큐AI 골드 라이선스"),
    ],
)
def test_주문명이_고객이_읽는_말로_나간다(grade, expect):
    assert license_order_name(grade) == expect


def test_모르는_등급을_지어내지_않는다():
    """★§178★ 없는 등급을 「골드」로 위장하면 고객이 낸 돈과 받은 것이 어긋난다."""
    assert of("starter") == "스타터"
    assert of("legendary") == "legendary"
    assert license_order_name("legendary") == "핀큐AI legendary 라이선스"
    assert license_order_name(None) == "핀큐AI 라이선스"
    assert license_order_name("") == "핀큐AI 라이선스"


def test_가상계좌가_이_한_벌을_실제로_쓴다():
    """★안 쓰면 위 단언은 전부 헛돈다★"""
    from app.services import virtual_account

    src = inspect.getsource(virtual_account)
    assert "license_order_name(grade)" in src, "주문명이 아직 제 손으로 글자를 짓는다"
    assert '"ordNm": f"' not in src, "f-string 으로 주문명을 다시 짓고 있다"


def test_영문_등급이_주문명에_남지_않는다():
    """변이 확인 — 결제 등급 전부를 태워 본다."""
    for key in ("gold", "platinum", "diamond"):
        name = license_order_name(key)
        assert key not in name.lower(), f"영문 키가 그대로 나간다: {name}"
        assert name.startswith("핀큐AI ")


def test_주문번호_접두어는_건드리지_않았다():
    """★식별자는 이름이 아니다★ `ALPHA…` 는 결제 대사 키다 — 바꾸면 옛 기록과 끊긴다."""
    from app.services import virtual_account

    assert 'f"ALPHA{customer_id}' in inspect.getsource(virtual_account), (
        "주문번호 접두어가 바뀌었다 — 옛 입금 기록과 대사가 끊긴다"
    )


# ── 수기 안내 ───────────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_수기_안내가_계좌번호를_지어내지_않는다():
    from app.services import virtual_account as va

    r = await va.issue_virtual_account(1, "홍길동", "gold", None)
    assert r["ok"] is True and r["mode"] == "manual", "세틀뱅크 미설정이면 수기 모드여야 한다"
    info = r["bank_info"]
    assert "123-456-789012" not in info, "자리표시자 계좌번호를 고객 응답에 넣지 않는다"
    assert "레벨인베스트먼트" not in info, "상호 오타 — 정본은 ㈜라벨인베스트먼트다"
    assert "어드민" in info, "빈 상태면 «어디서 받는지» 를 적어야 한다(§178)"


def test_상호_오타가_고객_문자열에_남지_않았다():
    """★주석이 아니라 «나가는 글» 을 잰다★

    경위를 적은 주석에는 옛 오타가 그대로 적혀 있다(그래야 되짚을 수 있다).
    주석까지 위반으로 세면, 사실을 기록한 것을 벌하는 셈이 된다.
    """
    import ast

    from app.services import virtual_account

    tree = ast.parse(inspect.getsource(virtual_account))
    bad = [
        n.value
        for n in ast.walk(tree)
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and "레벨인베스트" in n.value
    ]
    assert not bad, f"상호 오타가 문자열에 남아 있다 — 정본은 ㈜라벨인베스트먼트다: {bad}"
