import { describe, it, expect } from 'vitest'
import { orderPriceSeedNote, priceSeedSourceMemo } from './orderPriceSeedNote'
import { PRICE_BAND_TITLE_DAILY_CLOSE } from './stockPriceLabel'

describe('priceSeedSourceMemo — 무엇을 기억하는가', () => {
  it('빈 칸으로 지운 회는 기억하지 않는다 (할 말이 없다)', () => {
    expect(priceSeedSourceMemo('005930', '', 'fdr_daily')).toBeNull()
  })
  it('채운 글자·종목·출처를 그대로 쥔다', () => {
    expect(priceSeedSourceMemo('005930', '71900', 'fdr_daily')).toEqual({
      code: '005930', text: '71900', source: 'fdr_daily',
    })
  })
  it('출처를 못 받은 회는 null 로 쥔다 — 모르는 것을 지어내지 않는다', () => {
    expect(priceSeedSourceMemo('005930', '71900', undefined)?.source).toBeNull()
  })
})

describe('orderPriceSeedNote — 서버가 「일봉 종가」라고 말한 회만 말한다', () => {
  const memo = priceSeedSourceMemo('005930', '71900', 'fdr_daily')

  it('씨앗 그대로면 밴드와 같은 문장을 낸다', () => {
    expect(orderPriceSeedNote(memo, { code: '005930', price: '71900' }))
      .toBe(PRICE_BAND_TITLE_DAILY_CLOSE)
  })

  it('★새 문장을 짓지 않았다★ 현재가 밴드의 title 과 한 글자도 같다', () => {
    const t = orderPriceSeedNote(memo, { code: '005930', price: '71900' })
    expect(t).toContain('일봉 종가')
    expect(t).toBe(PRICE_BAND_TITLE_DAILY_CLOSE)
  })

  it('고객이 한 글자라도 고치면 입을 다문다 (그 수는 우리가 채운 것이 아니다)', () => {
    expect(orderPriceSeedNote(memo, { code: '005930', price: '71800' })).toBeNull()
    expect(orderPriceSeedNote(memo, { code: '005930', price: '719000' })).toBeNull()
    expect(orderPriceSeedNote(memo, { code: '005930', price: '' })).toBeNull()
  })

  it('종목이 바뀌면 남의 기억이다 — 말하지 않는다', () => {
    expect(orderPriceSeedNote(memo, { code: '066570', price: '71900' })).toBeNull()
    expect(orderPriceSeedNote(memo, { code: null, price: '71900' })).toBeNull()
  })

  it('출처를 모르는 회(옛 서버·브리지 WS 체결가)는 말하지 않는다', () => {
    const m = priceSeedSourceMemo('005930', '71900', null)
    expect(orderPriceSeedNote(m, { code: '005930', price: '71900' })).toBeNull()
  })

  it('다른 출처를 「지연」으로 단정하지 않는다', () => {
    const m = priceSeedSourceMemo('005930', '71900', 'bridge')
    expect(orderPriceSeedNote(m, { code: '005930', price: '71900' })).toBeNull()
  })

  it('채운 적이 없으면(null) 아무 말도 하지 않는다', () => {
    expect(orderPriceSeedNote(null, { code: '005930', price: '71900' })).toBeNull()
  })

  it('앞뒤 공백이 섞인 출처도 같은 값으로 읽는다', () => {
    const m = priceSeedSourceMemo('005930', '71900', ' fdr_daily ')
    expect(orderPriceSeedNote(m, { code: '005930', price: '71900' }))
      .toBe(PRICE_BAND_TITLE_DAILY_CLOSE)
  })
})
