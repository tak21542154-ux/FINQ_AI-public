/**
 * Q-208 — 창이 둘이면 레이아웃이 따로 놀았다(각자 부팅 때만 localStorage 를 읽고 이후 변화는
 *   안 본다). `storage` 이벤트로 다른 창의 변경을 이 창의 스토어에도 반영한다(Q-196/Q-206/Q-207 과 동형).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useLayoutStore, DEFAULT_PANELS, DEFAULT_CUSTOM_COLUMNS } from './useLayoutStore'

const st = () => useLayoutStore.getState()

const dispatchStorage = (key: string, newValue: string | null) => {
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
}

beforeEach(() => st().resetLayout())

describe('다른 창의 레이아웃 변경을 storage 이벤트로 동기화', () => {
  it('★재현했던 오염★ 다른 창이 모의투자 패널을 켜도 이 창은 모른 채 꺼진 상태로 남아 있었다 — 이제는 동기화된다', () => {
    expect(st().panels.paperTrading).toBe(false)

    dispatchStorage(
      'alpha-layout-v2',
      JSON.stringify({
        state: { panels: { ...DEFAULT_PANELS, paperTrading: true } },
        version: 0,
      }),
    )

    expect(st().panels.paperTrading).toBe(true)
  })

  it('다른 창이 메인탭을 바꿔도 동기화된다', () => {
    expect(st().mainTab).toBe('trading')

    dispatchStorage('alpha-layout-v2', JSON.stringify({ state: { mainTab: 'scheduled' } }))

    expect(st().mainTab).toBe('scheduled')
  })

  it('다른 키의 storage 이벤트는 무시한다', () => {
    dispatchStorage('alpha-env-settings-v1', JSON.stringify({ state: { mainTab: 'sniper' } }))
    expect(st().mainTab).toBe('trading')
  })

  it('newValue 가 null(키 삭제)이면 무시한다', () => {
    dispatchStorage('alpha-layout-v2', null)
    expect(st().mainTab).toBe('trading')
  })

  it('손상된 JSON 이 와도 터지지 않고 현재 상태를 유지한다', () => {
    dispatchStorage('alpha-layout-v2', '{깨진')
    expect(st().mainTab).toBe('trading')
    expect(st().customColumns).toEqual(DEFAULT_CUSTOM_COLUMNS)
  })

  it('state 가 없는(버전만 있는) 값이 와도 터지지 않는다', () => {
    dispatchStorage('alpha-layout-v2', JSON.stringify({ version: 0 }))
    expect(st().mainTab).toBe('trading')
  })

  it('state 에 없는 개별 필드(저장 필드 없음)는 기존 값을 유지한다', () => {
    expect(st().showTopAddon).toBe(true)
    expect(st().toolTabsCollapsed).toBe(false)

    dispatchStorage('alpha-layout-v2', JSON.stringify({ state: { mainTab: 'strategy' } }))

    expect(st().mainTab).toBe('strategy')
    expect(st().showTopAddon).toBe(true)
    expect(st().toolTabsCollapsed).toBe(false)
  })

  it('showLayoutModal 은 저장 대상이 아니라 다른 창 값으로 덮이지 않는다', () => {
    st().setShowLayoutModal(true)
    expect(st().showLayoutModal).toBe(true)

    dispatchStorage(
      'alpha-layout-v2',
      JSON.stringify({ state: { mainTab: 'dashboard', showLayoutModal: false } }),
    )

    expect(st().mainTab).toBe('dashboard')
    expect(st().showLayoutModal).toBe(true)
  })
})
