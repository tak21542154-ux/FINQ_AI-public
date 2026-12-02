/**
 * Q-206 — 창이 둘이면 환경설정이 따로 놀았다(각자 부팅 때만 localStorage 를 읽고 이후 변화는
 *   안 본다). `storage` 이벤트로 다른 창의 변경을 이 창의 스토어에도 반영한다(Q-196 과 동형).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useEnvSettingsStore, DEFAULT_ENV_SETTINGS } from './useEnvSettingsStore'

const st = () => useEnvSettingsStore.getState()

const dispatchStorage = (key: string, newValue: string | null) => {
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
}

beforeEach(() => st().resetSettings())

describe('다른 창의 환경설정 변경을 storage 이벤트로 동기화', () => {
  it('★재현했던 오염★ 다른 창이 전략모드를 정지로 바꿔도 이 창은 모른 채 실행으로 남아 있었다 — 이제는 동기화된다', () => {
    expect(st().settings.strategyMode).toBe('실행')

    dispatchStorage(
      'alpha-env-settings-v1',
      JSON.stringify({ state: { settings: { ...st().settings, strategyMode: '정지' } }, version: 0 }),
    )

    expect(st().settings.strategyMode).toBe('정지')
  })

  it('다른 키의 storage 이벤트는 무시한다', () => {
    dispatchStorage(
      'alpha-accessibility-v1',
      JSON.stringify({ state: { settings: { ...st().settings, strategyMode: '정지' } } }),
    )
    expect(st().settings.strategyMode).toBe('실행')
  })

  it('newValue 가 null(키 삭제)이면 무시한다', () => {
    dispatchStorage('alpha-env-settings-v1', null)
    expect(st().settings.strategyMode).toBe('실행')
  })

  it('손상된 JSON 이 와도 터지지 않고 현재 상태를 유지한다', () => {
    dispatchStorage('alpha-env-settings-v1', '{깨진')
    expect(st().settings.strategyMode).toBe('실행')
    expect(st().settings.dropPct).toBe(DEFAULT_ENV_SETTINGS.dropPct)
  })

  it('state 가 없는(버전만 있는) 값이 와도 터지지 않는다', () => {
    dispatchStorage('alpha-env-settings-v1', JSON.stringify({ version: 0 }))
    expect(st().settings.strategyMode).toBe('실행')
  })
})
