/**
 * Q-207 — 창이 둘이면 차트 지표 구성이 따로 놀았다(각자 부팅 때만 localStorage 를 읽고 이후
 *   변화는 안 본다). `storage` 이벤트로 다른 창의 변경을 이 창의 스토어에도 반영한다
 *   (Q-196/Q-206 과 동형 — 단, 기존 `merge`(mergeKind, 깊은 병합)를 그대로 재사용한다).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useChartSettingsStore, DEFAULT_CHART_SETTINGS } from './useChartSettingsStore'

const st = () => useChartSettingsStore.getState()

const dispatchStorage = (key: string, newValue: string | null) => {
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
}

beforeEach(() => {
  st().reset('stock')
  st().reset('coin')
})

describe('다른 창의 차트 지표 설정 변경을 storage 이벤트로 동기화', () => {
  it('★재현했던 오염★ 다른 창이 거래량 표시를 꺼도 이 창은 모른 채 켜진 채로 남아 있었다 — 이제는 동기화된다', () => {
    expect(st().settings.stock.volume.enabled).toBe(true)

    dispatchStorage(
      'alpha-chart-settings-v1',
      JSON.stringify({
        state: {
          settings: {
            ...st().settings,
            stock: { ...st().settings.stock, volume: { enabled: false } },
          },
        },
        version: 0,
      }),
    )

    expect(st().settings.stock.volume.enabled).toBe(false)
  })

  it('coin 쪽 변경도 반영된다', () => {
    expect(st().settings.coin.rsi.enabled).toBe(false)

    dispatchStorage(
      'alpha-chart-settings-v1',
      JSON.stringify({
        state: {
          settings: {
            ...st().settings,
            coin: { ...st().settings.coin, rsi: { enabled: true, period: 14 } },
          },
        },
        version: 0,
      }),
    )

    expect(st().settings.coin.rsi.enabled).toBe(true)
  })

  it('다른 키의 storage 이벤트는 무시한다', () => {
    dispatchStorage(
      'alpha-env-settings-v1',
      JSON.stringify({
        state: { settings: { ...st().settings, stock: { ...st().settings.stock, volume: { enabled: false } } } },
      }),
    )
    expect(st().settings.stock.volume.enabled).toBe(true)
  })

  it('newValue 가 null(키 삭제)이면 무시한다', () => {
    dispatchStorage('alpha-chart-settings-v1', null)
    expect(st().settings.stock.volume.enabled).toBe(true)
  })

  it('손상된 JSON 이 와도 터지지 않고 현재 상태를 유지한다', () => {
    dispatchStorage('alpha-chart-settings-v1', '{깨진')
    expect(st().settings.stock.volume.enabled).toBe(true)
    expect(st().settings.stock.mas).toEqual(DEFAULT_CHART_SETTINGS.stock.mas)
  })

  it('state 가 없는(버전만 있는) 값이 와도 터지지 않는다', () => {
    dispatchStorage('alpha-chart-settings-v1', JSON.stringify({ version: 0 }))
    expect(st().settings.stock.volume.enabled).toBe(true)
  })
})
