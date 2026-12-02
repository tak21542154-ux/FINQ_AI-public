import { describe, it, expect } from 'vitest'
import { executedMoreNote } from './executedMore'

describe('executedMoreNote', () => {
  it('증권사가 더 있다고 했고 표에 줄이 있으면 말한다', () => {
    expect(executedMoreNote({ hasMore: true, loaded: true, visibleCount: 20 }))
      .toBe('증권사가 준 첫 목록만 표시했습니다 — 이보다 오래된 체결은 여기에 없을 수 있습니다.')
  })

  it('증권사가 이게 전부라고 했으면 아무 줄도 안 붙는다', () => {
    expect(executedMoreNote({ hasMore: false, loaded: true, visibleCount: 20 })).toBeNull()
  })

  // ★구버전 브리지★ 응답에 `has_more` 가 없으면 `null` 로 온다. 그 화면은 종전 그대로다.
  it('모르면(null) 잘렸다고도 안 잘렸다고도 하지 않는다', () => {
    expect(executedMoreNote({ hasMore: null, loaded: true, visibleCount: 20 })).toBeNull()
  })

  it('못 읽은 화면에는 붙이지 않는다 — 받았다는 뜻으로 읽힌다', () => {
    expect(executedMoreNote({ hasMore: true, loaded: false, visibleCount: 0 })).toBeNull()
    // 실시간 통보로 줄이 생겼어도 `/executions` 를 못 읽었으면 말하지 않는다.
    expect(executedMoreNote({ hasMore: true, loaded: false, visibleCount: 3 })).toBeNull()
  })

  it('빈 표에는 붙이지 않는다 — 빈 상태 문구가 따로 있다', () => {
    expect(executedMoreNote({ hasMore: true, loaded: true, visibleCount: 0 })).toBeNull()
  })

  // ★폰 문장을 베끼지 않았다★ PC 는 잘린 건수도 상한도 재지 않았다.
  it('재지 않은 숫자를 말하지 않는다', () => {
    const note = executedMoreNote({ hasMore: true, loaded: true, visibleCount: 20 }) ?? ''
    expect(note).not.toMatch(/\d/)
    expect(note).not.toContain('50')
  })
})
