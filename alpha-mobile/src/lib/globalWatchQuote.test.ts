// 관심종목 글로벌 현물·선물 줄 판정 (조각 ㉠-10)
import { describe, it, expect } from 'vitest'
import {
  globalWatchSymbol,
  acceptGlobalTicker,
  globalWatchRow,
  GLOBAL_WATCH_FAIL_NOTE,
  type GlobalTickerResp,
} from './globalWatchQuote'

const spotOk: GlobalTickerResp = {
  exchange: 'binance',
  source: 'public',
  market_type: 'spot',
  ticker: { last: 63000.5, percentage: 1.23, quoteVolume: 1_300_000_000 },
}
const perpOk: GlobalTickerResp = {
  exchange: 'okx',
  source: 'public',
  market_type: 'future',
  ticker: { last: 63010, percentage: -0.5, quoteVolume: 13_200_000_000 },
}

describe('globalWatchSymbol — 현물과 선물은 정확히 반대다', () => {
  it('현물에는 정산통화 꼬리를 붙이지 않는다', () => {
    expect(globalWatchSymbol('spot', 'BTC/USDT')).toBe('BTC/USDT')
    expect(globalWatchSymbol('spot', 'BTC/USDT:USDT')).toBe('BTC/USDT')
  })

  it('선물에는 붙인다 — 백엔드가 콜론 유무로 시장을 고른다', () => {
    expect(globalWatchSymbol('futures', 'BTC/USDT')).toBe('BTC/USDT:USDT')
    expect(globalWatchSymbol('futures', 'BTC/USDT:USDT')).toBe('BTC/USDT:USDT')
  })

  it('저장본이 다른 표기로 들어와도 현물 심볼로 되돌려 놓고 만든다', () => {
    expect(globalWatchSymbol('spot', 'BTCUSDT')).toBe('BTC/USDT')
    expect(globalWatchSymbol('futures', 'KRW-BTC')).toBe('BTC/USDT:USDT')
  })

  it('읽을 수 없는 코드는 심볼을 지어내지 않는다', () => {
    expect(globalWatchSymbol('spot', '')).toBeNull()
    expect(globalWatchSymbol('futures', '   ')).toBeNull()
  })
})

describe('acceptGlobalTicker — mock 과 다른 시장을 걸러 낸다', () => {
  it('실시세만 받아들인다', () => {
    expect(acceptGlobalTicker('spot', spotOk)).toBe(true)
    expect(acceptGlobalTicker('spot', { ...spotOk, source: 'mock' })).toBe(false)
    expect(acceptGlobalTicker('spot', { ...spotOk, source: undefined })).toBe(false)
  })

  it("현물은 서버가 '현물을 읽었다'고 밝힌 응답만 쓴다", () => {
    expect(acceptGlobalTicker('spot', { ...spotOk, market_type: 'future' })).toBe(false)
    expect(acceptGlobalTicker('spot', { ...spotOk, market_type: undefined })).toBe(false)
  })

  it('선물은 시세 탭과 같이 market_type 을 요구하지 않는다', () => {
    expect(acceptGlobalTicker('futures', perpOk)).toBe(true)
    expect(acceptGlobalTicker('futures', { ...perpOk, market_type: undefined })).toBe(true)
  })

  it('값이 없는 응답은 받아들이지 않는다', () => {
    expect(acceptGlobalTicker('spot', { ...spotOk, ticker: null })).toBe(false)
    expect(acceptGlobalTicker('spot', { ...spotOk, ticker: { last: null } })).toBe(false)
    expect(acceptGlobalTicker('spot', { ...spotOk, ticker: { last: NaN } })).toBe(false)
    expect(acceptGlobalTicker('spot', null)).toBe(false)
  })
})

describe('globalWatchRow — 그 숫자가 무슨 값인지 줄마다 적는다', () => {
  it('통화와 거래소를 밝힌다 — 이 칸에는 단위가 없다', () => {
    const r = globalWatchRow('spot', spotOk, 'binance')
    expect(r.price).toBe(63000.5)
    expect(r.changePct).toBe(1.23)
    expect(r.volume).toBe(1_300_000_000)
    expect(r.note).toBeUndefined()
    expect(r.sourceNote).toContain('USDT')
    expect(r.sourceNote).toContain('Binance')
    expect(r.sourceNote).toContain('거래대금 24h USDT')
  })

  it('값을 준 거래소를 그대로 적는다 — 라벨과 값이 갈리지 않게', () => {
    const r = globalWatchRow('futures', perpOk, 'binance')
    expect(r.sourceNote).toContain('OKX')
    expect(r.sourceNote).not.toContain('Binance')
  })

  it('등락률을 모르면 null 이다 — 0 으로 채우면 화면이 「보합」이라 말한다', () => {
    const r = globalWatchRow('spot', { ...spotOk, ticker: { last: 100, percentage: null, quoteVolume: 5 } })
    expect(r.price).toBe(100)
    expect(r.changePct).toBeNull()
  })

  it('거래대금을 모르면 null 이고 단서에도 적지 않는다', () => {
    const r = globalWatchRow('spot', { ...spotOk, ticker: { last: 100, percentage: 1, quoteVolume: 0 } })
    expect(r.volume).toBeNull()
    expect(r.sourceNote).not.toContain('거래대금')
  })

  it('받아들일 수 없는 응답은 값을 하나도 그리지 않는다', () => {
    for (const bad of [
      { ...spotOk, source: 'mock' },
      { ...spotOk, market_type: 'future' },
      { ...spotOk, ticker: { last: 0 } },
      { ...spotOk, ticker: { last: -1 } },
      null,
    ] as (GlobalTickerResp | null)[]) {
      const r = globalWatchRow('spot', bad)
      expect(r.price).toBeNull()
      expect(r.changePct).toBeNull()
      expect(r.volume).toBeNull()
      expect(r.note).toBe(GLOBAL_WATCH_FAIL_NOTE)
      expect(r.sourceNote).toBeUndefined()
    }
  })

  it('거래소를 모르면 거래소 이름을 지어내지 않는다', () => {
    const r = globalWatchRow('spot', { ...spotOk, exchange: null }, null)
    expect(r.sourceNote).toBe('USDT · 실시세 · 거래대금 24h USDT')
  })
})
