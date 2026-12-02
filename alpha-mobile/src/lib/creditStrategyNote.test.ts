import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CREDIT_STRATEGY_LABEL,
  CREDIT_STRATEGY_RISK,
  creditStrategyApplies,
  creditStrategyNote,
} from './creditStrategyNote'
import { scheduledGroup } from './scheduledPausedView'

describe('creditStrategyApplies', () => {
  it('서버가 true 라고 말한 회만 참이다', () => {
    expect(creditStrategyApplies({ useCredit: true })).toBe(true)
  })

  it('false 는 거짓이다', () => {
    expect(creditStrategyApplies({ useCredit: false })).toBe(false)
  })

  it('★모름은 참이 아니다★ 구버전 서버는 이 칸을 안 준다', () => {
    expect(creditStrategyApplies({})).toBe(false)
    expect(creditStrategyApplies({ useCredit: undefined })).toBe(false)
    expect(creditStrategyApplies({ useCredit: null })).toBe(false)
  })

  it('★boolean 이 아닌 참 같은 값은 참이 아니다★ 없는 레버리지를 경고하지 않는다', () => {
    for (const v of ['true', 'loan', 1, {}, []]) {
      expect(creditStrategyApplies({ useCredit: v })).toBe(false)
    }
  })
})

describe('creditStrategyNote', () => {
  it('신용융자 전략에는 이름과 위험을 같은 줄에 적는다', () => {
    const note = creditStrategyNote({ useCredit: true })!
    expect(note).toContain(CREDIT_STRATEGY_LABEL)
    expect(note).toContain(CREDIT_STRATEGY_RISK)
  })

  it('★모르는 회·현금 회는 줄을 안 그린다★', () => {
    expect(creditStrategyNote({ useCredit: false })).toBeNull()
    expect(creditStrategyNote({})).toBeNull()
    expect(creditStrategyNote({ useCredit: 'true' })).toBeNull()
  })

  it('★짐작을 0글자 쓴다★ 이자율·기간·반대매매 시점을 지어내지 않는다', () => {
    const note = creditStrategyNote({ useCredit: true })!
    for (const banned of ['이자율', '%', '일', '반대매매', '만기']) {
      expect(note.includes(banned)).toBe(false)
    }
  })
})

describe('★새 어휘를 0글자 지었다★ 두 상수는 등록 폼 스위치 글자 그대로다', () => {
  const form = readFileSync(resolve(__dirname, '..', '../app/scheduled-new.tsx'), 'utf-8')

  it('제목은 등록 폼 스위치 제목과 한 글자도 같다', () => {
    expect(form).toContain(`>${CREDIT_STRATEGY_LABEL}<`)
  })

  it('위험 문장은 등록 폼 경고와 한 글자도 같다', () => {
    expect(form).toContain(CREDIT_STRATEGY_RISK)
  })
})

describe('예약매매 카드가 신용융자 줄을 실제로 그린다', () => {
  const src = readFileSync(resolve(__dirname, '..', '../app/(tabs)/scheduled.tsx'), 'utf-8')

  it('판정을 부르고, 그 값을 그리는 자리가 있다', () => {
    expect(src).toContain("from '../../src/lib/creditStrategyNote'")
    expect(src).toContain('creditStrategyNote({ useCredit: s.use_credit })')
  })

  it('★같은 판정을 카드가 다시 쓰지 않는다★ 화면에 use_credit 직접 비교가 없다', () => {
    expect(src.includes('s.use_credit ===')).toBe(false)
    expect(src.includes('s.use_credit ?')).toBe(false)
  })

  it('★끝난 전략에는 안 그린다 · 일시정지에는 그린다★ 문이 판정 한 벌이다', () => {
    // 2026-09-28(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓙ) 까지 문은 넷(`isActive` 둘 + entering·exiting)이라
    // 폰·PC 가 **같이** `paused` 에 0픽셀이었다 — 그런데 이 목록은 일시정지한 전략도
    // 같은 카드로 그리고, 빌린 돈으로 산 주식은 그대로 남아 이자가 붙는다.
    const at = src.indexOf('creditStrategyNote({ useCredit: s.use_credit })')
    expect(at).toBeGreaterThan(0)
    const gate = src.slice(src.lastIndexOf('{scheduledGroup', at), at)
    expect(gate).toContain("scheduledGroup(s.status) === 'active'")
    // ★상태 이름을 이 블록에 손으로 나열하지 않는다★ 그렇게 고치면 다시 갈라진다.
    expect(gate).not.toContain('isActive')
    expect(scheduledGroup('paused')).toBe('active')
    for (const dead of ['exited', 'expired', 'cancelled']) {
      expect(scheduledGroup(dead)).toBe('closed')
    }
  })

  it('물타기 줄들 아래에 선다 — 「얼마」 다음에 「누구 돈」 이다', () => {
    const plan = src.indexOf('dcaPlanNote({')
    const tier = src.indexOf('dcaTierProgressNote({')
    const credit = src.indexOf('creditStrategyNote({ useCredit: s.use_credit })')
    expect(plan).toBeGreaterThan(0)
    expect(tier).toBeGreaterThan(plan)
    expect(credit).toBeGreaterThan(tier)
  })
})
