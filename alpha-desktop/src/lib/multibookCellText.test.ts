// 멀티호가 셀 표기 회귀 — 글로벌(USDT) 셀이 KRW 호가단위 표를 쓰던 것(조각 ㋵).
import { describe, it, expect } from 'vitest'
import { cellPriceText, cellQtyText, cellQtyTitle } from './multibookCellText'

describe('cellPriceText — 글로벌(USDT)', () => {
  it('BTC/USDT 무기한 호가 5단계가 서로 다른 값으로 남는다', () => {
    // KRW 표(`a>=1000 → 0자리`)를 걸면 셋 다 `80,251` 이었다.
    // (`maximumFractionDigits` 라 뒤따르는 0 은 붙지 않는다 — 갈리기만 하면 된다)
    expect(cellPriceText(80250.5, 'coin_global')).toBe('80,250.5')
    expect(cellPriceText(80250.6, 'coin_global')).toBe('80,250.6')
    expect(cellPriceText(80250.7, 'coin_global')).toBe('80,250.7')
  })

  it('소액 USDT 종목이 0 으로 죽지 않는다', () => {
    // KRW 표는 0.00000389 를 8자리로 살리지만 SOL 195.42 는 `195.4` 로 깎았다.
    expect(cellPriceText(0.00000389, 'coin_global')).toBe('0.00000389')
    expect(cellPriceText(195.42, 'coin_global')).toBe('195.42')
  })
})

describe('cellPriceText — 국내 코인(KRW)·주식', () => {
  it('업비트 KRW 는 호가단위 표를 그대로 쓴다', () => {
    expect(cellPriceText(110997000, 'coin_kr')).toBe('110,997,000')
    expect(cellPriceText(0.000401, 'coin_kr')).toBe('0.000401')
  })

  it('국내주식은 정수 원화', () => {
    expect(cellPriceText(71500, 'stock')).toBe('71,500')
  })

  it('값이 없으면 지어내지 않는다', () => {
    expect(cellPriceText(0, 'coin_global')).toBe('-')
    expect(cellPriceText(Number.NaN, 'coin_kr')).toBe('-')
  })
})

describe('cellQtyText', () => {
  it('코인 잔량은 크기에 맞춰 소수를 남긴다(시장과 무관)', () => {
    expect(cellQtyText(0.00004509, 'coin_kr')).toBe('0.00004509')
    expect(cellQtyText(0.00004509, 'coin_global')).toBe('0.00004509')
  })

  it('국내주식 잔량은 축약한 주식수 — 셀이 121px 라 9자가 잘렸다', () => {
    expect(cellQtyText(12345, 'stock')).toBe('1.2만')
    expect(cellQtyText(1_234_567, 'stock')).toBe('123만')
    expect(cellQtyText(9_999, 'stock')).toBe('9,999')   // 1만 미만은 원값 그대로
  })

  it('title 은 표시값과 갈라진다 — 축약이 버린 자릿수를 여기서 읽는다', () => {
    expect(cellQtyTitle(1_234_567, 'stock')).toBe('1,234,567')
    // 코인은 축약이 없어 둘이 같다
    expect(cellQtyTitle(0.00004509, 'coin_kr')).toBe(cellQtyText(0.00004509, 'coin_kr'))
  })
})
