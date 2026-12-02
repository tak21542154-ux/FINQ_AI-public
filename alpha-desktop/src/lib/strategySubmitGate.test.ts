import { describe, it, expect } from 'vitest'
import { INSTANCE_ADD_WHERE } from './instanceStartGuide'
import { strategySubmitGate } from './strategySubmitGate'

describe('strategySubmitGate', () => {
  it('로그아웃이면 못 누르고, 로그인부터 하라고 말한다', () => {
    const g = strategySubmitGate({ loggedIn: false, hasAccount: false, submitting: false })
    expect(g.disabled).toBe(true)
    expect(g.reason).toContain('로그인이 필요합니다')
  })

  it('★로그아웃인데 로컬 인스턴스가 있어도★ 못 누른다 — 예전 `!activeInst` 가 놓치던 자리', () => {
    // InstanceAddModal 이 미인증에서 만드는 backendId 없는 인스턴스: activeInst 는 있다.
    const g = strategySubmitGate({ loggedIn: false, hasAccount: false, submitting: false })
    expect(g.disabled).toBe(true)
    expect(g.reason).toContain('로그인')
    expect(g.reason).not.toContain('인스턴스를 먼저 연결')
  })

  it('로그인은 됐는데 계좌가 안 붙었으면 계좌 연결을 말한다(로그인 말이 아니다)', () => {
    const g = strategySubmitGate({ loggedIn: true, hasAccount: false, submitting: false })
    expect(g.disabled).toBe(true)
    expect(g.reason).toContain(`증권사/거래소 계좌를 먼저 연결하세요 — ${INSTANCE_ADD_WHERE}`)
  })

  it('둘 다 되면 누를 수 있고 띄울 사유가 없다', () => {
    expect(strategySubmitGate({ loggedIn: true, hasAccount: true, submitting: false }))
      .toEqual({ disabled: false, reason: null })
  })

  it('등록 중에는 못 누르지만 사유를 띄우지 않는다 — 막힌 게 아니라 진행 중이다', () => {
    const g = strategySubmitGate({ loggedIn: true, hasAccount: true, submitting: true })
    expect(g.disabled).toBe(true)
    expect(g.reason).toBeNull()
  })

  // ── ③ 붙을 수 없는 증권사 계좌 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᶜ) ──────────
  const DEAD = { mark: '⛔', text: 'IBKR 는 아직 연동되지 않았습니다.' }

  it('계좌는 붙었는데 그 증권사로 주문이 안 나가면 못 누르고, 사유 전문과 갈 길을 말한다', () => {
    const g = strategySubmitGate({ loggedIn: true, hasAccount: true, submitting: false, deadNotice: DEAD })
    expect(g.disabled).toBe(true)
    expect(g.reason).toContain('⛔')
    expect(g.reason).toContain('이 계좌로는 주문이 나가지 않습니다')
    // 사유를 새로 쓰지 않고 `deadInstanceNotice` 문장을 그대로 싣는다.
    expect(g.reason).toContain('IBKR 는 아직 연동되지 않았습니다.')
    // 막기만 하고 끝내지 않는다 — 다른 계좌를 고르면 등록된다는 길까지 적는다.
    expect(g.reason).toContain('다른 계좌를 고르시면')
  })

  it('★계좌가 아예 없으면 «이 계좌로는» 이라고 말하지 않는다★ — 있지도 않은 계좌 이야기가 된다', () => {
    const g = strategySubmitGate({ loggedIn: true, hasAccount: false, submitting: false, deadNotice: DEAD })
    expect(g.reason).toContain(`증권사/거래소 계좌를 먼저 연결하세요 — ${INSTANCE_ADD_WHERE}`)
    expect(g.reason).not.toContain('이 계좌로는')
  })

  it('로그아웃이 죽은 계좌보다 먼저다 — 로그인부터 해야 계좌를 바꿀 수 있다', () => {
    const g = strategySubmitGate({ loggedIn: false, hasAccount: true, submitting: false, deadNotice: DEAD })
    expect(g.reason).toContain('로그인이 필요합니다')
  })

  it('★모르는 계좌는 막지 않는다★ `deadNotice` 가 없으면 예전과 똑같이 눌린다 (§178)', () => {
    expect(strategySubmitGate({ loggedIn: true, hasAccount: true, submitting: false, deadNotice: null }))
      .toEqual({ disabled: false, reason: null })
    // 넘기지 않는 호출부(다른 화면)도 한 글자 다르지 않아야 한다.
    expect(strategySubmitGate({ loggedIn: true, hasAccount: true, submitting: false }))
      .toEqual({ disabled: false, reason: null })
  })
})
