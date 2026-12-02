/**
 * cryptoQuoteHub 의 글로벌(USDT 선물·현물) WS 경로 — `/ws/futures` 가 1순위,
 * REST(`fetchGlobalOrderbookResult`·`fetchGlobalTickerAcrossResult`)는 안전망
 * (2026-11-03, 토니 지시 3단계 — 국내 다음으로 글로벌도 실제 거래소 WebSocket push 로).
 *
 * `cryptoQuoteWsBridge.test.ts`(국내 KR) 와 같은 패턴 — happy-dom 의 전역
 * `WebSocket` 은 실제 네트워크 접속을 시도하므로, 이 파일에서만
 * `__setGlobalWsImplForTest` 로 가짜 생성자를 주입한다.
 *
 * ★KR 과 다른 점★ `/ws/futures` 는 거래소를 클라이언트가 지정하지 않는다 —
 * 서버가 바이낸스→OKX 순으로 고르고 실제로 값을 준 거래소를 `exchange` 필드에
 * 싣는다. 그래서 subscribe 메시지엔 `exchange` 가 없고(symbol 하나만), 받는
 * `global_ticker`/`global_orderbook` 메시지엔 있다 — 그 필드를
 * `GlobalTickerAcrossResult.hit.exchange` 에 그대로 채우는지를 이 파일이 못박는다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../api/coinmarket', () => ({
  fetchCryptoOrderbookResult: vi.fn(async () => ({
    ok: true,
    book: { symbol: 'BTC', asks: [{ price: 100, quantity: 1 }], bids: [{ price: 99, quantity: 1 }], timestamp: '' },
  })),
  fetchGlobalOrderbookResult: vi.fn(async () => ({
    ok: true,
    book: { symbol: 'BTC/USDT', asks: [{ price: 100, quantity: 1 }], bids: [{ price: 99, quantity: 1 }], timestamp: '' },
  })),
  fetchCryptoTickerResult: vi.fn(async () => ({
    ok: true,
    ticker: { symbol: 'BTC', name: '비트코인', price: 100, change24h: 0, volume24h: 0 },
  })),
  fetchGlobalTickerAcrossResult: vi.fn(async () => ({
    ok: true, hit: { ticker: { last: 100 }, exchange: 'binance', taker: 0.0004 },
  })),
}))

import { fetchGlobalOrderbookResult, fetchGlobalTickerAcrossResult } from '../api/coinmarket'
import {
  subscribeGlobalOrderbook, subscribeGlobalTicker, CRYPTO_QUOTE_POLL_MS,
  __setGlobalWsImplForTest, __resetGlobalCoinWsForTest,
} from './cryptoQuoteHub'

// ── 가짜 WebSocket — 실제 소켓을 열지 않고 open/message/close 를 손으로 재현한다 ──
class FakeWebSocket {
  static instances: FakeWebSocket[] = []
  readyState = 0 // CONNECTING
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  sent: string[] = []
  constructor(public url: string) {
    FakeWebSocket.instances.push(this)
  }
  send(data: string): void { this.sent.push(data) }
  close(): void {
    if (this.readyState === 3) return
    this.readyState = 3
    this.onclose?.()
  }
  open(): void {
    this.readyState = 1
    this.onopen?.()
  }
  emit(msg: unknown): void {
    this.onmessage?.({ data: JSON.stringify(msg) })
  }
  sentActions(): { action?: string; symbol?: string }[] {
    return this.sent.map((s) => JSON.parse(s))
  }
}

function lastSocket(): FakeWebSocket {
  const s = FakeWebSocket.instances[FakeWebSocket.instances.length - 1]
  expect(s).toBeTruthy()
  return s
}

describe('cryptoQuoteHub — 글로벌(USDT) WS 가 1순위, REST 는 안전망', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeWebSocket.instances = []
    __setGlobalWsImplForTest(FakeWebSocket as unknown as new (url: string) => WebSocket)
  })
  afterEach(() => {
    __setGlobalWsImplForTest(undefined)
    __resetGlobalCoinWsForTest()
    vi.useRealTimers()
  })

  it('시세: 구독 즉시 REST 로 첫 값을 받고, WS 가 붙으면 exchange 없이 symbol 만으로 subscribe 를 보낸다', async () => {
    const l1 = vi.fn()
    const unsub = subscribeGlobalTicker('BTC/USDT:USDT', 'binance', l1)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchGlobalTickerAcrossResult).toHaveBeenCalledTimes(1)
    expect(l1).toHaveBeenCalledWith({ ok: true, hit: { ticker: { last: 100 }, exchange: 'binance', taker: 0.0004 } })

    const ws = lastSocket()
    expect(ws.url).toContain('/ws/futures')
    ws.open()
    const actions = ws.sentActions()
    const sub = actions.find((a) => a.action === 'subscribe' && a.symbol === 'BTC/USDT:USDT')
    expect(sub).toBeTruthy()
    expect(sub).not.toHaveProperty('exchange')

    unsub()
  })

  it('시세: WS global_ticker 가 오면 가격 필드를 갈아 끼우고 exchange 는 서버가 밝힌 값, taker 는 REST 값을 유지한다', async () => {
    const l1 = vi.fn()
    const unsub = subscribeGlobalTicker('BTC/USDT:USDT2', 'binance', l1)
    await vi.advanceTimersByTimeAsync(0) // REST 1회 성공 — getLast() 가 taker 를 쥐게 된다
    const ws = lastSocket()
    ws.open()

    ws.emit({
      type: 'global_ticker', symbol: 'BTC/USDT:USDT2', exchange: 'okx',
      last: 54321, bid: 54320, ask: 54322, high: 55000, low: 53000,
      percentage: -1.2, baseVolume: 10, quoteVolume: 500000, timestamp: 1_700_000_000_000,
    })

    const lastCall = l1.mock.calls[l1.mock.calls.length - 1][0]
    expect(lastCall.ok).toBe(true)
    // ★exchange 는 WS 가 밝힌 값★ 요청한 'binance' 가 아니라 서버가 실제로 쓴 'okx'.
    expect(lastCall.hit.exchange).toBe('okx')
    expect(lastCall.hit.ticker.last).toBe(54321)
    expect(lastCall.hit.ticker.bid).toBe(54320)
    expect(lastCall.hit.ticker.ask).toBe(54322)
    expect(lastCall.hit.ticker.high).toBe(55000)
    expect(lastCall.hit.ticker.low).toBe(53000)
    expect(lastCall.hit.ticker.percentage).toBe(-1.2)
    expect(lastCall.hit.ticker.baseVolume).toBe(10)
    expect(lastCall.hit.ticker.quoteVolume).toBe(500000)
    // ★taker 는 WS 로 안 온다★ 마지막 REST 값(0.0004)을 그대로 들고 간다.
    expect(lastCall.hit.taker).toBe(0.0004)
    unsub()
  })

  it('시세: WS 가 살아 있는 동안은 REST 폴링을 건너뛰고, WS 가 끊기면 REST 가 즉시 재가동된다', async () => {
    const calls0 = (fetchGlobalTickerAcrossResult as ReturnType<typeof vi.fn>).mock.calls.length
    const l1 = vi.fn()
    const unsub = subscribeGlobalTicker('BTC/USDT:USDT3', 'binance', l1)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchGlobalTickerAcrossResult).toHaveBeenCalledTimes(calls0 + 1)

    const ws = lastSocket()
    ws.open()
    ws.emit({
      type: 'global_ticker', symbol: 'BTC/USDT:USDT3', exchange: 'binance',
      last: 1, bid: 1, ask: 1, high: 1, low: 1, percentage: 0, baseVolume: 0, quoteVolume: 0, timestamp: 0,
    })

    // WS 가 살아 있다 — 한 틱이 지나도 REST 호출은 늘지 않는다(중복 호출 방지).
    await vi.advanceTimersByTimeAsync(CRYPTO_QUOTE_POLL_MS)
    expect(fetchGlobalTickerAcrossResult).toHaveBeenCalledTimes(calls0 + 1)

    // WS 가 끊기면 REST 안전망이 즉시(다음 틱을 기다리지 않고) 재가동된다.
    ws.close()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchGlobalTickerAcrossResult).toHaveBeenCalledTimes(calls0 + 2)

    unsub()
  })

  it('호가: WS global_orderbook 메시지를 GlobalOrderbookResult 모양(asks/bids, 이미 {price,quantity})으로 바꾼다', async () => {
    const l1 = vi.fn()
    const unsub = subscribeGlobalOrderbook('ETH/USDT:USDT', 'binance', l1)
    await vi.advanceTimersByTimeAsync(0) // REST 1회

    const ws = lastSocket()
    ws.open()
    ws.emit({
      type: 'global_orderbook', symbol: 'ETH/USDT:USDT', exchange: 'okx',
      asks: [{ price: 2000, quantity: 2 }], bids: [{ price: 1990, quantity: 3 }], timestamp: 1_700_000_000_000,
    })

    const lastCall = l1.mock.calls[l1.mock.calls.length - 1][0]
    expect(lastCall.ok).toBe(true)
    expect(lastCall.book.symbol).toBe('ETH/USDT:USDT')
    expect(lastCall.book.asks).toEqual([{ price: 2000, quantity: 2 }])
    expect(lastCall.book.bids).toEqual([{ price: 1990, quantity: 3 }])
    // ★'실제 거래소' 자리가 없다★ REST 쪽 GlobalOrderbookResult 도 그 칸이 없다 —
    // WS 응답이 밝힌 'okx' 를 book 에 지어내 싣지 않는다(파일 머리 주석 근거).
    expect(lastCall.book).not.toHaveProperty('exchange')
    unsub()
  })

  it('호가: WS 가 살아 있는 동안은 REST 폴링을 건너뛴다', async () => {
    const calls0 = (fetchGlobalOrderbookResult as ReturnType<typeof vi.fn>).mock.calls.length
    const l1 = vi.fn()
    const unsub = subscribeGlobalOrderbook('ETH/USDT:USDT2', 'binance', l1)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchGlobalOrderbookResult).toHaveBeenCalledTimes(calls0 + 1)

    const ws = lastSocket()
    ws.open()
    ws.emit({ type: 'global_orderbook', symbol: 'ETH/USDT:USDT2', exchange: 'binance', asks: [], bids: [], timestamp: 0 })

    await vi.advanceTimersByTimeAsync(CRYPTO_QUOTE_POLL_MS)
    expect(fetchGlobalOrderbookResult).toHaveBeenCalledTimes(calls0 + 1)

    unsub()
  })

  it('마지막 구독자가 해지하면 WS 구독도 해지되고(unsubscribe 전송) 소켓도 닫힌다', async () => {
    const unsub = subscribeGlobalTicker('BTC/USDT:USDT4', 'binance', vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    const ws = lastSocket()
    ws.open()

    unsub()
    const actions = ws.sentActions()
    expect(actions.some((a) => a.action === 'unsubscribe' && a.symbol === 'BTC/USDT:USDT4')).toBe(true)
    expect(ws.readyState).toBe(3) // close() 가 불렸다 — 남은 관심 symbol 이 0개였다.
  })

  it('같은 symbol 을 요청 거래소가 다른 두 그룹이 구독해도 밑단 WS 구독(symbol)은 하나다', async () => {
    const l1 = vi.fn()
    const l2 = vi.fn()
    // 요청 exchange 가 달라도(binance vs okx) hub 키는 (symbol,exchange) 라 두 그룹이지만,
    // GlobalCoinWsBridge.want 는 symbol 만 받으므로 같은 symbol 이면 밑단은 1개뿐이다.
    const unsub1 = subscribeGlobalTicker('SOL/USDT:USDT', 'binance', l1)
    await vi.advanceTimersByTimeAsync(0)
    const unsub2 = subscribeGlobalTicker('SOL/USDT:USDT', 'okx', l2)
    await vi.advanceTimersByTimeAsync(0)

    expect(FakeWebSocket.instances.length).toBe(1) // 소켓 자체가 전역 공유 하나뿐.
    const ws = lastSocket()
    ws.open()
    const subscribeCount = ws.sentActions().filter((a) => a.action === 'subscribe' && a.symbol === 'SOL/USDT:USDT').length
    expect(subscribeCount).toBeGreaterThanOrEqual(1)

    ws.emit({
      type: 'global_ticker', symbol: 'SOL/USDT:USDT', exchange: 'okx',
      last: 200, bid: 200, ask: 200, high: 200, low: 200, percentage: 0, baseVolume: 0, quoteVolume: 0, timestamp: 0,
    })
    // 두 그룹 다 같은 메시지를 받는다 — 서버가 symbol 당 거래소 하나를 고르는 전제와 같다.
    expect(l1.mock.calls[l1.mock.calls.length - 1][0].hit.exchange).toBe('okx')
    expect(l2.mock.calls[l2.mock.calls.length - 1][0].hit.exchange).toBe('okx')

    unsub1()
    unsub2()
  })
})
