/**
 * ★PC 간편등록 두 창의 «일일 매수 한도» 한 줄 (조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁)★
 *
 * 두 창은 ⟪조건검색 간편등록⟫(`RegisterConfirmModal`)과 ⟪🎯 AI 포착종목⟫
 * (`AIRecommendations`) 이다. 둘 다 **고객이 금액을 치는 폼이 아니다** — 환경설정과
 * 서버 제안으로 1회 투입·차수·배수를 스스로 정해 등록한다. 그래서 「차수별로는 종목당
 * 한도를 한 번도 안 넘으면서 같은 날 누계로는 일일 한도를 넘는」 회를 고객이 손으로
 * 만든 적도 없이 받는다(체험판: 종목당 50만 · 일일 100만 — 두 배뿐이다).
 *
 * 종전에 두 창에 있던 줄은 ⟪종목당⟫ 하나였고, 그 회에 ★0픽셀★ 이었다.
 * 등록 폼(`StrategyForm`)은 2026-10-08(`a9258a911`)부터 두 줄을 세운다.
 *
 * 배선 시험이 함께 있는 이유: 이 줄의 값은 ⟪그 창이 실제로 부르고 그린다⟫ 는 사실에
 * 전부 걸려 있다. 판정만 초록이고 화면이 안 그리면 고객에게는 0픽셀이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { aiPickOrderPlan } from './aiPickOrderPlan'
import { dcaTierAmounts } from './dcaPreview'
import {
  strategyDailyOrderLimitNote,
  DAILY_ORDER_LIMIT_BLOCK_REASON,
} from './strategyOrderLimitNote'

const PER_STOCK = 500_000   // 체험판 종목당 (`middleware/order_validator.DEFAULT_LIMITS`)
const DAILY = 1_000_000     // 체험판 일일

/** 두 창이 실제로 등록하는 세 수(1회 투입·배수·차수)로 그 줄을 셈한다. */
const judge = (
  plan: { entrySize: number; multiplier: number; tiers: number },
  over: {
    sizeType?: 'krw' | 'usdt' | 'shares'
    perStockLimit?: number | null
    dailyLimit?: number | null
    isMock?: boolean | null
  } = {},
) =>
  strategyDailyOrderLimitNote({
    tierAmounts: dcaTierAmounts({
      perTierAmount: plan.entrySize, multiplier: plan.multiplier, tiers: plan.tiers,
    }),
    amountKnown: (over.sizeType ?? 'krw') !== 'shares',
    sizeType: over.sizeType ?? 'krw',
    perStockLimit: 'perStockLimit' in over ? over.perStockLimit : PER_STOCK,
    dailyLimit: 'dailyLimit' in over ? over.dailyLimit : DAILY,
    isMock: 'isMock' in over ? over.isMock : false,
  })

describe('조건검색 간편등록 — 환경설정 값이 누계로 막히는 그 회', () => {
  it('★종목당은 한 번도 안 넘는데 3차에서 누계가 넘는다★ (종전 0픽셀)', () => {
    // 환경설정 종목당 매수상한 40만원을 1회 투입으로 옮겨 온 회 · 3차수 1배수.
    const note = judge({ entrySize: 400_000, multiplier: 1, tiers: 3 })
    expect(note).toContain('3차(400,000원)')
    expect(note).toContain('누계가 1,200,000원')
    expect(note).toContain('일일 매수 한도(1,000,000원)')
    expect(note).toContain(DAILY_ORDER_LIMIT_BLOCK_REASON)
  })

  it('★이 창의 기본 1회 투입 50만원·3차수도 3차에서 넘는다★ 고객이 아무것도 안 고쳐도', () => {
    // `RegisterConfirmModal` 은 환경설정 상한을 못 옮기면 krw 기본값 500,000 을 쓴다.
    const note = judge({ entrySize: 500_000, multiplier: 1, tiers: 3 })
    expect(note).toContain('3차(500,000원)')
    expect(note).toContain('누계가 1,500,000원')
  })

  it('2차수로 줄이면 0픽셀 — 딱 한도면 엔진도 `>` 로만 막는다', () => {
    expect(judge({ entrySize: 500_000, multiplier: 1, tiers: 2 })).toBeNull()
  })

  it('★단정하지 않는다★ 서버가 「오늘 쓴 금액」을 안 주므로 바닥(0원)을 밝혀 적는다', () => {
    const note = judge({ entrySize: 400_000, multiplier: 1, tiers: 3 })
    expect(note).toContain('오늘 다른 주문이 0원이어도')
    expect(note).toContain('날마다 다시 셉니다')
  })
})

describe('AI 포착종목 — 서버 제안이 누계로 막히는 그 회', () => {
  const planOf = (over: Partial<Parameters<typeof aiPickOrderPlan>[0]> = {}) =>
    aiPickOrderPlan({
      envMaxTiers: 3, envMultiplier: '1', envPerStockBuyLimit: '',
      capPrefills: true, sizeType: 'krw', ...over,
    })

  it('★제안 3차수 2배수면 2차가 종목당에 막히고 ⟪누계는 그 돈을 안 쓴다⟫★', () => {
    // 1차 50만(통과) · 2차 100만·3차 200만은 종목당(50만)에서 먼저 막힌다 →
    // 보내지지 않은 돈이 일일 누계를 쓸 수 없으므로 이 줄은 0픽셀이고,
    // 그 회는 ⟪종목당 줄⟫ 이 말한다. 두 줄이 같은 차수를 두 번 탓하지 않는다.
    const plan = planOf({ suggestedTiers: 3, suggestedMultiplier: 2 })
    expect(plan).toEqual({ tiers: 3, multiplier: 2, entrySize: 500_000 })
    expect(judge(plan)).toBeNull()
  })

  it('★제안 10차수 1배수 · 기본 50만원이면 3차에서 누계가 넘는다★', () => {
    const plan = planOf({ suggestedTiers: 10, suggestedMultiplier: 1 })
    const note = judge(plan)
    expect(note).toContain('3차(500,000원)')
    expect(note).toContain('누계가 1,500,000원')
  })

  it('환경설정 상한 30만원 · 제안 5차수면 4차에서 넘는다', () => {
    const plan = planOf({ envPerStockBuyLimit: '300000', suggestedTiers: 5 })
    expect(plan.entrySize).toBe(300_000)
    const note = judge(plan)
    expect(note).toContain('4차(300,000원)')
    expect(note).toContain('누계가 1,200,000원')
  })
})

describe('모르면 침묵한다 — 두 창에 같은 규율이다 (§178)', () => {
  const plan = { entrySize: 400_000, multiplier: 1, tiers: 3 }

  it('일일 한도 칸이 없거나 0 이하면 0픽셀 — 「한도 안이라 안전하다」로 바꿔 적지 않는다', () => {
    expect(judge(plan, { dailyLimit: null })).toBeNull()
    expect(judge(plan, { dailyLimit: 0 })).toBeNull()
  })

  it('★종목당을 모르면 일일도 말하지 않는다★ 어느 차수가 전송되는지 모른다', () => {
    expect(judge(plan, { perStockLimit: null })).toBeNull()
  })

  it('모의계좌·모의인지 모름은 0픽셀 — 엔진이 면제하거나 우리가 모른다', () => {
    expect(judge(plan, { isMock: true })).toBeNull()
    expect(judge(plan, { isMock: null })).toBeNull()
  })

  it('계약 수(국내 선물·옵션)·달러 계좌는 0픽셀 — 환율을 지어내지 않는다', () => {
    expect(judge(plan, { sizeType: 'shares' })).toBeNull()
    expect(judge(plan, { sizeType: 'usdt' })).toBeNull()
  })
})

describe('배선 — 조건검색 간편등록 모달이 그 줄을 실제로 그린다', () => {
  const src = readFileSync(
    join(__dirname, '..', 'components', 'condition', 'RegisterConfirmModal.tsx'),
    'utf-8',
  )

  it('두 판정을 같은 한 벌에서 불러온다', () => {
    expect(src).toMatch(
      /import \{ strategyDailyOrderLimitNote, strategyOrderLimitNote \} from '\.\.\/\.\.\/lib\/strategyOrderLimitNote'/,
    )
  })

  it('★같은 응답에서 두 칸을 함께 읽는다★ 새 요청 0건 — `fetchMyLicense` 는 그대로 1회다', () => {
    expect(src).toContain('limits?.order_limits?.per_stock')
    expect(src).toContain('limits?.order_limits?.daily')
    expect(src.match(/fetchMyLicense\(\)/g)?.length).toBe(1)
  })

  it('★두 줄이 같은 입력 객체를 본다★ 갈라지면 한 화면이 서로 다른 계획으로 셈한다', () => {
    expect(src).toContain('const limitNoteInput = {')
    expect(src).toContain('strategyOrderLimitNote(limitNoteInput)')
    expect(src).toContain('strategyDailyOrderLimitNote(limitNoteInput)')
  })

  it('그 줄을 JSX 로 그린다 — 종목당 줄 바로 아래, 접수 시간대 칸보다 위다', () => {
    expect(src).toContain('{dailyLimitNote}')
    const perStock = src.indexOf('{orderLimitNote && (')
    const daily = src.indexOf('{dailyLimitNote && (')
    expect(perStock).toBeGreaterThan(0)
    expect(daily).toBeGreaterThan(perStock)
    expect(daily).toBeLessThan(src.indexOf('cond-venue'))
  })

  it('등록을 막지 않는다 — 제출 경로·요청 본문에 이 판정이 0건이다', () => {
    const handler = src.slice(src.indexOf('const handleRegister'), src.indexOf('return ('))
    expect(handler).not.toContain('dailyLimitNote')
    expect(handler).not.toContain('dailyLimit')
    expect(src).not.toMatch(/disabled=\{[^}]*dailyLimitNote/)
  })

  it('한도 숫자를 화면에 적어 두지 않았다 — 서버가 준 값만 쓴다', () => {
    expect(src).not.toContain('1_000_000')
    expect(src).not.toContain("'1000000'")
  })
})

describe('배선 — AI 포착종목 확인창이 그 줄을 실제로 그린다', () => {
  const src = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'AIRecommendations.tsx'),
    'utf-8',
  )

  it('두 판정을 같은 한 벌에서 불러온다', () => {
    expect(src).toMatch(
      /import \{ strategyDailyOrderLimitNote, strategyOrderLimitNote \} from '\.\.\/\.\.\/lib\/strategyOrderLimitNote'/,
    )
  })

  it('★같은 응답에서 두 칸을 함께 읽는다★ 상시 화면에 조회를 더하지 않는다', () => {
    expect(src).toContain('limits?.order_limits?.per_stock')
    expect(src).toContain('limits?.order_limits?.daily')
    expect(src.match(/fetchMyLicense\(\)/g)?.length).toBe(1)
    expect(src).toContain('licenseAskedRef')
  })

  it('★두 줄이 같은 입력 객체를 본다★ 그리고 등록되는 계획(`plan`)으로 셈한다', () => {
    expect(src).toContain('const limitNoteInput = {')
    expect(src).toContain('strategyOrderLimitNote(limitNoteInput)')
    expect(src).toContain('strategyDailyOrderLimitNote(limitNoteInput)')
    expect(src).toContain('perTierAmount: plan.entrySize')
  })

  it('그 줄을 JSX 로 그린다 — 종목당 줄 바로 아래, 접수 시간대 칸보다 위다', () => {
    expect(src).toContain('{dailyLimitNote}')
    const perStock = src.indexOf('{orderLimitNote && (')
    const daily = src.indexOf('{dailyLimitNote && (')
    expect(perStock).toBeGreaterThan(0)
    expect(daily).toBeGreaterThan(perStock)
    expect(daily).toBeLessThan(src.indexOf('aipick-venue'))
  })

  it('등록을 막지 않는다 — 제출 경로에 이 판정이 0건이다', () => {
    const body = src.slice(src.indexOf('const handleRegister'), src.indexOf('// #18'))
    expect(body).not.toContain('dailyLimitNote')
    expect(body).not.toContain('dailyLimit')
  })

  it('「상향·업그레이드」를 말하지 않는다 — 등급은 사람이 정할 몫이다', () => {
    expect(src).not.toContain('업그레이드')
    expect(src).not.toContain('등급 상향')
  })
})
