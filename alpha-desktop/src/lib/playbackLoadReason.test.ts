import { describe, it, expect } from 'vitest'
import { playbackFailView, isPlaybackCode } from './playbackLoadReason'

describe('isPlaybackCode', () => {
  it('6자리 숫자만 통과한다 — 종전 loadCandles 의 /^\d{6}$/ 와 같은 판정', () => {
    expect(isPlaybackCode('005930')).toBe(true)
    expect(isPlaybackCode(' 005930 ')).toBe(true) // 호출부가 trim 하는 것과 같이 본다
    expect(isPlaybackCode('5930')).toBe(false)
    expect(isPlaybackCode('삼성전자')).toBe(false)
    expect(isPlaybackCode('AAPL')).toBe(false)
    expect(isPlaybackCode('')).toBe(false)
  })
})

describe('playbackFailView', () => {
  it('bad_code — 서버에 묻지 않았으므로 «데이터가 없다» 고 말하지 않는다(§178)', () => {
    const v = playbackFailView('bad_code')
    expect(v.kind).toBe('bad_code')
    expect(v.note).not.toContain('없습니다')
    expect(v.note).toContain('6자리')
    // 고칠 것은 종목코드 하나다 — 기간까지 의심하게 하지 않는다.
    expect(v.note).not.toContain('기간')
    expect(v.hint).not.toContain('기간')
  })

  it('unreachable — 서버가 준 사유가 있으면 그것을 싣는다', () => {
    const err = new Error('/api/market/chart/005930 → 503: {"detail":"차트 서비스 점검 중입니다"}')
    const v = playbackFailView('unreachable', err)
    expect(v.kind).toBe('unreachable')
    expect(v.hint).toBe('차트 서비스 점검 중입니다')
    // 응답을 못 받았다 — 종목코드를 고치라고 하지 않는다(고객이 갇히던 자리다).
    expect(v.hint).not.toContain('종목코드')
    expect(v.note).not.toContain('종목코드')
  })

  it('unreachable — 사유가 없으면 moversEmptyState 와 같은 미연결 문구를 쓴다', () => {
    const v = playbackFailView('unreachable', new TypeError('Failed to fetch'))
    // apiErrorText: 서버에 닿지도 못한 갈래는 한국어 한 문장으로 바꾼다(조각 ㋕ᵍ).
    expect(v.hint).toBe('서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.')
    const v2 = playbackFailView('unreachable', undefined)
    expect(v2.hint).toBe('서버에 연결하지 못했습니다. 연결을 확인해주세요.')
  })

  it('no_candles — 응답은 받았으므로 연결을 의심하게 만들지 않는다', () => {
    const v = playbackFailView('no_candles')
    expect(v.kind).toBe('no_candles')
    expect(v.note).toContain('없습니다')
    expect(v.hint).not.toContain('연결')
    expect(v.note).not.toContain('연결')
    // 이 갈래에서만 '무엇을 하면 값이 나오는가' 가 기간·종목이다
    expect(v.hint).toContain('기간')
  })

  it('세 갈래가 서로 다른 말을 한다 — 한 문장으로 다시 접히지 않게 못박는다', () => {
    const notes = (['bad_code', 'unreachable', 'no_candles'] as const).map((k) => playbackFailView(k).note)
    expect(new Set(notes).size).toBe(3)
  })
})
