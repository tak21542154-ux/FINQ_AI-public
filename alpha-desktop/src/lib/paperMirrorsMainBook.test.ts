import { describe, it, expect } from 'vitest'
import { paperMirrorsMainBook } from './paperMirrorsMainBook'

describe('paperMirrorsMainBook — ★같은 종목이면 패널 자신의 호가창은 숨긴다★', () => {
  it('메인과 같은 종목이면 true(=호가창을 숨긴다)', () => {
    expect(paperMirrorsMainBook('KRW-BTC', 'KRW-BTC')).toBe(true)
  })

  it('종목검색으로 메인과 다른 종목을 골랐으면 false(=이 패널의 호가창을 그린다)', () => {
    expect(paperMirrorsMainBook('KRW-ETH', 'KRW-BTC')).toBe(false)
  })

  it('메인이 아직 아무것도 안 골랐으면(null/undefined) false — 같다고 단정하지 않는다', () => {
    expect(paperMirrorsMainBook('KRW-BTC', null)).toBe(false)
    expect(paperMirrorsMainBook('KRW-BTC', undefined)).toBe(false)
  })

  it('이 패널도 아직 종목이 없으면(빈 문자열) false', () => {
    expect(paperMirrorsMainBook('', 'KRW-BTC')).toBe(false)
    expect(paperMirrorsMainBook('', '')).toBe(false)
  })
})
