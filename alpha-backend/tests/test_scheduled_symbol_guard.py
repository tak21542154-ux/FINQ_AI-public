"""예약매매 등록 — 심볼 ↔ 자산군 대조 (`_symbol_asset_class_guard`).

어긋난 채 등록되면 엔진 `_get_current_price` 가 0 을 받아 매 점검을 건너뛰고,
전략은 만료까지 pending_entry 로 앉아 있는다(화면엔 '감시중'). 그래서 등록
시점에 막는다. **판정 못 하는 모양은 통과시켜야 한다** — 막으면 멀쩡한 등록이
죽는다. 여기 통과 케이스가 그 계약이다.
"""
import pytest
from fastapi import HTTPException

from app.api.routes.scheduled_strategy import _symbol_asset_class_guard as guard


@pytest.mark.parametrize("asset_class,symbol", [
    ("stock", "AAPL"),        # 해외 티커를 국내주식으로
    ("stock", "TSLA"),
    ("us_stock", "005930"),   # 국내 6자리를 해외주식으로
    ("us_stock", "KRW-BTC"),  # 코인을 해외주식으로
    ("crypto", "005930"),     # 국내 6자리를 코인으로 (KRW-005930 은 없는 마켓)
])
def test_rejects_definite_mismatch(asset_class, symbol):
    with pytest.raises(HTTPException) as e:
        guard(asset_class, symbol)
    assert e.value.status_code == 400
    assert symbol in str(e.value.detail)


@pytest.mark.parametrize("asset_class,symbol", [
    ("stock", "005930"),
    ("stock", "00088K"),          # 신형우선주 — 6자리 숫자가 아니다. 판정 불가 → 통과
    ("us_stock", "AAPL"),
    ("us_stock", "GOOGL"),
    ("us_stock", "BRK.B"),        # 점 표기 — 판정 불가 → 통과
    ("crypto", "KRW-BTC"),
    ("crypto", "BTC"),            # 뒤에서 KRW- 가 붙는다. 티커 모양이라고 막으면 안 된다
    ("crypto", "DOGE"),
    ("spot", "BTC/USDT"),         # 대조 대상 자산군이 아니다
    ("futures", "BTC/USDT:USDT"),
    ("kr_futures", "101W9000"),
    ("kr_options", "201W3300"),
    ("kr_futures", "005930"),     # 코드 체계가 달라 대조하지 않는다
    ("stock", ""),                # 빈 심볼은 여기 책임이 아니다
    ("us_stock", None),
])
def test_passes_when_matching_or_unknown(asset_class, symbol):
    guard(asset_class, symbol)


def test_reject_message_names_both_asset_classes():
    """고객이 무엇을 고쳐야 하는지 사유에 있어야 한다(§178: 조용한 실패 금지)."""
    with pytest.raises(HTTPException) as e:
        guard("stock", "AAPL")
    detail = str(e.value.detail)
    assert "해외주식" in detail and "국내주식" in detail
