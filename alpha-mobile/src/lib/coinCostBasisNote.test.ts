import { describe, it, expect } from 'vitest'
import { costBasisCount, costBasisNote } from './coinCostBasisNote'

describe('costBasisCount — 합계에 실제로 기여한 폴백만 센다', () => {
  it('전부 현재가로 평가됐으면 0', () => {
    expect(costBasisCount([
      { symbol: 'BTC', valuation: 90_000_000, valued_at_cost: false } as never,
      { symbol: 'ETH', valuation: 5_000_000, valued_at_cost: false } as never,
    ])).toBe(0)
  })

  it('폴백을 탄 건만 센다', () => {
    expect(costBasisCount([
      { valuation: 90_000_000, valued_at_cost: false },
      { valuation: 1_200_000, valued_at_cost: true },
      { valuation: 300_000, valued_at_cost: true },
    ])).toBe(2)
  })

  it('평가금액 0 은 총액을 안 움직이므로 세지 않는다', () => {
    // 시세도 매수가도 없는 에어드랍 토큰. 수량은 있지만 합계 기여는 0 이다.
    expect(costBasisCount([{ valuation: 0, valued_at_cost: true }])).toBe(0)
  })

  it('예전 서버가 필드를 안 줘도 터지지 않고 0 이다', () => {
    expect(costBasisCount([{ valuation: 1_000 }])).toBe(0)
  })

  it('보유가 없으면 0', () => {
    expect(costBasisCount([])).toBe(0)
  })
})

describe('costBasisNote — 폴백이 없으면 각주를 만들지 않는다', () => {
  it('0건이면 null (흔한 경우 화면 변화 0)', () => {
    expect(costBasisNote([{ valuation: 90_000_000, valued_at_cost: false }])).toBeNull()
    expect(costBasisNote([])).toBeNull()
  })

  it('섞여 있으면 몇 종인지 말한다', () => {
    const note = costBasisNote([
      { valuation: 90_000_000, valued_at_cost: false },
      { valuation: 1_200_000, valued_at_cost: true },
    ])
    expect(note).toContain('1종')
    expect(note).toContain('매수가')
  })

  it('시세 평가가 아니라는 것을 못박는다(§178)', () => {
    const note = costBasisNote([{ valuation: 1_200_000, valued_at_cost: true }])
    expect(note).toContain('시세 평가 아님')
  })

  it('빈 상태의 사유(연결 안 됨)를 말하지 않는다 — `reason` 계약과 겹치지 않는다', () => {
    // 조각 ㋔¹³ 이 못박은 자리다. 이 각주는 **정상 조회된 총액**에 대한 말이므로
    // 'API 키'·'연결' 같은 빈 상태 문구를 새로 만들면 안 된다.
    const note = costBasisNote([{ valuation: 1_200_000, valued_at_cost: true }]) ?? ''
    expect(note).not.toContain('연결')
    expect(note).not.toContain('API')
  })
})
