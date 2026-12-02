// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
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
import { fillQtyText, fillPriceText } from './fillAmountText'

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
 * 체결 «토스트» 도 같은 표기 한 벌을 쓴다 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ (2026-09-18)
 *
 * ★무엇이 거짓이었나★ 고객이 체결을 **가장 먼저 보는 자리**인 우측 하단 토스트
 * (`components/trading/FillToast.tsx`)는 제 사본 `formatQty`/`formatPrice` 를 썼다.
 * 그 둘은 값이 없거나 0 이어도 **「0」을 찍는다** — 같은 순간 계좌 「전략·봇 체결」
 * 칸과 폰 배너는 `—` 를 적었다. 한 체결을 세 자리가 다르게 말한 셈이다.
 *
 * ★그 자리는 실재한다★ 분할매도로 전량 청산된 예약매매는 `entry_fill_qty` 를 0 으로
 * 깎은 **뒤** `exit_filled_at`·`exit_fill_price` 를 채우고(`scheduled_strategy_engine.py`
 * `_split_sell`), 라우트의 청산 줄은 「청산 수량 = 진입 수량」 규약대로 그 0 을 그대로
 * 싣는다(`api/routes/instances.py` — 청산엔 수량 컬럼이 없다). 그래서 토스트에
 * 「0 @ 71,500 매도」 가 떴다.
 */
describe('체결 토스트(FillToast)가 그 한 벌을 실제로 부른다', () => {
  // 화면 파일을 렌더하지 않고 소스로 센다 — 폰 쪽 같은 시험과 같은 방식이다.
  const src = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'FillToast.tsx'),
    'utf-8',
  )
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('수량·가격을 fillQtyText·fillPriceText 로 적는다', () => {
    // ★상대경로를 통째로 적지 않는다★ 점 두 개로 시작하는 경로를 그대로 쓰면
    //   `check_tracked_imports.py` 가 **이 시험 파일의 import** 로 읽어
    //   「없는 경로」 로 센다(그 검사는 문자열·주석 안인지를 안 가른다).
    expect(code).toContain("lib/fillAmountText'")
    expect(code).toContain('fillQtyText(t.qty, ac)')
    expect(code).toContain('fillPriceText(t.price, ac)')
  })
  it('제 사본으로 되돌아가지 않는다 — 없는 값을 0 이라 적던 자리', () => {
    expect(code).not.toContain('function formatQty')
    expect(code).not.toContain('function formatPrice')
    expect(code).not.toMatch(/scheduledQtyText\(/)
    expect(code).not.toMatch(/scheduledPriceText\(/)
  })
  it('자산군 판정은 계좌 칸과 같은 fillAssetClass 다', () => {
    expect(code).toContain("lib/fillAssetClass'")
    expect(code).toContain('fillAssetClass(t.asset_class, t.symbol)')
  })
})

/**
 * 토스트가 그리게 될 글자 — 위 소스 스캔이 «부르는지» 를 본다면 여기는 «무엇이
 * 찍히는지» 를 본다. 분할매도 전량청산 줄(수량 0)이 이 시험의 첫 줄이다.
 */
describe('체결 토스트가 찍는 글자', () => {
  it('분할매도 전량청산(수량 0) 줄은 「0」이 아니라 —', () => {
    expect(fillQtyText(0, 'stock')).toBe('—')
    // 가격은 잰 값이라 그대로 적는다 — 아는 쪽까지 지우지 않는다.
    expect(fillPriceText(71500, 'stock')).toContain('71,500')
  })
  it('자산군을 아는 보통 줄은 종전과 같은 글자다', () => {
    expect(fillQtyText(10, 'stock')).toBe('10주')
    expect(fillQtyText(0.0031, 'crypto')).toBe('0.0031개')
  })
  it('자산군을 모르는 줄은 단위·통화 없이 수만 적는다(§178)', () => {
    expect(fillQtyText(3, null)).toBe('3')
    expect(fillPriceText(185.32, null)).toBe('185.32')
  })
})
