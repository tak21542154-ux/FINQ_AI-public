/**
 * orderConfirmCapacity — PC 국내주식 주문 확인창의 «이 수량을 낼 수 있는가» 한 줄
 * (2026-09-10, 조각 ⓟ¹ᵐ²).
 *
 * ★고치기 전에 무엇이 없었나(실측 — 추측 0건, 소스로 셌다)★
 *   `OrderPanel` 은 매수 탭에서 「매수가능 (예수금)」을, 매도 탭에서 「매도가능/보유」를
 *   **이미 재서** 기준 상자에 적고 있다(`stockOrderBasis`). [10%]~[100%] 버튼도 그 수를
 *   근거로 수량을 채운다(`stockPctQty`). 그런데 **고객이 손으로 친 수량을 그 수와 견주는
 *   자리가 0곳**이었다:
 *   · `handleSubmit`(`OrderPanel.tsx:115~`)이 막는 것은 종목 유무 · 수량 양수 ·
 *     지정가 가격 넷뿐이다.
 *   · 확인창 문구(`askText`)는 매수/매도 · 수량 · 가격 · 계좌를 **적기만** 했다.
 *   즉 보유 10주인 계좌에 1000 을 쳐도 확인창은 「매도 주문을 1,000주 … 실행할까요?」
 *   라고만 하고 [확인] 까지 그대로 갔다. 거절은 증권사가 하고, 고객은 왜 거절됐는지
 *   확인창에서 읽을 수 없었다. 폰은 같은 자리를 조각 ⓟ¹ᵐ(`3a9cc7a4e`)에서 고쳤고
 *   백로그가 「PC 는 안 셌다」로 남겨 둔 자리가 여기다.
 *
 * ★막지 않는다 — 말만 한다★ 잔고를 못 읽는 계좌(브리지 미연결·해외주식)가 있고, 우리가
 *   잰 수는 조회 «시점» 의 것이다. 이 한 줄로 주문을 막으면 낼 수 있는 고객이 못 낸다.
 *   판정은 증권사가 한다 — 문장도 「거절할 수 있습니다」까지만 말한다.
 *
 * ★새 판정도 새 요율도 짓지 않았다★ 매수는 [100%] 가 쓰는 `maxStockBuyQty`(수수료 포함)를
 *   **그대로** 부르고, 매도는 `stockPctQty` 의 매도 갈래가 쓰는 '매도가능 vs 총 보유'
 *   규칙을 그대로 따른다. 두 벌이 되면 버튼이 채운 수와 확인창이 견주는 수가 갈린다.
 *
 * ★못 잰 회에는 아무 말도 하지 않는다(§178)★ 조회 전·조회 실패·해외주식(원화 예수금도
 *   키움 보유목록도 기준이 못 된다) · **시장가 매수**(체결가를 시장이 정해 곱할 값이 없다 —
 *   [100%] 가 같은 갈래에서 채우지 않는 그 사정) 는 전부 `null` 이라 확인창이 종전과
 *   글자 하나 다르지 않다. 「초과일지도 모른다」고 겁주지 않는다.
 */

import {
  depositCarriedOverNote,
  depositMarketClosedNote,
  type BalanceUnloadedReason,
} from './balanceSummaryState'
import { depositBudgetWord, depositFieldNote } from './depositFieldTrust'
import { STOCK_FEE_LABEL, STOCK_FEE_SCOPE_NOTE, maxStockBuyQty } from './stockTradeFee'

/**
 * 증권사가 무엇이라 되돌리는가.
 * ★폰과 낱말 하나가 다르다★ 폰의 매도 문장은 「증권사·거래소가」다(코인 탭이 같은 함수를
 * 쓴다). 이 패널은 국내주식·키움 브리지 전용이라 거래소가 없다 — 없는 상대를 적지 않는다.
 */
export const CAPACITY_BUY_REJECT = '증권사가 「주문가능금액 부족」으로 거절할 수 있습니다.'
export const CAPACITY_SELL_REJECT = '증권사가 「주문가능수량 초과」로 거절할 수 있습니다.'

export interface OrderConfirmCapacityInput {
  side: 'buy' | 'sell'
  /** 확인창이 실제로 싣는 수량(폼 「수량」 칸). */
  qty: number
  /** 폼 「가격」 칸. 지정가일 때만 주문에 실린다. */
  price: number
  /** 시장가인가 — 매수는 곱할 값이 없어 견주지 못한다. */
  isMarket: boolean
  /** 해외주식 인스턴스인가 — 원화 예수금도 키움 보유목록도 기준이 못 된다. */
  isUsStock: boolean
  /** 브리지 `/balance` 의 예수금. 기준 상자·% 버튼이 보는 그 값. */
  deposit: number | null
  /** 예수금을 한 번이라도 받은 적이 있는가. false 면 `deposit` 은 초기값 0 일 뿐이다. */
  depositLoaded: boolean
  /** 브리지가 밝힌 `deposit` 의 칸 이름. `null` = 옛 브리지(이름 미확인). */
  depositField: string | null
  /** 이 종목 보유 주수. `null` = 잔고를 아직 못 읽었다(= 0주가 아니다). */
  heldQty: number | null
  /** 증권사가 알려준 매매가능 주수. `null`/생략 = 그 칸이 안 왔다(= 0주가 아니다). */
  sellableQty?: number | null
  /** 잔고를 왜 못 읽었는가 — 기준 상자가 보는 그 값. */
  unloadedReason?: BalanceUnloadedReason | null
  /** 예수금을 마지막으로 실제로 받은 시각 — 기준 상자가 보는 그 값. */
  depositUpdatedAt?: number | null
  /** 브리지가 밝힌 장 마감 단락 여부 — 기준 상자가 보는 그 값. */
  marketClosed?: boolean | null
}

/** 원 표기는 % 버튼 문장이 쓰는 꼴 그대로다(`stockPctQty`). */
function won(v: number): string {
  return `${Math.floor(v).toLocaleString()}원`
}

/**
 * 견준 숫자가 **믿을 만한지**에 대해 화면이 이미 하고 있는 말을 그대로 잇는다.
 * 새 문장을 짓지 않는다 — 기준 상자(`stockOrderBasis`)가 쓰는 그 문장 한 벌이다.
 */
function buyBasisNotes(p: OrderConfirmCapacityInput): string[] {
  const notes: string[] = []
  if (p.depositLoaded && p.unloadedReason === 'deposit_missing') {
    notes.push(depositCarriedOverNote(p.depositUpdatedAt ?? null, p.marketClosed === true))
  } else if (p.marketClosed === true) {
    notes.push(depositMarketClosedNote())
  }
  const field = depositFieldNote(p.depositField)
  if (field !== null) notes.push(field)
  return notes
}

/**
 * 확인창에 덧붙일 «수량이 넘친다» 문구. 넘치지 않거나 견줄 수를 못 쟀으면 `null` —
 * 그 회의 확인창은 종전과 글자 하나 다르지 않다.
 */
export function orderConfirmCapacityWarning(p: OrderConfirmCapacityInput): string | null {
  const { side, qty, price, isMarket, isUsStock } = p
  if (!Number.isFinite(qty) || qty <= 0) return null
  // 해외주식은 이 화면이 기준을 못 잰다 — % 버튼도 같은 갈래에서 수량을 안 채운다.
  if (isUsStock) return null

  if (side === 'buy') {
    // 곱할 가격이 없으면 견줄 수가 없다 — [100%] 가 같은 갈래에서 채우지 않는 그 사정이다.
    if (isMarket) return null
    if (!Number.isFinite(price) || price <= 0) return null
    const deposit = p.deposit
    if (!p.depositLoaded || typeof deposit !== 'number' || !Number.isFinite(deposit)) return null

    const budgetWord = depositBudgetWord(p.depositField)
    const max = maxStockBuyQty(deposit, price)
    if (qty <= max) return null

    const head =
      max <= 0
        ? `${budgetWord} ${won(deposit)} 로는 ${won(price)} 에 수수료(${STOCK_FEE_LABEL})까지 내고 1주도 살 수 없습니다.`
        : `${budgetWord} ${won(deposit)} 로 ${won(price)} 에 살 수 있는 것은 최대 ${max.toLocaleString()}주입니다 (수수료 ${STOCK_FEE_LABEL} 포함).`
    return [
      head,
      `지금 수량은 ${qty.toLocaleString()}주입니다 — ${CAPACITY_BUY_REJECT}`,
      // ★위 「최대 N주」는 **이 앱의 요율로 센 수**다(조각 ⓟ¹ᵐ²ᶠ)★ 그 사정은 지금까지
      //   `stockTradeFee.ts` 머리주석에만 있었고 고객이 읽는 자리는 0곳이었다 — 요율이
      //   더 높은 계좌에서는 그 N주도 「주문가능금액 부족」으로 되돌아온다. 폰은 같은
      //   자리에서 이미 말한다(`buyMaxQtyFill.BUY_MAXQTY_SCOPE_NOTE`).
      //   ★매도 갈래에는 안 붙인다(§178)★ 거기서 견주는 수(보유·매도가능)는 수수료로
      //   셈한 값이 아니라 증권사가 준 주수 그대로다 — 안 쓴 요율을 말하지 않는다.
      STOCK_FEE_SCOPE_NOTE,
      ...buyBasisNotes(p),
    ].join('\n')
  }

  const heldQty = p.heldQty
  if (heldQty === null || !Number.isFinite(heldQty)) return null

  // ★'낼 수 있는 몫' 은 총 보유가 아니라 매도가능이다(% 버튼과 같은 갈래)★
  //   브리지가 그 칸을 실어 보낸 회에만 갈린다 — 못 받았으면 총 보유와 견준다.
  const sellable = p.sellableQty
  const locked =
    typeof sellable === 'number' && Number.isFinite(sellable) && sellable >= 0 && sellable < heldQty
  const limit = locked ? (sellable as number) : heldQty
  if (qty <= limit) return null

  const head = locked
    ? `이 계좌의 매도가능은 ${limit.toLocaleString()}주입니다 (보유 ${heldQty.toLocaleString()}주 중 나머지는 이미 주문에 묶여 있습니다).`
    : `이 계좌의 이 종목 보유는 ${heldQty.toLocaleString()}주입니다.`
  return `${head}\n지금 수량은 ${qty.toLocaleString()}주입니다 — ${CAPACITY_SELL_REJECT}`
}
