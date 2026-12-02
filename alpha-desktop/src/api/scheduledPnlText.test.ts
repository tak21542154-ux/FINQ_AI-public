// 예약매매 손익 표기 — 정산 통화가 자산군마다 다르다는 것을 고정한다.
//
// 회귀 대상(2026-08-27): 화면이 `Math.round(v).toLocaleString()` 로만 찍어
//   ① 단위가 없어 미국주식 $50 이 국내 50원처럼 보였고
//   ② $0.42 같은 1달러 미만 손익이 반올림돼 '+0' 으로 사라졌다.
// 모바일 사본은 `scripts/check_qty_text_parity.py` 가 같은 글자인지 지킨다.
import { describe, it, expect } from 'vitest'
import { scheduledPnlText } from './backend'

describe('scheduledPnlText', () => {
  it('국내주식·코인 원화마켓은 원으로 적는다', () => {
    expect(scheduledPnlText(100000, 'stock')).toBe('+100,000원')
    expect(scheduledPnlText(-2500, 'crypto')).toBe('-2,500원')
  })

  it('미국주식은 달러로 적는다 — 원으로 적으면 1/1350 로 보인다', () => {
    expect(scheduledPnlText(50.35, 'us_stock')).toBe('+$50.35')
    expect(scheduledPnlText(-12.5, 'us_stock')).toBe('-$12.50')
  })

  it('글로벌 현물·선물(USDT)도 달러 표기 — 모의투자 paperMoney 와 같은 규칙', () => {
    expect(scheduledPnlText(7.1, 'spot')).toBe('+$7.10')
    expect(scheduledPnlText(-0.42, 'futures')).toBe('-$0.42')
  })

  it('1달러 미만 손익이 0 으로 사라지지 않는다', () => {
    expect(scheduledPnlText(0.42, 'futures')).toBe('+$0.42')
    expect(scheduledPnlText(0.42, 'futures')).not.toBe('+0')
  })

  it('국내선물·국내옵션·모르는 자산군은 원(안전)', () => {
    expect(scheduledPnlText(30000, 'kr_futures')).toBe('+30,000원')
    expect(scheduledPnlText(30000, 'kr_options')).toBe('+30,000원')
    expect(scheduledPnlText(30000, undefined)).toBe('+30,000원')
  })

  it('값이 없으면 숫자를 만들어 내지 않는다(§178)', () => {
    expect(scheduledPnlText(null, 'us_stock')).toBe('—')
    expect(scheduledPnlText(undefined, 'stock')).toBe('—')
    expect(scheduledPnlText(NaN, 'stock')).toBe('—')
  })
})
