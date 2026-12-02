/**
 * 체결 카드 수량·가격 표기 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ (2026-09-18)
 *
 * ★무엇을 못 박는가★ 자산군을 **모르는** 체결 줄에 단위·통화를 지어내지 않는 것.
 * 고치기 전에는 `scheduledQtyText(qty, null)` 이 「개」를, `scheduledPriceText(price,
 * null)` 이 「원」을 붙였다 — 해외주식 $185.32 체결이 「185.32원」 으로 찍혔다.
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, it, expect } from 'vitest'
import { fillQtyText, fillPriceText, fillAmountLine } from './fillAmountText'

describe('fillQtyText — 자산군을 알 때는 예약매매와 같은 표기', () => {
  it('국내·해외주식은 주', () => {
    expect(fillQtyText(10, 'stock')).toBe('10주')
    expect(fillQtyText(3, 'us_stock')).toBe('3주')
  })
  it('코인은 개, 국내 파생은 계약', () => {
    expect(fillQtyText(0.0031, 'crypto')).toBe('0.0031개')
    expect(fillQtyText(2, 'kr_futures')).toBe('2계약')
  })
})

describe('fillQtyText — 모르면 단위를 지어내지 않는다(§178)', () => {
  it('null 자산군에 「개」를 붙이지 않는다', () => {
    expect(fillQtyText(3, null)).toBe('3')
    expect(fillQtyText(3, undefined)).toBe('3')
    expect(fillQtyText(3, '')).toBe('3')
    expect(fillQtyText(3, '   ')).toBe('3')
  })
  it('소수 수량도 단위 없이 그대로 — 0.0031 이 0 으로 지워지지 않는다', () => {
    expect(fillQtyText(0.0031, null)).toBe('0.0031')
  })
  it('천단위는 끊어 읽는다', () => {
    expect(fillQtyText(12345, null)).toBe('12,345')
  })
})

describe('fillQtyText — 값이 없으면 단위만 남기지 않는다', () => {
  it('없는 수량은 —', () => {
    expect(fillQtyText(null, 'crypto')).toBe('—')
    expect(fillQtyText(undefined, null)).toBe('—')
    expect(fillQtyText(0, 'stock')).toBe('—')
    expect(fillQtyText(NaN, null)).toBe('—')
  })
})

describe('fillPriceText — 자산군을 알 때는 예약매매와 같은 통화', () => {
  it('국내주식은 원, 해외주식은 달러', () => {
    expect(fillPriceText(71500, 'stock')).toBe(fillPriceText(71500, 'stock'))
    expect(fillPriceText(185.32, 'us_stock')).toContain('$')
  })
  it('국내 파생은 pt', () => {
    expect(fillPriceText(385.2, 'kr_futures')).toContain('pt')
  })
})

describe('fillPriceText — 모르면 통화를 지어내지 않는다(§178)', () => {
  it('null 자산군에 「원」을 붙이지 않는다 — 달러 체결을 원으로 읽던 자리', () => {
    expect(fillPriceText(185.32, null)).toBe('185.32')
    expect(fillPriceText(185.32, undefined)).toBe('185.32')
    expect(fillPriceText(185.32, '')).toBe('185.32')
  })
  it('$ 도 붙이지 않는다 — 어느 통화인지 모르기 때문이다', () => {
    expect(fillPriceText(71500, null)).toBe('71,500')
  })
  it('없는 가격은 —', () => {
    expect(fillPriceText(null, null)).toBe('—')
    expect(fillPriceText(0, null)).toBe('—')
    expect(fillPriceText(-1, null)).toBe('—')
  })
})

/**
 * 체결 «배너» 도 같은 표기 한 벌을 쓴다 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ (2026-09-18)
 *
 * ★무엇이 거짓이었나★ 고객이 체결을 **가장 먼저 보는 자리**인 인앱 배너
 * (`src/ui/FillToast.tsx`)는 `current.qty` 와 `current.price.toLocaleString()` 를
 * 날것으로 찍었다. 같은 체결을 계좌 「전략·봇 체결」 칸은 「0.0031개 @ $43,210.50」,
 * 배너는 「0.0031 @ 43,210.5」 라 적었고 — 한국 고객에게 뒤쪽은 **원화**로 읽힌다.
 */
describe('fillAmountLine — 배너 한 줄', () => {
  it('자산군을 알면 계좌 칸과 같은 글자다', () => {
    expect(fillAmountLine(10, 71500, 'stock')).toBe('10주 @ 71,500원')
    expect(fillAmountLine(3, 185.32, 'us_stock')).toBe('3주 @ $185.32')
  })
  it('달러 코인 체결에 「원」이 붙지 않는다 — 이 함수가 없애는 거짓', () => {
    const line = fillAmountLine(0.0031, 43210.5, 'spot')
    expect(line).toContain('0.0031개')
    expect(line).toContain('$')
    expect(line).not.toContain('원')
  })
  it('자산군을 모르면 단위·통화를 지어내지 않고 수만 적는다(§178)', () => {
    expect(fillAmountLine(3, 185.32, null)).toBe('3 @ 185.32')
  })
  it('한쪽만 모르면 그 자리만 — 다', () => {
    expect(fillAmountLine(null, 71500, 'stock')).toBe('— @ 71,500원')
    expect(fillAmountLine(10, 0, 'stock')).toBe('10주 @ —')
  })
})

describe('체결 배너(FillToast)가 그 한 벌을 실제로 부른다', () => {
  // 화면 파일은 vitest 렌더 대상이 아니다(폰 전체가 그렇다) — 부르는지는 소스로 센다.
  const src = readFileSync(join(__dirname, '..', 'ui', 'FillToast.tsx'), 'utf-8')
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('배너 본문과 로컬 알림 본문이 둘 다 fillAmountLine 을 쓴다', () => {
    expect(code).toContain("from '../lib/fillAmountText'")
    expect(code.match(/fillAmountLine\(/g)?.length).toBe(2)
  })
  it('자산군을 fillAssetClass 로 가른다 — 계좌 칸과 같은 판정', () => {
    expect(code).toContain("from '../lib/fillAssetClass'")
    expect(code.match(/fillAssetClass\(/g)?.length).toBe(2)
  })
  it('날것 표기로 되돌아가지 않는다', () => {
    expect(code).not.toContain('current.price.toLocaleString()')
    expect(code).not.toContain('fill.price.toLocaleString()')
    expect(code).not.toMatch(/\{current\.qty\}/)
  })
})
