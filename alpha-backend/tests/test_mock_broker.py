"""MockBroker(=PaperBroker) — 프로그램 내장 모의투자 어댑터.

증권사 모의투자 계좌(키움 OCX 등) 신청 없이 프로그램 안에서 체결한다.
시세·호가는 실제 시장 데이터를 쓰고, 주문만 밖으로 나가지 않는다.

★이 파일은 구 구현의 계약을 전부 폐기하고 새로 썼다★
    예전 MockBroker 는 시장을 통째로 지어냈고, 이 테스트 파일(53건)은 그
    지어낸 값들을 그대로 고정하고 있었다. 무엇을 고정하고 있었는지 남겨둔다:

        MOCK_STOCKS = {"005930": {"base": 74800}}     # 갱신 안 되는 하드코딩 시세
        cur_price   = base * (1 + random.uniform(-0.03, 0.03))   # 현재가가 난수
        total_pnl   = stock_value * 0.02              # 언제나 +2% 수익
        pnl_rate    = 2.0
        asks        = base + i*100, qty=random.randint(1000, 30000)  # 가짜 호가창
        cancel_order → 항상 success=True "취소 완료"   # 취소된 적 없음
        modify_order → 항상 success=True "정정 완료"

    고객 화면에는 이것이 삼성전자의 진짜 시세·호가·수익률로 보였다.

지금 계약: 실시세로만 체결·평가하고, 없으면 체결하지 않고 사유를 말한다(§178).
시세는 `paper_market` 픽스처(conftest)가 주입한다 — 테스트가 네트워크를 타지 않는다.
"""

from __future__ import annotations

import asyncio

import pytest

from app.adapters.broker_base import AccountBalance, OrderResult, StockQuote
from app.adapters.mock_broker import MockBroker, PaperBroker, stock_name


def run(coro):
    return asyncio.run(coro)


# ══════════════════════════════════════════════════════════════════════════════
# 1. 초기화·연결
# ══════════════════════════════════════════════════════════════════════════════

class TestInit:
    def test_paper_broker_alias(self):
        assert PaperBroker is MockBroker

    def test_default_is_mock_true(self):
        assert MockBroker().is_mock is True

    def test_starts_disconnected(self):
        assert MockBroker().is_connected() is False

    def test_seed_cash_default(self):
        assert MockBroker().balance == 10_000_000

    def test_seed_cash_override(self):
        assert MockBroker(seed_cash=5_000_000).balance == 5_000_000

    def test_starts_empty(self):
        b = MockBroker()
        assert b.holdings == {}
        assert b.orders == []
        assert b.snapshots == []


class TestConnect:
    def test_connect_needs_no_credentials(self):
        """모의투자는 증권사 계정·API 키가 필요 없다 — 그게 이 기능의 목적이다."""
        b = MockBroker()
        assert run(b.connect()) is True
        assert b.is_connected() is True

    def test_disconnect(self):
        b = MockBroker()
        run(b.connect())
        run(b.disconnect())
        assert b.is_connected() is False


# ══════════════════════════════════════════════════════════════════════════════
# 2. ★핵심★ 실시세 없으면 아무것도 지어내지 않는다
# ══════════════════════════════════════════════════════════════════════════════

class TestNoMarketDataIsHonest:
    def test_buy_is_refused(self, mock_broker, paper_market):
        paper_market["price"] = None
        r = run(mock_broker.buy("005930", 10, 74_800))
        assert r.success is False
        assert "시세" in r.message
        assert mock_broker.balance == 10_000_000

    def test_quote_price_is_zero_not_invented(self, mock_broker, paper_market):
        paper_market["price"] = None
        q = run(mock_broker.get_quote("005930"))
        assert q.price == 0
        assert q.code == "005930"

    def test_orderbook_says_unavailable(self, mock_broker, paper_market):
        paper_market["price"] = None
        ob = run(mock_broker.get_orderbook("005930"))
        assert ob["available"] is False
        assert ob["asks"] == [] and ob["bids"] == []
        assert ob["reason"]

    def test_holding_valuation_is_blank_not_zero_pnl(self, mock_broker, paper_market):
        """보유 중인데 현재가를 못 가져오면 평가를 비운다 — 손익 0 도 거짓말이다."""
        run(mock_broker.buy("005930", 10, 74_800))
        paper_market["price"] = None
        rows = run(mock_broker.get_holdings())
        assert rows[0]["valuation_available"] is False
        assert rows[0]["pnl"] is None
        assert rows[0]["cur_price"] is None

    def test_summary_flags_partial(self, mock_broker, paper_market):
        run(mock_broker.buy("005930", 10, 74_800))
        paper_market["price"] = None
        v = run(mock_broker.get_account_summary())
        assert v["partial"] is True
        assert v["notice"]


# ══════════════════════════════════════════════════════════════════════════════
# 3. 매수·매도 (실시세 기준)
# ══════════════════════════════════════════════════════════════════════════════

class TestBuy:
    def test_fills_at_market_price(self, mock_broker, paper_market):
        paper_market["price"] = 70_000
        r = run(mock_broker.buy("005930", 10, 74_800))
        assert r.success is True
        assert r.filled_price == 70_000, "주문가가 아니라 시장가로 체결돼야 한다"

    def test_limit_not_reached_is_not_filled(self, mock_broker, paper_market):
        paper_market["price"] = 80_000
        r = run(mock_broker.buy("005930", 10, 74_800))
        assert r.success is False
        assert r.filled_qty == 0

    def test_market_order_always_fills_when_price_exists(self, mock_broker, paper_market):
        paper_market["price"] = 80_000
        r = run(mock_broker.buy("005930", 10, 0, order_type="시장가"))
        assert r.success is True
        assert r.filled_price == 80_000

    def test_insufficient_cash_partial_fill(self, mock_broker, paper_market):
        mock_broker.account.cash = 150_000
        paper_market["price"] = 70_000
        r = run(mock_broker.buy("005930", 10, 70_000))
        assert r.filled_qty == 2
        assert mock_broker.balance >= 0

    def test_walks_real_orderbook(self, mock_broker, paper_market):
        paper_market["asks"] = ((70_000, 5), (70_100, 10))
        r = run(mock_broker.buy("005930", 12, 0, order_type="시장가"))
        assert r.filled_qty == 12
        assert r.filled_price > 70_000, "호가를 거슬러 올라간 만큼 평균단가가 나빠야 한다"

    def test_order_is_logged_with_fill_model(self, mock_broker, paper_market):
        run(mock_broker.buy("005930", 1, 74_800))
        assert mock_broker.orders[-1]["fill_model"] == "last_price"

    def test_order_no_prefix(self, mock_broker, paper_market):
        r = run(mock_broker.buy("005930", 1, 74_800))
        assert r.order_no.startswith("P")


class TestSell:
    def _held(self, broker, paper_market, qty=10, price=70_000):
        paper_market["price"] = price
        run(broker.buy("005930", qty, price))
        return broker

    def test_sell_reduces_holding(self, mock_broker, paper_market):
        self._held(mock_broker, paper_market)
        paper_market["price"] = 75_000
        r = run(mock_broker.sell("005930", 4, 70_000))
        assert r.success is True
        assert mock_broker.holdings["005930"]["qty"] == 6

    def test_full_sell_removes_holding(self, mock_broker, paper_market):
        self._held(mock_broker, paper_market)
        paper_market["price"] = 75_000
        run(mock_broker.sell("005930", 10, 70_000))
        assert "005930" not in mock_broker.holdings

    def test_sell_more_than_held_fills_what_is_held(self, mock_broker, paper_market):
        """보유를 넘긴 매도는 있는 만큼 체결된다(전량 실패 아님).

        지켜야 할 것은 그대로다 — 보유가 음수로 내려가면 현물 계좌가 없는
        물건을 판 것이다. `test_cannot_sell_unheld` 가 0 인 경우를 맡는다.
        """
        self._held(mock_broker, paper_market, qty=5)
        r = run(mock_broker.sell("005930", 10, 70_000))
        assert r.success is True
        assert r.filled_qty == 5
        assert "보유 범위에서 5주만" in r.message

    def test_cannot_sell_unheld(self, mock_broker, paper_market):
        r = run(mock_broker.sell("000660", 1, 70_000))
        assert r.success is False

    def test_realized_loss_is_recorded_as_loss(self, mock_broker, paper_market):
        """§178: 손실을 감추지 않는다."""
        self._held(mock_broker, paper_market, price=70_000)
        paper_market["price"] = 60_000
        run(mock_broker.sell("005930", 10, 0, order_type="시장가"))
        assert mock_broker.account.realized_pnl < 0


# ══════════════════════════════════════════════════════════════════════════════
# 4. 평가 — '언제나 +2%' 재발 방지
# ══════════════════════════════════════════════════════════════════════════════

class TestValuation:
    def test_balance_shape(self, mock_broker, paper_market):
        b = run(mock_broker.get_balance())
        assert isinstance(b, AccountBalance)
        assert b.available_cash == 10_000_000

    def test_pnl_tracks_price(self, mock_broker, paper_market):
        paper_market["price"] = 70_000
        run(mock_broker.buy("005930", 10, 70_000))

        paper_market["price"] = 77_000
        up = run(mock_broker.get_balance())
        paper_market["price"] = 63_000
        down = run(mock_broker.get_balance())

        assert up.total_pnl > 0
        assert down.total_pnl < 0
        assert up.pnl_rate != 2.0 and down.pnl_rate != 2.0

    def test_holdings_include_name(self, mock_broker, paper_market):
        paper_market["price"] = 70_000
        run(mock_broker.buy("005930", 1, 70_000))
        assert run(mock_broker.get_holdings())[0]["name"] == "삼성전자"

    def test_unknown_code_keeps_code_as_name(self):
        assert stock_name("999999") == "999999"


# ══════════════════════════════════════════════════════════════════════════════
# 4-b. 시세 필드 — 구 구현의 필드를 전부 유지하되 값은 실데이터
# ══════════════════════════════════════════════════════════════════════════════

class TestQuoteFields:
    def test_all_legacy_fields_still_present(self, mock_broker, paper_market):
        """★기능 유지★ change_rate·volume·시고저 필드를 없애지 않았다."""
        paper_market.update({
            "price": 74_800, "change_pct": 1.5, "volume": 12_345_678,
            "open": 73_900, "high": 75_000, "low": 73_500, "prev_close": 73_700,
        })
        q = run(mock_broker.get_quote("005930"))
        assert q.change_rate == 1.5
        assert q.volume == 12_345_678
        assert q.open_price == 73_900
        assert q.high == 75_000
        assert q.low == 73_500
        assert q.change == pytest.approx(74_800 - 73_700)

    def test_unknown_fields_are_zero_not_invented(self, mock_broker, paper_market):
        """실시간 체결가만 있는 경우 — 등락률을 지어내지 않는다."""
        q = run(mock_broker.get_quote("005930"))
        assert q.price == 74_800
        assert q.change_rate == 0.0
        assert q.volume == 0

    def test_detail_distinguishes_unknown_from_zero(self, mock_broker, paper_market):
        """★핵심★ '거래량 0' 과 '거래량 모름' 은 다르다."""
        d = run(mock_broker.get_quote_detail("005930"))
        assert d["available"] is True
        assert d["volume"] is None, "모르는 값은 None 이어야 화면이 구분할 수 있다"
        assert d["change_rate"] is None

    def test_detail_reports_unavailable(self, mock_broker, paper_market):
        paper_market["price"] = None
        d = run(mock_broker.get_quote_detail("005930"))
        assert d["available"] is False
        assert d["reason"]

    def test_detail_carries_source_and_delay(self, mock_broker, paper_market):
        paper_market["delayed"] = True
        d = run(mock_broker.get_quote_detail("005930"))
        assert d["delayed"] is True
        assert d["source"] == "test_stub"


# ══════════════════════════════════════════════════════════════════════════════
# 5. 정정·취소 — 성공한 척하지 않는다
# ══════════════════════════════════════════════════════════════════════════════

class TestModifyCancel:
    def test_modify_is_refused_with_reason(self, mock_broker):
        r = run(mock_broker.modify_order("P1", 1, 100))
        assert r.success is False
        assert r.message

    def test_cancel_filled_order_refused(self, mock_broker, paper_market):
        order_no = run(mock_broker.buy("005930", 1, 74_800)).order_no
        r = run(mock_broker.cancel_order(order_no))
        assert r.success is False
        assert "체결" in r.message

    def test_cancel_unknown_order_refused(self, mock_broker):
        r = run(mock_broker.cancel_order("P00000000"))
        assert r.success is False


# ══════════════════════════════════════════════════════════════════════════════
# 6. 잔고 시계열·영속화
# ══════════════════════════════════════════════════════════════════════════════

class TestSnapshots:
    def test_snapshot_after_trade(self, mock_broker, paper_market):
        run(mock_broker.buy("005930", 1, 74_800))
        assert len(mock_broker.snapshots) == 1
        assert mock_broker.snapshots[0]["total_asset"] > 0

    def test_snapshot_marks_partial_valuation(self, mock_broker, paper_market):
        """평가 못 한 종목이 있었으면 그 사실이 시계열에 남는다."""
        run(mock_broker.buy("005930", 1, 74_800))
        paper_market["price"] = None
        run(mock_broker.buy("005930", 1, 74_800))  # 체결 안 됨 → 스냅샷도 안 쌓임
        assert all("partial" in s for s in mock_broker.snapshots)

    def test_snapshot_cap(self, mock_broker, paper_market):
        from app.adapters.mock_broker import MAX_SNAPSHOTS

        mock_broker.snapshots = [{"ts": "x"}] * MAX_SNAPSHOTS
        run(mock_broker.buy("005930", 1, 74_800))
        assert len(mock_broker.snapshots) == MAX_SNAPSHOTS


class TestPersistence:
    def test_roundtrip(self, mock_broker, paper_market):
        paper_market["price"] = 70_000
        run(mock_broker.buy("005930", 10, 70_000))

        restored = MockBroker()
        restored.load_state(mock_broker.dump_state())
        assert restored.balance == mock_broker.balance
        assert restored.holdings["005930"]["qty"] == 10
        assert len(restored.orders) == len(mock_broker.orders)

    @pytest.mark.parametrize("bad", [None, {}, "x", 5])
    def test_broken_state_is_ignored(self, bad):
        b = MockBroker()
        b.load_state(bad)
        assert b.balance == 10_000_000

    def test_legacy_state_does_not_crash(self):
        """구 형식(balance/holdings 최상위)이 남아 있어도 죽지 않는다."""
        b = MockBroker()
        b.load_state({"balance": 5_000, "holdings": {"005930": {"qty": 1, "avg_price": 100}}})
        assert b.balance == 10_000_000  # 구 형식은 무시하고 초기값 유지


# ══════════════════════════════════════════════════════════════════════════════
# 7. 반환 타입
# ══════════════════════════════════════════════════════════════════════════════

class TestReturnTypes:
    def test_buy_returns_order_result(self, mock_broker, paper_market):
        assert isinstance(run(mock_broker.buy("005930", 1, 74_800)), OrderResult)

    def test_quote_returns_stock_quote(self, mock_broker, paper_market):
        assert isinstance(run(mock_broker.get_quote("005930")), StockQuote)

    def test_holdings_returns_list(self, mock_broker, paper_market):
        assert isinstance(run(mock_broker.get_holdings()), list)
