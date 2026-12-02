import { describe, it, expect } from 'vitest'
import { balanceVenueChoices, venueChoiceHint } from './coinBalanceVenueChoices'

describe('balanceVenueChoices — 고를 것이 없으면 칸을 세우지 않는다', () => {
  it('예전 서버(목록 없음)에서는 빈 배열이다', () => {
    expect(balanceVenueChoices({ exchange: 'upbit' })).toEqual([])
    expect(balanceVenueChoices({ exchange: 'upbit', linked_exchanges: null })).toEqual([])
    expect(balanceVenueChoices(null)).toEqual([])
    expect(balanceVenueChoices(undefined)).toEqual([])
  })

  it('연결이 0건이면 빈 배열이다', () => {
    expect(balanceVenueChoices({ exchange: 'upbit', linked_exchanges: [] })).toEqual([])
  })

  it('한 곳만 연결했고 그곳을 보고 있으면 빈 배열이다 — 옮겨 갈 데가 없다', () => {
    expect(balanceVenueChoices({ exchange: 'bithumb', linked_exchanges: ['bithumb'] })).toEqual([])
  })
})

describe('balanceVenueChoices — 업비트 없이 여럿을 연결한 고객(이 조각의 이유)', () => {
  it('서버가 upbit 로 두고 실패한 회차에 빗썸·코인원이 칸으로 나온다', () => {
    expect(
      balanceVenueChoices({ exchange: 'upbit', linked_exchanges: ['bithumb', 'coinone'] }),
    ).toEqual([
      { id: 'bithumb', label: '빗썸' },
      { id: 'coinone', label: '코인원' },
    ])
  })

  it('빗썸으로 옮겨 간 뒤에도 코인원으로 되돌아갈 칸이 남는다 — 한 방향 문이 아니다', () => {
    expect(
      balanceVenueChoices({ exchange: 'bithumb', linked_exchanges: ['bithumb', 'coinone'] }),
    ).toEqual([{ id: 'coinone', label: '코인원' }])
  })

  it('지금 보고 있는 곳은 다시 세우지 않는다', () => {
    const ids = balanceVenueChoices({
      exchange: 'upbit',
      linked_exchanges: ['upbit', 'bithumb'],
    }).map(c => c.id)
    expect(ids).toEqual(['bithumb'])
  })
})

describe('balanceVenueChoices — 값을 지어내지 않는다', () => {
  it('대소문자·공백이 달라도 같은 거래소로 본다', () => {
    expect(balanceVenueChoices({ exchange: 'UPBIT', linked_exchanges: [' upbit ', 'Bithumb'] }))
      .toEqual([{ id: 'bithumb', label: '빗썸' }])
  })

  it('중복은 한 번만 센다', () => {
    expect(
      balanceVenueChoices({ exchange: 'upbit', linked_exchanges: ['bithumb', 'bithumb'] }).length,
    ).toBe(1)
  })

  it('빈 문자열은 버린다 — 이름 없는 칸을 세우지 않는다', () => {
    expect(balanceVenueChoices({ exchange: 'upbit', linked_exchanges: ['', '  '] })).toEqual([])
  })

  it('모르는 코드는 이름을 지어내지 않고 코드 그대로 적는다(§178)', () => {
    expect(balanceVenueChoices({ exchange: 'upbit', linked_exchanges: ['korbit'] })).toEqual([
      { id: 'korbit', label: 'korbit' },
    ])
  })

  it('거래소를 안 말한 응답에서는 목록 전부가 칸이 된다', () => {
    const ids = balanceVenueChoices({ linked_exchanges: ['upbit', 'bithumb'] }).map(c => c.id)
    expect(ids).toEqual(['upbit', 'bithumb'])
  })
})

describe('venueChoiceHint — 없는 문단을 만들지 않는다', () => {
  it('고를 것이 없으면 null 이다', () => {
    expect(venueChoiceHint([])).toBeNull()
  })

  it('고를 것이 있으면 한 줄을 적는다', () => {
    expect(venueChoiceHint([{ id: 'bithumb', label: '빗썸' }])).toContain('다른 거래소')
  })
})
