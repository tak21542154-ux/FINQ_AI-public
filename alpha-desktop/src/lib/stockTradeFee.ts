/**
 * stockTradeFee — 국내주식 주문패널이 쓰는 **매수 수수료 한 벌** (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³).
 *
 * ★왜 있나(실측 — 추측 0건)★
 * `OrderPanel.tsx` 는 수량 칸 바로 아래에 「수수료 (0.015%)」를 **고객에게 보여주면서**,
 * 그 아래 [10%]·[25%]·[50%]·[100%] 버튼의 셈(`stockPctQty` 매수 갈래)에서는
 * `Math.floor((deposit * pct/100) / price)` 로 **수수료를 한 푼도 세지 않았다.**
 * 그래서 [100%] 는 예수금을 **꽉 채우는** 주수를 넣었고, 같은 화면이 그 아래에서
 * 「수수료 N원」을 더 얹어 보여 줬다 — 예상 금액 + 수수료 > 예수금. 화면 스스로
 * 모순된 두 수를 말하고 있었고, 그 주문은 증권사가 「주문가능금액 부족」으로 되돌린다.
 *
 * 요율은 **새로 짓지 않았다** — 그 화면이 이미 고객에게 말하고 있던 0.015% 를 여기로
 * 옮겨 왔고, 표시 줄과 셈이 **같은 상수 하나**를 읽는다(둘이 갈라질 수 없다).
 * 폰 쪽 짝(`alpha-mobile/src/lib/buyMaxQtyFill.ts` 의 `maxBuyableQty`)이 이미 같은
 * 규칙을 쓴다 — 한 제품이 같은 물음에 두 가지로 답하지 않게 맞췄다.
 *
 * ★이 수가 재지 **않은** 것★ 고객의 증권사·계좌 등급에 따라 실제 요율은 다를 수 있다.
 * 마지막 판정은 증권사가 한다 — 여기서는 이 앱이 이미 말하고 있는 요율로만 셈한다.
 */

/** 이 화면이 고객에게 이미 보여 주고 있던 매수 수수료율. */
export const STOCK_FEE_RATE = 0.00015

/** 화면에 적히는 라벨. 표시 줄과 셈이 같은 글자를 쓰도록 여기 둔다. */
export const STOCK_FEE_LABEL = '0.015%'

/**
 * ★위 「이 수가 재지 않은 것」을 **고객에게도** 적는 한 줄★ (2026-09-24, 조각 ⓟ¹ᵐ²ᶠ)
 *
 * 그 사정은 이 파일 머리주석에만 적혀 있었다 — **개발자만 읽는 자리**다. 그런데
 * 이 요율로 센 수(`maxStockBuyQty`)는 확인창에서 「살 수 있는 것은 최대 N주입니다」라고
 * 고객에게 **단언**으로 나간다. 0.015% 는 이 화면이 적고 있는 값일 뿐이고, 고객의
 * 증권사·계좌 등급에 따라 실제 요율은 이보다 높을 수 있다 — 그러면 그 N주도 증권사가
 * 「주문가능금액 부족」으로 되돌린다. 고객은 앱이 된다고 한 수를 그대로 냈다가
 * 거절당하고, 왜인지 읽을 자리가 0곳이었다(§178 — 우리가 모르는 것을 아는 척하지 않는다).
 *
 * ★새 어휘를 짓지 않았다★ 뒷 토막은 폰 `buyMaxQtyFill.BUY_MAXQTY_SCOPE_NOTE` 와
 * **한 글자도 같다**. 앞 토막만 기기에 실재하는 자리를 가리킨다(`ᵈʳᵛ-n` 규약) —
 * 폰은 「이 앱의 확인창과 같은」이고, PC 는 그 문장 자체가 확인창에 서므로 수수료율을
 * 이미 적고 있는 **주문패널의 「수수료 (0.015%)」 줄**(`OrderPanel.tsx:672`)을 가리킨다.
 */
export const STOCK_FEE_SCOPE_NOTE =
  `수수료는 이 화면이 적는 ${STOCK_FEE_LABEL} 로 셈했습니다 — 증권사 실제 요율이 ` +
  '이보다 높으면 한 주가 모자랄 수 있고, 그때는 증권사가 거절합니다.'

/**
 * 원화 매수 수수료. **내림**이다 — 종전 표시 줄(`Math.floor(estAmount * 0.00015)`)이
 * 쓰던 그 식 그대로다. 셈이 표시보다 크게 잡으면 살 수 있는 주식을 못 사게 막는다.
 */
export function stockTradeFee(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  return Math.floor(amount * STOCK_FEE_RATE)
}

/** 수수료까지 얹은 총 매수금액. */
export function stockBuyTotal(qty: number, price: number): number {
  const amount = qty * price
  return amount + stockTradeFee(amount)
}

/**
 * 이 예산으로 살 수 있는 **최대 정수 주수**. 못 사면 0.
 *
 * 연속식(`budget / (price * (1 + 요율))`)으로 한 번에 내려온 뒤, 화면이 실제로 쓰는
 * **내림된 수수료** 기준으로 한 칸만 보정한다(내림 때문에 한 주 차이가 날 수 있다).
 * 루프를 돌지 않으므로 금액이 아무리 커도 시간이 늘지 않는다.
 */
export function maxStockBuyQty(budget: number, price: number): number {
  if (!Number.isFinite(budget) || !Number.isFinite(price)) return 0
  if (!(budget > 0) || !(price > 0)) return 0
  let q = Math.floor(budget / (price * (1 + STOCK_FEE_RATE)))
  if (!Number.isFinite(q) || q < 0) return 0
  if (q > 0 && stockBuyTotal(q, price) > budget) q -= 1
  if (stockBuyTotal(q + 1, price) <= budget) q += 1
  return q
}
