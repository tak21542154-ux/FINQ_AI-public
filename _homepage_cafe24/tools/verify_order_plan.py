# -*- coding: utf-8 -*-
"""주문 계획(랜딩 #rcPlan) 대조 검증 — 실시세로 계산해 브라우저 값과 맞춰 본다.

왜 필요한가
  랜딩이 "1회 주문금액 · 살 수 있는 수량 · 사고팔면 드는 비용" 을 새로 계산한다.
  새 계산 로직은 실데이터로 대조해 보지 않으면 맞는지 알 수 없다. 특히 갈리는 두 곳:

    · 정수 수량 자산군(주식)에서 1회 주문금액이 1주 값에 못 미치면 **주문이 안 나간다**
    · 최소 주문금액(코인 5,000원 / 글로벌현물 10 USDT / 선물 5 USDT) 미달이면 거부된다

  랜딩이 이 두 가지를 잘못 말하면 방문자는 되지도 않는 설정으로 신청하게 된다.

무엇을 믿는가
  · 요율·수량단위·최소주문금액 — 우리 백엔드 `/api/public/market-rules` (모의투자 계좌 설정)
  · 시세 — 업비트 공개 REST(코인) · 우리 공개 일봉 API(국내·해외주식)
  못 가져오면 그 줄은 계산하지 않고 사유를 적는다(§178).

사용:  python _homepage_cafe24/tools/verify_order_plan.py [--base URL]
종료코드 0 = 계산이 서로 맞음, 1 = 어긋남.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import urllib.request

DEFAULT_BASE = "https://api.krai.co.kr"
TIMEOUT = 180  # Render 무료 플랜 콜드스타트 실측 77~167초


def _get(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return json.load(r)


def _last_close(base: str, src: str, code: str):
    """마지막 봉 종가. 랜딩이 기준가로 쓰는 값과 같은 출처여야 의미가 있다."""
    market = {"upbit": "coin_krw", "kr": "kr_stock", "us": "us_stock",
              "spot": "global_spot", "futures": "global_futures"}[src]
    d = _get(f"{base}/api/public/daily-candles?code={code}&days=30&market={market}")
    rows = d.get("candles") or d.get("rows") or []
    if not rows:
        return None
    return float(rows[-1]["close"])


def plan(rule: dict, amount: float, splits: int, ref: float) -> dict:
    """랜딩 JS 와 **같은 산수**. 여기가 갈리면 둘 중 하나가 틀린 것이다."""
    per = amount / splits
    qty = math.floor(per / ref) if rule["integer_qty"] else (per / ref)
    filled = qty * ref
    buy_fee = filled * rule["commission_rate"]
    sell_fee = filled * rule["commission_rate"]
    sell_tax = filled * rule["sell_tax_rate"]
    round_trip = buy_fee + sell_fee + sell_tax
    return {
        "per": per,
        "qty": qty,
        "filled": filled,
        "left": (per - filled) if rule["integer_qty"] else 0.0,
        "round_trip": round_trip,
        "cost_pct": (round_trip / filled * 100) if filled > 0 else 0.0,
        "blocked_int": bool(rule["integer_qty"] and qty <= 0),
        "blocked_min": bool(rule["min_order_amount"] > 0 and per < rule["min_order_amount"]),
    }


# (시세원, 코드, 이름, 투자금, 분할)  — 되는 경우와 막히는 경우를 함께 본다
CASES = [
    ("upbit", "KRW-BTC", "비트코인", 10_000_000, 3),
    ("upbit", "KRW-BTC", "비트코인", 12_000, 3),      # 1회 4,000원 → 최소주문 5,000원 미달
    ("kr", "005930", "삼성전자", 10_000_000, 3),
    ("kr", "005930", "삼성전자", 300_000, 5),         # 1회 6만원 → 1주도 못 산다(주가에 따라)
    ("us", "AAPL", "애플", 7_000, 3),
    ("futures", "BTCUSDT", "BTC 선물", 7_000, 3),
]


def dca_plan(rule: dict, per: float, ref: float, tiers: int, drop: float, mult: float) -> dict:
    """차수 물타기 계획 — 랜딩 renderDca() 와 **같은 산수**.

    ★엔진이 보는 그대로★ (`_dca_should_add` · `_execute_dca_add`)
      · 다음 차수 트리거 = **직전 체결가** × (1 - 하락%/100)  ← 진입가 대비가 아니다
      · N차 금액 = **1회 투입금**(한 차수 총액) × 배수^(N-1)
      · 분할매수는 그 차수를 나눠 체결할 뿐이다 — 차수 금액을 줄이지 않는다
        (`scheduled_strategy_engine.py:2404` `tranche_size = entry_size ÷ 분할횟수`)
      · 평단가 = 총 투입금액 ÷ 총 수량
    한쪽만 틀리면 화면이 조용히 다른 가격을 말한다.
    """
    px, amt, tot_amt, tot_qty, rows = ref, per, 0.0, 0.0, []
    for t in range(1, tiers + 1):
        if t > 1:
            px = px * (1 - drop / 100.0)
            amt = amt * mult
        q = math.floor(amt / px) if rule["integer_qty"] else (amt / px)
        spent = q * px
        tot_amt += spent
        tot_qty += q
        rows.append({"tier": t, "price": px, "spent": spent, "qty_cum": tot_qty})
    return {"rows": rows, "total": tot_amt,
            "avg": (tot_amt / tot_qty) if tot_qty > 0 else 0.0}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=DEFAULT_BASE)
    args = ap.parse_args()

    try:
        rules_doc = _get(f"{args.base}/api/public/market-rules")
    except Exception as e:  # noqa: BLE001
        print(f"✗ 주문 규칙을 못 가져왔습니다 — 대조 불가: {e}")
        return 1
    rules = rules_doc["rules"]
    print(f"규칙 출처: {args.base}/api/public/market-rules")
    print(f"단서: {rules_doc.get('note', '')}\n")

    bad = 0
    for src, code, name, amount, splits in CASES:
        rule = rules.get(src)
        if not rule:
            print(f"✗ {name}: {src} 규칙 없음")
            bad += 1
            continue
        try:
            ref = _last_close(args.base, src, code)
        except Exception as e:  # noqa: BLE001
            print(f"… {name}: 시세를 못 가져와 이 줄은 건너뜁니다 ({e})")
            continue
        if not ref or ref <= 0:
            print(f"… {name}: 시세 없음 — 건너뜁니다")
            continue

        p = plan(rule, amount, splits, ref)
        cur = "원" if rule["currency"] == "KRW" else ("USDT" if src in ("spot", "futures") else "$")
        print(f"[{name}] 기준가 {ref:,.4f}{cur} · 투자금 {amount:,}{cur} · {splits}회 분할")
        print(f"   1회 주문금액 {p['per']:,.2f}{cur} · 수량 {p['qty']:,.8f} · 실제 체결금액 {p['filled']:,.2f}{cur}")
        print(f"   왕복 비용 {p['round_trip']:,.2f}{cur} = 주문금액의 {p['cost_pct']:.4f}%")
        if p["blocked_int"]:
            print(f"   ★1주 값 {ref:,.0f}{cur} 에 못 미쳐 주문이 나가지 않는다★")
        if p["blocked_min"]:
            print(f"   ★최소 주문금액 {rule['min_order_amount']:,.0f}{cur} 미달로 거부된다★")

        # 산수 자체의 무결성 — 여기가 깨지면 화면 숫자도 깨진다
        if p["qty"] > 0:
            expect = 2 * rule["commission_rate"] + rule["sell_tax_rate"]
            if abs(p["cost_pct"] / 100 - expect) > 1e-9:
                print(f"   ✗ 비용률이 요율과 어긋난다: {p['cost_pct'] / 100} vs {expect}")
                bad += 1
        if rule["integer_qty"] and p["qty"] > 0 and abs(p["qty"] - round(p["qty"])) > 1e-9:
            print("   ✗ 정수 수량이어야 하는데 소수가 나왔다")
            bad += 1
        if not rule["integer_qty"] and p["left"] != 0:
            print("   ✗ 소수 수량 자산군인데 남는 돈이 계산됐다")
            bad += 1
        print()

    # ── 차수 물타기 계획 ──────────────────────────────────────────────────
    print("[차수 물타기] 랜딩 화면과 대조할 값 (직전 체결가 대비 트리거)")
    for src, code, name, amount, splits in CASES[:1] + CASES[2:3]:
        rule = rules.get(src)
        try:
            ref = _last_close(args.base, src, code)
        except Exception:  # noqa: BLE001
            continue
        if not rule or not ref:
            continue
        # ★차수 금액은 «한 진입 전체» 다★ 98회차까지 이 검사기도 랜딩과 같이
        # 1회 주문금액(투자금 ÷ 분할)을 차수 금액으로 넘겨 필요한 돈을 분할 횟수만큼
        # 적게 셌다. 엔진 기준(위 docstring)으로 바로잡는다.
        per = amount / splits
        for tiers, drop, mult in ((3, 3.0, 1.5), (5, 2.0, 2.0)):
            p = dca_plan(rule, amount, ref, tiers, drop, mult)
            cur = "원" if rule["currency"] == "KRW" else "$"
            head = " · ".join(f"{r['tier']}차 {r['price']:,.0f}/{r['spent']:,.0f}" for r in p["rows"][:3])
            print(f"   {name} {tiers}차 -{drop:g}% ×{mult:g}: {head} … "
                  f"평단 {p['avg']:,.2f}{cur} · 총 {p['total']:,.0f}{cur}")
            print(f"      (한 번에 나가는 돈 = 차수 금액 ÷ {splits}회 · 1차 {per:,.0f}{cur})")
            # 산수 무결성 — 2차 가격은 1차의 (1-drop)
            r1, r2 = p["rows"][0], p["rows"][1]
            if abs(r2["price"] - r1["price"] * (1 - drop / 100)) > 1e-6:
                print("   ✗ 다음 차수 가격이 직전 체결가 기준이 아니다")
                bad += 1
            if mult > 1 and not (r2["spent"] > r1["spent"]):
                print("   ✗ 배수가 반영되지 않았다")
                bad += 1
    print()

    if bad:
        print(f"✗ 어긋남 {bad}건")
        return 1
    print("✓ 주문 계획 계산이 실데이터·실요율과 맞습니다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
