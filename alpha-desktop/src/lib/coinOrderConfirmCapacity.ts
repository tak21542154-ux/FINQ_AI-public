/**
 * coinOrderConfirmCapacity — PC **코인·글로벌 거래소** 주문 확인창의
 * «이 수량을 낼 수 있는가» 한 줄 (2026-09-10, 조각 ⓟ¹ᵐ²ᵇ).
 *
 * ★고치기 전에 무엇이 없었나(실측 — 추측 0건, 소스로 셌다)★
 *   `CoinOrderPanel` 은 「매매가능 (예수금)」과 같은 응답의 `holdings`(보유 수량)를
 *   **이미 재서** 화면에 적고 있고, [10%]~[100%] 버튼도 그 수를 근거로 수량을 채운다
 *   (`coinPctBudget` → `coinPctQty`/`coinHoldPctQty`). 그런데 **고객이 손으로 친 수량을
 *   그 수와 견주는 자리가 0곳**이었다:
 *   · `handleSubmit`(`CoinOrderPanel.tsx:314~`)이 막는 것은 종목 유무 · 수량 양수 ·
 *     지정가 가격 셋뿐이다.
 *   · 확인창 문구(`askText`)는 종목명 · 방향 · 수량 · 가격 · 계좌를 **적기만** 했다.
 *   즉 0.01 BTC 를 든 계좌에 1 을 쳐도 확인창은 「비트코인 매도 1 @ … ?」라고만 하고
 *   [확인] 까지 그대로 갔다. 거절은 거래소가 하고, 고객은 왜 거절됐는지 확인창에서
 *   읽을 수 없었다. 국내주식 `OrderPanel` 은 같은 자리를 조각 ⓟ¹ᵐ²(`5e3b1aa68`)에서,
 *   폰은 ⓟ¹ᵐ(`3a9cc7a4e`)에서 고쳤고 백로그가 「코인 패널은 안 셌다」로 남겨 둔 자리다.
 *
 * ★막지 않는다 — 말만 한다★ 우리가 잰 수는 15초 폴링 «시점» 의 것이다. 이 한 줄로
 *   주문을 막으면 낼 수 있는 고객이 못 낸다. 판정은 거래소가 한다 — 문장도
 *   「거절할 수 있습니다」까지만 말한다.
 *
 * ★새 판정을 짓지 않았다★ 기준은 % 버튼이 이미 고른 `CoinPctBudget` 을 **그대로** 받는다
 *   (매수 = 매매가능 금액 · 매도 = 매도가능/보유 수량). 두 벌이 되면 버튼이 채운 수와
 *   확인창이 견주는 수가 갈린다. 매수 최대 수량도 [100%] 가 쓰는
 *   `coinBuyQtyForBudget`(수수료 포함) + 8자리 버림을 그대로 부른다.
 *
 * ★못 잰 회에는 아무 말도 하지 않는다(§178)★ 전부 `null` 이라 확인창이 종전과 글자 하나
 *   다르지 않다:
 *   · 기준이 `notice`(조회 전 · 미연결 · 조회 실패 · 보유 0) — 모르는 것을 겁주지 않는다.
 *   · **시장가 매수** — 체결가를 시장이 정해 곱할 값이 없다.
 *   · **매매가능을 물을 수 없는 자산군**(`canAsk=false`) — 그 회의 기준은 매매가능이
 *     아니라 총평가(종전 갈래)라 「잔액 부족」의 근거가 못 된다.
 *   · **선물 매수(롱 진입)** — 레버리지가 걸리면 증거금 1,000 USDT 로 10,000 USDT 어치를
 *     연다. 매매가능만 보고 「최대 …까지」라 말하면 **멀쩡한 주문에 거짓 경고**가 된다.
 *     선물 매도(숏 진입)는 기준이 `ok`(총평가)라 애초에 이 갈래에 닿지 않는다.
 */

import type { AssetClass } from '../types'
import { coinAvailableText } from './coinAvailableText'
import type { CoinPctBudget } from './coinPctBudget'
import { COIN_QTY_STEP } from './coinPctQty'
import { COIN_FEE_LABEL, coinBuyQtyForBudget } from './coinTradeFee'

/**
 * 거래소가 무엇이라 되돌리는가.
 * ★국내주식 패널과 낱말이 다르다★ 그쪽은 키움 브리지 전용이라 「증권사가」이고,
 * 이 패널에는 증권사가 없다 — 없는 상대를 적지 않는다.
 */
export const COIN_CAPACITY_BUY_REJECT = '거래소가 「잔액 부족」으로 거절할 수 있습니다.'
export const COIN_CAPACITY_SELL_REJECT = '거래소가 「주문가능수량 초과」로 거절할 수 있습니다.'

export interface CoinOrderConfirmCapacityInput {
  side: 'buy' | 'sell'
  /** % 버튼이 이미 고른 기준 — 판정을 두 벌로 만들지 않으려 그대로 받는다. */
  basis: CoinPctBudget
  /** 확인창이 실제로 싣는 수량(폼 「수량」 칸). */
  qty: number
  /** 폼 「가격」 칸. 지정가일 때만 주문에 실린다. */
  price: number
  /** 시장가인가 — 매수는 곱할 값이 없어 견주지 못한다. */
  isMarket: boolean
  /** 이 자산군에 매매가능을 물을 수 있는가(`hasCryptoBalanceRoute`). */
  canAsk: boolean
  assetClass: AssetClass | undefined
  /** 이 회에 쓸 수수료율 — 화면·% 버튼과 **같은 한 벌**(`coinFeeView`)에서 온다. */
  feeRate?: number
  /** 위 요율의 화면 글자. 사유 문장이 라벨과 갈리지 않게 함께 받는다. */
  feeLabel?: string
}

/** 수량 표기 — 같은 패널의 `coinQtyText` 와 같은 규칙(최대 8자리). 새 규칙 0개. */
function qtyText(v: number): string {
  return v.toLocaleString(undefined, { maximumFractionDigits: 8 })
}

/** 가격 표기 — 확인창 본문이 이미 쓰는 꼴 그대로다(최대 8자리 + 정산 통화). */
function priceText(v: number, ac: AssetClass | undefined): string {
  return coinAvailableText(v, ac)
}

/**
 * 확인창에 덧붙일 «수량이 넘친다» 문구. 넘치지 않거나 견줄 수를 못 쟀으면 `null` —
 * 그 회의 확인창은 종전과 글자 하나 다르지 않다.
 */
export function coinOrderConfirmCapacityWarning(
  p: CoinOrderConfirmCapacityInput,
): string | null {
  const { side, basis, qty, price, isMarket, canAsk, assetClass } = p
  if (!Number.isFinite(qty) || qty <= 0) return null

  if (side === 'sell') {
    //  매도 기준은 금액이 아니라 수량이다 — `kind:'qty'` 를 낸 회에만 견줄 수 있다.
    //  (선물 매도 = 숏 진입은 `kind:'ok'` 라 여기 안 온다 — 보유와 무관한 주문이다.)
    if (basis.kind !== 'qty') return null
    const limit = basis.held
    if (!Number.isFinite(limit) || qty <= limit) return null
    const head =
      basis.basisLabel === '매도가능'
        ? `이 계좌의 매도가능은 ${qtyText(limit)} ${basis.symbol} 입니다 (나머지는 이미 주문에 묶여 있습니다).`
        : `이 계좌의 ${basis.symbol} 보유는 ${qtyText(limit)} ${basis.symbol} 입니다.`
    return `${head}\n지금 수량은 ${qtyText(qty)} ${basis.symbol} 입니다 — ${COIN_CAPACITY_SELL_REJECT}`
  }

  // ── 매수 ────────────────────────────────────────────────────────────────────
  if (!canAsk) return null
  //  레버리지가 걸리는 자리에서는 매매가능만으로 「최대」를 말할 수 없다(위 머리말).
  if (assetClass === 'futures') return null
  //  곱할 가격이 없으면 견줄 수가 없다.
  if (isMarket) return null
  if (!Number.isFinite(price) || price <= 0) return null
  if (basis.kind !== 'ok') return null
  const budget = basis.budget
  if (!Number.isFinite(budget) || budget <= 0) return null

  const feeRate =
    Number.isFinite(p.feeRate) && (p.feeRate as number) >= 0 ? (p.feeRate as number) : undefined
  const feeLabel = p.feeLabel ?? COIN_FEE_LABEL
  //  ★[100%] 와 같은 셈★ 수수료를 포함해 나누고 8자리에서 **버림**한다(반올림하면
  //  마지막 자리가 올라가 예산을 다시 넘는다 — `coinPctQty` 가 쓰는 그 규칙 그대로다).
  const raw = coinBuyQtyForBudget(budget, price, feeRate)
  const max = Math.floor(raw / COIN_QTY_STEP) * COIN_QTY_STEP
  if (Number.isFinite(max) && qty <= max) return null

  const availWord = `매매가능 ${coinAvailableText(budget, assetClass)}`
  const head =
    !Number.isFinite(max) || max < COIN_QTY_STEP
      ? `${availWord} 로는 ${priceText(price, assetClass)} 에 수수료(${feeLabel})까지 내고 최소 수량 0.00000001 도 살 수 없습니다.`
      : `${availWord} 로 ${priceText(price, assetClass)} 에 살 수 있는 것은 최대 ${qtyText(max)} 입니다 (수수료 ${feeLabel} 포함).`
  return `${head}\n지금 수량은 ${qtyText(qty)} 입니다 — ${COIN_CAPACITY_BUY_REJECT}`
}
