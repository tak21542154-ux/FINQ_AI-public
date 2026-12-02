"""지정가 **대기** 주문이 여력을 넘길 때 — 통째로 거절하지 않고 줄여서 걸어둔다.

★무엇이 틀려 있었나★ 체결되는 주문은 `_fit_to_cash` 가 낼 수 있는 만큼 줄여
체결하는데, **대기로 갈 주문만 거절**됐다. 같은 주문이 '지금 가격에 닿았느냐'
로 갈렸다는 뜻이고, 장이 닫힌 뒤에는 모든 지정가가 그 길로 온다.

★회귀는 '값'이 아니라 '대기 주문이 체결되는 주문과 같은 대접을 받느냐'로
고정한다★ 수수료율·호가가 바뀌면 수량은 달라지지만, 아래 성질은 남아야 한다.
"""

import pytest

from app.engine.paper_account import PaperAccount
from app.engine.paper_fill import BookLevel, MarketSnapshot, no_tick, round_to_tick


def _snap(code: str, last: float, bid: float, ask: float) -> MarketSnapshot:
    return MarketSnapshot(
        code=code, last_price=last,
        bids=(BookLevel(bid, 100_000.0),), asks=(BookLevel(ask, 100_000.0),),
    )


def _futures_account() -> PaperAccount:
    """운영 선물 계좌와 같은 설정 — 7,000달러 · 3배 · 숏 허용 · 소수 수량."""
    return PaperAccount(
        cash=7000.0, seed_cash=7000.0, currency="USD", leverage=3.0,
        short_supported=True, integer_qty=False, amount_decimals=2,
        tick_rule=no_tick, maintenance_margin_rate=0.005,
    )


@pytest.fixture
def futures() -> PaperAccount:
    return _futures_account()


@pytest.fixture
def eth() -> MarketSnapshot:
    return _snap("ETH/USDT", 3000.0, 2999.0, 3001.0)


@pytest.fixture
def stock() -> PaperAccount:
    return PaperAccount(
        cash=1_000_000.0, seed_cash=1_000_000.0, currency="KRW",
        integer_qty=True, amount_decimals=0, tick_rule=round_to_tick,
    )


def _rest(acc: PaperAccount, code: str, side: str, qty, snap, price, **kw) -> dict:
    return acc.place_order(
        code, side, qty, snap, order_type="지정가", limit_price=price,
        allow_resting=True, **kw
    )


# ── (1) 거절하지 않는다 ──────────────────────────────────────────────────
def test_limit_buy_over_cash_rests_instead_of_rejecting(futures, eth):
    r = _rest(futures, "ETH/USDT", "buy", 10.0, eth, 2500.0)
    assert r["ok"] is True
    assert r["status"] == "pending"
    assert r["resting"] is True
    assert len(futures.pending_orders) == 1


def test_limit_short_over_margin_rests_instead_of_rejecting(futures, eth):
    r = _rest(futures, "ETH/USDT", "sell", 10.0, eth, 3500.0)
    assert r["ok"] is True
    assert r["status"] == "pending"
    assert len(futures.pending_orders) == 1


def test_after_hours_reservation_over_cash_rests(futures, eth):
    """장 마감 뒤에는 **모든** 지정가가 이 길로 온다 — 막히면 예약 자체를 못 건다."""
    r = _rest(futures, "ETH/USDT", "buy", 10.0, eth, 3001.0, defer_fill=True)
    assert r["ok"] is True
    assert r["status"] == "pending"


# ── (2) 체결되는 주문과 같은 대접인가 ────────────────────────────────────
def test_resting_and_filling_orders_treated_alike(futures, eth):
    """같은 계좌·같은 수량인데 '지금 닿았느냐' 로 결과가 갈리면 안 된다."""
    touching = futures.place_order(
        "ETH/USDT", "buy", 10.0, eth, order_type="지정가",
        limit_price=3001.0, allow_resting=True,
    )
    resting = _rest(_futures_account(), "ETH/USDT", "buy", 10.0, eth, 2500.0)
    assert touching["ok"] is True and resting["ok"] is True
    # 닿은 쪽은 줄여 체결, 안 닿은 쪽은 줄여 대기 — 둘 다 살아남는다.
    assert touching["filled_qty"] > 0
    assert resting["remaining_qty"] > 0


def test_long_and_short_reservations_treated_alike(futures, eth):
    long_r = _rest(futures, "ETH/USDT", "buy", 10.0, eth, 2500.0)
    short_r = _rest(_futures_account(), "ETH/USDT", "sell", 10.0, eth, 3500.0)
    assert long_r["ok"] is True and short_r["ok"] is True
    assert long_r["status"] == short_r["status"] == "pending"


# ── (3) 줄인 사실을 숨기지 않는다 (§178) ────────────────────────────────
def test_shrunk_reservation_says_so(futures, eth):
    r = _rest(futures, "ETH/USDT", "buy", 10.0, eth, 2500.0)
    assert "예약" in r["reason"]
    assert "10" in r["reason"]                      # 고객이 넣은 수량
    assert r["requested_qty"] == 10.0               # 넣은 수량은 그대로 남는다
    assert r["remaining_qty"] < r["requested_qty"]  # 실제로 걸린 것은 더 적다
    assert futures.pending_orders[0]["qty"] == r["remaining_qty"]


def test_short_reservation_uses_margin_wording(futures, eth):
    r = _rest(futures, "ETH/USDT", "sell", 10.0, eth, 3500.0)
    assert "증거금" in r["reason"]


def test_untouched_reason_is_kept_alongside(futures, eth):
    """줄였다는 말이 '왜 아직 안 됐는지' 를 덮어쓰면 안 된다."""
    r = _rest(futures, "ETH/USDT", "buy", 10.0, eth, 3001.0, defer_fill=True)
    assert "예약주문으로 접수" in r["reason"]


# ── (4) 배율을 제대로 쓰는가 ─────────────────────────────────────────────
def _reserved_qty_at(leverage: float, eth: MarketSnapshot) -> float:
    acc = PaperAccount(
        cash=7000.0, seed_cash=7000.0, currency="USD", leverage=leverage,
        short_supported=True, integer_qty=False, amount_decimals=2,
        tick_rule=no_tick, maintenance_margin_rate=0.005,
    )
    return _rest(acc, "ETH/USDT", "buy", 1000.0, eth, 2500.0)["remaining_qty"]


@pytest.mark.parametrize("leverage", [2.0, 3.0, 10.0])
def test_reservation_scales_with_leverage(leverage, eth):
    """배율이 높을수록 더 많이 걸 수 있어야 한다 — 값이 아니라 방향으로 고정한다."""
    assert _reserved_qty_at(leverage, eth) > _reserved_qty_at(1.0, eth)


# ── (5) 마이너스 잔고는 만들지 않는다 ────────────────────────────────────
@pytest.mark.parametrize("leverage", [1.0, 2.0, 3.0, 10.0])
def test_reserved_never_exceeds_available(leverage, eth):
    acc = PaperAccount(
        cash=7000.0, seed_cash=7000.0, currency="USD", leverage=leverage,
        short_supported=True, integer_qty=False, amount_decimals=2,
        tick_rule=no_tick, maintenance_margin_rate=0.005,
    )
    _rest(acc, "ETH/USDT", "buy", 1000.0, eth, 2500.0)
    assert acc.reserved_cash <= acc.cash
    assert acc.available_cash >= 0.0


def test_shrunk_reservation_actually_fills_when_price_arrives(futures, eth):
    """줄여 걸어둔 주문은 **닿으면 전량 체결**돼야 한다.

    잡아둔 돈이 모자라게 계산됐다면 여기서 '예수금이 부족' 으로 보류된다 —
    고객 입장에서는 예약이 살아 있는데 영영 안 채워지는 것이다.
    """
    r = _rest(futures, "ETH/USDT", "buy", 10.0, eth, 2500.0)
    booked = r["remaining_qty"]
    filled = futures.match_pending({"ETH/USDT": _snap("ETH/USDT", 2490.0, 2489.0, 2491.0)})
    assert [f["filled_qty"] for f in filled] == [booked]
    assert futures.pending_orders == []
    assert futures.cash >= 0.0


def test_second_reservation_cannot_reuse_the_same_money(futures, eth):
    _rest(futures, "ETH/USDT", "buy", 10.0, eth, 2500.0)
    again = _rest(futures, "ETH/USDT", "buy", 10.0, eth, 2500.0)
    # 첫 건이 거의 다 잡아갔으므로 두 번째는 걸리지 않거나 훨씬 작아야 한다.
    if again["ok"]:
        assert again["remaining_qty"] < 1.0
    assert futures.reserved_cash <= futures.cash


# ── (6) 거절이 없어진 것은 아니다 ────────────────────────────────────────
def test_zero_cash_still_rejected(futures, eth):
    futures.cash = 0.0
    r = _rest(futures, "ETH/USDT", "buy", 1.0, eth, 2500.0)
    assert r["ok"] is False
    assert r["status"] == "rejected"
    assert futures.pending_orders == []


def test_below_min_order_amount_still_rejected():
    """줄인 결과가 최소 주문금액에 못 미치면 그대로 거절한다(업비트 5,000원)."""
    acc = PaperAccount(
        cash=3000.0, seed_cash=3000.0, currency="KRW", integer_qty=False,
        amount_decimals=0, tick_rule=no_tick, min_order_amount=5000.0,
    )
    snap = _snap("KRW-BTC", 100_000_000.0, 99_900_000.0, 100_100_000.0)
    r = acc.place_order(
        "KRW-BTC", "buy", 0.001, snap, order_type="지정가",
        limit_price=90_000_000.0, allow_resting=True,
    )
    assert r["ok"] is False
    assert "최소 주문금액" in r["reason"]
    assert acc.pending_orders == []


# ── (7) 여력 안의 주문은 한 글자도 바뀌지 않는다 ────────────────────────
def test_affordable_reservation_unchanged(futures, eth):
    r = _rest(futures, "ETH/USDT", "buy", 1.0, eth, 2500.0)
    assert r["reason"] == "지정가에 도달하지 않아 미체결 대기 중입니다."
    assert r["requested_qty"] == 1.0
    assert r["remaining_qty"] == 1.0


def test_affordable_after_hours_reservation_unchanged(futures, eth):
    r = _rest(futures, "ETH/USDT", "buy", 1.0, eth, 3001.0, defer_fill=True)
    assert r["reason"].startswith("장 시간이 아니라 예약주문으로 접수했습니다")


# ── (8) 닫는 쪽 예약은 손대지 않는다 ─────────────────────────────────────
def test_covering_short_reservation_is_not_shrunk(futures, eth):
    """숏 환매 예약은 증거금을 잡지 않으므로 줄일 이유가 없다.

    ★여기가 줄면 고객이 자기 숏을 다 못 닫는다★ 남은 수량은 강제청산까지 간다.
    """
    futures.place_order("ETH/USDT", "sell", 5.0, eth, order_type="시장가", allow_resting=True)
    assert futures.holdings["ETH/USDT"].qty == -5.0
    r = _rest(futures, "ETH/USDT", "buy", 5.0, eth, 2500.0)
    assert r["ok"] is True
    assert r["remaining_qty"] == 5.0
    assert futures.pending_orders[0]["reserved"] == 0.0


def test_closing_long_reservation_is_not_shrunk(stock):
    """롱 청산 매도 예약도 돈이 들지 않는다 — 전량 그대로 걸린다."""
    snap = _snap("005930", 70000.0, 69900.0, 70100.0)
    stock.place_order("005930", "buy", 10, snap, order_type="시장가", allow_resting=True)
    stock.cash = 0.0
    r = stock.place_order(
        "005930", "sell", 10, snap, order_type="지정가",
        limit_price=80000.0, allow_resting=True,
    )
    assert r["ok"] is True
    assert r["remaining_qty"] == 10


# ── (9) 국내주식(1배·정수) ──────────────────────────────────────────────
def test_stock_reservation_shrinks_to_whole_shares(stock):
    snap = _snap("005930", 70000.0, 69900.0, 70100.0)
    r = stock.place_order(
        "005930", "buy", 100, snap, order_type="지정가",
        limit_price=65000.0, allow_resting=True,
    )
    assert r["ok"] is True
    booked = r["remaining_qty"]
    assert isinstance(booked, int)          # 소수 주는 존재하지 않는다
    assert 0 < booked < 100
    assert stock.reserved_cash <= stock.cash
    assert "주만 예약했습니다" in r["reason"]
