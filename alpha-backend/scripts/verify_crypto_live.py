#!/usr/bin/env python3
"""코인 현물·선물 라이브 검증 — 실제 거래소에서 시세/호가를 받아 파싱까지 확인한다.

코인 시장은 24시간이라 주식과 달리 언제든 검증할 수 있다.

★무엇을 검증하고 무엇을 못 하는가★ (§178)
  검증함  : 국내 3사(업비트·빗썸·코인원) + 글로벌 현물/선물(CCXT)의 **공개 시세·호가**.
            실제 거래소 응답을 우리 어댑터가 파싱해 값이 제대로 채워지는지까지 본다.
  못 함   : 잔고·주문·체결. 거래소 API 키가 필요하고 키는 고객별로 입력받는다.
            이 스크립트는 **주문을 내지 않는다** — 읽기 전용이다.

왜 필요한가: 거래소는 응답 필드명을 예고 없이 바꾼다. 단위 테스트는 우리가 적어 둔
모의 응답만 보므로 그런 변경을 절대 못 잡는다. 실제로 해외주식 어댑터에서 같은
종류의 문제(상속된 국내 TR 호출)가 라이브 확인 전까지 드러나지 않았다.

실행: python scripts/verify_crypto_live.py        (exit 0 = 전부 통과)
      python scripts/verify_crypto_live.py --json  (기계 판독용)
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

# .env 를 읽는다 — 앱을 기동하지 않는 스크립트라 자동으로 로드되지 않는다.
# override=False 라 호출자가 넘긴 환경변수가 이긴다.
try:
    from scripts._env import load as _load_env
    _load_env()
except Exception:  # noqa: BLE001
    pass
os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass


# ── 개별 검사 ────────────────────────────────────────────────────────

async def check_domestic(exchange: str, market: str = "KRW-BTC") -> dict:
    """국내 거래소 현물 — 시세 + 호가."""
    from app.adapters.crypto_factory import get_crypto_exchange
    out = {"target": f"{exchange}/{market}", "kind": "국내현물"}
    ad = get_crypto_exchange(exchange)
    try:
        t = await ad.get_ticker(market)
        if not t or t.trade_price <= 0:
            return {**out, "ok": False, "why": "현재가가 0 이하 — 파싱 실패 의심"}
        ob = await ad.get_orderbook(market)
        units = getattr(ob, "orderbook_units", []) or []
        if not units or units[0].ask_price <= 0 or units[0].bid_price <= 0:
            return {**out, "ok": False, "why": "호가 비어 있음", "price": t.trade_price}
        spread = units[0].ask_price - units[0].bid_price
        if spread < 0:
            return {**out, "ok": False, "why": f"매도호가<매수호가 (spread={spread})"}
        return {**out, "ok": True, "price": t.trade_price,
                "ask": units[0].ask_price, "bid": units[0].bid_price,
                "levels": len(units)}
    except Exception as e:  # noqa: BLE001
        return {**out, "ok": False, "why": f"{type(e).__name__}: {e}"}
    finally:
        try:
            await ad.disconnect()
        except Exception:  # noqa: BLE001
            pass


async def check_spot(exchange_id: str, symbol: str = "BTC/USDT") -> dict:
    """글로벌 현물(CCXT) — 시세 + 호가."""
    from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
    out = {"target": f"{exchange_id}/{symbol}", "kind": "글로벌현물"}
    ad = SpotCCXTAdapter(exchange_id=exchange_id)     # 키 없음 → 공개 API 경로
    try:
        t = await ad.get_ticker(symbol)
        last = float(t.get("last") or t.get("close") or 0)
        if last <= 0:
            return {**out, "ok": False, "why": "last 가 0 — 응답 필드 변경 의심",
                    "keys": sorted(list(t.keys()))[:8]}
        ob = await ad.get_orderbook(symbol, limit=5)
        asks, bids = ob.get("asks") or [], ob.get("bids") or []
        if not asks or not bids:
            return {**out, "ok": False, "why": "호가 비어 있음", "price": last}
        return {**out, "ok": True, "price": last,
                "ask": float(asks[0][0]), "bid": float(bids[0][0]),
                "levels": min(len(asks), len(bids))}
    except Exception as e:  # noqa: BLE001
        return {**out, "ok": False, "why": f"{type(e).__name__}: {e}"}
    finally:
        try:
            await ad.close()
        except Exception:  # noqa: BLE001
            pass


async def check_futures(exchange_id: str, symbol: str = "BTC/USDT:USDT") -> dict:
    """글로벌 선물(CCXT) — 시세 + 호가 + 펀딩비.

    펀딩비는 선물에만 있는 값이라, 이게 나오면 **현물이 아니라 선물 시장에
    붙었다** 는 증거가 된다(선물 심볼로 현물에 붙는 실수를 잡는다).
    """
    from app.adapters.ccxt_adapter import CCXTAdapter
    out = {"target": f"{exchange_id}/{symbol}", "kind": "글로벌선물"}
    ad = CCXTAdapter(exchange_id=exchange_id)         # 키 없음 → 공개 API 경로
    try:
        t = await ad.get_ticker(symbol)
        last = float(t.get("last") or t.get("close") or 0)
        if last <= 0:
            return {**out, "ok": False, "why": "last 가 0 — 응답 필드 변경 의심",
                    "keys": sorted(list(t.keys()))[:8]}
        ob = await ad.get_orderbook(symbol, limit=5)
        asks, bids = ob.get("asks") or [], ob.get("bids") or []
        if not asks or not bids:
            return {**out, "ok": False, "why": "호가 비어 있음", "price": last}
        # 펀딩비는 공개 티커가 줄 때만 값이 있다. 없으면 어댑터가 None 을 돌려준다 —
        # 그럴듯한 숫자를 지어내지 않는 것이 맞다(§178). 여기서도 '미제공' 이라고
        # 그대로 적고, 없다고 해서 실패로 치지 않는다(시세·호가가 본 검증 대상).
        try:
            fr = await ad.get_funding_rate(symbol)
            rate = fr.get("fundingRate") if isinstance(fr, dict) else None
            funding = "미제공" if rate is None else rate
        except Exception as e:  # noqa: BLE001
            funding = f"조회실패({type(e).__name__})"
        return {**out, "ok": True, "price": last,
                "ask": float(asks[0][0]), "bid": float(bids[0][0]),
                "funding": funding}
    except Exception as e:  # noqa: BLE001
        return {**out, "ok": False, "why": f"{type(e).__name__}: {e}"}
    finally:
        try:
            await ad.close()
        except Exception:  # noqa: BLE001
            pass


# ── 실행 ─────────────────────────────────────────────────────────────

async def run() -> list[dict]:
    checks = [
        check_domestic("upbit"),
        check_domestic("bithumb"),
        check_domestic("coinone"),
        check_spot("binance"),
        check_futures("binance"),
        check_futures("bybit"),
    ]
    try:
        return list(await asyncio.gather(*checks))
    finally:
        # public_market 은 거래소별 공개 클라이언트를 모듈 캐시에 들고 있다.
        # 서버에서는 재사용이 맞지만 스크립트는 여기서 닫아야 한다 —
        # 안 닫으면 aiohttp 가 'Unclosed connector' 를 쏟아낸다.
        try:
            from app.adapters.public_market import close_all
            await close_all()
        except Exception:  # noqa: BLE001
            pass


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true", help="결과를 JSON 으로 출력")
    args = ap.parse_args()

    results = asyncio.run(run())

    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=1))
    else:
        print("=== 코인 라이브 검증 (읽기 전용 — 주문 없음) ===")
        for r in results:
            mark = "OK  " if r["ok"] else "실패"
            line = f"  [{mark}] {r['kind']:<10} {r['target']:<26}"
            if r["ok"]:
                line += f" 현재가 {r['price']:,.4f}".rstrip("0").rstrip(".")
                if r.get("ask") and r.get("bid"):
                    line += f" | 매도 {r['ask']:,.4f} 매수 {r['bid']:,.4f}"
                if r.get("funding") is not None:
                    line += f" | 펀딩 {r['funding']}"
            else:
                line += f" — {r['why']}"
            print(line)
        ok = sum(1 for r in results if r["ok"])
        print(f"\n  통과 {ok}/{len(results)}")
        print("  ※ 잔고·주문·체결은 거래소 키가 있어야 검증 가능 — 여기서는 확인하지 않았다.")

    return 0 if all(r["ok"] for r in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
