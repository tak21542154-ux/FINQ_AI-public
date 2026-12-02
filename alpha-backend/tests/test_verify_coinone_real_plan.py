"""코인원 실주문 검증 스크립트의 주문 계획 (scripts/verify_coinone_real.py).

실계좌에 나가는 금액·가격이 계산되는 자리라, 네트워크 없이 경계만 고정한다.
값은 2026-11-06 공개 API 실측(KRW-BTC: 호가 10,000 · 수량 1e-8 · 최소 5,000원).
"""
import importlib.util
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "verify_coinone_real", Path(__file__).resolve().parents[1] / "scripts" / "verify_coinone_real.py")
vcr = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(vcr)

BTC = dict(price_unit=10_000.0, qty_unit=1e-8, min_order=5_000.0)


def test_price_is_far_below_bid_and_on_tick():
    price, qty = vcr.plan_no_fill_order(103_170_000, **BTC)
    assert price <= 103_170_000 * 0.80
    assert price % 10_000 == 0


def test_notional_clears_minimum_and_stays_under_hard_cap():
    price, qty = vcr.plan_no_fill_order(103_170_000, **BTC)
    assert price * qty >= 5_000
    assert price * qty <= vcr.HARD_CAP_KRW


def test_qty_respects_unit():
    _, qty = vcr.plan_no_fill_order(103_170_000, **BTC)
    assert abs(qty / 1e-8 - round(qty / 1e-8)) < 1e-6


def test_hard_cap_refuses_large_notional():
    with pytest.raises(ValueError):
        vcr.plan_no_fill_order(103_170_000, notional=50_000, **BTC)


def test_coarse_qty_unit_that_would_exceed_cap_is_refused():
    # 수량단위가 1 BTC 라면 1개 = 8천만원 — 절대 내지 않는다
    with pytest.raises(ValueError):
        vcr.plan_no_fill_order(103_170_000, price_unit=10_000, qty_unit=1.0, min_order=5_000)


@pytest.mark.parametrize("bad", [dict(bid=0), dict(price_unit=0), dict(qty_unit=0)])
def test_zero_inputs_refused(bad):
    args = dict(bid=103_170_000, **BTC)
    args.update(bad)
    with pytest.raises(ValueError):
        vcr.plan_no_fill_order(**args)


def test_adapter_tick_matches_exchange_rule_for_btc():
    from app.adapters.coinone_adapter import CoinoneAdapter
    price, _ = vcr.plan_no_fill_order(103_170_000, **BTC)
    assert CoinoneAdapter._align_price(price) == price


def test_floor_ceil_units():
    assert vcr.floor_to_unit(0.000058159, 1e-8) == pytest.approx(0.00005815)
    assert vcr.ceil_to_unit(0.000058151, 1e-8) == pytest.approx(0.00005816)
