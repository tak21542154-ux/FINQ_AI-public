/**
 * 코인 호가 숫자가 **고객이 읽을 수 있는 값**인지 고정한다.
 *
 * 케이스는 전부 2026-08-28 업비트 공개 API 실측값이다(지어낸 숫자 없음).
 *   KRW-BTC 110,997,000 · 잔량 0.00004509 / 0.05672272 / 1.50406974
 *   KRW-BTT 0.000401 · 잔량 7,057,949,713.190511
 *   KRW-SHIB 0.0075 · KRW-BONK 0.00437 · KRW-XEC 0.00985 · KRW-TOSHI 0.182
 */
import { describe, expect, it } from 'vitest'
import { formatCoinPrice, formatCoinPriceIn, formatCoinQty, usdtPriceFractionDigits } from './coinPriceText'

describe('호가창이 가격을 뭉개지 않는다', () => {
  it('BTT 호가 세 단계가 서로 다른 값으로 보인다', () => {
    // 수정 전: 셋 다 '0.0004' — 어느 가격에 걸어야 하는지 읽을 수 없었다.
    const rows = [0.000401, 0.000402, 0.000403].map(formatCoinPrice)
    expect(rows).toEqual(['0.000401', '0.000402', '0.000403'])
    expect(new Set(rows).size).toBe(3)
  })

  it('매도 1호가와 매수 1호가가 같은 값으로 보이지 않는다', () => {
    expect(formatCoinPrice(0.000401)).not.toBe(formatCoinPrice(0.000399))
  })

  it('KRW 시세정보의 BTT 현재가가 0 이 아니다', () => {
    // 수정 전: maximumFractionDigits 0 → '0'. 현재가가 0원인 코인은 없다.
    expect(formatCoinPrice(0.000401)).toBe('0.000401')
  })

  it('원 단위 큰 코인은 소수점을 붙이지 않는다', () => {
    expect(formatCoinPrice(110997000)).toBe('110,997,000')
    expect(formatCoinPrice(4120000)).toBe('4,120,000')
  })

  it('구간마다 호가단위가 보이는 만큼만 찍는다', () => {
    expect(formatCoinPrice(0.0075)).toBe('0.0075')    // SHIB
    expect(formatCoinPrice(0.00437)).toBe('0.00437')  // BONK
    expect(formatCoinPrice(0.00985)).toBe('0.00985')  // XEC
    expect(formatCoinPrice(0.182)).toBe('0.182')      // TOSHI
    expect(formatCoinPrice(0.834)).toBe('0.834')      // IOST
  })

  it('값이 없으면 지어내지 않고 - 를 낸다', () => {
    expect(formatCoinPrice(null)).toBe('-')
    expect(formatCoinPrice(undefined)).toBe('-')
    expect(formatCoinPrice(Number.NaN)).toBe('-')
  })
})

describe('호가창이 걸려 있는 잔량을 없다고 말하지 않는다', () => {
  it('BTC 잔량 0.00004509 를 0 이라고 쓰지 않는다', () => {
    // 수정 전: '0'. 실제로는 약 5,000원어치가 그 가격에 걸려 있다(§178).
    expect(formatCoinQty(0.00004509)).toBe('0.00004509')
  })

  it('실측 잔량들이 유효숫자 4자리로 보인다', () => {
    expect(formatCoinQty(0.05672272)).toBe('0.05672')
    expect(formatCoinQty(1.50406974)).toBe('1.504')
    expect(formatCoinQty(0.00009007)).toBe('0.00009007')
  })

  it('BTT 억 단위 잔량에는 소수점을 붙이지 않는다', () => {
    // 수정 전: '7,057,949,713.1905' — 좁은 셀에서 폭만 먹고 잘렸다.
    expect(formatCoinQty(7057949713.190511)).toBe('7,057,949,713')
  })

  it('진짜 0 은 0 이라고 쓴다', () => {
    expect(formatCoinQty(0)).toBe('0')
  })

  it('8자리로도 0 이 되는 미세 잔량은 값을 지어내지 않는다', () => {
    expect(formatCoinQty(1e-9)).toBe('<0.00000001')
  })

  it('값이 없으면 - 를 낸다', () => {
    expect(formatCoinQty(null)).toBe('-')
    expect(formatCoinQty(Number.NaN)).toBe('-')
  })
})

/**
 * 글로벌(USDT) 마켓 가격 — KRW 호가단위 표를 그대로 걸면 **있는 자릿수를 버린다**.
 *
 * 케이스는 전부 2026-08-28 바이낸스 공개 API(`/api/v3/ticker/24hr`) 실측값이다.
 *   BTCUSDT 80,171.62 · ETHUSDT 2,507.29 · SOLUSDT 108.83 · XRPUSDT 1.4456
 *   DOGEUSDT 0.08865 · PEPEUSDT 0.00000386 · SHIBUSDT 0.00000541
 */
describe('USDT 가격이 KRW 호가단위 표에 뭉개지지 않는다', () => {
  it('수정 전 표기가 실제로 값을 지웠다는 것을 함께 못 박는다', () => {
    // KRW 표: a >= 1000 → 0자리, a >= 100 → 1자리
    expect(formatCoinPrice(80171.62)).toBe('80,172')
    expect(formatCoinPrice(108.83)).toBe('108.8')
    expect(formatCoinPrice(1.4456)).toBe('1.446')
  })

  it('통화가 USDT 면 받은 자릿수가 남는다', () => {
    expect(formatCoinPriceIn(80171.62, 'USDT')).toBe('80,171.62')
    expect(formatCoinPriceIn(2507.29, 'USDT')).toBe('2,507.29')
    expect(formatCoinPriceIn(108.83, 'USDT')).toBe('108.83')
    expect(formatCoinPriceIn(1.4456, 'USDT')).toBe('1.4456')
  })

  it('1 USDT 미만도 그대로 보인다', () => {
    expect(formatCoinPriceIn(0.08865, 'USDT')).toBe('0.08865')
    expect(formatCoinPriceIn(0.00000386, 'USDT')).toBe('0.00000386')
    expect(formatCoinPriceIn(0.00000541, 'USDT')).toBe('0.00000541')
  })

  it('★없는 자리를 채우지 않는다★ 딱 떨어지는 값에 .00 을 붙이지 않는다', () => {
    expect(formatCoinPriceIn(80250, 'USDT')).toBe('80,250')
    expect(formatCoinPriceIn(3, 'USDT')).toBe('3')
  })

  it('★KRW 경로는 한 글자도 안 바뀐다★ 예전 표기와 같다', () => {
    expect(formatCoinPriceIn(110997000, 'KRW')).toBe(formatCoinPrice(110997000))
    expect(formatCoinPriceIn(0.000401, 'KRW')).toBe('0.000401')
    expect(formatCoinPriceIn(0.0075, 'KRW')).toBe('0.0075')
  })

  it('값이 없으면 통화와 무관하게 - 를 낸다 — 0 이라고 쓰지 않는다', () => {
    expect(formatCoinPriceIn(null, 'USDT')).toBe('-')
    expect(formatCoinPriceIn(undefined, 'USDT')).toBe('-')
    expect(formatCoinPriceIn(Number.NaN, 'USDT')).toBe('-')
    expect(formatCoinPriceIn(null, 'KRW')).toBe('-')
  })

  it('자릿수는 유효숫자 6자리 · 최소 2 · 최대 8 이다', () => {
    expect(usdtPriceFractionDigits(80171.62)).toBe(2)
    expect(usdtPriceFractionDigits(108.83)).toBe(3)
    expect(usdtPriceFractionDigits(1.4456)).toBe(5)
    expect(usdtPriceFractionDigits(0.00000386)).toBe(8)
    expect(usdtPriceFractionDigits(0)).toBe(2)
  })
})
