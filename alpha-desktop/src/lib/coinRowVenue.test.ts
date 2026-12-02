import { describe, it, expect } from 'vitest'
import { venueCodes, coinRowVenueText, coinDonutVenueNote } from './coinRowVenue'

const L = (c: string) => ({ upbit: '업비트', bithumb: '빗썸', coinone: '코인원' } as Record<string, string>)[c] ?? c

describe('venueCodes', () => {
  it('중복 없이 처음 나온 순서로 돌려준다', () => {
    expect(venueCodes([{ venue: 'upbit' }, { venue: 'bithumb' }, { venue: 'upbit' }])).toEqual(['upbit', 'bithumb'])
  })
  it('빈 값·공백·없음은 세지 않는다 — 모르는 것을 이름으로 적지 않는다', () => {
    expect(venueCodes([{ venue: '' }, { venue: '  ' }, {}, { venue: null }])).toEqual([])
  })
})

describe('coinRowVenueText', () => {
  it('거래소가 한 곳뿐인 화면에서는 null — 표가 종전 그대로다', () => {
    expect(coinRowVenueText([{ venue: 'upbit' }], ['upbit'], L)).toBeNull()
    expect(coinRowVenueText([{ venue: 'upbit' }], [], L)).toBeNull()
  })
  it('두 곳 이상이면 그 행의 거래소만 적는다', () => {
    expect(coinRowVenueText([{ venue: 'upbit' }], ['upbit', 'bithumb'], L)).toBe('업비트')
  })
  it('합친 행은 합친 거래소를 순서대로 잇는다', () => {
    expect(coinRowVenueText([{ venue: 'upbit' }, { venue: 'bithumb' }], ['upbit', 'bithumb'], L))
      .toBe('업비트 · 빗썸')
  })
  it('같은 거래소 보유가 여러 건이어도 한 번만 적는다', () => {
    expect(coinRowVenueText([{ venue: 'bithumb' }, { venue: 'bithumb' }], ['upbit', 'bithumb'], L)).toBe('빗썸')
  })
  it('그 행의 거래소를 하나도 모르면 null — 빈 줄을 만들지 않는다', () => {
    expect(coinRowVenueText([{ venue: '' }], ['upbit', 'bithumb'], L)).toBeNull()
  })
  it('모르는 코드는 지어내지 않고 코드 그대로 — label 한 벌의 규약이다', () => {
    expect(coinRowVenueText([{ venue: 'zzz' }], ['upbit', 'zzz'], L)).toBe('zzz')
  })
})

describe('coinDonutVenueNote', () => {
  it('거래소가 한 곳뿐인 화면에서는 null — 도넛 각주가 종전 그대로다', () => {
    expect(coinDonutVenueNote([{ venue: 'upbit' }], ['upbit'], L)).toBeNull()
  })
  it('두 곳 이상을 그린 도넛은 «합친 값»이라고 말한다', () => {
    expect(coinDonutVenueNote([{ venue: 'upbit' }, { venue: 'bithumb' }], ['upbit', 'bithumb'], L))
      .toBe('이 비중은 업비트 · 빗썸 보유를 합친 값입니다.')
  })
  it('화면에 거래소가 둘이어도 이 도넛에 하나뿐이면 «합쳤다»고 하지 않는다(§178)', () => {
    // 원화 도넛에는 업비트뿐이고 빗썸 보유는 달러 도넛에 있는 화면.
    expect(coinDonutVenueNote([{ venue: 'upbit' }], ['upbit', 'bithumb'], L))
      .toBe('이 비중은 업비트 보유만 그립니다.')
  })
  it('같은 거래소 보유가 여러 건이어도 한 곳으로 센다', () => {
    expect(coinDonutVenueNote([{ venue: 'upbit' }, { venue: 'upbit' }], ['upbit', 'bithumb'], L))
      .toBe('이 비중은 업비트 보유만 그립니다.')
  })
  it('이 도넛의 거래소를 하나도 모르면 null — 빈 각주를 만들지 않는다', () => {
    expect(coinDonutVenueNote([{ venue: '' }, {}], ['upbit', 'bithumb'], L)).toBeNull()
  })
  it('모르는 코드는 지어내지 않고 코드를 그대로 적는다 — 표의 행 각주와 같은 규약', () => {
    expect(coinDonutVenueNote([{ venue: 'okx_spot' }], ['okx_spot', 'upbit'], L))
      .toBe('이 비중은 okx_spot 보유만 그립니다.')
  })
})
