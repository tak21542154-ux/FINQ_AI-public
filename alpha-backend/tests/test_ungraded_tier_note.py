"""★등급이 권한표에 없어 막힌 고객에게 «유료로 업그레이드하라» 고 말하지 않는다★
(2026-10-01 · BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ¹`)

★집기 전에 쟀다 — 추측 0건★ `LICENSE_TIERS` 에는 여덟 낱말뿐인데 `License.type` 에는
`"paid"` 가 **실제로** 들어온다(`admin_payment.UNGRADED_LICENSE_TYPE` — 가계부봇
월요금 결제 · `admin_members.MIGRATED_LICENSE_TYPE` — 이관 유료회원 **전원**).
그 값으로 조회 셋이 전부 기본값으로 떨어진다 ::
  · `is_mock_only("paid")` → **True** → ★실계좌 인스턴스를 한 개도 못 만든다★
    (무료체험은 `mock_only=False` 라 만들 수 있다 — 돈을 낸 고객이 **더 적게** 받는다)
  · `get_max_instances("paid")` → **1** (무료체험은 `None` = 무제한)
  · `get_allowed_asset_classes("paid")` → `["stock","crypto"]` (모의에서도 둘뿐)

★그리고 고객이 읽던 문장이 원인을 한 글자도 말하지 않았다★
  「유료 등급은 모의투자만 사용할 수 있습니다. 실계좌 사용을 위해서는
   **유료 등급 (스타터 이상) 으로 업그레이드하세요**」
  — 이미 돈을 낸 고객에게 «유료로 업그레이드하라» 고 말한다. 고객도 상담원도
  무엇을 해야 하는지 알 수 없다.

★이 파일이 못 박는 것★ ⑴ 모르는 등급이면 원인을 말한다 ⑵ ★표에 있는 등급은
종전 문장 그대로★ ⑶ ★권한을 열어 주지 않는다(한도 값 0줄 변경)★
⑷ 「열어 준다·올려 준다」 약속은 0글자(§178).
"""
import inspect

import pytest

from app.services import instance_manager as im
from app.services.instance_manager import (
    LICENSE_TIERS,
    get_allowed_asset_classes,
    get_max_instances,
    is_mock_only,
    unknown_grade_tier,
    unknown_grade_tier_note,
)

UNGRADED = "paid"  # admin_payment / admin_members 가 실제로 적는 값


# ── ⓐ 판정 — 표에 있나 없나 ────────────────────────────────────────────────

@pytest.mark.parametrize("known", sorted(LICENSE_TIERS))
def test_표에_있는_등급은_모르는_등급이_아니다(known):
    """★여덟 낱말 전부 못 박는다★ 하나라도 «모르는 등급» 으로 세면 기존 고객
    화면에 없던 문구가 새로 뜬다."""
    assert unknown_grade_tier(known) is None
    assert unknown_grade_tier_note(known) == ""


def test_paid_는_모르는_등급이다():
    assert UNGRADED not in LICENSE_TIERS
    assert unknown_grade_tier(UNGRADED) == UNGRADED


@pytest.mark.parametrize("empty", [None, "", "   ", "\t"])
def test_라이선스가_없으면_아무_말도_안_붙는다(empty):
    """★라이선스 행이 없는 회원은 종전처럼 체험이고 문구도 없다★
    (`get_user_license_type` 은 없을 때 `"trial"` 을 돌려주지만, 빈 값이 흘러도
    새 문구가 뜨면 안 된다.)"""
    assert unknown_grade_tier(empty) is None
    assert unknown_grade_tier_note(empty) == ""


def test_대소문자가_달라도_같게_센다():
    """`DEFAULT_LIMITS` 쪽과 갈라지지 않게 — 표 조회는 소문자 기준이다."""
    assert unknown_grade_tier("DIAMOND") is None
    assert unknown_grade_tier("Paid") == UNGRADED


# ── ⓑ 문구 — 원인을 말하고, 없는 약속은 하지 않는다 ───────────────────────

def test_문구가_원인과_할_일을_말한다():
    note = unknown_grade_tier_note(UNGRADED)
    assert UNGRADED in note                      # 어떤 값으로 적혀 있는지
    assert "찾지 못했습니다" in note              # 왜 떨어졌는지
    assert "고객센터에 문의" in note              # 고객이 할 수 있는 일

@pytest.mark.parametrize("promise", ["열어", "올려", "상향", "즉시", "자동으로", "환불"])
def test_없는_정책을_약속하지_않는다(promise):
    """★§178★ 이 레인은 `"paid"` 의 권한을 정하지 않는다(사람이 정할 몫 —
    BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`). 그러니 «열어 준다» 고 말해서도 안 된다."""
    assert promise not in unknown_grade_tier_note(UNGRADED)


# ── ⓒ ★권한 값은 한 줄도 안 바뀌었다★ ────────────────────────────────────

def test_모르는_등급의_기본값이_그대로다():
    """★이 조각은 권한을 열어 주지 않았다 — 말하게만 했다★
    여기가 초록인 동안은 실자금 영향이 0이다."""
    assert is_mock_only(UNGRADED) is True
    assert get_max_instances(UNGRADED) == 1
    assert get_allowed_asset_classes(UNGRADED) == ["stock", "crypto"]


@pytest.mark.parametrize("tier", sorted(LICENSE_TIERS))
def test_표에_있는_등급의_권한이_그대로다(tier):
    meta = LICENSE_TIERS[tier]
    assert is_mock_only(tier) is bool(meta["mock_only"])
    assert get_max_instances(tier) == meta["max_instances"]


# ── ⓓ 막힌 고객이 실제로 받는 문장 — 진짜 `_check_license_limit` 를 태운다 ──

class _FakeQuery:
    def __init__(self, first=None, count=0):
        self._first, self._count = first, count

    def filter(self, *a, **k):
        return self

    def first(self):
        return self._first

    def count(self):
        return self._count


class _FakeDB:
    def __init__(self, user=None, count=0):
        self._user, self._count = user, count

    def query(self, model):
        from app.models.models import User

        if model is User:
            return _FakeQuery(first=self._user)
        return _FakeQuery(count=self._count)


def _mgr(monkeypatch, license_type: str, count: int = 0):
    monkeypatch.setattr(im, "get_user_license_type", lambda db, uid: license_type)
    return im.InstanceManager(), _FakeDB(count=count)


def _blocked(mgr, db, **kw) -> str:
    with pytest.raises(ValueError) as e:
        mgr._check_license_limit(db, user_id=1, **kw)
    return str(e.value)


def test_실계좌가_막힌_유료회원에게_업그레이드하라고_말하지_않는다(monkeypatch):
    """★★이것이 이 조각의 핵심이다★★ 돈을 낸 고객이 「유료 등급으로
    업그레이드하세요」 를 읽던 일이 사라진다."""
    mgr, db = _mgr(monkeypatch, UNGRADED)
    msg = _blocked(mgr, db, asset_class="stock", is_mock=False)
    assert "업그레이드" not in msg
    assert UNGRADED in msg and "고객센터에 문의" in msg


def test_자산군이_막혀도_같은_말을_한다(monkeypatch):
    """★경로마다 다른 설명을 주지 않는다★ 같은 원인이면 같은 문장이다.

    ★2026-10-01 (`ᵈʳᵛ-ᵘⁿᵍʳᵈᵐᶜᵏᵃᶜ`) — 여기는 `is_mock=True` 로 재고 있었다★
    그때는 `"paid"` 가 **모의에서도** 해외주식에 막혔다. 그것이 결함이라
    (모의밖에 못 하는 고객이 무료체험보다 셋을 적게 받았다) 모의 쪽은 열렸다 —
    `tests/test_ungraded_mock_asset_classes.py` 가 그쪽을 센다.
    자산군 게이트는 **실계좌**에 그대로 남아 있고, 이 시험은 그 자리를 잰다.
    """
    mgr, db = _mgr(monkeypatch, UNGRADED)
    msg = _blocked(mgr, db, asset_class="us_stock", is_mock=False)
    # ★2026-10-01 (`drv-grdaclabel`) — 막힌 자산군을 고객이 고른 그 이름으로 적는다★
    #   종전엔 `자산군 'us_stock'` 이었다(BACKLOG · `test_grade_asset_class_name.py`).
    assert "해외주식 자산군을 사용할 수 없습니다" in msg
    assert "us_stock" not in msg
    assert "업그레이드" not in msg
    assert unknown_grade_tier_note(UNGRADED).strip() in msg


def test_인스턴스_수가_막혀도_같은_말을_한다(monkeypatch):
    """`get_max_instances("paid")` → 1 에 걸린 자리."""
    mgr, db = _mgr(monkeypatch, UNGRADED, count=1)
    msg = _blocked(mgr, db, asset_class="stock", is_mock=True)
    assert "최대 인스턴스 수(1개)" in msg
    assert "업그레이드" not in msg
    assert unknown_grade_tier_note(UNGRADED).strip() in msg


def test_세_자리가_같은_함수를_쓴다():
    """★한 자리에서만 짓는다★ 같은 사실을 경로마다 다르게 말하면 상담이 갈라진다."""
    src = inspect.getsource(im.InstanceManager._check_license_limit)
    assert src.count("unknown_grade_tier_note(license_type)") == 3


# ── ⓔ ★표에 있는 등급은 종전 문장 그대로 — 새로 시끄러워진 회 0건★ ────────

def test_무료체험은_종전_문장_그대로다(monkeypatch):
    """체험 회원의 화면에 새 문구가 끼어들면 안 된다(그 등급은 표에 있다)."""
    mgr, db = _mgr(monkeypatch, "trial")
    msg = _blocked(mgr, db, asset_class="futures", is_mock=False)
    assert "등급 업그레이드가 필요합니다" in msg
    assert "모의투자에서는 사용할 수 있습니다" in msg
    assert "권한표에서 찾지 못했습니다" not in msg


def test_다이아는_애초에_안_막힌다(monkeypatch):
    """★새로 막힌 회 0건★ 표에 있는 유료 등급은 종전처럼 통과한다."""
    mgr, db = _mgr(monkeypatch, "diamond")
    mgr._check_license_limit(db, user_id=1, asset_class="futures", is_mock=False)


def test_관리자_우회는_안_건드렸다(monkeypatch):
    class _Admin:
        id, is_admin = 999, True

    monkeypatch.setattr(im, "get_user_license_type", lambda db, uid: UNGRADED)
    im.InstanceManager()._check_license_limit(
        _FakeDB(user=_Admin()), user_id=999, asset_class="kr_futures", is_mock=False
    )
