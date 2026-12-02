/**
 * Q-210 — 창이 둘이면 인스턴스 탭 순서·즐겨찾기가 따로 놀았다(각자 부팅 때만 localStorage 를
 *   읽고 이후 변화는 안 본다). `storage` 이벤트로 다른 창의 변경을 이 창의 스토어에도 반영한다
 *   (Q-196/Q-206/Q-207/Q-208 과 동형). 이 스토어의 비영속 필드(실데이터)는 patch 후보에서
 *   원천적으로 제외된다 — storage 이벤트로 절대 덮이지 않음을 함께 증명한다.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useAppStore } from './useAppStore'

const st = () => useAppStore.getState()

const dispatchStorage = (key: string, newValue: string | null) => {
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
}

beforeEach(() => {
  useAppStore.setState({
    instanceOrder: [],
    favoriteInstanceIds: [],
    instances: [],
    screen: 'login',
  })
})

describe('다른 창의 인스턴스 순서·즐겨찾기 변경을 storage 이벤트로 동기화', () => {
  it('★재현했던 오염★ 다른 창이 탭을 드래그 정렬해도 이 창은 모른 채 옛 순서로 남아 있었다 — 이제는 동기화된다', () => {
    expect(st().instanceOrder).toEqual([])

    dispatchStorage(
      'alpha-app-v1',
      JSON.stringify({
        state: { instanceOrder: ['b', 'a', 'c'] },
        version: 0,
      }),
    )

    expect(st().instanceOrder).toEqual(['b', 'a', 'c'])
  })

  it('다른 창이 즐겨찾기를 토글해도 동기화된다', () => {
    expect(st().favoriteInstanceIds).toEqual([])

    dispatchStorage('alpha-app-v1', JSON.stringify({ state: { favoriteInstanceIds: ['x'] } }))

    expect(st().favoriteInstanceIds).toEqual(['x'])
  })

  it('다른 키의 storage 이벤트는 무시한다', () => {
    dispatchStorage('alpha-env-settings-v1', JSON.stringify({ state: { instanceOrder: ['z'] } }))
    expect(st().instanceOrder).toEqual([])
  })

  it('newValue 가 null(키 삭제)이면 무시한다', () => {
    dispatchStorage('alpha-app-v1', null)
    expect(st().instanceOrder).toEqual([])
  })

  it('손상된 JSON 이 와도 터지지 않고 현재 상태를 유지한다', () => {
    dispatchStorage('alpha-app-v1', '{깨진')
    expect(st().instanceOrder).toEqual([])
    expect(st().favoriteInstanceIds).toEqual([])
  })

  it('state 가 없는(버전만 있는) 값이 와도 터지지 않는다', () => {
    dispatchStorage('alpha-app-v1', JSON.stringify({ version: 0 }))
    expect(st().instanceOrder).toEqual([])
  })

  it('state 에 instanceOrder 가 없으면(즐겨찾기만 온 회) 기존 순서를 유지한다', () => {
    useAppStore.setState({ instanceOrder: ['a', 'b'] })

    dispatchStorage('alpha-app-v1', JSON.stringify({ state: { favoriteInstanceIds: ['a'] } }))

    expect(st().instanceOrder).toEqual(['a', 'b'])
    expect(st().favoriteInstanceIds).toEqual(['a'])
  })

  it('state 에 favoriteInstanceIds 가 없으면(순서만 온 회) 기존 즐겨찾기를 유지한다', () => {
    useAppStore.setState({ favoriteInstanceIds: ['x', 'y'] })

    dispatchStorage('alpha-app-v1', JSON.stringify({ state: { instanceOrder: ['p', 'q'] } }))

    expect(st().favoriteInstanceIds).toEqual(['x', 'y'])
    expect(st().instanceOrder).toEqual(['p', 'q'])
  })

  it('실데이터 필드(instances·screen 등)는 persist 밖이라 storage 이벤트로 절대 덮이지 않는다', () => {
    useAppStore.setState({ screen: 'main' })

    dispatchStorage(
      'alpha-app-v1',
      JSON.stringify({
        state: {
          instanceOrder: ['n'],
          // 공격적인 입력 — 실제로는 partialize 가 이런 필드를 저장하지 않지만,
          // 혹시 들어와도 AppStore 의 patch 는 instanceOrder/favoriteInstanceIds 둘만 본다.
          screen: 'login',
        },
      }),
    )

    expect(st().instanceOrder).toEqual(['n'])
    expect(st().screen).toBe('main')
  })
})
