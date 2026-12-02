import { describe, it, expect } from 'vitest'
import { perRoundBuyPlan, buyAmountNote } from './backtestAmount'

/**
 * 기준은 엔진(`alpha-backend/app/engine/backtester.py`)의 매수 한 줄이다:
 *   buy_amount = min(cash, initial_amount / max_rounds * multiplier)
 * 여기 숫자가 엔진과 갈리면 화면이 거짓말을 하는 것이므로 못 박아 둔다.
 */
describe('perRoundBuyPlan — 엔진의 차수 배분을 그대로 따라간다', () => {
  it('배수 1배면 총액을 최대 차수로 균등하게 나눈다', () => {
    const plan = perRoundBuyPlan(500_000, 3, 1)
    expect(plan).toHaveLength(3)
    expect(plan.map((p) => p.round)).toEqual([1, 2, 3])
    plan.forEach((p) => expect(p.amount).toBeCloseTo(500_000 / 3, 6))
    // 총합은 총액을 넘지 않는다 — 엔진의 cash 한도와 같다.
    expect(plan.reduce((s, p) => s + p.amount, 0)).toBeCloseTo(500_000, 6)
  })

  it('배수가 크면 남은 현금 한도에 걸려 최대 차수를 다 쓰지 못한다', () => {
    // 기본값(50만 · 3차 · 4배): 회당 상한 666,666원 > 총액 → 1차에서 소진.
    const plan = perRoundBuyPlan(500_000, 3, 4)
    expect(plan).toHaveLength(1)
    expect(plan[0].amount).toBe(500_000)
  })

  it('배수 2배면 2차에서 소진된다', () => {
    const plan = perRoundBuyPlan(500_000, 3, 2)
    expect(plan).toHaveLength(2)
    expect(plan[0].amount).toBeCloseTo(500_000 / 3 * 2, 6)
    expect(plan[1].amount).toBeCloseTo(500_000 - (500_000 / 3) * 2, 6)
  })

  it('최대 차수 1이면 총액을 한 번에 쓴다', () => {
    expect(perRoundBuyPlan(500_000, 1, 1)).toEqual([{ round: 1, amount: 500_000 }])
  })

  it('읽을 수 없는 값이면 지어내지 않고 빈 계획을 낸다', () => {
    expect(perRoundBuyPlan(0, 3, 1)).toEqual([])
    expect(perRoundBuyPlan(-100, 3, 1)).toEqual([])
    expect(perRoundBuyPlan(NaN, 3, 1)).toEqual([])
    expect(perRoundBuyPlan(500_000, 0, 1)).toEqual([])
    expect(perRoundBuyPlan(500_000, NaN, 1)).toEqual([])
    expect(perRoundBuyPlan(500_000, 3, 0)).toEqual([])
    expect(perRoundBuyPlan(500_000, 3, NaN)).toEqual([])
  })
})

describe('buyAmountNote — 고객이 읽는 한 줄', () => {
  it('차수마다가 아니라 종목당 전부라는 것을 먼저 말한다', () => {
    const note = buyAmountNote(500_000, 3, 1)
    expect(note).toContain('종목 하나에 들어가는 전부')
    expect(note).toContain('차수마다 이만큼이 아닙니다')
  })

  it('배수 1배: 회당 금액을 숫자로 준다', () => {
    const note = buyAmountNote(500_000, 3, 1)
    expect(note).toContain('최대 3차')
    expect(note).toContain('166,666원')
  })

  it('기본값(50만·3차·4배): 3차를 다 못 쓴다는 사실을 밝힌다 — 실측과 같은 말을 한다', () => {
    const note = buyAmountNote(500_000, 3, 4)
    expect(note).toContain('배수 4배')
    expect(note).toContain('666,666원')
    expect(note).toContain('1차에서 거의 다 쓰고')
    expect(note).toContain('남은 잔돈')
  })

  it('읽을 수 없는 값이면 빈 문자열 — 없는 사실을 적지 않는다', () => {
    expect(buyAmountNote(0, 3, 1)).toBe('')
    expect(buyAmountNote(500_000, 0, 1)).toBe('')
    expect(buyAmountNote(NaN, NaN, NaN)).toBe('')
  })
})
