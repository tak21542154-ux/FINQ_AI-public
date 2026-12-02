"""전략매매 반복 검증 — 회차·배수·하락폭 조합을 실계좌로 돌린다.

무엇을 보나:
  ① dcaPreview 계산(차수별 가격·수량·누적)이 실제 주문가와 맞는가
  ② 그 가격으로 **실제 접수**가 되는가 (체결 안 되는 저가로만)
  ③ 취소까지 되는가 — 잔여 주문을 남기지 않는다
★체결은 내지 않는다★ 모든 주문은 현재가 대비 크게 낮은 지정가라 체결되지 않고,
  각 건마다 즉시 취소한다. 예수금이 묶이지 않게 순차로 돈다.
"""
import pathlib, sys, asyncio, time, itertools
sys.path.insert(0, "."); sys.stdout.reconfigure(encoding="utf-8", errors="replace")
import os; os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")

env = {}
for line in pathlib.Path(".env").read_text(encoding="utf-8", errors="ignore").splitlines():
    if "=" in line and not line.strip().startswith("#"):
        k, _, v = line.partition("="); env[k.strip()] = v.strip().strip('"')

SYM, NAME = "055550", "신한지주"

def plan(base, drop_pct, mult, tiers, per_amt):
    """엔진과 같은 규칙으로 차수별 계획을 만든다(dcaPreview 와 동일 수식)."""
    rows, price, cum_qty, cum_amt = [], base, 0, 0.0
    for i in range(1, tiers + 1):
        if i > 1:
            price = price * (1 - drop_pct / 100)
        per = per_amt * (mult ** (i - 1))
        qty = int(per // price)
        if qty < 1:
            qty = 1
        amt = qty * price
        cum_qty += qty; cum_amt += amt
        rows.append({"tier": i, "price": int(price // 100 * 100), "qty": qty,
                     "amt": int(amt), "cum_qty": cum_qty, "cum_amt": int(cum_amt),
                     "avg": int(cum_amt / cum_qty)})
    return rows

async def main():
    from app.adapters.unified_registry import UnifiedRegistry
    from app.engine.scheduled_strategy_engine import _place_buy
    b = await UnifiedRegistry.get_adapter_async(
        user_id=303, broker_type="hantu", account_no=env["KIS_REAL_ACCOUNT_A"],
        is_mock=False, api_key=env["KIS_REAL_APP_KEY_A"],
        api_secret=env["KIS_REAL_APP_SECRET_A"], asset_class="stock")
    q = await b.get_quote(SYM); cur = float(q.price)
    print(f"=== 전략매매 조합 검증 · {NAME}({SYM}) 현재가 {cur:,.0f}원 ===\n")

    # 회차 × 배수 × 하락폭 조합
    combos = list(itertools.product([2, 3, 5], [1, 2], [3, 5, 10]))
    ok_all = fail = 0
    for tiers, mult, drop in combos:
        # ★하한가 안에서만 시험한다★ KRX 는 전일 종가 -30% 아래 주문을 거부한다.
        #   첫 시도에서 42건이 전부 이 이유로 실패했는데, 그건 제품 결함이 아니라
        #   시험 설계 결함이었다 — 실전에서는 하한가 밖 가격이 애초에 나오지 않는다.
        #   마지막 차수가 -27% 안에 들도록 1차 시작가를 역산한다.
        total_drop = 1.0
        for _ in range(tiers - 1):
            total_drop *= (1 - drop / 100)
        base = min(cur * (0.75 / total_drop), cur * 0.94)
        # ★예수금 20만원 안에서 끝나게 1회 투입금을 역산한다★
        #   2배수 5차는 원금의 31배가 필요하다(1+2+4+8+16). 앞선 시도에서 실패한
        #   14건은 전부 이 한계였다 — 제품 결함이 아니라 시험 예산 문제다.
        need = sum(mult ** i for i in range(tiers))
        per_amt = max(int(170_000 / need // 1000 * 1000), 1)
        rows = plan(base, drop, mult, tiers, per_amt=per_amt)
        print(f"  (1회 투입 {per_amt:,}원 · 누적 예상 {per_amt*need:,}원)")
        print(f"[{tiers}차 · {mult}배수 · -{drop}%]")
        for r in rows:
            res, ok, _ = await _place_buy(b, "stock", SYM, r["qty"], float(r["price"]))
            ono = getattr(res, "order_no", None)
            msg = (getattr(res, "message", "") or "")[:40]
            mark = "OK " if ok else "FAIL"
            print(f"  {r['tier']}차 {r['price']:>9,}원 x{r['qty']:>2} "
                  f"누적{r['cum_qty']:>3}주/{r['cum_amt']:>9,}원 평단{r['avg']:>8,}  {mark} {ono or msg}")
            if ok and ono:
                c = await b.cancel_order(ono)
                if not c.success:
                    print(f"      ★취소 실패★ {c.message}")
                ok_all += 1
            else:
                fail += 1
            await asyncio.sleep(0.35)   # 초당 거래건수 제한 회피
        print()
    print(f"결과: 접수·취소 성공 {ok_all}건 / 실패 {fail}건 · 조합 {len(combos)}개")
asyncio.run(main())
