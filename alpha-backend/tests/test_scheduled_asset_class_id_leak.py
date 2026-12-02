# -*- coding: utf-8 -*-
"""예약매매 **등록·거래소 재지정** 거절 사유의 자산군 이름 (2026-10-02).

★고친 결함 — 소스로 셌다(추측 0건)★ 이 파일은 400 사유문에 쓸 자산군 이름
한 벌(`_ac_label`)을 이미 갖고 있었고 세 자리에서 쓰고 있었다(`:915`·`:966`·
`:967`). 그런데 **남은 세 자리**는 여태 내부 id 를 f-string 으로 그대로 박았다 ::

  ⑴ 전략-인스턴스 자산군 정합(400) — ★두 칸 모두★ 내부 id 였다
     「전략 자산군(**us_stock**)이 인스턴스 자산군(**stock**)과 다릅니다.」
     `body.asset_class` 는 스키마 pattern 이 일곱으로 묶고(`:82`), `inst_ac` 는
     계좌 생성·수정이 같은 일곱으로 묶는다 — 즉 ★두 칸 다 이름이 있는 값★ 이다.
  ⑵ KRW 금액 사이즈 미지원(400) — 터지는 조건이
     `body.asset_class in ("us_stock","spot","futures")` 라 그 줄의 독자는
     ★100%★ 이름이 있는 세 값 중 하나다. 「**spot** 자산군은 KRW 금액 사이즈를
     지원하지 않습니다」 를 읽었다.
  ⑶ 거래소 재지정(400) — 터지는 조건이 `s.asset_class != "stock"` 라 독자는
     ★100%★ 남는 여섯 중 하나다. 「… (자산군: **kr_options**).」 를 읽었다.

★나가는 길★ ⑴·⑵ 는 `POST /api/strategies/scheduled`(PC·폰 전략 등록 폼)과 D2
웹훅 발화가 **같이 쓰는** `register_scheduled_strategy` 다. ⑶ 은
`POST /api/strategies/scheduled/{id}/venue` 다. 세 곳 다 `detail` 이 화면 안내로
글자 그대로 나간다.

★새 말을 0글자 지었다★ 세 자리 모두 이 파일이 이미 쓰던 `_ac_label` 을 부른다
(세 칸짜리 표 → 없으면 `services/asset_class_label.ASSET_CLASS_NAMES` 일곱 칸 =
PC·폰 `assetClassLabel.ts` 와 같은 글자). 판정·HTTP 코드·자산군 집합은 0줄 바뀐다.

★되돌아감을 막는다★ 아래 세 `..._no_english_token...` 이 ⑴ 일곱×일곱 중 어긋나는
조합 ⑵ 터지는 세 자산군 전부 ⑶ 막히는 여섯 자산군 전부를 돌며 사유문에 영문
토큰이 0건임을 단언한다.
"""
import pytest
from fastapi import HTTPException

from app.api.routes.scheduled_strategy import (
    ScheduledStrategyCreate,
    VenueRetarget,
    register_scheduled_strategy,
    retarget_venue,
)
from app.api.routes import scheduled_strategy as ss
from app.models.models import ScheduledStrategy
from app.services.asset_class_label import ASSET_CLASS_NAMES

#: 등록 스키마가 받는 일곱 자산군 (`ScheduledStrategyCreate.asset_class` pattern).
_ALL = ("stock", "us_stock", "crypto", "spot", "futures", "kr_futures", "kr_options")

#: ⑵ 가 터지는 자산군 — USDT 마켓에 원화 금액을 넣는 위험한 방향.
_KRW_BLOCKED = ("us_stock", "spot", "futures")

#: ⑶ 이 막는 자산군 — 국내주식이 아닌 전부.
_VENUE_BLOCKED = tuple(a for a in _ALL if a != "stock")

#: 자산군별로 «그 자산군의 심볼로 보이거나 판정 불가» 한 코드 — 심볼 대조를
#: 통과시켜 우리가 재려는 400 에 도달하기 위한 것이다(판정 로직은 안 건드린다).
_SYMBOL = {
    "stock": "005930",
    "us_stock": "AAPL",
    "crypto": "KRW-BTC",
    "spot": "BTC/USDT",
    "futures": "BTC/USDT",
    "kr_futures": "101W9000",
    "kr_options": "201W9300",
}


class _FakeUser:
    id = 7


class _FakeInstance:
    def __init__(self, asset_class, iid=1, user_id=7):
        self.id = iid
        self.user_id = user_id
        self.asset_class = asset_class


class _FakeQuery:
    def __init__(self, row):
        self._row = row

    def filter(self, *a, **kw):
        return self

    def first(self):
        return self._row

    def all(self):
        return [self._row] if self._row is not None else []


class _FakeDB:
    """인스턴스/전략 한 행만 돌려주는 최소 세션 — 소유권 필터는 라우트가 이미 건다."""

    def __init__(self, row):
        self._row = row
        self.commits = 0

    def query(self, *a, **kw):
        return _FakeQuery(self._row)

    def add(self, *a, **kw):
        pass

    def commit(self):
        self.commits += 1

    def refresh(self, *a, **kw):
        pass


def _body(asset_class, **kw):
    """우리가 재려는 400 까지 **닿는** 최소 바디."""
    data = dict(
        instance_id=1,
        asset_class=asset_class,
        symbol=_SYMBOL[asset_class],
        entry_condition_type="market",
        entry_size_type="shares",
        entry_size_value=1.0,
        consent_accepted=True,
        consent_signature="홍길동",
    )
    data.update(kw)
    return ScheduledStrategyCreate(**data)


def _detail(strategy_ac, instance_ac, **kw):
    with pytest.raises(HTTPException) as e:
        register_scheduled_strategy(
            _FakeDB(_FakeInstance(instance_ac)),
            _FakeUser(),
            _body(strategy_ac, **kw),
            consent_text="동의",
        )
    assert e.value.status_code == 400
    return str(e.value.detail)


# ── ⑴ 전략-인스턴스 자산군 정합 ─────────────────────────────────────────────

def test_mismatch_reason_names_both_sides_in_korean():
    """★종전엔 「전략 자산군(us_stock)이 인스턴스 자산군(stock)과 …」 이었다★"""
    d = _detail("us_stock", "stock")
    assert "전략 자산군(해외주식)이 인스턴스 자산군(국내주식)과 다릅니다." in d
    # 뒤따르는 안내는 한 글자도 안 바뀐다.
    assert "해당 자산군의 인스턴스를 선택하세요." in d


@pytest.mark.parametrize("sac", _ALL)
@pytest.mark.parametrize("iac", _ALL)
def test_mismatch_reason_has_no_english_token(sac, iac):
    """★일곱×일곱 중 어긋나는 조합 전부★ — 사유문에 영문 토큰이 0건이다."""
    if sac == iac:
        return
    d = _detail(sac, iac)
    for tok in _ALL:
        assert tok not in d, (sac, iac, d)
    assert ss._ac_label(sac) in d
    assert ss._ac_label(iac) in d


# ── ⑵ KRW 금액 사이즈 미지원 ────────────────────────────────────────────────

def test_krw_size_reason_names_the_asset_class_in_korean():
    """★종전엔 「spot 자산군은 KRW 금액 사이즈를 …」 이었다★"""
    d = _detail("spot", "spot", entry_size_type="krw", entry_size_value=100000.0)
    assert d.startswith("코인 현물 자산군은 KRW 금액 사이즈를 지원하지 않습니다")
    # 고를 수 있는 것을 알려주는 뒷부분은 한 글자도 안 바뀐다.
    assert "USD/USDT 금액(usdt), 수량(shares), 잔고비율(percent_balance) 중 선택하세요." in d


@pytest.mark.parametrize("ac", _KRW_BLOCKED)
def test_krw_size_reason_has_no_english_asset_class_token(ac):
    """★이 400 이 터지는 세 자산군 전부★ — 자산군 영문 토큰이 0건이다."""
    d = _detail(ac, ac, entry_size_type="krw", entry_size_value=100000.0)
    head = d.split("—")[0]          # 뒷부분엔 usdt/shares 가 **일부러** 남아 있다
    for tok in _ALL:
        assert tok not in head, (ac, d)
    assert head.startswith(ss._ac_label(ac) + " 자산군은")


def test_krw_blocked_set_is_exactly_the_three_usdt_markets():
    """결함이 그 세 자산군에서만 터진다는 것부터 못 박는다."""
    passed = []
    for ac in _ALL:
        if ac in _KRW_BLOCKED:
            continue
        # 같은 자산군끼리면 ⑵ 말고는 막을 것이 없다 → 400 이 아니다.
        register_scheduled_strategy(
            _FakeDB(_FakeInstance(ac)),
            _FakeUser(),
            _body(ac, entry_size_type="krw", entry_size_value=100000.0),
            consent_text="동의",
        )
        passed.append(ac)
    assert passed == ["stock", "crypto", "kr_futures", "kr_options"]


# ── ⑶ 주문 접수 거래소 재지정 ───────────────────────────────────────────────

class _FakeStrategy:
    def __init__(self, asset_class, status="pending_entry", sid=11):
        self.id = sid
        self.user_id = 7
        self.asset_class = asset_class
        self.status = status
        self.venue = "auto"
        self.symbol = _SYMBOL.get(asset_class, "005930")


def _venue_detail(ac):
    with pytest.raises(HTTPException) as e:
        retarget_venue(11, VenueRetarget(venue="krx"), _FakeUser(), _FakeDB(_FakeStrategy(ac)))
    assert e.value.status_code == 400
    return str(e.value.detail)


def test_venue_reason_names_the_asset_class_in_korean():
    """★종전엔 「… (자산군: kr_options).」 이었다★"""
    d = _venue_detail("kr_options")
    assert d == "국내주식 예약 전략만 주문 접수 거래소를 지정할 수 있습니다 (자산군: 국내 옵션)."


@pytest.mark.parametrize("ac", _VENUE_BLOCKED)
def test_venue_reason_has_no_english_token(ac):
    """★막히는 여섯 자산군 전부★ — 사유문에 영문 토큰이 0건이다."""
    d = _venue_detail(ac)
    for tok in _ALL:
        assert tok not in d, (ac, d)
    assert f"(자산군: {ss._ac_label(ac)})." in d


def test_stock_strategy_still_passes_the_venue_gate():
    """★고객이 잃는 것이 0건이다★ 국내주식은 종전 그대로 통과한다."""
    s = ScheduledStrategy(
        id=11, user_id=7, instance_id=1, asset_class="stock",
        symbol="005930", status="pending_entry", venue="auto",
    )
    db = _FakeDB(s)
    retarget_venue(11, VenueRetarget(venue="krx"), _FakeUser(), db)
    assert s.venue == "krx"      # 접수 시간대가 실제로 바뀐다
    assert db.commits >= 1


# ── 이름은 한 벌에서만 온다 · 모르는 값은 지어내지 않는다 ───────────────────

@pytest.mark.parametrize("ac", _ALL)
def test_label_is_the_one_registry(ac):
    """★새 어휘 0글자★ 표 밖의 이름은 자산군 이름 한 벌 그대로다."""
    if ac in ss._ASSET_CLASS_LABEL:
        return
    assert ss._ac_label(ac) == ASSET_CLASS_NAMES[ac]


def test_unknown_instance_asset_class_kept_raw():
    """★§178★ 한 벌에도 없는 레거시 값은 **지어내지 않고** 그대로 적는다."""
    d = _detail("stock", "bond_kr")
    assert "전략 자산군(국내주식)이 인스턴스 자산군(bond_kr)과 다릅니다." in d


def test_route_does_not_keep_its_own_korean_copy():
    """세 사유문이 한글을 **직접** 적지 않는다 — 이름표가 갈라지는 것을 막는다."""
    src = open(ss.__file__, encoding="utf-8").read()
    for frag in ("전략 자산군({body.asset_class})", "자산군: {s.asset_class}"):
        assert frag not in src, frag
