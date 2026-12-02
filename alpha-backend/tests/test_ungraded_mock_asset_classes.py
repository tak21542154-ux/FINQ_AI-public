"""★등급이 «paid» 로만 적힌 고객도 **모의**에서는 무료체험과 같은 자산군을 쓴다★

── 왜 이 파일이 생겼나 (2026-10-01 · `ᵈʳᵛ-ᵘⁿᵍʳᵈᵐᶜᵏᵃᶜ` · 소스로 쟀다 · 추측 0건) ──
`License.type` 에는 `LICENSE_TIERS` 에 없는 값이 **실제로** 들어온다 — `"paid"` 다
(`admin_payment.UNGRADED_LICENSE_TYPE` = 월요금 결제 ·
 `admin_members.MIGRATED_LICENSE_TYPE` = 이관 유료회원 전원).

그 고객은 `is_mock_only("paid") → True` 라 **할 수 있는 것이 모의뿐**이다.
그런데 쟀더니 그 하나뿐인 길에서 무료체험보다 자산군을 **셋** 적게 받고 있었다 ::

    get_allowed_asset_classes("paid",  is_mock=True) → ['stock', 'crypto']
    get_allowed_asset_classes("trial", is_mock=True) → ['stock', 'us_stock',
                                                        'crypto', 'spot', 'futures']

까닭은 `get_allowed_asset_classes` 안에서 **두 갈래의 기본값이 달랐던 것**이다.
마지막 `return` 은 처음부터 `LICENSE_TIERS.get(license_type, LICENSE_TIERS["trial"])`
— 즉 「표에 없는 등급은 체험 기준」이 이 함수가 적어 둔 기본값이다. 그런데
`is_mock` 갈래만 `.get(license_type, {})` 여서 그 기본값을 안 봤다.

★그래서 제품이 한 말이 거짓이 되어 있었다(§178)★ 같은 고객이 읽는
`unknown_grade_tier_note` 는 「그래서 **체험 기준이 적용된 상태입니다**」 라고
말한다. 모의 자산군만은 체험 기준이 아니었다.

고객이 실제로 막히던 자리 :: `InstanceManager._check_license_limit` 가
`can_use_asset_class(license_type, asset_class, is_mock=is_mock)` 로 거른다 →
「유료 등급은 자산군 'futures' 를 사용할 수 없습니다. 허용 자산군: stock, crypto.…」
(PC `InstanceAddModal`·`Step2Broker`, 폰 `instance-add` 가 글자 그대로 띄운다)

── 이 시험이 지키는 것 ──────────────────────────────────────────────────────
1. 표에 없는 등급의 **모의** 목록 = 체험의 모의 목록.
2. ★실계좌 목록은 0줄 그대로★ — 여기가 넓어지면 실자금이 움직인다.
3. ★`is_mock_only`·`get_max_instances` 도 0줄 그대로★ — 실자금이 걸린
   «사람이 정할 몫» 을 이 조각이 대신 정하지 않았다(BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`).
4. ★표에 있는 등급은 한 곳도 안 바뀌었다★ — 여덟 낱말 전부를 센다.
5. `LICENSE_TIERS` 자체는 안 바뀌었고, 돌려준 목록을 고쳐도 원본이 안 오염된다.
"""
import pytest

from app.services.instance_manager import (
    LICENSE_TIERS,
    can_use_asset_class,
    get_allowed_asset_classes,
    get_max_instances,
    is_mock_only,
    unknown_grade_tier,
    unknown_grade_tier_note,
)

#: `admin_payment` · `admin_members` 가 실제로 적는 값.
UNGRADED = "paid"

#: 폰·PC 「내 라이선스」가 그리는 다섯 칸.
PHONE_ASSET_CLASSES = ["stock", "us_stock", "crypto", "spot", "futures"]


# ── 1. 고친 것 ───────────────────────────────────────────────────────────────
def test_등급_미상도_모의에서는_체험과_같은_자산군이다():
    assert get_allowed_asset_classes(UNGRADED, is_mock=True) == (
        LICENSE_TIERS["trial"]["asset_classes_mock"]
    )


@pytest.mark.parametrize("asset_class", PHONE_ASSET_CLASSES)
def test_등급_미상이_모의에서_막히는_자산군이_0개다(asset_class):
    """`_check_license_limit` 가 쓰는 **바로 그 함수**로 센다."""
    assert can_use_asset_class(UNGRADED, asset_class, is_mock=True) is True


def test_전에_막혔던_셋을_이름으로_못_박는다():
    """해외주식·글로벌 현물·선물 — 이 셋이 전에 모의에서도 잠겨 있었다."""
    for asset_class in ("us_stock", "spot", "futures"):
        assert can_use_asset_class(UNGRADED, asset_class, is_mock=True) is True


def test_빈_값도_같은_기본값을_본다():
    """`License.type` 이 비어 있는 회도 체험 기준 하나로 모인다."""
    for empty in (None, "", "   "):
        assert get_allowed_asset_classes(empty, is_mock=True) == (
            LICENSE_TIERS["trial"]["asset_classes_mock"]
        )


# ── 2·3. 고객이 잃는 것이 0건 · 실자금 경로는 0줄 ────────────────────────────
def test_등급_미상의_실계좌_목록은_0줄_그대로다():
    """★여기가 넓어지면 실자금으로 글로벌 선물이 돈다★"""
    assert get_allowed_asset_classes(UNGRADED) == LICENSE_TIERS["trial"]["asset_classes"]
    assert get_allowed_asset_classes(UNGRADED) == ["stock", "crypto"]


@pytest.mark.parametrize("asset_class", ["us_stock", "spot", "futures"])
def test_등급_미상은_실계좌에서는_여전히_막힌다(asset_class):
    assert can_use_asset_class(UNGRADED, asset_class) is False


def test_실계좌_전용_여부와_인스턴스_수는_0줄_그대로다():
    """★«사람이 정할 몫» 을 이 조각이 대신 정하지 않았다★"""
    assert is_mock_only(UNGRADED) is True      # 실계좌는 한 개도 못 만든다 (그대로)
    assert get_max_instances(UNGRADED) == 1    # 무료체험은 None(무제한) (그대로)


def test_원인을_말하는_문장은_그대로_나간다():
    """권한이 한 칸 맞춰졌다고 «원인 설명» 을 떼지 않는다 —
    실계좌·인스턴스 수는 여전히 체험 기준이라 고객은 까닭을 알아야 한다."""
    assert unknown_grade_tier(UNGRADED) == UNGRADED
    note = unknown_grade_tier_note(UNGRADED)
    assert UNGRADED in note
    for promise in ("올려", "상향", "즉시", "업그레이드", "열어"):
        assert promise not in note, f"없는 정책을 말하고 있다: {promise}"


# ── 4. 표에 있는 등급은 한 곳도 안 바뀌었다 ─────────────────────────────────
@pytest.mark.parametrize("license_type", sorted(LICENSE_TIERS))
def test_표에_있는_등급은_제_표를_그대로_읽는다(license_type):
    tier = LICENSE_TIERS[license_type]
    assert get_allowed_asset_classes(license_type) == tier["asset_classes"]
    expected_mock = tier.get("asset_classes_mock") or tier["asset_classes"]
    assert get_allowed_asset_classes(license_type, is_mock=True) == expected_mock


def test_모의_확장을_가진_등급은_여전히_체험_하나다():
    """★유료 등급에 모의 확장을 슬쩍 붙이지 않았다★ 이 조각이 닿는 것은
    «표에 없는 등급» 과 **모의** 갈래뿐임을 이 셈이 증명한다."""
    with_mock = sorted(k for k, v in LICENSE_TIERS.items() if v.get("asset_classes_mock"))
    assert with_mock == ["trial"], with_mock


# ── 5. 표 자체는 안 바뀐다 ──────────────────────────────────────────────────
def test_돌려준_목록을_고쳐도_원본이_안_바뀐다():
    before = list(LICENSE_TIERS["trial"]["asset_classes_mock"])
    got = get_allowed_asset_classes(UNGRADED, is_mock=True)
    got.append("오염")
    assert list(LICENSE_TIERS["trial"]["asset_classes_mock"]) == before
