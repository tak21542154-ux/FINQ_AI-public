"""가상 체결 엔진 검증 — 프로그램 내장 모의투자.

증권사 모의투자 계좌(키움 OCX 등) 없이 프로그램 안에서 체결을 계산한다.
시세·호가는 **실제 시장 데이터**를 쓰고 주문만 밖으로 나가지 않는다.

★이 테스트가 지키는 선(§178)★
    · 실시세가 없으면 체결을 만들지 않는다 — 구 MockBroker 는 하드코딩
      기준가 ± random.uniform 으로 체결가를 지어냈고, 고객 눈에는 그게 진짜
      시세로 보였다.
    · 호가가 없으면 "호가 미연동, 현재가 기준" 이라고 결과에 남긴다.
      난수 잔량으로 호가창을 만들어 채우지 않는다.
"""

import pytest

from app.engine.paper_fill import (
    BookLevel,
    FillModel,
    FillStatus,
    MarketSnapshot,
    round_to_tick,
    simulate_fill,
    tick_size,
)


def _snap(last=10_000, bids=(), asks=(), source="kis_ws", delayed=False):
    return MarketSnapshot(
        code="005930", last_price=last, bids=tuple(bids), asks=tuple(asks),
        source=source, ts=0.0, delayed=delayed,
    )


def _book(*pairs):
    return tuple(BookLevel(price=p, qty=q) for p, q in pairs)


# ═══════════════════════════════════════════════════════════════════════════
# ★핵심★ 실데이터 없으면 체결하지 않는다
# ═══════════════════════════════════════════════════════════════════════════

class TestNoMarketDataNeverFills:
    def test_none_snapshot_does_not_fill(self):
        r = simulate_fill("buy", 10, None, order_type="시장가")
        assert r.status is FillStatus.NO_MARKET_DATA
        assert r.filled_qty == 0
        assert r.ok is False
        assert r.avg_price == 0.0

    def test_reason_is_shown_to_user(self):
        r = simulate_fill("buy", 10, None, order_type="시장가")
        assert "시세" in r.reason  # 사유를 감추지 않는다

    @pytest.mark.parametrize("bad", [0, -1, 0.0])
    def test_nonpositive_price_does_not_fill(self, bad):
        r = simulate_fill("buy", 10, _snap(last=bad), order_type="시장가")
        assert r.status is FillStatus.NO_MARKET_DATA

    def test_no_data_keeps_full_quantity_pending(self):
        r = simulate_fill("sell", 7, None, order_type="시장가")
        assert r.remaining_qty == 7


# ═══════════════════════════════════════════════════════════════════════════
# 호가창 기반 체결
# ═══════════════════════════════════════════════════════════════════════════

class TestOrderBookFill:
    def test_market_buy_walks_asks_in_order(self):
        snap = _snap(asks=_book((10_000, 5), (10_050, 10)))
        r = simulate_fill("buy", 12, snap, order_type="시장가")
        assert r.status is FillStatus.FILLED
        assert [(f.price, f.qty) for f in r.fills] == [(10_000, 5), (10_050, 7)]
        assert r.model is FillModel.ORDER_BOOK

    def test_average_price_reflects_slippage(self):
        """★핵심★ 호가를 먹고 올라간 만큼 평균단가가 나빠져야 한다."""
        snap = _snap(asks=_book((10_000, 5), (10_050, 10)))
        r = simulate_fill("buy", 12, snap, order_type="시장가")
        expected = (10_000 * 5 + 10_050 * 7) / 12
        assert r.avg_price == pytest.approx(round(expected, 2))
        assert r.avg_price > 10_000, "슬리피지가 반영되지 않았다"

    def test_market_sell_walks_bids_from_best(self):
        snap = _snap(bids=_book((9_950, 4), (9_900, 20)))
        r = simulate_fill("sell", 10, snap, order_type="시장가")
        assert [(f.price, f.qty) for f in r.fills] == [(9_950, 4), (9_900, 6)]

    def test_partial_fill_when_depth_exhausted(self):
        snap = _snap(asks=_book((10_000, 3),))
        r = simulate_fill("buy", 10, snap, order_type="시장가")
        assert r.status is FillStatus.PARTIAL
        assert r.filled_qty == 3
        assert r.remaining_qty == 7
        assert "부족" in r.reason

    def test_limit_buy_stops_above_limit(self):
        """지정가 위의 호가는 먹지 않는다."""
        snap = _snap(asks=_book((10_000, 5), (10_500, 100)))
        r = simulate_fill("buy", 50, snap, order_type="지정가", limit_price=10_000)
        assert r.filled_qty == 5
        assert r.status is FillStatus.PARTIAL

    def test_limit_buy_below_market_is_pending(self):
        snap = _snap(asks=_book((10_000, 100),))
        r = simulate_fill("buy", 10, snap, order_type="지정가", limit_price=9_000)
        assert r.status is FillStatus.PENDING
        assert r.filled_qty == 0

    def test_limit_sell_above_market_is_pending(self):
        snap = _snap(bids=_book((9_900, 100),))
        r = simulate_fill("sell", 10, snap, order_type="지정가", limit_price=10_500)
        assert r.status is FillStatus.PENDING

    def test_limit_sell_at_or_below_best_bid_fills(self):
        snap = _snap(bids=_book((9_900, 100),))
        r = simulate_fill("sell", 10, snap, order_type="지정가", limit_price=9_800)
        assert r.status is FillStatus.FILLED
        assert r.fills[0].price == 9_900, "지정가보다 유리한 호가에 체결돼야 한다"

    def test_empty_opposite_side_is_pending_not_invented(self):
        """매도호가가 비면 매수 체결을 지어내지 않는다."""
        snap = _snap(bids=_book((9_900, 10),), asks=())
        r = simulate_fill("buy", 10, snap, order_type="시장가")
        assert r.status is FillStatus.PENDING
        assert r.filled_qty == 0

    def test_participation_cap_limits_per_level(self):
        snap = _snap(asks=_book((10_000, 100),))
        r = simulate_fill("buy", 100, snap, order_type="시장가", participation=0.5)
        assert r.filled_qty == 50


# ═══════════════════════════════════════════════════════════════════════════
# 호가 미연동 — 현재가 단일가 모델 (그 사실을 숨기지 않는다)
# ═══════════════════════════════════════════════════════════════════════════

class TestLastPriceFill:
    def test_market_order_fills_at_last_price(self):
        r = simulate_fill("buy", 10, _snap(last=10_000), order_type="시장가")
        assert r.status is FillStatus.FILLED
        assert r.avg_price == 10_000
        assert r.model is FillModel.LAST_PRICE

    def test_model_is_disclosed(self):
        """★핵심★ 호가 없이 체결했다는 사실이 결과에 남아야 화면이 표기할 수 있다."""
        r = simulate_fill("sell", 1, _snap(last=10_000), order_type="시장가")
        assert r.model is FillModel.LAST_PRICE
        assert r.price_source == "kis_ws"

    def test_delayed_source_is_flagged(self):
        r = simulate_fill(
            "buy", 1, _snap(last=10_000, source="fdr_daily", delayed=True),
            order_type="시장가",
        )
        assert r.delayed is True
        assert r.price_source == "fdr_daily"

    def test_limit_buy_not_reached_is_pending(self):
        r = simulate_fill("buy", 10, _snap(last=10_000), order_type="지정가", limit_price=9_000)
        assert r.status is FillStatus.PENDING

    def test_limit_buy_reached_fills_at_market(self):
        r = simulate_fill("buy", 10, _snap(last=9_500), order_type="지정가", limit_price=10_000)
        assert r.status is FillStatus.FILLED
        assert r.avg_price == 9_500

    def test_limit_sell_reached_fills(self):
        r = simulate_fill("sell", 10, _snap(last=10_500), order_type="지정가", limit_price=10_000)
        assert r.status is FillStatus.FILLED
        assert r.avg_price == 10_500


# ═══════════════════════════════════════════════════════════════════════════
# 비용 — 수수료·세금
# ═══════════════════════════════════════════════════════════════════════════

class TestCosts:
    def test_buy_pays_commission_only(self):
        r = simulate_fill("buy", 10, _snap(last=10_000), order_type="시장가",
                          commission_rate=0.00015)
        assert r.gross_amount == 100_000
        assert r.commission == 15
        assert r.tax == 0, "매수에는 증권거래세가 없다"
        assert r.net_amount == 100_015, "매수는 대금+수수료가 빠져나간다"

    def test_sell_pays_commission_and_tax(self):
        r = simulate_fill("sell", 10, _snap(last=10_000), order_type="시장가",
                          commission_rate=0.00015, sell_tax_rate=0.0015)
        assert r.gross_amount == 100_000
        assert r.commission == 15
        assert r.tax == 150
        assert r.net_amount == 100_000 - 15 - 150

    def test_zero_rates_produce_zero_costs(self):
        r = simulate_fill("buy", 10, _snap(last=10_000), order_type="시장가",
                          commission_rate=0.0)
        assert r.commission == 0
        assert r.net_amount == 100_000

    def test_costs_use_actual_filled_amount_not_requested(self):
        """부분체결이면 비용도 체결분에만 붙어야 한다."""
        snap = _snap(asks=_book((10_000, 3),))
        r = simulate_fill("buy", 10, snap, order_type="시장가", commission_rate=0.001)
        assert r.gross_amount == 30_000
        assert r.commission == 30


# ═══════════════════════════════════════════════════════════════════════════
# 호가단위 (KRX 2023-01 개편 기준)
# ═══════════════════════════════════════════════════════════════════════════

class TestTickSize:
    @pytest.mark.parametrize(
        "price,expected",
        [(1_500, 1), (3_000, 5), (10_000, 10), (30_000, 50),
         (100_000, 100), (300_000, 500), (900_000, 1_000)],
    )
    def test_tick_table(self, price, expected):
        assert tick_size(price) == expected

    def test_boundary_uses_upper_band(self):
        assert tick_size(1_999) == 1
        assert tick_size(2_000) == 5

    def test_buy_limit_rounds_down(self):
        """매수는 내림 — 의도보다 비싸게 사지 않도록."""
        assert round_to_tick(10_007, "buy") == 10_000

    def test_sell_limit_rounds_up(self):
        assert round_to_tick(10_003, "sell") == 10_010

    def test_order_applies_tick_rounding(self):
        r = simulate_fill("buy", 1, _snap(last=10_005), order_type="지정가",
                          limit_price=10_007)
        # 10_007 → 10_000 으로 내림 → 시장가 10_005 는 지정가보다 높아 미체결
        assert r.status is FillStatus.PENDING


# ═══════════════════════════════════════════════════════════════════════════
# 입력 검증
# ═══════════════════════════════════════════════════════════════════════════

class TestValidation:
    @pytest.mark.parametrize("qty", [0, -5])
    def test_nonpositive_quantity_rejected(self, qty):
        r = simulate_fill("buy", qty, _snap(), order_type="시장가")
        assert r.status is FillStatus.REJECTED

    def test_unknown_side_rejected(self):
        r = simulate_fill("hold", 1, _snap(), order_type="시장가")
        assert r.status is FillStatus.REJECTED

    def test_limit_order_requires_price(self):
        r = simulate_fill("buy", 1, _snap(), order_type="지정가", limit_price=None)
        assert r.status is FillStatus.REJECTED
        assert "가격" in r.reason

    def test_validation_runs_before_market_data(self):
        """수량 오류는 시세 유무와 무관하게 거절 — 사유가 뒤바뀌면 안 된다."""
        r = simulate_fill("buy", 0, None, order_type="시장가")
        assert r.status is FillStatus.REJECTED
