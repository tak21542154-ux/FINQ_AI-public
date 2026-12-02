// 코인 호가·시세 폴링을 심볼당 폴러 하나로 묶는다 (2026-11-02, 토니 지시)
//
// ★왜 필요한가★ `OrderBook`·`MultiOrderbook`·`CoinChartPanel`·`StockInfoBar`·
// `FinancePanel` 다섯 패널이 각자 독립된 `setVisibleInterval` 로 같은 심볼의 코인
// 호가·시세를 따로따로 두드렸다. 호가창 + 멀티호가 + 차트 + 종목바 + 재무패널이
// 한 화면에 동시에 떠 있으면(이 저장소의 기본 화면이 그렇다) 같은 심볼에 대해
// 최소 3~5개의 독립 폴링 루프가 동시에 코인원/업비트 공개 API 를 두드린다 —
// 실측으로 코인 호가가 코인원에서 HTTP 429(레이트리밋)를 받는 1차 원인이다.
// 백엔드가 짧은 TTL 캐시 + 동시요청 coalescing 을 더해도(`crypto.py`), 프론트가
// 심볼당 요청을 컴포넌트 수만큼 내는 구조 자체는 그대로 남는다 — 그걸 줄이는 자리다.
//
// ★무엇을 하는가★ 같은 (family, symbol, exchange) 조합을 구독하는 컴포넌트가
// 몇 개든 실제 네트워크 호출은 1개 폴링 루프만 돈다. 구독자는 ref-count 로 센다 —
// 0→1 에서 인터벌을 켜고(+즉시 1회 조회), 1→0 에서 끈다. 저사양 PC 대응은
// `setVisibleInterval` 그대로 물려받는다(창이 가려지면 멈춘다).
//
// ★데이터 모양은 한 글자도 안 바꾼다★ 각 family 는 `api/coinmarket.ts` 가 이미
// 내는 Result 타입(`KrOrderbookResult`·`GlobalOrderbookResult`·`KrTickerResult`·
// `GlobalTickerAcrossResult`) 그대로를 구독자에게 돌려준다 — 실패 사유·갈래 판정은
// 전부 그 모듈이 쥐고 있고, 이 허브는 "몇 명이 구독하든 호출은 1번" 만 책임진다.
//
// ★쉬는 로직도 심볼당 하나로 합친다★ 기다려도 안 풀리는 사유(로그인 만료·옛
// 서버·시장 불일치)를 만나면 `ORDERBOOK_RETRY_PAUSE_MS` 만큼 다음 조회를 쉰다.
// 종전에는 컴포넌트마다 자기 `pausedUntil` 지역변수를 들고 있어, 같은 심볼인데
// 호가창은 쉬고 멀티호가는 계속 치는 식으로 어긋났다 — 이제 심볼당 쉬는 시각도
// 하나다. 재로그인 신호(`AUTH_TOKEN_CHANGED_EVENT`)가 오면 쉬던 것을 전부 풀고
// 즉시 한 번 친다 — 종전 각 컴포넌트가 따로 하던 일을 여기 한 곳에서 한다.
//
// ★§178★ 구독자가 늘어도 더 느려지지 않는다 — 네 폴링 종류(국내 호가 4초·글로벌
// 호가 4초·국내 시세 5초·글로벌 시세 5초) 중 가장 짧은 주기로 통일한다. 캐시
// 재사용은 그 주기(4초) 안에서만이고, 그 이상 오래된 값을 "방금 받은 것"처럼
// 내지 않는다(폴링 간격만큼의 지연은 종전에도 있었다 — 새로 생긴 지연이 아니다).
//
// ── 2026-11-03, 토니 재지적("인수인계서(ALPHA-LABEL)랑 다른 점이 뭐냐 — 왜 그대로
//    WebSocket push 로 안 했냐") 뒤 2단계: 국내(KR) 두 family(호가·시세)만 실제
//    거래소 WebSocket push(`alpha-backend /ws/coin`)로 바꾼다. ★범위★ 글로벌
//    (USDT) 두 family 는 이 조각에서 건드리지 않는다 — 여전히 REST 폴링이다.
//
// ── 같은 날 3단계: 글로벌(USDT 선물·현물) 두 family 도 같은 방식으로 바꾼다
//    (`alpha-backend /ws/futures`, 커밋 `13fe7e4`). ★KR 과 다른 점 하나★ 이
//    엔드포인트는 클라이언트가 거래소를 지정하지 않는다 — 서버가 바이낸스→OKX
//    순으로 알아서 고르고 실제로 값을 준 거래소를 응답의 `exchange` 필드에 싣는다.
//    그래서 `GlobalCoinWsBridge`(아래)의 ref-count·구독 키는 **symbol 하나뿐**이고
//    (KR 의 `want(market, exchange)` 와 달리 `want(symbol)`), 그 symbol 은 호출부가
//    이미 쓰는 ccxt 통일 심볼(`BTC/USDT`·`BTC/USDT:USDT`) 그대로다.
//    ★실제 거래소는 시세(ticker)에만 싣는다★ `GlobalTickerHit.exchange` 라는 자리가
//    이미 있어(REST `fetchGlobalTickerAcrossResult` 가 채우는 자리) WS 도 그 필드를
//    그대로 채운다. 호가(`GlobalOrderbookResult`)는 REST 응답도 '실제 거래소' 를
//    담을 자리가 애초에 없다(`fetchGlobalOrderbookResult` 가 `j.exchange` 를 읽어도
//    `book` 에 싣지 않는다) — WS 도 없는 자리를 새로 지어내지 않고 그대로 둔다(화면은
//    지금도 요청한 거래소 이름으로 호가를 적는다, `OrderBook.tsx`·`MultiOrderbook.tsx`
//    실측). ★시세의 `taker`(공시 테이커 요율)도 WS 로 안 온다★ `/ws/futures` 메시지엔
//    그 칸이 없다(REST 만 ccxt 마켓 표에서 같이 읽어 싣는다) — 마지막 REST 값을 그대로
//    들고 간다(모르면 `null`, KR ticker 의 `volume24h` 처리와 같은 원칙). 그 외
//    last·bid·ask·high·low·percentage·baseVolume·quoteVolume 은 REST `/api/futures/ticker`
//    와 **이미 같은 필드명**이라(백엔드 머리말 확인) `coinmarket.ts` 가 파싱하는 이름
//    그대로 옮기면 된다 — KR 처럼 단위를 맞추는 손질이 필요 없다.
//
// ★WS 가 1순위, REST 가 안전망★ (`hooks/useBackendWS.ts` 와 같은 원칙 — "브릿지
// 죽어도 네이버 폴링 유지"). `/ws/coin`·`/ws/futures` 연결을 각각 전역 공유하고,
// 거기에 여러 구독을 다중화해 싣는다(`KrCoinWsBridge`·`GlobalCoinWsBridge`). 어떤
// 심볼이든 WS 가 그 심볼의 값을 "방금" 줬으면(`liveTicker`/`liveOrderbook`) 그
// 심볼의 REST 폴링은 건너뛴다(`poll()` 맨 위 가드) — 중복 호출 방지, 이번 429 수정의
// 취지와 같다. WS 가 아직 안 붙었거나 끊긴 동안(재연결 대기)은 REST 가 평소처럼 돈다.
//
// ★시세(ticker)의 `volume24h` 는 WS 로 받지 않는다 — 단위가 다르다★ 백엔드
// `/api/crypto/ticker` 의 `volume24h` 는 **거래대금**(`acc_trade_price_24h`, KRW)
// 인데, `/ws/coin` 의 `coin_ticker.volume_24h` 는 **거래량**(`acc_trade_volume_24h`,
// 코인 수량)이다(`alpha-backend/app/ws/broker_hub.py` 실측). 그대로 매핑하면
// "24h 거래대금" 칸에 코인 개수가 찍혀 자릿수가 통째로 틀린다(§178 — 이 저장소가
// `lib/coinHeadQuote.ts` 의 `ccxtTradeValue24h` 에서 이미 같은 함정을 피해 뒀다).
// 그래서 WS ticker 는 **price·change24h 만** 갈아 끼우고, `symbol`·`name`·
// `volume24h` 는 마지막으로 성공한 REST 응답 값을 그대로 들고 간다 — REST 가 한
// 번도 성공한 적 없으면(그룹 생성 직후 그 찰나) WS 값을 아예 쓰지 않는다(모르는
// 값을 0 으로 지어내지 않는다). 호가(orderbook)는 양쪽 다 "코인 수량" 한 단위라
// 이 문제가 없다 — `size`→`quantity` 그대로 옮긴다.
//
// ★알려진 한계 — 같은 심볼을 서로 다른 거래소로 동시에 구독하면★ 백엔드
// `coin_hub.coin_subscriptions` 가 **market 이름만**으로 구독자를 묶는다(거래소
// 별도 키가 없다) — 그래서 이 프론트도 WS 쪽 ref-count 는 market 단위다. 지금
// 화면 구조(한 인스턴스의 거래소가 패널 전체에 전파됨)에서는 실제로 벌어지지
// 않지만, 혹시 벌어지면 둘째로 구독한 거래소 요청은 무시되고 첫째 거래소 값을
// 계속 받는다 — 틀린 거래소로 뒤섞이지는 않는다(백엔드 쪽 근본 수정은 범위 밖).

import { setVisibleInterval } from './visibleInterval'
import { AUTH_TOKEN_CHANGED_EVENT } from '../api/backend'
import { WS_BASE } from './config'
import {
  fetchCryptoOrderbookResult, fetchGlobalOrderbookResult,
  fetchCryptoTickerResult, fetchGlobalTickerAcrossResult,
  type KrOrderbookResult, type GlobalOrderbookResult,
  type KrTickerResult, type GlobalTickerAcrossResult,
} from '../api/coinmarket'
import { orderbookFailText } from './orderbookFailText'
import { coinQuoteFailText } from './coinQuoteFailText'
import { orderbookRetryPauseMs, orderbookPollPaused } from './orderbookPollPlan'

/** 네 가지 폴링 전부 이 주기 하나로 통일한다 — 기존 중 가장 짧았던 값(호가 4초)과 같다.
 *  공유한다고 느려지면 "약하다"는 고객 체감이 더 나빠진다(토니 지시 — 늘리지 않는다). */
export const CRYPTO_QUOTE_POLL_MS = 4_000

const KEY_SEP = '::'
function makeKey(symbol: string, exchange: string): string {
  return `${symbol}${KEY_SEP}${exchange}`
}
function splitKey(key: string): [string, string] {
  const i = key.indexOf(KEY_SEP)
  return i < 0 ? [key, ''] : [key.slice(0, i), key.slice(i + KEY_SEP.length)]
}

interface Group<T> {
  result: T | null
  listeners: Set<(result: T) => void>
  stop: (() => void) | null
  pausedUntil: number
  inFlight: boolean
  /** `live` 가 있는 family(국내 호가·국내 시세)에서만 쓴다 — WS 구독 해지. */
  liveUnsub: (() => void) | null
}

/**
 * REST 폴링을 대신할 실시간 소스(WS) 하나를 꽂는 자리. 국내(KR) 두 family 만 쓴다 —
 * 글로벌 두 family 는 이 인자를 안 넘기므로(`live === undefined`) 동작이 예전과
 * 한 글자도 다르지 않다.
 */
interface LiveHook<T> {
  /** 지금 이 (symbol, exchange) 에 대해 WS 가 "방금" 값을 주고 있는가 — true 면 `poll()` 이 REST 를 건너뛴다. */
  isLive(symbol: string, exchange: string): boolean
  /**
   * 그룹이 생기면(0→1 구독자) 한 번 불린다. `getLast` 로 이 그룹의 마지막 결과를
   * 읽을 수 있다(REST 가 한 번도 성공 못 했으면 `null`) — ticker 가 `volume24h`
   * 단위 문제를 피하려고 쓴다. `onMessage` 는 성공 결과를 그대로 통지한다(쉬는
   * 시간 0 — WS 로 온 값은 실패가 아니다). `onLiveLost` 는 WS 연결이 끊겨 이
   * 조합이 더는 "방금 값" 을 못 줄 때 불린다 — REST 안전망을 즉시 재가동한다.
   */
  subscribe(
    symbol: string,
    exchange: string,
    getLast: () => T | null,
    onMessage: (result: T) => void,
    onLiveLost: () => void,
  ): () => void
}

/**
 * family(국내 호가·글로벌 호가·국내 시세·글로벌 시세) 하나를 심볼당 폴러로 묶는 엔진.
 *
 * @param fetchOne  실제 네트워크 호출 — `(symbol, exchange) => Promise<T>`. 이 함수는
 *                  (symbol, exchange) 조합이 같으면 같은 호출이라고 믿고, 그 조합마다
 *                  **동시에 둘 이상 날리지 않는다**(`inFlight`).
 * @param pauseMsOf 이번 결과가 "기다려도 안 풀리는 사유" 면 다음 조회까지 쉴 ms. 0 이면
 *                  안 쉰다. 성공이면 언제나 0 이어야 한다.
 * @param live      WS 를 1순위로 꽂는 자리(국내 두 family 만). 생략하면 REST 전용 —
 *                  글로벌 두 family 는 생략해 예전 그대로다.
 */
function makeHub<T>(
  fetchOne: (symbol: string, exchange: string) => Promise<T>,
  pauseMsOf: (result: T, symbol: string, exchange: string) => number,
  live?: LiveHook<T>,
) {
  const groups = new Map<string, Group<T>>()

  function applyResult(g: Group<T>, res: T, pauseMs: number): void {
    g.result = res
    g.pausedUntil = pauseMs > 0 ? Date.now() + pauseMs : 0
    for (const listener of Array.from(g.listeners)) listener(res)
  }

  function poll(key: string): void {
    const g = groups.get(key)
    if (!g || g.inFlight) return
    if (orderbookPollPaused(g.pausedUntil, Date.now())) return
    const [symbol, exchange] = splitKey(key)
    // ★WS 가 살아서 값을 주고 있으면 REST 는 건너뛴다★ — 같은 심볼을 두 번 묻지
    // 않는다(이번 429 수정의 취지와 같다). `live` 가 없는 family(글로벌)는 항상
    // 통과한다 — 동작이 예전과 같다.
    if (live?.isLive(symbol, exchange)) return
    g.inFlight = true
    fetchOne(symbol, exchange).then((res) => {
      g.inFlight = false
      // 응답이 오는 사이 마지막 구독자가 해지해 그룹이 사라졌으면 — 조용히 버린다.
      if (groups.get(key) !== g) return
      applyResult(g, res, pauseMsOf(res, symbol, exchange))
    }).catch(() => { g.inFlight = false })
  }

  // 재로그인 신호가 오면 쉬던 심볼을 전부 풀고 즉시 한 번 친다 — 종전 각 컴포넌트가
  // `AUTH_TOKEN_CHANGED_EVENT` 를 따로 구독해 하던 일을 심볼당 한 번으로 합친다.
  function forceRefreshAll(): void {
    for (const [key, g] of groups) {
      g.pausedUntil = 0
      poll(key)
    }
  }
  window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, forceRefreshAll)

  function subscribe(symbol: string, exchange: string, listener: (result: T) => void): () => void {
    const key = makeKey(symbol, exchange)
    let g = groups.get(key)
    if (!g) {
      g = { result: null, listeners: new Set(), stop: null, pausedUntil: 0, inFlight: false, liveUnsub: null }
      groups.set(key, g)
    }
    const grp = g
    grp.listeners.add(listener)
    // 이미 도는 폴러에 합류했으면 마지막 값을 즉시 준다 — 새 네트워크 요청은 0건이다.
    // 몇 초 안의 캐시 재사용은 기존에도 폴링 간격만큼 있던 지연이다(§178, 새로 생긴 지연 아님).
    if (grp.result !== null) listener(grp.result)
    if (grp.listeners.size === 1) {
      poll(key)
      grp.stop = setVisibleInterval(() => poll(key), CRYPTO_QUOTE_POLL_MS)
      if (live) {
        grp.liveUnsub = live.subscribe(
          symbol, exchange,
          () => grp.result,
          (res) => applyResult(grp, res, 0),
          () => poll(key),
        )
      }
    }
    return () => {
      const cur = groups.get(key)
      if (!cur) return
      cur.listeners.delete(listener)
      if (cur.listeners.size === 0) {
        cur.stop?.()
        cur.liveUnsub?.()
        groups.delete(key)
      }
    }
  }

  return { subscribe }
}

// ── 국내 코인 WS 공유 연결 — alpha-backend `/ws/coin` 하나를 전역 공유 ───────────
//
// 계약(`alpha-backend/app/ws/broker_hub.py`):
//   클라이언트→서버 { action:'subscribe'|'unsubscribe'|'ping', market:'KRW-BTC', exchange? }
//   서버→클라이언트 { type:'coin_ticker'|'coin_orderbook', market, ... } | { type:'pong' }
//
// ★전역 공유 + 다중화★ `hooks/useBackendWS.ts` 가 `/ws/realtime` 에 쓰는 것과 같은
// 패턴 — 연결은 1개, 여러 (market,exchange) 구독을 그 위에 얹는다(ref-count).
// 끊기면 지수 백오프(1s→2s→…30s)로 재연결하고, 다시 붙으면 원하던 구독을 전부
// 다시 보낸다. 더 원하는 market 이 0개가 되면 연결 자체를 닫는다(안 쓰는 화면에서
// 소켓을 계속 들고 있지 않는다 — `setVisibleInterval` 의 철학과 같다).
interface CoinTickerMsg {
  market: string
  price: number
  change_rate: number
  volume_24h: number
  high: number
  low: number
  timestamp: number
}
interface CoinOrderbookMsg {
  market: string
  asks: { price: number; size: number }[]
  bids: { price: number; size: number }[]
  timestamp: number
}

type WsCtor = new (url: string) => WebSocket
const WS_OPEN = 1 // readyState 상수 — 스펙 값(CONNECTING0/OPEN1/CLOSING2/CLOSED3)은 모든 구현이 같다.

// ★테스트 전용 주입★ happy-dom 의 전역 `WebSocket` 은 `ws` 패키지로 **실제
// 네트워크 접속**을 시도한다(실측: `node_modules/happy-dom/src/web-socket/WebSocket.ts`).
// 이 경로를 실제로 테스트하려는 파일만 가짜 생성자를 주입해서 켠다 — 주입이
// 없으면(= 기존 REST 전용 테스트 전부) 테스트 환경에서는 애초에 연결을 시도하지
// 않는다(REST 폴백만 동작 — 이번 조각 전과 똑같다).
let wsImplOverride: WsCtor | null | undefined
export function __setCoinWsImplForTest(impl: WsCtor | null | undefined): void {
  wsImplOverride = impl
}
function resolveWsImpl(): WsCtor | null {
  if (wsImplOverride !== undefined) return wsImplOverride
  if (import.meta.env.MODE === 'test') return null
  return typeof WebSocket !== 'undefined' ? (WebSocket as unknown as WsCtor) : null
}

class KrCoinWsBridge {
  private ws: WebSocket | null = null
  private connectTimer: number | null = null
  private pingTimer: number | null = null
  private reconnectAttempt = 0
  // market(예: 'KRW-BTC') → 원하는 구독자 수 + 구독에 쓸 exchange(첫 요청 값을 유지).
  private wanted = new Map<string, { exchange: string; refCount: number }>()
  private tickerListeners = new Map<string, Set<(m: CoinTickerMsg) => void>>()
  private orderbookListeners = new Map<string, Set<(m: CoinOrderbookMsg) => void>>()
  // 이 market 에 대해 "방금" 값을 받은 적이 있는가 — 연결이 끊기면 전부 비운다.
  private liveTicker = new Set<string>()
  private liveOrderbook = new Set<string>()
  private liveLostListeners = new Set<() => void>()

  isTickerLive(market: string): boolean { return this.liveTicker.has(market) }
  isOrderbookLive(market: string): boolean { return this.liveOrderbook.has(market) }

  onTicker(market: string, cb: (m: CoinTickerMsg) => void): () => void {
    let set = this.tickerListeners.get(market)
    if (!set) { set = new Set(); this.tickerListeners.set(market, set) }
    set.add(cb)
    return () => {
      const s = this.tickerListeners.get(market)
      if (!s) return
      s.delete(cb)
      if (s.size === 0) this.tickerListeners.delete(market)
    }
  }

  onOrderbook(market: string, cb: (m: CoinOrderbookMsg) => void): () => void {
    let set = this.orderbookListeners.get(market)
    if (!set) { set = new Set(); this.orderbookListeners.set(market, set) }
    set.add(cb)
    return () => {
      const s = this.orderbookListeners.get(market)
      if (!s) return
      s.delete(cb)
      if (s.size === 0) this.orderbookListeners.delete(market)
    }
  }

  /** 연결이 끊겨 모든 market 이 "방금 값" 을 잃었을 때 불린다(REST 안전망 재가동용). */
  onLiveLost(cb: () => void): () => void {
    this.liveLostListeners.add(cb)
    return () => { this.liveLostListeners.delete(cb) }
  }

  /** 이 market 을 원한다고 알린다. 해지 함수를 돌려준다(ref-count). */
  want(market: string, exchange: string): () => void {
    let w = this.wanted.get(market)
    if (!w) {
      w = { exchange, refCount: 0 }
      this.wanted.set(market, w)
    }
    w.refCount += 1
    this.ensureConnected()
    this.sendSubscribe(market, w.exchange)
    let released = false
    return () => {
      if (released) return
      released = true
      const cur = this.wanted.get(market)
      if (!cur) return
      cur.refCount -= 1
      if (cur.refCount <= 0) {
        this.wanted.delete(market)
        this.liveTicker.delete(market)
        this.liveOrderbook.delete(market)
        this.sendUnsubscribe(market)
        if (this.wanted.size === 0) this.disconnect()
      }
    }
  }

  private sendSubscribe(market: string, exchange: string): void {
    if (!this.ws || this.ws.readyState !== WS_OPEN) return
    try { this.ws.send(JSON.stringify({ action: 'subscribe', market, exchange })) } catch { /* 다음 메시지에서 다시 시도 */ }
  }

  private sendUnsubscribe(market: string): void {
    if (!this.ws || this.ws.readyState !== WS_OPEN) return
    try { this.ws.send(JSON.stringify({ action: 'unsubscribe', market })) } catch { /* 연결이 이미 죽었으면 할 일 없음 */ }
  }

  private ensureConnected(): void {
    if (this.ws || this.connectTimer != null) return
    this.connect()
  }

  private connect(): void {
    const Impl = resolveWsImpl()
    if (!Impl) { this.scheduleReconnect(); return }
    let ws: WebSocket
    try {
      ws = new Impl(`${WS_BASE}/ws/coin`)
    } catch {
      this.scheduleReconnect()
      return
    }
    this.ws = ws
    ws.onopen = () => {
      this.reconnectAttempt = 0
      for (const [market, w] of this.wanted) this.sendSubscribe(market, w.exchange)
      // 30초 keepalive — `/ws/realtime`(useBackendWS)과 같은 주기.
      this.pingTimer = window.setInterval(() => {
        try { ws.send(JSON.stringify({ action: 'ping' })) } catch { /* onclose 가 뒤이어 정리한다 */ }
      }, 30_000)
    }
    ws.onmessage = (ev) => {
      let msg: { type?: string; market?: string } & Record<string, unknown>
      try { msg = JSON.parse(ev.data as string) } catch { return }
      if (typeof msg.market !== 'string') return
      if (msg.type === 'coin_ticker') {
        this.liveTicker.add(msg.market)
        const set = this.tickerListeners.get(msg.market)
        if (set) for (const cb of Array.from(set)) cb(msg as unknown as CoinTickerMsg)
      } else if (msg.type === 'coin_orderbook') {
        this.liveOrderbook.add(msg.market)
        const set = this.orderbookListeners.get(msg.market)
        if (set) for (const cb of Array.from(set)) cb(msg as unknown as CoinOrderbookMsg)
      }
    }
    ws.onclose = () => {
      if (this.pingTimer != null) { window.clearInterval(this.pingTimer); this.pingTimer = null }
      this.ws = null
      const hadLive = this.liveTicker.size > 0 || this.liveOrderbook.size > 0
      this.liveTicker.clear()
      this.liveOrderbook.clear()
      if (hadLive) for (const cb of Array.from(this.liveLostListeners)) cb()
      if (this.wanted.size > 0) this.scheduleReconnect()
    }
    ws.onerror = () => { try { ws.close() } catch { /* onclose 가 뒤이어 정리한다 */ } }
  }

  // 지수 백오프 — 1s, 2s, 4s, … 최대 30s(`useBackendWS.ts` 와 같은 식).
  private scheduleReconnect(): void {
    if (this.connectTimer != null) return
    if (this.wanted.size === 0) return
    const delay = Math.min(30_000, 1000 * 2 ** this.reconnectAttempt)
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 6)
    this.connectTimer = window.setTimeout(() => {
      this.connectTimer = null
      this.connect()
    }, delay)
  }

  private disconnect(): void {
    if (this.connectTimer != null) { window.clearTimeout(this.connectTimer); this.connectTimer = null }
    if (this.pingTimer != null) { window.clearInterval(this.pingTimer); this.pingTimer = null }
    this.reconnectAttempt = 0
    const ws = this.ws
    this.ws = null
    this.liveTicker.clear()
    this.liveOrderbook.clear()
    if (ws) { try { ws.close() } catch { /* 이미 죽은 연결 — 할 일 없음 */ } }
  }
}

let krCoinWs = new KrCoinWsBridge()

/** 테스트 전용 — 모듈 싱글턴을 새로 바꾼다(케이스 간 구독·연결 상태 오염 방지). */
export function __resetKrCoinWsForTest(): void {
  krCoinWs = new KrCoinWsBridge()
}

/** 프론트가 들고 있는 바(= 국내 거래소 공통 symbol, 'BTC' 처럼 접두사 없음)를 WS market 으로. */
function krMarketOf(symbol: string): string {
  return `KRW-${symbol.trim().toUpperCase().replace(/^KRW-/, '')}`
}

// ── 글로벌(USDT) 코인 WS 공유 연결 — alpha-backend `/ws/futures` 하나를 전역 공유 ──
//
// 계약(`alpha-backend/app/ws/global_futures_hub.py`):
//   클라이언트→서버 { action:'subscribe'|'unsubscribe'|'ping', symbol:'BTC/USDT:USDT' }
//   (exchange 는 클라이언트가 지정하지 않는다 — 서버가 바이낸스→OKX 순으로 고른다)
//   서버→클라이언트 { type:'global_ticker'|'global_orderbook', symbol, exchange, ... }
//     | { type:'subscribed'/'unsubscribed', symbol } | { type:'pong' } | { type:'error', message }
//
// ★`KrCoinWsBridge` 와 뼈대는 같다 — 독립된 두 번째 소켓★ `/ws/coin` 과 `/ws/futures`
// 는 다른 엔드포인트라 연결도 별개다. ref-count 단위만 다르다 — KR 은 (market,
// exchange) 쌍을 보내지만, 이 서버는 exchange 를 안 받는다(서버가 고른다). 그래서
// 여기 `wanted` 는 **symbol 하나**로만 묻는다 — 같은 symbol 을 요청 거래소가 다른
// 두 그룹(드문 경우, `globalOrderbookHub`/`globalTickerHub` 의 (symbol,exchange) 키가
// 다를 때)이 동시에 구독해도 밑단 WS 구독은 1개뿐이고, 받는 메시지(및 그 메시지가
// 밝히는 실제 거래소)도 두 그룹이 똑같이 받는다 — 서버가 심볼당 거래소를 하나로
// 고르는 것과 같은 전제다.
interface GlobalTickerMsg {
  symbol: string
  exchange: string
  last: number | null
  bid: number | null
  ask: number | null
  high: number | null
  low: number | null
  percentage: number | null
  baseVolume: number | null
  quoteVolume: number | null
  timestamp: number | null
}
interface GlobalOrderbookMsg {
  symbol: string
  exchange: string
  asks: { price: number; quantity: number }[]
  bids: { price: number; quantity: number }[]
  timestamp: number | null
}

// ★테스트 전용 주입 — KR 과 같은 이유, 별개 변수★ 두 소켓을 한 테스트가 동시에
// 켤 수도 있어(드묾) override 를 공유하면 한쪽만 끄려다 둘 다 꺼진다. 분리해 둔다.
let globalWsImplOverride: WsCtor | null | undefined
export function __setGlobalWsImplForTest(impl: WsCtor | null | undefined): void {
  globalWsImplOverride = impl
}
function resolveGlobalWsImpl(): WsCtor | null {
  if (globalWsImplOverride !== undefined) return globalWsImplOverride
  if (import.meta.env.MODE === 'test') return null
  return typeof WebSocket !== 'undefined' ? (WebSocket as unknown as WsCtor) : null
}

class GlobalCoinWsBridge {
  private ws: WebSocket | null = null
  private connectTimer: number | null = null
  private pingTimer: number | null = null
  private reconnectAttempt = 0
  // symbol(ccxt 통일 형식, 예: 'BTC/USDT:USDT') → 원하는 구독자 수. 거래소는 서버가
  // 고르므로 여기엔 없다(KR 의 `{exchange, refCount}` 와 다른 점).
  private wanted = new Map<string, number>()
  private tickerListeners = new Map<string, Set<(m: GlobalTickerMsg) => void>>()
  private orderbookListeners = new Map<string, Set<(m: GlobalOrderbookMsg) => void>>()
  // 이 symbol 에 대해 "방금" 값을 받은 적이 있는가 — 연결이 끊기면 전부 비운다.
  private liveTicker = new Set<string>()
  private liveOrderbook = new Set<string>()
  private liveLostListeners = new Set<() => void>()

  isTickerLive(symbol: string): boolean { return this.liveTicker.has(symbol) }
  isOrderbookLive(symbol: string): boolean { return this.liveOrderbook.has(symbol) }

  onTicker(symbol: string, cb: (m: GlobalTickerMsg) => void): () => void {
    let set = this.tickerListeners.get(symbol)
    if (!set) { set = new Set(); this.tickerListeners.set(symbol, set) }
    set.add(cb)
    return () => {
      const s = this.tickerListeners.get(symbol)
      if (!s) return
      s.delete(cb)
      if (s.size === 0) this.tickerListeners.delete(symbol)
    }
  }

  onOrderbook(symbol: string, cb: (m: GlobalOrderbookMsg) => void): () => void {
    let set = this.orderbookListeners.get(symbol)
    if (!set) { set = new Set(); this.orderbookListeners.set(symbol, set) }
    set.add(cb)
    return () => {
      const s = this.orderbookListeners.get(symbol)
      if (!s) return
      s.delete(cb)
      if (s.size === 0) this.orderbookListeners.delete(symbol)
    }
  }

  /** 연결이 끊겨 모든 symbol 이 "방금 값" 을 잃었을 때 불린다(REST 안전망 재가동용). */
  onLiveLost(cb: () => void): () => void {
    this.liveLostListeners.add(cb)
    return () => { this.liveLostListeners.delete(cb) }
  }

  /** 이 symbol 을 원한다고 알린다(거래소는 서버가 고른다). 해지 함수를 돌려준다(ref-count). */
  want(symbol: string): () => void {
    this.wanted.set(symbol, (this.wanted.get(symbol) ?? 0) + 1)
    this.ensureConnected()
    this.sendSubscribe(symbol)
    let released = false
    return () => {
      if (released) return
      released = true
      const n = this.wanted.get(symbol)
      if (n == null) return
      if (n <= 1) {
        this.wanted.delete(symbol)
        this.liveTicker.delete(symbol)
        this.liveOrderbook.delete(symbol)
        this.sendUnsubscribe(symbol)
        if (this.wanted.size === 0) this.disconnect()
      } else {
        this.wanted.set(symbol, n - 1)
      }
    }
  }

  private sendSubscribe(symbol: string): void {
    if (!this.ws || this.ws.readyState !== WS_OPEN) return
    try { this.ws.send(JSON.stringify({ action: 'subscribe', symbol })) } catch { /* 다음 메시지에서 다시 시도 */ }
  }

  private sendUnsubscribe(symbol: string): void {
    if (!this.ws || this.ws.readyState !== WS_OPEN) return
    try { this.ws.send(JSON.stringify({ action: 'unsubscribe', symbol })) } catch { /* 연결이 이미 죽었으면 할 일 없음 */ }
  }

  private ensureConnected(): void {
    if (this.ws || this.connectTimer != null) return
    this.connect()
  }

  private connect(): void {
    const Impl = resolveGlobalWsImpl()
    if (!Impl) { this.scheduleReconnect(); return }
    let ws: WebSocket
    try {
      ws = new Impl(`${WS_BASE}/ws/futures`)
    } catch {
      this.scheduleReconnect()
      return
    }
    this.ws = ws
    ws.onopen = () => {
      this.reconnectAttempt = 0
      for (const symbol of this.wanted.keys()) this.sendSubscribe(symbol)
      // 30초 keepalive — KR 과 같은 주기.
      this.pingTimer = window.setInterval(() => {
        try { ws.send(JSON.stringify({ action: 'ping' })) } catch { /* onclose 가 뒤이어 정리한다 */ }
      }, 30_000)
    }
    ws.onmessage = (ev) => {
      let msg: { type?: string; symbol?: string } & Record<string, unknown>
      try { msg = JSON.parse(ev.data as string) } catch { return }
      if (typeof msg.symbol !== 'string') return
      if (msg.type === 'global_ticker') {
        this.liveTicker.add(msg.symbol)
        const set = this.tickerListeners.get(msg.symbol)
        if (set) for (const cb of Array.from(set)) cb(msg as unknown as GlobalTickerMsg)
      } else if (msg.type === 'global_orderbook') {
        this.liveOrderbook.add(msg.symbol)
        const set = this.orderbookListeners.get(msg.symbol)
        if (set) for (const cb of Array.from(set)) cb(msg as unknown as GlobalOrderbookMsg)
      }
    }
    ws.onclose = () => {
      if (this.pingTimer != null) { window.clearInterval(this.pingTimer); this.pingTimer = null }
      this.ws = null
      const hadLive = this.liveTicker.size > 0 || this.liveOrderbook.size > 0
      this.liveTicker.clear()
      this.liveOrderbook.clear()
      if (hadLive) for (const cb of Array.from(this.liveLostListeners)) cb()
      if (this.wanted.size > 0) this.scheduleReconnect()
    }
    ws.onerror = () => { try { ws.close() } catch { /* onclose 가 뒤이어 정리한다 */ } }
  }

  // 지수 백오프 — 1s, 2s, 4s, … 최대 30s(KR 과 같은 식).
  private scheduleReconnect(): void {
    if (this.connectTimer != null) return
    if (this.wanted.size === 0) return
    const delay = Math.min(30_000, 1000 * 2 ** this.reconnectAttempt)
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 6)
    this.connectTimer = window.setTimeout(() => {
      this.connectTimer = null
      this.connect()
    }, delay)
  }

  private disconnect(): void {
    if (this.connectTimer != null) { window.clearTimeout(this.connectTimer); this.connectTimer = null }
    if (this.pingTimer != null) { window.clearInterval(this.pingTimer); this.pingTimer = null }
    this.reconnectAttempt = 0
    const ws = this.ws
    this.ws = null
    this.liveTicker.clear()
    this.liveOrderbook.clear()
    if (ws) { try { ws.close() } catch { /* 이미 죽은 연결 — 할 일 없음 */ } }
  }
}

let globalCoinWs = new GlobalCoinWsBridge()

/** 테스트 전용 — 모듈 싱글턴을 새로 바꾼다(케이스 간 구독·연결 상태 오염 방지). */
export function __resetGlobalCoinWsForTest(): void {
  globalCoinWs = new GlobalCoinWsBridge()
}

// ── 국내(KRW) 코인 호가 — 업비트/빗썸/코인원 공통 ──────────────────────────────
const krOrderbookHub = makeHub<KrOrderbookResult>(
  (symbol, exchange) => fetchCryptoOrderbookResult(symbol, exchange),
  (res, symbol, exchange) => (res.ok ? 0 : orderbookRetryPauseMs(orderbookFailText(res, symbol, exchange))),
  {
    isLive: (symbol) => krCoinWs.isOrderbookLive(krMarketOf(symbol)),
    subscribe: (symbol, exchange, _getLast, onMessage, onLiveLost) => {
      const market = krMarketOf(symbol)
      const releaseWant = krCoinWs.want(market, exchange)
      const offMsg = krCoinWs.onOrderbook(market, (m) => {
        // 호가 수량은 REST·WS 양쪽 다 "코인 수량" 한 단위다 — 단위 불일치 없음.
        onMessage({
          ok: true,
          book: {
            symbol: symbol.trim().toUpperCase(),
            asks: m.asks.map((a) => ({ price: a.price, quantity: a.size })),
            bids: m.bids.map((b) => ({ price: b.price, quantity: b.size })),
            timestamp: new Date(m.timestamp || Date.now()).toISOString(),
          },
        })
      })
      const offLost = krCoinWs.onLiveLost(onLiveLost)
      return () => { releaseWant(); offMsg(); offLost() }
    },
  },
)

/** 국내(KRW) 코인 호가를 구독한다. 구독자가 몇 명이든 (symbol, exchange) 조합당 폴러는 1개다. */
export function subscribeKrOrderbook(
  symbol: string, exchange: string, listener: (result: KrOrderbookResult) => void,
): () => void {
  return krOrderbookHub.subscribe(symbol, exchange, listener)
}

// ── 글로벌(USDT) 코인 호가 — 현물/무기한 공통, `/ws/futures` 가 1순위 ────────────
const globalOrderbookHub = makeHub<GlobalOrderbookResult>(
  (symbol, exchange) => fetchGlobalOrderbookResult(symbol, exchange),
  (res, symbol, exchange) => (res.ok ? 0 : orderbookRetryPauseMs(orderbookFailText(res, symbol, exchange))),
  {
    // ★`exchange` 인자는 쓰지 않는다★ `/ws/futures` 는 거래소를 안 받는다(서버가
    // 바이낸스→OKX 순으로 고른다) — `GlobalCoinWsBridge` 의 ref-count 는 symbol 단위다.
    isLive: (symbol) => globalCoinWs.isOrderbookLive(symbol),
    subscribe: (symbol, _exchange, _getLast, onMessage, onLiveLost) => {
      const releaseWant = globalCoinWs.want(symbol)
      const offMsg = globalCoinWs.onOrderbook(symbol, (m) => {
        // ★`GlobalOrderbookResult` 에는 '실제 거래소' 를 담을 자리가 없다★ REST
        // 쪽(`fetchGlobalOrderbookResult`)도 응답의 `exchange` 를 읽고 나서 `book`
        // 에는 싣지 않는다(파일 머리 주석 근거) — 여기서도 없는 필드를 새로 지어
        // 내지 않는다. asks/bids(둘 다 이미 {price,quantity})·timestamp 만 옮긴다.
        onMessage({
          ok: true,
          book: {
            symbol: m.symbol,
            asks: m.asks.map((a) => ({ price: a.price, quantity: a.quantity })),
            bids: m.bids.map((b) => ({ price: b.price, quantity: b.quantity })),
            timestamp: new Date(m.timestamp || Date.now()).toISOString(),
          },
        })
      })
      const offLost = globalCoinWs.onLiveLost(onLiveLost)
      return () => { releaseWant(); offMsg(); offLost() }
    },
  },
)

/** 글로벌(USDT) 코인 호가를 구독한다. `symbol` 은 ccxt 통일 형식(현물 `BTC/USDT`·무기한 `BTC/USDT:USDT`). */
export function subscribeGlobalOrderbook(
  symbol: string, exchange: string, listener: (result: GlobalOrderbookResult) => void,
): () => void {
  return globalOrderbookHub.subscribe(symbol, exchange, listener)
}

// ── 국내(KRW) 코인 시세 ────────────────────────────────────────────────────────
const krTickerHub = makeHub<KrTickerResult>(
  (symbol, exchange) => fetchCryptoTickerResult(symbol, exchange),
  (res, _symbol, exchange) => (res.ok ? 0 : orderbookRetryPauseMs(coinQuoteFailText(res, exchange))),
  {
    isLive: (symbol) => krCoinWs.isTickerLive(krMarketOf(symbol)),
    subscribe: (symbol, exchange, getLast, onMessage, onLiveLost) => {
      const market = krMarketOf(symbol)
      const releaseWant = krCoinWs.want(market, exchange)
      const offMsg = krCoinWs.onTicker(market, (m) => {
        // ★`volume24h` 는 WS 로 안 받는다★ — 파일 머리 주석 근거(단위가 다르다).
        // REST 가 한 번도 성공 못 했으면(그룹 생성 직후) 그 값을 모르니 WS 도 쓰지
        // 않는다 — 모르는 값을 0 으로 지어내지 않는다(§178).
        const last = getLast()
        if (!last || !last.ok) return
        onMessage({
          ok: true,
          ticker: {
            ...last.ticker,
            price: m.price,
            change24h: m.change_rate * 100, // WS 는 비율(fraction) · REST 는 % — 단위를 맞춘다.
          },
        })
      })
      const offLost = krCoinWs.onLiveLost(onLiveLost)
      return () => { releaseWant(); offMsg(); offLost() }
    },
  },
)

/** 국내(KRW) 코인 시세를 구독한다. */
export function subscribeKrTicker(
  symbol: string, exchange: string, listener: (result: KrTickerResult) => void,
): () => void {
  return krTickerHub.subscribe(symbol, exchange, listener)
}

// ── 글로벌(USDT) 코인 시세 — `/ws/futures` 가 1순위, 실패하면 fetchGlobalTickerAcrossResult(거래소 순회) 안전망 ──
const globalTickerHub = makeHub<GlobalTickerAcrossResult>(
  (symbol, exchange) => fetchGlobalTickerAcrossResult(symbol, exchange),
  (res) => (res.ok ? 0 : orderbookRetryPauseMs(coinQuoteFailText(res.fail, res.exchange))),
  {
    isLive: (symbol) => globalCoinWs.isTickerLive(symbol),
    subscribe: (symbol, _exchange, getLast, onMessage, onLiveLost) => {
      const releaseWant = globalCoinWs.want(symbol)
      const offMsg = globalCoinWs.onTicker(symbol, (m) => {
        // ★`taker`(공시 테이커 요율)는 WS 로 안 온다★ `/ws/futures` 메시지엔 그 칸이
        // 없다(REST 만 `/api/futures/ticker` 가 ccxt 마켓 표에서 같이 읽어 싣는다,
        // `GlobalTickerHit.taker` 머리말). 마지막으로 성공한 REST 값을 그대로 들고
        // 간다 — 모르면서 지어내지 않는다(§178, KR ticker 의 `volume24h` 처리와
        // 같은 원칙). REST 가 한 번도 성공 못 했으면 `null` 이다(모르는 값).
        // ★나머지 필드는 REST 와 이름이 이미 같다★ `last`·`bid`·`ask`·`high`·`low`·
        // `percentage`·`baseVolume`·`quoteVolume` 은 백엔드가 ccxt 통일 ticker dict
        // 를 가공 없이 그대로 보낸다 — KR 처럼 단위를 맞추는 손질이 필요 없다.
        const last = getLast()
        const taker = last && last.ok ? last.hit.taker : null
        onMessage({
          ok: true,
          hit: {
            exchange: m.exchange,
            taker,
            ticker: {
              symbol: m.symbol,
              last: m.last ?? undefined,
              bid: m.bid ?? undefined,
              ask: m.ask ?? undefined,
              high: m.high ?? undefined,
              low: m.low ?? undefined,
              percentage: m.percentage ?? undefined,
              baseVolume: m.baseVolume ?? undefined,
              quoteVolume: m.quoteVolume ?? undefined,
              timestamp: m.timestamp ?? undefined,
            },
          },
        })
      })
      const offLost = globalCoinWs.onLiveLost(onLiveLost)
      return () => { releaseWant(); offMsg(); offLost() }
    },
  },
)

/**
 * 글로벌(USDT) 코인 시세를 구독한다. `exchange` 는 **요청한** 거래소다 — 실제로
 * 값을 준 거래소는 결과의 `hit.exchange`(성공) 혹은 `exchange`(실패)에서 읽는다
 * (`fetchGlobalTickerAcrossResult` 의 거래소 순회·기억 규칙을 그대로 물려받는다).
 */
export function subscribeGlobalTicker(
  symbol: string, exchange: string, listener: (result: GlobalTickerAcrossResult) => void,
): () => void {
  return globalTickerHub.subscribe(symbol, exchange, listener)
}
