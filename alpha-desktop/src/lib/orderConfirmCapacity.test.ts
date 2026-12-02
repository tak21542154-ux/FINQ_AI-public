import { describe, it, expect } from 'vitest'
import {
  CAPACITY_BUY_REJECT,
  CAPACITY_SELL_REJECT,
  orderConfirmCapacityWarning,
  type OrderConfirmCapacityInput,
} from './orderConfirmCapacity'
import { STOCK_FEE_LABEL, STOCK_FEE_SCOPE_NOTE, maxStockBuyQty } from './stockTradeFee'
import { DEPOSIT_FIELD_ORDERABLE, DEPOSIT_FIELD_UNNAMED_LABEL } from './depositFieldTrust'

const BUY: OrderConfirmCapacityInput = {
  side: 'buy',
  qty: 10,
  price: 10_000,
  isMarket: false,
  isUsStock: false,
  deposit: 1_000_000,
  depositLoaded: true,
  depositField: DEPOSIT_FIELD_ORDERABLE,
  heldQty: null,
}

const SELL: OrderConfirmCapacityInput = {
  side: 'sell',
  qty: 10,
  price: 10_000,
  isMarket: false,
  isUsStock: false,
  deposit: null,
  depositLoaded: false,
  depositField: null,
  heldQty: 100,
}

describe('매수 — 매수가능을 넘는 수량', () => {
  it('예수금 안에 드는 수량에는 아무 말도 하지 않는다', () => {
    expect(orderConfirmCapacityWarning({ ...BUY, qty: 50 })).toBeNull()
    // 경계: 최대 주수 자체는 넘치지 않는다
    const max = maxStockBuyQty(1_000_000, 10_000)
    expect(orderConfirmCapacityWarning({ ...BUY, qty: max })).toBeNull()
    expect(orderConfirmCapacityWarning({ ...BUY, qty: max + 1 })).not.toBeNull()
  })

  it('넘치면 최대 주수·지금 수량·증권사 거절 가능성을 적는다', () => {
    const t = orderConfirmCapacityWarning({ ...BUY, qty: 1000 }) as string
    expect(t).toContain('예수금 1,000,000원')
    expect(t).toContain(`최대 ${maxStockBuyQty(1_000_000, 10_000).toLocaleString()}주`)
    expect(t).toContain('지금 수량은 1,000주입니다')
    expect(t).toContain(CAPACITY_BUY_REJECT)
  })

  it('한 주도 못 사는 계좌에는 「최대 0주」가 아니라 그 사실을 적는다', () => {
    const t = orderConfirmCapacityWarning({ ...BUY, deposit: 1_000, qty: 1 }) as string
    expect(t).toContain('1주도 살 수 없습니다')
    expect(t).not.toContain('최대 0주')
  })

  it('이름을 확인하지 못한 값이면 「예수금」이라 부르지 않고 그 사정을 잇는다', () => {
    const t = orderConfirmCapacityWarning({ ...BUY, depositField: null, qty: 1000 }) as string
    expect(t).toContain(DEPOSIT_FIELD_UNNAMED_LABEL)
    expect(t).toContain('브리지가 이 숫자가 어느 칸인지 알려주지 않았습니다')
  })

  it('장 마감 뒤에는 그 값이 얼어 있다는 사정을 함께 적는다', () => {
    const t = orderConfirmCapacityWarning({ ...BUY, marketClosed: true, qty: 1000 }) as string
    expect(t).toContain('장이 마감되어')
  })

  it('최신 응답에 예수금 칸이 빠진 회에는 언제 기준인지 적는다', () => {
    const t = orderConfirmCapacityWarning({
      ...BUY, unloadedReason: 'deposit_missing', depositUpdatedAt: null, qty: 1000,
    }) as string
    expect(t).toContain('예수금(주문가능금액) 칸이 없었습니다')
  })
})

describe('매수 — 견줄 수가 없으면 아무 말도 하지 않는다(§178)', () => {
  const cases: Array<[string, Partial<OrderConfirmCapacityInput>]> = [
    ['시장가라 곱할 가격이 없다', { isMarket: true, qty: 1_000_000 }],
    ['가격을 아직 못 받았다', { price: 0, qty: 1_000_000 }],
    ['예수금을 한 번도 못 읽었다', { depositLoaded: false, deposit: null, qty: 1_000_000 }],
    ['해외주식이라 원화 예수금이 기준이 못 된다', { isUsStock: true, qty: 1_000_000 }],
    ['수량이 아직 0이다', { qty: 0 }],
  ]
  for (const [name, patch] of cases) {
    it(name, () => {
      expect(orderConfirmCapacityWarning({ ...BUY, ...patch })).toBeNull()
    })
  }
})

describe('매도 — 낼 수 있는 몫을 넘는 수량', () => {
  it('보유 안에 드는 수량에는 아무 말도 하지 않는다', () => {
    expect(orderConfirmCapacityWarning({ ...SELL, qty: 100 })).toBeNull()
    expect(orderConfirmCapacityWarning({ ...SELL, qty: 101 })).not.toBeNull()
  })

  it('넘치면 보유 주수와 지금 수량을 적는다', () => {
    const t = orderConfirmCapacityWarning({ ...SELL, qty: 1000 }) as string
    expect(t).toContain('보유는 100주입니다')
    expect(t).toContain('지금 수량은 1,000주입니다')
    expect(t).toContain(CAPACITY_SELL_REJECT)
  })

  it('★기준은 총 보유가 아니라 매도가능이다★ 묶인 주수가 있으면 그것으로 견준다', () => {
    const p = { ...SELL, sellableQty: 30 }
    expect(orderConfirmCapacityWarning({ ...p, qty: 30 })).toBeNull()
    const t = orderConfirmCapacityWarning({ ...p, qty: 31 }) as string
    expect(t).toContain('매도가능은 30주입니다')
    expect(t).toContain('보유 100주 중 나머지는 이미 주문에 묶여 있습니다')
  })

  it('매매가능수량 칸이 안 온 회는 0주가 아니라 「모른다」다 — 총 보유로 견준다', () => {
    expect(orderConfirmCapacityWarning({ ...SELL, sellableQty: null, qty: 100 })).toBeNull()
    expect(orderConfirmCapacityWarning({ ...SELL, sellableQty: undefined, qty: 100 })).toBeNull()
  })

  it('잔고를 못 읽은 회·해외주식에는 아무 말도 하지 않는다', () => {
    expect(orderConfirmCapacityWarning({ ...SELL, heldQty: null, qty: 1000 })).toBeNull()
    expect(orderConfirmCapacityWarning({ ...SELL, isUsStock: true, qty: 1000 })).toBeNull()
  })

  it('보유 0주로 읽힌 계좌에는 시장가 매도라도 말한다(곱할 값이 필요 없다)', () => {
    const t = orderConfirmCapacityWarning({ ...SELL, heldQty: 0, isMarket: true, qty: 5 }) as string
    expect(t).toContain('보유는 0주입니다')
  })
})

/**
 * 조각 ⓟ¹ᵐ²ᶠ — 「최대 N주」가 **이 앱의 요율로 센 수**라는 것을 고객에게도 적는다.
 * 폰은 같은 자리에서 이미 말하고 있었고(`buyMaxQtyFill.BUY_MAXQTY_SCOPE_NOTE`),
 * PC 는 그 사정이 `stockTradeFee.ts` 머리주석에만 있어 고객이 읽는 자리가 0곳이었다.
 */
describe('매수 — 수수료율이 이 앱의 가정이라는 것을 말한다(조각 ⓟ¹ᵐ²ᶠ)', () => {
  it('넘친 회에는 요율 사정을 함께 적는다', () => {
    const t = orderConfirmCapacityWarning({ ...BUY, qty: 1000 }) as string
    expect(t).toContain(STOCK_FEE_SCOPE_NOTE)
  })

  it('한 주도 못 사는 회에도 적는다 — 같은 요율로 센 판정이다', () => {
    const t = orderConfirmCapacityWarning({ ...BUY, deposit: 1_000, qty: 1 }) as string
    expect(t).toContain(STOCK_FEE_SCOPE_NOTE)
  })

  it('★폰과 뒷 토막이 한 글자도 같다★ 새 어휘를 짓지 않았다', () => {
    expect(STOCK_FEE_SCOPE_NOTE).toContain(STOCK_FEE_LABEL)
    expect(STOCK_FEE_SCOPE_NOTE).toContain(
      '증권사 실제 요율이 이보다 높으면 한 주가 모자랄 수 있고, 그때는 증권사가 거절합니다.',
    )
  })

  it('★거절 문장 앞에 끼어들지 않는다★ 순서는 최대 주수 → 지금 수량 → 요율 사정이다', () => {
    const t = orderConfirmCapacityWarning({ ...BUY, qty: 1000 }) as string
    expect(t.indexOf(CAPACITY_BUY_REJECT)).toBeLessThan(t.indexOf(STOCK_FEE_SCOPE_NOTE))
  })

  it('★매도 갈래에는 안 붙인다(§178)★ 그 수는 수수료로 센 값이 아니다', () => {
    const t = orderConfirmCapacityWarning({ ...SELL, qty: 1000 }) as string
    expect(t).not.toContain(STOCK_FEE_SCOPE_NOTE)
    expect(t).not.toContain(STOCK_FEE_LABEL)
  })

  it('말할 것이 없는 회에는 이 줄도 안 선다 — 확인창이 종전과 같다', () => {
    expect(orderConfirmCapacityWarning({ ...BUY, qty: 50 })).toBeNull()
    expect(orderConfirmCapacityWarning({ ...BUY, isMarket: true, qty: 1_000_000 })).toBeNull()
  })
})
