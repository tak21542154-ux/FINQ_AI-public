#!/usr/bin/env python3
"""국내장 개장 검증 — 장중에만 확인할 수 있는 것들을 한 번에.

★왜 따로 있는가★ 장외에는 국내주식 시세가 일봉(전일 종가)으로만 오고, KIS 모의
서버는 주문을 아예 받지 않는다("모의투자 영업일이 아닙니다"). 그래서 국내주식
경로는 **평일 09:00~15:30 에만** 실제로 검증된다. 그 시간에 돌릴 것을 모아 둔다.

검증 항목:
  1. 백엔드 생존 + DB
  2. 국내주식 실시간 시세가 우리 API 로 흐르는가 (일봉이 아니라 실시간인지까지)
  3. 자체 모의투자 국내주식 왕복 (실시간 시세로 매수→보유→매도)
  4. KIS 모의계좌 실주문 왕복 — 이건 별도 스크립트 안내만 한다(토큰 제한 때문)

★KIS 토큰은 1분에 1회 제한★ 이 스크립트는 KIS 토큰을 쓰지 않는다. 모의계좌
실주문은 verify_kis_mock.py 를 따로 돌린다 — 연달아 돌리면 rate-limit 에 걸려
'앱키/시크릿 확인 필요' 로 오진하기 쉽다.

실행: python scripts/verify_market_open.py
"""
from __future__ import annotations

import asyncio
import os
import sys
import pathlib
from datetime import datetime, timezone, timedelta

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# ★.env 를 읽는다★ main.py 는 기동 시 load_dotenv 를 하지만 이 스크립트는
#   앱을 기동하지 않는다. 그래서 KIS 시세 키가 없는 것처럼 보여, 실제로는
#   되는 호가 연동을 '키 미설정' 으로 오진했다(2026-08-24 실측).
try:
    from dotenv import load_dotenv as _load_dotenv
    _load_dotenv(ROOT / ".env")
except Exception:  # noqa: BLE001
    pass
os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{(ROOT / '_verify_open.db').as_posix()}")

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

KST = timezone(timedelta(hours=9))
TEST_USER_ID = 999_101
SYMBOL = "005930"          # 삼성전자
results: list[tuple[str, bool, str]] = []


def record(step: str, ok: bool, detail: str = "") -> None:
    results.append((step, ok, detail))
    print(f"  [{'OK  ' if ok else '실패'}] {step:<26} {detail}")


def market_state() -> tuple[bool, str]:
    """지금이 국내 정규장인지. 휴장일은 판단하지 않는다 — 시세로 드러난다."""
    now = datetime.now(KST)
    if now.weekday() >= 5:
        return False, f"주말({now:%a})"
    m = now.hour * 60 + now.minute
    if 9 * 60 <= m <= 15 * 60 + 30:
        return True, f"정규장 {now:%H:%M}"
    return False, f"장외 {now:%H:%M}"


async def run() -> int:
    open_now, when = market_state()
    print(f"=== 국내장 개장 검증 ({when}) ===")
    if not open_now:
        print("  ※ 지금은 장중이 아니다. 시세는 일봉으로 오고 주문은 거부된다 —")
        print("     아래 결과는 '장중 검증' 이 아니므로 통과해도 근거가 되지 않는다.")

    # 1. 백엔드 + DB
    import httpx
    try:
        async with httpx.AsyncClient(timeout=180) as c:
            r = await c.get("https://alpha-system-backend.onrender.com/health")
        d = r.json()
        ok = d.get("status") == "ok" and d.get("db") == "ok"
        record("1.백엔드+DB", ok, f"status={d.get('status')} db={d.get('db')} commit={d.get('commit','')[:8]}")
    except Exception as e:  # noqa: BLE001
        record("1.백엔드+DB", False, f"{type(e).__name__}: {str(e)[:60]}")

    # 2. 국내주식 시세 — **실시간인지 일봉인지까지** 본다
    from app.services import paper_trading_service as pts
    snap = await pts.snapshot(SYMBOL, market="kr_stock")
    if snap is None or snap.last_price <= 0:
        record("2.국내 시세", False, f"{SYMBOL} 시세 없음")
        return 1
    live = not snap.delayed and snap.source != "fdr_daily"
    record("2.국내 시세", True,
           f"{SYMBOL} {snap.last_price:,.0f}원 · 출처 {snap.source}"
           f" ({'실시간' if live else '일봉/지연'})")
    if open_now and not live:
        record("2b.실시간 여부", False,
               "장중인데 일봉이 온다 — KIS 실시간 캐시가 비어 있을 수 있다")

    # 2c. 거래시간 판정이 실제 시각과 맞는가
    #   ★이 검증이 필요한 이유★ 시간표를 코드에 박아 두었으므로, 판정이
    #   실제 개장 여부와 어긋나면 장중에 주문이 거부되거나 장외에 체결된다.
    from app.services import market_hours
    sess = market_hours.session("kr_stock")
    record("2c.거래시간 판정", sess.is_open == open_now,
           f"판정={'장중' if sess.is_open else '장외'} · 실제={'장중' if open_now else '장외'}"
           f" · {sess.label}")

    # 2d. 국내 호가가 실제로 붙는가
    #   ★왜 확인하나★ 호가가 없으면 시장가가 현재가에 정확히 체결된다. 모의가
    #   실전보다 유리해지는 지점이라 '되는 줄 알았는데 안 되고 있었다' 가 제일 나쁘다.
    #   시세 전용 키(KIS_APP_KEY/KIS_APP_SECRET)가 있어야 동작한다.
    if open_now:
        from app.adapters.hantu_broker import fetch_orderbook
        book = fetch_orderbook(SYMBOL)
        record("2d.국내 호가 연동", bool(book.get("available")),
               f"{len(book.get('asks') or [])}호가/{len(book.get('bids') or [])}호가"
               f" · {book.get('notice')}")
        if not book.get("available"):
            print("     ↑ 호가 없이도 체결은 된다(현재가 단일가). 다만 시장가가")
            print("       실전보다 유리하게 체결된다 — 슬리피지가 재현되지 않는다.")

    # 3. 자체 모의투자 국내주식 왕복
    from app.db.database import Base, engine, SessionLocal
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        cfg = pts.market_config("kr_stock")
        seed = float(cfg["seed_cash"])
        pts.reset_account(db, TEST_USER_ID, seed_cash=seed, market="kr_stock")
        db.commit()

        buy = await pts.place_order(db, TEST_USER_ID, SYMBOL, "buy", 1,
                                    order_type="시장가", market="kr_stock")
        db.commit()
        if not buy.get("ok"):
            # ★장외 거부는 결함이 아니라 올바른 동작이다★ 실패로 적으면
            #   고쳐야 할 것이 있는 것처럼 보인다. 사실대로 구분해 적는다.
            if not open_now:
                record("3.모의 매수", True,
                       f"장외라 정상 거부됨 — {str(buy.get('reason'))[:50]}")
                print()
                print("  ※ 장중이 아니라 여기까지만 검증했다. 09:00~15:30 에 다시 돌릴 것.")
                return 0
            record("3.모의 매수", False, str(buy.get("reason") or buy)[:70])
            return 1
        record("3.모의 매수", True,
               f"1주 @ {buy.get('avg_price', 0):,.0f}원 (수수료 {buy.get('commission', 0):,.0f}원)")

        pf = await pts.get_portfolio(db, TEST_USER_ID, "kr_stock")
        held = next((h for h in (pf.get("holdings") or [])
                     if str(h.get("code")) == SYMBOL), None)
        record("4.보유 반영", held is not None,
               f"평가 {held.get('eval_amount', 0):,.0f}원" if held else "보유목록에 없음")

        sell = await pts.place_order(db, TEST_USER_ID, SYMBOL, "sell", 1,
                                     order_type="시장가", market="kr_stock")
        db.commit()
        record("5.모의 매도", bool(sell.get("ok")),
               f"1주 @ {sell.get('avg_price', 0):,.0f}원 "
               f"(세금 {sell.get('tax', 0):,.0f}원)" if sell.get("ok")
               else str(sell.get("reason") or sell)[:70])
    finally:
        db.close()
        try:
            from app.adapters.public_market import close_all
            await close_all()
        except Exception:  # noqa: BLE001
            pass

    print()
    print("  ※ KIS 모의계좌 실주문은 별도로 돌린다(토큰 1분 1회 제한):")
    print("     KIS_APP_KEY/_SECRET/_ACCOUNT_NO 를 KIS_MOCK_*_B 로 두고")
    print("     python scripts/verify_kis_mock.py")
    print("     ※ 계좌 B 만 예수금이 있다(A·C 는 0원 — 장중에도 매수 불가).")

    ok = sum(1 for _, o, _ in results if o)
    print(f"\n  RESULT: {ok}/{len(results)} PASS")
    return 0 if all(o for _, o, _ in results) else 1


def main() -> int:
    rc = asyncio.run(run())
    try:
        (ROOT / "_verify_open.db").unlink(missing_ok=True)
    except Exception:  # noqa: BLE001
        pass
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
