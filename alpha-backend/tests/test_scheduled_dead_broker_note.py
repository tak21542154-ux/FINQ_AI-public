# -*- coding: utf-8 -*-
"""broker 가 `None` 일 때 남기는 사유가 «기다리면 될 일» 과 «영영 안 올 일» 을 가르는가.

BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹ — 이 문장은 `last_check_note` 로 저장되어 PC·폰의 🔍 줄에
그대로 나간다. 어댑터가 0건인 증권사(IBKR·Schwab·TD·유안타·KB·NXT)에 「연결이 없어
점검할 수 없습니다」 라고만 하면 고객은 재접속을 기다린다.
"""
import pytest

from app.engine.scheduled_strategy_engine import (
    broker_unavailable_note,
    _BROKER_NONE_TRANSIENT,
    _BROKER_NONE_NO_ADAPTER,
)
from app.adapters.unified_registry import UnifiedRegistry


@pytest.mark.parametrize("bt", sorted(UnifiedRegistry.US_STOCK_NO_ADAPTER))
def test_해외주식_어댑터_0건은_기다려도_안_온다고_말한다(bt):
    note = broker_unavailable_note(bt, "us_stock")
    assert note == _BROKER_NONE_NO_ADAPTER
    assert "기다려도" in note


@pytest.mark.parametrize("bt", ["yuanta", "kb", "nxt"])
def test_표에도_없는_증권사는_같은_사유로_갈린다(bt):
    assert broker_unavailable_note(bt, "stock") == _BROKER_NONE_NO_ADAPTER


@pytest.mark.parametrize("bt", ["kiwoom", "kis", "upbit", "binance"])
def test_어댑터가_있는_증권사는_원래_문장_그대로(bt):
    """붙을 수 있는데 이번에 못 붙은 것 — 재시도로 나을 수 있다. 지어내지 않는다."""
    assert broker_unavailable_note(bt, None) == _BROKER_NONE_TRANSIENT


@pytest.mark.parametrize("bt", [None, "", "   "])
def test_증권사_값이_비면_단정하지_않는다(bt):
    """§178 — 모르면 «영영 안 온다» 고 말하지 않는다."""
    assert broker_unavailable_note(bt, "stock") == _BROKER_NONE_TRANSIENT


def test_사유는_저장_한도_200자를_넘지_않는다():
    """`_record_check` 이 200자에서 자른다 — 잘리면 문장이 끊긴 채 화면에 나간다."""
    assert len(_BROKER_NONE_NO_ADAPTER) <= 200
    assert len(_BROKER_NONE_TRANSIENT) <= 200
