"""브리지 시세·호가 캐시 정리 — 「1시간 미사용」이 실제로 1시간이 되도록 (회귀 고정).

과거 결함(실제로 센 것): `broker_bridge/bridge_server.py` 의 5분 주기 메모리 정리는
`now - v.get("_ts", 0) > 3600` 으로 「1시간 이상 미사용 종목」만 지우려 했는데,
`quotes`·`orderbooks` 엔트리에 `_ts` 를 넣는 자리가 **한 곳도 없었다**. 그래서
`v.get("_ts", 0)` 은 언제나 `0` 이고 `now`(에포크 초)는 늘 3600 보다 커서 조건이
**항상 참** — 5분마다 두 캐시가 통째로 비었다.

고객 쪽에서 벌어지던 일:
  · 실시간 체결 반영이 `if code in _cache["quotes"]` 안에서만 일어나므로 청소 뒤
    그 종목의 실시간 시세 push 가 조용히 멈춘다(WS 소비자는 실재한다 — 데스크톱
    `config.ts` `ws://localhost:5001`, 백엔드 `bridge_relay.py`).
  · `_tr_request` 는 3초 timeout 이면 그냥 돌아오고 `get_quote`/`get_orderbook` 은
    캐시를 내므로, 청소 직후에는 「직전 값」 대신 `no data` 가 나간다.

여기서 못박는 것은 판정뿐이다 — 캐시에 **담기는 값**과 payload 모양은 이 조각이
한 글자도 바꾸지 않았다.
"""

import sys
from pathlib import Path

import pytest

# broker_bridge 는 백엔드 패키지 밖이라 경로를 직접 추가한다(순수 모듈, 의존성 없음).
_BRIDGE_DIR = Path(__file__).resolve().parents[2] / "broker_bridge"
if str(_BRIDGE_DIR) not in sys.path:
    sys.path.insert(0, str(_BRIDGE_DIR))

quote_cache_ttl = pytest.importorskip(
    "quote_cache_ttl", reason="broker_bridge/quote_cache_ttl.py 를 찾을 수 없음"
)

touch = quote_cache_ttl.touch
prune = quote_cache_ttl.prune
TTL = quote_cache_ttl.DEFAULT_TTL_SEC

# 에포크 초 — 옛 코드가 `now` 를 그대로 나이로 쓰던 것과 대비하려고 실제로 큰 값을 쓴다.
NOW = 1_757_000_000.0


def _quote(price):
    """실제 캐시 엔트리와 같은 모양(`_ts` 같은 관리용 필드가 **없다**)."""
    return {"ok": True, "code": "005930", "price": price, "volume": 100}


# ── 결함 그 자체 — 방금 들어온 값을 5분 뒤에 지우지 않는다 ──────────────────────


def test_방금_들어온_종목은_5분_뒤_정리에서_살아남는다():
    """옛 코드가 항상 참이던 자리. 5분 주기 정리가 통째로 비우면 안 된다."""
    cache = {"005930": _quote(70000)}
    seen = {}
    touch(seen, "005930", NOW)

    removed = prune(cache, seen, NOW + 300)  # 5분 뒤 첫 정리

    assert removed == []
    assert cache == {"005930": _quote(70000)}


def test_5분_정리를_열두_번_지나도_한_시간_안이면_남아_있다():
    cache = {"005930": _quote(70000)}
    seen = {}
    touch(seen, "005930", NOW)

    for i in range(1, 12):  # 5분 × 11 = 55분
        assert prune(cache, seen, NOW + 300 * i) == []

    assert "005930" in cache


def test_한_시간_넘게_값이_안_들어오면_지운다():
    cache = {"005930": _quote(70000)}
    seen = {}
    touch(seen, "005930", NOW)

    removed = prune(cache, seen, NOW + TTL + 1)

    assert removed == ["005930"]
    assert cache == {}


def test_경계_정확히_한_시간은_아직_지우지_않는다():
    cache = {"005930": _quote(70000)}
    seen = {"005930": NOW}

    assert prune(cache, seen, NOW + TTL) == []
    assert "005930" in cache


def test_계속_값이_들어오는_종목은_영원히_안_지워진다():
    """장중 실시간 틱이 오는 종목 — 나이가 리셋돼야 한다."""
    cache = {"005930": _quote(70000)}
    seen = {}
    now = NOW
    for _ in range(20):
        now += 1800  # 30분마다 틱 한 번
        touch(seen, "005930", now)
        assert prune(cache, seen, now) == []

    assert "005930" in cache


def test_한_종목만_늙어도_다른_종목은_안_지운다():
    cache = {"005930": _quote(70000), "000660": _quote(180000)}
    seen = {"005930": NOW, "000660": NOW + TTL}

    removed = prune(cache, seen, NOW + TTL + 1)

    assert removed == ["005930"]
    assert list(cache) == ["000660"]


# ── 시각을 모르는 엔트리 — 「모르면 지운다」로 두면 결함이 되살아난다 ──────────


def test_시각을_모르는_엔트리는_이번_회에_안_지운다():
    """`touch` 배선이 없는 자리(합성 호가·모의 피드)가 쓴 엔트리.

    「모르면 나이 무한」으로 두면 그 자리만 고치기 전과 똑같이 매번 비워진다.
    """
    cache = {"005930": _quote(70000)}
    seen = {}

    removed = prune(cache, seen, NOW)

    assert removed == []
    assert "005930" in cache
    assert seen["005930"] == NOW  # 지금부터 나이를 센다


def test_시각을_모르던_엔트리도_한_시간_뒤에는_지워진다():
    """안 지우는 것이 「영원히 안 지운다」가 되면 그건 메모리 누수다."""
    cache = {"005930": _quote(70000)}
    seen = {}

    assert prune(cache, seen, NOW) == []
    assert prune(cache, seen, NOW + TTL + 1) == ["005930"]
    assert cache == {}


# ── 옆 표가 무한정 자라지 않는다 ─────────────────────────────────────────────


def test_캐시에서_사라진_종목의_기록은_함께_지운다():
    cache = {"005930": _quote(70000)}
    seen = {"005930": NOW, "000660": NOW, "035420": NOW}

    prune(cache, seen, NOW + 300)

    assert set(seen) == {"005930"}


def test_지운_종목의_기록도_남기지_않는다():
    cache = {"005930": _quote(70000)}
    seen = {"005930": NOW}

    prune(cache, seen, NOW + TTL + 1)

    assert seen == {}


# ── payload 를 건드리지 않는다 ───────────────────────────────────────────────


def test_엔트리에_관리용_필드를_넣지_않는다():
    """엔트리는 그대로 REST 응답·WS push 의 payload 다 — 새 필드가 실리면 안 된다."""
    entry = _quote(70000)
    cache = {"005930": entry}
    seen = {}
    touch(seen, "005930", NOW)

    prune(cache, seen, NOW + 300)

    assert cache["005930"] is entry
    assert set(entry) == {"ok", "code", "price", "volume"}


def test_호가_엔트리도_모양이_그대로다():
    book = {"ok": True, "asks": [{"price": 70100, "volume": 10}],
            "bids": [{"price": 70000, "volume": 12}], "currentPrice": 70000}
    cache = {"005930": book}
    seen = {}
    touch(seen, "005930", NOW)

    prune(cache, seen, NOW + 300)

    assert cache["005930"] == {
        "ok": True, "asks": [{"price": 70100, "volume": 10}],
        "bids": [{"price": 70000, "volume": 12}], "currentPrice": 70000,
    }


# ── 옛 코드가 삼키던 것 — 두 캐시가 모두 비어도 터지지 않는다 ────────────────


def test_빈_캐시를_정리해도_터지지_않고_빈_목록을_낸다():
    """옛 코드는 루프 밖에서 `len(old_keys)` 를 읽어 두 캐시가 다 비면 `NameError`
    였고(except 가 삼켰다), 아니어도 **마지막 캐시 수만** 셌다."""
    seen = {}
    assert prune({}, seen, NOW) == []
    assert seen == {}


def test_두_캐시를_따로_세면_합이_맞는다():
    quotes = {"005930": _quote(70000)}
    books = {"000660": {"ok": True, "asks": [], "bids": []}}
    q_seen = {"005930": NOW}
    b_seen = {"000660": NOW}

    n = len(prune(quotes, q_seen, NOW + TTL + 1))
    n += len(prune(books, b_seen, NOW + TTL + 1))

    assert n == 2
    assert quotes == {} and books == {}
