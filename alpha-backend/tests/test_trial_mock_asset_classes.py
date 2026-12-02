"""무료체험 모의투자 자산군 — 랜딩이 약속한 것을 제품이 지키는지 (2026-08-25)

★랜딩이 약속한 것을 제품이 못 하고 있었다★
  홈페이지에 "무료체험(모의투자)에서도 5개 자산군을 모두 사용해 보실 수 있습니다" 라고
  적혀 있는데, 체험 등급은 stock·crypto 만 열려 있어 해외주식·글로벌 현물·선물 인스턴스를
  만들면 "등급 업그레이드가 필요합니다" 로 막혔다(실측).

★단, 모의(is_mock=True)일 때만 연다★
  체험 등급은 실계좌도 허용(mock_only=False)이라 자산군을 그냥 넓히면 체험 회원이
  **실자금으로** 글로벌 선물을 돌리게 된다. 랜딩 문구도 '모의투자에서' 라고 못 박고 있다.
  이 파일은 그 경계가 무너지지 않도록 고정한다.
"""
import pytest

from app.services.instance_manager import (
    LICENSE_TIERS,
    can_use_asset_class,
    get_allowed_asset_classes,
)

FIVE = ["stock", "us_stock", "crypto", "spot", "futures"]


@pytest.mark.parametrize("asset_class", FIVE)
def test_trial_mock_allows_all_five(asset_class):
    """랜딩 약속 — 모의투자에서는 5자산군 전부."""
    assert can_use_asset_class("trial", asset_class, is_mock=True), (
        f"홈페이지가 약속한 '{asset_class}' 가 무료체험 모의투자에서 막혀 있다"
    )


@pytest.mark.parametrize("asset_class", ["us_stock", "spot", "futures"])
def test_trial_real_account_still_restricted(asset_class):
    """★실계좌는 넓히지 않는다★ 체험 등급으로 실자금 글로벌 선물이 열리면 안 된다."""
    assert not can_use_asset_class("trial", asset_class, is_mock=False)


def test_trial_real_account_keeps_original_two():
    assert get_allowed_asset_classes("trial", is_mock=False) == ["stock", "crypto"]


def test_default_argument_is_backward_compatible():
    """is_mock 을 안 넘기면 예전과 똑같이 실계좌 기준이어야 한다."""
    assert can_use_asset_class("trial", "stock") is True
    assert can_use_asset_class("trial", "futures") is False


@pytest.mark.parametrize("tier", ["starter", "pro", "vip", "gold", "platinum", "master"])
def test_other_tiers_unchanged(tier):
    """넓힌 것이지 바꾼 게 아니다 — 다른 등급은 모의/실계좌가 같아야 한다."""
    assert get_allowed_asset_classes(tier, is_mock=True) == get_allowed_asset_classes(tier, is_mock=False)


def test_only_trial_has_mock_expansion():
    """모의 확장 목록은 지금 무료체험에만 있다 — 조용히 번지지 않게 고정한다."""
    with_mock = [t for t, v in LICENSE_TIERS.items() if v.get("asset_classes_mock")]
    assert with_mock == ["trial"]


# ── 막힌 고객이 «실제로 받는 말» ────────────────────────────────────────────
#
# ★소스 글자를 읽지 않는다 — 실제로 막아 보고 문장을 읽는다★ (2026-09-17)
#
# 종전에는 `inspect.getsource(_check_license_limit)` 로 소스에 그 문구가 있는지만
# 봤다. 두 가지가 나빴다.
#   ⑴ **재는 것이 약했다.** 그 문구가 «영영 안 닿는 갈래»에 있어도, 엉뚱한 조건에
#      붙어 있어도 통과한다. 소스에 글자가 있는 것과 고객이 그 말을 듣는 것은 다르다.
#   ⑵ **전수에서 터졌다.** `getsource` 는 코드객체에 박힌 «옛 줄번호»로 «지금»
#      디스크를 읽는다. 전수가 20분 도는 동안 옆 레인이 `instance_manager.py` 를
#      고치면(실제로 2026-09-17 06:44 에 그랬다 — 미커밋 64줄) 엉뚱한 글자를 읽어
#      실패한다. 코드는 멀쩡한데 시험만 깨진다. 같은 병으로 전수가 두 번 붉어졌다.
#   (백로그 P00 이 적어 둔 방침 그대로다 — 135곳을 한꺼번에 안 바꾸고, **실제로
#    터진 파일만** 이렇게 고친다.)


class _FakeQuery:
    """`db.query(User).filter(...).first()` / `.count()` 만 흉내 낸다."""

    def __init__(self, first=None, count=0):
        self._first, self._count = first, count

    def filter(self, *a, **k):
        return self

    def first(self):
        return self._first

    def count(self):
        return self._count


class _FakeDB:
    def __init__(self, user=None, instance_count=0):
        self._user, self._count = user, instance_count

    def query(self, model):
        from app.models.models import User

        if model is User:
            return _FakeQuery(first=self._user)
        return _FakeQuery(count=self._count)


@pytest.fixture
def mgr(monkeypatch):
    """무료체험 등급으로 굳힌 InstanceManager — 실제 `_check_license_limit` 를 태운다."""
    from app.services import instance_manager as im

    monkeypatch.setattr(im, "get_user_license_type", lambda db, uid: "trial")
    return im.InstanceManager()


def _blocked(mgr, db, asset_class: str, is_mock: bool) -> str:
    """막히면 고객이 받는 문장을 돌려준다. 안 막히면 시험을 실패시킨다."""
    with pytest.raises(ValueError) as e:
        mgr._check_license_limit(db, user_id=1, asset_class=asset_class, is_mock=is_mock)
    return str(e.value)


def test_실계좌로_막히면_모의에서는_된다고_알려_준다(mgr):
    """★고객이 무엇을 하면 되는지 알 수 있어야 한다★ 「업그레이드 필요」 하나로
    뭉뚱그리면, 지금 당장 모의로 써 볼 수 있다는 사실을 영영 모른다."""
    msg = _blocked(mgr, _FakeDB(), "futures", is_mock=False)
    assert "모의투자에서는 사용할 수 있습니다" in msg
    assert "실계좌는 유료 등급이 필요합니다" in msg


def test_모의에서는_애초에_안_막힌다(mgr):
    """랜딩 약속 — 무료체험 모의투자는 5자산군 전부. 여기서 막히면 약속이 깨진다."""
    mgr._check_license_limit(_FakeDB(), user_id=1, asset_class="futures", is_mock=True)


def test_모의에서도_안_되는_자산군에는_그_안내를_안_붙인다(mgr):
    """★없는 길을 알려 주지 않는다(§178)★ 무료체험은 모의에서도 국내선물이 안 된다 —
    거기에 「모의투자에서는 사용할 수 있습니다」를 붙이면 거짓말이다."""
    msg = _blocked(mgr, _FakeDB(), "kr_futures", is_mock=True)
    assert "모의투자에서는 사용할 수 있습니다" not in msg


def test_막힌_문장이_등급과_되는_것을_함께_말한다(mgr):
    """무엇이 막혔는지만이 아니라 **무엇이 되는지**도 적혀 있어야 고를 수 있다."""
    msg = _blocked(mgr, _FakeDB(), "futures", is_mock=False)
    assert "무료체험" in msg              # 지금 내 등급
    # ★2026-10-01 — 「되는 것」을 고객이 화면에서 고른 그 이름으로 적는다★
    #   종전엔 `stock`·`crypto` 였다. 고객이 드롭다운에서 본 적 없는 글자다
    #   (BACKLOG `drv-grdaclabel` · `tests/test_grade_asset_class_name.py`).
    assert "국내주식" in msg and "코인 KR" in msg   # 실계좌로 지금 되는 것
    assert "stock" not in msg and "crypto" not in msg

def test_관리자는_그대로_통과한다(mgr):
    """★우회 경로를 안 건드렸다★ 운영자는 등급 제한을 받지 않는다."""
    class _Admin:
        id, is_admin = 999, True

    mgr._check_license_limit(_FakeDB(user=_Admin()), user_id=999,
                             asset_class="kr_futures", is_mock=False)
