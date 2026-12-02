# -*- coding: utf-8 -*-
"""돈을 낸 회원의 「내 라이선스」가 «🎯 무료체험» 이라고 말했다 (2026-09-30 · §178)

────────────────────────────────────────────────────────────────────────────
무엇이 어긋나 있었나
────────────────────────────────────────────────────────────────────────────
`License.type` 에는 `LICENSE_TIERS` 에 없는 값이 **실제로** 들어온다 — `"paid"` 다.
두 자리가 그 값을 적는다. 둘 다 **돈을 낸 회원**이다 ::
  · `admin_payment.UNGRADED_LICENSE_TYPE`  — 어드민/가계부봇 결제 등록에서
    패키지 가격(500/800/1100만)이 아닌 결제(월요금 등)는 등급을 알 수 없어 이 값이다.
  · `admin_members.MIGRATED_LICENSE_TYPE`  — 구 알파에서 옮겨 온 **이관 유료회원**.

그런데 `api/routes/account.py` 는 등급 이름을 이렇게 읽고 있었다 ::

    tier_meta = LICENSE_TIERS.get(license_type, LICENSE_TIERS["trial"])
    ...
    "license_label": tier_meta.get("label", license_type),

★두 번째 줄의 fallback 은 닿지 않는다★ 첫 줄이 이미 **체험 tier 객체**를 쥐여 주고,
그 객체에는 `label` 이 언제나 있다. 그래서 모르는 등급은 전부 「🎯 무료체험」이 된다.

그 글자는 서버 안에서 안 멈춘다 — PC `licenseBadge`·`myLicenseHead`, 폰
`licenseExpiryBanner`·`licenseHeadNotice` 가 `license_label` 을 **그대로 그린다**.
즉 1년치를 결제한 회원이 자기 화면에서 「🎯 무료체험」을 읽는다.

────────────────────────────────────────────────────────────────────────────
★이 파일이 지키는 것★
────────────────────────────────────────────────────────────────────────────
① 모르는 등급을 **체험으로 위장하지 않는다** — `grade_names` 머리주석이 이미 금한 일.
② 아는 등급 여덟의 이름은 **한 글자도 안 바뀐다**.
③ ★한도는 한 줄도 안 바뀐다★ `paid` 가 어느 한도인지는 여전히 사람이 정할 몫이다
   (BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`). 이 조각은 «거짓말만» 없앤다 — 권한을 열지 않는다.
"""
import inspect

import pytest

from app.api.routes import account
from app.api.routes.admin_members import MIGRATED_LICENSE_TYPE
from app.api.routes.admin_payment import UNGRADED_LICENSE_TYPE
from app.services import grade_names
from app.services.instance_manager import (
    LICENSE_TIERS,
    get_ai_monthly_limit,
    get_backtest_monthly_limit,
    get_license_label,
    get_max_instances,
    is_mock_only,
)

#: 돈을 냈는데 등급이 안 적힌 회원의 `License.type`. 두 경로가 같은 값을 쓴다.
PAID_TYPES = sorted({UNGRADED_LICENSE_TYPE, MIGRATED_LICENSE_TYPE})


class Test돈을낸회원을체험이라고부르지않는다:
    @pytest.mark.parametrize("license_type", PAID_TYPES)
    def test_체험이라고_말하지_않는다(self, license_type):
        label = get_license_label(license_type)
        assert "무료체험" not in label and "체험" not in label, (
            f"{license_type!r} 는 **돈을 낸** 회원의 등급인데 화면 이름이 {label!r} 다 — "
            f"고객은 자기 「내 라이선스」에서 체험판이라고 읽는다(§178)."
        )

    @pytest.mark.parametrize("license_type", PAID_TYPES)
    def test_체험_tier_의_이름표를_빌려오지_않는다(self, license_type):
        assert get_license_label(license_type) != LICENSE_TIERS["trial"]["label"]

    @pytest.mark.parametrize("license_type", PAID_TYPES)
    def test_영문_키가_고객_화면에_새지_않는다(self, license_type):
        label = get_license_label(license_type)
        assert label and not label.isascii(), (
            f"{license_type!r} 의 화면 이름이 {label!r} 다 — 고객이 모르는 말이다."
        )

    @pytest.mark.parametrize("license_type", PAID_TYPES)
    def test_안_산_등급으로_위장하지_않는다(self, license_type):
        """「골드」·「플래티넘」·「다이아」로 적으면 낸 돈과 받은 것이 어긋난다."""
        label = get_license_label(license_type)
        leaked = [n for n in ("골드", "플래티넘", "다이아") if n in label]
        assert not leaked, f"{license_type!r} 를 {leaked} 로 위장했다 — 지어낸 등급이다."

    def test_한_벌로_모은_표에서_읽는다(self):
        """이름은 `grade_names` 한 곳에서만 만든다 — 네 번째 사본을 만들지 않는다."""
        for t in PAID_TYPES:
            assert get_license_label(t) == grade_names.of(t)


class Test아는등급은한글자도안바뀐다:
    @pytest.mark.parametrize("license_type", sorted(LICENSE_TIERS))
    def test_표에_있는_등급은_그_이름표_그대로다(self, license_type):
        assert get_license_label(license_type) == LICENSE_TIERS[license_type]["label"]

    def test_라이선스가_없으면_여전히_무료체험이다(self):
        """`lic` 이 없을 때 라우트가 넘기는 값은 문자열 'trial' 이다 — 안 바뀐다."""
        assert get_license_label("trial") == "🎯 무료체험"


class Test라우트가그함수를쓴다:
    """라우트를 띄우면 DB·인증이 붙어 이 사실 하나를 재기엔 무겁다.
    대신 라우트가 쓰는 **바로 그 표현식**을 소스에서 읽는다(이웃 시험과 같은 수법)."""

    @staticmethod
    def _src() -> str:
        return inspect.getsource(account.my_license)

    def test_체험_tier_로_떨어뜨리는_줄이_사라졌다(self):
        assert 'LICENSE_TIERS.get(license_type, LICENSE_TIERS["trial"])' not in self._src()

    def test_이름표를_get_license_label_로_만든다(self):
        assert '"license_label": get_license_label(license_type),' in self._src()


class Test한도는한줄도안바뀐다:
    """★여기가 넓어지면 실자금·과금 사고다★

    `paid` 가 어느 한도인지는 **사람이 정할 몫**이다(BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`).
    이 조각은 이름만 고쳤다 — 그 값들이 흔들리지 않았는지 못박는다.
    """

    @pytest.mark.parametrize("license_type", PAID_TYPES)
    def test_모르는_등급의_한도는_종전_기본값_그대로다(self, license_type):
        assert get_max_instances(license_type) == 1
        assert get_ai_monthly_limit(license_type) == 100
        assert get_backtest_monthly_limit(license_type) == 10
        assert is_mock_only(license_type) is True, (
            "모르는 등급에 실계좌를 열었다 — 안 낸 권한을 여는 것이다."
        )

    def test_라우트의_한도_칸이_여전히_같은_함수를_쓴다(self):
        src = inspect.getsource(account.my_license)
        for expr in (
            '"max_instances": get_max_instances(license_type),',
            '"asset_classes": get_allowed_asset_classes(license_type),',
            '"mock_only": is_mock_only(license_type),',
            '"ai_monthly_limit": get_ai_monthly_limit(license_type),',
            '"backtest_monthly_limit": get_backtest_monthly_limit(license_type),',
        ):
            assert expr in src, f"한도 칸이 바뀌었다: {expr}"


class Test막힘_안내에도_영문_키가_안_샌다:
    """`instance_manager` 의 등급 제한 오류 문구도 같은 이름표를 쓴다.
    여기도 「paid 등급은 모의투자만 사용할 수 있습니다」로 영문 키가 새고 있었다.

    ★2026-10-01 — 둘에서 셋이 되었다(BACKLOG `drv-mxinstlabel`)★
      이 시험이 「두 자리」로 못 박아 둔 그때, **셋째 자리가 빠져 있었다** —
      인스턴스 수 한도 사유만 `f"현재 등급({license_type})…"` 로 ★영문 키를 그대로★
      내보내고 있었다. 그 줄에 닿는 등급은 `get_max_instances` 가 수를 돌려주는
      셋뿐이고(starter=2 · pro=5 · paid=1), `paid` 는 등급 미상 갈래로 빠지므로
      실제로 읽는 사람은 ★골드(500만원)·플래티넘(800만원) 고객★ 뿐이었다.
      셋째 자리를 메운 것이라 수를 3 으로 올린다 — 줄이면 그 자리가 다시 샌다.
      (그 자리를 재는 시험: `tests/test_max_instance_label.py`)
    """

    def test_세_자리가_get_license_label_을_쓴다(self):
        from app.services import instance_manager
        src = inspect.getsource(instance_manager)
        assert 'LICENSE_TIERS.get(license_type, {}).get("label", license_type)' not in src
        assert src.count("label = get_license_label(license_type)") == 3
