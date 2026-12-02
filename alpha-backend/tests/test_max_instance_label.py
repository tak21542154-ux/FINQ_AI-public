"""★인스턴스 수 한도 안내가 돈을 낸 고객에게 «그가 사지 않은 이름»을 영문 키로 내보냈다★
(2026-10-01 · BACKLOG `drv-mxinstlabel`)

★집기 전에 재었다 — 추정 0건★ `.venv` 로 함수를 직접 부른 값이다 ::

    get_max_instances(...)  trial=None  master=None  gold=None  platinum=None
                            diamond=None  vip=None   ★starter=2  pro=5  paid=1★

수를 돌려주는 세 낱말만 이 사유에 닿는다 — 나머지는 `max_inst is None`
갈래에서 먼저 `return` 된다. 그리고 `paid` 는 바로 위
`unknown_grade_tier_note` 갈래로 분기한다(`fab6f9924`).

★그래서 이 사유를 읽는 사람은 «돈을 낸 고객 둘» 뿐이다★ 값으로 이었다 ::

    LICENSE_PRICES['gold']     == 5_000_000  → GRADE_TO_LICENSE_TYPE → 'starter'(2개)
    LICENSE_PRICES['platinum'] == 8_000_000  → GRADE_TO_LICENSE_TYPE → 'pro'(5개)
    LICENSE_PRICES['diamond']  == 11_000_000 → 'vip'(None) — 이 사유에 닿지 않는다

그러나 내보내는 글자는 이랬다 — ★이 한 자리만 영문 키를 그대로 주었다★ ::

    「현재 등급(starter)의 최대 인스턴스 수(2개)에 도달했습니다.」
    └─ 500만원을 낸 고객이다. 그의 「내 라이선스」 화면은 「🥇 골드」라고 말한다.

같은 함수의 다른 사유 셋(자산군·모의전용·등급미상)은 이미 `get_license_label` 로
「🥇 골드」·「🥈 플래티넘」을 적고 있었다 — 이 한 자리만 갈라져 있었다.

★이 파일이 모 박는 것★ ⓐ 한도 값 0줄 변경 ⓑ 사지 않은 이름·영문 키가
새지 않는다 ⓒ 등급 미상(`paid`) 갈래는 종전 그대로 ⓓ 이 사유에 닿지 않는
다섯 등급은 여전히 무제한.
"""
import pytest

from app.services import instance_manager as im
from app.services.instance_manager import (
    LICENSE_TIERS,
    get_license_label,
    get_max_instances,
    is_mock_only,
    unknown_grade_tier_note,
)
from app.services.virtual_account import GRADE_TO_LICENSE_TYPE, LICENSE_PRICES

#: 수를 돌려주는 등급—값 (재었다 · 2026-10-01). ★이 표를 바꾸는 것은
#: «사람이 정할 몫» 이다(BACKLOG `drv-pdgrdlim21`) — 이 조각은 0줄 바눔다.
CAPPED = {"starter": 2, "pro": 5, "paid": 1}
UNGRADED = "paid"


# ── ⓐ 한도 값은 한 줄도 안 바꾼다 ───────────────────────────

@pytest.mark.parametrize("ltype,cap", sorted(CAPPED.items()))
def test_한도가_있는_등급은_세뿐이고_값도_그대로다(ltype, cap):
    assert get_max_instances(ltype) == cap


@pytest.mark.parametrize(
    "ltype", sorted(set(LICENSE_TIERS) - set(CAPPED)),
)
def test_나머지_등급은_여전히_무제한이다(ltype):
    """★이 사유에 «영원히» 닿지 않는 다섯이다★ `max_inst is None` 갈래가
    먼저 `return` 한다 — 하나라도 수를 갖기 시작하면 없던 거부가 생긴다."""
    assert get_max_instances(ltype) is None


# ── ⓑ 돈을 낸 고객 둘이 이 사유를 읽는다 — 값으로 이었다 ──────────

@pytest.mark.parametrize(
    "grade,price,ltype",
    [("gold", 5_000_000, "starter"), ("platinum", 8_000_000, "pro")],
)
def test_이_사유를_읽는_것은_결제한_고객이다(grade, price, ltype):
    assert LICENSE_PRICES[grade] == price
    assert GRADE_TO_LICENSE_TYPE[grade] == ltype
    assert get_max_instances(ltype) is not None


def test_다이아는_이_사유에_닿지_않는다():
    """1,100만원 고객은 무제한이라 이 줄을 보지 않는다(재고 적는다)."""
    assert GRADE_TO_LICENSE_TYPE["diamond"] == "vip"
    assert get_max_instances("vip") is None


# ── ⓒ 고객이 진짜로 받는 문장 — 진짜 `_check_license_limit` 를 태운다 ───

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
    def __init__(self, count=0):
        self._count = count

    def query(self, model):
        from app.models.models import User

        if model is User:
            return _FakeQuery(first=None)
        return _FakeQuery(count=self._count)


def _blocked(monkeypatch, license_type: str, count: int) -> str:
    monkeypatch.setattr(im, "get_user_license_type", lambda db, uid: license_type)
    mgr, db = im.InstanceManager(), _FakeDB(count=count)
    with pytest.raises(ValueError) as e:
        mgr._check_license_limit(db, user_id=1, asset_class=None, is_mock=True)
    return str(e.value)


def test_골드_500만원_고객이_사지_않은_starter_를_읽지_않는다(monkeypatch):
    """★★이것이 이 조각의 핵심이다★★"""
    msg = _blocked(monkeypatch, "starter", count=2)
    assert "starter" not in msg
    assert "현재 등급(🥇 골드)" in msg
    assert "최대 인스턴스 수(2개)에 도달했습니다" in msg


def test_플래티넘_800만원_고객이_사지_않은_pro_를_읽지_않는다(monkeypatch):
    msg = _blocked(monkeypatch, "pro", count=5)
    assert "(pro)" not in msg
    assert "현재 등급(🥈 플래티넘)" in msg
    assert "최대 인스턴스 수(5개)에 도달했습니다" in msg


@pytest.mark.parametrize("ltype", ["starter", "pro"])
def test_화면이_쓰는_그_이름을_그대로_적는다(monkeypatch, ltype):
    """★다섯째 이름표를 지어내지 않는다★ 「내 라이선스」가 쓰는 한 벌과
    같은 글자여야 한다 — 갈라지면 다시 이 결함이 된다."""
    msg = _blocked(monkeypatch, ltype, count=get_max_instances(ltype))
    assert f"현재 등급({get_license_label(ltype)})" in msg


@pytest.mark.parametrize("ltype", sorted(CAPPED))
def test_어느_등급이든_영문_키가_새지_않는다(monkeypatch, ltype):
    """★새는 자리를 한 곧도 남기지 않는다★ `paid` 는 등급 미상 갈래로
    분기하는데, 그 문장은 «원인을 말하는 자리» 라 영문 키를 일부러 적는다
    (`fab6f9924` · 「결제 등급이 «paid» 로만 적혀 있어…」). 그러나 「현재 등급(…)」
    꿸럼에 영문 키가 들었던 자리는 이제 0곳이다."""
    msg = _blocked(monkeypatch, ltype, count=CAPPED[ltype])
    assert f"현재 등급({ltype})" not in msg


# ── ⓓ 등급 미상(`paid`) 갈래는 종전 그대로다 ─────────────────

def test_등급_미상_갈래는_한_글자도_안_바꾼다(monkeypatch):
    """★돌아가지 않는다★ `paid` 는 여전히 원인을 말하고, «업그레이드» 를
    권하지 않고, 「현재 등급(…)」 꿸릴 자슴이 없다(`fab6f9924` 가 세운 자리)."""
    msg = _blocked(monkeypatch, UNGRADED, count=1)
    assert "현재 등급(" not in msg
    assert "업그레이드" not in msg
    assert unknown_grade_tier_note(UNGRADED).strip() in msg
    assert "최대 인스턴스 수(1개)에 도달했습니다" in msg


def test_등급_미상은_여전히_한_개다(monkeypatch):
    """★권한을 열지 않았다★ 이 조각은 고객이 읽는 이름 하나만 바눵다."""
    assert get_max_instances(UNGRADED) == 1
    assert is_mock_only(UNGRADED) is True
    assert UNGRADED not in LICENSE_TIERS


# ── ⓔ 안내가 참인가 — «업그레이드» 는 이 자리에서만 사실이다 ─────

def test_골드는_위_등급이_정말_더_많이_주므로_그_말이_참이다(monkeypatch):
    """★없는 정책을 말하지 않는다(§178)★ 골드(2개) → 플래티넘(5개) →
    다이아(무제한) 이므로 이 갈래에선 「등급 업그레이드」 가 정말 답이다 —
    그렇기 때문에 그 문장을 떼지 않았다(돈을 낸 `paid` 자리와 다른 점이다)."""
    assert get_max_instances("starter") < get_max_instances("pro")
    assert get_max_instances("vip") is None
    msg = _blocked(monkeypatch, "starter", count=2)
    assert "등급 업그레이드가 필요합니다" in msg
