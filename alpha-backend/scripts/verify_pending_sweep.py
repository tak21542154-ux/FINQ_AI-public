#!/usr/bin/env python3
"""예약주문 체결 루프 검증 — **화면을 열지 않아도 체결되는가**.

★무엇을 보는가★ `get_portfolio` 를 한 번도 부르지 않고 `sweep_once()` 만 돌려서
대기 주문이 체결되는지 본다. 예약주문 체결이 조회 시점에만 돌던 문제를 고치며
만든 루프이므로, 그 루프만으로 끝나는지가 핵심이다.

★시세 움직임에 기대지 않는다★ 처음에는 지정가를 현재가 근처에 걸어 두고 시세가
닿기를 기다렸다. 미국장에서 세 번 시도해 36번 표본을 떴는데 세 번 다 시장이 반대로
움직여 **체결을 한 번도 못 봤다**(2026-08-24). 그렇게 얻은 것은 '잘못 체결하지
않는다' 뿐이다. 시장이 협조해야 성립하는 검증은 검증이 아니다.

그래서 **이미 체결 조건을 넘어선 예약**을 계좌에 직접 넣고 sweep 을 돌린다.
주문 접수 경로(place_order)는 별도로 검증돼 있으므로 잃는 것이 없고, 그 뒤
전 구간(DB 스캔 → 거래시간 판정 → 실시세 조회 → 체결 → 저장)은 그대로 탄다.

실행: python scripts/verify_pending_sweep.py [--market crypto]
      (기본 crypto — 24시간이라 언제 돌려도 된다)
"""
from __future__ import annotations

import argparse
import asyncio
import os
import pathlib
import sys
import uuid

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

try:
    from scripts._env import load as _load_env
    _load_env()
except Exception:  # noqa: BLE001
    pass

os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{(ROOT / '_verify_sweep.db').as_posix()}")

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

TEST_USER_ID = 999_401
DEFAULT_CODE = {
    "crypto": "KRW-BTC", "kr_stock": "005930", "us_stock": "AAPL",
    "spot": "BTC/USDT", "futures": "BTC/USDT:USDT",
}
results: list[tuple[str, bool, str]] = []


def record(step: str, ok: bool, detail: str = "") -> None:
    results.append((step, ok, detail))
    print(f"  [{'OK  ' if ok else '실패'}] {step:<24} {detail}")


async def run(market: str, code: str, qty: float) -> int:
    from app.db.database import Base, SessionLocal, engine
    from app.services import market_hours, paper_pending_scheduler as sched
    from app.services import paper_trading_service as pts

    sess = market_hours.session(market)
    print(f"=== 예약주문 체결 루프 검증 ({market} / {code} / {sess.label}) ===")
    if not sess.is_open:
        print("  ※ 장외다. 이 루프는 장중에만 체결시키므로 여기서는 검증되지 않는다.")
        print("     24시간 자산군(crypto/spot/futures)으로 돌리거나 장중에 다시 돌릴 것.")
        return 0

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        cfg = pts.market_config(market)
        pts.reset_account(db, TEST_USER_ID, seed_cash=float(cfg["seed_cash"]), market=market)
        db.commit()

        buy = await pts.place_order(db, TEST_USER_ID, code, "buy", qty,
                                    order_type="시장가", market=market)
        db.commit()
        if not buy.get("ok"):
            record("1.진입 매수", False, str(buy.get("reason"))[:70])
            return 1
        record("1.진입 매수", True, f"{buy['filled_qty']} @ {buy['avg_price']:,.2f}")

        snap = await pts.snapshot(code, market=market)
        # ★이미 조건을 넘어선 매도 예약★ — 시세가 움직여 주기를 기다리지 않는다.
        limit = round(snap.last_price * 0.98, 2)
        acc = pts.load_account(db, TEST_USER_ID, market)
        held = acc.holdings.get(code)
        acc.pending_orders.append({
            "order_no": f"V{uuid.uuid4().hex[:8].upper()}", "code": code, "side": "sell",
            "qty": held.qty, "order_type": "지정가", "limit_price": limit,
            "reserved": 0.0, "created_at": "2026-01-01T00:00:00+00:00",
            "valid_date": None,
        })
        pts.save_account(db, TEST_USER_ID, acc, market)
        db.commit()
        record("2.예약 등록", True,
               f"매도 지정가 {limit:,.2f} (현재가 {snap.last_price:,.2f} — 이미 충족)")

        # ★get_portfolio 를 부르지 않는다★ 루프만으로 끝나는지가 핵심이다.
        n = await sched.sweep_once()
        acc = pts.load_account(db, TEST_USER_ID, market)
        gone = code not in acc.holdings
        record("3.루프 체결", gone and n >= 1,
               f"sweep 처리 {n}건 · 대기 {len(acc.pending_orders)}건 · "
               f"보유 {'없음' if gone else acc.holdings[code].qty}")
        if not gone:
            print("     ↑ 조건이 충족됐는데 체결되지 않았다 — 결함이다.")
            return 1

        t = acc.trades[-1]
        record("4.체결 기록", bool(t.get("closing")),
               f"매도 {t['qty']} @ {t['price']:,.2f} · 실현손익 {t['realized_pnl']:,.2f} "
               f"· closing={t.get('closing')}")
        record("5.통계 반영", acc.closed_count >= 1,
               f"청산 {acc.closed_count}건 · 승 {acc.win_count} 패 {acc.loss_count}")
        # 지정가는 '이 가격보다 나쁘게는 안 판다' 는 하한이지 체결가가 아니다.
        record("6.체결가 유리", t["price"] >= limit,
               f"지정가 {limit:,.2f} → 체결 {t['price']:,.2f} (실전과 같다)")
    finally:
        db.close()
        try:
            from app.adapters.public_market import close_all
            await close_all()
        except Exception:  # noqa: BLE001
            pass

    ok = sum(1 for _, o, _ in results if o)
    print(f"\n  RESULT: {ok}/{len(results)} PASS")
    return 0 if all(o for _, o, _ in results) else 1


async def run_liquidation(market: str, code: str, qty: float) -> int:
    """루프의 나머지 절반 — 강제청산 판정이 실장에서 도는가.

    ★여기서 확인할 수 있는 것과 없는 것을 나눈다★
      확인 가능: 레버리지 계좌가 스캔에 잡히는가 · 실시세로 평가하는가 ·
                건강한 포지션을 **잘못 청산하지 않는가** · 청산가가 말이 되는가
      확인 불가: 실제로 청산되는가 — 그러려면 시세가 진입가 대비 30% 넘게
                무너져야 한다. 그건 주문해서 만들 수 있는 상황이 아니다.
                그 절반은 단위 테스트(test_paper_pending_scheduler)가 본다.
    """
    from app.db.database import Base, SessionLocal, engine
    from app.services import market_hours, paper_pending_scheduler as sched
    from app.services import paper_trading_service as pts

    sess = market_hours.session(market)
    print(f"=== 강제청산 판정 검증 ({market} / {code} / {sess.label}) ===")
    if not sess.is_open:
        print("  ※ 장외다 — 이 루프는 장중에만 판정한다.")
        return 0

    cfg = pts.market_config(market)
    if float(cfg.get("leverage", 1.0)) <= 1.0:
        print(f"  ※ {market} 은 레버리지 자산군이 아니라 청산이 없다. futures 로 돌릴 것.")
        return 0

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        pts.reset_account(db, TEST_USER_ID, seed_cash=float(cfg["seed_cash"]), market=market)
        db.commit()
        buy = await pts.place_order(db, TEST_USER_ID, code, "buy", qty,
                                    order_type="시장가", market=market)
        db.commit()
        if not buy.get("ok"):
            record("1.레버리지 진입", False, str(buy.get("reason"))[:70])
            return 1
        acc = pts.load_account(db, TEST_USER_ID, market)
        h = acc.holdings[code]
        liq = h.liquidation_price(acc.maintenance_margin_rate)
        record("1.레버리지 진입", True,
               f"{h.qty} @ {h.avg_price:,.2f} · {h.leverage}배 · 증거금 {h.margin:,.2f}")
        record("2.청산가 산출", liq is not None and 0 < liq < h.avg_price,
               f"청산가 {liq:,.2f} (진입가 대비 {(liq / h.avg_price - 1) * 100:+.1f}%)")

        # 스캔에 잡히는가 — 예약주문이 없어도 레버리지 포지션만으로 잡혀야 한다.
        targets = await asyncio.to_thread(sched._accounts_with_pending)
        mine = [t for t in targets if t[0] == TEST_USER_ID and t[1] == market]
        record("3.스캔 포착", bool(mine) and code in (mine[0][3] if mine else set()),
               f"예약 0건인데도 레버리지 포지션으로 잡힘" if mine else "스캔에서 빠졌다")

        n = await sched.sweep_once()
        acc = pts.load_account(db, TEST_USER_ID, market)
        still = code in acc.holdings
        snap = await pts.snapshot(code, market=market)
        record("4.오청산 없음", still,
               f"현재가 {snap.last_price:,.2f} · 청산가 {liq:,.2f} — "
               f"{'유지' if still else '★청산됐다(결함)★'} (sweep 처리 {n}건)")
        print()
        print("     ※ '실제로 청산되는가' 는 여기서 볼 수 없다 — 시세가 30% 넘게")
        print("        무너져야 한다. 그 절반은 단위 테스트가 본다.")
    finally:
        db.close()
        try:
            from app.adapters.public_market import close_all
            await close_all()
        except Exception:  # noqa: BLE001
            pass

    ok = sum(1 for _, o, _ in results if o)
    print(f"\n  RESULT: {ok}/{len(results)} PASS")
    return 0 if all(o for _, o, _ in results) else 1


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--liquidation", action="store_true",
                    help="강제청산 판정을 본다(레버리지 자산군만)")
    ap.add_argument("--market", default="crypto", choices=sorted(DEFAULT_CODE))
    ap.add_argument("--code", default=None)
    ap.add_argument("--qty", type=float, default=None)
    a = ap.parse_args()
    code = a.code or DEFAULT_CODE[a.market]
    qty = a.qty if a.qty is not None else (1.0 if a.market in ("kr_stock", "us_stock") else 0.001)
    runner = run_liquidation if a.liquidation else run
    rc = asyncio.run(runner(a.market, code, qty))
    try:
        (ROOT / "_verify_sweep.db").unlink(missing_ok=True)
    except Exception:  # noqa: BLE001
        pass
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
