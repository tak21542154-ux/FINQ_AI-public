// 주문 패널 「예상 금액」 상자가 **어느 가격을 곱할지** 정하는 판정 — 순수 함수.
//
// ★왜 필요한가 — 폰은 이미 갈라 말하는데 PC 는 0곳이었다(2026-09-27 · 소스로 셌다 ·
//   추측 0건)★
//   PC `OrderPanel.tsx:237` 은 주문유형을 **한 줄도 안 보고** 곱했다 ::
//     const estAmount = (parseFloat(price) || 0) * (parseInt(qty) || 0)
//   그런데 전송은 `:338` `price: orderType === 'limit' ? p : undefined` 다 —
//   **시장가일 때 그 숫자는 주문에 실리지 않는다.** 게다가 가격 칸 자체가 시장가에서는
//   **안 그려지므로**(`:634` `orderType === 'limit' && (`) 고객은 그 수를 보지도,
//   고치지도 못한다. 그래서 시장가 화면의 「예상 금액」·「수수료」는
//     · 지정가에서 치거나 `orderPriceSeed` 가 말없이 채워 둔 **낡은 숫자**를 곱한 값이거나
//     · 그 칸이 빈 회에는 **「예상 금액 0 원 · 수수료 0 원」**
//   이었다. 실자금 주문 버튼 바로 위에서, 재 본 적 없는 수를 단정한 것이다(§178).
//
// ★폰이 같은 결함을 이미 고쳐 두었다★ `alpha-mobile/src/lib/orderConfirmAmounts.ts`
//   (2026-09-05 · 조각 ㋿¹⁹⁵ᶠ′²). 규칙도 문구도 **그 한 벌을 글자 그대로 옮긴다** —
//   같은 고객이 두 기기에서 같은 사실을 다른 말로 읽으면 둘 중 하나가 거짓이 된다.
//
// 규칙 — ★재 본 값만 곱한다(§178)★
//   1) **지정가**: 곱하는 값은 고객이 친 가격이다. 그 숫자가 실제로 주문에 실리므로
//      이 갈래는 **종전 그대로다**(계산·문구 한 줄도 안 바꿨다 — 시험이 `toBe` 로 못 박는다).
//   2) **시장가**: 곱하는 값은 친 숫자가 아니라 **시세 화면이 준 현재가**
//      (`selectedStock.price`)다.
//   3) 곱할 값이 없으면 **금액·수수료 줄을 통째로 내지 않는다.** 0원을 만들지 않고
//      왜 못 내는지 한 줄로 말한다.
//   4) 곱한 값이 실시간이 아니면(백엔드가 `price_source: 'fdr_daily'` 로 말해 준 회 —
//      브리지를 안 깐 고객은 장중에도 늘 이 갈래다) 금액 밑에서 그렇게 적는다.
//
// ★수수료율·자산군 포맷은 0줄 건드리지 않는다★ 이 파일이 정하는 것은 「어느 가격을
//   곱하는가」와 「그때 무슨 말을 하는가」 둘뿐이다.

/** 시장가인데 곱할 현재가를 아직 못 받은 회. 폰 `orderConfirmAmounts` 문장 그대로다. */
export const MARKET_ESTIMATE_NO_QUOTE_NOTE =
  '현재가를 아직 받지 못했습니다. 시장가 주문은 체결 가격이 시장에서 정해지며, ' +
  '예상 주문 금액을 미리 계산할 수 없습니다.'

/** 현재가는 있는데 수량을 아직 안 정한 회. 폰 문장 그대로다. */
export const MARKET_ESTIMATE_NO_QTY_NOTE =
  '수량을 아직 정하지 않아 주문 금액을 계산할 수 없습니다.'

/** 실시간 현재가를 곱한 회. 폰 문장 그대로다. */
export const MARKET_ESTIMATE_LIVE_NOTE =
  '시장가는 체결 가격이 시장에서 정해집니다. 위 금액은 현재가 기준 예상이며 ' +
  '실제 체결 금액과 다를 수 있습니다.'

/** 일봉 종가를 곱한 회. 폰 문장 그대로다 — 「크게 다를 수 있습니다」까지 같다. */
export const MARKET_ESTIMATE_DAILY_NOTE =
  '시장가는 체결 가격이 시장에서 정해집니다. 위 금액은 실시간 값이 아닌 일봉 종가를 ' +
  '곱한 예상이라, 실제 체결 금액과 크게 다를 수 있습니다.'

export interface OrderEstimateInput {
  /** 주문 수량. */
  qty: number
  /** 폼 「가격」 칸의 값. **지정가일 때만** 주문에 실린다. */
  price: number
  /** 시장가인가(`orderType !== 'limit'`). */
  isMarket: boolean
  /** 시세 화면이 준 현재가(`selectedStock.price`). 시장가의 「예상」은 이것만 쓸 수 있다. */
  quote?: number | null
  /**
   * 그 `quote` 가 실시간 값이 아닐 때(`selectedStockPriceSource === PRICE_SOURCE_FDR_DAILY`)
   * `true`. 그때 「현재가 기준」이라고 적으면 지연된 값을 지금 값이라 말하는 것이다(§178).
   */
  quoteDelayed?: boolean
}

export interface OrderEstimateView {
  /** 곱한 금액. `null` 이면 화면은 금액·수수료 줄을 **안 그린다**(0원을 만들지 않는다). */
  amount: number | null
  /** 금액 밑 한 줄. 할 말이 없으면 `null` — 지정가는 늘 `null` 이다(종전 그대로). */
  note: string | null
}

/** 실제로 곱해도 되는 수인가 — 유한한 양수만. `0`·음수·NaN 은 '아직 못 쟀다' 다. */
function usable(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
}

export function orderEstimateAmount(input: OrderEstimateInput): OrderEstimateView {
  const { qty, price, isMarket } = input
  if (!isMarket) {
    // ★지정가는 한 글자도 안 바뀐다★ 가격 칸이 화면에 **보이고** 그 수가 주문에
    //   실린다 — 빈 칸에 0원이 뜨는 것도 고객이 바로 위에서 이유를 본다.
    const n = (Number.isFinite(price) ? price : 0) * (Number.isFinite(qty) ? qty : 0)
    return { amount: Number.isFinite(n) ? n : 0, note: null }
  }
  if (!usable(input.quote)) {
    return { amount: null, note: MARKET_ESTIMATE_NO_QUOTE_NOTE }
  }
  if (!usable(qty)) {
    return { amount: null, note: MARKET_ESTIMATE_NO_QTY_NOTE }
  }
  return {
    amount: input.quote * qty,
    note: input.quoteDelayed ? MARKET_ESTIMATE_DAILY_NOTE : MARKET_ESTIMATE_LIVE_NOTE,
  }
}
