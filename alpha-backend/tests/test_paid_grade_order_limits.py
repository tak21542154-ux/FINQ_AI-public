# -*- coding: utf-8 -*-
"""돈을 낸 등급이 «체험판 한도» 로 떨어지지 않는지 잰다 (2026-09-30).

★고객이 겪던 일★ `License.type` 에는 라이선스 어휘(starter·pro·vip)뿐 아니라
**판매 등급 어휘**(gold·platinum·diamond)도 실제로 적힌다 — 지금 운영이 쓰는
수기 입금 확인 경로(`deposit_telegram_bot.py:347` 의 `lic.type = grade`)가 바로
그렇게 적고, 등급을 안 적으면 같은 파일 `:326` 이 **`gold` 를 기본값으로** 쓴다.
그런데 `DEFAULT_LIMITS` 에는 넷(trial·starter·pro·vip)뿐이라
`DEFAULT_LIMITS.get(lic.type, DEFAULT_LIMITS["trial"])` 이 **체험판 한도**로
떨어졌다 — 다이아(1,100만원) 고객이 종목당 50만원 넘는 주문을 거부당했다.

★이 시험이 재는 것★ 「터지는가」가 아니라 ★「한도 숫자가 체험판 것인가」★ 다.
(앞 회차가 배운 것 — 되돌려깨기는 «흔적이 남는가» 로 재야 한다. 여기서는
`per_stock` 값 자체를 보므로 되돌리면 반드시 빨강이 된다.)
"""
import pytest

from app.middleware.order_validator import DEFAULT_LIMITS

# 판매 등급 → 라이선스 어휘. ★이 시험이 지어낸 짝이 아니다★
# `services/virtual_account.py:GRADE_TO_LICENSE_TYPE` 이 쓰는 그 짝이다.
PAID_GRADE_PAIRS = [("gold", "starter"), ("platinum", "pro"), ("diamond", "vip")]


@pytest.mark.parametrize("paid_grade,license_type", PAID_GRADE_PAIRS)
def test_paid_grade_is_known_to_the_limit_table(paid_grade, license_type):
    """판매 등급 어휘가 표에 있어야 한다 — 없으면 조회가 체험판으로 떨어진다."""
    assert paid_grade in DEFAULT_LIMITS, (
        f"{paid_grade!r} 가 한도표에 없다 — "
        f"DEFAULT_LIMITS.get(lic.type, trial) 이 체험판 한도로 떨어진다."
    )


@pytest.mark.parametrize("paid_grade,license_type", PAID_GRADE_PAIRS)
def test_paid_grade_limits_match_its_license_type(paid_grade, license_type):
    """같은 등급을 두 어휘로 부른 고객이 서로 다른 한도를 받으면 안 된다."""
    assert DEFAULT_LIMITS[paid_grade] == DEFAULT_LIMITS[license_type]


@pytest.mark.parametrize("paid_grade,license_type", PAID_GRADE_PAIRS)
def test_paid_grade_is_not_trial_limits(paid_grade, license_type):
    """★핵심★ 돈을 낸 등급이 체험판 한도를 받으면 안 된다."""
    trial = DEFAULT_LIMITS["trial"]
    assert DEFAULT_LIMITS[paid_grade]["per_stock"] > trial["per_stock"], (
        f"{paid_grade} 고객이 체험판 종목당 한도({trial['per_stock']:,}원)에 묶인다."
    )


def test_lookup_uses_paid_grade_not_trial_fallback():
    """실제 조회식 그대로 — 다이아 고객의 종목당 한도가 50만원이 아니어야 한다.

    `order_validator` 두 자리와 `scheduled_strategy_engine._limit_blocks_buy` 가
    쓰는 식과 **같은 꼴**로 조회한다.
    """
    lic_type = "diamond"  # 수기 입금봇이 적는 값
    limits = DEFAULT_LIMITS.get(lic_type, DEFAULT_LIMITS["trial"])
    assert limits["per_stock"] == DEFAULT_LIMITS["vip"]["per_stock"] == 20_000_000
    assert limits is not DEFAULT_LIMITS["trial"]


def test_default_grade_of_deposit_bot_is_covered():
    """입금봇이 등급 없이 만든 라이센스(`type=grade or "gold"`)도 덮여야 한다."""
    limits = DEFAULT_LIMITS.get("gold", DEFAULT_LIMITS["trial"])
    assert limits == DEFAULT_LIMITS["starter"]
    assert limits["per_stock"] == 1_000_000


def test_existing_paid_tiers_are_unchanged():
    """★유료 셋의 숫자는 한 자리도 안 바뀌었다★ (별칭 추가가 고객 한도를 흔들지 않았다)

    체험(trial) 값은 여기서 재지 않는다 — 그 숫자는 사람이 정하는 정책값이라
    `test_license_order_limits_visible.test_limit_numbers_follow_owner_decision` 이 잰다.
    """
    assert DEFAULT_LIMITS["starter"] == {
        "per_stock": 1_000_000, "daily": 3_000_000, "max_stocks": 5, "daily_loss": 300_000}
    assert DEFAULT_LIMITS["pro"] == {
        "per_stock": 5_000_000, "daily": 10_000_000, "max_stocks": 10, "daily_loss": 500_000}
    assert DEFAULT_LIMITS["vip"] == {
        "per_stock": 20_000_000, "daily": 50_000_000, "max_stocks": 20, "daily_loss": 2_000_000}
