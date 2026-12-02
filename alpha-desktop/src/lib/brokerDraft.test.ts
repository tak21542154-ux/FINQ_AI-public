import { describe, it, expect } from 'vitest'
import { brokerDraftNote } from './brokerDraft'
import { BROKERS } from '../types'
import { LOGIN_METHODS } from './brokerCatalog'

/**
 * ★되돌아온 2단계가 고객이 고른 것을 기억한다
 *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹)★
 *
 * 종전에는 [뒤로] 로 물러나면 `Step2Broker` 가 언마운트되며 `sel` 이 사라져,
 * 되돌아온 고객이 대분류부터 네 칸을 다시 짚어야 했다.
 */
describe('되돌아온 증권사 연동 화면이 적는 한 줄', () => {
  it('고른 것이 없으면 아무 말도 안 한다', () => {
    expect(brokerDraftNote({ brokerId: '', loginMethod: '' })).toBeNull()
  })

  it('이름을 모르는 거래소면 지어내지 않고 입을 다문다 (§178)', () => {
    expect(brokerDraftNote({ brokerId: '없는거래소', loginMethod: 'openapi' })).toBeNull()
  })

  it('고른 거래소 이름을 «앱이 쓰는 그 이름 그대로» 적는다', () => {
    const kiwoom = BROKERS.find((b) => b.id === 'kiwoom')!
    const note = brokerDraftNote({ brokerId: 'kiwoom', loginMethod: '' })!
    expect(note).toContain(kiwoom.name)
  })

  it('연결 방식까지 골랐으면 그 이름도 같이 적는다', () => {
    const note = brokerDraftNote({ brokerId: 'kiwoom', loginMethod: 'openapi' })!
    expect(note).toContain(LOGIN_METHODS.openapi.label)
  })

  it('키를 받는 방식이면 «다시 넣어야 한다»를 반드시 같이 말한다', () => {
    // 여기가 이 줄의 존재 이유다 — 다 기억했다고 믿고 빈 칸으로 [연결 테스트] 를
    // 누르면 실패한다. 키는 일부러 안 들고 있기 때문이다.
    expect(LOGIN_METHODS.openapi.needsKey).toBe(true)
    const note = brokerDraftNote({ brokerId: 'kiwoom', loginMethod: 'openapi' })!
    expect(note).toContain('다시 넣어')
  })

  it('시크릿을 안 받는 방식에는 시크릿 이야기를 안 적는다', () => {
    // 키만 받는 방식이 실제로 있어야 이 규칙이 의미가 있다 — 없으면 건너뛴다.
    const keyOnly = Object.values(LOGIN_METHODS).find((m) => m.needsKey && !m.needsSecret)
    if (!keyOnly) return
    const broker = BROKERS.find((b) => b.id === 'kiwoom')!
    const note = brokerDraftNote({ brokerId: broker.id, loginMethod: keyOnly.id })!
    expect(note).not.toContain('시크릿')
  })

  it('키를 안 받는 방식(HTS 로그인)에는 키 이야기를 아예 안 적는다', () => {
    expect(LOGIN_METHODS.ocx.needsKey).toBe(false)
    const note = brokerDraftNote({ brokerId: 'kiwoom', loginMethod: 'ocx' })!
    expect(note).not.toContain('다시 넣어')
  })
})
