"""★등급이 막은 자산군 안내가 고객에게 «그가 고른 적 없는 영문 키»를 내보냈다★
(2026-10-01 · BACKLOG `drv-grdaclabel`)

★집기 전에 재었다 — 추정 0건★ `.venv` 로 함수를 직접 부른 값이다 ::

    get_allowed_asset_classes / can_use_asset_class
      trial  실계좌  허용 stock·crypto            막힘 us_stock·spot·futures·kr_futures·kr_options
      starter(=🥇 골드 500만)  허용 stock         막힘 나머지 여섯
      pro(=🥈 플래티넘 800만)·vip(=💎 다이아)      막힘 kr_futures·kr_options
      paid(등급 미상) 실계좌   허용 stock·crypto   막힘 다섯

★열 등급을 전부 틀어 봤고 «막히는 자산군이 0개인 등급» 은 master 하나뿐이다★ —
즉 이 사유는 **무료체험부터 다이아까지 모두가** 읽을 수 있는 자리다.

그런데 내보내는 글자는 이랬다 ::

    「🥇 골드 등급은 자산군 'us_stock' 를 사용할 수 없습니다. 허용 자산군: stock.
      등급 업그레이드가 필요합니다.」
    └─ 고객이 화면에서 고른 것은 「해외주식」 이다. 그리고 그가 쓸 수 있다는
       「stock」 도 그 화면에서는 「국내주식」 이라고 적혀 있다.

★이름표는 이미 한 벌 있었다★ `services/asset_class_label.ASSET_CLASS_NAMES`
(일곱 칸) 은 PC `alpha-desktop/src/lib/assetClassLabel.ts` · 폰
`alpha-mobile/src/lib/assetClassLabel.ts` 와 ★글자까지 같다★ — 이 자리만 그
표를 안 봤다.

★이 파일이 못 박는 것★ ⓐ 한도·허용 «값» 0줄 변경 ⓑ 고객이 고른 이름으로
되돌려 말한다 ⓒ 허용 목록도 한국어다 ⓓ 등급 미상·모의전용 갈래는 종전 그대로
ⓔ 표에 없는 값은 지어내지 않는다(§178) ⓕ 이름표는 여전히 한 벌이다.
"""
import pytest

from app.services import instance_manager as im
from app.services.instance_manager import (
    LICENSE_TIERS,
    can_use_asset_class,
    get_allowed_asset_classes,
    get_license_label,
    unknown_grade_tier_note,
)
from app.services.asset_class_label import ASSET_CLASS_NAMES, asset_class_label

#: 제품이 파는 일곱 자산군 (`api/routes/instances.py VALID_ASSET_CLASSES`).
ACS = ("stock", "us_stock", "crypto", "spot", "futures", "kr_futures", "kr_options")
UNGRADED = "paid"


# ── ⓐ 허용 «값» 은 한 줄도 안 바꾼다 (바뀐 것은 이름뿐이다) ─────────────

@pytest.mark.parametrize("ltype", sorted(LICENSE_TIERS))
@pytest.mark.parametrize("is_mock", [True, False])
def test_허용_자산군_값이_그대로다(ltype, is_mock):
    """표를 읽기만 한다 — 한 칸이라도 늘거나 줄면 없던 거부·허용이 생긴다."""
    allowed = get_allowed_asset_classes(ltype, is_mock=is_mock)
    assert all(can_use_asset_class(ltype, a, is_mock=is_mock) for a in allowed)


def test_이_사유를_읽지_않는_등급은_마스터_하나뿐이다():
    """★재고 적는다★ 무료체험부터 다이아까지 모두 이 자리에 닿는다."""
    never = [
        t for t in LICENSE_TIERS
        if not any(
            not can_use_asset_class(t, a, is_mock=m)
            for a in ACS for m in (True, False)
        )
    ]
    assert never == ["master"]


# ── 고객이 진짜로 받는 문장 — 진짜 `_check_license_limit` 를 태운다 ──────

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
    def query(self, model):
        from app.models.models import User

        if model is User:
            return _FakeQuery(first=None)   # 운영자 아님 — 우회 갈래를 타지 않는다
        return _FakeQuery(count=0)


def _blocked(monkeypatch, license_type: str, asset_class: str, is_mock: bool) -> str:
    monkeypatch.setattr(im, "get_user_license_type", lambda db, uid: license_type)
    mgr = im.InstanceManager()
    with pytest.raises(ValueError) as e:
        mgr._check_license_limit(
            _FakeDB(), user_id=1, asset_class=asset_class, is_mock=is_mock
        )
    return str(e.value)


# ── ⓑ 고객이 «고른 그 이름» 으로 되돌려 말한다 ────────────────────────

@pytest.mark.parametrize(
    "ltype,ac,key,name",
    [
        ("starter", "us_stock", "us_stock", "해외주식"),
        ("starter", "crypto", "crypto", "코인 KR"),
        ("starter", "futures", "futures", "코인 선물"),
        ("trial", "kr_futures", "kr_futures", "국내 선물"),
        ("pro", "kr_options", "kr_options", "국내 옵션"),
        ("vip", "kr_futures", "kr_futures", "국내 선물"),
    ],
)
def test_고객이_고른_적_없는_영문_키를_읽지_않는다(monkeypatch, ltype, ac, key, name):
    """★★이것이 이 조각의 핵심이다★★"""
    msg = _blocked(monkeypatch, ltype, ac, is_mock=True)
    assert key not in msg
    assert f"{name} 자산군을 사용할 수 없습니다" in msg


def test_골드_500만원_고객이_읽는_한_줄_전체(monkeypatch):
    """★종전엔 「자산군 'us_stock' 를 … 허용 자산군: stock」 이었다★"""
    msg = _blocked(monkeypatch, "starter", "us_stock", is_mock=True)
    assert msg == (
        "🥇 골드 등급은 해외주식 자산군을 사용할 수 없습니다. "
        "허용 자산군: 국내주식. 등급 업그레이드가 필요합니다."
    )


# ── ⓒ «쓸 수 있는 것» 목록도 한국어다 ──────────────────────────────

@pytest.mark.parametrize("ltype", sorted(LICENSE_TIERS))
def test_허용_목록에_영문_키가_0건이다(monkeypatch, ltype):
    blocked = [
        (a, m) for a in ACS for m in (True, False)
        if not can_use_asset_class(ltype, a, is_mock=m)
    ]
    if not blocked:
        pytest.skip("이 등급은 막히는 자산군이 없다(master)")
    ac, is_mock = blocked[0]
    msg = _blocked(monkeypatch, ltype, ac, is_mock=is_mock)
    allowed = get_allowed_asset_classes(ltype, is_mock=is_mock)
    assert f"허용 자산군: {', '.join(ASSET_CLASS_NAMES[a] for a in allowed)}." in msg
    for key in ACS:
        assert key not in msg


def test_무료체험_실계좌_허용목록이_국내주식_코인KR_이다(monkeypatch):
    msg = _blocked(monkeypatch, "trial", "us_stock", is_mock=False)
    assert "허용 자산군: 국내주식, 코인 KR." in msg


# ── ⓓ 다른 갈래의 문장은 한 글자도 안 바뀐다 ───────────────────────────

def test_모의에서는_된다는_안내가_그대로다(monkeypatch):
    """실계좌라 막힌 것뿐인 고객에게 종전과 같은 길을 알려 준다."""
    msg = _blocked(monkeypatch, "trial", "us_stock", is_mock=False)
    assert can_use_asset_class("trial", "us_stock", is_mock=True) is True
    assert (
        " (모의투자에서는 사용할 수 있습니다 — 실계좌는 유료 등급이 필요합니다)"
    ) in msg


def test_등급_미상_갈래는_원인을_그대로_말한다(monkeypatch):
    """★돈을 낸 고객이다★ 「업그레이드」 가 답이 아닌 자리는 종전 그대로다."""
    note = unknown_grade_tier_note(UNGRADED)
    assert note
    msg = _blocked(monkeypatch, UNGRADED, "us_stock", is_mock=False)
    assert msg.endswith(note)
    assert "등급 업그레이드가 필요합니다" not in msg
    assert "us_stock" not in msg
    assert "해외주식 자산군을 사용할 수 없습니다" in msg


def test_막히지_않는_조합은_여전히_통과한다(monkeypatch):
    """거부 «여부» 는 한 건도 안 바뀐다 — 바뀐 것은 이름뿐이다."""
    monkeypatch.setattr(im, "get_user_license_type", lambda db, uid: "trial")
    im.InstanceManager()._check_license_limit(
        _FakeDB(), user_id=1, asset_class="stock", is_mock=True
    )


# ── ⓔ 표에 없는 값은 지어내지 않는다 (§178) ───────────────────────────

def test_모르는_자산군은_받은_값을_그대로_적는다(monkeypatch):
    msg = _blocked(monkeypatch, "starter", "weird_ac", is_mock=True)
    assert "weird_ac 자산군을 사용할 수 없습니다" in msg
    assert "기타" not in msg


# ── ⓕ 이름표는 여전히 한 벌이다 — 화면과 글자까지 같다 ──────────────────

def test_백엔드_이름표가_PC_폰과_같은_일곱_칸이다():
    """★표를 복사하면 또 갈린다★ 이 조각 자신이 그 증거다."""
    assert ASSET_CLASS_NAMES == {
        "stock": "국내주식",
        "us_stock": "해외주식",
        "crypto": "코인 KR",
        "spot": "코인 현물",
        "futures": "코인 선물",
        "kr_futures": "국내 선물",
        "kr_options": "국내 옵션",
    }


def test_이_자리가_그_한_벌만_읽는다():
    """둘째 이름표를 이 파일 안에 적지 않았다는 것을 못 박는다."""
    import inspect

    src = inspect.getsource(im.InstanceManager._check_license_limit)
    assert "asset_class_label(" in src
    # 주석·독스트링(설명을 위해 이름을 «예로» 적는다)은 빼고 **도는 줄**만 본다.
    code = [
        ln for ln in src.splitlines() if not ln.lstrip().startswith("#")
    ]
    for name in ASSET_CLASS_NAMES.values():
        assert not [ln for ln in code if name in ln]


@pytest.mark.parametrize("key,name", sorted(ASSET_CLASS_NAMES.items()))
def test_일곱_칸이_전부_한국어로_나온다(key, name):
    assert asset_class_label(key) == name
