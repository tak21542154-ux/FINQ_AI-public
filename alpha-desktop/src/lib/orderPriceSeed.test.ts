import { describe, it, expect } from 'vitest'
import { nextOrderPrice, EMPTY_PRICE_SEED } from './orderPriceSeed'

describe('nextOrderPrice — 주문 가격 칸 씨앗값', () => {
  it('종목을 바꾸면 이전 종목의 가격을 지운다 (실측 시나리오: 삼성전자 71,900 → LG전자)', () => {
    const a = nextOrderPrice(EMPTY_PRICE_SEED, { code: '005930', price: 71900 })
    expect(a.next).toBe('71900')
    const b = nextOrderPrice(a.memo, { code: '066570', price: 0 })
    expect(b.next).toBe('')          // 새 종목의 시세가 없으면 빈 칸 — 남의 가격을 물지 않는다
    expect(b.memo.seeded).toBe(false)
  })

  it('종목을 바꿨고 새 종목의 실시세가 이미 있으면 그 값으로 채운다', () => {
    const a = nextOrderPrice(EMPTY_PRICE_SEED, { code: '005930', price: 71900 })
    const b = nextOrderPrice(a.memo, { code: '066570', price: 96000 })
    expect(b.next).toBe('96000')
  })

  it('인스턴스 탭을 주식 → 코인으로 바꾼 뒤 코인은 시세가 0 이라 빈 칸이다 (USDT 칸에 71900 금지)', () => {
    const a = nextOrderPrice(EMPTY_PRICE_SEED, { code: '005930', price: 71900 })
    const b = nextOrderPrice(a.memo, { code: 'BTC/USDT', price: 0 })
    expect(b.next).toBe('')
  })

  it('같은 종목에서 첫 실시세가 오면 한 번 채운다', () => {
    const a = nextOrderPrice(EMPTY_PRICE_SEED, { code: '005930', price: 0 })
    expect(a.next).toBe('')
    const b = nextOrderPrice(a.memo, { code: '005930', price: 71900 })
    expect(b.next).toBe('71900')
  })

  it('채운 뒤 틱이 계속 와도 칸을 건드리지 않는다 — 고객 입력을 덮으면 안 된다', () => {
    const a = nextOrderPrice(EMPTY_PRICE_SEED, { code: '005930', price: 71900 })
    const b = nextOrderPrice(a.memo, { code: '005930', price: 72100 })
    expect(b.next).toBeNull()
    const c = nextOrderPrice(b.memo, { code: '005930', price: 72500 })
    expect(c.next).toBeNull()
  })

  it('0·음수·NaN·undefined 는 가격이 아니다 — 채우지 않는다', () => {
    for (const p of [0, -1, NaN, undefined, null]) {
      const r = nextOrderPrice({ code: '005930', seeded: false }, { code: '005930', price: p as number })
      expect(r.next).toBeNull()
      expect(r.memo.seeded).toBe(false)
    }
  })

  it('아주 싼 코인도 실시세다 — BTT 0.000401 을 0 으로 뭉개지 않는다', () => {
    const r = nextOrderPrice(EMPTY_PRICE_SEED, { code: 'KRW-BTT', price: 0.000401 })
    expect(r.next).toBe('0.000401')
  })

  it('지수표기로 새지 않는다 — 0.0000001 을 "1e-7" 로 넣지 않는다', () => {
    const r = nextOrderPrice(EMPTY_PRICE_SEED, { code: 'KRW-XXX', price: 0.0000001 })
    expect(r.next).toBe('0.0000001')
    expect(Number(r.next)).toBe(0.0000001)
  })

  it('종목 선택이 풀리면(null) 칸을 비운다', () => {
    const a = nextOrderPrice(EMPTY_PRICE_SEED, { code: '005930', price: 71900 })
    const b = nextOrderPrice(a.memo, { code: null, price: null })
    expect(b.next).toBe('')
    expect(b.memo.code).toBeNull()
  })

  it('공백 코드는 미선택과 같다 — 종목이 있다가 공백이 되면 칸을 비운다', () => {
    const a = nextOrderPrice(EMPTY_PRICE_SEED, { code: '005930', price: 71900 })
    const r = nextOrderPrice(a.memo, { code: '   ', price: 0 })
    expect(r.next).toBe('')
    expect(r.memo.code).toBeNull()
  })
})
