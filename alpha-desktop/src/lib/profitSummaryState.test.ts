import { describe, it, expect } from 'vitest'
import { profitSummaryState } from './profitSummaryState'

describe('profitSummaryState', () => {
  it('체결내역을 못 읽었으면 수치를 그리지 않고 무엇을 해야 하는지 말한다', () => {
    const s = profitSummaryState({ loaded: false, orderCount: 0 })
    expect(s.kind).toBe('unloaded')
    expect(s.showStats).toBe(false)
    expect(s.note).toContain('브리지')
  })

  it('읽었고 당일 체결이 없으면 수치를 그리지 않되 미연결과 다른 말을 한다', () => {
    const s = profitSummaryState({ loaded: true, orderCount: 0 })
    expect(s.kind).toBe('empty')
    expect(s.showStats).toBe(false)
    expect(s.note).not.toBe(profitSummaryState({ loaded: false, orderCount: 0 }).note)
  })

  it('체결이 있으면 수치를 그린다', () => {
    const s = profitSummaryState({ loaded: true, orderCount: 3 })
    expect(s.kind).toBe('ready')
    expect(s.showStats).toBe(true)
    expect(s.note).toBeNull()
  })

  // ★막는 쪽으로 틀리지 않는다★ 플래그가 안 켜졌어도 체결이 들어와 있으면 보여준다.
  it('플래그가 false 여도 체결이 있으면 숨기지 않는다', () => {
    expect(profitSummaryState({ loaded: false, orderCount: 2 }).showStats).toBe(true)
  })

  // 매수만 있는 날의 실현손익 0 은 '못 읽음'이 아니라 집계 결과다.
  it('매수만 있는 날도 ready 다 — 정상 집계된 0 을 숨기지 않는다', () => {
    expect(profitSummaryState({ loaded: true, orderCount: 1 }).kind).toBe('ready')
  })

  // 잔고 문구를 베끼면 잔고가 보이는 고객에게 거짓이 된다(TR 두 개가 따로 논다).
  it('미연결 문구가 체결내역을 가리킨다 — 잔고라고 말하지 않는다', () => {
    const note = profitSummaryState({ loaded: false, orderCount: 0 }).note ?? ''
    expect(note).toContain('체결내역')
    expect(note).not.toContain('잔고')
  })
})
