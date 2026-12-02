// ─────────────────────────────────────────────────────────────────────────────
// 코인 마켓 데이터 API — 선물/현물 실시세 · 코인 호가 · 레버리지 (2026-07-04)
//
// backend.ts 와 분리된 신규 파일 (동시 작업 충돌 회피).
// base URL 은 중앙 config(src/lib/config.ts)에서만 import — 하드코딩 금지.
//
// 정직 원칙: /api/futures/* 는 키 미등록 시 mock 폴백(source !== 'public')이
// 내려올 수 있다 — 이 파일에서 null 처리하여 가짜 시세가 고객 화면에
// 노출되는 경로를 원천 차단한다.
// ─────────────────────────────────────────────────────────────────────────────

import { API_BASE } from '../lib/config'
import { getAuthToken } from './backend'  // 레버리지 설정은 인증 필요(보안 수정: /api/futures/* 인증화)
import { timedFetch } from './backend'   // 타임아웃 없는 fetch 는 화면을 영원히 멈추게 한다
import type { TickFailure } from '../lib/coinTickChart'
import type { CoinMarketsFailure } from '../lib/coinSearchNotice'
import type { GlobalCandleFailure } from '../lib/globalCandleReason'
import { exchangeTryOrder } from '../lib/quoteExchange'

// ── 타입 ──────────────────────────────────────────────────────────────────────

// ccxt 표준 ticker (필요 필드만)
export interface CcxtTicker {
  symbol?: string
  last?: number
  percentage?: number   // 24h 변동률 %
  baseVolume?: number
  quoteVolume?: number
  high?: number
  low?: number
  bid?: number
  ask?: number
  timestamp?: number
}

export interface CoinOrderbookEntry {
  price: number
  quantity: number
}

export interface CoinOrderbook {
  symbol: string
  bids: CoinOrderbookEntry[]
  asks: CoinOrderbookEntry[]
  timestamp: string
}

// ── 심볼/거래소 헬퍼 ──────────────────────────────────────────────────────────

// brokerType → ccxt exchange id (백엔드 futures.py _PUBLIC_ID_MAP 과 호환)
export function exchangeIdFor(brokerType?: string): string {
  switch (brokerType) {
    case 'binance_spot': return 'binance'
    case 'bybit_spot': return 'bybit'
    case undefined: return 'binance'
    default: return brokerType
  }
}

// crypto(KR) brokerType → 백엔드 crypto 라우트 exchange 값 (upbit|bithumb|coinone).
// KR 코인 인스턴스의 brokerType 은 곧 거래소 id 이므로 화이트리스트로 검증만 한다.
// 알 수 없는 값이면 upbit 로 폴백(하위호환 · 공개 API 안정).
const KR_CRYPTO_EXCHANGES = new Set(['upbit', 'bithumb', 'coinone'])
export function krExchangeFor(brokerType?: string): string {
  const b = (brokerType ?? '').toLowerCase()
  return KR_CRYPTO_EXCHANGES.has(b) ? b : 'upbit'
}

// 이 brokerType 이 «국내 코인 거래소인가» — `krExchangeFor` 의 폴백과 갈라 물어야 할 때만 쓴다.
// ★왜 갈래가 하나 더 필요한가★ `krExchangeFor` 는 모르는 값을 전부 `upbit` 로 접는다.
// 시세·호가는 그래도 되지만(하나는 골라야 화면이 그려진다), **백엔드에 '거래소는 이것'
// 이라고 적어 보낼 때**는 다르다 — 바이낸스 현물 계좌를 두고 `upbit` 이라고 적으면
// 우리가 모르는 것을 아는 척하는 것이다(§178). 표는 위 한 벌 그대로 쓴다.
export function isKrCryptoExchange(brokerType?: string): boolean {
  return KR_CRYPTO_EXCHANGES.has((brokerType ?? '').toLowerCase())
}

// 코인 패널이 '어느 거래소에 물을지' 를 정하는 한 벌 규칙.
// 화면이 거래소를 명시했으면 그것, 아니면 활성 인스턴스의 거래소, 그것도 모르면 upbit.
// ★기본값을 화면마다 따로 두면 옆 패널과 다른 거래소를 그린다★ — 멀티호가가 그랬다.
export function resolveKrExchange(explicit?: string, brokerType?: string): string {
  const e = (explicit ?? '').trim().toLowerCase()
  // 모르는 값을 명시했다고 인스턴스 거래소를 버리지 않는다 — 아는 값일 때만 우선한다.
  return KR_CRYPTO_EXCHANGES.has(e) ? e : krExchangeFor(brokerType)
}

// 국내 코인 거래소 표시명 — 화면이 '어느 거래소의 호가인지' 를 적을 때 쓴다.
// 한 벌로 둔다: 두 벌로 두면 같은 거래소에 다른 이름이 붙는다(호가창 vs 멀티호가).
export const KR_EXCHANGE_LABEL: Record<string, string> = {
  upbit: '업비트',
  bithumb: '빗썸',
  coinone: '코인원',
}
export function krExchangeLabel(exchange?: string): string {
  const e = (exchange ?? '').toLowerCase()
  return KR_EXCHANGE_LABEL[e] ?? (e || 'upbit')
}

// 종목코드 → 기초자산 심볼: BTCUSDT | BTC/USDT | BTC/USDT:USDT | KRW-BTC | BTC → BTC
// ★한 벌인 이유★ 잔고 응답(`crypto-balance` 의 `holdings[].currency`)은 기초자산
// 심볼(`BTC`)로 오는데 화면의 종목코드는 마켓마다 모양이 다르다. 그 대조를 두 벌로
// 쓰면 「보유 0.5 BTC 인데 화면은 못 찾는다」가 생긴다 — 아래 `toCcxtSymbol` 이
// 이미 쓰던 판정을 그대로 빼냈다(동작 동일).
export function ccxtBase(code: string): string | null {
  const c = code.trim().toUpperCase()
  if (!c) return null
  if (c.includes(':')) return ccxtBase(c.split(':')[0])  // ccxt 선물 형식 (BTC/USDT:USDT)
  if (c.includes('/')) return c.split('/')[0] || null
  if (c.startsWith('KRW-')) return c.slice(4) || null
  if (c.endsWith('USDT')) return c.slice(0, -4) || null
  if (c.endsWith('KRW')) return c.slice(0, -3) || null
  return c
}

// 종목코드 → ccxt 심볼: BTCUSDT | BTC/USDT | KRW-BTC | BTC → BTC/USDT[:USDT]
// 글로벌 인스턴스(spot/futures)의 거래 대상은 USDT 마켓 — KRW 마켓 코드는
// base 심볼만 취해 USDT 마켓으로 매핑한다 (업비트 KRW 시세로 표시하지 않음).
export function toCcxtSymbol(code: string, assetClass: 'spot' | 'futures'): string | null {
  const c = code.trim().toUpperCase()
  if (!c) return null
  if (c.includes(':')) return c                      // 이미 ccxt 선물 형식 (BTC/USDT:USDT)
  const base = ccxtBase(c)
  let quote = 'USDT'
  if (c.includes('/')) {
    const q = c.split('/')[1]
    quote = !q || q === 'KRW' ? 'USDT' : q
  }
  if (!base) return null
  return assetClass === 'futures' ? `${base}/${quote}:${quote}` : `${base}/${quote}`
}

// 이 심볼이 가리키는 시장 — 백엔드 `futures.py:market_type_for` 와 **같은 규칙**이다.
// 무기한 선물의 ccxt 통일 심볼이 `BASE/QUOTE:SETTLE` 이라는 형식 자체가 근거다.
export function expectedMarketType(ccxtSymbol: string): 'spot' | 'future' {
  return ccxtSymbol.includes(':') ? 'future' : 'spot'
}

/**
 * 응답이 **실제로 읽은 시장**이 우리가 물은 시장과 같은가.
 *
 * ★왜 필요한가 — 지금 운영에서 실제로 벌어지는 일이다★
 * `9d619f88` 이전의 백엔드는 공개 시세 클라이언트를 `defaultType:'future'` **한 벌만**
 * 갖고 있었다. 그래서 콜론 없는 현물 심볼(`BTC/USDT`)을 물어도 ccxt 가 그것을 선물
 * 마켓으로 풀어 **무기한 선물 값**을 돌려줬다(2026-08-28 실측: 현물 last 80,184.65 /
 * 선물 80,153.6, 24h 거래대금은 1.29B vs 13.19B — 열 배 차이다).
 * 화면은 자기가 보낸 심볼로 '현물' 이라 적으므로, 고객은 **선물 값을 현물 값이라
 * 믿고 지정가를 정한다.** 숫자를 지어낸 것은 아니지만 다른 시장의 숫자를 그 시장
 * 것이라고 말한 것이라 결과는 같다(§178). 폰은 이미 같은 잣대로 막고 있다(`a9612a6a`).
 *
 * ★`market_type` 이 없을 때의 판정이 이 함수의 핵심이다★
 * 없다 = `9d619f88` 이전 빌드 = **선물만 내주던 서버**다. 그러므로
 *   · 현물을 물었는데 필드가 없으면 → 믿을 수 없다(그 서버는 선물을 준다). 버린다.
 *   · 선물을 물었는데 필드가 없으면 → 그 서버가 주던 것이 곧 선물이다. 그대로 쓴다.
 * 후자를 같이 막으면 **지금 잘 뜨고 있는 무기한 선물 시세가 통째로 사라진다** —
 * 없던 문제를 만드는 것이다. 옛 서버에서 현물만 빈 상태가 된다.
 */
export function marketTypeAgrees(ccxtSymbol: string, marketType?: string | null): boolean {
  const want = expectedMarketType(ccxtSymbol)
  if (typeof marketType === 'string' && marketType) return marketType === want
  return want === 'future'
}

// ── API ───────────────────────────────────────────────────────────────────────

// 코인 마켓(KRW) 목록 — GET /api/crypto/markets (무인증)
// 응답: { exchanges: string[], coins: [{ symbol:'BTC', name:'비트코인', market:'KRW-BTC' }] }
export interface CryptoMarket {
  symbol: string   // BTC
  name: string     // 비트코인 (한글명)
  market: string   // KRW-BTC
}

let marketsCache: CryptoMarket[] | null = null
let marketsPromise: Promise<CryptoMarketsResult> | null = null

/** 마켓 목록 조회 결과 — 실패했으면 왜 실패했는지 함께 준다. */
export interface CryptoMarketsResult {
  coins: CryptoMarket[]
  failure: CoinMarketsFailure | null
}

/*
  ★빈 배열이 실패를 감췄다★ 예전 `fetchCryptoMarkets` 는 HTTP 오류·네트워크 끊김·
  형식 불일치를 전부 `[]` 로 바꿨고, 코인 검색창은 그 0건을 보고 드롭다운을 아예
  안 띄웠다 — 고객에게는 "그런 코인이 없다" 와 구분되지 않았다(§178).
  실패 갈래를 함께 돌려주고, 문장은 `lib/coinSearchNotice.ts` 에서만 만든다.
  기존 시그니처(`fetchCryptoMarkets`)는 그대로 감싸 둬서 호출부는 안 바뀐다.
*/
// 모듈 캐시(1회 로드) — 실패 시 다음 호출에서 재시도(고객이 [다시 시도]를 누르면 그 길로 온다).
export async function fetchCryptoMarketsResult(): Promise<CryptoMarketsResult> {
  if (marketsCache) return { coins: marketsCache, failure: null }
  if (marketsPromise) return marketsPromise
  marketsPromise = (async (): Promise<CryptoMarketsResult> => {
    try {
      const r = await timedFetch(`${API_BASE}/api/crypto/markets`, { cache: 'no-store' })
      if (!r.ok) return { coins: [], failure: { kind: 'http', status: r.status } }
      const data = await r.json() as { coins?: CryptoMarket[] }
      if (!Array.isArray(data.coins)) return { coins: [], failure: { kind: 'shape' } }
      const coins = data.coins.filter((c) => c && c.symbol && c.name && c.market)
      if (coins.length > 0) marketsCache = coins
      return { coins, failure: null }
    } catch (e) {
      return {
        coins: [],
        failure: { kind: 'network', message: e instanceof Error ? e.message : String(e) },
      }
    } finally {
      if (!marketsCache) marketsPromise = null   // 실패 시 재시도 허용
    }
  })()
  return marketsPromise
}

export async function fetchCryptoMarkets(): Promise<CryptoMarket[]> {
  return (await fetchCryptoMarketsResult()).coins
}

// 선물/현물 실시세 — GET /api/futures/ticker/{symbol}
// mock 폴백(source !== 'public')은 null 반환: 가짜 시세 노출 금지.
//
// ★값과 함께 '누가 준 값인지' 를 들고 나온다★ 아래 `fetchGlobalTickerAcross` 가
// 거래소를 바꿔 가며 두드리므로, 화면이 적을 거래소는 **물어본 것이 아니라 응답이
// 스스로 밝힌 것**(`data.exchange`)이어야 한다. 밝히지 않으면 물어본 id 를 쓴다.
export interface GlobalTickerHit {
  ticker: CcxtTicker
  /** 이 값을 실제로 준 거래소 id. 화면 표기는 `lib/quoteExchange.ts` 가 만든다. */
  exchange: string
  /**
   * 거래소가 **스스로 공시한** 이 마켓의 테이커 요율(`0.001` = 0.1%). 모르면 `null`.
   * 백엔드 `futures.py:market_fee` 가 `fetch_ticker` 로 이미 올라온 ccxt 마켓 표에서
   * 읽어 함께 싣는다 — 요청은 늘지 않는다(조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′).
   */
  taker: number | null
}

// ── 공시 요율 기억 — 주문패널이 **새 요청 없이** 읽는다 ──────────────────────
//  (2026-09-06, 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′)
//  주문패널은 시세를 직접 두드리지 않는다(종목바·차트가 이미 5초 주기로 두드리고
//  있고, 저사양 PC 에서 요청을 늘리지 않는 것이 이 저장소의 규칙이다). 그래서 그
//  폴링이 지나가며 남긴 값을 여기에 적어 두고 패널이 읽는다.
//  ★없으면 없다고 답한다★ 아직 안 지나갔거나 거래소가 안 준 회에는 `null` 이고,
//  패널은 종전 「0.05% 가정」 그대로다 — 지어내지 않는다(§178).
const globalTakerMemo = new Map<string, number>()

function takerKey(symbol: string, exchange: string): string {
  return `${(exchange || '').trim().toLowerCase()}|${(symbol || '').trim().toUpperCase()}`
}

// ── 값이 들어오면 보는 화면에 알린다 ──────────────────────────
//  (2026-09-06, 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ)
//  이 memo 는 모듈 변수라 **써 넣어도 리액트가 모른다.** 직전 조각은 주문패널이
//  렌더 중에 `lastGlobalTaker` 를 그냥 읽게 두었는데, 그 값을 채우는 것은 **다른
//  컴포넌트**(종목바·차트)의 5초 폴링이라, 그 폴링이 값을 남기는 순간에 패널은
//  아무 일도 일어나지 않았다 — 다음 렌더까지 종전 「0.05% 가정」이 서 있고
//  [10/25/50/100%] 도 그 가정으로 잡힀다.
//  ★새 요청은 여전히 0건이다★ 이미 도는 폴링이 값을 남길 때 **그 자리에서**
//  구독자에게 알릴 뿐이다.
type TakerListener = () => void
const takerListeners = new Set<TakerListener>()

/**
 * 공시 요율이 새로 들어오면 불린다. 해지 함수를 돌려준다.
 * 리액트 `useSyncExternalStore` 의 `subscribe` 자리에 그대로 들어간다 —
 * 참조가 매 렌더 바뀌지 않아야 구독이 매번 끊기지 않으므로
 * **모듈 레벨 함수 하나**로 둔다.
 */
export function subscribeGlobalTaker(listener: TakerListener): () => void {
  takerListeners.add(listener)
  return () => { takerListeners.delete(listener) }
}

/**
 * 값을 준 거래소·심볼 그대로 기억한다 — 요율은 거래소마다·마켓마다 다르다.
 *
 * ★값이 안 바뀌면 알리지 않는다★ 종목바는 5초마다 같은 요율을 다시 싣고 온다.
 * 그때마다 구독자를 깨우면 저사양 PC 에서 주문패널이 5초마다 헛도는 렌더를
 * 한다 — 이 저장소가 폴링을 가리면 멈추게까지 만든 이유와 같은 이유다.
 */
function rememberGlobalTaker(symbol: string, exchange: string, taker: number | null): void {
  if (taker === null || !Number.isFinite(taker) || taker < 0 || taker >= 1) return
  const key = takerKey(symbol, exchange)
  if (globalTakerMemo.get(key) === taker) return
  globalTakerMemo.set(key, taker)
  for (const fn of Array.from(takerListeners)) fn()
}

/** 이 거래소·심볼에 대해 마지막으로 받은 공시 테이커 요율. 없으면 `null`. */
export function lastGlobalTaker(symbol: string, exchange: string): number | null {
  const v = globalTakerMemo.get(takerKey(symbol, exchange))
  return typeof v === 'number' ? v : null
}

/**
 * 시세 실패 사유 — **호가와 같은 타입 한 벌**을 쓴다.
 *
 * ★새 타입을 만들지 않은 근거★ `/api/futures/ticker` 와 `/api/futures/orderbook` 은
 * 같은 백엔드에 같은 잣대(`source === 'public'` + `marketTypeAgrees`)로 묻고,
 * 실패 갈래가 다섯 가지 그대로 대응한다 —
 * 404=옛 빌드 · 5xx=서버 오류 · 못 닿음 · 실시세 아님 · 다른 시장.
 * 규칙을 두 벌로 두면 **같은 원인에 패널마다 다른 말**을 하게 된다.
 */
export type GlobalQuoteFailure = GlobalOrderbookFailure

export type GlobalTickerResult =
  | { ok: true; hit: GlobalTickerHit }
  | GlobalQuoteFailure

// 백엔드가 실시세 대신 무엇을 보냈는지 **응답이 밝힌 그대로** 적는다(해석하지 않는다).
// `futures.py:get_ticker` 는 공개 API 가 막히면 mock 어댑터로 폴백해 200 + `source:'mock'`
// 을 낸다 — 그 숫자를 화면에 그리면 §178 위반이라 값이 아니라 빈 상태로 간다.
function tickerSourceDetail(source?: string): string | undefined {
  const s = (source ?? '').trim()
  if (!s) return undefined
  return `서버가 거래소 공개 시세를 받지 못했습니다 (source: ${s}).`
}

/** 거래소 하나에 묻고 **사유까지 들고 나온다**. 화면 문구는 `lib/coinQuoteFailText.ts` 가 만든다. */
async function fetchFuturesTickerResultFrom(
  symbol: string,
  exchange: string,
): Promise<GlobalTickerResult> {
  let r: Response
  try {
    r = await timedFetch(
      `${API_BASE}/api/futures/ticker/${encodeURIComponent(symbol)}?exchange=${encodeURIComponent(exchange)}`,
      { cache: 'no-store' },
    )
  } catch {
    return { ok: false, reason: 'unreachable' }
  }
  if (r.status === 404) return { ok: false, reason: 'not_deployed' }
  if (!r.ok) return { ok: false, reason: 'server_error', status: r.status }
  let data: {
    ticker?: CcxtTicker; source?: string; market_type?: string; exchange?: string
    taker?: number | null; maker?: number | null
  }
  try {
    data = await r.json() as typeof data
  } catch {
    return { ok: false, reason: 'server_error', status: r.status }
  }
  if (data.source !== 'public' || !data.ticker) {
    return { ok: false, reason: 'no_source', detail: tickerSourceDetail(data.source) }
  }
  // 서버가 '현물을 읽었다' 고 밝힌 것만 현물로 쓴다 — 아니면 값이 아니라 빈 상태다.
  if (!marketTypeAgrees(symbol, data.market_type)) {
    return {
      ok: false, reason: 'market_mismatch',
      want: expectedMarketType(symbol), got: data.market_type ?? null,
    }
  }
  const answered = data.exchange || exchange
  // 옛 빌드(이 칸을 안 싣는 백엔드)는 `undefined` 라 `null` 이 된다 — 「모른다」다.
  const taker = typeof data.taker === 'number' && Number.isFinite(data.taker)
    && data.taker >= 0 && data.taker < 1 ? data.taker : null
  rememberGlobalTaker(symbol, answered, taker)
  return { ok: true, hit: { ticker: data.ticker, exchange: answered, taker } }
}

async function fetchFuturesTickerFrom(symbol: string, exchange: string): Promise<GlobalTickerHit | null> {
  const res = await fetchFuturesTickerResultFrom(symbol, exchange)
  return res.ok ? res.hit : null
}

// 거래소 하나만 두드리는 단일 조회. 화면 호출부는 조각 ㊸ 로 전부
// `fetchGlobalTickerAcross` 로 옮겼다 — 지금 이 함수를 직접 쓰는 화면은 없다.
// 잣대(`source==='public'` + `marketTypeAgrees`)를 못박는 테스트가 여기에 걸려 있어 남긴다.
export async function fetchFuturesTicker(symbol: string, exchange: string): Promise<CcxtTicker | null> {
  return (await fetchFuturesTickerFrom(symbol, exchange))?.ticker ?? null
}

// ── 글로벌 코인 시세 — 거래소를 하나로 못 박지 않는다 ─────────────────────────
//
// ★근거는 실측이다(2026-08-28 09:4x KST, 운영 백엔드 직접 호출)★
// `exchange=binance` 는 `BTC/USDT`·`BTC/USDT:USDT`·`SOL/USDT:USDT` 셋 다 **HTTP 500**
// ("공개 API 응답 없음"), 같은 시각 `exchange=okx` 는 셋 다 200 · source `public`.
// PC 는 `exchangeIdFor` 의 기본값이 `binance` 하나뿐이라 그 시각 **글로벌 코인
// 시세가 통째로 빈 상태**였다. 폰은 `1969b673` 으로 이미 살아났다.
//
// ★잣대는 하나도 안 느슨해진다★ 거래소를 바꿔 두드려도 통과 조건은 그대로
// `source === 'public'` + `marketTypeAgrees` 다(위 `fetchFuturesTickerFrom`).
// OKX 가 값을 줘도 그 응답이 현물이라고 밝히지 않으면 현물 자리에 쓰지 않는다.

/**
 * 시도 순서 — **인스턴스가 쓰는 거래소를 버리지 않는다.**
 *
 * 고객의 글로벌 인스턴스가 bybit 이면 그 거래소가 후보 표에 없어도 반드시 시도한다
 * (`exchangeTryOrder` 는 아는 후보만 남기므로 그대로 쓰면 조용히 사라진다).
 * 직전에 값을 준 거래소가 있으면 그쪽이 앞에 온다 — 죽은 거래소를 매 폴링마다
 * 먼저 두드리면 그 타임아웃만큼 갱신이 밀린다.
 */
export function globalExchangeTryOrder(requested: string, lastLive?: string | null): string[] {
  const base = exchangeTryOrder(lastLive)
  const req = (requested ?? '').trim().toLowerCase()
  if (!req) return base
  return base.includes(req) ? base : [req, ...base]
}

// 직전에 실제로 값을 준 거래소. 화면 여러 곳이 같은 기억을 쓴다 — 패널마다 따로
// 기억하면 한 화면 안에서 어떤 칸은 죽은 거래소를 먼저 두드린다.
let lastLiveGlobalExchange: string | null = null

/** 테스트 전용 — 모듈 기억을 지운다(케이스 간 순서 오염 방지). */
export function resetGlobalQuoteExchangeMemory(): void {
  lastLiveGlobalExchange = null
}

/** 실패한 시도 한 건 — 어느 거래소가 무슨 사유로 못 줬는지. */
export interface GlobalTickerAttemptFail {
  exchange: string
  fail: GlobalQuoteFailure
}

export type GlobalTickerAcrossResult =
  | { ok: true; hit: GlobalTickerHit }
  | { ok: false; exchange: string; fail: GlobalQuoteFailure }

// 서버 자체가 막힌 갈래 — 후보 거래소를 바꿔도 **같은 벽**이다.
// 근거: 후보들은 전부 같은 백엔드(`API_BASE`)에 `?exchange=` 만 바꿔 묻는다.
// 못 닿음·404·5xx 는 그 백엔드의 상태라 첫 시도에서 이미 결론이 났다.
const SERVER_LEVEL_REASONS = ['unreachable', 'not_deployed', 'server_error'] as const

/**
 * 전부 실패했을 때 **화면에 적을 사유 한 건**을 고른다.
 *
 * ★사유를 합성하지 않는다★ 실제로 일어난 시도 중 하나를 그대로 고른다.
 * ① 서버 수준 사유가 하나라도 있으면 그것 — 나머지 후보도 같은 벽에 막혔다.
 *    '다른 거래소가 안 준다' 고 말하면 고객이 거래소를 의심하게 된다(사실은 서버다).
 * ② 아니면 **고객 인스턴스가 쓰는 거래소**(요청한 id)의 사유 — 화면 라벨이
 *    가리키는 거래소이므로 그 거래소 이야기를 해야 말이 맞는다.
 * ③ 그마저 없으면 첫 시도.
 */
export function pickGlobalTickerFailure(
  attempts: GlobalTickerAttemptFail[],
  requested: string,
): GlobalTickerAttemptFail | null {
  if (!attempts.length) return null
  const serverLevel = attempts.find(
    (a) => (SERVER_LEVEL_REASONS as readonly string[]).includes(a.fail.reason),
  )
  if (serverLevel) return serverLevel
  const req = (requested ?? '').trim().toLowerCase()
  return attempts.find((a) => a.exchange === req) ?? attempts[0]
}

/**
 * 후보 거래소를 순서대로 두드려 **실시세 한 벌**을 가져온다 — 전부 실패하면
 * 그 사유를 들고 나온다(값을 지어내지 않는다). 성공하면 그 거래소를 기억해
 * 다음 폴링에서 먼저 시도한다.
 */
export async function fetchGlobalTickerAcrossResult(
  symbol: string,
  requested: string,
): Promise<GlobalTickerAcrossResult> {
  const attempts: GlobalTickerAttemptFail[] = []
  for (const ex of globalExchangeTryOrder(requested, lastLiveGlobalExchange)) {
    const res = await fetchFuturesTickerResultFrom(symbol, ex)
    if (res.ok) {
      lastLiveGlobalExchange = ex
      return res
    }
    attempts.push({ exchange: ex, fail: res })
  }
  const picked = pickGlobalTickerFailure(attempts, requested)
  // 후보 표는 비지 않는다(`exchangeTryOrder` 가 최소 한 개를 낸다). 그래도 빈 경우를
  // '못 닿았다' 고 지어내지 않고 물어보지 못했다고 적는다.
  return picked
    ? { ok: false, exchange: picked.exchange, fail: picked.fail }
    : {
      ok: false,
      exchange: requested,
      fail: { ok: false, reason: 'no_source', detail: '시도할 거래소가 없습니다.' },
    }
}

/** 사유가 필요 없는 호출부용 얇은 껍데기 — 반환 계약(`GlobalTickerHit | null`)은 예전 그대로다. */
export async function fetchGlobalTickerAcross(
  symbol: string,
  requested: string,
): Promise<GlobalTickerHit | null> {
  const res = await fetchGlobalTickerAcrossResult(symbol, requested)
  return res.ok ? res.hit : null
}

// 코인(KRW) 호가창 — GET /api/crypto/orderbook/{symbol}?exchange=
// exchange 는 활성 인스턴스 거래소(upbit|bithumb|coinone). 기본 upbit(하위호환).
// 실패/503 시 null — 프론트에서 합성 호가 생성 금지 (정직한 빈상태 표시).
//
// ★실패 사유를 버리지 않는다★ 글로벌 호가(`fetchGlobalOrderbookResult`)와 같은 이유다 —
// 고객이 할 수 있는 조치가 사유마다 다른데 화면은 '호가 연결 안 됨' 한 마디만 했다.
// 백엔드(`crypto.py:get_orderbook`)는 거래소 공개 호가를 못 받으면 **503 + `detail`**
// (예: "코인 호가 연결 안 됨 (업비트)")을 낸다 — 그것을 그대로 전한다.
// 사유 갈래는 글로벌과 같고(`market_mismatch` 만 없다 — KRW 라우트는 시장을 고르지 않는다)
// 문구도 `orderbookFailText` 한 벌을 그대로 쓴다.
export type KrOrderbookFailure = Extract<
  GlobalOrderbookFailure,
  { reason: 'not_deployed' | 'server_error' | 'unreachable' | 'no_source' }
>

export type KrOrderbookResult =
  | { ok: true; book: CoinOrderbook }
  | KrOrderbookFailure

export async function fetchCryptoOrderbookResult(
  symbol: string,
  exchange = 'upbit',
): Promise<KrOrderbookResult> {
  let r: Response
  try {
    r = await timedFetch(
      `${API_BASE}/api/crypto/orderbook/${encodeURIComponent(symbol)}?exchange=${encodeURIComponent(exchange)}`,
      { cache: 'no-store' },
    )
  } catch {
    return { ok: false, reason: 'unreachable' }
  }
  if (r.status === 404) return { ok: false, reason: 'not_deployed' }
  if (r.status === 503) {
    // 백엔드가 '거래소 호가를 못 받았다' 고 말한 경우다. 그 문구를 지어내지 않고
    // 받은 그대로 전한다 — 못 읽으면 없는 대로 둔다(§178).
    let detail: string | undefined
    try {
      const body = await r.json() as { detail?: unknown }
      if (typeof body?.detail === 'string' && body.detail.trim()) detail = body.detail.trim()
    } catch { /* 본문이 JSON 이 아니면 사유 없음 */ }
    return { ok: false, reason: 'no_source', detail }
  }
  if (!r.ok) return { ok: false, reason: 'server_error', status: r.status }
  let book: CoinOrderbook
  try {
    book = await r.json() as CoinOrderbook
  } catch {
    return { ok: false, reason: 'server_error', status: r.status }
  }
  if (!(book?.asks?.length || book?.bids?.length)) {
    return { ok: false, reason: 'no_source', detail: '호가가 비어 있습니다.' }
  }
  return { ok: true, book }
}

// 사유가 필요 없는 호출부용 얇은 껍데기 — 반환 계약(`CoinOrderbook | null`)은 예전 그대로다.
export async function fetchCryptoOrderbook(
  symbol: string,
  exchange = 'upbit',
): Promise<CoinOrderbook | null> {
  const res = await fetchCryptoOrderbookResult(symbol, exchange)
  return res.ok ? res.book : null
}

// 글로벌 코인(USDT) 호가창 — GET /api/futures/orderbook/{symbol}?exchange=&limit=
// symbol 은 ccxt 통일 형식(현물 'BTC/USDT' · 무기한 'BTC/USDT:USDT') — 콜론 유무로
// 백엔드가 시장을 고른다. 현물 심볼에 콜론을 붙이면 선물 호가가 온다.
// ★source !== 'public' 이면 실호가가 아니다★ 백엔드는 실패해도 200 + 빈 배열
// (source:'none')을 내므로, 걸러내지 않으면 화면이 '호가 0단계'를 실호가처럼 그린다.
// ★실패 사유를 버리지 않는다★ 백엔드는 실패해도 200 + `source:'none'` + `reason`
// 을 내주는데, 예전에는 그 사유를 통째로 버리고 화면이 '호가 연결 안 됨' 한 마디만
// 했다. 고객에게 '서버가 죽었다' 와 '서버가 아직 이 기능이 없는 옛 빌드다' 와
// '거래소가 호가를 안 준다' 는 서로 다른 일이다(할 수 있는 조치가 다르다).
export type GlobalOrderbookFailure =
  // 라우트 자체가 없다(404) — `1b3f0ac0` 이전 빌드가 떠 있다. 서버 배포가 답이다.
  | { ok: false; reason: 'not_deployed' }
  // 서버가 응답은 했지만 오류다(500 등).
  | { ok: false; reason: 'server_error'; status: number }
  // 서버에 닿지 못했다(오프라인·DNS·타임아웃).
  | { ok: false; reason: 'unreachable' }
  // 서버는 정상인데 거래소 공개 호가를 못 받았다 — 백엔드가 준 사유를 그대로 전한다.
  | { ok: false; reason: 'no_source'; detail?: string }
  // 물어본 시장과 응답이 읽은 시장이 다르다 — 값을 그리면 §178 위반이다.
  | { ok: false; reason: 'market_mismatch'; want: 'spot' | 'future'; got?: string | null }

export type GlobalOrderbookResult =
  | { ok: true; book: CoinOrderbook }
  | GlobalOrderbookFailure

export async function fetchGlobalOrderbookResult(
  ccxtSymbol: string,
  exchange = 'binance',
  limit = 15,
): Promise<GlobalOrderbookResult> {
  let r: Response
  try {
    r = await timedFetch(
      `${API_BASE}/api/futures/orderbook/${encodeURIComponent(ccxtSymbol)}`
      + `?exchange=${encodeURIComponent(exchange)}&limit=${limit}`,
      { cache: 'no-store' },
    )
  } catch {
    return { ok: false, reason: 'unreachable' }
  }
  if (r.status === 404) return { ok: false, reason: 'not_deployed' }
  if (!r.ok) return { ok: false, reason: 'server_error', status: r.status }
  let j: CoinOrderbook & { source?: string; market_type?: string; reason?: string }
  try {
    j = await r.json() as typeof j
  } catch {
    return { ok: false, reason: 'server_error', status: r.status }
  }
  if (j?.source !== 'public') return { ok: false, reason: 'no_source', detail: j?.reason }
  // 호가도 같은 잣대다 — 현물 라벨 아래 선물 매도·매수 벽을 그리면 고객은 그
  // 가격에 주문을 건다.
  if (!marketTypeAgrees(ccxtSymbol, j.market_type)) {
    return {
      ok: false, reason: 'market_mismatch',
      want: expectedMarketType(ccxtSymbol), got: j.market_type ?? null,
    }
  }
  if (!(j.asks?.length || j.bids?.length)) {
    return { ok: false, reason: 'no_source', detail: '호가가 비어 있습니다.' }
  }
  return { ok: true, book: j }
}

// 글로벌 코인(USDT) 호가창 — 사유가 필요 없는 호출부용 얇은 껍데기.
// 반환 모양은 KRW 호가(`fetchCryptoOrderbook`)와 같다 — 호가창이 한 벌로 그린다.
export async function fetchGlobalOrderbook(
  ccxtSymbol: string,
  exchange = 'binance',
  limit = 15,
): Promise<CoinOrderbook | null> {
  const res = await fetchGlobalOrderbookResult(ccxtSymbol, exchange, limit)
  return res.ok ? res.book : null
}

// 코인(KRW) 단일 시세 — GET /api/crypto/ticker/{symbol}?exchange=
// 활성 인스턴스 거래소 값으로 조회. 실패/503 시 null (가짜 시세 금지).
export interface CryptoTickerLite {
  symbol: string
  name: string
  price: number
  change24h: number   // % (전일 대비)
  volume24h: number   // 24h 거래대금(KRW)
}
/**
 * KRW 시세 실패 사유 — 호가와 같다(`market_mismatch` 만 없다. 이 라우트는 시장을
 * 고르지 않는다). ★문구도 한 벌★ `lib/coinQuoteFailText.ts` 가 글로벌과 같은 말을 쓴다.
 */
export type KrQuoteFailure = KrOrderbookFailure

export type KrTickerResult =
  | { ok: true; ticker: CryptoTickerLite }
  | KrQuoteFailure

export async function fetchCryptoTickerResult(
  symbol: string,
  exchange = 'upbit',
): Promise<KrTickerResult> {
  let r: Response
  try {
    r = await timedFetch(
      `${API_BASE}/api/crypto/ticker/${encodeURIComponent(symbol)}?exchange=${encodeURIComponent(exchange)}`,
      { cache: 'no-store' },
    )
  } catch {
    return { ok: false, reason: 'unreachable' }
  }
  if (r.status === 404) return { ok: false, reason: 'not_deployed' }
  if (r.status === 503) {
    // 백엔드가 '거래소 시세를 못 받았다' 고 말한 경우다(`crypto.py:get_ticker` 는
    // 가짜 가격 대신 503 + `detail` 을 낸다). 그 문구를 지어내지 않고 그대로 전한다.
    let detail: string | undefined
    try {
      const body = await r.json() as { detail?: unknown }
      if (typeof body?.detail === 'string' && body.detail.trim()) detail = body.detail.trim()
    } catch { /* 본문이 JSON 이 아니면 사유 없음 */ }
    return { ok: false, reason: 'no_source', detail }
  }
  if (!r.ok) return { ok: false, reason: 'server_error', status: r.status }
  try {
    return { ok: true, ticker: await r.json() as CryptoTickerLite }
  } catch {
    return { ok: false, reason: 'server_error', status: r.status }
  }
}

/** 사유가 필요 없는 호출부용 얇은 껍데기 — 반환 계약(`CryptoTickerLite | null`)은 예전 그대로다. */
export async function fetchCryptoTicker(
  symbol: string,
  exchange = 'upbit',
): Promise<CryptoTickerLite | null> {
  const res = await fetchCryptoTickerResult(symbol, exchange)
  return res.ok ? res.ticker : null
}

/**
 * 국내(KRW) 거래소의 **계정별 실제 수수료율**을 1회 묻는다 — 폴링이 아니다
 * (2026-10-18, BACKLOG ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵇ). 받으면 `rememberGlobalTaker` 에 남겨
 * 글로벌 코인과 **같은 memo**를 쓴다 — `CoinOrderPanel` 은 거래소가 무엇이든
 * 같은 구독 한 벌로 읽는다.
 *
 * ★왜 폴링하지 않는가★ 이 호출은 거래소에 인증된 요청을 하나 더 낸다
 * (업비트 `GET /v1/orders/chance`) — 5초마다 늘리면 이 저장소가 다른 자리
 * (KIS 잔고)에서 겪은 **초당 거래건수 초과**를 업비트에서도 만들 수 있다.
 * 종목·거래소가 바뀔 때만 불러라(`StockInfoBar`).
 *
 * ★업비트·코인원·빗썸만 지원한다(2026-10-18 빗썸 추가, BACKLOG ⓨ-1)★ 다른 거래소는
 * 백엔드가 `known:false` 를 낸다 — 그때는 memo 를 건드리지 않는다(종전 「0.05% 가정」
 * 그대로, §178 — 지어내지 않는다).
 * 로그인하지 않았으면 애초에 부르지 않는다 — 이 라우트는 인증이 필요하다.
 */
export async function fetchKrTradingFee(symbol: string, exchange: string): Promise<void> {
  const token = getAuthToken()
  if (!token || !symbol) return
  try {
    const r = await timedFetch(
      `${API_BASE}/api/crypto/fee/${encodeURIComponent(symbol)}?exchange=${encodeURIComponent(exchange)}`,
      { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } },
    )
    if (!r.ok) return
    const data = await r.json() as { known?: boolean; taker?: number | null }
    if (data.known && typeof data.taker === 'number') {
      rememberGlobalTaker(symbol, exchange, data.taker)
    }
  } catch {
    // 조용히 물러난다 — 실패해도 종전 「0.05% 가정」 그대로다.
  }
}

// 코인 인스턴스 매매가능 KRW — GET /api/instances/{id}/crypto-balance (READ-ONLY)
// 인스턴스 저장 키로 잔고 조회. 미연결/실패 시 available_krw=null → 프론트 '—'.
export interface InstanceCryptoBalance {
  instance_id: number
  exchange: string
  available_krw: number | null
  total_krw: number | null
  reason: string | null
}
export async function fetchInstanceCryptoBalance(
  backendId: number,
  authToken: string,
): Promise<InstanceCryptoBalance | null> {
  try {
    const r = await timedFetch(
      `${API_BASE}/api/instances/${backendId}/crypto-balance`,
      { cache: 'no-store', headers: { Authorization: `Bearer ${authToken}` } },
    )
    if (!r.ok) return null
    return await r.json() as InstanceCryptoBalance
  } catch {
    return null
  }
}

// 코인(KRW) 캔들 — GET /api/crypto/candles/{market}?exchange=&interval=&count=
// 활성 인스턴스 거래소 값으로 캔들 조회 (coinone 인스턴스면 코인원 캔들).
// 응답은 과거→최신 순. 실패 시 빈 배열.
export interface CryptoCandle {
  timestamp: string   // ISO KST (예: 2026-07-04T09:00:00)
  open: number
  high: number
  low: number
  close: number
  volume: number
}
// ★실패를 빈 배열로 감추지 않는 형태★ 예전 `fetchCryptoCandles` 는 HTTP 오류·네트워크
// 오류·형식 불일치를 **전부 `[]`** 로 바꿔 돌려줌고, 화면은 그 `[]` 를 보고
// 「캔들 없음 (upbit)」이라 적었다 — 서버가 죽은 것을 시장에 대한 사실로 위장한 것이다(§178).
// 체결(`fetchCryptoTradesResult`)과 같은 모양으로 무엇이 실패했는지를 함께 돌려주고,
// 문장은 `lib/coinCandleChart.ts` 한 곳에서만 만든다.
export async function fetchCryptoCandlesResult(
  market: string,
  exchange = 'upbit',
  interval = '1d',
  count = 120,
): Promise<{ candles: CryptoCandle[]; failure: TickFailure | null }> {
  try {
    const r = await timedFetch(
      `${API_BASE}/api/crypto/candles/${encodeURIComponent(market)}`
      + `?exchange=${encodeURIComponent(exchange)}&interval=${encodeURIComponent(interval)}&count=${count}`,
      { cache: 'no-store' },
    )
    if (!r.ok) return { candles: [], failure: { kind: 'http', status: r.status } }
    const data = await r.json()
    if (!Array.isArray(data)) return { candles: [], failure: { kind: 'shape' } }
    return { candles: data as CryptoCandle[], failure: null }
  } catch (e) {
    return {
      candles: [],
      failure: { kind: 'network', message: e instanceof Error ? e.message : String(e) },
    }
  }
}

export async function fetchCryptoCandles(
  market: string,
  exchange = 'upbit',
  interval = '1d',
  count = 120,
): Promise<CryptoCandle[]> {
  return (await fetchCryptoCandlesResult(market, exchange, interval, count)).candles
}

// 코인(KRW) 최근 체결(틱) — GET /api/crypto/trades/{symbol}?exchange=&count=
// 활성 인스턴스 거래소 값으로 조회 (upbit|coinone). 백엔드가 최신→과거 순으로 반환.
// 틱차트용 READ-ONLY. 실패/미지원 시 빈 배열 (가짜 체결 생성 금지).
export interface CryptoTrade {
  time: number     // epoch ms (체결 시각)
  price: number    // 체결 가격
  volume: number   // 체결 수량
  side: 'bid' | 'ask'  // bid=매수 체결(상승) / ask=매도 체결(하락)
}
// ★실패를 빈 배열로 감추지 않는 형태★ 예전 `fetchCryptoTrades` 는 HTTP 오류·네트워크
// 오류·형식 불일치를 **전부 `[]`** 로 바꿔 돌려줬고, 화면은 그 `[]` 를 보고
// 「체결 데이터 없음」이라 적었다 — 서버가 죽은 것을 시장 사실로 위장한 것이다(§178).
// 이제 무엇이 실패했는지 함께 돌려주고, 문장은 `lib/coinTickChart.ts` 한 곳에서 만든다.
export async function fetchCryptoTradesResult(
  symbol: string,
  exchange = 'upbit',
  count = 100,
): Promise<{ trades: CryptoTrade[]; failure: TickFailure | null }> {
  try {
    const r = await timedFetch(
      `${API_BASE}/api/crypto/trades/${encodeURIComponent(symbol)}`
      + `?exchange=${encodeURIComponent(exchange)}&count=${count}`,
      { cache: 'no-store' },
    )
    if (!r.ok) return { trades: [], failure: { kind: 'http', status: r.status } }
    const data = await r.json()
    if (!Array.isArray(data)) return { trades: [], failure: { kind: 'shape' } }
    return { trades: data as CryptoTrade[], failure: null }
  } catch (e) {
    return {
      trades: [],
      failure: { kind: 'network', message: e instanceof Error ? e.message : String(e) },
    }
  }
}

export async function fetchCryptoTrades(
  symbol: string,
  exchange = 'upbit',
  count = 100,
): Promise<CryptoTrade[]> {
  return (await fetchCryptoTradesResult(symbol, exchange, count)).trades
}

// 선물/글로벌 현물 캔들 — GET /api/futures/candles/{symbol}?exchange=&interval=&count=
// 공개 ccxt 실데이터 전용(source='public'). 실패/미지원 시 빈 배열 (가짜 캔들 금지).
// time 은 epoch ms (프론트에서 초 단위로 변환해 lightweight-charts 에 공급).
export interface FuturesCandle {
  time: number     // epoch ms
  open: number
  high: number
  low: number
  close: number
  volume: number
}

// ★값과 함께 '누가 준 캔들인지' 를 들고 나온다★ 티커(`GlobalTickerHit`)와 같은 이유다 —
// 아래 `fetchGlobalCandlesAcross` 가 거래소를 바꿔 가며 두드리므로, 차트 헤더가 적을
// 거래소는 **물어본 것이 아니라 응답이 스스로 밝힌 것**(`data.exchange`)이어야 한다.
export interface GlobalCandlesHit {
  candles: FuturesCandle[]
  /** 이 캔들을 실제로 준 거래소 id. 화면 표기는 `lib/quoteExchange.ts` 가 만든다. */
  exchange: string
}

/**
 * 후보 거래소 **한 곳**을 두드린 결과.
 *
 * ★`null` 한 값으로 접지 않는다★ 종전에는 HTTP 오류·네트워크 끊김·`source:"none"`·
 * 시장 불일치·**진짜 0건** 이 전부 `null` 이라, 화면이 서버 장애를 「캔들 없음」이라는
 * 시장 사실로 말했다(사유는 `lib/globalCandleReason.ts` 머리말).
 */
type GlobalCandleAttempt = {
  /** 잣대를 전부 통과한 실캔들. 못 얻었으면 null. */
  hit: GlobalCandlesHit | null
  /** 못 얻은 사유. **null 이면서 hit 도 null 이면** '공개 응답인데 0건'(=시장 사실)이다. */
  failure: GlobalCandleFailure | null
}

async function fetchFuturesCandlesFrom(
  symbol: string,
  exchange: string,
  interval: string,
  count: number,
): Promise<GlobalCandleAttempt> {
  let r: Response
  try {
    r = await timedFetch(
      `${API_BASE}/api/futures/candles/${encodeURIComponent(symbol)}`
      + `?exchange=${encodeURIComponent(exchange)}&interval=${encodeURIComponent(interval)}&count=${count}`,
      { cache: 'no-store' },
    )
  } catch (e) {
    return { hit: null, failure: { exchange, reason: { kind: 'network', message: e instanceof Error ? e.message : String(e) } } }
  }
  if (!r.ok) return { hit: null, failure: { exchange, reason: { kind: 'http', status: r.status } } }
  let data: { candles?: FuturesCandle[]; source?: string; market_type?: string; exchange?: string }
  try {
    data = await r.json() as typeof data
  } catch {
    return { hit: null, failure: { exchange, reason: { kind: 'shape' } } }
  }
  // 백엔드가 거래소 공개 데이터를 못 얻으면 `source:"none"` 으로 200 을 낸다 —
  // 200 이라고 성공이 아니고, **캔들이 없다는 뜻도 아니다**(운영 실측은 아래 주석).
  if (data.source !== 'public') return { hit: null, failure: { exchange, reason: { kind: 'no_source' } } }
  if (!Array.isArray(data.candles)) return { hit: null, failure: { exchange, reason: { kind: 'shape' } } }
  // 티커만 막으면 맨 위 현재가는 비고 그 아래 차트는 선물 캔들이 남는다 —
  // 한 화면이 서로 다른 시장을 동시에 말한다. 같은 잣대로 캔들도 버린다.
  if (!marketTypeAgrees(symbol, data.market_type)) {
    return { hit: null, failure: { exchange, reason: { kind: 'market_mismatch' } } }
  }
  // ★빈 배열은 값이 아니다★ `source: 'public'` 이면서 candles 가 0개인 응답을
  // 성공으로 치면 다음 후보 거래소를 안 두드리고 빈 차트가 그대로 남는다.
  // 다만 이건 **실패가 아니다** — 거래소가 정상 응답으로 0개를 준 것이라 사유는 null 이다.
  if (data.candles.length === 0) return { hit: null, failure: null }
  return { hit: { candles: data.candles, exchange: data.exchange || exchange }, failure: null }
}

// 거래소 하나만 두드리는 단일 조회. 화면 호출부는 `fetchGlobalCandlesAcross` 로
// 옮겼고, 잣대(`source==='public'` + `marketTypeAgrees`)를 못박는 테스트가 여기 걸려 있어 남긴다.
export async function fetchFuturesCandles(
  symbol: string,
  exchange: string,
  interval = '1h',
  count = 120,
): Promise<FuturesCandle[]> {
  return (await fetchFuturesCandlesFrom(symbol, exchange, interval, count)).hit?.candles ?? []
}

// ── 글로벌 캔들도 거래소를 하나로 못 박지 않는다 (백로그 조각 ㊺) ───────────────
//
// ★근거는 운영 실측이다(2026-08-28 10:2x KST, 운영 백엔드를 직접 호출)★
// `GET /api/futures/candles/BTC%2FUSDT?interval=1h&count=2`
//   · `exchange=binance` → HTTP 200 인데 **`source:"none"` · candles 0개**
//   · `exchange=bybit`   → HTTP 200 · `source:"none"` · candles 0개
//   · `exchange=okx`     → HTTP 200 · `source:"public"` · candles 정상 (3회 연속 확인)
// 티커에서 본 것과 **같은 그림**이다(`62d0db2e`·`1613a13e`: 바이낸스 티커 500 / OKX 200).
// 그래서 지금 PC 는 시세는 OKX 값으로 뜨는데 바로 아래 차트만
// "캔들 없음 (binance 공개 API)" 로 비어 있다 — 한 패널이 반쪽만 살아 있다.
//
// ★잣대는 하나도 안 느슨해지지 않는다★ 거래소를 바꿔 두드려도 통과 조건은 그대로
// `source === 'public'` + `marketTypeAgrees` + 캔들이 실제로 있을 것이다.
//
// ★조각 ㊹ 이 물은 것 — 캔들도 티커와 같은 기억을 쓸지 — 에 대한 답★
// **쓴다.** 위 실측이 근거다: OKX 는 티커와 캔들을 **둘 다** 주고, 바이낸스는
// **둘 다** 안 준다. 기억은 **시도 순서만** 바꾸고 통과 잣대는 건드리지 않으므로,
// 설령 어느 거래소가 한쪽만 주더라도 최악은 '한 번 헛두드림' 이지 틀린 값이 아니다.
// (호가는 아직 실측이 없다 — 지어내지 말 것. 조각 ㊺ 의 남은 몫이다.)

/** 전부 실패했을 때도 **어디를 물어봤는지** 는 남긴다 — 화면 사유가 거짓말하지 않게. */
export interface GlobalCandlesResult {
  candles: FuturesCandle[]
  /** 캔들을 실제로 준 거래소. 전부 실패하면 `null`. */
  exchange: string | null
  /** 실제로 두드려 본 거래소들(순서대로). */
  tried: string[]
  /**
   * 캔들을 못 얻었을 때 **처음 만난 실패**. 캔들을 얻었거나, 두드린 곳이 전부
   * "공개 응답인데 0건" 이었으면 null.
   *
   * ★한 곳이라도 답을 못 받았으면 화면이 「캔들 없음」이라고 말하면 안 된다★
   * 확인한 적 없는 시장 사실이기 때문이다(§178). 문장은 `lib/globalCandleReason.ts` 가 만든다.
   */
  failure: GlobalCandleFailure | null
}

/**
 * 후보 거래소를 순서대로 두드려 **실캔들 한 벌**을 가져온다.
 *
 * 전부 실패하면 `candles: []` — 화면은 예전 그대로 빈 상태와 사유를 낸다(가짜 캔들
 * 생성 금지). 성공하면 그 거래소를 기억해 다음 조회에서 먼저 시도한다.
 */
export async function fetchGlobalCandlesAcross(
  symbol: string,
  requested: string,
  interval = '1h',
  count = 120,
): Promise<GlobalCandlesResult> {
  const tried: string[] = []
  // 여러 곳을 두드리므로 사유도 여러 개일 수 있다. **처음 만난 실패**를 들고 나간다 —
  // 뒤에 0건이 섞여 있어도 「캔들 없음」이라고 말하지 않기 위해서다.
  let firstFailure: GlobalCandleFailure | null = null
  for (const ex of globalExchangeTryOrder(requested, lastLiveGlobalExchange)) {
    tried.push(ex)
    const attempt = await fetchFuturesCandlesFrom(symbol, ex, interval, count)
    if (attempt.hit) {
      lastLiveGlobalExchange = ex
      return { candles: attempt.hit.candles, exchange: attempt.hit.exchange, tried, failure: null }
    }
    if (attempt.failure && !firstFailure) firstFailure = attempt.failure
  }
  return { candles: [], exchange: null, tried, failure: firstFailure }
}

// 레버리지 설정 — POST /api/futures/leverage
// 관리 액션 전용: 주문 경로(placeInstanceOrder)와 분리, 주문 시 선호출하지 않는다.
// 어댑터가 mock 모드면 result.mock=true 로 내려옴 → 실계좌 미적용을 정직하게 알림.
export async function setFuturesLeverage(
  exchange: string,
  symbol: string,
  leverage: number,
): Promise<{ ok: boolean; message: string }> {
  try {
    const token = getAuthToken()
    const r = await timedFetch(`${API_BASE}/api/futures/leverage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ exchange, symbol, leverage }),
    })
    if (!r.ok) {
      let detail = ''
      try {
        const body = await r.json() as { detail?: unknown }
        detail = typeof body?.detail === 'string' ? body.detail : ''
      } catch { /* JSON 파싱 실패 — 상태코드 메시지로 폴백 */ }
      return { ok: false, message: detail || `레버리지 설정 실패 (${r.status})` }
    }
    const data = await r.json() as { result?: { mock?: boolean } }
    if (data.result?.mock) {
      return { ok: false, message: '거래소 API 키 미연결 — 레버리지가 실계좌에 적용되지 않았습니다.' }
    }
    return { ok: true, message: `레버리지 ${leverage}x 설정 완료` }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}
