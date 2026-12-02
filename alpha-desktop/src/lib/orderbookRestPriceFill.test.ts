import { describe, it, expect } from 'vitest'
import { nextRestPriceFill, type RestPriceOwn } from './orderbookRestPriceFill'

const base = {
  code: '005930',
  currentPrice: 71900,
  priceSource: 'fdr_daily',
  selected: { code: '005930', price: 0 },
  selectedSource: null as string | null,
  own: null as RestPriceOwn,
}

describe('nextRestPriceFill — 버리던 현재가를 쓴다', () => {
  it('검색으로 고른 종목(price 0)에 응답의 현재가를 넣는다 — 밴드가 뜨는 회다', () => {
    const r = nextRestPriceFill(base)
    expect(r.write).toBe(true)
    expect(r.price).toBe(71900)
    expect(r.own).toEqual({ code: '005930', price: 71900 })
  })

  it('숫자만 넘기지 않는다 — 서버가 말한 출처를 짝으로 싣는다', () => {
    expect(nextRestPriceFill(base).source).toBe('fdr_daily')
  })

  it('출처 칸이 없는 옛 서버면 `null` — 지어내지 않는다(§178)', () => {
    const r = nextRestPriceFill({ ...base, priceSource: undefined })
    expect(r.write).toBe(true)
    expect(r.source).toBeNull()
  })

  it('빈 문자열 출처도 `null` 이다', () => {
    expect(nextRestPriceFill({ ...base, priceSource: '  ' }).source).toBeNull()
  })
})

describe('nextRestPriceFill — 모르는 값을 쓰지 않는다(§178)', () => {
  it.each([0, -1, Number.NaN, null, undefined])('현재가가 %p 면 안 쓴다', (p) => {
    const r = nextRestPriceFill({ ...base, currentPrice: p as number | null | undefined })
    expect(r.write).toBe(false)
  })

  it('현재가를 못 받은 회는 소유 기록을 만들지 않는다', () => {
    expect(nextRestPriceFill({ ...base, currentPrice: 0 }).own).toBeNull()
  })
})

describe('nextRestPriceFill — 남의 종목·남의 값을 덮지 않는다', () => {
  it('그 사이 고객이 다른 종목을 골랐으면 안 쓴다', () => {
    const r = nextRestPriceFill({ ...base, selected: { code: '000660', price: 0 } })
    expect(r.write).toBe(false)
  })

  it('종목이 바뀌면 소유 기록을 버린다 — 다음 회에 남의 값으로 판정하지 않는다', () => {
    const r = nextRestPriceFill({
      ...base,
      selected: { code: '000660', price: 0 },
      own: { code: '005930', price: 71900 },
    })
    expect(r.own).toBeNull()
  })

  it('store 가 고른 종목을 아직 안 들고 있으면 안 쓴다', () => {
    const r = nextRestPriceFill({ ...base, selected: null })
    expect(r.write).toBe(false)
    expect(r.own).toBeNull()
  })

  it('★WS 체결가가 들어와 있으면 옛 REST 값으로 덮지 않는다★', () => {
    const r = nextRestPriceFill({ ...base, selected: { code: '005930', price: 72500 } })
    expect(r.write).toBe(false)
  })

  it('WS 가 한 번 덮은 뒤로는 우리가 쓴 기록이 있어도 영영 안 쓴다', () => {
    const r = nextRestPriceFill({
      ...base,
      currentPrice: 71900,
      selected: { code: '005930', price: 72500 },   // WS 가 덮었다
      own: { code: '005930', price: 71000 },        // 우리가 쓴 것은 71000 이었다
    })
    expect(r.write).toBe(false)
  })
})

describe('nextRestPriceFill — 우리가 쓴 값은 계속 새로 고친다', () => {
  it('우리 값이 그대로 남아 있으면 새 응답으로 갱신한다', () => {
    const r = nextRestPriceFill({
      ...base,
      currentPrice: 72100,
      selected: { code: '005930', price: 71900 },
      selectedSource: 'fdr_daily',
      own: { code: '005930', price: 71900 },
    })
    expect(r.write).toBe(true)
    expect(r.price).toBe(72100)
    expect(r.own).toEqual({ code: '005930', price: 72100 })
  })

  it('값도 출처도 그대로면 안 쓴다 — 헛렌더를 만들지 않는다', () => {
    const r = nextRestPriceFill({
      ...base,
      currentPrice: 71900,
      selected: { code: '005930', price: 71900 },
      selectedSource: 'fdr_daily',
      own: { code: '005930', price: 71900 },
    })
    expect(r.write).toBe(false)
    expect(r.own).toEqual({ code: '005930', price: 71900 })
  })

  it('값은 같은데 출처가 달라졌으면 쓴다 — 밴드가 하는 말이 바뀐다', () => {
    const r = nextRestPriceFill({
      ...base,
      currentPrice: 71900,
      priceSource: 'kis',
      selected: { code: '005930', price: 71900 },
      selectedSource: 'fdr_daily',
      own: { code: '005930', price: 71900 },
    })
    expect(r.write).toBe(true)
    expect(r.source).toBe('kis')
  })

  it('옛 서버(출처 없음)에 우리가 쓴 값도 주인으로 알아본다 — 그 뒤 갱신이 막히지 않는다', () => {
    const first = nextRestPriceFill({ ...base, priceSource: undefined })
    expect(first.write).toBe(true)
    const second = nextRestPriceFill({
      ...base,
      priceSource: undefined,
      currentPrice: 72000,
      selected: { code: '005930', price: first.price },
      selectedSource: null,
      own: first.own,
    })
    expect(second.write).toBe(true)
    expect(second.price).toBe(72000)
  })
})
