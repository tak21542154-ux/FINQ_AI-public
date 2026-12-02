"""코인 모의투자 — 같은 체결 엔진, 다른 자산군 규칙.

★고친 문제 (구 코인 모의는 껍데기였다)★
    `SpotCCXTAdapter._mock` 은 시장을 통째로 지어냈다.

        MOCK_TICKER  = {"BTC/USDT": {"last": 67_500.0, ...}}   # 갱신 안 되는 3종목
        MOCK_BALANCE = {"USDT": {"free": 10_000.0}, ...}       # 항상 같은 값
        asks = [[price + i*0.5, 0.1 + i*0.01] ...]             # 기계적 가짜 호가
        create_order → {"status": "closed", "filled": amount}  # 무조건 전량 체결

    ①가격이 실제와 무관하고 ②아무리 사고팔아도 잔고가 변하지 않으며
    ③잔고를 넘겨도 전량 체결됐다. 매매 연습이 전혀 되지 않았다.

    지금은 업비트 **공개 REST**(인증 불필요)로 실시세·실호가를 받고,
    주식과 **같은 체결 엔진**을 쓴다 — 호가 소진·부분체결·미체결·잔고 제약 동일.

★자산군별로 다른 것★
    · 수수료 0.05% (업비트 원화마켓) — 주식은 0.015%
    · **증권거래세 없음** — 주식 기본값 0.15% 를 쓰면 손익이 크게 틀어진다
    · 호가단위 임의 반올림 금지 — 거래소마다 규칙이 달라 `no_tick`
    · **소수 수량** 허용 (0.001 BTC)
"""

import pytest

from app.engine.paper_account import PaperAccount
from app.engine.paper_fill import (
    BookLevel,
    FillStatus,
    MarketSnapshot,
    no_tick,
    round_to_tick,
    simulate_fill,
)
from app.services.paper_trading_service import MARKETS, market_config


def _snap(last=89_000_000.0, asks=(), bids=()):
    return MarketSnapshot(
        code="KRW-BTC", last_price=last,
        asks=tuple(BookLevel(price=p, qty=q) for p, q in asks),
        bids=tuple(BookLevel(price=p, qty=q) for p, q in bids),
        source="upbit_public",
    )


def _crypto_acct(cash=10_000_000.0):
    """코인 계좌 — 자산군 설정을 **빠짐없이** 적용한다.

    설정 키를 손으로 옮겨 적으면 새 규칙(min_order_amount 등)이 추가될 때
    테스트만 옛 규칙으로 돌아 실제 동작과 어긋난다.
    """
    cfg = market_config("crypto")
    acc = PaperAccount(cash=cash, seed_cash=cash)
    acc.commission_rate = cfg["commission_rate"]
    acc.sell_tax_rate = cfg["sell_tax_rate"]
    acc.tick_rule = cfg["tick_rule"]
    acc.integer_qty = cfg["integer_qty"]
    acc.min_order_amount = cfg["min_order_amount"]
    return acc


# ── 자산군 설정 ────────────────────────────────────────────────────────────

class TestMarketConfig:
    def test_crypto_has_no_sell_tax(self):
        """★핵심★ 코인에는 증권거래세가 없다 — 주식 0.15% 를 쓰면 손익이 틀어진다."""
        assert market_config("crypto")["sell_tax_rate"] == 0.0
        assert market_config("kr_stock")["sell_tax_rate"] > 0

    def test_crypto_allows_fractional_qty(self):
        assert market_config("crypto")["integer_qty"] is False
        assert market_config("kr_stock")["integer_qty"] is True

    def test_crypto_does_not_round_price(self):
        """거래소마다 호가단위가 달라 임의 반올림하면 주문가가 바뀐다."""
        assert market_config("crypto")["tick_rule"] is no_tick
        assert market_config("kr_stock")["tick_rule"] is round_to_tick

    def test_unknown_market_raises(self):
        """★조용히 주식 규칙으로 떨어지면 수수료·세금이 거짓이 된다.★"""
        with pytest.raises(ValueError):
            market_config("nasdaq")

    def test_all_five_markets_registered(self):
        """모의투자는 실거래와 **같은 5자산군**을 지원해야 한다.

        체험 고객이 만져보지 못한 자산군은 실전 전환 판단 근거가 되지 못한다.
        (2026-08-23 이전에는 국내주식·코인원화 둘뿐이라 5개 중 3개를 못 써 봤다.)
        """
        assert set(MARKETS) == {"kr_stock", "crypto", "us_stock", "spot", "futures"}

    def test_every_market_has_required_keys(self):
        """설정이 빠지면 load_account 가 KeyError 로 터지거나 기본값으로 조용히 샌다."""
        required = {"label", "commission_rate", "sell_tax_rate", "tick_rule",
                    "seed_cash", "integer_qty", "min_order_amount", "amount_decimals"}
        for name, cfg in MARKETS.items():
            missing = required - set(cfg)
            assert not missing, f"{name} 설정 누락: {sorted(missing)}"

    def test_usd_markets_round_to_cents(self):
        """★달러 계좌는 반드시 2자리★ 0 이면 $0.35 수수료가 정수 반올림으로 사라져
        비용이 아예 안 빠진다(2026-08-23 실제 발생)."""
        for name, cfg in MARKETS.items():
            if cfg.get("currency") == "USD":
                assert cfg["amount_decimals"] == 2, f"{name} 은 센트 단위여야 한다"
            else:
                assert cfg["amount_decimals"] == 0, f"{name} 은 원화라 1원 단위여야 한다"


# ── 소수 수량 ──────────────────────────────────────────────────────────────

class TestFractionalQuantity:
    def test_engine_accepts_fractional(self):
        """예전에는 `isinstance(qty, int)` 라 코인을 아예 처리하지 못했다."""
        r = simulate_fill("buy", 0.001, _snap(), order_type="시장가", tick_rule=no_tick)
        assert r.status is FillStatus.FILLED
        assert r.filled_qty == pytest.approx(0.001)

    def test_walks_orderbook_with_fractional_levels(self):
        snap = _snap(asks=((89_000_000, 0.0005), (89_100_000, 0.01)))
        r = simulate_fill("buy", 0.001, snap, order_type="시장가", tick_rule=no_tick)
        assert r.filled_qty == pytest.approx(0.001)
        assert r.avg_price > 89_000_000, "호가를 거슬러 올라간 만큼 평균단가가 나빠야 한다"

    def test_partial_when_depth_short(self):
        snap = _snap(asks=((89_000_000, 0.0003),))
        r = simulate_fill("buy", 0.001, snap, order_type="시장가", tick_rule=no_tick)
        assert r.status is FillStatus.PARTIAL
        assert r.filled_qty == pytest.approx(0.0003)

    @pytest.mark.parametrize("bad", [0, -0.5, True])
    def test_nonpositive_rejected(self, bad):
        r = simulate_fill("buy", bad, _snap(), order_type="시장가")
        assert r.status is FillStatus.REJECTED

    def test_stock_still_uses_krx_tick(self):
        """코인용 변경이 주식 호가단위를 망가뜨리지 않았는지."""
        snap = MarketSnapshot(code="005930", last_price=10_005, source="t")
        r = simulate_fill("buy", 1, snap, order_type="지정가", limit_price=10_007)
        assert r.status is FillStatus.PENDING, "10,007 → 10,000 내림 → 미체결"


# ── 계좌 ──────────────────────────────────────────────────────────────────

class TestCryptoAccount:
    def test_buy_and_hold_fraction(self):
        a = _crypto_acct()
        r = a.place_order("KRW-BTC", "buy", 0.001, _snap(89_000_000), "시장가")
        assert r["ok"] is True
        assert a.holdings["KRW-BTC"].qty == pytest.approx(0.001)
        assert a.cash < 10_000_000

    def test_sell_pays_no_tax(self):
        """★핵심★ 코인 매도에 증권거래세가 붙으면 안 된다."""
        a = _crypto_acct()
        a.place_order("KRW-BTC", "buy", 0.001, _snap(89_000_000), "시장가")
        r = a.place_order("KRW-BTC", "sell", 0.001, _snap(89_000_000), "시장가")
        assert r["tax"] == 0

    def test_round_trip_costs_only_commission(self):
        a = _crypto_acct()
        a.place_order("KRW-BTC", "buy", 0.001, _snap(89_000_000), "시장가")
        a.place_order("KRW-BTC", "sell", 0.001, _snap(89_000_000), "시장가")
        # 같은 가격 왕복 → 손실은 매수·매도 수수료 합만큼
        expected = -2 * round(89_000_000 * 0.001 * 0.0005)
        assert a.realized_pnl == pytest.approx(expected, abs=1)

    def test_cannot_overspend(self):
        a = _crypto_acct(cash=100_000)
        r = a.place_order("KRW-BTC", "buy", 1.0, _snap(89_000_000), "시장가")
        # 10만원으로 1 BTC 는 못 산다 — 살 수 있는 만큼만
        assert r["filled_qty"] < 1.0
        assert a.cash >= 0

    def test_affordable_qty_is_fractional(self):
        """★핵심★ 예전 `range(f.qty)` 구현은 소수에서 TypeError 를 냈다."""
        a = _crypto_acct(cash=100_000)
        r = a.place_order("KRW-BTC", "buy", 1.0, _snap(89_000_000), "시장가")
        assert 0 < r["filled_qty"] < 0.002

    def test_limit_price_not_rounded(self):
        """사용자가 넣은 가격이 임의로 바뀌면 안 된다."""
        a = _crypto_acct()
        a.place_order("KRW-BTC", "buy", 0.001, _snap(89_000_000), "지정가",
                      limit_price=88_888_888, allow_resting=True)
        assert a.pending_orders[0]["limit_price"] == 88_888_888


# ── 영속화 (실제로 터졌던 버그) ──────────────────────────────────────────

class TestFractionalPersistence:
    def test_fractional_holding_survives_roundtrip(self):
        """★실제 버그★ `int(qty)` 로 복원해 0.001 BTC 가 0 이 되어 **보유가 통째로
        사라졌다** — 현금은 빠졌는데 코인은 없는 상태."""
        a = _crypto_acct()
        a.place_order("KRW-BTC", "buy", 0.001, _snap(89_000_000), "시장가")

        b = PaperAccount.from_dict(a.to_dict())
        assert "KRW-BTC" in b.holdings, "소수 보유가 복원 중 사라졌다"
        assert b.holdings["KRW-BTC"].qty == pytest.approx(0.001)

    def test_tiny_quantity_survives(self):
        """소수점 5자리 수량도 복원돼야 한다.
        (0.0001 BTC ≈ 8,900원 — 업비트 최소 주문금액 5,000원을 넘는다.)"""
        a = _crypto_acct()
        a.place_order("KRW-BTC", "buy", 0.0001, _snap(89_000_000), "시장가")
        b = PaperAccount.from_dict(a.to_dict())
        assert b.holdings["KRW-BTC"].qty == pytest.approx(0.0001)


class TestMinimumOrderAmount:
    """업비트 원화마켓 최소 주문금액 5,000원 — 없으면 10원으로 코인을 사게 된다."""

    def test_below_minimum_is_rejected(self):
        a = _crypto_acct()
        r = a.place_order("KRW-BTC", "buy", 0.00001, _snap(89_000_000), "시장가")
        assert r["ok"] is False
        assert "최소 주문금액" in r["reason"]

    def test_at_or_above_minimum_fills(self):
        a = _crypto_acct()
        r = a.place_order("KRW-BTC", "buy", 0.0001, _snap(89_000_000), "시장가")
        assert r["ok"] is True

    def test_limit_order_uses_limit_price(self):
        a = _crypto_acct()
        r = a.place_order("KRW-BTC", "buy", 0.00001, _snap(89_000_000), "지정가",
                          limit_price=88_000_000, allow_resting=True)
        assert r["ok"] is False
        assert "최소 주문금액" in r["reason"]

    def test_stock_has_no_minimum(self):
        """국내주식에는 최소 주문금액 규정이 없다 — 1주도 주문 가능."""
        a = PaperAccount(commission_rate=0.0, sell_tax_rate=0.0)
        snap = MarketSnapshot(code="005930", last_price=1_000, source="t")
        assert a.place_order("005930", "buy", 1, snap, "시장가")["ok"] is True

    def test_stock_integer_holding_unchanged(self):
        a = PaperAccount(commission_rate=0.0, sell_tax_rate=0.0)
        snap = MarketSnapshot(code="005930", last_price=10_000, source="t")
        a.place_order("005930", "buy", 10, snap, "시장가")
        b = PaperAccount.from_dict(a.to_dict())
        assert b.holdings["005930"].qty == 10


# ── 시세 조달 (네트워크 없이 파싱만 검증) ────────────────────────────────

class TestCryptoSnapshotParsing:
    def test_orderbook_units_are_sorted(self):
        from app.services.paper_market_crypto import _levels

        units = [
            {"ask_price": 100.0, "ask_size": 1.0, "bid_price": 90.0, "bid_size": 2.0},
            {"ask_price": 99.0, "ask_size": 3.0, "bid_price": 95.0, "bid_size": 4.0},
        ]
        asks = _levels(units, "ask")
        bids = _levels(units, "bid")
        assert [lv.price for lv in asks] == [99.0, 100.0], "매도호가는 낮은 가격부터"
        assert [lv.price for lv in bids] == [95.0, 90.0], "매수호가는 높은 가격부터"

    def test_malformed_units_dropped(self):
        from app.services.paper_market_crypto import _levels

        units = [{"ask_price": "x", "ask_size": 1.0}, {"ask_price": 0, "ask_size": 5}]
        assert _levels(units, "ask") == ()

    def test_snapshot_none_blocks_fill(self):
        """★§178★ 시세를 못 가져오면 체결하지 않는다."""
        r = simulate_fill("buy", 0.001, None, order_type="시장가")
        assert r.status is FillStatus.NO_MARKET_DATA

    def test_crypto_fee_constants(self):
        from app.services.paper_market_crypto import (
            CRYPTO_COMMISSION_RATE,
            CRYPTO_SELL_TAX_RATE,
        )

        assert CRYPTO_COMMISSION_RATE == 0.0005
        assert CRYPTO_SELL_TAX_RATE == 0.0


class TestNeverNegativeCash:
    """★실제로 터졌던 버그★ 수수료 원단위 반올림 때문에 현금이 -0.02원까지 갔다.

    예산에서 역산한 수량이라도 마지막 `round()` 에서 몇 원 넘칠 수 있다.
    잔고가 마이너스가 되는 모의투자는 실전 연습이 되지 않는다.
    """

    @pytest.mark.parametrize("cash", [100_000, 99_999, 12_345, 1_000_000, 7])
    def test_cash_never_goes_negative(self, cash):
        a = _crypto_acct(cash=cash)
        a.place_order("KRW-BTC", "buy", 1.0, _snap(89_000_000), "시장가")
        assert a.cash >= 0, f"예수금 {cash}원에서 잔고가 마이너스가 됐다"

    @pytest.mark.parametrize("price", [89_000_000, 1_234_567, 999])
    def test_cash_never_negative_across_prices(self, price):
        a = _crypto_acct(cash=50_000)
        a.place_order("KRW-BTC", "buy", 999.0, _snap(price), "시장가")
        assert a.cash >= 0

    def test_stock_path_also_guarded(self):
        a = PaperAccount(cash=100_000, seed_cash=100_000)
        snap = MarketSnapshot(code="005930", last_price=33_333, source="t")
        a.place_order("005930", "buy", 100, snap, "시장가")
        assert a.cash >= 0

    def test_tiny_cash_is_rejected_not_negative(self):
        a = _crypto_acct(cash=10)
        r = a.place_order("KRW-BTC", "buy", 1.0, _snap(89_000_000), "시장가")
        assert r["ok"] is False
        assert a.cash == 10


# ── 통화별 금액 정밀도 (2026-08-23 회귀) ──────────────────────────────────

class TestAmountPrecision:
    """수수료·세금을 **통화 최소단위**로 반올림하는지.

    ★실제로 있었던 사고★ `round(gross * rate)` 를 자릿수 없이 써서 정수(원)로
    맞췄다. 원화는 맞지만 달러 계좌에서는 센트가 통째로 사라진다 —
    글로벌 현물 $350 매수의 수수료 $0.35 가 $0 이 되어 **비용이 전혀 안 빠졌고**,
    해외주식 $0.77 은 $1 로 올림돼 30% 를 더 뗐다. 둘 다 연습 손익을 거짓으로 만든다.
    """

    def _fill(self, decimals, rate=0.001, price=77_000.0, qty=0.00454545):
        return simulate_fill(
            "buy", qty, _snap(last=price, asks=((price, 10.0),)),
            order_type="시장가", commission_rate=rate,
            tick_rule=no_tick, amount_decimals=decimals,
        )

    def test_usd_keeps_cents(self):
        """$350 x 0.1% = $0.35 — 센트가 살아 있어야 한다."""
        r = self._fill(2)
        assert r.commission == pytest.approx(0.35, abs=0.01)
        assert r.commission > 0

    def test_krw_rounds_to_won(self):
        """원화는 1원 단위 — 소수점이 남으면 화면 표기가 지저분해진다."""
        r = self._fill(0, rate=0.0005, price=105_000_000.0, qty=0.00476190)
        assert r.commission == float(int(r.commission))

    def test_integer_rounding_would_erase_small_usd_fee(self):
        """자릿수 0 으로 달러를 계산하면 수수료가 사라진다는 것을 못박는다.

        이 테스트가 통과한다는 것은 **0 을 쓰면 안 되는 이유**가 코드로 남았다는 뜻이다.
        """
        assert self._fill(0).commission == 0.0     # ← 예전 동작(버그)
        assert self._fill(2).commission > 0.0      # ← 고친 뒤

    def test_sell_tax_also_respects_decimals(self):
        r = simulate_fill(
            "sell", 1.0, _snap(last=309.35, bids=((309.35, 100.0),)),
            order_type="시장가", commission_rate=0.0025, sell_tax_rate=0.001,
            tick_rule=no_tick, amount_decimals=2,
        )
        assert r.tax == pytest.approx(0.31, abs=0.01)
