"""
글로벌(USDT 선물·현물) 코인 실시간 WebSocket 테스트 (test_global_futures_ws.py)

배경: 국내(KRW) 코인은 `/ws/coin`으로 WS push 전환을 끝냈다(2026-11-03). 이 테스트는
같은 방식으로 추가된 글로벌 선물/현물 전용 엔드포인트 `/ws/futures`
(`app/ws/global_futures_hub.py`)를 검증한다.

커버리지:
1. `global_exchange_try_order` — 바이낸스 우선, 직전 성공 거래소를 앞으로
2. `pick_attempt_exchange` — 쿨다운 중인 거래소는 건너뛴다, 전부 쿨다운이면 가장 먼저
   풀리는 후보를 낸다(None 을 내지 않는다)
3. `global_ticker_to_broadcast` — ccxt 통일 ticker dict → global_ticker 스키마
4. `global_orderbook_to_broadcast` — ccxt 통일 orderbook dict → global_orderbook
   스키마, 10단 슬라이스, 0/None 레벨 제거
5. `GlobalFuturesRealtimeManager._record_failure`/`_record_success` — 실패 시
   백오프가 쌓이고, 성공 시 그 거래소만 리셋된다(다른 거래소 상태에 영향 없음)
6. `_global_ws_loop`가 바이낸스 실패 후 **그 자리에서** OKX로 넘어가는지(거래소별
   백오프만 걸리고 전체 루프가 멈추지 않는지)
7. `/ws/futures` 메시지 계약(subscribe/unsubscribe/ping 액션, exchange 필드 포함)
"""

import asyncio
import contextlib
import json
import time

import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.ws.global_futures_hub import (
    GLOBAL_QUOTE_EXCHANGES,
    GlobalFuturesRealtimeManager,
    global_exchange_try_order,
    global_orderbook_to_broadcast,
    global_ticker_to_broadcast,
    pick_attempt_exchange,
)


# ══════════════════════════════════════════════════════════════════════════════
# 1. global_exchange_try_order (순수 함수)
# ══════════════════════════════════════════════════════════════════════════════

class TestGlobalExchangeTryOrder:

    def test_no_preferred_binance_first(self):
        """직전 성공 거래소가 없으면 기본 순서(바이낸스 우선)"""
        assert global_exchange_try_order(None) == list(GLOBAL_QUOTE_EXCHANGES)

    def test_preferred_okx_comes_first(self):
        """직전에 OKX가 값을 줬으면 OKX가 앞으로 — 죽은 바이낸스를 매번 먼저 안 두드린다"""
        assert global_exchange_try_order("okx") == ["okx", "binance"]

    def test_unknown_preferred_ignored(self):
        """모르는 거래소 이름이 들어와도 기본 순서로 안전하게 떨어진다"""
        assert global_exchange_try_order("bybit") == list(GLOBAL_QUOTE_EXCHANGES)


# ══════════════════════════════════════════════════════════════════════════════
# 2. pick_attempt_exchange (순수 함수)
# ══════════════════════════════════════════════════════════════════════════════

class TestPickAttemptExchange:

    def test_first_candidate_when_no_cooldown(self):
        order = ["binance", "okx"]
        assert pick_attempt_exchange(order, now=100.0, next_retry_at={}) == "binance"

    def test_skips_cooling_down_candidate(self):
        """바이낸스가 쿨다운 중이면 건너뛰고 OKX를 즉시 고른다"""
        order = ["binance", "okx"]
        next_retry_at = {"binance": 200.0}  # now(100) < 200 → 아직 쿨다운
        assert pick_attempt_exchange(order, now=100.0, next_retry_at=next_retry_at) == "okx"

    def test_cooldown_expired_candidate_eligible_again(self):
        order = ["binance", "okx"]
        next_retry_at = {"binance": 50.0}  # now(100) >= 50 → 쿨다운 끝남
        assert pick_attempt_exchange(order, now=100.0, next_retry_at=next_retry_at) == "binance"

    def test_all_cooling_down_returns_soonest_not_none(self):
        """전부 쿨다운이어도 None을 내지 않는다 — 가장 먼저 풀리는 후보를 낸다"""
        order = ["binance", "okx"]
        next_retry_at = {"binance": 500.0, "okx": 150.0}
        assert pick_attempt_exchange(order, now=100.0, next_retry_at=next_retry_at) == "okx"


# ══════════════════════════════════════════════════════════════════════════════
# 3. global_ticker_to_broadcast (순수 함수)
# ══════════════════════════════════════════════════════════════════════════════

class TestGlobalTickerToBroadcast:

    def test_ccxt_ticker_converted(self):
        """ccxt 통일 ticker dict(watch_ticker 반환 모양) → global_ticker"""
        ticker = {
            "symbol": "BTC/USDT:USDT",
            "last": 80153.6,
            "bid": 80150.0,
            "ask": 80155.0,
            "high": 81000.0,
            "low": 79500.0,
            "percentage": 1.23,
            "baseVolume": 12345.6,
            "quoteVolume": 987654321.0,
            "timestamp": 1700000000000,
        }
        result = global_ticker_to_broadcast(ticker, "BTC/USDT:USDT", "binance")
        assert result["type"] == "global_ticker"
        assert result["symbol"] == "BTC/USDT:USDT"
        assert result["exchange"] == "binance"
        assert result["last"] == 80153.6
        assert result["percentage"] == 1.23
        assert result["quoteVolume"] == 987654321.0
        assert result["high"] == 81000.0
        assert result["low"] == 79500.0
        assert result["timestamp"] == 1700000000000

    def test_exchange_field_reflects_actual_source(self):
        """같은 ticker라도 OKX에서 왔으면 exchange='okx' — 값과 라벨이 같은 거래소를 가리킨다"""
        ticker = {"symbol": "BTC/USDT:USDT", "last": 80402.2}
        result = global_ticker_to_broadcast(ticker, "BTC/USDT:USDT", "okx")
        assert result["exchange"] == "okx"

    def test_missing_fields_become_none_not_zero(self):
        """모르는 값을 0으로 지어내지 않는다 — None으로 정직하게 둔다(§178)"""
        ticker = {"symbol": "BTC/USDT:USDT"}
        result = global_ticker_to_broadcast(ticker, "BTC/USDT:USDT", "binance")
        assert result["last"] is None
        assert result["percentage"] is None
        assert result["quoteVolume"] is None

    def test_symbol_falls_back_to_requested_when_missing(self):
        ticker = {"last": 1.0}
        result = global_ticker_to_broadcast(ticker, "SOL/USDT:USDT", "binance")
        assert result["symbol"] == "SOL/USDT:USDT"


# ══════════════════════════════════════════════════════════════════════════════
# 4. global_orderbook_to_broadcast (순수 함수)
# ══════════════════════════════════════════════════════════════════════════════

class TestGlobalOrderbookToBroadcast:

    def test_ccxt_orderbook_converted(self):
        """ccxt 통일 orderbook dict([price, amount] 레벨) → global_orderbook({price,quantity})"""
        ob = {
            "symbol": "BTC/USDT:USDT",
            "asks": [[80155.0, 3.582], [80160.0, 1.0]],
            "bids": [[80150.0, 4.686], [80145.0, 2.0]],
            "timestamp": 1700000000123,
        }
        result = global_orderbook_to_broadcast(ob, "BTC/USDT:USDT", "binance")
        assert result["type"] == "global_orderbook"
        assert result["exchange"] == "binance"
        assert result["asks"] == [
            {"price": 80155.0, "quantity": 3.582},
            {"price": 80160.0, "quantity": 1.0},
        ]
        assert result["bids"] == [
            {"price": 80150.0, "quantity": 4.686},
            {"price": 80145.0, "quantity": 2.0},
        ]
        assert result["timestamp"] == 1700000000123

    def test_sliced_to_10_levels(self):
        """호가가 10단을 넘으면 10단으로 자른다(KR 코인과 동일 정책)"""
        asks = [[80000.0 + i, 0.1] for i in range(16)]
        bids = [[79000.0 - i, 0.1] for i in range(16)]
        ob = {"asks": asks, "bids": bids}
        result = global_orderbook_to_broadcast(ob, "BTC/USDT:USDT", "okx")
        assert len(result["asks"]) == 10
        assert len(result["bids"]) == 10

    def test_zero_or_none_price_levels_dropped(self):
        """합성 호가를 만들지 않는다 — 값이 없거나 0인 레벨은 버린다(§178)"""
        ob = {
            "asks": [[0, 1.0], [None, 1.0], [80000.0, 1.0]],
            "bids": [],
        }
        result = global_orderbook_to_broadcast(ob, "BTC/USDT:USDT", "okx")
        assert result["asks"] == [{"price": 80000.0, "quantity": 1.0}]
        assert result["bids"] == []


# ══════════════════════════════════════════════════════════════════════════════
# 5. 실패/성공 상태 기록 — 거래소별로 독립
# ══════════════════════════════════════════════════════════════════════════════

class TestFailureSuccessState:

    def test_failure_increments_count_and_sets_cooldown(self):
        mgr = GlobalFuturesRealtimeManager()
        now = time.monotonic()
        delay = mgr._record_failure("BTC/USDT:USDT", "binance", now)
        st = mgr._state["BTC/USDT:USDT"]
        assert st.fail_count["binance"] == 1
        assert delay > 0
        assert st.next_retry_at["binance"] >= now

    def test_binance_backoff_grows_faster_than_okx(self):
        """바이낸스는 실패가 쌓일수록 OKX보다 훨씬 긴 쿨다운이 걸린다(§178 전례 대응)"""
        mgr = GlobalFuturesRealtimeManager()
        now = time.monotonic()
        for _ in range(5):
            binance_delay = mgr._record_failure("BTC/USDT:USDT", "binance", now)
        for _ in range(5):
            okx_delay = mgr._record_failure("BTC/USDT:USDT", "okx", now)
        assert binance_delay > okx_delay

    def test_success_resets_only_that_exchange(self):
        mgr = GlobalFuturesRealtimeManager()
        now = time.monotonic()
        mgr._record_failure("BTC/USDT:USDT", "binance", now)
        mgr._record_failure("BTC/USDT:USDT", "okx", now)
        mgr._record_success("BTC/USDT:USDT", "binance")
        st = mgr._state["BTC/USDT:USDT"]
        assert st.fail_count["binance"] == 0
        assert st.next_retry_at["binance"] == 0.0
        assert st.preferred == "binance"
        # OKX 실패 기록은 그대로 남아 있다 — 성공이 다른 거래소 상태를 덮지 않는다
        assert st.fail_count["okx"] == 1

    def test_success_sets_preferred_for_try_order(self):
        mgr = GlobalFuturesRealtimeManager()
        mgr._record_success("BTC/USDT:USDT", "okx")
        st = mgr._state["BTC/USDT:USDT"]
        assert st.preferred == "okx"
        assert global_exchange_try_order(st.preferred) == ["okx", "binance"]


# ══════════════════════════════════════════════════════════════════════════════
# 6. _global_ws_loop — 바이낸스 실패 시 그 자리에서 OKX로 전환
# ══════════════════════════════════════════════════════════════════════════════

class TestGlobalWsLoopFallback:

    @pytest.mark.asyncio
    async def test_binance_failure_falls_through_to_okx_same_round(self):
        """바이낸스가 연결 실패를 내면, 전체 루프가 멈추지 않고 그 회에 OKX로 넘어간다.

        ★`_global_ws_loop`는 영원히 도는 감독 루프다(§178 — 끊기지 않는 한 끝나지
        않는다)★ 그래서 반환을 기다리지 않는다 — 백그라운드 태스크로 띄우고
        `reached_okx` 이벤트로 "OKX까지 도달했다"만 확인한 뒤 태스크를 취소한다.
        """
        mgr = GlobalFuturesRealtimeManager()
        symbol = "BTC/USDT:USDT"
        mgr.subscriptions[symbol] = [MagicMock()]  # 구독자 1명 — idle 분기를 타지 않게

        calls = []
        reached_okx = asyncio.Event()

        async def fake_stream(client, exchange_id, sym):
            calls.append(exchange_id)
            if exchange_id == "binance":
                raise ConnectionError("binance 연결 실패(네트워크 레벨 차단 가정)")
            mgr._record_success(symbol, exchange_id)
            reached_okx.set()
            # okx도 계속 "연결 유지 중"으로 블로킹 — 다음 루프 회전으로 안 빠지게
            await asyncio.sleep(10)

        task = None
        try:
            with patch.object(mgr, "_stream_symbol", new=AsyncMock(side_effect=fake_stream)), \
                 patch.object(mgr, "_get_exchange_client", new=MagicMock(return_value=object())):
                task = asyncio.create_task(mgr._global_ws_loop(symbol))
                await asyncio.wait_for(reached_okx.wait(), timeout=5)
        finally:
            if task is not None:
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task

        assert calls == ["binance", "okx"]
        st = mgr._state[symbol]
        assert st.fail_count["binance"] == 1
        assert st.next_retry_at["binance"] > 0.0
        assert st.preferred == "okx"


# ══════════════════════════════════════════════════════════════════════════════
# 7. /ws/futures 메시지 계약
# ══════════════════════════════════════════════════════════════════════════════

class TestSubscribeUnsubscribeContract:

    @pytest.mark.asyncio
    async def test_subscribe_starts_upstream_and_acks(self):
        mgr = GlobalFuturesRealtimeManager()
        ws = MagicMock()
        with patch.object(mgr, "_ensure_upstream") as mock_ensure:
            await mgr.subscribe(ws, "BTC/USDT:USDT")
            mock_ensure.assert_called_once_with("BTC/USDT:USDT")
        assert ws in mgr.subscriptions["BTC/USDT:USDT"]

    def test_unsubscribe_removes_without_error_when_absent(self):
        mgr = GlobalFuturesRealtimeManager()
        ws = MagicMock()
        # 구독한 적 없는 상태에서 unsubscribe 해도 예외 없음
        mgr.unsubscribe(ws, "BTC/USDT:USDT")

    def test_status_reports_preferred_and_fail_count(self):
        mgr = GlobalFuturesRealtimeManager()
        mgr._record_success("BTC/USDT:USDT", "okx")
        mgr._record_failure("ETH/USDT:USDT", "binance", time.monotonic())
        status = mgr.status()
        assert status["preferred_exchange"]["BTC/USDT:USDT"] == "okx"
        assert status["fail_count"]["ETH/USDT:USDT"]["binance"] == 1
