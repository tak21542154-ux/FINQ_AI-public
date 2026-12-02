#!/usr/bin/env python3
"""미국장 개장 검증 — 장중에만 확인할 수 있는 것들.

★핵심 질문★ KIS 해외 시세가 **실시간인가 지연인가.** KIS 해외 실시간 시세는 별도
신청 사항이라, 응답만으로는 구분할 수 없다. 그래서 코드에서는 보수적으로
`delayed=True` 로 두었다(2026-08-24). 이 스크립트는 **장중에 값이 실제로 움직이는지**
표본을 떠서 근거를 만든다 — 근거 없이 라벨을 바꾸지 않기 위해서다.

★처음에 이 판독 기준을 틀리게 썼다(2026-08-24)★
  "값이 계속 바뀌면 실시간" 이라고 적었는데 **틀렸다.** 지연 시세도 매분 바뀐다 —
  15분 전 값을 보여줄 뿐 얼어붙지 않는다. 움직임은 실시간의 증거가 아니다.

판독(지금 기준):
  · 값이 고정이다                → 시세가 흐르지 않는다(연결 문제). 확실한 실패.
  · 값이 움직인다                → 흐르고는 있다. **실시간인지는 알 수 없다.**
  · 개장 직후 거래량이 0 에 가깝다 → 지연 의심(정규장 거래가 아직 안 보이는 것).

  ★실시간 여부는 이 스크립트로 확정할 수 없다★ 확정하려면 같은 시각의
  실시간 소스와 값을 맞대봐야 하는데, 우리에게 그런 해외 소스가 없다.
  그래서 코드의 `delayed=True` 는 그대로 둔다 — 증명하지 못한 것을 사실처럼
  말하지 않는다(§178).

실행: python scripts/verify_us_open.py [--samples 5 --interval 60]
"""
from __future__ import annotations

import argparse
import asyncio
import os
import pathlib
import sys
import time
from datetime import datetime, timedelta, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

try:
    from scripts._env import load as _load_env
    _load_env()
except Exception:  # noqa: BLE001
    pass

os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{(ROOT / '_verify_us.db').as_posix()}")

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

KST = timezone(timedelta(hours=9))
TEST_USER_ID = 999_201
SYMBOL = "AAPL"
results: list[tuple[str, bool, str]] = []


def record(step: str, ok: bool, detail: str = "") -> None:
    results.append((step, ok, detail))
    print(f"  [{'OK  ' if ok else '실패'}] {step:<26} {detail}")


async def sample_liveness(n: int, gap: int) -> None:
    """가격·거래량이 실제로 움직이는지 표본을 뜬다."""
    from app.adapters.hantu_broker import fetch_overseas_quote

    print(f"\n  ── 실시간 여부 실측 ({n}회 · {gap}초 간격) ──")
    seen: list[tuple[float, float | None]] = []
    for i in range(n):
        q = await asyncio.to_thread(fetch_overseas_quote, SYMBOL, "NAS")
        if not q.get("available"):
            record("2b.실시간 여부", False, f"조회 실패 — {q.get('notice')}")
            return
        price, vol = float(q["price"]), q.get("volume")
        seen.append((price, vol))
        print(f"     {i+1}/{n}  {datetime.now(KST):%H:%M:%S}  ${price:,.2f}"
              f"  누적거래량 {vol:,.0f}" if vol else
              f"     {i+1}/{n}  {datetime.now(KST):%H:%M:%S}  ${price:,.2f}")
        if i < n - 1:
            await asyncio.sleep(gap)

    prices = {p for p, _v in seen}
    vols = [v for _p, v in seen if v is not None]
    moved = len(prices) > 1 or len(set(vols)) > 1
    span = (n - 1) * gap
    # ★'움직인다' 를 '실시간' 이라고 부르지 않는다★ 지연 시세도 매분 바뀐다.
    record("2b.시세 흐름", moved,
           f"{span}초 동안 가격 {len(prices)}종·거래량 {len(set(vols))}종 관측 — "
           f"{'흐른다' if moved else '고정(연결 문제)'}")
    if moved:
        grew = vols[-1] - vols[0] if len(vols) >= 2 else 0
        print(f"     누적거래량 {span}초 동안 +{grew:,.0f}주")
        print("     ↑ 흐르고 있다는 것까지만 말할 수 있다. **실시간인지 지연인지는")
        print("       이 관측으로 구분되지 않는다** — 지연 시세도 매분 바뀐다.")
        print("       확정하려면 같은 시각의 실시간 소스와 맞대봐야 하는데 없다.")
        print("       그래서 코드의 delayed=True 는 그대로 둔다.")


async def run(samples: int, gap: int) -> int:
    now = datetime.now(KST)
    from app.services import market_hours

    sess = market_hours.session("us_stock")
    print(f"=== 미국장 개장 검증 ({now:%H:%M} KST · {sess.label}) ===")
    if not sess.is_open:
        print("  ※ 지금은 장중이 아니다. 아래 결과는 '장중 검증' 이 아니다.")

    import httpx
    try:
        async with httpx.AsyncClient(timeout=180) as c:
            r = await c.get("https://alpha-system-backend.onrender.com/health")
        d = r.json()
        record("1.백엔드+DB", d.get("status") == "ok" and d.get("db") == "ok",
               f"commit={d.get('commit','')[:8]}")
    except Exception as e:  # noqa: BLE001
        record("1.백엔드+DB", False, f"{type(e).__name__}: {str(e)[:60]}")

    from app.services import paper_trading_service as pts

    snap = await pts.snapshot(SYMBOL, market="us_stock")
    if snap is None or snap.last_price <= 0:
        record("2.해외 시세", False, f"{SYMBOL} 시세 없음")
        return 1
    record("2.해외 시세", True,
           f"{SYMBOL} ${snap.last_price:,.2f} · 출처 {snap.source}"
           f" · {'지연 표기' if snap.delayed else '실시간 표기'}")
    record("2c.거래시간 판정", True, f"{sess.label} · 거래일 {market_hours.trading_date('us_stock')}")

    if sess.is_open:
        await sample_liveness(samples, gap)

    from app.db.database import Base, SessionLocal, engine
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        cfg = pts.market_config("us_stock")
        pts.reset_account(db, TEST_USER_ID, seed_cash=float(cfg["seed_cash"]),
                          market="us_stock")
        db.commit()
        buy = await pts.place_order(db, TEST_USER_ID, SYMBOL, "buy", 1,
                                    order_type="시장가", market="us_stock")
        db.commit()
        if not buy.get("ok"):
            if not sess.is_open:
                record("3.모의 매수", True, "장외라 정상 거부됨")
                print("\n  ※ 장중이 아니라 여기까지만 검증했다. 22:30~05:00 에 다시 돌릴 것.")
                return 0
            record("3.모의 매수", False, str(buy.get("reason"))[:70])
            return 1
        record("3.모의 매수", True, f"1주 @ ${buy.get('avg_price', 0):,.2f}")
        sell = await pts.place_order(db, TEST_USER_ID, SYMBOL, "sell", 1,
                                     order_type="시장가", market="us_stock")
        db.commit()
        record("4.모의 매도", bool(sell.get("ok")),
               f"1주 @ ${sell.get('avg_price', 0):,.2f}" if sell.get("ok")
               else str(sell.get("reason"))[:70])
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
    ap.add_argument("--samples", type=int, default=5, help="실시간 여부 표본 수")
    ap.add_argument("--interval", type=int, default=60, help="표본 간격(초)")
    a = ap.parse_args()
    rc = asyncio.run(run(a.samples, a.interval))
    try:
        (ROOT / "_verify_us.db").unlink(missing_ok=True)
    except Exception:  # noqa: BLE001
        pass
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
