"""예약매매 등록 — 코인 심볼을 업비트 **상장 목록**으로 대조 (`_crypto_market_guard`).

모양 대조(`test_scheduled_symbol_guard.py`)는 코인을 일부러 통과시킨다 — 'BTC' 와
'AAPL' 은 모양이 같아 막으면 멀쩡한 코인 등록이 죽기 때문이다. 그 결과 'AAPL' 을
코인으로 넣으면 'KRW-AAPL' 로 저장되고, 엔진은 시세를 못 받아 만료까지
pending_entry 로 앉아 있는다. 모양이 아니라 상장 목록만이 사실이다.

★목록을 못 받은 경우(None)는 통과가 계약이다★ 거래소가 잠깐 막힌 것으로 멀쩡한
등록을 전부 거절하는 편이 더 나쁘다. 네트워크를 타지 않도록 대조 함수를 갈아끼운다.
"""
import asyncio

import pytest
from fastapi import HTTPException

import app.services.paper_market_crypto as pmc
from app.api.routes import scheduled_strategy as ss

_UNIVERSE = ["KRW-BTC", "KRW-ETH", "KRW-DOGE", "KRW-XRP"]


@pytest.fixture
def listed(monkeypatch):
    """상장 목록을 받은 상태."""
    monkeypatch.setattr(
        pmc, "krw_market_exists", lambda code: (code or "").strip().upper() in _UNIVERSE
    )


@pytest.fixture
def unavailable(monkeypatch):
    """목록을 못 받은 상태 — 있는지 없는지 **모른다**."""
    monkeypatch.setattr(pmc, "krw_market_exists", lambda code: None)


@pytest.mark.parametrize("symbol", ["KRW-AAPL", "KRW-TSLA", "KRW-NOTACOIN"])
def test_rejects_unlisted_krw_market(listed, symbol):
    with pytest.raises(HTTPException) as e:
        ss._crypto_market_guard("crypto", symbol)
    assert e.value.status_code == 400
    assert symbol in str(e.value.detail)


@pytest.mark.parametrize("symbol", ["KRW-BTC", "KRW-ETH", "krw-doge"])
def test_passes_listed(listed, symbol):
    ss._crypto_market_guard("crypto", symbol)


@pytest.mark.parametrize("symbol", ["KRW-AAPL", "KRW-BTC", "KRW-NOTACOIN"])
def test_passes_when_list_unavailable(unavailable, symbol):
    """모를 때 막으면 거래소 장애가 곧 등록 장애가 된다."""
    ss._crypto_market_guard("crypto", symbol)


@pytest.mark.parametrize("asset_class,symbol", [
    ("stock", "005930"),
    ("us_stock", "AAPL"),
    ("spot", "BTC/USDT"),
    ("futures", "BTC/USDT:USDT"),
    ("kr_futures", "101W9000"),
])
def test_only_looks_at_crypto(listed, asset_class, symbol):
    ss._crypto_market_guard(asset_class, symbol)


@pytest.mark.parametrize("symbol", ["BTC-ETH", "USDT-BTC", "BTC", "", None])
def test_out_of_scope_symbols_pass(listed, symbol):
    """원화마켓이 아닌 코드·정규화 전 심볼은 이 목록의 범위가 아니다."""
    ss._crypto_market_guard("crypto", symbol)


def test_lookup_failure_does_not_block(monkeypatch):
    """대조 자체가 터져도 등록은 살아 있어야 한다."""
    def boom(code):
        raise RuntimeError("upbit down")
    monkeypatch.setattr(pmc, "krw_market_exists", boom)
    ss._crypto_market_guard("crypto", "KRW-AAPL")


def test_reject_message_tells_what_to_do(listed):
    """§178 — 왜 막혔고 무엇을 해야 하는지 사유에 있어야 한다."""
    with pytest.raises(HTTPException) as e:
        ss._crypto_market_guard("crypto", "KRW-AAPL")
    detail = str(e.value.detail)
    assert "원화마켓" in detail and "검색" in detail


# ── 등록 전 미리보기도 같은 대조를 한다 ──────────────────────────────────
#
# 미리보기 시뮬레이션은 심볼로 **시세를 조달**한다(실일봉, 실패 시 mock). 대조가
# 없으면 'KRW-AAPL'(업비트에 없는 마켓)에도 손익을 지어내 보여주고, 고객은
# 그걸 보고 등록을 눌렀다가 그제서야 400 을 받았다.


@pytest.fixture(autouse=True)
def no_real_candles(monkeypatch):
    """실일봉 조달을 끊는다 — 이 파일이 보는 것은 **대조**이지 시세가 아니다.

    끊지 않으면 테스트가 거래소·FDR 을 실제로 두드려 느리고 불안정해진다.
    """
    async def _none(symbol, asset_class, days, warmup=0):
        return [], [], "테스트: 실일봉 조달 안 함"

    monkeypatch.setattr(ss, "_preview_real_candles", _none)


def _run(coro):
    """미리보기 라우트는 async 다 — 시세 조달을 await 해야 하기 때문."""
    return asyncio.run(coro)


def _preview_body(asset_class: str, symbol: str):
    return ss.ScheduledStrategyPreviewBody(
        asset_class=asset_class,
        symbol=symbol,
        entry_condition_type="market",
        entry_value=0,
        take_profit_pct=2.0,
        stop_loss_pct=1.5,
        days=30,
        base_price=100.0,
    )


@pytest.mark.parametrize("symbol", ["KRW-AAPL", "AAPL", "NOTACOIN"])
def test_preview_rejects_unlisted_krw_market(listed, symbol):
    """등록이 거절할 것은 미리보기도 거절한다 — 정규화 전 심볼('AAPL')도 포함."""
    with pytest.raises(HTTPException) as e:
        _run(ss.preview_scheduled(_preview_body("crypto", symbol), _current=None))
    assert e.value.status_code == 400


@pytest.mark.parametrize("symbol", ["BTC", "KRW-BTC", "doge"])
def test_preview_passes_listed(listed, symbol):
    """멀쩡한 코인은 그대로 시뮬레이션된다."""
    d = _run(ss.preview_scheduled(_preview_body("crypto", symbol), _current=None))
    assert "entry_hit" in d


def test_preview_uses_normalized_symbol(listed):
    """'BTC' 로 미리본 것과 'KRW-BTC' 로 등록한 것이 같은 종목이어야 한다."""
    a = _run(ss.preview_scheduled(_preview_body("crypto", "BTC"), _current=None))
    b = _run(ss.preview_scheduled(_preview_body("crypto", "KRW-BTC"), _current=None))
    assert a["daily"] == b["daily"]


def test_preview_passes_when_list_unavailable(unavailable):
    """목록을 못 받았다고 미리보기를 막으면 거래소 장애가 곧 화면 장애가 된다."""
    d = _run(ss.preview_scheduled(_preview_body("crypto", "KRW-AAPL"), _current=None))
    assert "entry_hit" in d


def test_preview_rejects_asset_class_mismatch(listed):
    """모양 대조도 같이 — 국내 6자리 코드를 해외주식으로 미리보면 거절."""
    with pytest.raises(HTTPException) as e:
        _run(ss.preview_scheduled(_preview_body("us_stock", "005930"), _current=None))
    assert e.value.status_code == 400


@pytest.mark.parametrize("asset_class,symbol", [
    ("stock", "005930"),
    ("us_stock", "AAPL"),
    ("spot", "BTC/USDT"),
    ("futures", "BTC/USDT:USDT"),
])
def test_preview_other_asset_classes_unaffected(listed, asset_class, symbol):
    d = _run(ss.preview_scheduled(_preview_body(asset_class, symbol), _current=None))
    assert "entry_hit" in d
