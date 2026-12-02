import { describe, it, expect } from 'vitest'
import { sellableCell, sellableCellFor } from './coinSellableCell'
import { sellableSumOf, coinSellableQty } from './coinHeldQty'

const row = (balance: number, available?: number) => ({ currency: 'BTC', balance, ...(available === undefined ? {} : { available }) })

describe('sellableCell — 묶인 수량이 있는 행에만 한 줄이 붙는다', () => {
  it('묶여 있으면 매도가능 수량을 말한다', () => {
    const c = sellableCell([row(0.5, 0.2)], 0.5)
    expect(c?.text).toBe('매도가능 0.2')
    expect(c?.title).toContain('거래소가 알려준 매도가능 수량입니다')
    expect(c?.title).toContain('0.3')
  })

  it('전부 묶여 있으면 0 이라고 말한다 — 「보유가 없다」가 아니다', () => {
    const c = sellableCell([row(0.5, 0)], 0.5)
    expect(c?.text).toBe('매도가능 0')
  })

  it('묶인 것이 없으면 아무 말도 안 한다 — 종전 화면 그대로', () => {
    expect(sellableCell([row(0.5, 0.5)], 0.5)).toBeNull()
  })

  it('★거래소가 안 알려주면 아무 말도 안 한다★ 0 으로 넘겨짚지 않는다', () => {
    expect(sellableCell([row(0.5)], 0.5)).toBeNull()
    expect(sellableCell([row(0.5, Number.NaN)], 0.5)).toBeNull()
    expect(sellableCell(null, 0.5)).toBeNull()
    expect(sellableCell([], 0.5)).toBeNull()
  })

  it('★한 행이라도 못 세면 그 코인 전체를 모르는 것으로 둔다★', () => {
    // 업비트(묶임 앎) + 다른 거래소(안 알려줌) 를 한 행으로 합친 경우.
    expect(sellableCell([row(0.5, 0.2), row(1)], 1.5)).toBeNull()
  })

  it('합산 오차만큼 모자란 것을 「묶였다」고 말하지 않는다', () => {
    // 두 행 모두 묶인 것이 없는데, 부동소수 합이 0.8999999999999999 라 보유(0.9)보다 작다.
    expect(0.3 + 0.6).not.toBe(0.9)
    expect(sellableCell([row(0.3, 0.3), row(0.6, 0.6)], 0.9)).toBeNull()
  })

  it('보유가 0 이거나 수가 아니면 붙지 않는다', () => {
    expect(sellableCell([row(0, 0)], 0)).toBeNull()
    expect(sellableCell([row(0.5, 0.2)], Number.NaN)).toBeNull()
  })
})

describe('sellableSumOf — coinSellableQty 와 같은 셈 한 벌', () => {
  it('걸러 넣은 행과 종목코드로 고른 행의 답이 같다', () => {
    const rows = [{ currency: 'BTC', balance: 0.5, available: 0.2 }, { currency: 'ETH', balance: 3, available: 3 }]
    expect(coinSellableQty(rows, 'KRW-BTC')).toBe(0.2)
    expect(sellableSumOf(rows.filter((r) => r.currency === 'BTC'))).toBe(0.2)
  })

  it('빈 목록은 「모른다」다 — 0 이 아니다', () => {
    expect(sellableSumOf([])).toBeNull()
    expect(sellableSumOf(null)).toBeNull()
  })
})

describe('sellableCellFor — 평가 0 행도 같은 줄을 얻는다 (조각 ㋿¹⁹³′ᵃ³′¹)', () => {
  // 에어드랍 토큰만 든 계좌: 시세도 매수가도 못 얻어 도넛 슬라이스가 없는 행이다.
  const airdrop = [
    { currency: 'XYZ', balance: 1000, available: 400, eval_krw: 0 },
    { currency: 'BTC', balance: 0.5, available: 0.5, eval_krw: 40_000_000 },
  ]

  it('묶여 있으면 그린 행과 글자까지 같은 줄을 낸다', () => {
    const c = sellableCellFor(airdrop, 'XYZ', 1000)
    expect(c?.text).toBe('매도가능 400')
    expect(c).toEqual(sellableCell([airdrop[0]], 1000))
  })

  it('★다른 코인의 묶인 수량이 이 행에 새지 않는다★', () => {
    // 추리지 않고 넘기면 400 + 0.5 가 되어 보유(1000)보다는 작아도 **틀린** 수량이 찍힌다.
    expect(sellableCellFor(airdrop, 'XYZ', 1000)?.text).not.toBe('매도가능 400.5')
  })

  it('그 심볼 행이 아예 없으면 아무 말도 안 한다 — 0 이라고 넘겨짚지 않는다', () => {
    expect(sellableCellFor(airdrop, 'DOGE', 10)).toBeNull()
  })

  it('★그 심볼의 한 행이라도 못 세면 아무 말도 안 한다★', () => {
    const mixed = [
      { currency: 'XYZ', balance: 600, available: 200 },
      { currency: 'XYZ', balance: 400 },            // 이 거래소는 묶인 수량을 안 준다
    ]
    expect(sellableCellFor(mixed, 'XYZ', 1000)).toBeNull()
  })

  it('묶인 것이 없으면 붙지 않는다 · 목록이 없으면 붙지 않는다', () => {
    expect(sellableCellFor([{ currency: 'XYZ', balance: 1000, available: 1000 }], 'XYZ', 1000)).toBeNull()
    expect(sellableCellFor(null, 'XYZ', 1000)).toBeNull()
    expect(sellableCellFor([], 'XYZ', 1000)).toBeNull()
  })

  it('전부 묶여 있으면 「매도가능 0」 — 보유가 없다고는 말하지 않는다', () => {
    const c = sellableCellFor([{ currency: 'XYZ', balance: 1000, available: 0 }], 'XYZ', 1000)
    expect(c?.text).toBe('매도가능 0')
    expect(c?.title).toContain('보유 1,000')
  })
})
