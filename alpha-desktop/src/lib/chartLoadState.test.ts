import { describe, it, expect } from 'vitest'
import { chartEmptyView } from './chartLoadState'

describe('chartEmptyView', () => {
  it('조회가 던졌으면 실패로 말하고 다시 시도를 남긴다', () => {
    const v = chartEmptyView(new Error('Failed to fetch'))
    expect(v.kind).toBe('failed')
    expect(v.canRetry).toBe(true)
  })

  it('서버가 준 사유를 싣는다 — 종전 catch 는 이것을 통째로 버렸다', () => {
    const v = chartEmptyView(new Error('/api/market/chart/005930?period=3M → 503: {"detail":"시세 서버 점검 중입니다"}'))
    expect(v.hint).toBe('시세 서버 점검 중입니다')
    // 내부 API 경로와 JSON 껍데기는 고객에게 보이지 않는다
    expect(v.hint).not.toContain('/api/')
    expect(v.hint).not.toContain('{')
  })

  it('사유가 없으면 상태코드는 남긴다 — 문의할 때 유일한 단서다', () => {
    const v = chartEmptyView(new Error('/api/market/chart/005930?period=3M → 500: '))
    expect(v.hint).toContain('500')
  })

  it('응답이 정상이고 0건이면 실패라고 말하지 않는다(§178)', () => {
    const v = chartEmptyView(null)
    expect(v.kind).toBe('no_candles')
    expect(v.note + v.hint).not.toContain('불러오지 못')
    expect(v.note + v.hint).not.toContain('연결')
  })

  it('0건 갈래는 다시 시도를 권하지 않는다 — 눌러도 같은 화면이다', () => {
    expect(chartEmptyView(null).canRetry).toBe(false)
  })

  it('두 갈래의 문구가 서로 다르다 — 구분한 것을 화면 직전에 뭉개지 않는다', () => {
    const a = chartEmptyView(new Error('boom'))
    const b = chartEmptyView(null)
    expect(a.note).not.toBe(b.note)
    expect(a.hint).not.toBe(b.hint)
  })
})
