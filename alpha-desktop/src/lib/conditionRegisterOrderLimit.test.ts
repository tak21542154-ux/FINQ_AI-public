/**
 * ★조건검색 간편등록이 «내 등급에서는 전송되지 않는 금액» 을 등록 전에 말한다★
 *   (BACKLOG 조각 `ᵈʳᵛ-ᶜⁿᵈᵒʳᵈˡⁱᵐ`)
 *
 * 이 화면은 고객이 금액을 치는 폼이 아니다 — 환경설정 값으로 **1회 투입·차수·배수를
 * 전부 스스로 정해** 등록한다. 그래서 「1회 투입 1,000,000원 · 3차수 2배수」 가
 * 체험판(종목당 50만원) 고객에게도 그대로 서고, 엔진은 주문마다 막는다.
 *
 * 배선 시험이 함께 있는 이유: 이 줄의 값은 ⟪그 모달이 실제로 부르고 그린다⟫ 는
 * 사실에 전부 걸려 있다. 판정만 초록이고 화면이 안 그리면 고객에게는 0픽셀이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dcaTierAmounts, dcaPlannedTotal } from './dcaPreview'
import { strategyOrderLimitNote } from './strategyOrderLimitNote'

const TRIAL = 500_000

describe('dcaTierAmounts — 가격을 보지 않고 회차별 투입금을 센다', () => {
  it('배수 1 이면 모든 회차가 같은 금액이다', () => {
    expect(dcaTierAmounts({ perTierAmount: 500_000, multiplier: 1, tiers: 3 }))
      .toEqual([500_000, 500_000, 500_000])
  })

  it('배수^(차수-1) 로 커진다 — 엔진의 식과 같다', () => {
    expect(dcaTierAmounts({ perTierAmount: 100_000, multiplier: 2, tiers: 4 }))
      .toEqual([100_000, 200_000, 400_000, 800_000])
  })

  it('1회 투입금이 0 이하면 빈 배열 — 0 원으로 넘겨짚지 않는다', () => {
    expect(dcaTierAmounts({ perTierAmount: 0, multiplier: 2, tiers: 3 })).toEqual([])
    expect(dcaTierAmounts({ perTierAmount: -1, multiplier: 2, tiers: 3 })).toEqual([])
  })

  it('회차·배수 클램프가 `dcaTiersUnderCap` 과 같다(1~10 · 배수 최소 1)', () => {
    expect(dcaTierAmounts({ perTierAmount: 1, multiplier: 1, tiers: 99 })).toHaveLength(10)
    expect(dcaTierAmounts({ perTierAmount: 1, multiplier: 1, tiers: 0 })).toHaveLength(1)
    expect(dcaTierAmounts({ perTierAmount: 100, multiplier: 0.5, tiers: 2 }))
      .toEqual([100, 100])
  })

  it('합이 `dcaPlannedTotal` 과 한 글자도 다르지 않다 — 둘이 갈라지면 안 된다', () => {
    const input = { perTierAmount: 300_000, multiplier: 2, tiers: 5 }
    const sum = dcaTierAmounts(input).reduce((a, b) => a + b, 0)
    expect(sum).toBe(dcaPlannedTotal(input))
    expect(dcaPlannedTotal({ perTierAmount: 0, multiplier: 2, tiers: 3 })).toBe(0)
  })
})

describe('간편등록 금액이 한도를 넘는 그 회 — 판정은 등록 폼과 한 벌이다', () => {
  const judge = (perTierAmount: number, multiplier: number, tiers: number) =>
    strategyOrderLimitNote({
      tierAmounts: dcaTierAmounts({ perTierAmount, multiplier, tiers }),
      amountKnown: true,
      sizeType: 'krw',
      perStockLimit: TRIAL,
      isMock: false,
    })

  it('환경설정 종목당 매수상한 100만원을 옮겨 온 1차가 바로 한도를 넘는다', () => {
    const note = judge(1_000_000, 1, 3)
    expect(note).toContain('1차 투입 금액 1,000,000원')
    expect(note).toContain('종목당 주문 한도(500,000원)')
    expect(note).toContain('3개 회차가 모두')
  })

  it('기본값 50만원 + 배수 2 면 ⟪2차부터⟫ 막힌다 — 1차는 한도와 같아 통과다', () => {
    const note = judge(500_000, 2, 3)
    expect(note).toContain('2차 투입 금액 1,000,000원')
    expect(note).toContain('3개 회차 중 2개가')
  })

  it('기본값 50만원 · 배수 1 은 0픽셀 — 한도와 딱 같은 금액은 넘은 것이 아니다', () => {
    expect(judge(500_000, 1, 3)).toBeNull()
  })

  it('국내 선물·옵션(계약 수)·달러 계좌는 0픽셀 — 환율을 지어내지 않는다', () => {
    const tierAmounts = dcaTierAmounts({ perTierAmount: 1_000_000, multiplier: 1, tiers: 1 })
    expect(strategyOrderLimitNote({
      tierAmounts, amountKnown: false, sizeType: 'shares', perStockLimit: TRIAL, isMock: false,
    })).toBeNull()
    expect(strategyOrderLimitNote({
      tierAmounts, amountKnown: true, sizeType: 'usdt', perStockLimit: TRIAL, isMock: false,
    })).toBeNull()
  })
})

describe('배선 — 조건검색 간편등록 모달이 그 줄을 실제로 그린다', () => {
  const src = readFileSync(
    join(__dirname, '..', 'components', 'condition', 'RegisterConfirmModal.tsx'),
    'utf-8',
  )

  it('모달이 두 한 벌을 불러온다', () => {
    expect(src).toMatch(/import \{ dcaTierAmounts \} from '\.\.\/\.\.\/lib\/dcaPreview'/)
    // 2026-10-09(조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁)부터 같은 한 벌에서 ⟪둘⟫ 을 불러온다 —
    // 일일 매수 한도 줄의 배선은 `quickRegisterDailyOrderLimit.test.ts` 가 못박는다.
    expect(src).toMatch(/import \{[^}]*\bstrategyOrderLimitNote\b[^}]*\} from '\.\.\/\.\.\/lib\/strategyOrderLimitNote'/)
  })

  it('한도를 서버에서 읽는다 — 모달이 숫자를 들고 있지 않다', () => {
    expect(src).toContain('fetchMyLicense()')
    expect(src).toContain('limits?.order_limits?.per_stock')
    expect(src).not.toMatch(/500[_,]?000\s*\/\/.*한도/)
  })

  it('★등록되는 회차·배수로 셈한다★ 화면이 다른 계획으로 재지 않는다', () => {
    expect(src).toMatch(/dcaTierAmounts\(\{ perTierAmount: entrySize, multiplier, tiers \}\)/)
  })

  it('★모의 여부는 등록될 계좌(`targetInst`)에서 본다★ 활성 계좌가 아니다', () => {
    expect(src).toMatch(/isMock: targetInst \? targetInst\.isMock : null/)
  })

  it('그 줄을 JSX 로 그린다 — 「1회 투입 …」 바로 아래다', () => {
    expect(src).toContain('{orderLimitNote}')
    const sizeLine = src.indexOf('1회 투입 ${entrySize.toLocaleString()}')
    const drawn = src.indexOf('{orderLimitNote && (')
    expect(sizeLine).toBeGreaterThan(0)
    expect(drawn).toBeGreaterThan(sizeLine)
    // 접수 시간대 select 보다 **위** 다 — 금액을 적은 그 자리에서 말한다.
    expect(drawn).toBeLessThan(src.indexOf('cond-venue'))
  })

  it('등록을 막지 않는다 — 제출 경로·요청 본문에 이 판정이 0건이다', () => {
    const handler = src.slice(src.indexOf('const handleRegister'), src.indexOf('return ('))
    expect(handler).not.toContain('orderLimitNote')
    expect(src).not.toMatch(/disabled=\{[^}]*orderLimitNote/)
  })

  it('「상향·업그레이드」를 말하지 않는다 — 등급은 사람이 정할 몫이다', () => {
    expect(src).not.toContain('업그레이드')
  })
})
