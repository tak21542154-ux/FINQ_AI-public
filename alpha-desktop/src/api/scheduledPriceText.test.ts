/**
 * 예약매매 **가격** 표기 — `scheduledPriceText`.
 *
 * 여기서 지키는 것은 두 가지다.
 *  ① 가격에 **통화가 붙는다** — 달러 평단을 원처럼 읽으면 안 된다.
 *  ② 1 미만 가격이 **사라지지 않는다** — 예전에는 `toLocaleString()` 기본 3자리라
 *     $0.00001234 짜리 코인의 평단·진입가가 화면에 그냥 **'0'** 이었다.
 * 그리고 1 이상 가격은 모의투자 `paperMoney` 와 **한 글자도 다르면 안 된다**
 * (표기를 새로 만들지 않았다는 뜻이다).
 */
import { describe, it, expect } from 'vitest'
import { scheduledPriceText, paperMoney } from './backend'

describe('scheduledPriceText', () => {
  it('국내주식 가격은 원 · 기존 표기 그대로', () => {
    expect(scheduledPriceText(71500, 'stock')).toBe('71,500원')
    expect(scheduledPriceText(71500, 'stock')).toBe(paperMoney(71500, 'kr_stock'))
  })

  it('미국주식·글로벌은 달러 — 원으로 읽히지 않는다', () => {
    expect(scheduledPriceText(185.32, 'us_stock')).toBe('$185.32')
    expect(scheduledPriceText(64250.5, 'futures')).toBe('$64,250.50')
    expect(scheduledPriceText(185.32, 'us_stock')).toBe(paperMoney(185.32, 'us_stock'))
  })

  it('1달러 미만 코인 가격이 0 으로 사라지지 않는다', () => {
    // 예전: (0.00001234).toLocaleString() === '0'
    expect((0.00001234).toLocaleString('en-US')).toBe('0')
    expect(scheduledPriceText(0.00001234, 'spot')).toBe('$0.00001234')
    expect(scheduledPriceText(0.42, 'spot')).toBe('$0.42')
  })

  it('원화마켓 1원 미만 코인도 마찬가지다', () => {
    expect(scheduledPriceText(0.325, 'crypto')).toBe('0.325원')
    expect(scheduledPriceText(5.52, 'crypto')).toBe('5.52원')
  })

  it('국내 선물·옵션은 원이 아니라 지수 포인트다', () => {
    // KOSPI200 선물 412.55 는 '412.55원' 이 아니다 — 1pt 승수가 25만원이라
    // '원' 을 붙이면 값을 25만분의 1 로 말한다.
    expect(scheduledPriceText(412.55, 'kr_futures')).toBe('412.55pt')
    expect(scheduledPriceText(412.55, 'kr_options')).toBe('412.55pt')
    // 호가 틱(선물 0.05)이 반올림돼 사라지면 안 된다 — 소수 2자리를 항상 남긴다.
    expect(scheduledPriceText(385.2, 'kr_futures')).toBe('385.20pt')
    expect(scheduledPriceText(385, 'kr_futures')).toBe('385.00pt')
    // 1,000pt 를 넘어도 원화 반올림(paperMoney)으로 새지 않는다.
    expect(scheduledPriceText(1234.5, 'kr_futures')).toBe('1,234.50pt')
  })

  it('1pt 미만 옵션 프리미엄이 0 으로 사라지지 않는다', () => {
    // 외가격 옵션은 0.01~0.5pt 에 거래된다. 그 값이 화면에서 지워지면
    // 고객이 무슨 조건을 걸었는지 읽을 수 없다.
    expect(scheduledPriceText(0.01, 'kr_options')).toBe('0.01pt')
    expect(scheduledPriceText(0.325, 'kr_options')).toBe('0.325pt')
  })

  it('모르는 자산군은 원 — 국내 고객이 다수다', () => {
    expect(scheduledPriceText(71500, undefined)).toBe('71,500원')
    expect(scheduledPriceText(71500, 'wat')).toBe('71,500원')
  })

  it('없는 가격은 0 이 아니라 — 다(§178)', () => {
    expect(scheduledPriceText(null, 'stock')).toBe('—')
    expect(scheduledPriceText(undefined, 'stock')).toBe('—')
    expect(scheduledPriceText(0, 'stock')).toBe('—')
    expect(scheduledPriceText(NaN, 'us_stock')).toBe('—')
  })
})
