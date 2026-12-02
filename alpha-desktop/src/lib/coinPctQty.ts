// 코인 주문패널 수량 % 버튼 판정 — 한 벌.
//
// 종전에는 `CoinOrderPanel` 이 `if (p <= 0) return` 으로 **조용히 빠져나갔다.**
// 고객이 [25%] 를 눌러도 화면에 아무 변화도, 사유도 없었다 — 버튼이 고장 난
// 것인지 내가 뭘 안 한 것인지 구분할 방법이 없다.
// 같은 결함을 국내주식 `OrderPanel` 은 이미 `pctNotice` 로 고쳤다. 코인만 남아 있었다.
//
// ★국내주식 문구를 그대로 베끼지 않는다★ 코인은 예수금이 아니라 인스턴스 실잔고
// (`activeInstance.totalAsset`)를 쓰고, 잔고가 없으면 버튼 자체가 안 뜬다.
// 그래서 여기서 실제로 걸리는 사유만 적는다.

import { COIN_FEE_LABEL, coinBuyQtyForBudget } from './coinTradeFee'

/** 수량 입력칸의 표시 정밀도 — `toFixed(8)`. 이보다 작으면 `0.00000000` 이 찍힌다. */
export const COIN_QTY_STEP = 1e-8

export type CoinPctQty =
  | { kind: 'ok'; qty: string }
  | { kind: 'notice'; note: string }

// ★이 둘만 잔고와 무관한 사유다★ (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ)
//   나머지 사유는 전부 잔고·보유 수량을 근거로 세고 그 값을 문장에 그대로 싣는다 —
//   주문이 접수되면 그 값이 달라져 문장이 틀린 말이 된다. 반면 아래 둘은 주문을 내도
//   여전히 참이라 거두면 안 된다. `lib/coinPctNoticeScope` 가 **이 상수를 그대로**
//   견줘 가른다(문장을 한 벌 더 적어 두면 문구를 고칠 때 갈라진다).
/** 종목을 안 골랐다 — 주문을 내려면 골라야 하니 접수된 회에는 애초에 서 있을 수 없다. */
export const COIN_PCT_NO_STOCK_NOTE = '종목을 먼저 선택해 주세요.'
/** 현재가를 못 받았다 — 시장가로 주문을 내도 시세가 온 것은 아니다(여전히 참이다). */
export const COIN_PCT_NO_PRICE_NOTE =
  '현재가를 아직 받지 못했습니다. 지정가 칸에 가격을 입력하면 그 가격으로 수량을 계산합니다.'

export interface CoinPctInput {
  /** 인스턴스 실잔고. 버튼은 `> 0` 일 때만 뜨지만 방어한다. */
  budget: number | null
  /** 10 · 25 · 50 · 100 */
  pct: number
  /** 지정가 칸의 값 → 없으면 선택 종목 현재가. 둘 다 없으면 0. */
  price: number
  /** 종목을 골랐는가 — 안 골랐으면 사유가 다르다. */
  hasStock: boolean
  /** 잔고 통화 — 문구에 그대로 쓴다. */
  quote: string
  /**
   * 이 회에 쓸 수수료율. 안 주면 종전 가정(`COIN_FEE_RATE`)이다.
   * ★왜 인자로 받나(조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′)★ 글로벌 거래소는 마켓마다 테이커가 다르다
   * (실측: 바이낸스 현물 BTC/USDT 0.1% — 이 앱의 가정 0.05% 의 두 배). 낮은 요율로
   * 세면 [100%] 매수가 「잔액 부족」으로 되돌아온다. 값은 화면과 **같은 한 벌**
   * (`coinFeeView`)에서 온다 — 여기서 요율을 고르지 않는다.
   */
  feeRate?: number
  /** 위 요율의 화면 글자. 사유 문장이 라벨과 갈리지 않게 함께 받는다. */
  feeLabel?: string
}

/**
 * % 버튼을 눌렀을 때 수량 칸에 넣을 값, 또는 **왜 못 넣는지**.
 * ★값을 지어내지 않는다★ 현재가를 모르면 수량을 계산하지 않고 사유를 낸다(§178).
 */
export function coinPctQty(input: CoinPctInput): CoinPctQty {
  const { budget, pct, price, hasStock, quote } = input
  const feeRate = Number.isFinite(input.feeRate) && (input.feeRate as number) >= 0
    ? input.feeRate as number : undefined
  const feeLabel = input.feeLabel ?? COIN_FEE_LABEL

  if (budget === null || !Number.isFinite(budget) || budget <= 0) {
    return { kind: 'notice', note: '인스턴스 잔고를 아직 불러오지 못했습니다. 인스턴스 연결 상태를 확인해 주세요.' }
  }
  if (!hasStock) {
    return { kind: 'notice', note: COIN_PCT_NO_STOCK_NOTE }
  }
  if (!Number.isFinite(price) || price <= 0) {
    return { kind: 'notice', note: COIN_PCT_NO_PRICE_NOTE }
  }

  //  ★수수료를 세지 않으면 [100%] 는 늘 잔고를 넘긴다(조각 ㋿¹⁹⁵ᶠ′³ᵇ)★
  //  같은 패널이 수량 칸 아래에서 「수수료 (0.05%)」를 고객에게 이미 보여 주면서
  //  이 셈은 그 돈을 한 푼도 안 뺐다 — 예상 금액 + 수수료 가 잔고를 넘는 두 수를
  //  화면 스스로 말했고, 그 주문은 거래소가 「잔액 부족」으로 되돌린다.
  //  [50%] 는 「잔고의 절반을 쓰겠다」이므로 수수료도 그 절반 안에서 낸다.
  const budgetSlice = budget * (pct / 100)
  //  ★8자리에서 버림★ `toFixed(8)` 은 반올림이라 마지막 자리가 올라가면 예산을
  //  다시 넘는다 — 매도 갈래(`coinHoldPctQty`)가 이미 쓰는 그 규칙 그대로다.
  const raw = coinBuyQtyForBudget(budgetSlice, price, feeRate)
  const cut = Math.floor(raw / COIN_QTY_STEP) * COIN_QTY_STEP
  if (!Number.isFinite(cut) || cut < COIN_QTY_STEP) {
    //  ★사유를 뭉개지 않는다(§178)★ 코인 값은 되는데 **수수료 때문에** 최소 수량이
    //  안 되는 회는 다른 말을 한다 — 그래야 고객이 왜 안 되는지 안다.
    const withoutFee = budgetSlice / price
    if (Number.isFinite(withoutFee) && withoutFee >= COIN_QTY_STEP) {
      return {
        kind: 'notice',
        note: `잔고 ${budget.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${quote} 의 ${pct}% 로는 수수료(${feeLabel})까지 내면 최소 수량 0.00000001 이 모자랍니다.`,
      }
    }
    return {
      kind: 'notice',
      note: `잔고 ${budget.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${quote} 의 ${pct}% 로는 수량이 0.00000001 미만이라 계산할 수 없습니다.`,
    }
  }
  return { kind: 'ok', qty: cut.toFixed(8) }
}

/**
 * 매도 % — **보유 수량**의 몇 % (2026-09-05 조각 ㋿¹⁹³).
 *
 * ★가격으로 나누지 않는다★ 매도 기준은 금액이 아니라 이미 들고 있는 코인 수량이다.
 * 그래서 현재가를 못 받아도 [100%] 매도는 계산된다 — 종전에는 금액을 가격으로 나누느라
 * 시세가 없으면 매도 % 자체가 사유만 내고 멈췄다.
 *
 * ★보유보다 많이 넣지 않는다★ `toFixed(8)` 은 **버림이 아니라 반올림**이라
 * 0.000000005 BTC 를 든 계좌의 [100%] 가 `0.00000001`(보유 초과)로 올라간다 —
 * 거래소가 잔고부족으로 되돌린다. 8자리에서 **버림**한다.
 */
export function coinHoldPctQty(input: {
  held: number
  pct: number
  symbol: string
  /**
   * 기준이 무엇인지 — 사유 문장에 그대로 들어간다. 기본은 종전 그대로 `'보유'`.
   * 거래소가 묶인 수량을 알려 준 계좌에서는 `'매도가능'` 이다(조각 ㋿¹⁹³′ᵃ³) —
   * 「보유 0.5 BTC 의 10%」라고 쓰면 실제로 잰 것(매도가능)과 다른 말이 된다.
   */
  basisLabel?: string
}): CoinPctQty {
  const { held, pct, symbol } = input
  const label = input.basisLabel ?? '보유'
  if (!Number.isFinite(held) || held <= 0) {
    return { kind: 'notice', note: `${symbol} ${label} 수량이 없어 매도 수량을 계산할 수 없습니다.` }
  }
  const raw = held * (pct / 100)
  //  8자리 버림 — 부동소수 오차로 보유를 1틱 넘기지 않게 `min` 으로 한 번 더 막는다.
  const cut = Math.min(held, Math.floor(raw / COIN_QTY_STEP) * COIN_QTY_STEP)
  if (!Number.isFinite(cut) || cut < COIN_QTY_STEP) {
    return {
      kind: 'notice',
      note: `${label} ${held.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${symbol} 의 ${pct}% 로는 수량이 0.00000001 미만이라 계산할 수 없습니다.`,
    }
  }
  return { kind: 'ok', qty: cut.toFixed(8) }
}
