/**
 * cryptoQuotePollerWiring.test.ts — 코인 호가·시세 폴링이 심볼당 공유 폴러
 * (`lib/cryptoQuoteHub.ts`) 하나로 묶여 있는지 소스 그렙으로 못박는다
 * (2026-11-02 토니 지시 — "코인 호가가 coinone 에서 429 를 받는다").
 *
 * 이 저장소 관례대로 — 배선이 실제로 있는지 소스 그렙으로 확인한다
 * (`paperFollowsInstance.test.ts`·`paperMirrorsMainBook.test.ts` 와 같은 스타일).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

function readSrc(relPath: string): string {
  return readFileSync(resolve(__dirname, relPath), 'utf-8')
}

const ORDER_BOOK = readSrc('../components/trading/OrderBook.tsx')
const MULTI_ORDER_BOOK = readSrc('../components/trading/MultiOrderbook.tsx')
const COIN_CHART_PANEL = readSrc('../components/trading/CoinChartPanel.tsx')
const STOCK_INFO_BAR = readSrc('../components/trading/StockInfoBar.tsx')
const FINANCE_PANEL = readSrc('../components/trading/FinancePanel.tsx')

describe('다섯 패널 모두 공유 폴러(cryptoQuoteHub/useCryptoQuote)를 쓴다', () => {
  it('OrderBook.tsx — useKrOrderbook/useGlobalOrderbook 로 코인 호가를 받는다', () => {
    expect(ORDER_BOOK).toContain("from '../../hooks/useCryptoQuote'")
    expect(ORDER_BOOK).toContain('useKrOrderbook(')
    expect(ORDER_BOOK).toContain('useGlobalOrderbook(')
  })

  it('MultiOrderbook.tsx — subscribeKrOrderbook/subscribeGlobalOrderbook 로 코인 셀을 구독한다', () => {
    expect(MULTI_ORDER_BOOK).toContain("from '../../lib/cryptoQuoteHub'")
    expect(MULTI_ORDER_BOOK).toContain('subscribeKrOrderbook(')
    expect(MULTI_ORDER_BOOK).toContain('subscribeGlobalOrderbook(')
  })

  it('CoinChartPanel.tsx — useGlobalTicker 로 실시세를 받는다', () => {
    expect(COIN_CHART_PANEL).toContain("from '../../hooks/useCryptoQuote'")
    expect(COIN_CHART_PANEL).toContain('useGlobalTicker(')
  })

  it('StockInfoBar.tsx — useKrTicker/useGlobalTicker 로 머리 시세를 받는다', () => {
    expect(STOCK_INFO_BAR).toContain("from '../../hooks/useCryptoQuote'")
    expect(STOCK_INFO_BAR).toContain('useKrTicker(')
    expect(STOCK_INFO_BAR).toContain('useGlobalTicker(')
  })

  it('FinancePanel.tsx — useKrTicker/useGlobalTicker 로 시세정보를 받는다', () => {
    expect(FINANCE_PANEL).toContain("from '../../hooks/useCryptoQuote'")
    expect(FINANCE_PANEL).toContain('useKrTicker(')
    expect(FINANCE_PANEL).toContain('useGlobalTicker(')
  })
})

describe('개별 setVisibleInterval/setInterval 로 코인 호가·시세를 직접 폴링하지 않는다', () => {
  // ★무엇을 못박는가★ 종전에는 다섯 패널이 각자 `setVisibleInterval(poll, 4000~10000)`
  // 을 돌려 `fetchCryptoOrderbookResult`·`fetchGlobalOrderbookResult`·
  // `fetchCryptoTickerResult`·`fetchGlobalTickerAcross(Result)` 를 직접 불렀다.
  // 이제 그 네 함수를 직접 부르는 자리는 `api/coinmarket.ts` 자신과 `lib/cryptoQuoteHub.ts`
  // 뿐이어야 한다 — 다섯 패널은 더 이상 이 이름들을 import 하지 않는다.
  // ★왜 import 문만 보는가★ 이 저장소는 과거에 고친 자리를 주석(백틱 인용)으로 남겨
  // 두는 관례가 있다 — 파일 전체 텍스트를 보면 "옛날에 fetchGlobalOrderbookResult 가
  // 없어서 문제였다" 같은 **역사 서술 주석**까지 걸려 오탐한다. 실제 import 구문만 본다.
  function coinmarketImportBlock(src: string): string {
    const idx = src.indexOf("from '../../api/coinmarket'")
    if (idx < 0) return ''
    const start = src.lastIndexOf('import', idx)
    return src.slice(start, idx)
  }
  const DIRECT_FETCHERS = [
    'fetchCryptoOrderbookResult', 'fetchCryptoOrderbook,',
    'fetchGlobalOrderbookResult', 'fetchGlobalOrderbook,',
    'fetchCryptoTickerResult', 'fetchCryptoTicker,',
  ]

  it('OrderBook.tsx — 코인 호가 직접 fetch 함수를 더는 import 하지 않는다', () => {
    const block = coinmarketImportBlock(ORDER_BOOK)
    expect(block).not.toBe('')
    for (const name of DIRECT_FETCHERS) expect(block).not.toContain(name)
  })

  it('MultiOrderbook.tsx — 코인 호가 직접 fetch 함수를 더는 import 하지 않는다', () => {
    const block = coinmarketImportBlock(MULTI_ORDER_BOOK)
    expect(block).not.toBe('')
    for (const name of DIRECT_FETCHERS) expect(block).not.toContain(name)
  })

  it('CoinChartPanel.tsx — fetchGlobalTickerAcross 를 더는 직접 부르지 않는다', () => {
    expect(COIN_CHART_PANEL).not.toContain('fetchGlobalTickerAcross(')
  })

  it('StockInfoBar.tsx — fetchCryptoTicker·fetchGlobalTickerAcross 를 더는 직접 부르지 않는다', () => {
    expect(STOCK_INFO_BAR).not.toContain('fetchCryptoTicker(')
    expect(STOCK_INFO_BAR).not.toContain('fetchGlobalTickerAcross(')
  })

  it('FinancePanel.tsx — fetchCryptoTickerResult·fetchGlobalTickerAcrossResult 를 더는 직접 부르지 않는다', () => {
    expect(FINANCE_PANEL).not.toContain('fetchCryptoTickerResult(')
    expect(FINANCE_PANEL).not.toContain('fetchGlobalTickerAcrossResult(')
  })

  it('MultiOrderbook.tsx — 코인 셀은 더 이상 자신의 pollAll 타이머로 fetch 되지 않는다(주식만 남는다)', () => {
    // 코인 셀 매퍼(cellQuoteFromKrOrderbook/cellQuoteFromGlobalOrderbook)는 fetch 를
    // 직접 하지 않고 허브가 넘겨준 결과를 셀 모양으로 바꾸기만 한다.
    expect(MULTI_ORDER_BOOK).toContain('function cellQuoteFromKrOrderbook(')
    expect(MULTI_ORDER_BOOK).toContain('function cellQuoteFromGlobalOrderbook(')
    // pollAll 은 주식 셀만 돈다.
    const idx = MULTI_ORDER_BOOK.indexOf('const pollAll = async () => {')
    expect(idx).toBeGreaterThan(-1)
    const pollAllBlock = MULTI_ORDER_BOOK.slice(idx, idx + 600)
    expect(pollAllBlock).toContain('fetchStockCellQuote(')
    expect(pollAllBlock).not.toContain('fetchCellQuote(')
  })
})
