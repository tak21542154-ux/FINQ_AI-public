"""코인원 실계좌 실주문 경로 검증 — 고객이 쓰는 `CoinoneAdapter` 를 그대로 탄다.

⚠️ 실계좌 — 기본은 '체결 없는' 검증만 한다:
    마켓 규칙 → 키 연결 → 잔고 → 지정가 매수(매수1호가 -20%) 접수 → 미체결 목록에서 확인
    → 취소 → 미체결 목록에서 사라졌는지 확인.
    (현재가보다 한참 낮은 지정가라 체결되지 않고, 취소되므로 돈이 나가지 않는다)

COINONE_REAL_FILL=1 을 주면 시장가 매수(NOTIONAL_KRW)→늘어난 수량만큼 시장가 매도 왕복
까지 한다 — 수수료 수 원 발생. **이번에 산 수량만** 판다(원래 보유분은 건드리지 않는다).

토니 승인 2026-09-06 "내 계좌에서 매매해도 되고". 주식(verify_kis_real)과 달리 코인은
24시간 시장이라 언제든 돌릴 수 있다.

종료 코드: 0 전부 통과 · 1 실패 · 2 키 없음
"""
from __future__ import annotations

import asyncio
import json
import math
import os
import pathlib
import sys
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
try:
    from scripts._env import load as _load_env
    _load_env()
except Exception:  # noqa: BLE001
    pass
os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

MARKET = os.getenv("COINONE_VERIFY_MARKET", "KRW-BTC")
NOTIONAL_KRW = 6_000.0           # 최소주문 5,000원 + 여유
HARD_CAP_KRW = 10_000.0          # 어떤 설정으로도 이 이상은 내지 않는다
NO_FILL_DISCOUNT = 0.80
results: list[tuple[str, bool, str]] = []


def record(step: str, ok: bool, detail: str = "") -> None:
    print(("✅ PASS" if ok else "❌ FAIL"), "-", step, detail)
    results.append((step, ok, detail))


def floor_to_unit(x: float, unit: float) -> float:
    n = math.floor(x / unit + 1e-9)
    return round(n * unit, 8)


def ceil_to_unit(x: float, unit: float) -> float:
    n = math.ceil(x / unit - 1e-9)
    return round(n * unit, 8)


def plan_no_fill_order(bid: float, price_unit: float, qty_unit: float,
                       min_order: float, notional: float = NOTIONAL_KRW) -> tuple[float, float]:
    """(지정가, 수량). 가격은 매수1호가의 80% 를 호가단위로 내림, 수량은 금액이
    최소주문 이상이 되도록 올림. 금액이 하드캡을 넘으면 ValueError."""
    if bid <= 0 or price_unit <= 0 or qty_unit <= 0:
        raise ValueError("호가·단위가 0 이하")
    price = floor_to_unit(bid * NO_FILL_DISCOUNT, price_unit)
    target = max(notional, min_order * 1.05)
    qty = ceil_to_unit(target / price, qty_unit)
    if price * qty > HARD_CAP_KRW:
        raise ValueError(f"주문금액 {price * qty:,.0f}원이 하드캡 {HARD_CAP_KRW:,.0f}원을 넘는다")
    return price, qty


def fetch_market_rules(market: str) -> dict:
    quote, target = market.split("-", 1)
    url = f"https://api.coinone.co.kr/public/v2/markets/{quote}/{target}"
    with urllib.request.urlopen(url, timeout=10) as r:  # noqa: S310 — 고정된 공개 API
        data = json.load(r)
    m = (data.get("markets") or [{}])[0]
    return {
        "price_unit": float(m.get("price_unit") or 0),
        "qty_unit": float(m.get("qty_unit") or 0),
        "min_order": float(m.get("min_order_amount") or 0),
        "trade_ok": int(m.get("trade_status", 0)) == 1 and int(m.get("maintenance_status", 1)) == 0,
    }


def _qty(balances, currency: str) -> float:
    for b in balances:
        if b.currency == currency:
            return float(b.balance)
    return 0.0


async def main() -> int:
    access = os.environ.get("COINONE_ACCESS_KEY", "")
    secret = os.environ.get("COINONE_SECRET_KEY", "")
    do_fill = os.environ.get("COINONE_REAL_FILL", "") == "1"
    if not (access and secret):
        print("COINONE_ACCESS_KEY / COINONE_SECRET_KEY 가 없습니다.")
        return 2
    quote, target = MARKET.split("-", 1)

    from app.adapters.coinone_adapter import CoinoneAdapter
    ad = CoinoneAdapter()
    print(f"코인원 실계좌 {MARKET} — 체결 테스트: {'ON' if do_fill else 'OFF(접수/취소만)'}")
    try:
        try:
            rules = fetch_market_rules(MARKET)
            record("1.마켓 규칙", rules["trade_ok"] and rules["price_unit"] > 0,
                   f"호가 {rules['price_unit']:g} · 수량 {rules['qty_unit']:g} · 최소 {rules['min_order']:,.0f}원")
        except Exception as e:  # noqa: BLE001
            record("1.마켓 규칙", False, f"{type(e).__name__}: {e}")
            return 1
        if not rules["trade_ok"]:
            return 1

        ok = await ad.connect(access, secret)
        record("2.키 연결", bool(ok), "" if ok else "키 확인 필요")
        if not ok:
            return 1

        bals = await ad.get_balance()
        krw = 0.0
        for b in bals:
            if b.currency == quote:
                krw = float(b.balance) - float(b.locked)
        coin_before = _qty(bals, target)
        record("3.잔고 조회", True, f"{quote} 가용 {krw:,.0f} · {target} {coin_before:.8f}")

        ob = await ad.get_orderbook(MARKET)
        units = getattr(ob, "orderbook_units", []) or []
        bid = units[0].bid_price if units else 0.0
        price, qty = plan_no_fill_order(bid, rules["price_unit"], rules["qty_unit"], rules["min_order"])
        if krw < price * qty * 1.01:
            record("4.지정가 매수 접수", False, f"가용 {quote} 부족 ({krw:,.0f} < {price * qty:,.0f})")
            return 1
        # 어댑터의 호가 내림이 공식 규칙과 같은가 — 다르면 고객 지정가가 거절된다.
        aligned = CoinoneAdapter._align_price(price)
        record("4a.어댑터 호가표 = 거래소 규칙", aligned == price, f"{price:,.0f} → {aligned:,.0f}")

        r = await ad.buy_limit(MARKET, price, qty)
        record("4.지정가 매수 접수", r.success,
               f"{price:,.0f} × {qty:.8f} = {price * qty:,.0f}원 · 주문번호 {r.order_id}" if r.success else r.message)
        if not r.success:
            return 1
        order_id = r.order_id

        await asyncio.sleep(1.0)
        opens = await ad.get_open_orders(MARKET)
        mine = [o for o in opens if o.order_id == order_id]
        record("5.미체결 목록에 보임", bool(mine),
               f"잔량 {mine[0].remaining_volume:.8f}" if mine else f"미체결 {len(opens)}건 중 없음")

        c = await ad.cancel_order(order_id, MARKET, "bid")
        record("6.취소", c.success, "" if c.success else c.message)

        await asyncio.sleep(1.0)
        opens2 = await ad.get_open_orders(MARKET)
        still = any(o.order_id == order_id for o in opens2)
        record("7.취소 후 미체결에서 사라짐", not still, "★아직 남아 있다 — 앱에서 직접 취소 필요★" if still else "")

        if do_fill:
            buy = await ad.buy_market(MARKET, NOTIONAL_KRW)
            record("8.시장가 매수", buy.success,
                   f"{NOTIONAL_KRW:,.0f}원 · 주문번호 {buy.order_id}" if buy.success else buy.message)
            if buy.success:
                bought = 0.0
                for _ in range(10):
                    await asyncio.sleep(1.0)
                    bought = floor_to_unit(_qty(await ad.get_balance(), target) - coin_before, rules["qty_unit"])
                    if bought > 0:
                        break
                record("9.체결 수량 잔고 반영", bought > 0, f"+{bought:.8f} {target}")
                if bought > 0:
                    sell = await ad.sell_market(MARKET, bought)
                    record("10.시장가 매도 원복", sell.success,
                           f"-{bought:.8f} {target}" if sell.success
                           else f"{sell.message} — ★{bought:.8f} {target} 가 계좌에 남아 있다★")
                    await asyncio.sleep(2.0)
                    left = _qty(await ad.get_balance(), target) - coin_before
                    record("11.보유 원상복귀", abs(left) * bid < 10, f"차이 {left:.8f} {target}")
    finally:
        try:
            await ad.disconnect()
        except Exception:  # noqa: BLE001
            pass

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nRESULT: {passed}/{len(results)} PASS")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
