# -*- coding: utf-8 -*-
"""선물 모의투자 **숏을 열면 닫을 수 없던 문제**의 회귀 테스트.

★실제로 있었던 것(실측 2026-08-27, 7,000달러 3배 선물 계좌 · ETH/USDT 6개 숏)★

숏 진입 6개 @3,000 → 명목 18,000 · 증거금 5,999 · 예수금 992 · 주문가능 992.
이 상태에서 **자기 숏을 닫으려 하면**:

  ① 시장가 6개 환매 @2,800(이익 구간) → **0.354개만 체결**
       "예수금 범위에서 0.35404544개만 체결되었습니다."
  ② 익절 예약(지정가 6개 @2,500) → **거절**
       "예수금이 부족합니다 (필요 $5,007.50 / 주문가능 $992.00)"
  ③ 시장가 6개 환매 @3,200(손절 구간) → **0.310개만 체결**

숏 환매는 **되사서 갚는** 것이라 `_apply_buy` 가 묶여 있던 증거금을 돌려준다
(`self.cash += released + realized`) — 예수금을 쓰지 않는다. 그런데 매수 갈래
셋(`place_order` 한도 · `reserve_for_pending` 예약금 · `match_pending` 보류)이
전부 **신규 롱 진입처럼** 예수금을 요구했다. 증거금이 포지션에 묶여 현금이
적은 계좌일수록 확실히 걸린다 — 즉 **레버리지를 쓸수록 못 닫는다.**

손절이 5%만 되면 나머지 95%는 그대로 강제청산까지 간다. 롱 청산 매도는
막지 않는데(그리고 숏 진입 검증도 `opening_short` 일 때만 본다) 그 대칭이
매수 쪽에만 빠져 있었다 — `1ca535fb`·`fb34a52b` 와 같은 계보다.

★고정하는 것은 '값'이 아니라 '고객이 닫을 수 있느냐'다★ 증거금 숫자를 박아두면
다음에 누가 손대도 테스트만 고치고 넘어간다. 여기서는 **진입 → 닫기 요청 →
포지션 소멸 → 증거금 회수**가 끝까지 이어지는지를 본다.
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.engine.paper_account import PaperAccount  # noqa: E402
from app.engine.paper_fill import BookLevel, MarketSnapshot  # noqa: E402

CODE = "ETH/USDT"


def _snap(price: float, depth: float = 1000.0) -> MarketSnapshot:
    return MarketSnapshot(
        code=CODE, last_price=price,
        bids=(BookLevel(price=price, qty=depth),),
        asks=(BookLevel(price=price, qty=depth),),
        source="test",
    )


def _futures() -> PaperAccount:
    """`paper_trading_service.MARKETS['futures']` 와 같은 설정의 선물 계좌."""
    a = PaperAccount(cash=7000.0)
    a.commission_rate = 0.0005
    a.sell_tax_rate = 0.0
    a.integer_qty = False
    a.min_order_amount = 5.0
    a.amount_decimals = 2
    a.leverage = 3.0
    a.maintenance_margin_rate = 0.004
    a.short_supported = True
    return a


def _shorted() -> PaperAccount:
    """증거금 대부분이 포지션에 묶인 숏 계좌 — 결함이 드러나는 조건."""
    a = _futures()
    entry = a.place_order(CODE, "sell", 6.0, _snap(3000.0), order_type="시장가")
    assert entry["ok"] and a.holdings[CODE].is_short, "전제가 깨졌다 — 숏 진입부터 안 된다"
    assert a.available_cash < abs(a.holdings[CODE].notional), (
        "전제가 깨졌다 — 주문가능이 명목보다 크면 이 결함은 드러나지 않는다"
    )
    return a


# ── ① 시장가 환매 ───────────────────────────────────────────────────────────

def test_이익_구간에서_숏_전량을_시장가로_닫을_수_있다():
    a = _shorted()
    qty = abs(a.holdings[CODE].qty)
    r = a.place_order(CODE, "buy", qty, _snap(2800.0), order_type="시장가")
    assert r["ok"], r.get("reason")
    assert r["filled_qty"] == qty, f"전량을 닫으려 했는데 {r['filled_qty']} 만 체결됐다"
    assert CODE not in a.holdings, "포지션이 남았다 — 고객은 닫았다고 믿는다"


def test_손절_구간에서도_숏_전량을_시장가로_닫을_수_있다():
    """★손절이 안 되는 것이 가장 나쁘다★ 못 닫으면 그대로 강제청산까지 간다."""
    a = _shorted()
    qty = abs(a.holdings[CODE].qty)
    r = a.place_order(CODE, "buy", qty, _snap(3200.0), order_type="시장가")
    assert r["ok"], r.get("reason")
    assert r["filled_qty"] == qty, f"손절 전량이 아니라 {r['filled_qty']} 만 닫혔다"
    assert CODE not in a.holdings


def test_환매하면_묶였던_증거금이_예수금으로_돌아온다():
    a = _shorted()
    h = a.holdings[CODE]
    margin, before = h.margin, a.cash
    a.place_order(CODE, "buy", abs(h.qty), _snap(2800.0), order_type="시장가")
    assert a.cash > before + margin * 0.9, (
        f"증거금 {margin} 이 돌아오지 않았다 (예수금 {before} → {a.cash})"
    )


# ── ② 익절·손절 예약(지정가) ────────────────────────────────────────────────

def test_숏에_익절_예약을_걸_수_있다():
    a = _shorted()
    r = a.place_order(CODE, "buy", abs(a.holdings[CODE].qty), _snap(3000.0),
                      order_type="지정가", limit_price=2500.0, allow_resting=True)
    assert r["ok"], f"익절 예약이 거절됐다: {r.get('reason')}"
    assert len(a.pending_orders) == 1


def test_숏_환매_예약은_예수금을_잡아두지_않는다():
    """닫는 쪽은 돈이 **들어온다** — 잡아두면 다음 주문이 연쇄로 막힌다."""
    a = _shorted()
    available = a.available_cash
    a.place_order(CODE, "buy", abs(a.holdings[CODE].qty), _snap(3000.0),
                  order_type="지정가", limit_price=2500.0, allow_resting=True)
    assert a.pending_orders[0]["reserved"] == 0.0
    assert a.available_cash == available, "환매 예약이 쓸 수 있는 돈을 줄였다"


def test_익절_예약이_가격에_닿으면_실제로_체결된다():
    """접수만 되고 체결이 '예수금 부족'으로 영영 보류되면 고쳐진 게 아니다."""
    a = _shorted()
    qty = abs(a.holdings[CODE].qty)
    a.place_order(CODE, "buy", qty, _snap(3000.0),
                  order_type="지정가", limit_price=2500.0, allow_resting=True)
    filled = a.match_pending({CODE: _snap(2400.0)})
    assert len(filled) == 1, f"체결되지 않았다 (보류사유: "\
        f"{[o.get('hold_reason') for o in a.pending_orders]})"
    assert filled[0]["filled_qty"] == qty
    assert CODE not in a.holdings
    assert not a.pending_orders
    assert a.realized_pnl > 0, "이익 구간 환매인데 실현손익이 늘지 않았다"


# ── ③ 기존 동작은 변하지 않는다 ─────────────────────────────────────────────

def test_숏이_없는_신규_롱_매수는_여전히_예수금_한도를_받는다():
    """환매만 열었다 — 신규 진입까지 열리면 마이너스 잔고가 생긴다."""
    a = _futures()
    a.cash = 100.0
    r = a.place_order(CODE, "buy", 6.0, _snap(3000.0), order_type="시장가")
    assert r["filled_qty"] < 6.0, "예수금 100달러로 명목 18,000 이 통째로 체결됐다"
    assert a.cash >= 0, f"예수금이 음수가 됐다: {a.cash}"


def test_숏을_넘겨_사면_여전히_거절된다():
    """환매가 열렸다고 뒤집기까지 열리면 안 된다."""
    a = _shorted()
    r = a.place_order(CODE, "buy", abs(a.holdings[CODE].qty) + 1, _snap(2800.0),
                      order_type="시장가")
    assert not r["ok"] and "뒤집" in r["reason"]


def test_숏_진입_예약은_그대로_증거금을_잡아둔다():
    """`17d817f4` 가 고친 것 — 매수 갈래를 손대며 되돌리지 않았는지 본다."""
    a = _futures()
    r = a.place_order(CODE, "sell", 1.0, _snap(3000.0),
                      order_type="지정가", limit_price=3500.0, allow_resting=True)
    assert r["ok"] and a.pending_orders[0]["reserved"] > 0
