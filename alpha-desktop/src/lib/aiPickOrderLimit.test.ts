/**
 * ★「🎯 AI 포착종목」 간편등록이 «내 등급에서는 전송되지 않는 금액» 을 등록 전에 말한다★
 *   (BACKLOG 조각 `ᵈʳᵛ-ᵃⁱᵖᵏᵒʳᵈˡⁱᵐ`)
 *
 * 이 화면도 고객이 금액을 치는 폼이 아니다 — 환경설정과 서버 제안으로 1회 투입·
 * 회차·배수를 전부 스스로 정해 등록한다. 그래서 체험판(종목당 50만원) 고객에게도
 * 「1회 투입 50만원 · 10차수 3.5배수」 가 그대로 서고, 엔진은 2차부터 주문마다 막는다.
 *
 * 배선 시험이 함께 있는 이유: 이 줄의 값은 ⟪그 창이 실제로 부르고 그린다⟫ 는 사실에
 * 전부 걸려 있다. 판정만 초록이고 화면이 안 그리면 고객에게는 0픽셀이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { aiPickOrderPlan } from './aiPickOrderPlan'
import { dcaTierAmounts } from './dcaPreview'
import { strategyOrderLimitNote } from './strategyOrderLimitNote'

const TRIAL = 500_000

describe('aiPickOrderPlan — 등록되는 세 수를 한 자리에서 셈한다', () => {
  const base = {
    envMaxTiers: 3,
    envMultiplier: '1',
    envPerStockBuyLimit: '',
    capPrefills: true,
    sizeType: 'krw' as const,
  }

  it('서버 제안이 환경설정보다 앞선다', () => {
    expect(aiPickOrderPlan({ ...base, suggestedTiers: 10, suggestedMultiplier: 3.5 }))
      .toEqual({ tiers: 10, multiplier: 3.5, entrySize: 500_000 })
  })

  it('제안이 없으면 환경설정 → 안전 기본값으로 내려간다', () => {
    expect(aiPickOrderPlan(base)).toEqual({ tiers: 3, multiplier: 1, entrySize: 500_000 })
    expect(aiPickOrderPlan({ ...base, envMaxTiers: null, envMultiplier: '' }))
      .toEqual({ tiers: 3, multiplier: 1, entrySize: 500_000 })
  })

  it('회차 1~10 · 배수 1~10 으로 클램프한다 — 종전 제출 경로와 같은 범위다', () => {
    expect(aiPickOrderPlan({ ...base, suggestedTiers: 99, suggestedMultiplier: 99 }))
      .toMatchObject({ tiers: 10, multiplier: 10 })
    expect(aiPickOrderPlan({ ...base, suggestedTiers: 0, suggestedMultiplier: 0.2 }))
      .toMatchObject({ tiers: 1, multiplier: 1 })
  })

  it('환경설정 종목당 상한이 1회 투입으로 옮겨 온다', () => {
    expect(aiPickOrderPlan({ ...base, envPerStockBuyLimit: '1000000' }).entrySize)
      .toBe(1_000_000)
  })

  it('★원화 정산 계좌가 아니면 그 원 금액을 옮기지 않는다★ 환율을 지어내지 않는다', () => {
    expect(aiPickOrderPlan({
      ...base, envPerStockBuyLimit: '1000000', capPrefills: false, sizeType: 'usdt',
    }).entrySize).toBe(100)
    expect(aiPickOrderPlan({
      ...base, envPerStockBuyLimit: '1000000', capPrefills: false, sizeType: 'shares',
    }).entrySize).toBe(1)
  })
})

describe('AI 포착 간편등록 금액이 한도를 넘는 그 회 — 판정은 등록 폼과 한 벌이다', () => {
  const judge = (plan: { entrySize: number; multiplier: number; tiers: number }, over: {
    sizeType?: 'krw' | 'usdt' | 'shares'
    perStockLimit?: number | null
    isMock?: boolean | null
  } = {}) =>
    strategyOrderLimitNote({
      tierAmounts: dcaTierAmounts({
        perTierAmount: plan.entrySize, multiplier: plan.multiplier, tiers: plan.tiers,
      }),
      amountKnown: (over.sizeType ?? 'krw') !== 'shares',
      sizeType: over.sizeType ?? 'krw',
      perStockLimit: 'perStockLimit' in over ? over.perStockLimit : TRIAL,
      isMock: 'isMock' in over ? over.isMock : false,
    })

  it('★서버 제안 10차수 3.5배수면 기본값 50만원에도 2차부터 막힌다★', () => {
    const plan = aiPickOrderPlan({
      suggestedTiers: 10, suggestedMultiplier: 3.5,
      envMaxTiers: 3, envMultiplier: '1', envPerStockBuyLimit: '',
      capPrefills: true, sizeType: 'krw',
    })
    const note = judge(plan)
    expect(note).toContain('2차 투입 금액 1,750,000원')
    expect(note).toContain('종목당 주문 한도(500,000원)')
    expect(note).toContain('10개 회차 중 9개가')
    expect(note).toContain('종목당 주문 한도 초과')
  })

  it('환경설정 상한 100만원을 옮겨 온 1차가 바로 한도를 넘는다', () => {
    const plan = aiPickOrderPlan({
      suggestedTiers: 3, suggestedMultiplier: 1,
      envMaxTiers: 3, envMultiplier: '1', envPerStockBuyLimit: '1000000',
      capPrefills: true, sizeType: 'krw',
    })
    const note = judge(plan)
    expect(note).toContain('1차 투입 금액 1,000,000원')
    expect(note).toContain('3개 회차가 모두')
  })

  it('기본값 50만원 · 배수 1 은 0픽셀 — 한도와 딱 같은 금액은 넘은 것이 아니다', () => {
    const plan = aiPickOrderPlan({
      envMaxTiers: 3, envMultiplier: '1', envPerStockBuyLimit: '',
      capPrefills: true, sizeType: 'krw',
    })
    expect(judge(plan)).toBeNull()
  })

  it('모의계좌·모의인지 모름·한도 칸 없음은 0픽셀 — 엔진이 면제하거나 우리가 모른다', () => {
    const plan = aiPickOrderPlan({
      suggestedTiers: 3, suggestedMultiplier: 1,
      envMaxTiers: 3, envMultiplier: '1', envPerStockBuyLimit: '1000000',
      capPrefills: true, sizeType: 'krw',
    })
    expect(judge(plan, { isMock: true })).toBeNull()
    expect(judge(plan, { isMock: null })).toBeNull()
    expect(judge(plan, { perStockLimit: null })).toBeNull()
    expect(judge(plan, { perStockLimit: 0 })).toBeNull()
  })

  it('국내 선물·옵션(계약 수)·달러 계좌는 0픽셀 — 원 한도와 견줄 수 없다', () => {
    const krwPlan = { entrySize: 1_000_000, multiplier: 1, tiers: 3 }
    expect(judge(krwPlan, { sizeType: 'shares' })).toBeNull()
    expect(judge(krwPlan, { sizeType: 'usdt' })).toBeNull()
  })
})

describe('배선 — AI 포착 간편등록 확인창이 그 줄을 실제로 그린다', () => {
  const src = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'AIRecommendations.tsx'),
    'utf-8',
  )

  it('세 한 벌을 불러온다 — 화면이 식을 다시 적지 않는다', () => {
    expect(src).toContain("from '../../lib/aiPickOrderPlan'")
    expect(src).toContain("from '../../lib/strategyOrderLimitNote'")
    expect(src).toContain('dcaTierAmounts')
  })

  it('한도를 서버에서 읽는다 — 화면이 숫자를 들고 있지 않다', () => {
    expect(src).toContain('fetchMyLicense')
    expect(src).toContain('limits?.order_limits?.per_stock')
    expect(src).not.toMatch(/per_stock\s*[:=]\s*\d/)
  })

  it('★상시 화면에 조회를 얹지 않는다★ 확인창을 연 뒤 한 번만 받는다', () => {
    expect(src).toContain('licenseAskedRef')
    expect(src).toMatch(/if \(!confirmItem \|\| licenseAskedRef\.current\) return/)
  })

  it('★등록되는 회차·배수로 셈한다★ 제출 경로와 그리는 자리가 같은 함수를 부른다', () => {
    expect(src.match(/aiPickOrderPlan\(\{/g)?.length).toBe(2)
    expect(src).toContain('perTierAmount: plan.entrySize')
    expect(src).toContain('multiplier: plan.multiplier')
    expect(src).toContain('tiers: plan.tiers')
  })

  it('★창에 적히는 세 수가 그 계획 그대로다★ 날것 `sug` 를 적지 않는다', () => {
    expect(src).toContain('{plan.tiers}차수 {plan.multiplier}배수')
    expect(src).toContain('1회 투입 ${plan.entrySize.toLocaleString()}')
  })

  it('모의 여부는 등록될 계좌에서 본다 — 이 화면은 활성 계좌로 등록한다', () => {
    expect(src).toContain('isMock: activeInst ? activeInst.isMock : null')
  })

  it('그 줄을 JSX 로 그린다 — 「1회 투입 …」 바로 아래다', () => {
    expect(src).toContain('{orderLimitNote}')
    const sizeLine = src.indexOf('1회 투입 ${plan.entrySize')
    const noteLine = src.indexOf('{orderLimitNote && (')
    const venueLine = src.indexOf('aipick-venue')
    expect(sizeLine).toBeGreaterThan(0)
    expect(noteLine).toBeGreaterThan(sizeLine)
    expect(venueLine).toBeGreaterThan(noteLine)
  })

  it('등록을 막지 않는다 — 제출 경로·요청 본문에 이 판정이 0건이다', () => {
    const body = src.slice(src.indexOf('const handleRegister'), src.indexOf('// #18'))
    expect(body).not.toContain('orderLimitNote')
    expect(body).not.toContain('strategyOrderLimitNote')
    expect(body).not.toContain('perStockLimit')
  })

  it('「상향·업그레이드」를 말하지 않는다 — 등급은 사람이 정할 몫이다', () => {
    expect(src).not.toContain('업그레이드')
    expect(src).not.toContain('등급 상향')
  })
})
