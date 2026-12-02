import { describe, it, expect } from 'vitest'
import { profitFetchedAtNote, PROFIT_STALE_AFTER_MS } from './profitFetchedAt'

// 2026-08-28 14:03 KST = 05:03 UTC
const AT = Date.UTC(2026, 7, 28, 5, 3, 0)

describe('profitFetchedAtNote', () => {
  it('못 받았으면 줄을 만들지 않는다 — 없는 시각을 지어내지 않는다', () => {
    expect(profitFetchedAtNote(null, AT)).toBeNull()
  })

  it('KST 로 시각을 찍는다', () => {
    expect(profitFetchedAtNote(AT, AT)!.text).toContain('기준 14:03')
  })

  it('자정 넘김도 KST 로 맞다 (UTC 15:00 = 다음날 00:00 KST)', () => {
    const at = Date.UTC(2026, 7, 28, 15, 0, 0)
    expect(profitFetchedAtNote(at, at)!.text).toContain('기준 00:00')
  })

  it('1분 미만은 방금', () => {
    const n = profitFetchedAtNote(AT, AT + 59_000)!
    expect(n.text).toContain('방금 받은 값')
    expect(n.stale).toBe(false)
  })

  it('분 단위로 센다', () => {
    expect(profitFetchedAtNote(AT, AT + 12 * 60_000)!.text).toContain('12분 전에 받은 값')
  })

  it('60분부터는 시간 단위', () => {
    expect(profitFetchedAtNote(AT, AT + 3 * 60 * 60_000)!.text).toContain('3시간 전에 받은 값')
  })

  it('24시간부터는 일 단위', () => {
    expect(profitFetchedAtNote(AT, AT + 26 * 60 * 60_000)!.text).toContain('1일 전에 받은 값')
  })

  it('임계 직전은 신선, 임계부터 낡음', () => {
    expect(profitFetchedAtNote(AT, AT + PROFIT_STALE_AFTER_MS - 1)!.stale).toBe(false)
    expect(profitFetchedAtNote(AT, AT + PROFIT_STALE_AFTER_MS)!.stale).toBe(true)
  })

  it('시계가 뒤로 가도 미래라고 말하지 않는다', () => {
    const n = profitFetchedAtNote(AT, AT - 5 * 60_000)!
    expect(n.text).toContain('방금 받은 값')
    expect(n.stale).toBe(false)
  })

  it('시각이 숫자가 아니면 줄을 만들지 않는다', () => {
    expect(profitFetchedAtNote(Number.NaN, AT)).toBeNull()
  })
})
