import { describe, it, expect } from 'vitest'
import { tabProfitText, tabProfitTitle } from './tabProfitText'

describe('tabProfitText', () => {
  it('1,000 미만은 옛 동작 그대로 콤마로 찍는다', () => {
    expect(tabProfitText(0)).toBe('+0')
    expect(tabProfitText(999)).toBe('+999')
    expect(tabProfitText(-999)).toBe('-999')
  })

  it('★부풀리지 않는다★ 12,900원은 +13K 가 아니라 +12.9K 다', () => {
    expect(tabProfitText(12_900)).toBe('+12.9K')
    expect(tabProfitText(12_999)).toBe('+12.9K')
  })

  it('★손실도 크기를 부풀리지 않는다★ 0 쪽으로 절사한다', () => {
    expect(tabProfitText(-12_900)).toBe('-12.9K')
    expect(tabProfitText(-12_999)).toBe('-12.9K')
  })

  it('음수도 축약한다 — 옛 코드는 여기서 통째로 찍어 탭줄을 밀어냈다', () => {
    expect(tabProfitText(-1_234_567)).toBe('-1.2M')
    expect(tabProfitText(-999_999)).toBe('-999.9K')
  })

  it('딱 떨어지면 소수점을 떼어 짧게 쓴다', () => {
    expect(tabProfitText(13_000)).toBe('+13K')
    expect(tabProfitText(1_000)).toBe('+1K')
    expect(tabProfitText(1_000_000)).toBe('+1M')
  })

  it('절사가 부동소수 오차로 한 칸 내려가지 않는다', () => {
    for (let k = 1; k < 1000; k++) {
      const won = k * 1000 + 900
      expect(tabProfitText(won)).toBe(`+${k}.9K`)
    }
  })

  it('100만 이상은 M 으로 폭을 묶는다', () => {
    expect(tabProfitText(1_234_567)).toBe('+1.2M')
    expect(tabProfitText(12_000_000)).toBe('+12M')
  })

  it('수가 아니면 지어내지 않고 — 를 낸다', () => {
    expect(tabProfitText(Number.NaN)).toBe('—')
    expect(tabProfitText(Number.POSITIVE_INFINITY)).toBe('—')
    expect(tabProfitText(undefined as unknown as number)).toBe('—')
  })
})

describe('tabProfitTitle', () => {
  it('hover 는 축약하지 않은 원값을 그대로 보여준다', () => {
    expect(tabProfitTitle(12_900)).toBe('오늘 수익 +12,900원')
    expect(tabProfitTitle(-1_234_567)).toBe('오늘 수익 -1,234,567원')
  })

  it('못 받은 값에 0원이라고 말하지 않는다', () => {
    expect(tabProfitTitle(undefined as unknown as number)).toBe('오늘 수익 — (아직 못 받았다)')
  })
})
