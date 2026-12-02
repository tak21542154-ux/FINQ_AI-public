import { describe, it, expect } from 'vitest'
import {
  indexQuoteView,
  INDEX_STALE_SERVER,
  INDEX_STALE_FETCH,
} from './indexQuoteState'

describe('indexQuoteView', () => {
  it('값을 한 번도 못 받았으면 아무 말도 하지 않는다 — `--` 에 낡았다를 붙이지 않는다', () => {
    const v = indexQuoteView({ hasQuote: false, fetchFailed: true, serverStale: true })
    expect(v.badge).toBeNull()
    expect(v.title).toBeNull()
    expect(v.live).toBe(true)
  })

  it('정상 수신 중이면 종전과 같다 — 표식이 붙지 않는다', () => {
    const v = indexQuoteView({ hasQuote: true, serverStale: false, fetchFailed: false })
    expect(v).toEqual({ live: true, badge: null, title: null })
  })

  it('서버가 stale 을 보내면 최종 스냅샷임을 밝힌다', () => {
    const v = indexQuoteView({ hasQuote: true, serverStale: true })
    expect(v.live).toBe(false)
    expect(v.badge).toBe('최종')
    expect(v.title).toBe(INDEX_STALE_SERVER)
  })

  it('폴링이 실패해 직전 값을 들고 있으면 그 사유를 밝힌다', () => {
    const v = indexQuoteView({ hasQuote: true, serverStale: false, fetchFailed: true })
    expect(v.live).toBe(false)
    expect(v.title).toBe(INDEX_STALE_FETCH)
  })

  it('둘 다 걸리면 더 구체적인 서버 사유를 낸다', () => {
    const v = indexQuoteView({ hasQuote: true, serverStale: true, fetchFailed: true })
    expect(v.title).toBe(INDEX_STALE_SERVER)
  })

  it('stale 을 모르는 구버전 백엔드(undefined)를 낡았다고 단정하지 않는다', () => {
    expect(indexQuoteView({ hasQuote: true }).badge).toBeNull()
    expect(indexQuoteView({ hasQuote: true, serverStale: null }).badge).toBeNull()
  })

  it('두 사유 문구는 서로 다르다 — 고객이 무엇을 확인해야 하는지 갈린다', () => {
    expect(INDEX_STALE_SERVER).not.toBe(INDEX_STALE_FETCH)
  })
})
