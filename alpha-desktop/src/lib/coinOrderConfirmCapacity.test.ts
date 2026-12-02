import { describe, it, expect } from 'vitest'
import {
  COIN_CAPACITY_BUY_REJECT,
  COIN_CAPACITY_SELL_REJECT,
  coinOrderConfirmCapacityWarning,
  type CoinOrderConfirmCapacityInput,
} from './coinOrderConfirmCapacity'
import { coinPctBudget } from './coinPctBudget'
import { COIN_QTY_STEP } from './coinPctQty'
import { coinBuyQtyForBudget } from './coinTradeFee'

/** % 버튼이 실제로 고르는 그 기준을 그대로 쓴다 — 두 벌로 적지 않는다. */
const buyBasis = coinPctBudget({
  side: 'buy',
  assetClass: 'spot',
  canAsk: true,
  availState: 'ok',
  avail: 1_000,
  availNote: null,
  totalAsset: 10_000,
})
const sellBasis = coinPctBudget({
  side: 'sell',
  assetClass: 'spot',
  canAsk: true,
  availState: 'ok',
  avail: 1_000,
  availNote: null,
  totalAsset: 10_000,
  holdings: [{ currency: 'BTC', balance: 0.5 }],
  code: 'BTC/USDT',
})

const BUY: CoinOrderConfirmCapacityInput = {
  side: 'buy',
  basis: buyBasis,
  qty: 0.001,
  price: 50_000,
  isMarket: false,
  canAsk: true,
  assetClass: 'spot',
  feeRate: 0.001,
  feeLabel: '0.1%',
}

const SELL: CoinOrderConfirmCapacityInput = {
  ...BUY,
  side: 'sell',
  basis: sellBasis,
  qty: 0.1,
}

describe('매수 — 매매가능을 넘는 수량', () => {
  it('매매가능 안에 드는 수량에는 아무 말도 하지 않는다', () => {
    expect(coinOrderConfirmCapacityWarning(BUY)).toBeNull()
    // 경계: [100%] 가 채우는 그 수량 자체는 넘치지 않는다
    const raw = coinBuyQtyForBudget(1_000, 50_000, 0.001)
    const max = Math.floor(raw / COIN_QTY_STEP) * COIN_QTY_STEP
    expect(coinOrderConfirmCapacityWarning({ ...BUY, qty: max })).toBeNull()
    expect(coinOrderConfirmCapacityWarning({ ...BUY, qty: max + COIN_QTY_STEP })).not.toBeNull()
  })

  it('넘치면 매매가능·최대 수량·지금 수량·거절 문구를 함께 적는다', () => {
    const w = coinOrderConfirmCapacityWarning({ ...BUY, qty: 1 })
    expect(w).not.toBeNull()
    expect(w).toContain('매매가능 1,000 USDT')
    expect(w).toContain('최대')
    expect(w).toContain('지금 수량은 1 입니다')
    expect(w).toContain(COIN_CAPACITY_BUY_REJECT)
    // 수수료 라벨은 화면과 같은 한 벌을 그대로 싣는다
    expect(w).toContain('0.1%')
  })

  it('1 단위도 못 사는 계좌에는 「최대 …주」 대신 그 사실을 적는다', () => {
    const tiny = coinPctBudget({
      side: 'buy',
      assetClass: 'spot',
      canAsk: true,
      availState: 'ok',
      avail: 0.0001,
      availNote: null,
      totalAsset: 10_000,
    })
    const w = coinOrderConfirmCapacityWarning({ ...BUY, basis: tiny, qty: 1 })
    expect(w).toContain('최소 수량 0.00000001 도 살 수 없습니다')
    expect(w).toContain(COIN_CAPACITY_BUY_REJECT)
  })
})

describe('매도 — 보유·매도가능을 넘는 수량', () => {
  it('보유 안에 드는 수량에는 아무 말도 하지 않는다', () => {
    expect(coinOrderConfirmCapacityWarning(SELL)).toBeNull()
    expect(coinOrderConfirmCapacityWarning({ ...SELL, qty: 0.5 })).toBeNull()
  })

  it('보유를 넘으면 보유 수량과 거절 문구를 적는다', () => {
    const w = coinOrderConfirmCapacityWarning({ ...SELL, qty: 1 })
    expect(w).toContain('BTC 보유는 0.5 BTC 입니다')
    expect(w).toContain('지금 수량은 1 BTC 입니다')
    expect(w).toContain(COIN_CAPACITY_SELL_REJECT)
  })

  it('거래소가 매도가능을 알려준 계좌는 그 수와 견주고, 묶여 있다고 적는다', () => {
    const locked = coinPctBudget({
      side: 'sell',
      assetClass: 'spot',
      canAsk: true,
      availState: 'ok',
      avail: 1_000,
      availNote: null,
      totalAsset: 10_000,
      holdings: [{ currency: 'BTC', balance: 0.5, available: 0.2 }],
      code: 'BTC/USDT',
    })
    expect(coinOrderConfirmCapacityWarning({ ...SELL, basis: locked, qty: 0.2 })).toBeNull()
    const w = coinOrderConfirmCapacityWarning({ ...SELL, basis: locked, qty: 0.3 })
    expect(w).toContain('매도가능은 0.2 BTC')
    expect(w).toContain('이미 주문에 묶여')
    expect(w).toContain(COIN_CAPACITY_SELL_REJECT)
  })
})

describe('못 잰 회에는 아무 말도 하지 않는다(§178)', () => {
  const notice = coinPctBudget({
    side: 'buy',
    assetClass: 'spot',
    canAsk: true,
    availState: 'error',
    avail: null,
    availNote: '세션이 만료되었습니다.',
    totalAsset: 10_000,
  })

  it('조회 실패·조회 전·미연결(기준이 notice)이면 null', () => {
    expect(coinOrderConfirmCapacityWarning({ ...BUY, basis: notice, qty: 1 })).toBeNull()
    const sellNotice = coinPctBudget({
      side: 'sell',
      assetClass: 'spot',
      canAsk: true,
      availState: 'loading',
      avail: null,
      availNote: null,
      totalAsset: 10_000,
      holdings: null,
      code: 'BTC/USDT',
    })
    expect(coinOrderConfirmCapacityWarning({ ...SELL, basis: sellNotice, qty: 1 })).toBeNull()
  })

  it('시장가 매수는 곱할 값이 없어 null (매도는 수량 기준이라 그대로 견준다)', () => {
    expect(coinOrderConfirmCapacityWarning({ ...BUY, qty: 1, isMarket: true })).toBeNull()
    expect(coinOrderConfirmCapacityWarning({ ...SELL, qty: 1, isMarket: true })).not.toBeNull()
  })

  it('매매가능을 물을 수 없는 자산군이면 null — 그 기준은 총평가다', () => {
    const legacy = coinPctBudget({
      side: 'buy',
      assetClass: 'stock',
      canAsk: false,
      availState: 'idle',
      avail: null,
      availNote: null,
      totalAsset: 10_000,
    })
    expect(
      coinOrderConfirmCapacityWarning({
        ...BUY,
        basis: legacy,
        canAsk: false,
        assetClass: 'stock',
        qty: 1_000,
      }),
    ).toBeNull()
  })

  it('선물 매수(롱 진입)는 레버리지 때문에 거짓 경고가 되므로 null', () => {
    const fut = coinPctBudget({
      side: 'buy',
      assetClass: 'futures',
      canAsk: true,
      availState: 'ok',
      avail: 1_000,
      availNote: null,
      totalAsset: 10_000,
    })
    expect(
      coinOrderConfirmCapacityWarning({ ...BUY, basis: fut, assetClass: 'futures', qty: 1 }),
    ).toBeNull()
  })

  it('선물 매도(숏 진입)는 기준이 총평가라 애초에 닿지 않는다', () => {
    const futSell = coinPctBudget({
      side: 'sell',
      assetClass: 'futures',
      canAsk: true,
      availState: 'ok',
      avail: 1_000,
      availNote: null,
      totalAsset: 10_000,
      holdings: [],
      code: 'BTC/USDT',
    })
    expect(futSell.kind).toBe('ok')
    expect(
      coinOrderConfirmCapacityWarning({ ...SELL, basis: futSell, assetClass: 'futures', qty: 999 }),
    ).toBeNull()
  })

  it('수량이 0·음수·NaN 이면 null', () => {
    for (const q of [0, -1, NaN]) {
      expect(coinOrderConfirmCapacityWarning({ ...BUY, qty: q })).toBeNull()
      expect(coinOrderConfirmCapacityWarning({ ...SELL, qty: q })).toBeNull()
    }
  })

  it('지정가인데 가격이 0 이면 매수는 null', () => {
    expect(coinOrderConfirmCapacityWarning({ ...BUY, qty: 1, price: 0 })).toBeNull()
  })
})
