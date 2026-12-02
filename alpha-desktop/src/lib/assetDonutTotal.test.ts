import { describe, it, expect } from 'vitest'
import { assetDonutTotalView, DONUT_TOTAL_MIXED_NOTE } from './assetDonutTotal'

describe('assetDonutTotalView — 도넛 중앙 「총 평가금액」', () => {
  it('통화 소계를 모르면 종전 그대로 원화로 축약한다(코인별 도넛 — eval_krw)', () => {
    expect(assetDonutTotalView(12_345_678).text).toBe('1,234만')
    expect(assetDonutTotalView(12_345_678).note).toBeNull()
    expect(assetDonutTotalView(12_345_678, []).text).toBe('1,234만')
  })

  it('원화 계좌만 있으면 종전과 같은 값이다', () => {
    expect(assetDonutTotalView(12_345_678, [{ currency: 'KRW', value: 12_345_678 }]).text)
      .toBe('1,234만')
  })

  it('★달러 계좌만 있으면 `원` 이 아니라 `$` 로 찍는다★ (고치기 전: 7,014원)', () => {
    const v = assetDonutTotalView(7_014, [{ currency: 'USD', value: 7_014 }])
    expect(v.text).toBe('$7,014')
    expect(v.note).toBeNull()
  })

  it('★통화가 둘이면 한 숫자로 합치지 않는다★ (고치기 전: 달러를 원으로 읽었다)', () => {
    const v = assetDonutTotalView(12_352_692, [
      { currency: 'KRW', value: 12_345_678 },
      { currency: 'USD', value: 7_014 },
    ])
    expect(v.text).toBe('—')
    expect(v.note).toBe(DONUT_TOTAL_MIXED_NOTE)
  })

  it('소계가 0 이어도 통화를 아는 것이다 — 그 통화 단위로 찍는다', () => {
    expect(assetDonutTotalView(0, [{ currency: 'USD', value: 0 }]).text).toBe('$0.00')
  })
})
