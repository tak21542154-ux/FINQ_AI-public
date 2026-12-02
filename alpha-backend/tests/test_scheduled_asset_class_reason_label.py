"""예약매매 400 사유문의 **자산군 이름** (`_ac_label`).

★고친 결함★ `_finq_condition_guard` 의 400 은 자산군 이름을 세 칸짜리 표
(`_ASSET_CLASS_LABEL`)에 `.get(ac, ac)` 로 물어, 없으면 **내부 id 를 그대로** 적었다.
그런데 그 400 이 터지는 조건은 ★그 세 칸 밖일 때★ 다
(`_FINQ_CONDITION_ASSET_CLASSES` 가 표의 키와 **같은 셋**) — 그래서 이 줄을 읽은
고객은 ★언제나★ 「조건검색식 진입은 **futures** 자산군에서는 …」 처럼 영문 토큰을
읽었다. 이름은 백엔드에 이미 있었다(`services/asset_class_label.ASSET_CLASS_NAMES`).

★되돌아감을 막는다★ 아래 `test_no_english_token_for_any_blocked_asset_class` 는
400 이 터지는 **네 자산군 전부**를 돌며 사유문에 영문 토큰이 0건임을 단언한다.
"""
import pytest
from fastapi import HTTPException

from app.api.routes import scheduled_strategy as ss
from app.services.asset_class_label import ASSET_CLASS_NAMES

#: 등록 스키마가 받는 일곱 자산군 (`ScheduledStrategyCreate.asset_class` 의 pattern).
_ALL = ("stock", "us_stock", "crypto", "spot", "futures", "kr_futures", "kr_options")

#: `_finq_condition_guard` 의 400 이 터지는 자산군 — 종전에 영문 id 가 새던 전부.
_BLOCKED = tuple(a for a in _ALL if a not in ss._FINQ_CONDITION_ASSET_CLASSES)


class _Body:
    """`_finq_condition_guard` 가 읽는 세 칸만 가진 최소 바디."""

    def __init__(self, asset_class, entry_condition_type="finq_condition", entry_value=1.0):
        self.asset_class = asset_class
        self.entry_condition_type = entry_condition_type
        self.entry_value = entry_value


# ── 결함이 실제로 그 네 자산군에서만 터진다는 것부터 못 박는다 ──────────────

def test_blocked_set_is_exactly_the_four_outside_the_table():
    """표의 세 칸과 통과 집합이 **같은 셋**이라 사유문은 항상 표 밖을 적는다."""
    assert set(ss._ASSET_CLASS_LABEL) == set(ss._FINQ_CONDITION_ASSET_CLASSES)
    assert _BLOCKED == ("spot", "futures", "kr_futures", "kr_options")


# ── 이름표 ────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("ac,expected", [
    ("stock", "국내주식"),
    ("us_stock", "해외주식"),
    ("crypto", "코인(원화마켓)"),
])
def test_existing_three_labels_unchanged(ac, expected):
    """★세 칸은 한 글자도 안 바뀐다★ 다른 사유문·모의투자 화면과 같은 글자다."""
    assert ss._ac_label(ac) == expected


@pytest.mark.parametrize("ac,expected", [
    ("spot", "코인 현물"),
    ("futures", "코인 선물"),
    ("kr_futures", "국내 선물"),
    ("kr_options", "국내 옵션"),
])
def test_four_missing_labels_now_korean(ac, expected):
    assert ss._ac_label(ac) == expected


@pytest.mark.parametrize("ac", _ALL)
def test_label_comes_from_the_one_registry(ac):
    """★새 말을 지어내지 않는다★ 표 밖의 이름은 자산군 이름 한 벌 그대로다."""
    if ac in ss._ASSET_CLASS_LABEL:
        return
    assert ss._ac_label(ac) == ASSET_CLASS_NAMES[ac]


def test_unknown_value_kept_raw():
    """★§178★ 한 벌에도 없으면 받은 값을 그대로 적는다(지어내지 않는다)."""
    assert ss._ac_label("bond_kr") == "bond_kr"
    assert ss._ac_label("") == ""
    assert ss._ac_label(None) == ""


def test_whitespace_is_trimmed():
    assert ss._ac_label("  futures  ") == "코인 선물"


# ── 고객이 실제로 받는 400 ────────────────────────────────────────────────

@pytest.mark.parametrize("ac", _BLOCKED)
def test_no_english_token_for_any_blocked_asset_class(ac):
    """★되돌아감을 막는 줄★ 사유문에 내부 id 가 0건이어야 한다."""
    with pytest.raises(HTTPException) as e:
        ss._finq_condition_guard(None, None, _Body(ac))
    detail = e.value.detail
    assert e.value.status_code == 400
    assert ac not in detail, detail
    assert ASSET_CLASS_NAMES[ac] in detail, detail


@pytest.mark.parametrize("ac", _BLOCKED)
def test_blocked_reason_keeps_its_other_words(ac):
    """바뀐 것은 ★이름 한 칸★ 뿐이다 — 나머지 문장은 그대로다."""
    with pytest.raises(HTTPException) as e:
        ss._finq_condition_guard(None, None, _Body(ac))
    detail = e.value.detail
    assert "조건검색식 진입은" in detail
    assert "자산군에서는 아직 지원하지 않습니다" in detail
    assert "(국내주식·해외주식·코인만 가능)" in detail
    assert "조건이 영원히 발동하지 않습니다" in detail


@pytest.mark.parametrize("ac", ss._FINQ_CONDITION_ASSET_CLASSES)
def test_allowed_asset_classes_pass_this_gate(ac):
    """★통과하는 셋은 종전 그대로★ 이 문에서 거절되지 않는다(조건식 조회로 넘어간다).

    DB 를 안 주었으므로 이 문을 지나면 **다른** 예외가 난다 — 400 이 아닌 것만 본다.
    """
    with pytest.raises(Exception) as e:
        ss._finq_condition_guard(None, None, _Body(ac))
    assert not (
        isinstance(e.value, HTTPException)
        and e.value.status_code == 400
        and "자산군에서는 아직 지원하지 않습니다" in str(e.value.detail)
    )


def test_other_entry_conditions_untouched():
    """`finq_condition` 이 아니면 이 문은 아무것도 하지 않는다 — 종전 그대로."""
    assert ss._finq_condition_guard(None, None, _Body("futures", "price_below")) is None


# ── 종목/자산군 불일치 사유문(같은 표를 쓰는 둘째 자리) ────────────────────

def test_symbol_mismatch_reason_still_korean_both_sides():
    """이 자리는 양쪽이 표 안이라 ★한 글자도 안 바뀐다★ (세고 적는다)."""
    with pytest.raises(HTTPException) as e:
        ss._symbol_asset_class_guard("us_stock", "005930")
    detail = e.value.detail
    assert "국내주식 종목인데" in detail
    assert "해외주식 전략으로 등록하려 합니다" in detail
    assert "005930" not in detail.replace("종목 '005930'", "")
