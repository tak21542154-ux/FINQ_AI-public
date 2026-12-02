import { describe, it, expect } from 'vitest'
import { paperOwnCodeDefault } from './paperOwnCodeDefault'

describe('paperOwnCodeDefault — ★메인에서 보던 종목으로 연다, 목록 첫 종목이 아니다★', () => {
  it('메인이 보던 종목이 목록 안에 있으면 그것을 고른다', () => {
    const items = [
      { code: 'KRW-GEOD' },
      { code: 'KRW-BTC' },
      { code: 'KRW-ETH' },
    ]
    expect(paperOwnCodeDefault(items, 'KRW-BTC')).toBe('KRW-BTC')
  })

  it('메인이 보던 종목이 이 자산군 목록에 없으면 목록 첫 종목으로 물러난다 — 지어내지 않는다', () => {
    const items = [{ code: 'KRW-GEOD' }, { code: 'KRW-ETH' }]
    // 메인은 국내주식(005930)을 보던 중이었다 — 코인 목록엔 그 코드가 없다.
    expect(paperOwnCodeDefault(items, '005930')).toBe('KRW-GEOD')
  })

  it('메인에서 아직 아무것도 안 골랐으면(null) 목록 첫 종목이다', () => {
    const items = [{ code: 'KRW-GEOD' }, { code: 'KRW-BTC' }]
    expect(paperOwnCodeDefault(items, null)).toBe('KRW-GEOD')
    expect(paperOwnCodeDefault(items, undefined)).toBe('KRW-GEOD')
  })

  it('목록이 비어 있으면 빈 문자열이다', () => {
    expect(paperOwnCodeDefault([], 'KRW-BTC')).toBe('')
    expect(paperOwnCodeDefault([], null)).toBe('')
  })

  it('빈 문자열 globalCode 는 "아직 없다"로 본다 — 빈 칸이 목록에 있을 리 없다', () => {
    const items = [{ code: 'KRW-GEOD' }]
    expect(paperOwnCodeDefault(items, '')).toBe('KRW-GEOD')
  })
})
