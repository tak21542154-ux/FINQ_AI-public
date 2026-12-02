import { describe, it, expect } from 'vitest'
import { coinAvailableText, coinQuoteCurrency } from './coinAvailableText'

describe('coinQuoteCurrency', () => {
  it('글로벌 거래소(spot·futures)는 USDT 다', () => {
    expect(coinQuoteCurrency('spot')).toBe('USDT')
    expect(coinQuoteCurrency('futures')).toBe('USDT')
  })

  it('국내 코인·그 밖은 KRW 다(종전 표기 그대로)', () => {
    expect(coinQuoteCurrency('crypto')).toBe('KRW')
    expect(coinQuoteCurrency(undefined)).toBe('KRW')
  })
})

describe('coinAvailableText', () => {
  it('국내 코인은 종전과 글자까지 같다 — 원 단위, 소수점 없음', () => {
    expect(coinAvailableText(10_000_000, 'crypto')).toBe('10,000,000 KRW')
  })

  it('★USDT 를 KRW 라 부르지 않는다★ 글로벌 잔고는 USDT 로 찍는다', () => {
    expect(coinAvailableText(1234.5, 'futures')).toBe('1,234.5 USDT')
    expect(coinAvailableText(1234.5, 'spot')).toBe('1,234.5 USDT')
  })

  it('글로벌은 소수 두 자리까지 — 주문 금액 칸과 같은 규칙이다', () => {
    expect(coinAvailableText(0.129, 'spot')).toBe('0.13 USDT')
    expect(coinAvailableText(50, 'spot')).toBe('50 USDT')
  })

  it('읽어 보니 0 이면 0 이라 말한다(빈 계좌를 숨기지 않는다)', () => {
    expect(coinAvailableText(0, 'crypto')).toBe('0 KRW')
    expect(coinAvailableText(0, 'futures')).toBe('0 USDT')
  })

  it('값이 없으면 지어내지 않는다 — 통화만 남긴다', () => {
    expect(coinAvailableText(null, 'crypto')).toBe('— KRW')
    expect(coinAvailableText(null, 'spot')).toBe('— USDT')
    expect(coinAvailableText(Number.NaN, 'spot')).toBe('— USDT')
  })
})
