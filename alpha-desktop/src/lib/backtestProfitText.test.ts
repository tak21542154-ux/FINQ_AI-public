import { describe, it, expect } from 'vitest'
import { backtestProfitText, backtestProfitTitle } from './backtestProfitText'

describe('backtestProfitText — 이 화면이 실제로 겪던 실패', () => {
  it('기본 파라미터의 한 거래 손익(≈4,166원)이 `+0만` 이 아니라 원으로 읽힌다', () => {
    // 종목당 500,000원 · 최대 3차 · 3차부터 4배 → 1차 투입 500,000×1/6 ≈ 83,333원.
    // 목표수익률 5% → 손익 ≈ 4,166원. 예전 표기는 Math.round(0.4166) = `+0만` 이었다.
    expect(backtestProfitText(4166)).toBe('+4,166원')
    expect(backtestProfitText(4166)).not.toContain('만')
  })

  it('반올림이 아니라 버림이라 5,000원이 `+1만`(2배)으로 커지지 않는다', () => {
    // Math.round(5000 / 10000) === 1 이었다.
    expect(backtestProfitText(5000)).toBe('+5,000원')
    expect(backtestProfitText(9999)).toBe('+9,999원')
  })

  it('손실도 같은 규칙이다 — 부호만 다르다', () => {
    expect(backtestProfitText(-4166)).toBe('-4,166원')
    expect(backtestProfitText(-9999)).toBe('-9,999원')
  })
})

describe('backtestProfitText — 만/억 축약', () => {
  it('1만원부터 만 단위로 줄이되 소수 1자리까지 버린다', () => {
    expect(backtestProfitText(10_000)).toBe('+1만원')
    expect(backtestProfitText(83_333)).toBe('+8.3만원')
    expect(backtestProfitText(89_999)).toBe('+8.9만원')
    expect(backtestProfitText(450_000)).toBe('+45만원')
  })

  it('축약본이 원값보다 커지지 않는다 (버림)', () => {
    for (const v of [10_001, 19_999, 87_654, 999_999, 12_345_678]) {
      const text = backtestProfitText(v)
      const num = Number(text.replace(/[+원만억,]/g, ''))
      const mult = text.includes('억') ? 100_000_000 : text.includes('만') ? 10_000 : 1
      expect(num * mult).toBeLessThanOrEqual(v)
    }
  })

  it('손실 쪽도 실제 손실보다 커 보이지 않는다', () => {
    expect(backtestProfitText(-19_999)).toBe('-1.9만원')
  })

  it('1억부터 억 단위로 줄인다', () => {
    expect(backtestProfitText(100_000_000)).toBe('+1억원')
    expect(backtestProfitText(123_456_789)).toBe('+1.2억원')
  })

  it('만 단위 정수부에도 천단위 구분이 들어간다', () => {
    expect(backtestProfitText(12_345_678)).toBe('+1,234.5만원')
  })

  it('0 은 0 이다', () => {
    expect(backtestProfitText(0)).toBe('+0원')
  })

  it('단위가 항상 붙는다 — 4,166 이 4,166만원으로 읽히면 안 된다', () => {
    for (const v of [0, 1, 4166, 10_000, 450_000, 123_456_789, -4166]) {
      expect(backtestProfitText(v)).toMatch(/(원|만원|억원)$/)
    }
  })
})

describe('backtestProfitText — 값을 못 받았을 때 (§178)', () => {
  it('NaN·Infinity 를 0 으로 위장하지 않는다', () => {
    expect(backtestProfitText(NaN)).toBe('—')
    expect(backtestProfitText(Infinity)).toBe('—')
    expect(backtestProfitText(-Infinity)).toBe('—')
  })

  it('hover 원값도 같은 판정을 쓴다 — 화면은 `—` 인데 hover 만 숫자를 말하지 않는다', () => {
    expect(backtestProfitTitle(NaN)).toContain('받지 못했다')
    expect(backtestProfitText(NaN)).toBe('—')
  })
})

describe('backtestProfitTitle — 축약 뒤의 원값', () => {
  it('축약해서 가려진 원 단위를 hover 로 그대로 말한다', () => {
    expect(backtestProfitTitle(83_333)).toBe('백테스트 손익 +83,333원')
    expect(backtestProfitTitle(-4166)).toBe('백테스트 손익 -4,166원')
    expect(backtestProfitTitle(0)).toBe('백테스트 손익 +0원')
  })
})
