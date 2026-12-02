import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CREDIT_STRATEGY_BADGE,
  CREDIT_STRATEGY_LABEL,
  CREDIT_STRATEGY_RISK,
  creditStrategyApplies,
  creditStrategyBadgeText,
  creditStrategyNote,
} from './creditStrategyNote'
import { scheduledGroup } from './strategyRunPausedSummary'

describe('creditStrategyApplies — 모르면 침묵한다(§178)', () => {
  it('서버가 true 라고 말한 회만 참이다', () => {
    expect(creditStrategyApplies({ useCredit: true })).toBe(true)
  })

  it('구버전 서버(칸 없음)는 «아니다» 가 아니라 «모른다» 라 침묵한다', () => {
    expect(creditStrategyApplies({})).toBe(false)
    expect(creditStrategyApplies({ useCredit: undefined })).toBe(false)
    expect(creditStrategyApplies({ useCredit: null })).toBe(false)
  })

  it('참처럼 생긴 값은 참이 아니다 — 없는 레버리지를 경고하지 않는다', () => {
    for (const v of ['true', 1, {}, [], 'Y']) {
      expect(creditStrategyApplies({ useCredit: v })).toBe(false)
    }
  })

  it('false 는 현금 매수다 — 아무 말도 하지 않는다', () => {
    expect(creditStrategyApplies({ useCredit: false })).toBe(false)
  })
})

describe('creditStrategyNote — 툴팁 한 줄', () => {
  it('신용 전략에는 제목과 위험을 함께 적는다', () => {
    expect(creditStrategyNote({ useCredit: true })).toBe(
      `${CREDIT_STRATEGY_LABEL} — ${CREDIT_STRATEGY_RISK}`,
    )
  })

  it('말할 근거가 없으면 null 이다', () => {
    expect(creditStrategyNote({})).toBeNull()
    expect(creditStrategyNote({ useCredit: false })).toBeNull()
  })

  it('이자율·기간·반대매매 시점을 0글자 쓴다 — 백엔드가 안 싣는다', () => {
    const note = creditStrategyNote({ useCredit: true })!
    for (const banned of ['이자율', '%', '일', '반대매매', '상환']) {
      expect(note).not.toContain(banned)
    }
  })
})

describe('creditStrategyBadgeText — 살아 있는 전략에만 적는다', () => {
  it('엔진이 아직 보는 넷에는 배지를 낸다', () => {
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting']) {
      expect(creditStrategyBadgeText(st, true)).toBe(CREDIT_STRATEGY_BADGE)
    }
  })

  it('★일시정지한 전략에도 낸다(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓙ)★ 빌린 돈은 그대로 남아 있다', () => {
    // 되돌릴 수 있는 정지라 산 주식이 그대로 남고 이자가 붙는다 — 멈춰 두면
    // 「빌린 돈으로 샀다」를 읽을 자리가 폰·PC 어디에도 0곳이었다.
    expect(creditStrategyBadgeText('paused', true)).toBe(CREDIT_STRATEGY_BADGE)
  })

  it('끝난 전략에는 «매수» 를 앞날의 이야기로 적지 않는다', () => {
    for (const st of ['exited', 'expired', 'cancelled', 'canceled']) {
      expect(creditStrategyBadgeText(st, true)).toBe('')
    }
  })

  it('★문을 베껴 적지 않았다★ 이웃들이 쓰는 판정 한 벌과 답이 같다', () => {
    // 상태 이름을 이 모듈에 손으로 나열하면 다시 갈라진다(ⓕ 가 갈라진 방식이다).
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting', 'paused']) {
      expect(scheduledGroup(st)).toBe('active')
      expect(creditStrategyBadgeText(st, true)).toBe(CREDIT_STRATEGY_BADGE)
    }
    for (const st of ['exited', 'expired', 'cancelled']) {
      expect(scheduledGroup(st)).toBe('closed')
      expect(creditStrategyBadgeText(st, true)).toBe('')
    }
  })

  it('현금 전략·모르는 회에는 상태와 무관하게 0글자다', () => {
    expect(creditStrategyBadgeText('entered', false)).toBe('')
    expect(creditStrategyBadgeText('entered', undefined)).toBe('')
    expect(creditStrategyBadgeText(null, true)).toBe('')
  })
})

describe('새 어휘를 0글자 짓지 않았다 — 폰 등록 폼 글자 그대로', () => {
  const mobile = join(__dirname, '../../../alpha-mobile')

  it('제목·경고가 폰 등록 폼 스위치에 실제로 있다', () => {
    const form = readFileSync(join(mobile, 'app/scheduled-new.tsx'), 'utf-8')
    expect(form).toContain(`>${CREDIT_STRATEGY_LABEL}<`)
    expect(form).toContain(CREDIT_STRATEGY_RISK)
  })

  it('폰 짝 모듈과 한 글자도 다르지 않다 — 두 기기가 같은 말을 한다', () => {
    const phone = readFileSync(join(mobile, 'src/lib/creditStrategyNote.ts'), 'utf-8')
    expect(phone).toContain(`'${CREDIT_STRATEGY_LABEL}'`)
    expect(phone).toContain(CREDIT_STRATEGY_RISK)
  })
})
