import { describe, it, expect } from 'vitest'
import { selectedQuoteAgeNote, SELECTED_QUOTE_STALE_AFTER_MS } from './selectedQuoteAge'

// 2026-01-02 14:03 로컬. `hhmm` 이 로컬 시각을 쓰므로 시각 문자열도 로컬로 만든다.
const AT = new Date(2026, 0, 2, 14, 3, 0).getTime()

describe('selectedQuoteAgeNote', () => {
  it('실시간 시세를 그리는 중이면 아무 말도 하지 않는다', () => {
    const n = selectedQuoteAgeNote({ live: true, listAt: AT, now: AT + 10 * 60_000 })
    expect(n.text).toBeNull()
    expect(n.stale).toBe(false)
  })

  it('받은 시각을 모르면 지어내지 않고 침묵한다', () => {
    expect(selectedQuoteAgeNote({ live: false, listAt: null, now: AT }).text).toBeNull()
  })

  it('폴백을 그리는 중이면 언제 받은 값인지 말한다', () => {
    const n = selectedQuoteAgeNote({ live: false, listAt: AT, now: AT + 5_000 })
    expect(n.text).toBe('14:03 기준 · 목록에서 받은 값')
    expect(n.stale).toBe(false)
  })

  it('폴링 두 번을 넘겨 새 값이 안 오면 멈춘 것으로 말한다', () => {
    const n = selectedQuoteAgeNote({ live: false, listAt: AT, now: AT + 3 * 60_000 })
    expect(n.stale).toBe(true)
    expect(n.text).toBe('14:03 기준 · 목록에서 받은 값 — 그 뒤로 3분 동안 새 값이 오지 않았습니다')
  })

  it('경계 — 90초까지는 멈췄다고 하지 않는다(폴링 45초의 두 배)', () => {
    expect(SELECTED_QUOTE_STALE_AFTER_MS).toBe(90_000)
    expect(selectedQuoteAgeNote({ live: false, listAt: AT, now: AT + 89_999 }).stale).toBe(false)
    expect(selectedQuoteAgeNote({ live: false, listAt: AT, now: AT + 90_000 }).stale).toBe(true)
  })

  it('시계가 뒤로 가도 미래를 말하지 않는다', () => {
    const n = selectedQuoteAgeNote({ live: false, listAt: AT, now: AT - 60_000 })
    expect(n.stale).toBe(false)
    expect(n.text).toBe('14:03 기준 · 목록에서 받은 값')
  })
})
