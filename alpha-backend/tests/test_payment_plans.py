"""GET /api/payment/plans — 등급 비교표가 서는 바닥 (2026-09-07, 조각 ㉡-3ᵃ)

★무엇을 못박는가★
· 파는 등급마다 **금액과 한도를 함께** 준다(지금까지는 금액뿐이었다).
· 한도는 «결제하면 실제로 받는» 라이선스 종류에서 읽는다 — 같은 이름의
  `LICENSE_TIERS['gold']` 칸이 아니다. 그쪽을 쓰면 고객이 받지 못할 한도를
  광고하게 된다(§178).
· `null`(= 무제한이라고 서버가 **말한** 값)과 「칸 없음」(= 모른다)을 섞지 않는다.
"""
import pytest

from app.api.routes.payment import get_plans
from app.services.instance_manager import LICENSE_TIERS
from app.services.virtual_account import (
    GRADE_TO_LICENSE_TYPE, LICENSE_PERIOD_DAYS, LICENSE_PRICES,
)


@pytest.fixture()
def resp():
    return get_plans()


def test_파는_등급을_전부_준다(resp):
    grades = [p["grade"] for p in resp["plans"]]
    assert grades == list(LICENSE_PRICES.keys())


def test_금액은_요금표_그대로다(resp):
    for plan in resp["plans"]:
        assert plan["price"] == LICENSE_PRICES[plan["grade"]]


def test_기간은_결제_기간표에서_읽는다(resp):
    for plan in resp["plans"]:
        assert plan["period_days"] == LICENSE_PERIOD_DAYS[plan["grade"]]


def test_결제하면_실제로_받는_라이선스_종류를_적는다(resp):
    """★두 어휘를 섞지 않는다★ 등급은 gold, 발급되는 것은 starter 다."""
    for plan in resp["plans"]:
        assert plan["license_type"] == GRADE_TO_LICENSE_TYPE[plan["grade"]]


def test_한도는_등급이름이_아니라_발급되는_종류에서_읽는다(resp):
    """`LICENSE_TIERS['gold']` 는 무제한이지만 골드 고객이 받는 것은 starter 다."""
    gold = next(p for p in resp["plans"] if p["grade"] == "gold")
    assert gold["limits"]["max_instances"] == LICENSE_TIERS["starter"]["max_instances"]
    # 같은 이름의 등급 칸을 실수로 쓰지 않았는지 — 두 값이 실제로 다르다.
    assert LICENSE_TIERS["gold"]["max_instances"] != LICENSE_TIERS["starter"]["max_instances"]


def test_무제한은_null_로_말한다(resp):
    """다이아(=vip)는 인스턴스 무제한이다. 칸을 빼는 것과 다르다."""
    diamond = next(p for p in resp["plans"] if p["grade"] == "diamond")
    assert "max_instances" in diamond["limits"]
    assert diamond["limits"]["max_instances"] is None


def test_내부용_칸은_고객에게_안_나간다(resp):
    """등급 표에는 `label`·`asset_classes_mock` 같은 칸도 있다 — 한도 칸만 낸다."""
    allowed = {
        "max_instances", "ai_monthly_limit", "backtest_monthly_limit",
        "mock_only", "asset_classes",
    }
    for plan in resp["plans"]:
        assert set(plan.get("limits", {})) <= allowed


def test_실전_매매_가능_여부를_빼먹지_않는다(resp):
    """`mock_only` 가 없으면 화면이 실전 매매 가능 여부를 말할 수 없다."""
    for plan in resp["plans"]:
        assert plan["limits"]["mock_only"] is False


def test_결제방식_안내는_prices_와_같은_문장이다(resp):
    from app.api.routes.payment import get_prices
    assert resp["note"] == get_prices()["note"]


def test_한도의_기준을_밝힌다(resp):
    assert "라이선스 종류" in resp["limits_note"]


def test_모르는_등급은_지어내지_않는다(monkeypatch):
    """요금표에만 있고 매핑에 없는 등급 — 한도를 만들어 내지 않는다."""
    import app.services.virtual_account as va
    monkeypatch.setitem(va.LICENSE_PRICES, "titanium", 2_000_000)
    try:
        plan = next(p for p in get_plans()["plans"] if p["grade"] == "titanium")
    finally:
        va.LICENSE_PRICES.pop("titanium", None)
    assert plan["price"] == 2_000_000
    assert plan["license_type"] is None
    # ★칸 자체가 없다★ 빈 dict 로 주면 화면이 「한도 없음」으로 읽는다.
    assert "limits" not in plan
    assert "license_label" not in plan
