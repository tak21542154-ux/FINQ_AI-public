# -*- coding: utf-8 -*-
"""계좌 생성·수정이 거절할 때 자산군을 «고객이 읽는 이름» 으로 적는다 (조각 ᵈʳᵛ-ⁱⁿˢᵃᶜˡᵃᵇᵉˡ).

★고객이 겪던 일 — 소스로 셌다(추측 0건)★
`/api/instances` 의 거절 사유 두 곳이 자산군을 **내부 id 그대로** 적었다 ::

  · `_assert_asset_class_allowed` 의 OCX 문
    「OCX 연결은 국내주식만 가능합니다. **crypto** 자산군은 OpenAPI 만 지원.」
  · `ASSET_CLASS_RUNNING_DETAIL`(가동중 수정 409)
    「가동중인 계좌는 자산군을 바꿀 수 없습니다(현재 **stock** → **spot**).」

★이 줄의 독자는 100% 영문 토큰을 읽었다★ OCX 문이 터지는 조건이 `ac != "stock"`
이라, 이 문장을 읽는 고객의 자산군은 **언제나** 이름표가 필요한 값이다. 409 쪽은
두 칸 모두 내부 id 여서 모든 독자가 둘을 읽었다.

★새 한글 0글자★ 이름은 백엔드에 이미 있던 한 벌(`services/asset_class_label.py`
`ASSET_CLASS_NAMES` 일곱 칸)이고 PC·폰 `assetClassLabel.ts` 와 **같은 글자**다.
표를 이 파일에 다시 적으면 다음 회차에 또 갈린다 — 그래서 이 시험도 그 한 벌을
읽어서 대조한다.

★모르는 값은 지어내지 않는다(§178)★ 한 벌에 없으면 받은 값 그대로다.
'기타'·'주식' 으로 뭉개면 고객이 무엇을 보고 있는지 알 수 없게 된다.

★판정은 한 줄도 안 바꿨다★ 거절 여부·HTTP 코드·자산군 집합 전부 종전 그대로다.
바뀌는 것은 그 문장의 자산군 **이름 한 칸**뿐이다.
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi import HTTPException  # noqa: E402

from app.api.routes import instances as instances_route  # noqa: E402
from app.services.asset_class_label import ASSET_CLASS_NAMES  # noqa: E402

_allowed = instances_route._assert_asset_class_allowed
VALID = instances_route.VALID_ASSET_CLASSES

# OCX 문이 실제로 터지는 자산군 — `stock` 을 뺀 나머지 전부가 이 줄의 독자다.
OCX_BLOCKED = tuple(ac for ac in VALID if ac != "stock")


def _ocx_detail(asset_class: str) -> str:
    with pytest.raises(HTTPException) as ei:
        _allowed("kiwoom", asset_class, "ocx")
    assert ei.value.status_code == 400
    return str(ei.value.detail)


# ── OCX 거절 사유 ──────────────────────────────────────────────────────────

def test_blocked_set_is_six_not_empty():
    """이 시험이 재는 독자가 «실제로 있다» 는 것부터 못박는다."""
    assert OCX_BLOCKED == ("us_stock", "crypto", "spot", "futures",
                           "kr_futures", "kr_options")


@pytest.mark.parametrize("ac", OCX_BLOCKED)
def test_ocx_detail_uses_korean_name(ac):
    detail = _ocx_detail(ac)
    assert ASSET_CLASS_NAMES[ac] in detail, detail


@pytest.mark.parametrize("ac", OCX_BLOCKED)
def test_ocx_detail_has_no_internal_id(ac):
    """내부 id 가 한 글자도 새 나가지 않는다 — 이것이 고객이 읽던 그 낱말이다."""
    assert ac not in _ocx_detail(ac)


@pytest.mark.parametrize("ac", OCX_BLOCKED)
def test_ocx_detail_keeps_the_rest_of_the_sentence(ac):
    """바뀐 것은 이름 한 칸뿐이다 — 무엇을 해야 하는지는 종전 그대로 말한다."""
    detail = _ocx_detail(ac)
    assert "OCX 연결은 국내주식만 가능합니다." in detail
    assert "OpenAPI 만 지원." in detail


def test_stock_with_ocx_is_still_allowed():
    """국내주식 + OCX 는 ★종전 그대로★ 통과한다(판정 0줄 변경)."""
    _allowed("kiwoom", "stock", "ocx")


@pytest.mark.parametrize("ac", VALID)
def test_openapi_never_hits_this_gate(ac):
    """OCX 가 아니면 이 문은 아무것도 하지 않는다 — 종전 그대로."""
    _allowed("kiwoom", ac, "openapi")


@pytest.mark.parametrize("ac", ["bond_kr", "unknown", "CRYPTO"])
def test_unknown_asset_class_is_passed_through(ac):
    """한 벌에 없는 값은 **지어내지 않고** 받은 값 그대로다(§178).

    `CRYPTO` 는 한 벌이 `lower()` 로 받으므로 「코인 KR」 이 된다 — 그것도
    지어낸 말이 아니라 같은 표의 글자다.
    """
    detail = _ocx_detail(ac)
    if ac.lower() in ASSET_CLASS_NAMES:
        assert ASSET_CLASS_NAMES[ac.lower()] in detail
    else:
        assert ac in detail


def test_empty_asset_class_falls_back_to_stock_and_passes():
    """빈 값은 종전처럼 `stock` 으로 읽혀 통과한다 — 거절 여부가 안 바뀐다."""
    _allowed("kiwoom", "", "ocx")
    _allowed("kiwoom", None, "ocx")


# ── 가동중 수정 409 사유 ───────────────────────────────────────────────────

def test_running_detail_template_still_has_both_slots():
    tpl = instances_route.ASSET_CLASS_RUNNING_DETAIL
    assert "{current}" in tpl and "{wanted}" in tpl


@pytest.mark.parametrize("cur,want", [
    ("stock", "crypto"), ("crypto", "spot"), ("us_stock", "kr_options"),
    ("spot", "futures"), ("kr_futures", "stock"),
])
def test_running_detail_reads_in_korean(cur, want):
    """라우트가 넣는 값 그대로 지어 본다 — 두 칸 다 고객 말이어야 한다."""
    label = instances_route.asset_class_label
    detail = instances_route.ASSET_CLASS_RUNNING_DETAIL.format(
        current=label(cur), wanted=label(want),
    )
    assert ASSET_CLASS_NAMES[cur] in detail
    assert ASSET_CLASS_NAMES[want] in detail
    assert cur not in detail and want not in detail


def test_running_detail_still_names_the_button():
    """이름표를 끼우면서 «무엇을 해야 하는지» 를 잃지 않았는지 본다."""
    label = instances_route.asset_class_label
    detail = instances_route.ASSET_CLASS_RUNNING_DETAIL.format(
        current=label("stock"), wanted=label("crypto"),
    )
    assert "[중지]" in detail
    assert "가동중인 계좌는 자산군을 바꿀 수 없습니다" in detail


# ── 표를 두 벌로 만들지 않았는지 ───────────────────────────────────────────

def test_route_does_not_keep_its_own_asset_class_table():
    """라우트 파일이 자산군 이름을 스스로 적으면 다음 회차에 또 갈린다."""
    src = open(instances_route.__file__, encoding="utf-8").read()
    for name in ASSET_CLASS_NAMES.values():
        assert f'"{name}"' not in src, name
    assert "from app.services.asset_class_label import asset_class_label" in src


def test_label_table_covers_every_valid_asset_class():
    """생성·수정이 받는 일곱 값 전부에 이름이 있다 — 빠지면 그 값이 영문으로 샌다."""
    assert set(VALID) <= set(ASSET_CLASS_NAMES)
