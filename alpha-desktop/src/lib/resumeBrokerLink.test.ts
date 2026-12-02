import { describe, it, expect } from 'vitest'
import {
  RESUME_BROKER_ACTION,
  resumeBrokerLinkPrompt,
} from './resumeBrokerLink'

/**
 * ★2단계에서 [뒤로] 로 돌아온 고객에게 «되돌아가는 손잡이»를 준다
 *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ)★
 *
 * 종전에는 [뒤로] 가 `setLoginStep(1)` 뿐이라, 토큰이 이미 있는데도
 * 아이디·비밀번호를 처음부터 다시 넣어야 2단계로 갈 수 있었다.
 */
describe('증권사 연동으로 되돌아가는 손잡이', () => {
  it('2단계에서 돌아온 고객에게만 뜬다', () => {
    expect(resumeBrokerLinkPrompt({ cameBackFromBroker: true, blocked: false })).not.toBeNull()
  })

  it('아직 2단계에 가 본 적 없는 고객에게는 아무것도 안 낸다', () => {
    // 처음 앱을 켠 고객 — 로그인 폼만 있어야 한다.
    expect(resumeBrokerLinkPrompt({ cameBackFromBroker: false, blocked: false })).toBeNull()
    expect(resumeBrokerLinkPrompt({ cameBackFromBroker: false, blocked: true })).toBeNull()
  })

  it('연동 조회가 막힌 자리에서는 «일부러 멈춘 판단»을 건너뛰게 하지 않는다', () => {
    // 「연동 상태를 확인하지 못했습니다」 칸은 같은 계좌를 또 만들지 않으려고
    // 멈춘 곳이다(loginOnboardDecision). 여기서 2단계로 건너뛰면 안 된다.
    expect(resumeBrokerLinkPrompt({ cameBackFromBroker: true, blocked: true })).toBeNull()
  })

  it('왜 비밀번호를 다시 안 넣어도 되는지와 아래 칸이 왜 비어 있는지를 말한다', () => {
    const p = resumeBrokerLinkPrompt({ cameBackFromBroker: true, blocked: false })!
    expect(p.note).toContain('로그인은 이미 마치셨')
    expect(p.note).toContain('다시 넣지 않으셔도')
    expect(p.note).toContain('다른 아이디로 로그인')
  })

  it('연동이 «끝났다»고 우기지 않는다(§178)', () => {
    const p = resumeBrokerLinkPrompt({ cameBackFromBroker: true, blocked: false })!
    expect(p.note).not.toContain('연동을 마치')
    expect(p.note).not.toContain('연동이 완료')
  })

  it('손잡이 이름이 안내 문장이 가리키는 이름과 어긋나지 않는다', () => {
    const p = resumeBrokerLinkPrompt({ cameBackFromBroker: true, blocked: false })!
    expect(p.action).toBe(RESUME_BROKER_ACTION)
    expect(p.note).toContain(`[${p.action}]`)
  })
})
