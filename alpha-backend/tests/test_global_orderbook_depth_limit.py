"""글로벌 호가가 «거래소가 받아 주는 단수» 로 올려 물어지는지 못박는다.

★왜 이 시험이 생겼나 — 운영에서 직접 재서 셌다(2026-10-01, 추측 0건)★
고객 화면은 PC·폰 **둘 다 `limit=15`** 를 보낸다
(`coinmarket.ts fetchGlobalOrderbookResult` 기본값 15 · `useLivePrice.ts:446` 하드코딩 15).
그 값을 ccxt 에 그대로 넘기면 운영에서 두 자리가 **거절**했다 ::
  · `binance` + 무기한(`BTC/USDT:USDT`) → `{"code":-4021,"msg":"15 is not valid
    depth limit"}` → `source='none'` · 호가 0단
    ★글로벌 **선물** 계좌 고객의 호가창이 통째로 비어 있었다★
    (`binance_futures` 는 `_PUBLIC_ID_MAP` 으로 `binance` 로 접힌다 — 같은 자리다.)
  · `kucoin` 현물·무기한 양쪽 → `kucoin fetchOrderBook() limit argument must be
    20 or 100` → `source='none'` · 호가 0단
    ★쿠코인 현물 계좌 고객의 호가창이 통째로 비어 있었다★
같은 `limit=15` 로 `bybit`·`okx`·`coinbase`·`kraken`·`binance` **현물** 은 전부
`source='public'` 15단으로 통과했다 — 그래서 표에 적힌 것은 정확히 그 둘이다.

★이 시험이 지키는 것★
 ⑴ 고객이 실제로 보내는 `limit=15` 가 두 자리에서 **거절당하지 않는 값**으로 바뀐다.
 ⑵ 올려 물어도 **고객 화면의 단수는 안 변한다** — 응답을 요청한 단수로 자른다.
 ⑶ 표에 없는 거래소는 **그대로** 넘긴다(없던 문제를 만들지 않는다).

★네트워크를 쓰지 않는다★ `fetch_order_book` 을 가짜로 바꿔, 거래소가 하던 거절을
**그 자리에서 그대로 재현**한다(허용값이 아니면 예외를 던진다).
"""
import pytest

from app.api.routes import futures as fut


# 고객 화면이 실제로 보내는 값. ★손으로 고른 숫자가 아니다★ —
# PC `coinmarket.ts` 기본값과 폰 `useLivePrice.ts` 하드코딩이 둘 다 이 값이다.
CUSTOMER_LIMIT = 15

# 운영에서 거절을 직접 받은 자리 (ccxt id, market_type) → 거래소가 받아 주는 값들.
MEASURED_REJECTIONS = {
    ("binance", "future"): (5, 10, 20, 50),
    ("kucoin", "spot"): (20, 100),
    ("kucoin", "future"): (20, 100),
}


@pytest.mark.parametrize("key,allowed", sorted(MEASURED_REJECTIONS.items()))
def test_customer_limit_is_raised_to_an_accepted_value(key, allowed):
    """★고객이 보내는 15 가 거래소가 받아 주는 값으로 바뀐다★"""
    ccxt_id, market_type = key
    got = fut.ccxt_depth_limit(ccxt_id, market_type, CUSTOMER_LIMIT)
    assert got in allowed, (
        f"{ccxt_id}/{market_type} 에 {got} 를 물으면 거절당한다. 받아 주는 값: {allowed}"
    )


@pytest.mark.parametrize("key,allowed", sorted(MEASURED_REJECTIONS.items()))
def test_never_asks_for_fewer_levels_than_requested(key, allowed):
    """★내리지 않는다★ 내리면 「15단을 물었는데 10단이 왔다」가 된다."""
    ccxt_id, market_type = key
    for limit in range(1, 51):  # 라우트 상한이 50 이다(`le=50`)
        got = fut.ccxt_depth_limit(ccxt_id, market_type, limit)
        assert got >= limit or got == allowed[-1], (
            f"{ccxt_id}/{market_type} limit={limit} → {got} (요청보다 적다)"
        )
        assert got in allowed


def test_unlisted_exchanges_pass_through_unchanged():
    """★표에 없는 거래소는 건드리지 않는다★ 지금 되는 것을 깨지 않는다."""
    # 운영에서 limit=15 로 통과한 자리들 — 바꿀 이유가 0건이다.
    for ccxt_id, market_type in (
        ("binance", "spot"), ("bybit", "spot"), ("bybit", "future"),
        ("okx", "spot"), ("okx", "future"), ("coinbase", "spot"), ("kraken", "spot"),
    ):
        assert fut.ccxt_depth_limit(ccxt_id, market_type, CUSTOMER_LIMIT) == CUSTOMER_LIMIT


class _FakeExchange:
    """거래소의 거절을 그대로 재현하는 가짜 ccxt 객체(네트워크 0회)."""

    def __init__(self, ex_id: str, allowed=None):
        self.id = ex_id
        self._allowed = allowed
        self.asked_limit = None

    async def fetch_order_book(self, symbol, limit=None):
        self.asked_limit = limit
        if self._allowed is not None and limit not in self._allowed:
            # 운영에서 받은 것과 같은 모양의 거절.
            raise ValueError(
                f"{self.id} fetchOrderBook() limit argument must be "
                + " or ".join(str(a) for a in self._allowed)
            )
        levels = [[100.0 + i, 1.0 + i] for i in range(limit or 0)]
        return {"asks": levels, "bids": levels, "timestamp": 1}


@pytest.mark.anyio
@pytest.mark.parametrize("exchange,symbol,ccxt_id,allowed", [
    # ★운영에서 비어 있던 바로 그 두 자리★
    ("binance_futures", "BTC/USDT:USDT", "binance", (5, 10, 20, 50)),
    ("kucoin", "BTC/USDT", "kucoin", (20, 100)),
])
async def test_orderbook_route_no_longer_returns_empty(
    monkeypatch, exchange, symbol, ccxt_id, allowed,
):
    """★고객이 겪던 «호가창이 통째로 빈» 응답이 사라진다★"""
    fake = _FakeExchange(ccxt_id, allowed)
    monkeypatch.setattr(fut, "_public_exchange", lambda ex, mt="future": fake)

    res = await fut.get_futures_orderbook(symbol, exchange=exchange, limit=CUSTOMER_LIMIT)

    assert res["source"] == "public", f"여전히 비어 있다: {res.get('reason')}"
    # ⑴ 거래소에는 받아 주는 값으로 물었다.
    assert fake.asked_limit in allowed
    # ⑵ ★고객 화면의 단수는 요청한 그대로다★ — 20단을 그리지 않는다.
    assert len(res["asks"]) == CUSTOMER_LIMIT
    assert len(res["bids"]) == CUSTOMER_LIMIT


@pytest.mark.anyio
async def test_working_exchange_still_asks_exactly_what_was_requested(monkeypatch):
    """★지금 되는 거래소는 물음도 안 바뀐다★ (운영에서 15단으로 통과한 자리)"""
    fake = _FakeExchange("okx")  # 허용값 제약 없음 = 운영에서 15 가 통과한 자리
    monkeypatch.setattr(fut, "_public_exchange", lambda ex, mt="future": fake)

    res = await fut.get_futures_orderbook("BTC/USDT:USDT", exchange="okx", limit=CUSTOMER_LIMIT)

    assert res["source"] == "public"
    assert fake.asked_limit == CUSTOMER_LIMIT
