"""
코인원 실시간 WebSocket 통합 테스트 (test_coin_ws_coinone.py)

배경: `/ws/coin`(`app/ws/broker_hub.py`)은 업비트·빗썸 upstream만 있고
코인원 브랜치가 없어 토니의 실계좌 거래소(코인원)가 REST 폴링에만 의존해
429를 겪었다. 이 테스트는 추가된 코인원 upstream 경로를 검증한다.

커버리지:
1. `coinone_message_to_broadcast` — TICKER DATA → coin_ticker 변환
2. `coinone_message_to_broadcast` — ORDERBOOK DATA → coin_orderbook 변환 (10단 슬라이스)
3. `coinone_message_to_broadcast` — response_type != DATA / 알 수 없는 channel → None
4. `_ensure_upstream(exchange="coinone")` → `_coinone_ws_loop` 태스크 기동
5. `/ws/coin` 메시지 계약(coin_ticker/coin_orderbook 스키마)이 업비트와 동일한지
"""

import json
import asyncio
import pytest
from unittest.mock import AsyncMock, patch

from app.ws.broker_hub import CoinRealtimeManager, coinone_message_to_broadcast


# ══════════════════════════════════════════════════════════════════════════════
# 1~3. coinone_message_to_broadcast (순수 함수)
# ══════════════════════════════════════════════════════════════════════════════

class TestCoinoneMessageToBroadcast:

    def test_ticker_data_converted(self):
        """TICKER DATA → coin_ticker (공개 스키마, 업비트/빗썸과 동일)"""
        data = {
            "response_type": "DATA",
            "channel": "TICKER",
            "data": {
                "quote_currency": "KRW",
                "target_currency": "BTC",
                "timestamp": 1700000000000,
                "first": 50000000,
                "high": 51000000,
                "low": 49000000,
                "last": 50500000,
                "quote_volume": 123456.0,
                "target_volume": 12.34,
                "yesterday_last": 50000000,
            },
        }
        result = coinone_message_to_broadcast(data, "KRW-BTC")
        assert result["type"] == "coin_ticker"
        assert result["market"] == "KRW-BTC"
        assert result["price"] == 50500000.0
        assert result["high"] == 51000000.0
        assert result["low"] == 49000000.0
        # 거래대금(quote_volume, KRW) — 거래량(target_volume, 코인 수량)이 아니다.
        # REST(`crypto.py`)의 volume24h 와 단위를 맞춘다(§178 — 자릿수가 틀린 값 노출 금지).
        assert result["volume_24h"] == 123456.0
        assert result["timestamp"] == 1700000000000
        # change_rate = (last - yesterday_last) / yesterday_last
        assert round(result["change_rate"], 6) == round((50500000 - 50000000) / 50000000, 6)

    def test_ticker_zero_yesterday_no_div_by_zero(self):
        """전일종가가 0이어도 ZeroDivisionError 없이 change_rate=0.0"""
        data = {
            "response_type": "DATA",
            "channel": "TICKER",
            "data": {"last": 100, "yesterday_last": 0},
        }
        result = coinone_message_to_broadcast(data, "KRW-XRP")
        assert result["change_rate"] == 0.0

    def test_orderbook_data_converted(self):
        """ORDERBOOK DATA → coin_orderbook, price/qty(문자열) → price/size(float)"""
        data = {
            "response_type": "DATA",
            "channel": "ORDERBOOK",
            "data": {
                "quote_currency": "KRW",
                "target_currency": "BTC",
                "timestamp": 1700000000123,
                "id": "123456",
                "asks": [{"price": "50100000", "qty": "0.5"}, {"price": "50200000", "qty": "0.3"}],
                "bids": [{"price": "49900000", "qty": "0.4"}, {"price": "49800000", "qty": "0.6"}],
            },
        }
        result = coinone_message_to_broadcast(data, "KRW-BTC")
        assert result["type"] == "coin_orderbook"
        assert result["market"] == "KRW-BTC"
        assert result["asks"] == [
            {"price": 50100000.0, "size": 0.5},
            {"price": 50200000.0, "size": 0.3},
        ]
        assert result["bids"] == [
            {"price": 49900000.0, "size": 0.4},
            {"price": 49800000.0, "size": 0.6},
        ]
        assert result["total_ask_size"] == 0.8
        assert result["total_bid_size"] == 1.0
        assert result["timestamp"] == 1700000000123

    def test_orderbook_sliced_to_10_levels(self):
        """호가가 10단을 넘으면 10단으로 자른다(업비트/빗썸과 동일 정책)"""
        asks = [{"price": str(50000000 + i), "qty": "0.1"} for i in range(16)]
        bids = [{"price": str(49000000 - i), "qty": "0.1"} for i in range(16)]
        data = {
            "response_type": "DATA",
            "channel": "ORDERBOOK",
            "data": {"asks": asks, "bids": bids},
        }
        result = coinone_message_to_broadcast(data, "KRW-BTC")
        assert len(result["asks"]) == 10
        assert len(result["bids"]) == 10

    def test_non_data_response_ignored(self):
        """response_type != DATA (예: SUBSCRIBED 확인 응답) → None"""
        data = {"response_type": "SUBSCRIBED", "channel": "TICKER", "data": {}}
        assert coinone_message_to_broadcast(data, "KRW-BTC") is None

    def test_unknown_channel_ignored(self):
        """알 수 없는 channel → None (추측으로 스키마를 지어내지 않는다, §178)"""
        data = {"response_type": "DATA", "channel": "TRADE", "data": {}}
        assert coinone_message_to_broadcast(data, "KRW-BTC") is None

    def test_malformed_payload_raises_not_swallowed_here(self):
        """잘못된 price 문자열이면 호출측(루프)의 try/except가 잡는다 — 이 함수 자체는 조용히 삼키지 않는다"""
        data = {
            "response_type": "DATA",
            "channel": "ORDERBOOK",
            "data": {"asks": [{"price": "oops", "qty": "0.1"}], "bids": []},
        }
        with pytest.raises(ValueError):
            coinone_message_to_broadcast(data, "KRW-BTC")


# ══════════════════════════════════════════════════════════════════════════════
# 4. _ensure_upstream exchange 분기
# ══════════════════════════════════════════════════════════════════════════════

class TestEnsureUpstreamCoinoneBranch:

    @pytest.mark.asyncio
    async def test_coinone_exchange_starts_one_shared_loop(self):
        """exchange="coinone" → 종목이 몇 개든 공유 루프 태스크는 «하나»(IP 당 20연결 한도)"""
        manager = CoinRealtimeManager()
        gate = asyncio.Event()

        async def fake_shared():
            await gate.wait()

        with patch.object(manager, "_coinone_shared_loop", side_effect=fake_shared) as mock_loop,              patch.object(manager, "_upbit_ws_loop", new=AsyncMock(return_value=None)) as mock_upbit,              patch.object(manager, "_bithumb_ws_loop", new=AsyncMock(return_value=None)) as mock_bithumb:
            await manager._ensure_upstream("KRW-BTC", "coinone")
            await manager._ensure_upstream("KRW-ETH", "coinone")
            assert list(manager._upstream_tasks) == ["coinone"]
            assert manager._coinone_markets == {"KRW-BTC", "KRW-ETH"}
            gate.set()
            await manager._upstream_tasks["coinone"]
            mock_loop.assert_called_once_with()
            mock_upbit.assert_not_called()
            mock_bithumb.assert_not_called()

    @pytest.mark.asyncio
    async def test_default_exchange_still_upbit(self):
        """기존 동작 보존 — exchange 생략/기타 값은 그대로 업비트"""
        manager = CoinRealtimeManager()
        with patch.object(manager, "_upbit_ws_loop", new=AsyncMock(return_value=None)) as mock_upbit:
            await manager._ensure_upstream("KRW-ETH", "upbit")
            key = "upbit:KRW-ETH"
            await manager._upstream_tasks[key]
            mock_upbit.assert_called_once_with("KRW-ETH")

    @pytest.mark.asyncio
    async def test_bithumb_exchange_still_bithumb(self):
        """기존 동작 보존 — 빗썸 분기가 코인원 추가로 깨지지 않았는지"""
        manager = CoinRealtimeManager()
        with patch.object(manager, "_bithumb_ws_loop", new=AsyncMock(return_value=None)) as mock_bithumb:
            await manager._ensure_upstream("KRW-ETH", "bithumb")
            key = "bithumb:KRW-ETH"
            await manager._upstream_tasks[key]
            mock_bithumb.assert_called_once_with("KRW-ETH")


# ══════════════════════════════════════════════════════════════════════════════
# 5. 메시지 계약이 업비트와 동일한지 (프론트가 그대로 쓸 수 있어야 함)
# ══════════════════════════════════════════════════════════════════════════════

class TestMessageContractParity:

    def test_coinone_ticker_keys_match_upbit_shape(self):
        """coin_ticker 키 집합이 업비트 루프가 만드는 broadcast 키와 같다"""
        data = {
            "response_type": "DATA",
            "channel": "TICKER",
            "data": {"last": 100, "yesterday_last": 90, "high": 110, "low": 90,
                      "target_volume": 1.0, "timestamp": 1},
        }
        result = coinone_message_to_broadcast(data, "KRW-BTC")
        expected_keys = {"type", "market", "price", "change_rate", "volume_24h", "high", "low", "timestamp"}
        assert set(result.keys()) == expected_keys

    def test_coinone_orderbook_keys_match_upbit_shape(self):
        """coin_orderbook 키 집합이 업비트 루프가 만드는 broadcast 키와 같다"""
        data = {
            "response_type": "DATA",
            "channel": "ORDERBOOK",
            "data": {"asks": [{"price": "1", "qty": "1"}], "bids": [{"price": "1", "qty": "1"}], "timestamp": 1},
        }
        result = coinone_message_to_broadcast(data, "KRW-BTC")
        expected_keys = {"type", "market", "total_ask_size", "total_bid_size", "asks", "bids", "timestamp"}
        assert set(result.keys()) == expected_keys
        assert set(result["asks"][0].keys()) == {"price", "size"}
        assert set(result["bids"][0].keys()) == {"price", "size"}


def test_orderbook_ws_descending_asks_are_normalized_to_best_first():
    """코인원 웹소켓은 매도호가를 높은 값부터 보낸다(2026-11-14 실측) — 최우선부터 10단."""
    asks = [{"price": str(92_170_000 - i * 10_000), "qty": "0.1"} for i in range(16)]  # 내림차순
    bids = [{"price": str(91_920_000 - i * 10_000), "qty": "0.1"} for i in range(16)]
    out = coinone_message_to_broadcast(
        {"response_type": "DATA", "channel": "ORDERBOOK",
         "data": {"asks": asks, "bids": list(reversed(bids)), "timestamp": 1}}, "KRW-BTC")
    ask_px = [a["price"] for a in out["asks"]]
    bid_px = [b["price"] for b in out["bids"]]
    assert ask_px[0] == 92_170_000 - 15 * 10_000      # 최우선 매도(가장 낮은 값)
    assert ask_px == sorted(ask_px) and len(ask_px) == 10
    assert bid_px[0] == 91_920_000                    # 최우선 매수(가장 높은 값)
    assert bid_px == sorted(bid_px, reverse=True) and len(bid_px) == 10
