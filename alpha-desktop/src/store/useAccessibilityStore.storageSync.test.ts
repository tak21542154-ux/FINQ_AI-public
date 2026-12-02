/**
 * Q-196 — 창이 둘이면 테마가 따로 놀았다(각자 부팅 때만 localStorage 를 읽고 이후 변화는
 *   안 본다). `storage` 이벤트로 다른 창의 변경을 이 창의 스토어에도 반영한다.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useAccessibilityStore, DEFAULT_THEME, DEFAULT_FONT_SCALE } from './useAccessibilityStore'

const st = () => useAccessibilityStore.getState()

const dispatchStorage = (key: string, newValue: string | null) => {
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
}

beforeEach(() => st().reset())

describe('다른 창의 접근성 설정 변경을 storage 이벤트로 동기화', () => {
  it('★재현했던 오염★ 다른 창이 테마를 light 로 바꿔도 이 창은 모른 채 dark 로 남아 있었다 — 이제는 동기화된다', () => {
    expect(st().theme).toBe(DEFAULT_THEME)

    dispatchStorage(
      'alpha-accessibility-v1',
      JSON.stringify({ state: { ...st(), theme: 'light' }, version: 0 }),
    )

    expect(st().theme).toBe('light')
  })

  it('다른 키의 storage 이벤트는 무시한다', () => {
    dispatchStorage('alpha-auth-v1', JSON.stringify({ state: { theme: 'light' } }))
    expect(st().theme).toBe(DEFAULT_THEME)
  })

  it('newValue 가 null(키 삭제)이면 무시한다', () => {
    dispatchStorage('alpha-accessibility-v1', null)
    expect(st().theme).toBe(DEFAULT_THEME)
  })

  it('손상된 JSON 이 와도 터지지 않고 현재 상태를 유지한다', () => {
    dispatchStorage('alpha-accessibility-v1', '{깨진')
    expect(st().theme).toBe(DEFAULT_THEME)
    expect(st().fontScale).toBe(DEFAULT_FONT_SCALE)
  })

  it('state 가 없는(버전만 있는) 값이 와도 터지지 않는다', () => {
    dispatchStorage('alpha-accessibility-v1', JSON.stringify({ version: 0 }))
    expect(st().theme).toBe(DEFAULT_THEME)
  })
})
