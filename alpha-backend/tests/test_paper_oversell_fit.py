"""보유를 넘긴 매도는 **있는 만큼** 팔린다 — 통째로 거절하지 않는다.

★고쳐진 것★
같은 계좌가 방향에 따라 다르게 굴었다.

  · 매수가 예수금을 넘으면 → `_fit_to_cash` 가 살 수 있는 만큼 줄여 체결
  · 숏 진입이 증거금을 넘으면 → `b2de4350` 로 같아짐
  · 대기 지정가 매도는 → `match_pending` 이 "그 사이 보유 수량이 줄었을 수
    있다 — 있는 만큼만" 으로 이미 줄여 체결
  · **손으로 넣는 매도만** → 한 톨 넘겨도 전량 거절

실측(수정 전, 코인 현물 · 0.03 BTC 보유):
  시장가 0.05 매도 → 거절 "보유 수량이 부족합니다 (보유 0.03주)"
  지정가 0.05 매도 → 거절 (대기 목록에도 안 남음)

코인 보유는 수수료·분할체결 때문에 0.03 이 아니라 0.0299xx 로 끝나는 일이
흔하다. 화면에 최대수량 버튼이 없어, 고객은 소수 8자리를 손으로 맞출 때까지
계속 거절당했다 — 그 사이 팔려던 가격은 지나간다.
('보유 0.03주' 도 틀렸다. 코인은 '개' 다.)

★이 파일이 고정하는 것★
줄여서 파는 것 자체가 아니라 **고객이 팔려던 것을 팔 수 있는가**, 그리고
그 과정에서 **없는 물건을 팔지 않는가(보유 음수 금지)** 다.
"""

import pytest

from app.engine.paper_account import PaperAccount
from app.engine.paper_fill import MarketSnapshot, no_tick, round_to_tick


def _snap(code: str, price: float) -> MarketSnapshot:
    return MarketSnapshot(code=code, last_price=price, source="test")


def _coin(cash: float = 10_000_000.0) -> PaperAccount:
    """업비트 원화마켓과 같은 설정(소수 수량 · 최소 5,000원)."""
    a = PaperAccount(cash=cash, seed_cash=cash)
    a.integer_qty = False
    a.min_order_amount = 5_000.0
    a.tick_rule = no_tick
    a.commission_rate = 0.0005
    a.currency = "KRW"
    return a


def _kr(cash: float = 10_000_000.0) -> PaperAccount:
    a = PaperAccount(cash=cash, seed_cash=cash)
    a.integer_qty = True
    a.tick_rule = round_to_tick
    a.sell_tax_rate = 0.0018
    a.currency = "KRW"
    return a


class TestMarketSell:
    def test_coin_oversell_fills_holding(self):
        a = _coin()
        a.place_order("KRW-BTC", "buy", 0.03, _snap("KRW-BTC", 100_000_000), order_type="시장가")
        r = a.place_order("KRW-BTC", "sell", 0.05, _snap("KRW-BTC", 100_000_000), order_type="시장가")
        assert r["ok"] is True
        assert r["filled_qty"] == pytest.approx(0.03)
        assert r["requested_qty"] == pytest.approx(0.05)
        assert r["status"] == "partial"
        assert "0.03개만 주문했습니다" in r["reason"]

    def test_holding_never_goes_negative(self):
        """현물에서 보유가 음수가 되면 없는 물건을 판 것이다."""
        a = _coin()
        a.place_order("KRW-BTC", "buy", 0.03, _snap("KRW-BTC", 100_000_000), order_type="시장가")
        a.place_order("KRW-BTC", "sell", 0.05, _snap("KRW-BTC", 100_000_000), order_type="시장가")
        h = a.holdings.get("KRW-BTC")
        assert h is None or h.qty >= 0

    def test_kr_stock_oversell_uses_share_unit(self):
        a = _kr()
        a.place_order("005930", "buy", 3, _snap("005930", 70_000), order_type="시장가")
        r = a.place_order("005930", "sell", 5, _snap("005930", 70_000), order_type="시장가")
        assert r["ok"] is True
        assert r["filled_qty"] == 3
        assert "3주만 주문했습니다" in r["reason"]

    def test_nothing_held_is_still_rejected(self):
        """줄일 것이 0 이면 거절이다 — 0 을 체결시켜 '주문했는데 아무 일도
        없는' 상태를 만들지 않는다."""
        a = _kr()
        r = a.place_order("005930", "sell", 5, _snap("005930", 70_000), order_type="시장가")
        assert r["ok"] is False
        assert "보유 수량이 부족" in r["reason"]

    def test_reject_message_uses_coin_unit(self):
        """★'보유 0개' 다★ 코인 계좌가 '주' 로 말하면 화면이 거짓을 말한다."""
        a = _coin()
        r = a.place_order("KRW-BTC", "sell", 0.05, _snap("KRW-BTC", 100_000_000), order_type="시장가")
        assert "주)" not in r["reason"] and "주." not in r["reason"]
        assert "0개" in r["reason"]


class TestPendingSellReserves:
    def test_reserved_pending_sell_is_deducted(self):
        """대기 매도가 잡아둔 수량은 팔 수 있는 양에서 빠진다."""
        a = _kr()
        a.place_order("005930", "buy", 3, _snap("005930", 70_000), order_type="시장가")
        a.place_order("005930", "sell", 2, _snap("005930", 70_000),
                      order_type="지정가", limit_price=99_000, allow_resting=True)
        r = a.place_order("005930", "sell", 3, _snap("005930", 70_000), order_type="시장가")
        assert r["ok"] is True
        assert r["filled_qty"] == 1
        assert "1주만 주문했습니다" in r["reason"]


class TestLimitSell:
    def test_resting_sell_is_reduced_not_dropped(self):
        """대기로 갈 지정가 매도도 줄여서 걸어둔다.

        ★여기가 특히 아팠다★ 장 마감 뒤에는 **모든** 지정가가 이 길로 온다.
        """
        a = _coin()
        a.place_order("KRW-BTC", "buy", 0.03, _snap("KRW-BTC", 100_000_000), order_type="시장가")
        r = a.place_order("KRW-BTC", "sell", 0.05, _snap("KRW-BTC", 100_000_000),
                          order_type="지정가", limit_price=110_000_000, allow_resting=True)
        assert r["ok"] is True
        assert r["status"] == "pending"
        assert r["requested_qty"] == pytest.approx(0.05)
        assert [o["qty"] for o in a.pending_orders] == [pytest.approx(0.03)]
        assert "0.03개만 주문했습니다" in r["reason"]
        # 예약 사유도 함께 남는다 — 무엇이 깎였는지와 왜 대기인지 둘 다 필요하다.
        assert "미체결 대기" in r["reason"]

    def test_reduced_below_min_order_amount_is_rejected(self):
        """줄인 결과가 최소 주문금액에 못 미치면 사유를 그 사실대로 적는다."""
        a = _coin()
        a.place_order("KRW-BTC", "buy", 0.0001, _snap("KRW-BTC", 100_000_000), order_type="시장가")
        a.place_order("KRW-BTC", "sell", 0.000095, _snap("KRW-BTC", 100_000_000),
                      order_type="지정가", limit_price=110_000_000, allow_resting=True)
        r = a.place_order("KRW-BTC", "sell", 0.0001, _snap("KRW-BTC", 100_000_000), order_type="시장가")
        assert r["ok"] is False
        assert "최소 주문금액" in r["reason"]
        assert r["requested_qty"] == pytest.approx(0.0001)


class TestShortSupportedUnchanged:
    """★선물(숏 지원)은 건드리지 않았다★ 롱 보유를 넘긴 매도는 포지션이
    뒤집히므로 여전히 거절이다 — 진입가·증거금이 다른 두 포지션을 한 행에
    담을 수 없다."""

    def _futures(self) -> PaperAccount:
        a = PaperAccount(cash=7_000.0, seed_cash=7_000.0)
        a.integer_qty = False
        a.short_supported = True
        a.leverage = 3.0
        a.currency = "USD"
        a.amount_decimals = 2
        a.min_order_amount = 5.0
        a.tick_rule = no_tick
        return a

    def test_long_oversell_still_rejected(self):
        a = self._futures()
        a.place_order("ETH/USDT", "buy", 1, _snap("ETH/USDT", 3_000), order_type="시장가")
        r = a.place_order("ETH/USDT", "sell", 2, _snap("ETH/USDT", 3_000), order_type="시장가")
        assert r["ok"] is False
        assert "뒤집힙니다" in r["reason"]

    def test_short_entry_without_holding_still_works(self):
        """보유 없는 매도는 숏 진입이다 — 축소 로직이 이 길을 막으면 안 된다."""
        a = self._futures()
        r = a.place_order("ETH/USDT", "sell", 1, _snap("ETH/USDT", 3_000), order_type="시장가")
        assert r["ok"] is True
        assert a.holdings["ETH/USDT"].qty == pytest.approx(-1.0)
