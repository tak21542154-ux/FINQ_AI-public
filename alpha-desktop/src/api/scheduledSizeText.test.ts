/**
 * 예약매매 투입금 표기 — `entry_size_type` 이 무엇을 세는지 보고 단위를 붙인다.
 *
 * ★왜 이 테스트가 있나★ 예전에는 자산군도 사이즈 타입도 안 보고
 * `(v / 10000).toFixed(1)만` 으로만 찍었다. 국내선물 3계약이 "0.0만",
 * 웹훅 잔고 20% 가 "0.0만", 미국주식 $1,000 이 "0.1만"(실제 약 135만원)이었다.
 */
import { describe, it, expect } from 'vitest'
import { scheduledSizeText, scheduledCurrency } from './backend'

describe('scheduledSizeText', () => {
  it('국내주식·코인 원화마켓은 원 금액 — 기존 고객 숫자는 그대로다', () => {
    expect(scheduledSizeText('krw', 100000, 'stock')).toBe('100,000원')
    expect(scheduledSizeText('krw', 50000, 'crypto')).toBe('50,000원')
  })

  it('미국주식·글로벌 현물/선물은 달러 — "0.1만" 이 아니다', () => {
    expect(scheduledSizeText('usdt', 1000, 'us_stock')).toBe('$1,000.00')
    expect(scheduledSizeText('usdt', 250.5, 'spot')).toBe('$250.50')
    expect(scheduledSizeText('usdt', 100, 'futures')).toBe('$100.00')
  })

  it('국내선물·옵션은 계약 수다 — 금액이 아니다', () => {
    expect(scheduledSizeText('shares', 3, 'kr_futures')).toBe('3계약')
    expect(scheduledSizeText('shares', 1, 'kr_options')).toBe('1계약')
  })

  it('주식은 주, 코인은 개 — 모의투자 fillQtyText 와 같은 규약', () => {
    expect(scheduledSizeText('shares', 10, 'stock')).toBe('10주')
    expect(scheduledSizeText('shares', 0.0001, 'crypto')).toBe('0.0001개')
  })

  it('웹훅 잔고 비율은 %다', () => {
    expect(scheduledSizeText('percent_balance', 20, 'us_stock')).toBe('잔고 20%')
    expect(scheduledSizeText('percent_balance', 12.5, 'stock')).toBe('잔고 12.5%')
  })

  it('없는 숫자를 만들지 않는다 — 0·null·NaN 은 —', () => {
    expect(scheduledSizeText('krw', 0, 'stock')).toBe('—')
    expect(scheduledSizeText('krw', null, 'stock')).toBe('—')
    expect(scheduledSizeText('usdt', undefined, 'us_stock')).toBe('—')
    expect(scheduledSizeText('krw', NaN, 'stock')).toBe('—')
  })

  it('사이즈 타입이 없으면 정산 통화 금액으로 본다(예전 동작)', () => {
    expect(scheduledSizeText(undefined, 100000, 'stock')).toBe('100,000원')
    expect(scheduledSizeText('', 1000, 'us_stock')).toBe('$1,000.00')
  })
})

describe('scheduledCurrency', () => {
  it('달러 정산 자산군', () => {
    expect(scheduledCurrency('us_stock')).toBe('USD')
    expect(scheduledCurrency('spot')).toBe('USD')
    expect(scheduledCurrency('futures')).toBe('USD')
  })

  it('원화 정산 자산군 — 모르는 자산군도 원(안전)', () => {
    expect(scheduledCurrency('stock')).toBe('KRW')
    expect(scheduledCurrency('crypto')).toBe('KRW')
    expect(scheduledCurrency('kr_futures')).toBe('KRW')
    expect(scheduledCurrency(undefined)).toBe('KRW')
  })
})
