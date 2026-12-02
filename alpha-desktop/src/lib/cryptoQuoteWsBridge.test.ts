/**
 * cryptoQuoteHub 의 국내(KR) WS 경로 — `/ws/coin` 이 1순위, REST 는 안전망
 * (2026-11-03, 토니 재지적 뒤 2단계: "진짜 거래소 WebSocket push 로 바꿔라").
 *
 * happy-dom 의 전역 `WebSocket` 은 `ws` 패키지로 실제 네트워크 접속을 시도하므로
 * (`node_modules/happy-dom/src/web-socket/WebSocket.ts`), 이 파일에서만
 * `__setCoinWsImplForTest` 로 가짜 생성자를 주입한다 — 기존 REST 전용 테스트
 * (`cryptoQuoteHub.test.ts`)는 주입이 없으므로 실제 접속을 전혀 시도하지 않는다
 * (모듈 내부 `resolveWsImpl` 가 테스트 환경(`import.meta.env.MODE==='test'`)에서
 * 기본값을 `null` 로 둔다).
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
    ticker: { symbol: 'WSBTC', name: '비트코인', price: 100, change24h: 1, volume24h: 777 },
  })),
  fetchGlobalTickerAcrossResult: vi.fn(async () => ({
    ok: true, hit: { ticker: { last: 100 }, exchange: 'okx', taker: null },
  })),
}))

import { fetchCryptoOrderbookResult, fetchCryptoTickerResult } from '../api/coinmarket'
import {
  subscribeKrOrderbook, subscribeKrTicker, CRYPTO_QUOTE_POLL_MS,
  __setCoinWsImplForTest, __resetKrCoinWsForTest,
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
  sentActions(): { action?: string; market?: string }[] {
    return this.sent.map((s) => JSON.parse(s))
  }
}

function lastSocket(): FakeWebSocket {
  const s = FakeWebSocket.instances[FakeWebSocket.instances.length - 1]
  expect(s).toBeTruthy()
  return s
}

describe('cryptoQuoteHub — 국내(KR) WS 가 1순위, REST 는 안전망', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeWebSocket.instances = []
    __setCoinWsImplForTest(FakeWebSocket as unknown as new (url: string) => WebSocket)
  })
  afterEach(() => {
    __setCoinWsImplForTest(undefined)
    __resetKrCoinWsForTest()
    vi.useRealTimers()
  })

  it('시세: 구독 즉시 REST 로 첫 값을 받고, WS 가 붙으면 subscribe 를 보낸다', async () => {
    const l1 = vi.fn()
    const unsub = subscribeKrTicker('WSBTC', 'upbit', l1)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchCryptoTickerResult).toHaveBeenCalledTimes(1)
    expect(l1).toHaveBeenCalledWith({ ok: true, ticker: { symbol: 'WSBTC', name: '비트코인', price: 100, change24h: 1, volume24h: 777 } })

    const ws = lastSocket()
    ws.open()
    const actions = ws.sentActions()
    expect(actions.some((a) => a.action === 'subscribe' && a.market === 'KRW-WSBTC')).toBe(true)

    unsub()
  })

  it('시세: WS coin_ticker 가 오면 price·change24h 만 갈아 끼우고 volume24h·name 은 REST 값을 유지한다', async () => {
    const l1 = vi.fn()
    const unsub = subscribeKrTicker('WSBTC2', 'upbit', l1)
    await vi.advanceTimersByTimeAsync(0) // REST 1회 성공 — getLast() 가 값을 쥐게 된다
    const ws = lastSocket()
    ws.open()

    ws.emit({
      type: 'coin_ticker', market: 'KRW-WSBTC2',
      price: 12345, change_rate: 0.0321, volume_24h: 999999, high: 1, low: 1, timestamp: Date.now(),
    })

    const lastCall = l1.mock.calls[l1.mock.calls.length - 1][0]
    expect(lastCall.ok).toBe(true)
    expect(lastCall.ticker.symbol).toBe('WSBTC')
    expect(lastCall.ticker.name).toBe('비트코인')
    expect(lastCall.ticker.price).toBe(12345)
    expect(lastCall.ticker.change24h).toBeCloseTo(3.21, 6)
    expect(lastCall.ticker.volume24h).toBe(777)
    unsub()
  })

  it('시세: WS 가 살아 있는 동안은 REST 폴링을 건너뛰고, WS 가 끊기면 REST 가 즉시 재가동된다', async () => {
    const calls0 = (fetchCryptoTickerResult as ReturnType<typeof vi.fn>).mock.calls.length
    const l1 = vi.fn()
    const unsub = subscribeKrTicker('WSBTC3', 'upbit', l1)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchCryptoTickerResult).toHaveBeenCalledTimes(calls0 + 1)

    const ws = lastSocket()
    ws.open()
    ws.emit({ type: 'coin_ticker', market: 'KRW-WSBTC3', price: 1, change_rate: 0, volume_24h: 0, high: 0, low: 0, timestamp: 0 })

    // WS 가 살아 있다 — 한 틱이 지나도 REST 호출은 늘지 않는다(중복 호출 방지).
    await vi.advanceTimersByTimeAsync(CRYPTO_QUOTE_POLL_MS)
    expect(fetchCryptoTickerResult).toHaveBeenCalledTimes(calls0 + 1)

    // WS 가 끊기면 REST 안전망이 즉시(다음 틱을 기다리지 않고) 재가동된다.
    ws.close()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchCryptoTickerResult).toHaveBeenCalledTimes(calls0 + 2)

    unsub()
  })

  it('호가: WS coin_orderbook 메시지를 KrOrderbookResult 모양(asks/bids, size→quantity)으로 바꾼다', async () => {
    const l1 = vi.fn()
    const unsub = subscribeKrOrderbook('WSETH', 'upbit', l1)
    await vi.advanceTimersByTimeAsync(0) // REST 1회

    const ws = lastSocket()
    ws.open()
    ws.emit({
      type: 'coin_orderbook', market: 'KRW-WSETH',
      asks: [{ price: 200, size: 2 }], bids: [{ price: 190, size: 3 }], timestamp: 1_700_000_000_000,
    })

    const lastCall = l1.mock.calls[l1.mock.calls.length - 1][0]
    expect(lastCall.ok).toBe(true)
    expect(lastCall.book.symbol).toBe('WSETH')
    expect(lastCall.book.asks).toEqual([{ price: 200, quantity: 2 }])
    expect(lastCall.book.bids).toEqual([{ price: 190, quantity: 3 }])
    unsub()
  })

  it('호가: WS 가 살아 있는 동안은 REST 폴링을 건너뛴다', async () => {
    const calls0 = (fetchCryptoOrderbookResult as ReturnType<typeof vi.fn>).mock.calls.length
    const l1 = vi.fn()
    const unsub = subscribeKrOrderbook('WSETH2', 'upbit', l1)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchCryptoOrderbookResult).toHaveBeenCalledTimes(calls0 + 1)

    const ws = lastSocket()
    ws.open()
    ws.emit({ type: 'coin_orderbook', market: 'KRW-WSETH2', asks: [], bids: [], timestamp: 0 })

    await vi.advanceTimersByTimeAsync(CRYPTO_QUOTE_POLL_MS)
    expect(fetchCryptoOrderbookResult).toHaveBeenCalledTimes(calls0 + 1)

    unsub()
  })

  it('마지막 구독자가 해지하면 WS 구독도 해지되고(unsubscribe 전송) 소켓도 닫힌다', async () => {
    const unsub = subscribeKrTicker('WSBTC4', 'upbit', vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    const ws = lastSocket()
    ws.open()

    unsub()
    const actions = ws.sentActions()
    expect(actions.some((a) => a.action === 'unsubscribe' && a.market === 'KRW-WSBTC4')).toBe(true)
    expect(ws.readyState).toBe(3) // close() 가 불렸다 — 남은 관심 market 이 0개였다.
  })
})
