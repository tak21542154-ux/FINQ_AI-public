/**
 * 예약매매 수량 표기 — 단위와 자릿수를 자산군이 정한다.
 *
 * 고치기 전에 화면이 하던 말:
 *   `StrategyPanel` 보유수량 = `qty.toLocaleString()` + 하드코딩 `'주'`
 *     → 0.0031 BTC 가 '0.003주', **0.0001 BTC 는 '0주'**(보유가 사라진다)
 *   `ScheduledStrategyPanel`·모바일 체결 = `qty.toFixed(6)` (단위 없음)
 *     → 삼성전자 10주가 '10.000000'
 */
import { describe, it, expect } from 'vitest'
import { scheduledQtyText } from './backend'

describe('scheduledQtyText', () => {
  it('국내주식·미국주식은 "주" — 정수는 소수점을 붙이지 않는다', () => {
    expect(scheduledQtyText(10, 'stock')).toBe('10주')
    expect(scheduledQtyText(1234, 'stock')).toBe('1,234주')
    expect(scheduledQtyText(3, 'us_stock')).toBe('3주')
  })

  it('코인·글로벌은 "개" — 소수가 살아 있다(예전에는 "0주")', () => {
    expect(scheduledQtyText(0.0031, 'crypto')).toBe('0.0031개')
    expect(scheduledQtyText(0.0001, 'crypto')).toBe('0.0001개')
    expect(scheduledQtyText(0.00000123, 'spot')).toBe('0.00000123개')
    expect(scheduledQtyText(1.5, 'futures')).toBe('1.5개')
  })

  it('국내 선물·옵션은 "계약" — 등록 폼이 쓰는 단위와 같다', () => {
    expect(scheduledQtyText(3, 'kr_futures')).toBe('3계약')
    expect(scheduledQtyText(1, 'kr_options')).toBe('1계약')
  })

  it('없는 수량은 0 이 아니라 —(§178)', () => {
    expect(scheduledQtyText(null, 'stock')).toBe('—')
    expect(scheduledQtyText(undefined, 'crypto')).toBe('—')
    expect(scheduledQtyText(0, 'stock')).toBe('—')
    expect(scheduledQtyText(NaN, 'stock')).toBe('—')
  })

  it('숏 포지션(음수)은 감추지 않는다', () => {
    expect(scheduledQtyText(-2, 'kr_futures')).toBe('-2계약')
    expect(scheduledQtyText(-0.5, 'futures')).toBe('-0.5개')
  })

  it('자산군을 모르면 "개" — 주로 단정해 코인 소수를 지우지 않는다', () => {
    expect(scheduledQtyText(0.25, undefined)).toBe('0.25개')
    expect(scheduledQtyText(0.25, '')).toBe('0.25개')
  })

  it('대소문자를 가리지 않는다', () => {
    expect(scheduledQtyText(5, 'KR_FUTURES')).toBe('5계약')
    expect(scheduledQtyText(5, 'US_Stock')).toBe('5주')
  })
})
