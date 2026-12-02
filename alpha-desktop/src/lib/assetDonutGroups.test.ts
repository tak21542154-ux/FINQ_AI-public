import { describe, it, expect } from 'vitest'
import { assetDonutGroups, DONUT_SPLIT_NOTE } from './assetDonutGroups'
import { wonText, pnlWonText } from './donutLegendText'

// 조각 ㋿¹⁰⁸ — 자산 배분 도넛의 비중이 통화를 섞던 것.
describe('assetDonutGroups', () => {
  it('통화가 하나면 묶음도 하나이고 비중은 종전과 같다', () => {
    const gs = assetDonutGroups([
      { assetClass: 'stock', value: 7_500_000, pnl: 0 },
      { assetClass: 'crypto', value: 2_500_000, pnl: 0 },
    ])
    expect(gs).toHaveLength(1)
    expect(gs[0].currency).toBe('KRW')
    expect(gs[0].total).toBe(10_000_000)
    expect(gs[0].slices.map((s) => [s.ac, s.pct])).toEqual([
      ['stock', 75],
      ['crypto', 25],
    ])
  })

  it('★달러 계좌를 원화와 1:1 로 더해 비중을 내지 않는다★', () => {
    // 종전: 1,000만원 + $10,000 을 더한 10,010,000 으로 나눠 국내주식이 99.9% 였다.
    const gs = assetDonutGroups([
      { assetClass: 'stock', value: 10_000_000, pnl: 0 },
      { assetClass: 'futures', value: 10_000, pnl: 0 },
    ])
    expect(gs.map((g) => g.currency)).toEqual(['KRW', 'USD'])
    expect(gs[0].slices[0].pct).toBe(100)
    expect(gs[1].slices[0].pct).toBe(100)
    expect(gs[1].total).toBe(10_000)
  })

  it('같은 통화 안의 여러 자산군은 그 통화 합으로 나눈다', () => {
    const gs = assetDonutGroups([
      { assetClass: 'stock', value: 1_000_000, pnl: 0 },
      { assetClass: 'us_stock', value: 3_000, pnl: 0 },
      { assetClass: 'futures', value: 1_000, pnl: 0 },
    ])
    const usd = gs.find((g) => g.currency === 'USD')!
    expect(usd.slices.map((s) => [s.ac, s.pct])).toEqual([
      ['us_stock', 75],
      ['futures', 25],
    ])
  })

  it('같은 자산군 행은 합치고, 평가금액이 0 이하면 그리지 않는다', () => {
    const gs = assetDonutGroups([
      { assetClass: 'stock', value: 600_000, pnl: 1_000 },
      { assetClass: 'stock', value: 400_000, pnl: -400 },
      { assetClass: 'crypto', value: 0, pnl: 0 },
      { assetClass: 'us_stock', value: -5, pnl: 0 },
    ])
    expect(gs).toHaveLength(1)
    expect(gs[0].slices).toEqual([{ ac: 'stock', value: 1_000_000, pnl: 600, pct: 100 }])
  })

  it('그릴 것이 없으면 빈 배열 — 사유 문구는 있는 어휘 그대로다', () => {
    expect(assetDonutGroups([])).toEqual([])
    expect(DONUT_SPLIT_NOTE).toContain('통화가 달라')
  })
})

// 범례 금액 — 종전에는 달러 계좌에도 `원` 이 붙었다.
describe('donutLegendText 통화', () => {
  it('원화는 종전과 바이트까지 같다', () => {
    expect(wonText(12_345_678)).toBe('12,345,678원')
    expect(pnlWonText(1_234)).toBe('+1,234원')
    expect(pnlWonText(-1_234)).toBe('-1,234원')
    expect(pnlWonText(0)).toBeNull()
  })

  it('달러는 `$` 로 찍고 부호를 단위 앞에 둔다', () => {
    expect(wonText(10_000, 'USD')).toBe('$10,000')
    expect(wonText(6_998.45, 'USD')).toBe('$6,998.45')
    expect(pnlWonText(12.5, 'USD')).toBe('+$12.5')
    expect(pnlWonText(-12.5, 'USD')).toBe('-$12.5')
  })
})
