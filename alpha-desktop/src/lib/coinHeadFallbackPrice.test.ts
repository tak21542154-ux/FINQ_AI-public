// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { coinHeadFallbackPrice, type CoinHeadPriceMemo } from './coinHeadFallbackPrice'
import { coinPctQty, COIN_PCT_NO_PRICE_NOTE } from './coinPctQty'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const BTC: CoinHeadPriceMemo = { code: 'KRW-BTC', price: 110_997_000, currency: 'KRW' }

describe('coinHeadFallbackPrice — 머리가 받은 값을 «그 종목·그 통화» 일 때만 낸다', () => {
  it('종목·통화가 맞으면 그 값을 그대로 낸다', () => {
    expect(coinHeadFallbackPrice(BTC, { code: 'KRW-BTC', quote: 'KRW' })).toBe(110_997_000)
  })

  it('앞뒤 공백은 종목이 달라진 것이 아니다', () => {
    expect(coinHeadFallbackPrice(BTC, { code: ' KRW-BTC ', quote: 'KRW' })).toBe(110_997_000)
  })

  it('자취가 없으면 0 — 호출부의 종전 판정을 그대로 통과시킨다', () => {
    expect(coinHeadFallbackPrice(null, { code: 'KRW-BTC', quote: 'KRW' })).toBe(0)
    expect(coinHeadFallbackPrice(undefined, { code: 'KRW-BTC', quote: 'KRW' })).toBe(0)
  })

  it('★다른 종목의 값은 안 쓴다★ — 종목을 바꾼 직후 이전 코인 가격이 기준이 되면 안 된다', () => {
    expect(coinHeadFallbackPrice(BTC, { code: 'KRW-ETH', quote: 'KRW' })).toBe(0)
  })

  it('종목을 안 골랐으면 0', () => {
    expect(coinHeadFallbackPrice(BTC, { code: null, quote: 'KRW' })).toBe(0)
    expect(coinHeadFallbackPrice(BTC, { code: '   ', quote: 'KRW' })).toBe(0)
  })

  it('★통화가 다르면 안 쓴다★ — 원화 잔고를 USDT 가격으로 나누면 수량이 통째로 틀린다', () => {
    const usdt: CoinHeadPriceMemo = { code: 'BTC/USDT', price: 78_500, currency: 'USDT' }
    expect(coinHeadFallbackPrice(usdt, { code: 'BTC/USDT', quote: 'KRW' })).toBe(0)
    expect(coinHeadFallbackPrice(BTC, { code: 'KRW-BTC', quote: 'USDT' })).toBe(0)
    // 맞는 짝은 통과한다.
    expect(coinHeadFallbackPrice(usdt, { code: 'BTC/USDT', quote: 'USDT' })).toBe(78_500)
  })

  it('통화 칸이 비어 있으면 0 — 모르는 통화로 나누지 않는다', () => {
    expect(coinHeadFallbackPrice(BTC, { code: 'KRW-BTC', quote: null })).toBe(0)
    expect(coinHeadFallbackPrice(BTC, { code: 'KRW-BTC', quote: '' })).toBe(0)
  })

  it('값이 0·음수·비수치면 0 — 시세가 아니다', () => {
    for (const price of [0, -1, NaN, Infinity]) {
      expect(coinHeadFallbackPrice({ ...BTC, price }, { code: 'KRW-BTC', quote: 'KRW' })).toBe(0)
    }
  })
})

describe('% 버튼이 같은 화면의 머리와 «같은 말»을 한다 — 이것이 이 파일의 존재 이유다', () => {
  const budget = 1_000_000

  it('종전(기준 없음): 머리가 110,997,000 을 그려도 「현재가를 아직 받지 못했습니다」였다', () => {
    const r = coinPctQty({ budget, pct: 50, price: 0, hasStock: true, quote: 'KRW' })
    expect(r.kind).toBe('notice')
    expect(r.kind === 'notice' && r.note).toBe(COIN_PCT_NO_PRICE_NOTE)
  })

  it('지금: 머리가 받은 값이 기준이 되어 수량이 나온다', () => {
    const price = coinHeadFallbackPrice(BTC, { code: 'KRW-BTC', quote: 'KRW' })
    const r = coinPctQty({ budget, pct: 50, price, hasStock: true, quote: 'KRW' })
    expect(r.kind).toBe('ok')
    // 수수료를 뺀 뒤 8자리 버림 — 계산은 `coinPctQty` 한 벌이 그대로 한다.
    expect(r.kind === 'ok' && Number(r.qty)).toBeGreaterThan(0)
    expect(r.kind === 'ok' && Number(r.qty)).toBeLessThan(budget * 0.5 / BTC.price)
  })

  it('★통화가 어긋난 회는 종전 그대로 사유를 낸다 — 틀린 수량을 만들지 않는다★', () => {
    const price = coinHeadFallbackPrice(BTC, { code: 'KRW-BTC', quote: 'USDT' })
    const r = coinPctQty({ budget, pct: 50, price, hasStock: true, quote: 'USDT' })
    expect(r.kind).toBe('notice')
    expect(r.kind === 'notice' && r.note).toBe(COIN_PCT_NO_PRICE_NOTE)
  })
})

/**
 * 배선을 소스로 못박는다.
 *
 * ★왜 소스를 읽나★ `CoinOrderPanel.tsx`·`StockInfoBar.tsx` 는 vitest 렌더 대상이
 * 아니다. 이 조각의 값어치는 순수 함수가 아니라 **머리가 받은 값이 실제로 그 두
 * 컨트롤의 기준으로 흘러가느냐** 라, 함수만 남고 배선이 조용히 빠지는 꼴을 잡으려면
 * 이 방법뿐이다. 못 재면 통과로 넘기지 않는다(§178) — 파일이 없으면 깨뜨린다.
 */
describe('배선 — 머리에서 주문 패널까지 실제로 이어져 있는가', () => {
  const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
  const PANEL = read('../components/trading/CoinOrderPanel.tsx')
  const BAR = read('../components/trading/StockInfoBar.tsx')

  it('종목 바가 받은 코인 시세를 스토어로 넘긴다', () => {
    expect(BAR).toContain('setCoinHeadPrice')
    expect(BAR).toMatch(/setCoinHeadPrice\(\{\s*code,\s*price:\s*coinHeadPriceValue,\s*currency:\s*coinHeadCurrency\s*\}\)/)
    // 못 받은 회에는 **지운다** — 낡은 기준이 남으면 안 된다.
    expect(BAR).toContain('setCoinHeadPrice(null)')
  })

  it('주문 패널의 [▲]/[▼] 와 [%] 가 그 값을 기준으로 쓴다', () => {
    // ★경로를 통째로 적지 않는다★ `scripts/check_all.py` 의 「import 누락」 훑개가
    // 이 문자열을 **이 파일의** import 로 읽어 깨진 경로라고 센다(§178 — 없는 결함).
    expect(PANEL).toContain("lib/coinHeadFallbackPrice'")
    expect(PANEL).toContain('coinHeadFallbackPrice(coinHeadPrice, { code: selectedStock?.code, quote })')
    // 두 자리 모두 — 종전 fallback 뒤에 이어 붙는다(주식 틱이 있으면 그쪽이 먼저다).
    expect(PANEL).toContain("const cur = parseFloat(current) || selectedStock?.price || fallbackPrice || 0")
    expect(PANEL).toContain("price: parseFloat(price) || selectedStock?.price || fallbackPrice || 0,")
  })

  it('★지정가 칸을 자동으로 채우지 않는다★ — 씨앗은 `selectedStock` 만 본다', () => {
    // `nextOrderPrice` 호출부에 기준가가 섞여 들어가면 고객이 치지도 않은 숫자가
    // 주문 폼에 미리 박힌다(`lib/coinHeadQuote.ts` 가 정한 결정).
    const seed = PANEL.match(/nextOrderPrice\([^)]*\)/)
    expect(seed).not.toBeNull()
    expect(seed![0]).not.toContain('fallbackPrice')
    expect(seed![0]).not.toContain('coinHeadPrice')
  })

  it('★스토어의 `selectedStock.price` 는 코인 시세로 덮지 않는다★', () => {
    // 덮으면 위 씨앗이 곧바로 도로 살아난다 — 같은 결정이 두 곳에서 지켜져야 한다.
    const calls = BAR.split('setSelectedStock(').slice(1).map((c) => c.slice(0, c.indexOf('})') + 2))
    // 못 재면 «통과» 로 넘기지 않는다(§178) — 호출부를 못 가르면 깨뜨린다.
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) expect(call).not.toContain('coinHead')
  })
})
