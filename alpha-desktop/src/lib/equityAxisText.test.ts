import { describe, expect, it } from 'vitest'

import { equityAxisText, compactMoneyText } from './equityAxisText'

describe('equityAxisText', () => {
  it('달러 계좌를 원화 만 단위로 찍지 않는다 — 이 화면이 실제로 틀렸던 자리', () => {
    // 옛 compactWon: abs >= 10_000 → `Math.round(10500 / 10_000)만` = "1만"
    expect(equityAxisText(10_500, 21, 'USD')).toBe('$10,500')
    expect(equityAxisText(6_998.45, 14, 'USD')).toBe('$6,998')
  })

  it('눈금 셋이 같은 글자로 뭉개지지 않는다', () => {
    // $10,479 / $10,500 / $10,521 은 옛 코드에서 전부 "1만" 이었다.
    const labels = [10_479, 10_500, 10_521].map((v) => equityAxisText(v, 21, 'USD'))
    expect(new Set(labels).size).toBe(3)
  })

  it('간격이 한 단위보다 좁으면 소수를 늘려 구분한다', () => {
    // 원화 300만 계좌: 눈금 간격 6,000원 → 만 단위로 0.6칸이라 정수로는 뭉개진다.
    const labels = [2_994_000, 3_000_000, 3_006_000].map((v) => equityAxisText(v, 6_000, 'KRW'))
    expect(labels).toEqual(['299.4만', '300.0만', '300.6만'])
  })

  it('반올림하지 않고 0 쪽으로 절사한다 — 축이 요약 타일보다 큰 값을 말하면 안 된다', () => {
    // 옛 코드는 Math.round 라 10,019,000원을 "1,002만"(+1,000원)으로 찍었다.
    expect(equityAxisText(10_019_000, 20_060, 'KRW')).toBe('1,001만')
    expect(equityAxisText(-10_019_000, 20_060, 'KRW')).toBe('-1,001만')
  })

  it('원화 단위 갈래 — 1만 미만은 원, 1억 이상은 억', () => {
    expect(equityAxisText(9_870, 20, 'KRW')).toBe('9,870원')
    expect(equityAxisText(123_456_789, 2_000_000, 'KRW')).toBe('1.23억')
  })

  it('값이 없으면 지어내지 않는다', () => {
    expect(equityAxisText(Number.NaN, 1, 'KRW')).toBe('—')
    expect(equityAxisText(Number.POSITIVE_INFINITY, 1, 'USD')).toBe('—')
  })
})

describe('compactMoneyText — 도넛 중앙 총 평가금액 (조각 ㋔‴)', () => {
  it('반올림하지 않는다 — 옆 범례의 원값보다 큰 돈을 말하면 안 된다', () => {
    // 옆 범례는 `12,345,678원` 을 그대로 찍는다. 옛 중앙은 Math.round 라
    // `1,235만`(= 12,350,000) 으로 **4,322원 많게** 말했다.
    expect(compactMoneyText(12_345_678)).toBe('1,234만')
  })

  it('소액 계좌일수록 오차가 크다 — 15,000원을 2만(=20,000)으로 부풀리지 않는다', () => {
    expect(compactMoneyText(15_000)).toBe('1만')
  })

  it('1만원 미만은 단위가 붙는다 — 종전에는 `6,998` 로 단위 없이 찍혔다', () => {
    expect(compactMoneyText(6_998)).toBe('6,998원')
  })

  it('1억 이상은 억 — 소수 2자리로 절사한다', () => {
    expect(compactMoneyText(123_456_789)).toBe('1.23억')
    expect(compactMoneyText(100_000_000)).toBe('1.00억')
  })

  it('값이 없으면 지어내지 않는다', () => {
    expect(compactMoneyText(Number.NaN)).toBe('—')
  })
})
