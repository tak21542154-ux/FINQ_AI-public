"""`/api/account/license` 가 «모의에서 열리는 자산군» 도 말하는지 못질한다.

── 왜 이 파일이 생겼나 ──────────────────────────────────────────────────────
2026-09-16 에뮬레이터 실측. 무료체험 계정으로 폰의 「내 라이선스 › 허용 자산군」을
열었더니 이렇게 떴다:

    🇰🇷 국내주식    🇺🇸 해외주식 🔒    🪙 코인 KR
    ₿ 코인 현물 🔒    ⚡ 코인 선물 🔒

그런데 그 자물쇠 셋은 **모의투자에서 실제로 열려 있다** —
`LICENSE_TIERS['trial']['asset_classes_mock']` 이 다섯 개를 다 담고 있고,
홈페이지는 「무료체험(모의투자)에서도 5개 자산군을 모두 사용해 보실 수 있습니다」
라고 약속한다. 화면이 **가진 것을 없다고 말하고 있었다**(§178).

까닭은 이 라우트였다. `my_license` 가 `get_allowed_asset_classes(license_type)` 를
`is_mock` 없이 불러 **실계좌 기준 목록 하나만** 내려주고 있었다. 폰은 받은 것이
그것뿐이라 나머지를 잠긴 것으로 그릴 수밖에 없었다.

── 이 시험이 지키는 것 ──────────────────────────────────────────────────────
1. 응답에 `asset_classes_mock` 이 있다.
2. 체험은 그 칸에 다섯 자산군이 다 들어 있다.
3. ★기존 칸 `asset_classes` 의 뜻은 안 바뀌었다★ — 실계좌 기준 그대로다.
   (여기가 넓어지면 체험 회원이 **실자금으로** 글로벌 선물을 돌리게 된다.)
4. 모의 확장이 없는 등급은 두 칸이 같다 — 없는 권한을 만들지 않는다.
"""
import pytest

from app.services.instance_manager import (
    LICENSE_TIERS,
    get_allowed_asset_classes,
)

#: 폰 「내 라이선스」가 그리는 다섯 칸(`app/my-license.tsx` 와 짝).
PHONE_ASSET_CLASSES = ["stock", "us_stock", "crypto", "spot", "futures"]


# ── 라우트가 실제로 두 칸을 만드는가 ────────────────────────────────────────
# 라우트 전체를 띄우면 DB·인증이 붙어 이 사실 하나를 재기엔 무겁다. 대신 라우트가
# 쓰는 **바로 그 표현식**을 소스에서 읽어, 두 칸이 거기 적혀 있는지 본다.
def _license_route_source() -> str:
    import inspect
    from app.api.routes import account
    return inspect.getsource(account.my_license)


def test_라우트가_모의_자산군_칸을_내려준다():
    src = _license_route_source()
    assert '"asset_classes_mock"' in src, (
        "`/api/account/license` 응답에 asset_classes_mock 칸이 없다 — "
        "폰은 모의에서 열리는 자산군을 알 길이 없어 전부 자물쇠로 그린다."
    )


def test_라우트가_그_칸을_is_mock_True_로_만든다():
    src = _license_route_source()
    assert "is_mock=True" in src, (
        "asset_classes_mock 칸이 is_mock=True 로 만들어지지 않았다 — "
        "실계좌 목록을 두 번 내려주면 고친 뜻이 없다."
    )


def test_기존_칸은_실계좌_기준_그대로다():
    """★여기가 넓어지면 과금·실자금 사고다★"""
    src = _license_route_source()
    assert '"asset_classes": get_allowed_asset_classes(license_type),' in src, (
        "asset_classes 칸의 뜻이 바뀌었다 — 이 칸은 «실계좌에서 되는 것» 이어야 한다."
    )


# ── 등급별로 두 칸이 무엇이 되는가 ──────────────────────────────────────────
def test_체험은_모의에서_다섯_자산군이_다_열린다():
    mock = get_allowed_asset_classes("trial", is_mock=True)
    assert sorted(mock) == sorted(PHONE_ASSET_CLASSES), (
        f"체험 모의 목록이 다섯 개가 아니다: {mock} — "
        "홈페이지는 「무료체험(모의투자)에서도 5개 자산군을 모두」라고 약속하고 있다."
    )


def test_체험의_실계좌_목록은_좁은_채로_둔다():
    """★안 바꾼 것★ 넓히면 체험 회원이 실자금으로 글로벌 선물을 돌린다."""
    live = get_allowed_asset_classes("trial")
    assert sorted(live) == ["crypto", "stock"], (
        f"체험 실계좌 목록이 바뀌었다: {live} — 이 회차는 «표시» 만 고쳤다."
    )


def test_폰이_그리는_다섯_칸_중_체험에_잠기는_것이_없다():
    """고객 눈에 보이는 결과를 그대로 잰다."""
    live = set(get_allowed_asset_classes("trial"))
    mock = set(get_allowed_asset_classes("trial", is_mock=True))
    locked = [ac for ac in PHONE_ASSET_CLASSES if ac not in live and ac not in mock]
    assert locked == [], f"체험인데 아예 못 쓰는 자산군이 있다: {locked}"


def test_모의에서만_되는_것이_정확히_셋이다():
    live = set(get_allowed_asset_classes("trial"))
    mock = set(get_allowed_asset_classes("trial", is_mock=True))
    mock_only = sorted(ac for ac in PHONE_ASSET_CLASSES if ac not in live and ac in mock)
    assert mock_only == ["futures", "spot", "us_stock"], mock_only


@pytest.mark.parametrize("license_type", ["starter", "pro", "vip"])
def test_모의_확장이_없는_등급은_두_칸이_같다(license_type):
    """★없는 권한을 만들지 않는다★ 유료 등급에 모의 확장을 슬쩍 붙이지 않았다."""
    assert "asset_classes_mock" not in LICENSE_TIERS[license_type], (
        f"{license_type} 에 모의 확장이 생겼다 — 이 회차가 한 일이 아니다."
    )
    live = get_allowed_asset_classes(license_type)
    mock = get_allowed_asset_classes(license_type, is_mock=True)
    assert live == mock


def test_모르는_등급도_터지지_않는다():
    """★2026-10-01 (`ᵈʳᵛ-ᵘⁿᵍʳᵈᵐᶜᵏᵃᶜ`) — 여기 있던 `live == mock` 이 그 결함이었다★

    표에 없는 등급의 **기본값은 체험 기준**이다(이 함수의 `return` 이 처음부터
    `LICENSE_TIERS.get(license_type, LICENSE_TIERS["trial"])` 다). `is_mock` 갈래만
    그 기본값을 안 봐서 모의에서도 둘뿐이었고, 그 고객은 `is_mock_only` 가 True 라
    **모의밖에 못 하는데** 무료체험보다 셋을 적게 받았다. 이제 두 갈래가 같은
    기본값을 본다 — 실계좌 목록은 종전 그대로다(바로 아래에서 센다).
    """
    live = get_allowed_asset_classes("없는등급")
    mock = get_allowed_asset_classes("없는등급", is_mock=True)
    assert isinstance(live, list) and isinstance(mock, list)
    assert live == LICENSE_TIERS["trial"]["asset_classes"]
    assert mock == LICENSE_TIERS["trial"]["asset_classes_mock"]


def test_돌려준_목록을_고쳐도_원본이_안_바뀐다():
    """`list(...)` 로 복사해 주는지 — 호출부가 한 번 건드리면 전 등급이 바뀐다."""
    before = list(LICENSE_TIERS["trial"]["asset_classes_mock"])
    got = get_allowed_asset_classes("trial", is_mock=True)
    got.append("오염")
    assert list(LICENSE_TIERS["trial"]["asset_classes_mock"]) == before
