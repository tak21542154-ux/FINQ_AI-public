import { describe, it, expect } from 'vitest'
import { krCoinSymbol, coinHeadQuote, coinHeadQuoteFromCcxt, ccxtTradeValue24h } from './coinHeadQuote'

describe('krCoinSymbol — 확실한 KRW 마켓 코드만 통과시킨다', () => {
  it('업비트 마켓코드', () => {
    expect(krCoinSymbol('KRW-BTC')).toBe('BTC')
    expect(krCoinSymbol('krw-btt')).toBe('BTT')
  })
  it('슬래시·접미 표기', () => {
    expect(krCoinSymbol('BTC/KRW')).toBe('BTC')
    expect(krCoinSymbol('BTCKRW')).toBe('BTC')
  })
  it('KRX 6자리 코드는 코인이 아니다', () => {
    expect(krCoinSymbol('005930')).toBeNull()
  })
  it('해외주식 티커는 코인이 아니다', () => {
    expect(krCoinSymbol('AAPL')).toBeNull()
    expect(krCoinSymbol('TSLA')).toBeNull()
  })
  it('맨 심볼은 통과시키지 않는다 — 주식 티커와 구분되지 않는다', () => {
    expect(krCoinSymbol('BTC')).toBeNull()
  })
  it('USDT 계열(글로벌 코인)은 KRW 시세 대상이 아니다', () => {
    expect(krCoinSymbol('BTCUSDT')).toBeNull()
    expect(krCoinSymbol('BTC/USDT')).toBeNull()
  })
  it('빈 값', () => {
    expect(krCoinSymbol(null)).toBeNull()
    expect(krCoinSymbol('')).toBeNull()
    expect(krCoinSymbol('   ')).toBeNull()
    expect(krCoinSymbol('KRW-')).toBeNull()
  })
})

describe('coinHeadQuote — 받은 값만 낸다(§178)', () => {
  it('업비트 실측 모양(KRW-BTC)', () => {
    expect(coinHeadQuote({ price: 110997000, change24h: 1.23, volume24h: 385_000_000_000 })).toEqual({
      price: 110997000,
      changeRate: 1.23,
      tradeValue24h: 385_000_000_000,
      currency: 'KRW',
    })
  })
  it('가장 싼 코인도 숨기지 않는다 — BTT 0.000401', () => {
    expect(coinHeadQuote({ price: 0.000401, change24h: -2.5, volume24h: 0 })).toEqual({
      price: 0.000401,
      changeRate: -2.5,
      tradeValue24h: 0,
      currency: 'KRW',
    })
  })
  it('응답이 없으면 null — 빈 상태를 유지한다', () => {
    expect(coinHeadQuote(null)).toBeNull()
    expect(coinHeadQuote(undefined)).toBeNull()
  })
  it('가격 0·음수·비수치는 시세가 아니다', () => {
    expect(coinHeadQuote({ price: 0, change24h: 0, volume24h: 0 })).toBeNull()
    expect(coinHeadQuote({ price: -1 })).toBeNull()
    expect(coinHeadQuote({ price: NaN })).toBeNull()
    expect(coinHeadQuote({})).toBeNull()
  })
  it('등락률이 없으면 0% 라고 말하지 않는다', () => {
    expect(coinHeadQuote({ price: 100 })?.changeRate).toBeNull()
    expect(coinHeadQuote({ price: 100, change24h: NaN })?.changeRate).toBeNull()
  })
  it('등락률 0 은 실제 보합이므로 그대로 낸다', () => {
    expect(coinHeadQuote({ price: 100, change24h: 0 })?.changeRate).toBe(0)
  })
  it('거래대금이 없거나 음수면 모른다고 한다', () => {
    expect(coinHeadQuote({ price: 100 })?.tradeValue24h).toBeNull()
    expect(coinHeadQuote({ price: 100, volume24h: -5 })?.tradeValue24h).toBeNull()
  })
})

describe('coinHeadQuoteFromCcxt — 글로벌(USDT) 경로도 같은 잣대를 쓴다', () => {
  it('ccxt 필드 대응 — last·percentage·quoteVolume', () => {
    expect(coinHeadQuoteFromCcxt({ last: 82150.5, percentage: -1.4, quoteVolume: 1_250_000_000 })).toEqual({
      price: 82150.5,
      changeRate: -1.4,
      tradeValue24h: 1_250_000_000,
      currency: 'USDT',
    })
  })
  it('★통화가 KRW 로 새지 않는다★ — 이게 새면 USDT 값이 원화로 읽힌다', () => {
    expect(coinHeadQuoteFromCcxt({ last: 100 })?.currency).toBe('USDT')
    expect(coinHeadQuote({ price: 100 })?.currency).toBe('KRW')
  })
  it('거래대금이 없으면 baseVolume(수량)으로 대신하지 않는다', () => {
    // 수량을 거래대금 칸에 넣으면 단위가 다른 값을 같은 라벨로 말하게 된다(§178).
    expect(coinHeadQuoteFromCcxt({ last: 100, baseVolume: 42 } as never)?.tradeValue24h).toBeNull()
  })
  it('가격이 없거나 0 이면 null — 빈 상태를 유지한다', () => {
    expect(coinHeadQuoteFromCcxt(null)).toBeNull()
    expect(coinHeadQuoteFromCcxt(undefined)).toBeNull()
    expect(coinHeadQuoteFromCcxt({})).toBeNull()
    expect(coinHeadQuoteFromCcxt({ last: 0 })).toBeNull()
    expect(coinHeadQuoteFromCcxt({ last: NaN })).toBeNull()
  })
  it('등락률 0 은 그대로, 없으면 null', () => {
    expect(coinHeadQuoteFromCcxt({ last: 100, percentage: 0 })?.changeRate).toBe(0)
    expect(coinHeadQuoteFromCcxt({ last: 100 })?.changeRate).toBeNull()
  })
})

describe('ccxtTradeValue24h — 거래대금 칸에 수량을 넣지 않는다', () => {
  // ★실측(2026-08-28 KST, 백엔드 venv 의 ccxt 로 공개 API 직접 호출)★
  // okx 무기한 `BTC/USDT:USDT` 는 quoteVolume 이 **아예 오지 않고**
  // baseVolume 만 9,187,058.99(계약 수) 로 온다. 예전 시세정보 패널은 그때
  // 그 계약 수를 「24h 거래대금 (USDT)」로 찍었다 — 같은 화면 맨 위 종목 바가
  // `-` 를 그리는 동안이다.
  it('quoteVolume 이 있으면 그 값 그대로', () => {
    expect(ccxtTradeValue24h({ quoteVolume: 533_112_707.23 })).toBe(533_112_707.23)
  })
  it('★quoteVolume 이 없으면 null — baseVolume 으로 떨어지지 않는다★', () => {
    expect(ccxtTradeValue24h({ baseVolume: 9_187_058.99 } as never)).toBeNull()
    expect(ccxtTradeValue24h({ quoteVolume: null, baseVolume: 5_694_155_497_553 } as never)).toBeNull()
    expect(ccxtTradeValue24h({})).toBeNull()
  })
  it('0 은 사실이라 그대로, 음수·비수치는 모른다고 한다', () => {
    expect(ccxtTradeValue24h({ quoteVolume: 0 })).toBe(0)
    expect(ccxtTradeValue24h({ quoteVolume: -1 })).toBeNull()
    expect(ccxtTradeValue24h({ quoteVolume: NaN })).toBeNull()
  })
  it('티커 자체가 없으면 null', () => {
    expect(ccxtTradeValue24h(null)).toBeNull()
    expect(ccxtTradeValue24h(undefined)).toBeNull()
  })
  it('종목 바도 같은 문을 쓴다 — 두 화면이 갈리지 않는다', () => {
    expect(coinHeadQuoteFromCcxt({ last: 80_672.4, baseVolume: 9_187_058.99 } as never)?.tradeValue24h).toBeNull()
  })
})
