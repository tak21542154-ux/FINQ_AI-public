"""부분체결 사유 문구 — ★고객이 읽을 수 있는가★

★고친 문제 (실측 2026-08-27)★
    `paper_fill.simulate_fill` 이 부분체결 사유를 이렇게 만들었다.

        reason = f"호가 잔량이 부족해 {filled_qty}주만 체결되었습니다."

    날 float 를 그대로 찍고 단위를 '주' 로 붙박은 것이다. 이 문자열은
    `_as_dict` 의 ``"reason": r.reason`` 을 타고 **고객 화면에 그대로 나간다**
    (데스크톱 `PaperTradingPanel` · 모바일 `paper-account` 둘 다 띄운다).
    실측 출력 그대로:

        코인 0.0001 BTC 주문·잔량 0.00003  → '… 3e-05주만 …'
        코인 0.5 주문·잔량 0.1+0.2         → '… 0.30000000000000004주만 …'
        코인 0.00000012 · 잔량 0.00000005  → '… 5e-08주만 …'
        글로벌선물 PEPE                     → '… 1000.1주만 …'   (단위가 틀리다)
        국내주식 12,345주 주문              → '… 8000.0주만 …'   (정수인데 소수점)

    5자산군 **전부** 가 틀렸다. `paper_account._qty` 는 이미 올바른 규칙을 갖고
    있었고 그 docstring 이 "고객이 읽을 수 없는 값이 주문 결과 문구에 그대로
    나갔다" 라고 적어둔 바로 그 문제인데, **체결 엔진만 그 헬퍼를 안 거쳤다.**

★회귀는 '숫자'가 아니라 '고객이 읽을 수 있는 문장인가'로 고정한다★
    그래서 여기 테스트는 자릿수를 세는 대신 ①지수 표기가 없는가 ②단위가
    자산군에 맞는가 ③계좌를 거쳐 나온 문장도 같은가 를 본다.
"""

import re

import pytest

from app.engine.paper_account import PaperAccount
from app.engine.paper_fill import (
    BookLevel,
    FillStatus,
    MarketSnapshot,
    format_qty,
    no_tick,
    qty_unit,
    simulate_fill,
)
from app.services.paper_trading_service import market_config

#: 지수 표기('3e-05', '5E-08')를 잡는다 — 고객이 읽을 수 없는 값의 표식이다.
EXPONENT = re.compile(r"\d[eE][+-]?\d")


def _snap(last, asks=(), bids=(), code="TEST"):
    return MarketSnapshot(
        code=code, last_price=last,
        asks=tuple(BookLevel(price=p, qty=q) for p, q in asks),
        bids=tuple(BookLevel(price=p, qty=q) for p, q in bids),
        source="test",
    )


def _acct(market, cash):
    """자산군 설정을 **빠짐없이** 적용한 계좌 — 키를 손으로 옮겨 적지 않는다."""
    cfg = market_config(market)
    acc = PaperAccount(cash=cash, seed_cash=cash)
    acc.currency = cfg.get("currency", "KRW")
    acc.commission_rate = cfg["commission_rate"]
    acc.sell_tax_rate = cfg["sell_tax_rate"]
    acc.tick_rule = cfg["tick_rule"]
    acc.integer_qty = cfg["integer_qty"]
    acc.min_order_amount = cfg["min_order_amount"]
    acc.amount_decimals = int(cfg.get("amount_decimals", 0))
    acc.leverage = float(cfg.get("leverage", 1.0))
    acc.maintenance_margin_rate = float(cfg.get("maintenance_margin_rate", 0.0))
    acc.short_supported = bool(cfg.get("short_supported", False))
    return acc


# ── 체결 엔진이 직접 만드는 문구 ─────────────────────────────────────────

class TestFillReasonText:
    """`simulate_fill` 의 부분체결 사유 — 5자산군 실측 케이스 그대로."""

    def test_crypto_tiny_qty_is_not_exponent(self):
        """'3e-05주' 가 사라진다 — 고객이 읽을 수 있는 값이어야 한다."""
        r = simulate_fill(
            "buy", 0.0001, _snap(10_000_000.0, asks=((10_000_000.0, 0.00003),)),
            order_type="시장가", tick_rule=no_tick, amount_decimals=0,
            integer_qty=False,
        )
        assert r.status is FillStatus.PARTIAL
        assert not EXPONENT.search(r.reason), r.reason
        assert "0.00003개" in r.reason

    def test_crypto_float_noise_is_trimmed(self):
        """0.1 + 0.2 가 '0.30000000000000004개' 로 새지 않는다."""
        r = simulate_fill(
            "buy", 0.5,
            _snap(10_000_000.0, asks=((10_000_000.0, 0.1), (10_000_100.0, 0.2))),
            order_type="시장가", tick_rule=no_tick, integer_qty=False,
        )
        assert r.status is FillStatus.PARTIAL
        assert "0.3개" in r.reason, r.reason

    def test_crypto_satoshi_scale_is_readable(self):
        """0.00000005(5사토시)도 지수로 새지 않는다."""
        r = simulate_fill(
            "buy", 0.00000012, _snap(10_000_000.0, asks=((10_000_000.0, 0.00000005),)),
            order_type="시장가", tick_rule=no_tick, integer_qty=False,
        )
        assert not EXPONENT.search(r.reason), r.reason
        assert "0.00000005개" in r.reason

    def test_fractional_asset_unit_is_not_ju(self):
        """★단위★ 코인·선물에 '주' 를 붙이지 않는다 — PEPE 1000.1'주'는 없다."""
        r = simulate_fill(
            "buy", 5000.0, _snap(0.01, asks=((0.01, 1000.1),)),
            order_type="시장가", tick_rule=no_tick, amount_decimals=2,
            integer_qty=False,
        )
        assert "1000.1개" in r.reason, r.reason
        assert "주만" not in r.reason

    def test_stock_qty_is_integer_with_commas(self):
        """국내주식은 '8000.0주' 가 아니라 '8,000주' 다 — 정수에 소수점이 없다."""
        r = simulate_fill(
            "buy", 12_345, _snap(70_000.0, asks=((70_000.0, 8000),)),
            order_type="시장가",
        )
        assert "8,000주" in r.reason, r.reason
        assert ".0주" not in r.reason

    def test_default_is_stock_unchanged(self):
        """★기본값은 안 바뀐다★ `integer_qty` 를 안 넘기면 예전과 같은 '주' 다.

        기본값을 False 로 뒤집으면 국내주식 계좌가 통째로 '개' 로 바뀐다.
        """
        r = simulate_fill(
            "buy", 100, _snap(70_000.0, asks=((70_000.0, 30),)), order_type="시장가",
        )
        assert r.reason.endswith("30주만 체결되었습니다.")

    def test_full_fill_has_no_reason(self):
        """전량 체결이면 사유가 없다 — 없는 문제를 말하지 않는다."""
        r = simulate_fill(
            "buy", 10, _snap(70_000.0, asks=((70_000.0, 100),)), order_type="시장가",
        )
        assert r.status is FillStatus.FILLED
        assert r.reason == ""


# ── 규칙은 한 벌인가 ────────────────────────────────────────────────────

class TestOneRuleNotTwo:
    """★같은 규칙을 두 벌로 두지 않는다★

    예전에 규칙이 세 벌로 갈려 서로 다른 문구를 낸 적이 있다(`b77dc89b`).
    계좌 쪽 표기와 엔진 쪽 표기가 **같은 함수**를 쓰는지 못박는다.
    """

    @pytest.mark.parametrize("integer_qty", [True, False])
    @pytest.mark.parametrize("v", [0.0001, 0.00000005, 0.30000000000000004, 8000.0, 12345])
    def test_account_qty_text_matches_engine(self, integer_qty, v):
        acc = PaperAccount(cash=0, seed_cash=0)
        acc.integer_qty = integer_qty
        assert acc._qty(v) == format_qty(v, integer_qty)
        assert acc._unit() == qty_unit(integer_qty)

    def test_no_format_never_yields_exponent(self):
        """소수 자산군 표기는 어떤 값에서도 지수로 새지 않는다."""
        for v in (0.00000001, 0.00003, 1e-7, 123456.789, 0.1 + 0.2):
            assert not EXPONENT.search(format_qty(v, False)), v


# ── 계좌를 거쳐 실제로 고객에게 나가는 문장 ──────────────────────────────

class TestReasonReachesCustomer:
    """★배선이 빠지면 헬퍼가 있어도 소용없다★

    `simulate_fill` 호출부가 `integer_qty` 를 안 넘기면 기본값 True 라
    코인 계좌가 다시 '주' 로 나간다. 계좌를 거친 결과로 못박는다.
    """

    def test_place_order_partial_reason(self):
        """코인 시장가 주문이 호가를 소진하면 '개' 로 안내된다."""
        acc = _acct("crypto", 10_000_000.0)
        snap = _snap(89_000_000.0, asks=((89_000_000.0, 0.00003),), code="KRW-BTC")
        res = acc.place_order("KRW-BTC", "buy", 0.0001, snap, "시장가")
        assert res["ok"] is True
        assert not EXPONENT.search(res["reason"]), res["reason"]
        assert "개" in res["reason"] and "주만" not in res["reason"]

    def test_pending_match_partial_reason(self):
        """예약주문이 나중에 체결될 때도 같은 규칙을 쓴다.

        `match_pending` 은 `place_order` 와 **다른 호출부**다 — 여기만 빠뜨리면
        예약주문 결과에서만 '3e-05주' 가 되살아난다.
        """
        acc = _acct("crypto", 10_000_000.0)
        closed = _snap(89_000_000.0, code="KRW-BTC")
        acc.place_order("KRW-BTC", "buy", 0.0001, closed, "지정가",
                        limit_price=80_000_000.0, allow_resting=True, defer_fill=True)
        assert acc.pending_orders, "예약이 걸려 있어야 한다"

        hit = _snap(80_000_000.0, asks=((80_000_000.0, 0.00003),), code="KRW-BTC")
        results = acc.match_pending({"KRW-BTC": hit})
        partial = [r for r in results if r.get("reason")]
        assert partial, f"부분체결 사유가 나와야 한다: {results}"
        for r in partial:
            assert not EXPONENT.search(r["reason"]), r["reason"]
            assert "주만" not in r["reason"], r["reason"]

    def test_kr_stock_account_still_says_ju(self):
        """★국내주식은 안 바뀐다★ 배선을 넣었다고 주식이 '개' 가 되면 안 된다."""
        acc = _acct("kr_stock", 2_000_000_000.0)
        snap = _snap(70_000.0, asks=((70_000.0, 8000),), code="005930")
        res = acc.place_order("005930", "buy", 12_345, snap, "시장가")
        assert res["ok"] is True
        assert "8,000주" in res["reason"], res["reason"]
