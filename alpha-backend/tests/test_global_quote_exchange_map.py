"""글로벌 현물·선물 고객이 «시세·호가를 받을 거래소» 로 접히는지 못박는다.

★왜 이 시험이 생겼나 — 실측 2026-10-01, 추측 0건★
고객이 고를 수 있는 글로벌 현물 거래소는 여섯(`SPOT_BROKERS`)인데, 그중 **셋**
(`binance_spot`·`bybit_spot`·`okx_spot`)이 `futures.py:_PUBLIC_ID_MAP` 에 없었다.
`_public_exchange` 는 표에 없는 코드를 **그대로** ccxt 거래소 id 로 쓰므로
`hasattr(ccxt, "okx_spot")` → False → `None` 이 되어,
  · `GET /api/futures/ticker/...`  → 빈 시세
  · `GET /api/futures/candles/...` → `source='none'` + 빈 배열
  · `GET /api/futures/orderbook/..`→ `source='none'` + 「okx_spot 공개 시세
    클라이언트를 만들 수 없습니다」
가 나갔다. 그리고 데스크톱(`coinmarket.ts exchangeIdFor`)은 `binance_spot`·
`bybit_spot` 두 줄만 접고 `okx_spot` 은 그대로 보내므로 — ★OKX 현물 계좌 고객만★
호가창이 통째로 비어 있었다.

★이 시험이 지키는 것★ 거래소 코드가 하나 늘었을 때 **조용히 같은 구멍으로 빠지는
것**을 막는다. 새 코드는 ⑴ ccxt id 로 접히거나 ⑵ 「ccxt 에 없음(None)」 이라고
표에 **명시**되어야 한다. 둘 다 아니면 이 시험이 빨강이 된다.

★네트워크를 쓰지 않는다★ `_public_exchange` 는 ccxt 객체를 **만들기만** 한다
(`fetch_*` 를 부르지 않는다). 그래서 이 시험은 오프라인에서도 돈다.
"""
import pytest

from app.adapters.unified_registry import UnifiedRegistry
from app.api.routes import futures as fut


def _ccxt_async():
    try:
        import ccxt.async_support as ccxt_async
    except ImportError:  # pragma: no cover - 운영/CI 에는 설치돼 있다
        pytest.skip("ccxt 미설치 — 이 시험은 ccxt 가 있을 때만 뜻이 있다")
    return ccxt_async


# 고객이 글로벌 현물·선물 계좌로 고를 수 있는 거래소 코드 전부.
# ★목록을 손으로 적지 않는다★ 계좌 생성이 받는 표를 그대로 읽는다 —
# 거래소가 늘면 이 시험이 **저절로** 그 코드까지 묻는다.
ALL_GLOBAL_CODES = sorted(UnifiedRegistry.SPOT_BROKERS | UnifiedRegistry.CCXT_BROKERS)

# ccxt 에 거래소 자체가 없어 공개 시세를 받을 수 없는 코드 (사실 그대로).
NO_PUBLIC_SOURCE = {"tapbit"}


def test_all_global_broker_codes_are_accounted_for():
    """★고를 수 있는 코드는 하나도 «표에 없어서» 빠지지 않는다★"""
    ccxt_async = _ccxt_async()
    unaccounted = []
    for code in ALL_GLOBAL_CODES:
        if code in NO_PUBLIC_SOURCE:
            continue
        ex_id = fut._PUBLIC_ID_MAP.get(code, code)
        if not ex_id or not hasattr(ccxt_async, ex_id):
            unaccounted.append(code)
    assert unaccounted == [], (
        f"ccxt 거래소로 접히지 않는 코드가 있다: {unaccounted}. "
        f"futures.py _PUBLIC_ID_MAP 에 ccxt id 를 적거나, "
        f"공개 시세가 없으면 None 으로 명시하라."
    )


@pytest.mark.parametrize("code", sorted(UnifiedRegistry.SPOT_BROKERS))
def test_every_spot_broker_gets_a_public_client(code):
    """★글로벌 현물 여섯 전부 공개 시세 클라이언트가 만들어진다★

    예전에는 `binance_spot`·`bybit_spot`·`okx_spot` 셋이 `None` 이었다.
    """
    _ccxt_async()
    assert fut._public_exchange(code, "spot") is not None, (
        f"{code} 현물 고객은 시세·캔들·호가를 한 건도 못 받는다"
    )


@pytest.mark.parametrize(
    "code,expected",
    [("okx_spot", "okx"), ("binance_spot", "binance"), ("bybit_spot", "bybit"),
     ("binance_futures", "binance")],
)
def test_spot_codes_fold_onto_their_real_exchange(code, expected):
    """★접히는 대상이 «같은 거래소» 여야 한다★

    다른 거래소로 접으면 고객이 고른 곳과 다른 시장의 값을 그 거래소 것이라고
    말하게 된다(§178). 코드 이름과 접히는 id 가 같은 회사인지 못박는다.
    """
    assert fut._PUBLIC_ID_MAP[code] == expected


@pytest.mark.parametrize("code", sorted(NO_PUBLIC_SOURCE))
def test_unsupported_exchange_stays_unsupported(code):
    """★없는 것을 있다고 하지 않는다(§178)★ tapbit 은 ccxt 에 거래소가 없다."""
    ccxt_async = _ccxt_async()
    assert not hasattr(ccxt_async, code), (
        f"{code} 가 ccxt 에 생겼다 — 그러면 _PUBLIC_ID_MAP 의 None 을 지워야 한다"
    )
    assert fut._PUBLIC_ID_MAP.get(code) is None
    assert fut._public_exchange(code, "spot") is None
    assert fut._public_exchange(code, "future") is None


def test_futures_codes_still_get_a_client():
    """★선물 쪽이 깨지지 않았다★ 종전에 되던 넷은 그대로 된다."""
    _ccxt_async()
    for code in sorted(UnifiedRegistry.CCXT_BROKERS - NO_PUBLIC_SOURCE):
        assert fut._public_exchange(code, "future") is not None, code


def test_market_type_is_not_decided_by_the_map():
    """★현물 심볼에는 현물 값이 간다★ 시장은 심볼 모양이 고른다(표가 아니다).

    `okx_spot`→`okx` 로 접어도 `BTC/USDT`(콜론 없음)는 현물, `BTC/USDT:USDT` 는
    무기한이다. 접은 탓에 선물 값이 현물 자리에 오는 일이 없음을 못박는다.
    """
    assert fut.market_type_for("BTC/USDT") == "spot"
    assert fut.market_type_for("BTC/USDT:USDT") == "future"
    # 시장별로 **따로** 캐시된다 — 한 객체의 defaultType 을 나중에 바꾸면
    # 이미 로드된 마켓 표가 남아 조용히 틀린 시장을 가리킨다.
    _ccxt_async()
    spot = fut._public_exchange("okx_spot", "spot")
    fut_cl = fut._public_exchange("okx_spot", "future")
    assert spot is not fut_cl
    assert spot.options["defaultType"] == "spot"
    assert fut_cl.options["defaultType"] == "future"


def test_okx_spot_shares_one_client_with_okx():
    """★표를 두 벌로 만들지 않았다★ `okx_spot` 과 `okx` 는 같은 객체를 쓴다.

    따로 만들면 같은 거래소에 레이트리밋 버킷이 둘 생겨, 한쪽이 429 를 받는
    동안 다른 쪽은 그것을 모른다.
    """
    _ccxt_async()
    assert fut._public_exchange("okx_spot", "spot") is fut._public_exchange("okx", "spot")
