"""instance_sync_engine._sync_one — 글로벌 거래소 잔고를 읽되, 못 읽은 것은 짓지 않는다.

2026-09-05 조각 ㋿¹⁷³‴ · ㋿¹⁷⁴ 의 회귀. 이 파일이 잡는 두 사고:

① **해석하지 못한 응답을 0 으로 방송하던 것**(㋿¹⁷³‴). 글로벌 거래소 어댑터
   (`ccxt_adapter` · `spot_ccxt_adapter`)의 `get_balance()` 는 ccxt 원본 **dict** 를
   돌려주는데, `_sync_one` 의 정규화는 증권사(`AccountBalance.total_asset`)와 국내
   코인(`CryptoBalance.total_krw`) 두 모양만 알았다. 종전에는 두 갈래를 다 건너뛰고
   `asset=0.0`·`pnl=0.0` 스냅샷을 그대로 broadcast 했고, 데스크톱은 그 값이 실려
   있으면 `assetSynced`·`pnlSynced` 를 켜므로 바이낸스·바이비트·OKX·코인베이스·
   크라켄·쿠코인 계좌가 탭줄 「전체」·KPI 에서 **'받았다'** 로 세어져 0 이 합계에
   들어갔고 '오늘 수익' 칸은 초록 `+0원` 을 단정했다(§178).
② **읽을 수 있는데 안 읽던 것**(㋿¹⁷⁴). `unified_registry` 가 인스턴스 키로 CCXT
   어댑터를 열어 주므로 이 자리에는 고객 실계좌의 잔고가 이미 와 있었다. 이제
   정산 통화(USDT·USDC·BUSD·USD) 총액을 **환율을 곱하지 않고** 그대로 싣는다 —
   화면은 `scheduledCurrency` 로 `spot`·`futures` 를 `USD` 로 갈라 통화별로 센다.
   단 (ㄱ) 모의 어댑터의 `MOCK_BALANCE`, (ㄴ) 평가할 수단이 없는 코인 보유,
   (ㄷ) 정산 통화가 없는 잔고 는 여전히 방송하지 않는다.
"""
from __future__ import annotations

import time

import pytest

from app.services import instance_sync_engine as engine
from app.services.instance_manager import instance_manager


class _FakeBroker:
    def __init__(self, balance, is_mock: bool = False, tickers=None):
        self._balance = balance
        # CCXT 어댑터의 실제 속성명 — 모의(테스트넷/인메모리)면 `get_balance()` 가
        # `MOCK_BALANCE`(하드코딩 5,000 USDT)를 돌려준다.
        self._mock = is_mock
        # `None` 이면 `get_tickers` 자체가 없는 브로커다(국내 코인·증권사 어댑터).
        self._tickers = tickers
        self.ticker_calls = 0

    async def get_balance(self):
        return self._balance

    def __getattr__(self, name):
        # `get_tickers` 는 시세를 줄 수 있는 브로커에만 있다 — 없는 것을 있는 척하지
        # 않아야 `_settle_prices` 의 `getattr(..., None)` 갈래가 실제로 검증된다.
        raise AttributeError(name)


class _TickerBroker(_FakeBroker):
    async def get_tickers(self, symbols=None):
        self.ticker_calls += 1
        if isinstance(self._tickers, Exception):
            raise self._tickers
        return self._tickers


class _AuthVerdict:
    """★실제 런타임(`RuntimeInstance`)이 가진 ⟪인증 판정⟫ 두 칸★ — 목록
    라우트의 `stop_notice` 가 `get_runtime_auth_note` 로 읽는 그 칸이다.
    가짜가 이 칸을 빼면 `_sync_one` 이 ⟪얼어붙은 옛 거절⟫ 을 지우는 배선이
    시험에서 헛돈다(2026-10-14 조각 ᵈʳᵛ-ᵏⁱˢᵇᵃˡʳᵗ ㊁′).
    """

    broker_auth_detail: str = ""
    broker_auth_failed: bool = False
    auth_ok_calls: int = 0
    auth_fail_calls: int = 0

    def mark_broker_auth_ok(self) -> None:
        self.auth_ok_calls += 1
        self.broker_auth_detail = ""
        self.broker_auth_failed = False

    def mark_broker_auth_failed(self, detail: str = "") -> None:
        self.auth_fail_calls += 1
        self.broker_auth_failed = True
        self.broker_auth_detail = (detail or "").strip()


class _FakeRuntime(_AuthVerdict):
    def __init__(self, balance, is_mock: bool = False, tickers=None):
        cls = _FakeBroker if tickers is None else _TickerBroker
        self.broker = cls(balance, is_mock, tickers)


class _StockHolding:
    stock_code = "005930"
    stock_name = "삼성전자"
    quantity = 10
    avg_price = 70000
    current_price = 75000
    eval_amount = 750000
    profit = 50000
    profit_rate = 7.14


class _StockBalance:
    total_asset = 1_500_000
    total_pnl = 50_000
    total_pnl_rate = 3.45
    holdings = [_StockHolding()]


class _CoinHolding:
    currency = "BTC"
    balance = 0.5
    avg_buy_price = 90_000_000
    current_price = 100_000_000
    eval_amount = 50_000_000
    profit = 5_000_000
    profit_rate = 11.11


class _CryptoBalance:
    total_krw = 1_000_000
    holdings = [_CoinHolding()]


@pytest.fixture(autouse=True)
def _clean_engine_state():
    """엔진 전역 상태(캐시·마지막 sync 시각)를 테스트마다 비운다."""
    engine._balance_cache.clear()
    engine._last_sync.clear()
    engine._price_cache.clear()
    engine._balance_retry_after.clear()
    engine._last_attempt.clear()
    saved = dict(instance_manager._runtime)
    yield
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)
    engine._balance_cache.clear()
    engine._last_sync.clear()
    engine._price_cache.clear()
    engine._balance_retry_after.clear()
    engine._last_attempt.clear()


def _put_runtime(inst_id: int, balance, is_mock: bool = False, tickers=None) -> None:
    instance_manager._runtime[inst_id] = _FakeRuntime(balance, is_mock, tickers)


CCXT_FUTURES_BALANCE = {
    "info": {},
    "USDT": {"free": 1234.5, "used": 0.0, "total": 1234.5},
    "total": {"USDT": 1234.5},
    "free": {"USDT": 1234.5},
}


async def test_ccxt_dict_balance_is_read_in_settlement_currency():
    """글로벌 거래소(ccxt dict) — 정산 통화 총액을 그대로 싣는다 (조각 ㋿¹⁷⁴).

    ★환율을 곱하지 않는다★ 데스크톱은 `scheduledCurrency` 로 `spot`·`futures` 를
    `USD` 로 갈라 표·KPI·탭줄을 **통화별로 나눠 세므로**(조각 ㋿¹⁷ᵃ), 여기서
    원화로 바꾸면 폴백 상수가 섞인 값이 합계에 들어간다.
    """
    _put_runtime(901, CCXT_FUTURES_BALANCE)

    snap = await engine._sync_one(901)

    assert snap is not None
    assert snap["asset"] == pytest.approx(1234.5)
    # ★'오늘 손익' 은 없다★ ccxt 잔고에 그런 값이 없으므로 키를 아예 안 싣는다 —
    # 그래야 데스크톱이 `pnlSynced` 를 안 켜고 '오늘 수익' 칸이 초록 `+0원` 을
    # 단정하지 않는다(§178).
    assert "pnl" not in snap
    assert "pnl_rate" not in snap
    assert engine.get_cached_balance(901) == snap


async def test_ccxt_mock_balance_is_never_broadcast():
    """모의(`_mock`) 어댑터의 `MOCK_BALANCE` 는 실잔고로 방송하지 않는다.

    하드코딩 5,000 USDT 라 고객이 넣은 적 없는 돈이 화면에 뜬다(§178).
    """
    _put_runtime(906, {"USDT": {"free": 4823.45, "used": 176.55, "total": 5000.0},
                       "total": {"USDT": 5000.0}}, is_mock=True)

    assert await engine._sync_one(906) is None
    assert engine.get_cached_balance(906) is None


async def test_ccxt_balance_with_unpriced_coin_is_not_broadcast():
    """정산 통화 밖에 잔고가 있는데 **시세를 댈 데가 없으면** 해석하지 않는다.

    ccxt 잔고는 **수량만** 주고 평가액을 주지 않는다. BTC 를 빼고 USDT 만 세면
    1 BTC 를 가진 고객에게 「읽어 보니 0」이라고 단언하게 된다.
    (이 브로커는 `get_tickers` 가 없다 — 조각 ㋿¹⁷⁶ 이 붙인 평가 경로가 열리지
    않는 갈래이고, 그때 동작은 종전과 한 글자도 다르지 않아야 한다.)
    """
    _put_runtime(907, {"total": {"USDT": 0.0, "BTC": 0.35}})

    assert await engine._sync_one(907) is None
    assert engine.get_cached_balance(907) is None


async def test_ccxt_coin_holding_is_valued_with_public_price():
    """조각 ㋿¹⁷⁶ — 정산 통화 밖 코인은 **현재가로 평가해** 정산 통화에 더한다.

    종전에는 현물 계좌에 BTC 가 한 톨이라도 있으면 스냅샷 자체를 안 만들어,
    고객은 평가금액 칸에서 「아직 받지 못했습니다」만 **영영** 읽었다.
    """
    _put_runtime(
        910,
        {"total": {"USDT": 1000.0, "BTC": 0.5, "ETH": 2.0}},
        tickers={"BTC/USDT": {"last": 60_000.0}, "ETH/USDT": {"last": 3_000.0}},
    )

    snap = await engine._sync_one(910)

    assert snap is not None
    assert snap["asset"] == pytest.approx(1000.0 + 0.5 * 60_000.0 + 2.0 * 3_000.0)
    # ★손익은 여전히 없다★ ccxt 잔고에도 시세에도 '오늘 손익' 은 없다.
    assert "pnl" not in snap


async def test_ccxt_partial_prices_are_not_broadcast():
    """시세를 **하나라도** 못 받으면 방송하지 않는다.

    못 받은 코인만 빼고 더하면 그 코인이 0 으로 세어져, 이 갈래가 막으려던
    거짓말이 그대로 되돌아온다(§178).
    """
    _put_runtime(
        911,
        {"total": {"USDT": 1000.0, "BTC": 0.5, "PEPE": 1_000_000.0}},
        tickers={"BTC/USDT": {"last": 60_000.0}},
    )

    assert await engine._sync_one(911) is None
    assert engine.get_cached_balance(911) is None


async def test_ccxt_zero_price_is_not_counted():
    """현재가가 0 으로 온 것도 '못 받은 것' 이다 — 0 으로 평가하지 않는다."""
    _put_runtime(
        912,
        {"total": {"USDT": 1000.0, "BTC": 0.5}},
        tickers={"BTC/USDT": {"last": 0}},
    )

    assert await engine._sync_one(912) is None


async def test_ccxt_ticker_failure_falls_back_to_silence():
    """시세 조회가 던져도 잔고를 지어내지 않는다 — 종전대로 방송 없음."""
    _put_runtime(
        913,
        {"total": {"USDT": 1000.0, "BTC": 0.5}},
        tickers=RuntimeError("rate limit"),
    )

    assert await engine._sync_one(913) is None


async def test_ccxt_prices_are_reused_within_ttl():
    """1초 주기 루프가 매 초 시세를 다시 부르지 않는다(거래소 rate limit).

    `_PRICE_TTL` 안에서는 한 번 받은 시세를 재사용한다 — 값은 실데이터 그대로고
    최대 그 시간만큼 늦을 뿐이다.
    """
    _put_runtime(
        914,
        {"total": {"USDT": 0.0, "BTC": 1.0}},
        tickers={"BTC/USDT": {"last": 60_000.0}},
    )
    broker = instance_manager._runtime[914].broker

    first = await engine._sync_one(914)
    second = await engine._sync_one(914)

    assert first is not None and second is not None
    assert second["asset"] == pytest.approx(60_000.0)
    assert broker.ticker_calls == 1


async def test_ccxt_close_price_is_read_when_last_is_missing():
    """`last` 가 없으면 `close` 를 읽는다 — 거래소마다 채우는 키가 다르다."""
    _put_runtime(
        915,
        {"total": {"USDT": 0.0, "BTC": 2.0}},
        tickers={"BTC/USDT": {"last": None, "close": 61_000.0}},
    )

    snap = await engine._sync_one(915)

    assert snap is not None
    assert snap["asset"] == pytest.approx(122_000.0)


async def test_ccxt_empty_account_is_read_as_zero():
    """정산 통화가 0 인 것은 **해석 성공**이다 — '읽어 보니 빈 계좌'.

    화면은 이 갈래를 「받아 보니 0원」으로 따로 말한다(`ASSET_ZERO_NOTE`) —
    「아직 받지 못했습니다」와 다른 문장이다.
    """
    _put_runtime(908, {"total": {"USDT": 0.0, "BTC": 0.0}})

    snap = await engine._sync_one(908)

    assert snap is not None
    assert snap["asset"] == 0.0
    assert "pnl" not in snap


async def test_ccxt_balance_without_settlement_currency_is_not_broadcast():
    """정산 통화(USDT·USDC·BUSD·USD)가 아예 없으면 해석하지 않는다."""
    _put_runtime(909, {"total": {"BTC": 1.0, "ETH": 2.0}})

    assert await engine._sync_one(909) is None


async def test_ccxt_spot_dict_balance_is_not_broadcast_as_zero():
    """현물(`fetch_balance({'type':'spot'})`)도 같은 dict 형식이다."""
    _put_runtime(902, {"USDT": {"free": 10.0, "used": 0.0, "total": 10.0}})

    assert await engine._sync_one(902) is None
    assert engine.get_cached_balance(902) is None


async def test_stock_balance_snapshot_is_unchanged():
    """증권사 갈래는 종전 그대로다 — 이 회차가 한 글자도 안 바꿨다."""
    _put_runtime(903, _StockBalance())

    snap = await engine._sync_one(903)

    assert snap is not None
    assert snap["asset"] == 1_500_000
    assert snap["pnl"] == 50_000
    assert snap["pnl_rate"] == pytest.approx(3.45)
    assert "pnl" in snap  # 손익을 읽은 갈래는 종전대로 싣는다
    assert len(snap["holdings"]) == 1
    assert snap["holdings"][0]["code"] == "005930"
    assert engine.get_cached_balance(903) == snap


async def test_domestic_crypto_balance_snapshot_is_unchanged():
    """국내 코인(업비트·빗썸·코인원) 갈래도 종전 그대로다 — 원화 + 평가금액 합."""
    _put_runtime(904, _CryptoBalance())

    snap = await engine._sync_one(904)

    assert snap is not None
    assert snap["asset"] == 1_000_000 + 50_000_000
    assert snap["holdings"][0]["code"] == "BTC"
    assert engine.get_cached_balance(904) == snap


async def test_broker_exception_still_returns_none():
    """조회가 던지면 종전대로 None — 실패를 0 으로 바꾸지 않는다."""

    class _Boom:
        async def get_balance(self):
            raise RuntimeError("401 Unauthorized")

    class _Rt(_AuthVerdict):
        broker = _Boom()

    instance_manager._runtime[905] = _Rt()

    assert await engine._sync_one(905) is None
    assert engine.get_cached_balance(905) is None


async def test_ccxt_ticker_failure_is_not_retried_every_tick():
    """시세 조회가 **실패해도** `_PRICE_TTL` 동안은 다시 묻지 않는다 (조각 ㋿¹⁷⁷).

    `spot`·`futures` 루프는 1초 주기다(`SYNC_INTERVAL_BY_ASSET`). 실패를 캐시에
    안 남기면 거래소가 막고 있는 그 순간에 **초당 1회**로 두드리게 된다 —
    `_PRICE_TTL` 을 둔 이유(rate limit)를 실패 갈래에서 못 지킨다.
    화면 쪽 약속은 그대로다: 값을 못 받았으니 방송하지 않는다(§178).
    """
    _put_runtime(
        916,
        {"total": {"USDT": 1000.0, "BTC": 0.5}},
        tickers=RuntimeError("rate limit"),
    )
    broker = instance_manager._runtime[916].broker

    assert await engine._sync_one(916) is None
    assert await engine._sync_one(916) is None
    assert broker.ticker_calls == 1


async def test_ccxt_unpriced_symbol_is_not_retried_every_tick():
    """시세를 **못 받은 심볼**이 있어도 그 TTL 동안은 다시 묻지 않는다 (조각 ㋿¹⁷⁷).

    종전 캐시 판정은 '요청한 심볼이 전부 값으로 담겼을 때' 만 유효라, 상장폐지·
    먼지 코인처럼 시세가 영영 안 오는 잔고가 하나라도 섞이면 캐시가 매번
    빗나가 초당 1회 조회가 **영구히** 돌았다.
    """
    _put_runtime(
        917,
        {"total": {"USDT": 1000.0, "XYZ": 3.0}},
        tickers={},  # 거래소가 그 심볼을 모른다 — 응답에 없다
    )
    broker = instance_manager._runtime[917].broker

    assert await engine._sync_one(917) is None
    assert await engine._sync_one(917) is None
    assert broker.ticker_calls == 1


def _rewind_price_cache(inst_id: int, seconds: float) -> None:
    """`_price_cache` 의 '물어본 시각' 을 `seconds` 만큼 과거로 돌린다.

    실제로 기다리지 않고 '그만큼 시간이 흘렀다' 를 만드는 자리다 — 회차 규칙상
    테스트에서 10초·60초를 재울 수 없다.
    """
    t, prices, asked, delay = engine._price_cache[inst_id]
    engine._price_cache[inst_id] = (t - seconds, prices, asked, delay)


async def test_ccxt_rate_limit_is_not_retried_for_a_minute():
    """거래소가 **속도 제한**을 걸면 `_PRICE_TTL`(10초)보다 오래 쉰다 (조각 ㋿¹⁷⁸).

    조각 ㋿¹⁷⁷ 이 실패를 캐시에 남겨 초당 1회를 10초로 늦췄지만, 그 10초는
    성공과 같은 값이라 **제한이 걸린 순간에도 10초마다 계속 두드렸다** — 계속
    두드리는 것이 바로 제한이 안 풀리는 이유다. 화면 약속은 그대로다: 값을 못
    받았으니 방송하지 않는다(§178).
    """
    ccxt = pytest.importorskip("ccxt")
    _put_runtime(
        918,
        {"total": {"USDT": 1000.0, "BTC": 0.5}},
        tickers=ccxt.RateLimitExceeded("binance 418 too many requests"),
    )
    broker = instance_manager._runtime[918].broker

    assert await engine._sync_one(918) is None
    assert broker.ticker_calls == 1

    # 15초가 흘렀다 — 종전 규약(10초)이었다면 여기서 다시 물었다.
    _rewind_price_cache(918, 15.0)
    assert await engine._sync_one(918) is None
    assert broker.ticker_calls == 1

    # 1분이 지나면 다시 묻는다 — 사정이 풀렸을 수 있다.
    _rewind_price_cache(918, engine._PRICE_BACKOFF_TTL)
    assert await engine._sync_one(918) is None
    assert broker.ticker_calls == 2


async def test_ccxt_transient_failure_still_retries_after_ttl():
    """★일시적인 실패는 늦추지 않는다★ (조각 ㋿¹⁷⁸)

    위 테스트와 짝이다. 네트워크가 잠깐 끊긴 것까지 1분을 쉬면, 사정이 풀린
    고객의 평가금액이 이유 없이 늦게 뜬다. 갈래를 **예외 클래스로** 가르고
    있다는 것을 이 둘이 함께 증명한다.
    """
    _put_runtime(
        919,
        {"total": {"USDT": 1000.0, "BTC": 0.5}},
        tickers=RuntimeError("일시적인 연결 오류"),
    )
    broker = instance_manager._runtime[919].broker

    assert await engine._sync_one(919) is None
    assert broker.ticker_calls == 1

    _rewind_price_cache(919, 15.0)
    assert await engine._sync_one(919) is None
    assert broker.ticker_calls == 2


async def test_ccxt_unknown_symbol_is_not_retried_for_a_minute():
    """거래소가 **모르는 심볼**은 10초가 아니라 1분 뒤에 다시 묻는다 (조각 ㋿¹⁷⁸).

    상장폐지 코인·먼지 잔고는 응답에 영영 안 실린다. 조각 ㋿¹⁷⁷ 이 이것을
    '초당 1회 영구' 에서 '10초마다 영구' 로 줄였지만 **영구인 것은 그대로**였다.
    """
    _put_runtime(
        920,
        {"total": {"USDT": 1000.0, "XYZ": 3.0}},
        tickers={},  # 200 으로 답했는데 물어본 심볼이 하나도 없다
    )
    broker = instance_manager._runtime[920].broker

    assert await engine._sync_one(920) is None
    _rewind_price_cache(920, 15.0)
    assert await engine._sync_one(920) is None
    assert broker.ticker_calls == 1


async def test_ccxt_partially_priced_account_keeps_the_short_ttl():
    """일부라도 받았으면 종전 간격(10초) 그대로다 (조각 ㋿¹⁷⁸).

    나머지 심볼이 곧 붙을 수 있는 자리다 — 여기까지 1분으로 늦추면 값이 다
    준비된 고객의 평가금액이 늦게 뜬다.
    """
    _put_runtime(
        921,
        {"total": {"USDT": 1000.0, "BTC": 0.5, "XYZ": 3.0}},
        tickers={"BTC/USDT": {"last": 60000.0}},  # XYZ/USDT 는 응답에 없다
    )
    broker = instance_manager._runtime[921].broker

    # 한 심볼을 못 받았으니 방송하지 않는다(종전 규약 — 0 으로 세지 않는다).
    assert await engine._sync_one(921) is None
    _rewind_price_cache(921, 15.0)
    assert await engine._sync_one(921) is None
    assert broker.ticker_calls == 2


# ── 조각 ㋿¹⁷⁹ — 잔고 조회 실패에도 간격을 준다 ───────────────────────────────
#
# `_last_sync` 는 **성공한 갈래에서만** 적힌다(`_sync_one` 끝). 루프는 0.5초마다
# 깨어 `now - _last_sync.get(inst_id, 0.0) >= interval` 로 고르므로, 잔고 조회가
# 실패한 인스턴스는 `last` 가 영원히 `0.0` 이라 **매 tick(초당 2회)** 거래소를
# 다시 불렀다. 거래소가 속도 제한을 건 순간에는 그 두드림이 바로 제한이 안
# 풀리는 이유다 — 시세 갈래에서 ㋿¹⁷⁷·㋿¹⁷⁸ 이 고친 것과 같은 병이다.
# ★값은 캐시하지 않는다★ 잔고를 재사용하면 낡은 잔고를 방송하게 된다. 아래
# 테스트들이 재는 것은 오직 「다시 묻는가」다 — 방송 규약은 종전 그대로다.


class _CountingBroker:
    """`get_balance()` 호출 횟수를 세는 브로커. `raises` 를 다 쓰면 값을 준다."""

    _mock = False

    def __init__(self, raises, balance=None):
        self._raises = raises
        self._balance = balance
        self.balance_calls = 0

    async def get_balance(self):
        self.balance_calls += 1
        if self._raises is not None:
            raise self._raises
        return self._balance

    def __getattr__(self, name):
        raise AttributeError(name)


class _CountingRuntime(_AuthVerdict):
    def __init__(self, raises, balance=None):
        self.broker = _CountingBroker(raises, balance)


def _rewind_balance_retry(inst_id: int, seconds: float) -> None:
    """`_balance_retry_after` 의 '쉬는 끝' 을 `seconds` 만큼 앞당긴다.

    `time.time()` 을 흉내 내지 않고 상태를 과거로 돌린다 — 판정식이 그대로
    실행되므로 진짜 시계로 도는 것과 같은 것을 잰다.
    """
    engine._balance_retry_after[inst_id] = (
        engine._balance_retry_after[inst_id] - seconds
    )


async def test_balance_failure_is_not_retried_every_tick():
    """잔고 조회가 실패하면 매 tick 다시 묻지 않는다 (조각 ㋿¹⁷⁹).

    종전에는 `_last_sync` 가 안 적혀 `spot`·`futures` 인스턴스가 0.5초마다
    거래소를 다시 불렀다. 화면 약속은 그대로 — 못 받았으니 방송하지 않는다.
    """
    instance_manager._runtime[930] = _CountingRuntime(
        TimeoutError("binance read timeout")
    )
    broker = instance_manager._runtime[930].broker

    assert await engine._sync_one(930) is None
    assert broker.balance_calls == 1

    # 루프의 다음 tick(0.5초 뒤)에 해당한다 — 종전에는 여기서 또 물었다.
    assert await engine._sync_one(930) is None
    assert broker.balance_calls == 1
    assert engine.get_cached_balance(930) is None


async def test_balance_transient_failure_retries_after_short_ttl():
    """★일시적인 실패는 늦추지 않는다★ (조각 ㋿¹⁷⁹ · 대조군)

    `_PRICE_TTL`(10초)이 지나면 다시 묻는다 — 사정이 풀린 고객의 평가금액이
    이유 없이 1분 늦게 뜨면 안 된다.
    """
    instance_manager._runtime[931] = _CountingRuntime(
        TimeoutError("binance read timeout")
    )
    broker = instance_manager._runtime[931].broker

    assert await engine._sync_one(931) is None
    _rewind_balance_retry(931, engine._PRICE_TTL)
    assert await engine._sync_one(931) is None
    assert broker.balance_calls == 2


async def test_balance_rate_limit_is_not_retried_for_a_minute():
    """거래소가 **속도 제한**을 걸면 `_PRICE_TTL`(10초)보다 오래 쉰다 (조각 ㋿¹⁷⁹).

    간격 판정은 시세 갈래(㋿¹⁷⁸)의 `_retry_delay_for` 한 벌을 그대로 쓴다 —
    새 분류 규칙을 만들지 않는다.
    """
    ccxt = pytest.importorskip("ccxt")
    instance_manager._runtime[932] = _CountingRuntime(
        ccxt.RateLimitExceeded("binance 418 too many requests")
    )
    broker = instance_manager._runtime[932].broker

    assert await engine._sync_one(932) is None
    assert broker.balance_calls == 1

    # 15초가 흘렀다 — 일시 오류였다면 여기서 다시 물었다.
    _rewind_balance_retry(932, 15.0)
    assert await engine._sync_one(932) is None
    assert broker.balance_calls == 1

    # 1분이 지나면 다시 묻는다 — 사정이 풀렸을 수 있다.
    _rewind_balance_retry(932, engine._PRICE_BACKOFF_TTL)
    assert await engine._sync_one(932) is None
    assert broker.balance_calls == 2


async def test_balance_success_clears_the_backoff():
    """받아 내면 쉬는 시각을 지운다 — 다음 tick 은 종전 주기 그대로다 (조각 ㋿¹⁷⁹).

    쉬는 시각이 남아 있으면 사정이 풀린 뒤에도 최대 1분 동안 잔고가 안 갱신된다.
    """
    ccxt = pytest.importorskip("ccxt")
    instance_manager._runtime[933] = _CountingRuntime(
        ccxt.RateLimitExceeded("binance 418 too many requests")
    )
    rt = instance_manager._runtime[933]

    assert await engine._sync_one(933) is None
    assert 933 in engine._balance_retry_after

    # 제한이 풀렸다 — 1분 뒤 처음 오는 조회가 값을 받아 온다.
    _rewind_balance_retry(933, engine._PRICE_BACKOFF_TTL)
    rt.broker._raises = None
    rt.broker._balance = CCXT_FUTURES_BALANCE

    snap = await engine._sync_one(933)
    assert snap is not None and snap["asset"] == pytest.approx(1234.5)
    assert 933 not in engine._balance_retry_after

    # 그리고 그 뒤로는 매번 묻는다(주기 판정은 루프의 `_last_sync` 몫이다).
    assert await engine._sync_one(933) is not None
    assert rt.broker.balance_calls == 3


# ── 조각 ㋿¹⁷⁹′ — 응답을 '해석하지 못한' 갈래에도 간격을 준다 ────────────────
#
# `_sync_one` 에는 **예외도 성공도 아닌** 갈래가 둘 있다: 거래소가 응답을 주긴
# 줬는데 그 모양을 해석하지 못해 물러나는 자리다(`normalize_ccxt_balance` 가
# `None` · dict 도 두 모델도 아닌 응답 — 모의(`_mock`) 어댑터가 정확히 여기다).
# 예외가 아니라 조각 ㋿¹⁷⁹ 의 `_balance_retry_after` 가 안 걸리고, 성공이 아니라
# `_last_sync` 도 안 적혀 루프가 **0.5초마다** 거래소를 다시 불렀다.
# ★60초로 늦추지 않는다★ 사정이 바뀌면 다음 조회가 곧바로 값을 받는 갈래라,
# 성공한 인스턴스와 **같은 자산군 주기**만큼만 쉰다 — 고객이 잃는 시간은 0 이다.
# 아래 테스트가 재는 것은 오직 「다시 묻는가」이고, 방송 규약은 종전 그대로다.


class _UninterpretableRuntime(_AuthVerdict):
    """응답은 주는데 `_sync_one` 이 해석하지 못하는 브로커."""

    def __init__(self, balance, is_mock: bool = False):
        self.broker = _CountingBroker(None, balance)
        self.broker._mock = is_mock


def test_uninterpretable_balance_gets_the_asset_class_interval():
    """해석하지 못한 응답도 자산군 주기만큼 쉰다 (조각 ㋿¹⁷⁹′).

    ★60초가 아니라 주기다★ `spot` 은 1초 — 성공한 인스턴스가 받는 것과 같은
    간격이라 고객의 평가금액이 늦게 뜨지 않는다.
    """
    now = 1_000.0
    # 아직 한 번도 물어본 적이 없으면 즉시 대상이다.
    assert engine._is_due(940, 1.0, now) is True

    # 물어봤다는 사실이 적히면 그 주기 동안은 대상이 아니다.
    engine._last_attempt[940] = now
    assert engine._is_due(940, 1.0, now + 0.5) is False   # 루프의 다음 tick
    assert engine._is_due(940, 1.0, now + 1.0) is True    # 주기가 되면 다시 묻는다
    # 증권사(3초)는 그 자산군 주기를 그대로 따른다 — 여기서 60초를 주지 않는다.
    assert engine._is_due(940, 3.0, now + 1.0) is False
    assert engine._is_due(940, 3.0, now + 3.0) is True


async def test_mock_adapter_is_not_asked_every_tick():
    """모의 어댑터 인스턴스를 매 tick 다시 묻지 않는다 (조각 ㋿¹⁷⁹′).

    `MOCK_BALANCE` 는 실잔고로 방송하지 않는 갈래라(§178) 종전에는 `_last_sync`
    가 영원히 비어 0.5초마다 다시 물었다. 화면 약속은 그대로 — 방송 0건이다.
    """
    instance_manager._runtime[941] = _UninterpretableRuntime(
        {"USDT": {"free": 5000.0, "total": 5000.0}, "total": {"USDT": 5000.0}},
        is_mock=True,
    )
    broker = instance_manager._runtime[941].broker

    assert await engine._sync_one(941) is None
    assert broker.balance_calls == 1
    assert engine.get_cached_balance(941) is None

    # 루프의 다음 tick(0.5초 뒤) — 종전에는 여기서 또 물었다.
    now = engine._last_attempt[941] + 0.5
    assert engine._is_due(941, 1.0, now) is False


async def test_unknown_shape_balance_still_broadcasts_nothing():
    """★대조군 — 방송 규약은 한 줄도 안 바뀐다★ (조각 ㋿¹⁷⁹′)

    모양을 모르는 응답은 종전대로 캐시도 스냅샷도 남기지 않는다. 이 회차가
    바꾼 것은 「언제 다시 묻는가」뿐이다.
    """
    instance_manager._runtime[942] = _UninterpretableRuntime(["엉뚱한 모양"])
    broker = instance_manager._runtime[942].broker

    assert await engine._sync_one(942) is None
    assert engine.get_cached_balance(942) is None
    assert 942 not in engine._last_sync
    assert broker.balance_calls == 1


async def test_successful_sync_keeps_its_own_interval():
    """★대조군 — 성공한 갈래의 주기는 종전 그대로다★ (조각 ㋿¹⁷⁹′)

    `_last_attempt` 는 조회 **직전**에 적히고 `_last_sync` 는 성공 직후에 적힌다.
    둘 중 나중 것으로 세므로 성공한 인스턴스가 이유 없이 한 tick 더 쉬지 않는다.
    """
    _put_runtime(943, _CryptoBalance())

    snap = await engine._sync_one(943)
    assert snap is not None
    assert engine._last_sync[943] >= engine._last_attempt[943]
    assert engine._is_due(943, 1.0, engine._last_sync[943] + 1.0) is True


# ── 조각 ㋿¹⁸¹ — 더 이상 sync 하지 않는 인스턴스가 남긴 것 ────────────────────
# 루프는 `running`/`paused` 인 인스턴스만 돈다. 그런데 `/api/instances/sync-cache`
# 는 **소유자만** 걸러 `_balance_cache` 를 그대로 내주므로, 정지한 인스턴스는
# 정지하던 순간의 잔고와 '오늘 수익' 이 며칠이고 지금 값인 것처럼 폰의
# `totalAsset`·`totalPnl` 에 합산됐다(§178 — 재 본 적 없는 오늘을 단정한다).
# 아래는 「멈춘 인스턴스가 남긴 것이 실제로 지워지는가」만 잰다.


async def test_forget_instance_drops_every_trace():
    """정지·삭제한 인스턴스는 캐시에서도 사라진다 (조각 ㋿¹⁸¹).

    ★값을 지어내지 않는다★ 캐시가 비면 그 인스턴스는 `/sync-cache` 응답에서
    빠지고 화면은 종전 규약대로 「아직 받지 못했습니다」다.
    """
    _put_runtime(950, _CryptoBalance())
    snap = await engine._sync_one(950)
    assert snap is not None
    # 물어본 사실·성공 시각·캐시가 모두 남아 있는 상태에서 시작한다.
    assert engine.get_cached_balance(950) is not None
    assert 950 in engine._last_sync and 950 in engine._last_attempt
    # 실패 문지기와 시세 캐시도 남아 있다고 가정한다(다른 갈래가 적어 둔 것).
    engine._balance_retry_after[950] = 1_000.0
    engine._price_cache[950] = (1_000.0, {}, frozenset(), 10.0)

    engine.forget_instance(950)

    assert engine.get_cached_balance(950) is None
    assert 950 not in engine.get_all_cached()
    assert 950 not in engine._last_sync
    assert 950 not in engine._last_attempt
    assert 950 not in engine._balance_retry_after
    assert 950 not in engine._price_cache


async def test_forget_instance_is_safe_for_unknown_id():
    """한 번도 sync 되지 않은 인스턴스를 지워도 터지지 않는다 (조각 ㋿¹⁸¹).

    삭제 라우트는 `stop_instance` 를 거치지 않는 갈래가 있어 두 번 불릴 수 있다.
    """
    engine.forget_instance(951)
    engine.forget_instance(951)


async def test_forget_instance_leaves_other_instances_alone():
    """★대조군 — 옆 인스턴스는 한 값도 안 지운다★ (조각 ㋿¹⁸¹)

    고객은 보통 여러 인스턴스를 함께 돌린다. 하나를 정지했다고 나머지 잔고가
    화면에서 사라지면 그것이 더 나쁜 거짓말이다.
    """
    _put_runtime(952, _CryptoBalance())
    _put_runtime(953, _CryptoBalance())
    assert await engine._sync_one(952) is not None
    assert await engine._sync_one(953) is not None

    engine.forget_instance(952)

    assert engine.get_cached_balance(952) is None
    assert engine.get_cached_balance(953) is not None
    assert 953 in engine._last_sync


class _FakeInst:
    """`reconcile_dead_runtimes` 가 만지는 칸만 가진 인스턴스."""

    def __init__(self, inst_id: int, status: str):
        self.id = inst_id
        self.status = status
        self.config = {}


class _FakeDb:
    def __init__(self):
        self.commits = 0

    def commit(self):
        self.commits += 1


def test_reconcile_dead_runtime_also_forgets_its_balance():
    """런타임이 죽은 인스턴스의 잔고도 함께 지운다 (조각 ㋿¹⁸¹).

    ★여기가 고객이 가장 속기 쉬운 갈래다★ 고객이 정지를 누른 적이 없다.
    백엔드 재시작·크래시로 멈춘 것이라, 캐시를 남기면 **서버가 죽던 순간의
    잔고**가 계속 지금 값처럼 폰 합계에 잡힌다.
    """
    _put_runtime(954, _CryptoBalance())
    engine._balance_cache[954] = {"instance_id": 954, "asset": 1_000_000.0, "ts": 1.0}
    engine._last_sync[954] = 1.0
    # 런타임에 도는 task 가 없으므로 `is_runtime_alive` 는 False 다.
    instance_manager._runtime.pop(954, None)

    inst = _FakeInst(954, "running")
    db = _FakeDb()
    stale = instance_manager.reconcile_dead_runtimes(db, [inst])

    assert stale == [954]
    assert inst.status == "stopped"
    assert engine.get_cached_balance(954) is None


def test_reconcile_leaves_live_instances_cached():
    """★대조군 — 살아 있는 인스턴스의 캐시는 그대로다★ (조각 ㋿¹⁸¹)"""
    _put_runtime(955, _CryptoBalance())
    engine._balance_cache[955] = {"instance_id": 955, "asset": 500.0, "ts": 1.0}

    inst = _FakeInst(955, "stopped")   # 정정 대상이 아니다(가동중이 아니다)
    db = _FakeDb()
    assert instance_manager.reconcile_dead_runtimes(db, [inst]) == []
    assert engine.get_cached_balance(955) is not None


# ── 조각 ㋿¹⁸⁷ — 선물 지갑의 심볼 표기 ─────────────────────────────────────────
# ccxt 의 통일 심볼은 시장마다 다르다. 현물은 `BTC/USDT`, 선물(linear swap)은
# `BTC/USDT:USDT` 다. 종전에는 선물 지갑에도 현물 표기로 물어, 정산 통화(USDT) 밖
# 코인을 마진으로 담아 둔 고객은 `fetch_tickers` 가 그 키로 답하지 않아 시세를 못
# 받고 → `normalize_ccxt_balance` 가 `None` → **스냅샷이 아예 안 만들어졌다.**
# 그 계좌의 평가금액은 화면에서 영영 「아직 받지 못했습니다」였다.


class _ExchangeStub:
    def __init__(self, default_type: str):
        self.options = {"defaultType": default_type}


class _MarketTypeBroker(_TickerBroker):
    """`exchange.options.defaultType` 을 들고 있는 브로커(실제 ccxt 어댑터 모양)."""

    def __init__(self, balance, is_mock=False, tickers=None, default_type="future"):
        super().__init__(balance, is_mock, tickers)
        self.exchange = _ExchangeStub(default_type)


class _MarketTypeRuntime(_AuthVerdict):
    def __init__(self, broker):
        self.broker = broker


def _put_market_runtime(inst_id: int, balance, tickers, default_type: str) -> None:
    instance_manager._runtime[inst_id] = _MarketTypeRuntime(
        _MarketTypeBroker(balance, False, tickers, default_type)
    )


def test_ccxt_market_type_reads_default_type():
    """어댑터가 ccxt 에 넘긴 `defaultType` 을 그대로 읽는다."""
    assert engine.ccxt_market_type(_MarketTypeBroker({}, tickers={}, default_type="future")) == "future"
    assert engine.ccxt_market_type(_MarketTypeBroker({}, tickers={}, default_type="swap")) == "future"
    assert engine.ccxt_market_type(_MarketTypeBroker({}, tickers={}, default_type="spot")) == "spot"


def test_ccxt_market_type_defaults_to_spot_when_unknown():
    """모르면 `spot` 이다 — 넘겨짚어 `future` 로 두면 지금 되는 현물이 조용히 멈춘다."""
    # `exchange` 속성 자체가 없는 브로커(국내 코인·증권사 어댑터 모양)
    assert engine.ccxt_market_type(_FakeBroker({})) == "spot"
    # `options` 는 있는데 `defaultType` 이 없는 경우
    assert engine.ccxt_market_type(_MarketTypeBroker({}, tickers={}, default_type="")) == "spot"


def test_unvalued_symbols_use_futures_notation():
    """선물이면 `:정산통화` 가 붙는다. 현물(기본값)은 종전과 한 글자도 같다."""
    balance = {"total": {"USDT": 100.0, "BTC": 0.5, "ETH": 2.0}}
    assert engine.unvalued_ccxt_symbols(balance) == ["BTC/USDT", "ETH/USDT"]
    assert engine.unvalued_ccxt_symbols(balance, "spot") == ["BTC/USDT", "ETH/USDT"]
    assert engine.unvalued_ccxt_symbols(balance, "future") == [
        "BTC/USDT:USDT",
        "ETH/USDT:USDT",
    ]


def test_normalize_reads_price_under_futures_symbol():
    """평가도 같은 표기로 찾는다 — 묻는 키와 읽는 키가 어긋나면 다시 `None` 이다."""
    balance = {"total": {"USDT": 100.0, "BTC": 0.5}}
    assert engine.normalize_ccxt_balance(
        balance, {"BTC/USDT:USDT": 60_000.0}, "future"
    ) == {"currency": "USDT", "total": pytest.approx(100.0 + 0.5 * 60_000.0)}
    # 현물 표기로 받은 시세는 선물 표기로 읽히지 않는다(지어내지 않는다).
    assert engine.normalize_ccxt_balance(balance, {"BTC/USDT": 60_000.0}, "future") is None


async def test_futures_wallet_with_margin_coin_is_now_valued():
    """★고객이 겪던 결함★ USDT 밖 코인을 담아 둔 선물 지갑이 평가된다.

    종전에는 `BTC/USDT` 로 물었고 선물 `fetch_tickers` 는 `BTC/USDT:USDT` 로만
    답해, 이 계좌의 평가금액이 영영 안 떴다.
    """
    _put_market_runtime(
        920,
        {"total": {"USDT": 1000.0, "BTC": 0.5}},
        {"BTC/USDT:USDT": {"last": 60_000.0}},
        "future",
    )

    snap = await engine._sync_one(920)

    assert snap is not None
    assert snap["asset"] == pytest.approx(1000.0 + 0.5 * 60_000.0)
    # ccxt 잔고에 '오늘 손익' 은 없다 — 키를 안 싣는 규약은 그대로다(§178).
    assert "pnl" not in snap


async def test_spot_wallet_keeps_plain_symbol():
    """현물 계좌는 종전 그대로 `BTC/USDT` 로 묻는다 — 회귀 차단."""
    _put_market_runtime(
        921,
        {"total": {"USDT": 1000.0, "BTC": 0.5}},
        {"BTC/USDT": {"last": 60_000.0}},
        "spot",
    )

    snap = await engine._sync_one(921)

    assert snap is not None
    assert snap["asset"] == pytest.approx(1000.0 + 0.5 * 60_000.0)


# ─────────────────────────────────────────────────────────────────────────────
# 조각 ㋿¹⁸⁸ — 글로벌 거래소 계좌의 '보유 코인 상세' 행
#
# 종전에는 `/api/instances/{id}/crypto-balance` 가 `asset_class != "crypto"` 를 400 으로
# 막아, 바이낸스·바이비트·OKX 계좌를 건 고객은 KPI 총액만 보고 **무엇으로 이루어졌는지**
# 는 화면에 한 줄도 없었다. `ccxt_holdings` 가 그 행을 국내 갈래와 같은 모양으로 낸다.
# ─────────────────────────────────────────────────────────────────────────────

def test_ccxt_holdings_rows_are_sorted_by_eval_desc():
    """정산 통화는 행이 아니고, 나머지 코인이 평가액 내림차순으로 나온다."""
    balance = {"total": {"USDT": 1_000.0, "BTC": 0.5, "ETH": 2.0}}
    rows = engine.ccxt_holdings(
        balance, {"BTC/USDT": 60_000.0, "ETH/USDT": 3_000.0}, "spot"
    )
    assert [r["currency"] for r in rows] == ["BTC", "ETH"]
    assert rows[0]["eval_krw"] == pytest.approx(30_000.0)
    assert rows[1]["eval_krw"] == pytest.approx(6_000.0)
    assert rows[0]["current_price"] == pytest.approx(60_000.0)
    # ★매수가는 짓지 않는다★ ccxt 잔고에 없다 — 0 으로 비워 싣는다.
    assert rows[0]["avg_buy_price"] == 0.0


def test_ccxt_holdings_uses_futures_symbol():
    """선물 지갑은 `BTC/USDT:USDT` 로 물어야 시세가 온다(조각 ㋿¹⁸⁷ 과 같은 한 벌)."""
    balance = {"total": {"USDT": 100.0, "BTC": 0.1}}
    assert engine.ccxt_holdings(balance, {"BTC/USDT": 60_000.0}, "future") is None
    rows = engine.ccxt_holdings(balance, {"BTC/USDT:USDT": 60_000.0}, "future")
    assert [r["currency"] for r in rows] == ["BTC"]
    assert rows[0]["eval_krw"] == pytest.approx(6_000.0)


def test_ccxt_holdings_returns_none_when_a_price_is_missing():
    """★§178★ 한 코인이라도 시세를 못 받으면 물러난다 — 그 코인을 0 으로 세지 않는다."""
    balance = {"total": {"USDT": 100.0, "BTC": 0.1, "ETH": 1.0}}
    assert engine.ccxt_holdings(balance, {"BTC/USDT": 60_000.0}, "spot") is None
    assert engine.ccxt_holdings(balance, {"BTC/USDT": 0.0, "ETH/USDT": 3_000.0}, "spot") is None


def test_ccxt_holdings_returns_none_for_unreadable_balance():
    """ccxt 응답이 아니거나 정산 통화가 없으면 `None`(`normalize_ccxt_balance` 와 같은 판정)."""
    assert engine.ccxt_holdings({}, {}, "spot") is None
    assert engine.ccxt_holdings({"total": {"BTC": 1.0}}, {}, "spot") is None


def test_ccxt_holdings_empty_wallet_is_a_successful_read():
    """정산 통화만 있는 계좌는 '읽어 보니 빈 보유' 다 — 실패가 아니라 빈 목록이다."""
    assert engine.ccxt_holdings({"total": {"USDT": 500.0}}, {}, "spot") == []


# ── 조각 ㋿¹⁹³′ᵃ³ — 글로벌 행도 「지금 팔 수 있는 수량」을 함께 싣는다 ──────────────
# `total` 은 미체결 매도에 묶인 수량까지 포함한다. PC 의 매도 [100%] 가 그 칸을
# 기준으로 삼으면 거래소가 주문을 통째로 되돌린다. ccxt 는 같은 응답에 `free` 를
# 함께 주므로 **새 요청 0건**이다.

def test_ccxt_holdings_carries_free_as_available():
    balance = {"total": {"USDT": 1_000.0, "BTC": 0.5}, "free": {"USDT": 1_000.0, "BTC": 0.2}}
    rows = engine.ccxt_holdings(balance, {"BTC/USDT": 60_000.0}, "spot")
    assert rows[0]["balance"] == pytest.approx(0.5), "보유는 종전 그대로다"
    assert rows[0]["available"] == pytest.approx(0.2)
    assert rows[0]["eval_krw"] == pytest.approx(30_000.0), "평가는 총 보유 기준 그대로다"


def test_ccxt_holdings_omits_available_when_free_is_absent():
    """★안 주면 키를 아예 안 싣는다★ 0 으로 대신하면 팔 수 있는 코인을 못 팔게 막는다."""
    rows = engine.ccxt_holdings(
        {"total": {"USDT": 1_000.0, "BTC": 0.5}}, {"BTC/USDT": 60_000.0}, "spot"
    )
    assert "available" not in rows[0]

    # `free` 는 왔는데 이 코인 칸이 없거나 숫자가 아닌 경우도 같다.
    rows = engine.ccxt_holdings(
        {"total": {"USDT": 1_000.0, "BTC": 0.5}, "free": {"USDT": 1_000.0}},
        {"BTC/USDT": 60_000.0}, "spot",
    )
    assert "available" not in rows[0]
    rows = engine.ccxt_holdings(
        {"total": {"USDT": 1_000.0, "BTC": 0.5}, "free": {"BTC": None}},
        {"BTC/USDT": 60_000.0}, "spot",
    )
    assert "available" not in rows[0]


def test_ccxt_holdings_available_never_exceeds_holding_nor_goes_negative():
    rows = engine.ccxt_holdings(
        {"total": {"USDT": 1.0, "BTC": 0.5}, "free": {"BTC": 9.0}},
        {"BTC/USDT": 60_000.0}, "spot",
    )
    assert rows[0]["available"] == pytest.approx(0.5)
    rows = engine.ccxt_holdings(
        {"total": {"USDT": 1.0, "BTC": 0.5}, "free": {"BTC": -1.0}},
        {"BTC/USDT": 60_000.0}, "spot",
    )
    assert rows[0]["available"] == pytest.approx(0.0)


# ════════════════════════════════════════════════════════════════════════
# 루프 실패 백오프 — DB 쿼터 초과가 초당 2번씩 재시도를 부르던 것 (2026-09-28)
# ════════════════════════════════════════════════════════════════════════
#
# Neon 이 "account or project has exceeded the quota" 로 연결을 거절하는 동안
# `run_instance_sync_loop` 은 실패해도 그냥 0.5초 뒤 다시 시도했다 — 초당 2번,
# 하루 17만 번 넘게. `_loop_sleep_seconds` 가 실패 횟수에 따라 쉬는 시간을
# 늘리는지, 성공하면 즉시 원래 간격으로 돌아가는지를 잰다.

class TestLoopBackoff:
    def test_실패가_없으면_원래_0점5초_간격이다(self):
        from app.services.instance_sync_engine import _loop_sleep_seconds
        assert _loop_sleep_seconds(0) == 0.5

    def test_실패가_이어지면_점점_길게_쉰다(self):
        from app.services.instance_sync_engine import _loop_sleep_seconds
        delays = [_loop_sleep_seconds(n) for n in range(1, 6)]
        assert delays == sorted(delays), "실패가 쌓이는데 쉬는 시간이 줄면 안 된다"
        assert delays[0] > 0.5, "첫 실패부터 원래 간격보다 길게 쉬어야 한다"

    def test_무한정_늘지는_않는다(self):
        """★한도가 있다★ 실패가 영원히 이어져도 재시도 자체가 끊기면 안 된다 —
        DB 가 살아났는데 루프가 몇 분씩 자는 것도 고객 실시간성을 깎는다."""
        from app.services.instance_sync_engine import _loop_sleep_seconds, _LOOP_BACKOFF_MAX_SEC
        assert _loop_sleep_seconds(100) == _LOOP_BACKOFF_MAX_SEC
        assert _LOOP_BACKOFF_MAX_SEC <= 30.0

    def test_한_번_실패해도_초당_두_번보다는_느리다(self):
        """★쿼터를 태우던 바로 그 증상★ 실패 중에도 초당 2번(0.5초)이면 고친 게 아니다."""
        from app.services.instance_sync_engine import _loop_sleep_seconds
        assert _loop_sleep_seconds(1) >= 2.0

    def test_성공하면_다음_바퀴는_다시_0점5초다(self):
        """루프 본문의 실제 배선 — 실패 카운터가 성공 순간 0으로 돌아가는지.

        ★루프 자체는 안 돈다★ `while True` 를 직접 태우면 시험이 안 끝난다.
        `consec_failures = 0` 초기화 줄이 except 블록보다 **앞**(try 안, 성공 경로)에
        있는지를 소스로 확인한다 — 배선이 끊기면 이 줄이 사라지거나 except 안으로
        옮겨가 있을 것이다.
        """
        import inspect
        from app.services import instance_sync_engine as m

        src = inspect.getsource(m.run_instance_sync_loop)
        try_idx = src.index("while True:")
        except_idx = src.index("except Exception as exc:")
        reset_idx = src.index("consec_failures = 0", try_idx)
        assert try_idx < reset_idx < except_idx, (
            "성공 시 실패 카운터를 0으로 되돌리는 줄이 try 블록(성공 경로) 안에 없다"
        )

    def test_루프가_백오프_함수로_쉰다(self):
        """★핵심 배선★ 고정 `asyncio.sleep(0.5)` 로 되돌아가면 이 시험 전체가 헛돈다."""
        import inspect
        from app.services import instance_sync_engine as m

        src = inspect.getsource(m.run_instance_sync_loop)
        assert "_loop_sleep_seconds(consec_failures)" in src
        assert "asyncio.sleep(0.5)" not in src, "고정 0.5초 재시도로 되돌아갔다"


class Test증권사가_방금_답했으면_얼어붙은_옛_거절을_지운다:
    """2026-10-14 조각 ᵈʳᵛ-ᵏⁱˢᵇᵃˡʳᵗ ㊁′ — [시작] 때 한 번 빗나간 거절이 ★영영★ 붙어 있던 것.

    ★무엇이 결함이었나(소스로 셌다 · 추측 0건)★
    `instance_manager._validate_broker_cached` 의 호출자는 `_init_broker` ★한 곳★
    이다(`grep -rn _validate_broker_cached app/`). 그 함수는 60초 TTL 을 갖고 있고
    주석도 「60초 뒤 다시 물어 통하면 … 지난 거절을 들고 있으면 고객 화면이 낡는다」
    고 적어 두었는데, ⟪두 번째 물음⟫ 을 하는 호출자가 0곳이라 그 약속이 지켜지지
    않았다. [시작] 순간의 호출 제한·일시 장애 한 번이 `broker_auth_failed=True` 로
    굳으면 목록 라우트의 `stop_notice`(`get_runtime_auth_note`)가 PC·폰에
    「증권사 인증 확인에 실패했습니다 … API 키·시크릿 … 확인해 주세요」 를 ★계좌를
    끄고 다시 켤 때까지★ 적었다 — 멀쩡한 키를 반복해 다시 넣게 만드는 거짓말이다.

    ⟹ 다시 묻는 자리는 이미 있었다: `_sync_one` 이 같은 어댑터의 `get_balance()` 를
    주기로 부른다(검증이 쓰는 ⟪같은 호출⟫). 그 답을 판정에 들여보낸다.
    """

    @pytest.mark.asyncio
    async def test_잔고를_받아_내면_옛_거절이_지워진다(self, monkeypatch):
        rt = _FakeRuntime(_StockBalance())
        rt.broker_auth_failed = True
        rt.broker_auth_detail = "원장에서 허용 가능한 초당 거래건수를 초과하였습니다"
        monkeypatch.setitem(instance_manager._runtime, 901, rt)
        engine._balance_retry_after.pop(901, None)

        out = await engine._sync_one(901)

        assert out is not None, "잔고는 종전대로 읽혀야 한다"
        assert rt.auth_ok_calls == 1
        assert rt.broker_auth_failed is False
        assert rt.broker_auth_detail == ""

    @pytest.mark.asyncio
    async def test_조회가_실패한_회에는_판정을_건드리지_않는다(self, monkeypatch):
        """★실패를 ⟪거절⟫ 로 적지 않는다(§178)★ 네트워크가 한 번 끊긴 것일 수도 있다."""
        rt = _FakeRuntime(_StockBalance())

        async def _boom():
            raise RuntimeError("일시적인 네트워크 오류")

        rt.broker.get_balance = _boom
        monkeypatch.setitem(instance_manager._runtime, 902, rt)
        engine._balance_retry_after.pop(902, None)

        out = await engine._sync_one(902)

        assert out is None
        assert rt.auth_ok_calls == 0, "실패한 회에 판정을 손대면 안 된다"
        assert rt.broker_auth_failed is False
        engine._balance_retry_after.pop(902, None)

    @pytest.mark.asyncio
    async def test_쉬는_시각_안에_있으면_묻지도_판정하지도_않는다(self, monkeypatch):
        rt = _FakeRuntime(_StockBalance())
        rt.broker_auth_failed = True
        monkeypatch.setitem(instance_manager._runtime, 903, rt)
        engine._balance_retry_after[903] = time.time() + 60.0
        try:
            out = await engine._sync_one(903)
        finally:
            engine._balance_retry_after.pop(903, None)

        assert out is None
        assert rt.auth_ok_calls == 0
        assert rt.broker_auth_failed is True, "묻지 않은 회에 멀쩡하다고 적으면 거짓이다"

    def test_검증도_같은_한_벌로_지운다(self):
        """★갈라지면 두 자리가 다른 판정을 한다★ `_validate_broker_cached` 가 두 칸을
        직접 다시 비우도록 되돌아가면 이 시험이 빨강이다."""
        import inspect
        from app.services.instance_manager import RuntimeInstance

        src = inspect.getsource(RuntimeInstance._validate_broker_cached)
        ok_branch, sep, fail_branch = src.partition("except Exception as e:")
        assert sep, "성공/실패 갈래를 가를 수가 없다"
        assert "self.mark_broker_auth_ok()" in ok_branch
        assert 'self.broker_auth_detail = ""' not in ok_branch, (
            "성공 갈래가 한 벌을 안 쓰고 칸을 직접 비운다"
        )
        assert "self.broker_auth_failed = False" not in ok_branch
        # TTL 은 이 조각이 손대지 않았다 — 엔진의 게이트다.
        assert "_broker_valid_until = now + 60.0" in ok_branch
        # 실패 갈래도 ★같은 한 벌★ 로 적는다 — 두 칸을 직접 쓰면 판정이 갈린다.
        assert "self.mark_broker_auth_failed(" in fail_branch
        assert "self.broker_auth_failed = True" not in fail_branch

    def test_주기_루프가_그_판정을_부른다(self):
        """★핵심 배선★ `_sync_one` 에서 그 호출이 사라지면 목록이 다시 낡는다."""
        import inspect

        src = inspect.getsource(engine._sync_one)
        assert "rt.mark_broker_auth_ok()" in src
        # 실패 갈래에는 없어야 한다(§178).
        before, _, after = src.partition("rt.mark_broker_auth_ok()")
        assert "_balance_retry_after.pop(inst_id, None)" in before, (
            "성공 확정 뒤에 서야 한다"
        )


class Test멀쩡했다가_죽은_키는_목록이_적는다:
    """2026-10-14 조각 ᵈʳᵛ-ᵏⁱˢᵇᵃˡʳᵗ ㊁‴ — ⟪반대 방향⟫ 이 0글자였다.

    ★무엇이 결함이었나(소스로 셌다 · 추측 0건)★
    바로 위 조각(`0b501b3a0`)이 닫은 것은 ⟪[시작] 때 한 번 빗나간 거절이 멀쩡한
    계좌에 영영 붙는 것⟫ 이다. 그 반대 방향 — [시작] 때는 ★통한★ 뒤 토큰 만료·
    IP 변경·키 폐기로 증권사가 거절하기 시작하는 회 — 는 ★아직 0글자★ 였다:
    `broker_auth_failed` 를 `True` 로 바꾸는 자리가 `_init_broker` 의 검증
    ★한 곳★ 뿐이고 그 검증은 인스턴스 수명에 ⟪한 번⟫ 불리므로, 돌고 있는 계좌의
    키가 죽어도 그 칸은 ★영영 `False`★ 였다. 목록(`stop_notice` ←
    `get_runtime_auth_note`)은 그 계좌를 멀쩡한 계좌와 ⟪한 픽셀도 다르지 않게⟫
    그렸고, 고객은 주문이 전부 거절되는 것을 한참 뒤에 ⟪체결 0건⟫ 으로 알아챘다.

    ★잣대는 이미 있는 한 벌이다★ `upstream_error_kind` 는 예외의 ⟪클래스 이름⟫
    만 보고 `timeout`·`connection`·`auth`·`unknown` 을 가른다 — 문구 안의 낱말을
    뒤지지 않는다. `auth` 가 아닌 회는 종전과 ★한 바이트도 같다★(§178).
    """

    @pytest.mark.asyncio
    async def test_증권사가_키를_거절하면_목록이_읽을_칸에_적힌다(self, monkeypatch):
        rt = _FakeRuntime(_StockBalance())

        class AuthenticationError(Exception):
            """ccxt·`BrokerAuthError` 가 쓰는 그 이름 꼴(클래스로 가른다)."""

        async def _rejected():
            raise AuthenticationError("Invalid API key or secret")

        rt.broker.get_balance = _rejected
        monkeypatch.setitem(instance_manager._runtime, 911, rt)
        engine._balance_retry_after.pop(911, None)
        try:
            out = await engine._sync_one(911)
        finally:
            engine._balance_retry_after.pop(911, None)

        assert out is None, "값은 종전대로 만들지 않는다"
        assert rt.auth_fail_calls == 1
        assert rt.broker_auth_failed is True
        assert rt.broker_auth_detail == "Invalid API key or secret"
        assert rt.auth_ok_calls == 0, "실패한 회에 멀쩡하다고 적으면 거짓이다"

    @pytest.mark.asyncio
    async def test_그_칸이_고객이_읽는_한_줄이_된다(self, monkeypatch):
        """★칸만 켜고 끝나지 않는다★ 목록 라우트가 읽는 그 한 벌로 문장이 선다."""
        rt = _FakeRuntime(_StockBalance())

        class PermissionDenied(Exception):
            pass

        async def _rejected():
            raise PermissionDenied("IP address not allowed")

        rt.broker.get_balance = _rejected
        monkeypatch.setitem(instance_manager._runtime, 912, rt)
        engine._balance_retry_after.pop(912, None)
        try:
            await engine._sync_one(912)
        finally:
            engine._balance_retry_after.pop(912, None)

        note = instance_manager.get_runtime_auth_note(912)
        assert note, "거절을 적어 두고 목록이 0글자면 고객에게 닿는 자리가 없다"
        assert "증권사 인증 확인에 실패했습니다" in note
        assert "IP address not allowed" in note

    @pytest.mark.asyncio
    async def test_네트워크가_끊긴_회는_종전과_한_바이트도_같다(self, monkeypatch):
        """★없는 병을 적지 않는다(§178)★ `timeout`·`connection` 은 키 문제가 아니다."""
        for inst_id, exc in (
            (913, TimeoutError("read timed out")),
            (914, ConnectionError("connection reset by peer")),
            (915, RuntimeError("원장에서 허용 가능한 초당 거래건수를 초과하였습니다")),
        ):
            rt = _FakeRuntime(_StockBalance())

            async def _boom(_e=exc):
                raise _e

            rt.broker.get_balance = _boom
            monkeypatch.setitem(instance_manager._runtime, inst_id, rt)
            engine._balance_retry_after.pop(inst_id, None)
            try:
                out = await engine._sync_one(inst_id)
            finally:
                engine._balance_retry_after.pop(inst_id, None)

            assert out is None
            assert rt.auth_fail_calls == 0, (
                f"#{inst_id}: {type(exc).__name__} 을 거절로 적었다"
            )
            assert rt.broker_auth_failed is False
            assert rt.broker_auth_detail == ""

    @pytest.mark.asyncio
    async def test_거절한_뒤_다시_답하면_그_줄이_사라진다(self, monkeypatch):
        """★양방향이 한 벌이다★ 키를 고치고 증권사가 답하면 쪽지는 0픽셀이 된다."""
        rt = _FakeRuntime(_StockBalance())
        rt.mark_broker_auth_failed("Invalid API key")
        monkeypatch.setitem(instance_manager._runtime, 916, rt)
        engine._balance_retry_after.pop(916, None)

        assert instance_manager.get_runtime_auth_note(916), "먼저 그 줄이 서 있어야 한다"
        out = await engine._sync_one(916)

        assert out is not None
        assert rt.broker_auth_failed is False
        assert instance_manager.get_runtime_auth_note(916) == ""

    def test_주기_루프의_실패_갈래가_그_잣대를_쓴다(self):
        """★핵심 배선★ 이 줄이 사라지면 죽은 키가 다시 0글자가 된다."""
        import inspect

        src = inspect.getsource(engine._sync_one)
        _, sep, fail_branch = src.partition("except Exception as exc:")
        assert sep, "실패 갈래를 가를 수가 없다"
        assert 'upstream_error_kind(exc) == "auth"' in fail_branch, (
            "잣대를 새로 짓지 말고 있는 한 벌을 쓴다"
        )
        assert "rt.mark_broker_auth_failed(safe_error_detail(exc))" in fail_branch
        # ★쉬는 간격 판정은 0줄 바뀜★ — 이 조각이 백오프를 건드리면 빨강이다.
        assert "delay = _retry_delay_for(exc)" in fail_branch
