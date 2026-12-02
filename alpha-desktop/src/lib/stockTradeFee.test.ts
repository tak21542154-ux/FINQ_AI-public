import { describe, it, expect } from 'vitest'
import {
  STOCK_FEE_RATE,
  STOCK_FEE_LABEL,
  stockTradeFee,
  stockBuyTotal,
  maxStockBuyQty,
} from './stockTradeFee'

describe('stockTradeFee — 화면이 이미 보여 주던 요율 그대로다', () => {
  it('요율·라벨은 종전 표시 줄의 값이다(새로 짓지 않았다)', () => {
    expect(STOCK_FEE_RATE).toBe(0.00015)
    expect(STOCK_FEE_LABEL).toBe('0.015%')
  })

  it('내림이다 — 종전 표시 줄의 식(Math.floor)과 같다', () => {
    expect(stockTradeFee(1_000_000)).toBe(150)
    // 490,000 × 0.00015 = 73.5 → 73
    expect(stockTradeFee(490_000)).toBe(73)
  })

  it('0·음수·비수치는 0이다', () => {
    expect(stockTradeFee(0)).toBe(0)
    expect(stockTradeFee(-1)).toBe(0)
    expect(stockTradeFee(Number.NaN)).toBe(0)
  })

  it('총 매수금액은 예상 금액 + 수수료다', () => {
    expect(stockBuyTotal(100, 10_000)).toBe(1_000_150)
  })
})

describe('maxStockBuyQty — 수수료까지 내고 남는 최대 주수', () => {
  it('★예수금을 꽉 채우지 않는다★ 종전 셈(전액 ÷ 가격)은 수수료만큼 넘쳤다', () => {
    // 종전: floor(1,000,000 / 10,000) = 100주 → 1,000,000 + 150 = 1,000,150 > 예수금.
    expect(maxStockBuyQty(1_000_000, 10_000)).toBe(99)
    expect(stockBuyTotal(99, 10_000)).toBeLessThanOrEqual(1_000_000)
    expect(stockBuyTotal(100, 10_000)).toBeGreaterThan(1_000_000)
  })

  it('수수료가 한 주를 깎지 않는 계좌에서는 종전과 같은 주수다', () => {
    // 500,000 ÷ 70,000 = 7.14 → 7주. 수수료 73원을 더해도 예산 안이다.
    expect(maxStockBuyQty(500_000, 70_000)).toBe(7)
    expect(stockBuyTotal(7, 70_000)).toBeLessThanOrEqual(500_000)
  })

  it('내림된 수수료 덕에 한 주가 더 들어가면 그 한 주를 버리지 않는다', () => {
    // 가격 1,000 · 예산 1,000 → 수수료 floor(1,000 × 0.00015) = 0 이라 딱 1주가 된다.
    expect(maxStockBuyQty(1_000, 1_000)).toBe(1)
    expect(stockBuyTotal(1, 1_000)).toBe(1_000)
  })

  it('낸 주수는 언제나 예산 안이고, 한 주를 더하면 반드시 넘는다', () => {
    for (const budget of [7_777, 123_456, 1_000_000, 9_999_999, 50_000_000]) {
      for (const price of [1_000, 3_150, 70_000, 512_000]) {
        const q = maxStockBuyQty(budget, price)
        expect(stockBuyTotal(q, price)).toBeLessThanOrEqual(budget)
        expect(stockBuyTotal(q + 1, price)).toBeGreaterThan(budget)
      }
    }
  })

  it('예산·가격이 0 이하거나 수가 아니면 0이다(지어내지 않는다)', () => {
    expect(maxStockBuyQty(0, 10_000)).toBe(0)
    expect(maxStockBuyQty(1_000_000, 0)).toBe(0)
    expect(maxStockBuyQty(-1, 10_000)).toBe(0)
    expect(maxStockBuyQty(Number.NaN, 10_000)).toBe(0)
    expect(maxStockBuyQty(1_000_000, Number.POSITIVE_INFINITY)).toBe(0)
  })
})
