import { describe, it, expect } from 'vitest'
import { freshnessState, elapsedText, STALE_AFTER_MS } from './dataFreshness'

// 로컬 시각으로 만든다 — 화면도 로컬 시각으로 보여주므로 TZ 와 무관하게 같다.
const AT_0905 = new Date(2026, 7, 28, 9, 5, 30).getTime()

describe('freshnessState — 값이 언제 기준인지', () => {
  it('한 번도 못 읽었으면 아무 말도 하지 않는다 — 빈 상태 문구와 겹치지 않게', () => {
    const s = freshnessState({ updatedAt: null, now: AT_0905 })
    expect(s.kind).toBe('unknown')
    expect(s.label).toBeNull()
    expect(s.note).toBeNull()
  })

  it('방금 받은 값이면 기준시각만 말한다', () => {
    const s = freshnessState({ updatedAt: AT_0905, now: AT_0905 + 1_000 })
    expect(s.kind).toBe('fresh')
    expect(s.label).toBe('09:05 기준')
    expect(s.note).toBeNull()
  })

  it('초는 버리고 시:분만 말한다 — 09:05:30 은 09:05', () => {
    expect(freshnessState({ updatedAt: AT_0905, now: AT_0905 }).label).toBe('09:05 기준')
  })

  it('한 자리 시각도 0 을 채운다', () => {
    const at = new Date(2026, 7, 28, 9, 5, 0).getTime()
    expect(freshnessState({ updatedAt: at, now: at }).label).toBe('09:05 기준')
  })

  it('상한 직전까지는 멈췄다고 말하지 않는다 — 잠깐 느린 것을 끊김으로 단정하지 않는다', () => {
    const s = freshnessState({ updatedAt: AT_0905, now: AT_0905 + STALE_AFTER_MS - 1 })
    expect(s.kind).toBe('fresh')
    expect(s.note).toBeNull()
  })

  it('상한을 넘기면 멈췄다고 말한다 — 기준시각은 그대로 남긴다', () => {
    const s = freshnessState({ updatedAt: AT_0905, now: AT_0905 + STALE_AFTER_MS })
    expect(s.kind).toBe('stale')
    expect(s.label).toBe('09:05 기준')
    expect(s.note).toContain('1분')
    expect(s.note).toContain('키움 브리지')
  })

  it('★값을 지우라고 하지 않는다★ 멈춰도 아래 값이 그때 값이라고만 말한다', () => {
    const s = freshnessState({ updatedAt: AT_0905, now: AT_0905 + 3 * 3600_000 })
    expect(s.note).toContain('아래 값은 그때 값입니다')
    expect(s.note).toContain('3시간')
  })

  it('시계가 뒤로 갔으면(절전 복귀) 옛 값이라 단언하지 않는다', () => {
    const s = freshnessState({ updatedAt: AT_0905, now: AT_0905 - 10_000 })
    expect(s.kind).toBe('fresh')
    expect(s.note).toBeNull()
  })

  it('상한은 폴링 주기(1초)보다 충분히 커야 한다 — 정상 화면에 경고가 뜨면 안 된다', () => {
    expect(STALE_AFTER_MS).toBeGreaterThanOrEqual(30_000)
  })
})

describe('elapsedText — 지난 만큼만 말한다(버림)', () => {
  it('1분이 안 지났으면 0분', () => {
    expect(elapsedText(59_000)).toBe('0분')
  })
  it('90초는 2분이 아니라 1분 — 아직 안 지난 시간을 말하지 않는다', () => {
    expect(elapsedText(90_000)).toBe('1분')
  })
  it('59분', () => {
    expect(elapsedText(59 * 60_000)).toBe('59분')
  })
  it('정각이면 분을 붙이지 않는다', () => {
    expect(elapsedText(2 * 3600_000)).toBe('2시간')
  })
  it('시간과 분을 함께', () => {
    expect(elapsedText(2 * 3600_000 + 7 * 60_000)).toBe('2시간 7분')
  })
})
