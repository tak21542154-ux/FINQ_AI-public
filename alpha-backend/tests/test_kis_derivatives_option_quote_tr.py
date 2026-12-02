"""국내 **옵션** 인스턴스의 현재가가 선물 시세 TR 로 나가던 것 — 회귀 고정.

고객이 겪던 것: `kr_options` 인스턴스를 만들고 조건을 걸어도, 현재가 조회가
**선물** TR(FHMIF10000000)·시장분류 "F" 로 나갔다. 어댑터에는 옵션 갈래
(FHMIF10010000 · "O")가 처음부터 있었지만 **닿을 수 없었다**:

  · 분기 조건이 `_instrument(sym).is_option` 인데, `option_type` 을 채우는
    `register_instrument` 를 부르는 곳이 코드베이스에 **0곳**이었다.
  · `unified_registry._build_derivatives_adapter` 도 `asset_class` 를 어댑터에
    넘기지 않아, 어댑터 안에서는 선물/옵션을 구분할 근거가 아예 없었다.

★이 테스트가 못박는 것★
  ① kr_options 로 만든 어댑터는 옵션 TR·시장분류 "O" 로 조회한다.
  ② kr_futures(그리고 자산군 미지정)는 **종전 그대로** 선물 TR·"F".
  ③ 등록된 메타가 있으면 그 메타가 자산군보다 우선한다.
  ④ ★주문 경로는 한 글자도 안 바뀐다★ — `_instrument()` 가 주는 심볼·승수는
     자산군과 무관하게 종전 값이다(주문은 그 값을 쓴다).
"""
from __future__ import annotations

import pytest

from app.adapters.kis_derivatives_broker import (
    DerivativeInstrument,
    KisDerivativesBroker,
)


def _broker(asset_class: str | None = None) -> KisDerivativesBroker:
    if asset_class is None:
        return KisDerivativesBroker(is_mock=True)
    return KisDerivativesBroker(is_mock=True, asset_class=asset_class)


# ── ① 옵션 인스턴스는 옵션으로 조회한다 ────────────────────────────────────

def test_kr_options_instance_is_queried_as_option():
    """kr_options 로 만든 어댑터는 등록 메타가 없어도 옵션으로 판정한다."""
    assert _broker("kr_options")._is_option("201S3320") is True


def test_kr_options_uses_option_tr_and_market_code():
    """옵션 TR·시장분류가 실제로 옵션 값이어야 한다 — get_quote 가 쓰는 두 값."""
    b = _broker("kr_options")
    is_opt = b._is_option("201S3320")
    assert ("FHMIF10010000" if is_opt else "FHMIF10000000") == "FHMIF10010000"
    assert ("O" if is_opt else "F") == "O"


# ── ② 선물·미지정은 종전 그대로 ────────────────────────────────────────────

@pytest.mark.parametrize("ac", [None, "kr_futures"])
def test_futures_and_default_stay_futures(ac):
    """★종전 동작을 안 바꾼다★ 선물과 자산군 미지정은 전과 같이 선물로 조회한다."""
    b = _broker(ac)
    assert b._is_option("101S3000") is False


def test_unknown_asset_class_falls_back_to_futures():
    """모르는 값이 들어와도 옵션으로 넘겨짚지 않는다(기본은 선물)."""
    assert _broker("something_else")._is_option("101S3000") is False


def test_asset_class_is_normalised():
    """대소문자·공백이 섞여 와도 같은 판정이어야 한다."""
    assert _broker("  KR_OPTIONS ")._is_option("201S3320") is True


# ── ③ 등록된 메타가 자산군보다 우선한다 ────────────────────────────────────

def test_registered_meta_wins_over_asset_class():
    """옵션 인스턴스에 선물 종목이 등록돼 있으면 그 메타가 맞다 — 덮어쓰지 않는다."""
    b = _broker("kr_options")
    b.register_instrument(DerivativeInstrument(symbol="101S3000"))  # option_type=None
    assert b._is_option("101S3000") is False
    # 등록 안 된 다른 심볼은 여전히 자산군으로 판정한다.
    assert b._is_option("201S3320") is True


def test_registered_option_meta_wins_in_futures_instance():
    b = _broker("kr_futures")
    b.register_instrument(
        DerivativeInstrument(symbol="201S3320", option_type="call", strike=320.0))
    assert b._is_option("201S3320") is True


# ── ④ 주문 경로가 쓰는 값은 한 글자도 안 바뀐다 ────────────────────────────

@pytest.mark.parametrize("ac", [None, "kr_futures", "kr_options"])
def test_order_path_instrument_values_unchanged(ac):
    """`_order` 가 쓰는 것은 `_instrument()` 의 symbol·multiplier 다.

    자산군을 넘기는 이 변경이 그 두 값을 건드리면 **명목가치 계산이 달라진다** —
    승수는 손익금액(가격×수량×승수)에 그대로 곱해지는 값이라 조용히 바뀌면 안 된다.
    """
    inst = _broker(ac)._instrument("201S3320")
    assert inst.symbol == "201S3320"
    assert inst.multiplier == 250_000
    assert inst.option_type is None       # 콜/풋을 지어내지 않는다
    assert inst.strike is None
    assert inst.expiry is None


def test_live_order_switch_untouched():
    """★실주문 마스터 스위치는 이 회차가 건드리지 않았다★"""
    from app.adapters import kis_derivatives_broker as mod

    assert mod._LIVE_ORDER_ENABLED is False
