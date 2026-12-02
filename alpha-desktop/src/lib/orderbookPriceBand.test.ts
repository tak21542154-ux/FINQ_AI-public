import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  orderbookPriceBand,
  orderbookBandCurrency,
  PRICE_BAND_NO_PRICE_TEXT,
  PRICE_BAND_NO_PRICE_LABEL,
  PRICE_BAND_NO_PRICE_TITLE,
} from './orderbookPriceBand'
import { PRICE_BAND_LABEL, PRICE_BAND_LABEL_MARKET_CLOSED } from './stockPriceLabel'
import { formatCoinPrice } from './coinPriceText'

const STOCK_LABEL = { text: PRICE_BAND_LABEL, title: null }

describe('orderbookPriceBand — 주식 갈래는 한 글자도 안 바뀐다', () => {
  it('store 의 숫자와 `stockPriceLabel` 결과를 그대로 낸다', () => {
    const v = orderbookPriceBand({
      mode: 'stock',
      stockPrice: 128_500,
      stockLabel: { text: PRICE_BAND_LABEL_MARKET_CLOSED, title: '정규장이 끝났습니다' },
      coinMemo: null,
    })
    expect(v).toEqual({ price: 128_500, label: PRICE_BAND_LABEL_MARKET_CLOSED, title: '정규장이 끝났습니다' })
  })

  it('주식은 머리 시세 자취를 **쓰지 않는다** (코인 전용 칸이다)', () => {
    const v = orderbookPriceBand({
      mode: 'stock',
      stockPrice: 0,
      stockLabel: STOCK_LABEL,
      coinMemo: { code: '005930', price: 71_900, currency: 'KRW' },
      code: '005930',
    })
    expect(v.price).toBe(0)
  })
})

describe('orderbookPriceBand — 코인에서 「0」을 현재가로 적지 않는다(§178)', () => {
  it('자취가 없으면 숫자가 **없다** — 0 이 아니다', () => {
    const v = orderbookPriceBand({ mode: 'coin_kr', stockPrice: 0, stockLabel: STOCK_LABEL, coinMemo: null, code: 'KRW-BTC' })
    expect(v.price).toBeNull()
    expect(v.label).toBe(PRICE_BAND_NO_PRICE_LABEL)
    expect(v.title).toBe(PRICE_BAND_NO_PRICE_TITLE)
  })

  it('★고치기 전의 화면★ `formatCoinPrice(0)` 은 「0」이라 밴드가 거짓말을 했다', () => {
    expect(formatCoinPrice(0)).toBe('0')
    const v = orderbookPriceBand({ mode: 'coin_kr', stockPrice: 0, stockLabel: STOCK_LABEL, coinMemo: null, code: 'KRW-BTC' })
    expect(v.price === null ? PRICE_BAND_NO_PRICE_TEXT : formatCoinPrice(v.price)).toBe('—')
  })

  it('머리 시세가 같은 종목·같은 통화면 그 값을 쓴다 (새 요청 0건)', () => {
    const v = orderbookPriceBand({
      mode: 'coin_kr',
      stockPrice: 0,
      stockLabel: STOCK_LABEL,
      coinMemo: { code: 'KRW-BTC', price: 110_997_000, currency: 'KRW' },
      code: 'KRW-BTC',
    })
    expect(v).toEqual({ price: 110_997_000, label: PRICE_BAND_LABEL, title: null })
  })

  it('자취가 **다른 종목** 것이면 안 쓴다', () => {
    const v = orderbookPriceBand({
      mode: 'coin_kr',
      stockPrice: 0,
      stockLabel: STOCK_LABEL,
      coinMemo: { code: 'KRW-ETH', price: 4_120_000, currency: 'KRW' },
      code: 'KRW-BTC',
    })
    expect(v.price).toBeNull()
  })

  it('글로벌(USDT)은 KRW 자취를 안 쓴다 — 통화가 다르면 다른 수다', () => {
    const krw = { code: 'BTC/USDT', price: 110_997_000, currency: 'KRW' as const }
    expect(orderbookPriceBand({ mode: 'coin_global', stockPrice: 0, stockLabel: STOCK_LABEL, coinMemo: krw, code: 'BTC/USDT' }).price).toBeNull()
    const usdt = { code: 'BTC/USDT', price: 80_250.5, currency: 'USDT' as const }
    expect(orderbookPriceBand({ mode: 'coin_global', stockPrice: 0, stockLabel: STOCK_LABEL, coinMemo: usdt, code: 'BTC/USDT' }).price).toBe(80_250.5)
  })

  it('통화 짝은 밴드 표기 자릿수와 같은 기준이다', () => {
    expect(orderbookBandCurrency('coin_kr')).toBe('KRW')
    expect(orderbookBandCurrency('coin_global')).toBe('USDT')
    expect(orderbookBandCurrency('stock')).toBeNull()
  })
})

describe('배선 — 호가창이 실제로 이 한 벌을 부른다', () => {
  const wide = readFileSync(
    resolve(__dirname, '..', 'components', 'trading', 'OrderBook.tsx'), 'utf-8')

  it('밴드가 `orderbookPriceBand` 결과만 그린다 — 맨몸 `fmtPrice(price)` 가 0곳이다', () => {
    expect(wide).toContain('orderbookPriceBand({')
    expect(wide).not.toContain('{fmtPrice(price)}')
  })

  it('머리 시세 자취를 스토어에서 읽어 넘긴다 — 아무도 안 넘기면 이 갈래는 영영 안 뜬다', () => {
    expect(wide).toContain('s.coinHeadPrice')
    expect(wide).toContain('coinMemo:')
  })
})
