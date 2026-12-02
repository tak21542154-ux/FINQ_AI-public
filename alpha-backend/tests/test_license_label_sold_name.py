"""고객에게 보이는 등급 이름이 «실제로 산 이름» 인가 (2026-09-16)

────────────────────────────────────────────────────────────────────────────
회장님 결정 — 「골드·플래티넘·다이아로 통일」
────────────────────────────────────────────────────────────────────────────
이 제품에는 등급 어휘가 두 벌이었다:
  · 파는 이름   — 골드(500만) · 플래티넘(800만) · 다이아(1,100만)
  · 내부 이름   — starter · pro · vip   (`GRADE_TO_LICENSE_TYPE` 이 잇는다)

그런데 **발급되는 라이선스는 내부 이름**이다. 그래서 골드를 산 고객의 앱에
「🥉 스타터」가 떴다 — 고객이 산 적 없는 이름이다. 앱은 서버가 준
`license_label` 을 그대로 그리므로, 고칠 자리는 이 표 한 곳이다.

★이 파일이 지키는 세 가지★
  ① 고객 화면에 **내부 이름이 새어 나가지 않는다**(스타터·프로·VIP 금지).
  ② 이름만 바꾸고 **한도·자산군은 한 줄도 안 바뀐다**(건드리면 과금 사고다).
  ③ 결제 등급과 내부 등급이 **같은 이름**을 낸다 — 고객이 산 것과 받은 것이
     같은 상품이니 화면에서도 같아야 한다.
"""
import pytest

from app.services.instance_manager import LICENSE_TIERS
from app.services.virtual_account import GRADE_TO_LICENSE_TYPE, LICENSE_PRICES


#: 고객 화면에 절대 나오면 안 되는 내부 어휘.
FORBIDDEN_IN_LABEL = ["스타터", "프로", "VIP"]

#: 파는 이름.
SOLD_NAMES = {"gold": "골드", "platinum": "플래티넘", "diamond": "다이아"}


class TestSoldNameOnly:
    @pytest.mark.parametrize("grade,sold", sorted(SOLD_NAMES.items()))
    def test_산_이름이_그대로_보인다(self, grade, sold):
        """골드를 사면 화면에도 「골드」라고 나와야 한다."""
        internal = GRADE_TO_LICENSE_TYPE[grade]
        label = LICENSE_TIERS[internal]["label"]
        assert sold in label, (
            f"{grade} 를 사면 라이선스는 {internal} 로 발급되는데, 그 화면 이름이 "
            f"{label!r} 다 — 고객은 「{sold}」를 샀다."
        )

    @pytest.mark.parametrize("internal", sorted(set(GRADE_TO_LICENSE_TYPE.values())))
    def test_내부_이름이_화면에_새지_않는다(self, internal):
        label = LICENSE_TIERS[internal]["label"]
        leaked = [w for w in FORBIDDEN_IN_LABEL if w in label]
        assert not leaked, (
            f"{internal} 의 화면 이름 {label!r} 에 내부 어휘 {leaked} 가 들어 있다 — "
            f"고객이 산 적 없는 이름이다."
        )

    def test_산_등급과_받은_등급이_같은_이름을_낸다(self):
        """결제 등급 칸과 내부 등급 칸이 다른 이름이면 화면마다 다른 말이 나온다."""
        for grade, internal in sorted(GRADE_TO_LICENSE_TYPE.items()):
            sold = SOLD_NAMES[grade]
            assert sold in LICENSE_TIERS[grade]["label"]
            assert sold in LICENSE_TIERS[internal]["label"], (
                f"{grade}({LICENSE_TIERS[grade]['label']!r}) 와 "
                f"{internal}({LICENSE_TIERS[internal]['label']!r}) 의 이름이 다르다"
            )

    def test_무료체험과_마스터는_그대로다(self):
        """파는 상품이 아닌 둘은 이번 결정과 무관하다 — 건드리지 않았다."""
        assert "무료체험" in LICENSE_TIERS["trial"]["label"]
        assert "마스터" in LICENSE_TIERS["master"]["label"]


class TestLimitsUntouched:
    """★이름만 바꿨다 — 한도를 건드리면 과금 사고다★

    고객이 받는 한도는 `GRADE_TO_LICENSE_TYPE` 을 거쳐 내부 등급 칸에서 읽는다
    (`api/routes/payment.py` 가 그 이유를 적어 두고 일부러 그렇게 한다).
    이름을 고치다 그 값이 흔들리지 않았는지 못박는다.
    """

    #: 이름을 바꾸기 «전» 의 실제 값. 손으로 지어내지 않고 표에서 읽어 박았다.
    #  ★처음엔 지어내서 틀렸다★ 3·500 같은 그럴듯한 수를 적었다가 테스트가
    #  빨강이 됐다 — 실제는 2·200 이었다. 검사기가 제 일을 한 것이고, 틀린 것은
    #  내 기대값이었다. 기대값은 «있어야 할 것» 이 아니라 «실제 있는 것» 이어야 한다.
    EXPECTED = {
        "starter": {"max_instances": 2,    "ai_monthly_limit": 200},
        "pro":     {"max_instances": 5,    "ai_monthly_limit": 500},
        "vip":     {"max_instances": None, "ai_monthly_limit": None},
    }

    @pytest.mark.parametrize("internal", sorted(EXPECTED))
    def test_한도가_그대로다(self, internal):
        tier = LICENSE_TIERS[internal]
        for key, want in self.EXPECTED[internal].items():
            assert tier.get(key) == want, (
                f"{internal} 의 {key} 가 {tier.get(key)!r} 다 — {want!r} 이어야 한다. "
                f"이름을 고치면서 한도가 흔들렸다면 그대로 과금 사고다."
            )

    def test_등급_표_셋이_여전히_맞는다(self):
        """값·기간·플랜이름 표가 어긋나면 팔리는데 라이선스가 안 나간다."""
        assert set(LICENSE_PRICES) == set(GRADE_TO_LICENSE_TYPE)
        for grade, internal in GRADE_TO_LICENSE_TYPE.items():
            assert internal in LICENSE_TIERS, f"{grade} → {internal} 칸이 없다"


class TestLabelIsUsable:
    @pytest.mark.parametrize("key", sorted(LICENSE_TIERS))
    def test_모든_등급에_이름이_있다(self, key):
        label = LICENSE_TIERS[key].get("label")
        assert isinstance(label, str) and label.strip(), (
            f"{key} 에 label 이 없다 — 앱은 이 값을 그대로 그리므로 빈 칸이 뜬다."
        )

    @pytest.mark.parametrize("key", sorted(LICENSE_TIERS))
    def test_이름에_한글이_있다(self, key):
        """영어 코드가 그대로 화면에 뜨면 고객이 못 읽는다."""
        label = LICENSE_TIERS[key]["label"]
        assert any("가" <= ch <= "힣" for ch in label), f"{key}: {label!r} 에 한글이 없다"
