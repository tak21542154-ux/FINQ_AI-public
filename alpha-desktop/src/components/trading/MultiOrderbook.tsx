// 멀티호가 — N종목 호가창 동시 그리드 (구 알파 '멀티호가' 도구탭 재현)
//
// 구 알파시스템의 '멀티호가' = 관심종목 여러 개(4~8)의 미니 호가창을 격자로 동시 표시.
// 각 셀 = 종목명 + 현재가/등락 + 상단 매도호가 5단계(파랑) / 하단 매수호가 5단계(빨강) + 잔량 막대.
// 우하단 +/- 로 표시 종목 개수(2×2 → 3×2 → 4×2) 전환.
//
// ── 정직 원칙 (자본시장법 §178) ────────────────────────────────────────────────
// asks/bids 가 비면(브리지 미연결·클라우드) 합성 호가를 만들지 않는다.
// 현재가만 크게 표시하고 왜 호가가 없는지 한 줄로 말한다. 현재가도 없으면 "시세 없음".
// ★`OrderBook.tsx` 도 이제 합성하지 않는다(`ea71b5ac8`)★ 종전엔 그쪽만 국내주식 미수신
// 시 20단계를 지어냈고 이 주석이 그 사실을 적고 있었다. 지금은 두 패널 다 실데이터뿐이고,
// 주식 안내 문구도 `stockOrderbookState` **한 벌**을 같이 쓴다 — 같은 원인에 두 패널이
// 다른 말을 하면 둘 중 하나는 고객에게 거짓이다(§178).
//
// ★그 안내를 글로벌(USDT) 셀에 쓰던 것은 틀린 말이었다★ 이 셀은 `mode==='coin_global'`
// 이면 조회를 **아예 하지 않고** 그 문구를 띄웠다. 그러나 USDT 호가 라우트는
// `1b3f0ac0` 이후 있다(`fetchGlobalOrderbookResult`) — 글로벌 인스턴스 고객은
// 받을 수 있는 호가를 못 받으면서 '브리지를 연결하라' 는 엉뚱한 안내를 봤다(§178).
// 이제 국내 코인 셀과 같은 방식으로 실제로 묻고, 실패는 사유별로 말한다.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { brokerAssetClass } from '../../types'
import { DEPTH_BUY_FILL, DEPTH_SELL_FILL } from '../../lib/chartTheme'
import { orderbookDepthMax, orderbookDepthBarStyle } from '../../lib/orderbookDepthScale'
import { cellPriceText, cellQtyText, cellQtyTitle, type CellMode } from '../../lib/multibookCellText'
import { AUTH_TOKEN_CHANGED_EVENT, fetchStockOrderbookResult } from '../../api/backend'
import {
  fetchGlobalTickerAcross,
  krExchangeFor, krExchangeLabel, exchangeIdFor, toCcxtSymbol,
  type KrOrderbookResult, type GlobalOrderbookResult,
} from '../../api/coinmarket'
import { subscribeKrOrderbook, subscribeGlobalOrderbook } from '../../lib/cryptoQuoteHub'
import { exchangeDisplayName } from '../../lib/quoteExchange'
import {
  cellPriceFromTicker, globalCellMarket, globalCellName, globalGridExchangeLabel,
} from '../../lib/globalOrderbookCell'
import { orderbookFailCellText, type OrderbookFailText } from '../../lib/orderbookFailText'
import {
  stockOrderbookState, stockStaleBookHead,
  type StockOrderbookAsset, type StockStaleBookHead,
} from '../../lib/stockOrderbookState'
import { stockPriceLabel, type StockPriceLabelResult } from '../../lib/stockPriceLabel'
import type { BalanceUnloadedReason } from '../../lib/balanceSummaryState'
import type { BridgeMarketSession } from '../../lib/bridgeBalance'
import { stockOrderbookFailCellText } from '../../lib/stockOrderbookFailText'
import { CODE_TO_NAME } from '../../data/stocks'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { orderbookCellPauseUntilMs, orderbookPollPaused, orderbookRetryPauseNote } from '../../lib/orderbookPollPlan'

// ── 상수 ──────────────────────────────────────────────────────────────────────
const POLL_MS = 4_000              // 셀별 호가 폴링 주기 (3~5초 요구 → 4초)
const LEVELS = 5                   // 미니 호가창 표시 단계 (매도 5 / 매수 5)
const WATCHLIST_KEY = 'alpha_watchlist'  // PortfolioPanel 과 동일 키
// 관심종목이 없거나 슬롯이 남을 때 채울 기본 대형주 8종
// (삼성전자·SK하이닉스·NAVER·LG화학·삼성SDI·카카오·삼성바이오·셀트리온) — 최대 8슬롯을 중복 없이 채움
const DEFAULT_CODES = ['005930', '000660', '035420', '051910', '006400', '035720', '207940', '068270']
// 그리드 단계 — 표시 종목 개수 선택지 (2×2, 3×2, 4×2)
const GRID_STEPS = [4, 6, 8] as const

// ── 관심종목 로드 (localStorage) ────────────────────────────────────────────────
// PortfolioPanel.loadWatchlist 와 동일 규약. 없으면 기본 대형주로 폴백.
function loadWatchlistCodes(): string[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY)
    if (!raw) return [...DEFAULT_CODES]
    const arr = JSON.parse(raw)
    if (Array.isArray(arr) && arr.length > 0) return arr.map(String)
    return [...DEFAULT_CODES]
  } catch {
    return [...DEFAULT_CODES]
  }
}

// ── 심볼 헬퍼 (OrderBook.tsx 규칙을 이 파일에 국소 복제 — 다른 파일 수정 금지) ────
// 업비트 KRW 마켓 심볼 추출: KRW-BTC | BTC/KRW | BTCKRW → BTC. USDT/6자리코드는 null.
function toUpbitSymbol(code?: string | null): string | null {
  if (!code) return null
  const c = code.trim().toUpperCase()
  if (!c) return null
  if (c.startsWith('KRW-')) return c.slice(4) || null
  if (c.includes('/')) {
    const [base, quote] = c.split('/')
    return base && quote === 'KRW' ? base : null
  }
  if (c.endsWith('USDT')) return null
  if (c.endsWith('KRW')) return c.slice(0, -3) || null
  if (/^\d{6}$/.test(c)) return null  // KRX 6자리 코드
  return c
}

function looksLikeUsdtCode(code?: string | null): boolean {
  if (!code) return false
  const c = code.trim().toUpperCase()
  return /^[A-Z]{2,6}USDT$/.test(c) || c.includes(':') || /\/USDT/.test(c)
}

function looksLikeKrwCryptoCode(code?: string | null): boolean {
  if (!code) return false
  const c = code.trim().toUpperCase()
  return c.startsWith('KRW-') || c.endsWith('/KRW')
}

// ── 자산군 판별 (OrderBook.tsx 와 동일 우선순위) ────────────────────────────────
// 인스턴스 자산군을 최우선으로 하되, 코드 형태로 코인 여부를 보조 판별한다.
// 코인(KRW) 셀 이름 — 어느 거래소의 호가인지를 이름에 적는다.
// 예전엔 `BTC (KRW)` 였다. 국내 거래소는 같은 코인도 가격이 갈리므로
// '어느 거래소' 를 안 적으면 고객은 자기 거래소의 호가로 읽는다(§178).
function coinCellName(sym: string, exchange: string): string {
  return `${sym}/KRW · ${krExchangeLabel(exchange)}`
}

function resolveMode(fromInstance: string | undefined, code: string): CellMode {
  if (fromInstance === 'crypto') return 'coin_kr'
  if (fromInstance === 'spot' || fromInstance === 'futures') return 'coin_global'
  if (fromInstance === 'us_stock' || fromInstance === 'stock') return 'stock'
  // 인스턴스 정보가 없으면 코드 형태로 판별
  if (looksLikeKrwCryptoCode(code)) return 'coin_kr'
  if (looksLikeUsdtCode(code)) return 'coin_global'
  return 'stock'
}

// `CellMode` 가 접어 버린 국내/미국 구분을 **안내 문구용으로만** 되살린다.
// ★모르면 `null` 이다★ 인스턴스가 없어 코드 형태로 'stock' 이 된 경우는 국내인지
// 미국인지 알 수 없다 — 그때 '키움 브리지' 를 말하면 원인을 지어내는 것이다(§178).
function stockAssetOf(fromInstance: string | undefined): StockOrderbookAsset {
  if (fromInstance === 'stock') return 'stock'
  if (fromInstance === 'us_stock') return 'us_stock'
  return null
}

// ── 셀 호가 상태 ────────────────────────────────────────────────────────────────
interface Level { price: number; volume: number }
interface CellQuote {
  name: string          // 종목명 (실데이터 우선, 없으면 코드/심볼). `title` 과 종목 선택에 쓰는 전문
  // 거래소를 **패널 상단이 대신 적을 때** 셀 헤더가 그리는 짧은 이름(심볼만).
  // 그리드 전체가 같은 거래소일 때만 쓴다(`globalGridExchangeLabel`) — 없으면 `name`.
  nameShort?: string
  price: number         // 현재가 (0 이면 시세 없음)
  asks: Level[]         // 매도호가 (오름차순 — 낮은가격 먼저). 빈 배열 = depth 없음
  bids: Level[]         // 매수호가 (내림차순 — 높은가격 먼저)
  state: 'loading' | 'ok' | 'empty' | 'error'  // empty=현재가만, ok=depth 있음
  synthetic: false      // 멀티호가는 절대 합성하지 않는다 (타입으로 고정)
  // 왜 호가를 못 받았는지 — state 가 'error'(현재가도 없음) 이거나 'empty'(현재가만
  // 살아 있음) 일 때 채운다. 없으면 사유를 지어내지 않는다.
  fail?: OrderbookFailText
  // 현재가를 **호가와 다른 거래소**가 줬을 때 그 표기 이름(`cellPriceFromTicker`).
  // 같은 거래소면 null — 셀 헤더가 이미 적고 있어 두 번 말하지 않는다.
  priceFrom?: string | null
  // 주식 셀에서 현재가만 오고 호가 단계가 없을 때의 안내 한 줄(`stockOrderbookState`).
  // ★국내와 미국을 갈라 말하려고 둔다★ `CellMode` 는 `stock` 과 `us_stock` 을 한 값으로
  // 접어 버려서(`resolveMode`) 셀은 자산군을 모른다. 접힌 채로는 미국주식 고객에게도
  // '키움 브리지' 를 말하게 된다 — 미국 호가의 출처는 브리지가 아니다.
  stockNote?: string
  // 이 셀의 현재가가 **지금 값이 아닐 때** 그 이름표(`stockPriceLabel`).
  // ★짝인 `OrderBook.tsx:322` 와 같은 한 벌이다★ 넓은 호가창은 밴드의 글자를
  // 「현재가」→「마지막 시세」로 갈아 끼우는데, 이 셀은 숫자만 내고 있었다 —
  // 같은 화면에서 한쪽은 멈춘 값이라 말하고 다른 쪽은 평소처럼 파랗게 떠 있었다.
  // 지금 값이면(`kind: 'live'`) **채우지 않는다** — 그 회의 셀은 종전 그대로다.
  priceLabel?: StockPriceLabelResult
  // 이 셀의 현재가에 대해 **서버가 직접 말해 준** 출처(`StockOrderbook.price_source`).
  // ★셀 안에서 쓰려고 두는 것이 아니다★ 셀은 이미 `priceLabel` 로 말하고 있다.
  // 이 칸은 **더블클릭으로 이 숫자를 넓은 호가창에 넘길 때** 그 서술을 함께 넘기려고
  // 둔다 — 안 넘기면 방금 「마지막 시세 · 일봉 종가」라고 읽은 숫자가 저쪽 밴드에서는
  // 「현재가」가 된다(백로그 ᵒᵇᵏ-c¹ᶜ²ᵃ¹).
  priceSource?: string | null
  // 이 셀의 **호가 5단계가 지금 값이 아닐 때** 그 머리 한 줄(`stockStaleBookHead`).
  // ★왜 생겼나 — 이 격자는 스냅샷을 ⟪지금 호가와 똑같은 얼굴로⟫ 그렸다★ 서버는
  // 실호가가 한 단계도 없으면 마지막 정규장 호가를 `stale: true` 로 내려주는데
  // (`routes/market.py get_orderbook`), 이 파일은 `stale`·`orderbook_saved_at` 을
  // **한 번도 읽지 않았다** — 짝인 넓은 호가창(`OrderBook.tsx`)은 그 자리에
  // 「지난 호가 · 지금 값이 아닙니다 · 9/16 15:20 기준」을 적고 있었다. 같은 화면의
  // 두 패널이 같은 원인에 다른 말을 하면 둘 중 하나는 고객에게 거짓이다(§178).
  // ★지금 값이면 채우지 않는다★ 그 회의 셀은 종전과 한 픽셀도 같다.
  staleBook?: StockStaleBookHead
}

const EMPTY_QUOTE = (name: string): CellQuote => ({
  name, price: 0, asks: [], bids: [], state: 'loading', synthetic: false,
})

// 브리지가 밝힌 사정 — 장 마감 표식과 **같은 회의** 잔고 사정을 같이 들고 다니는 한 덩어리.
// 둘을 떼어 넘기면 호출부가 하나만 넘기는 실수를 할 수 있다 — 표식만 넘기면
// 브리지가 죽은 회에도 마감 탓을 하게 된다(`stockOrderbookState` 머리말).
interface BridgeSituation {
  /** `useAppStore.bridgeMarketClosed` — 표식을 안 싣는 옛 브리지는 `null` 이다. */
  marketClosed: boolean | null
  /** 같은 회의 `useAppStore.balanceUnloadedReason`. */
  reason: BalanceUnloadedReason | null
  /**
   * `useAppStore.bridgeMarketSession` — 구간을 안 싣는 옛 브리지는 `null` 이다.
   * ★`marketClosed` 로는 개장 전을 가릴 수 없다★ 그 값은 TR 단락 스위치라 개장
   * 전에는 `false` 다(`broker_bridge/market_session.py`).
   */
  session: BridgeMarketSession
}

// ── 코인(KR) 셀 — 공유 폴러(`lib/cryptoQuoteHub.ts`)가 돌려준 결과를 셀 모양으로 바꾼다 ──
// ★왜 더는 직접 fetch 하지 않는가★ (2026-11-02 토니 지시)
// 이 셀은 메인 호가창(`OrderBook.tsx`)과 **같은 심볼**을 묻는 경우가 잦다(관심종목에
// 지금 보고 있는 코인이 들어 있을 때). 종전에는 두 패널이 각자 4초 타이머를 돌려
// 코인원/업비트에 같은 심볼을 두 번씩 물었다 — 8셀이면 분당 수백 요청까지 겹쳐 거래소가
// 429(레이트리밋)로 끊었다. 이제 심볼당 폴링은 `cryptoQuoteHub` 하나뿐이고, 이 함수는
// 그 결과를 셀 모양으로 바꾸기만 한다(새 네트워크 호출 없음) — 사유·문구는 한 글자도 안 바뀐다.
function cellQuoteFromKrOrderbook(sym: string, krExchange: string, res: KrOrderbookResult): CellQuote {
  // ★고객이 붙여 둔 거래소로 묻는다★ 예전엔 인자를 안 넘겨 기본값 'upbit' 로만 물었다 —
  // 빗썸·코인원 고객은 옆의 호가창(`OrderBook.tsx:135` 은 거래소를 넘긴다)과 다른
  // 거래소의 호가를 나란히 보면서 그것을 자기 거래소의 호가로 읽었다(§178).
  if (!res.ok) {
    return {
      name: coinCellName(sym, krExchange), price: 0, asks: [], bids: [],
      state: 'error', synthetic: false,
      fail: orderbookFailCellText(res, krExchangeLabel(krExchange)),
    }
  }
  const ob = res.book
  // 업비트 실호가 — asks 오름차순, bids 내림차순 (5단계만)
  const asks = ob.asks.slice(0, LEVELS).map((a) => ({ price: a.price, volume: a.quantity }))
  const bids = ob.bids.slice(0, LEVELS).map((b) => ({ price: b.price, volume: b.quantity }))
  // 현재가 추정 — 최우선 매수/매도 중간값 (표시용, 매매 아님)
  const bestAsk = asks[0]?.price ?? 0
  const bestBid = bids[0]?.price ?? 0
  const mid = bestAsk && bestBid ? (bestAsk + bestBid) / 2 : bestAsk || bestBid
  return { name: coinCellName(sym, krExchange), price: mid, asks, bids, state: 'ok', synthetic: false }
}

// ── 코인(글로벌 USDT) 셀 — 같은 이유로 호가는 공유 폴러를 쓴다 ───────────────────
// ★시세 보충만은 여전히 그때그때 한 번씩 부른다★ `fetchGlobalTickerAcross` 는
// "호가가 실패했을 때만" 부르던 종전 그대로다 — 이것까지 상시 구독으로 묶으면
// 호가가 멀쩡한 회에도 시세를 추가로 두드려 요청이 **늘어난다**(공유의 목적과 반대).
async function cellQuoteFromGlobalOrderbook(
  sym: string,
  globalExchange: string,
  exLabel: string,
  name: string,
  nameShort: string,
  res: GlobalOrderbookResult,
): Promise<CellQuote> {
  if (!res.ok) {
    const fail = orderbookFailCellText(res, exLabel)
    // ★호가가 없다고 현재가까지 지우지 않는다★ (백로그 조각 ㊿)
    // 현재가는 호가 중간값으로만 냈기 때문에, 호가가 실패하면 셀 헤더까지 `-` 가 됐다.
    // 시세는 **다른 라우트**(`/api/futures/ticker`)라 살아 있는 시각이 실제로 있다
    // (`coinmarket.ts` 실측: 같은 시각 binance 500 · okx 200). 있는 값을 없다고
    // 말하지 않는다(§178) — 다만 '호가는 없고 현재가만 있다' 는 것을 셀이 그대로 말한다.
    const px = cellPriceFromTicker(await fetchGlobalTickerAcross(sym, globalExchange), globalExchange)
    if (px) {
      return {
        name, nameShort, price: px.price, asks: [], bids: [],
        state: 'empty', synthetic: false, fail, priceFrom: px.fromLabel,
      }
    }
    return {
      name, nameShort, price: 0, asks: [], bids: [],
      state: 'error', synthetic: false,
      fail,
    }
  }
  const ob = res.book
  const asks = ob.asks.slice(0, LEVELS).map((a) => ({ price: a.price, volume: a.quantity }))
  const bids = ob.bids.slice(0, LEVELS).map((b) => ({ price: b.price, volume: b.quantity }))
  // 현재가 추정 — 최우선 매수/매도 중간값 (표시용, 매매 아님). KRW 셀과 같은 규칙.
  const bestAsk = asks[0]?.price ?? 0
  const bestBid = bids[0]?.price ?? 0
  const mid = bestAsk && bestBid ? (bestAsk + bestBid) / 2 : bestAsk || bestBid
  return { name, nameShort, price: mid, asks, bids, state: 'ok', synthetic: false }
}

// ── 주식 셀 호가 조회 (국내/해외, 합성 금지) ────────────────────────────────────
// ★코인과 분리했다(2026-11-02)★ 코인은 위 두 함수처럼 공유 폴러의 결과를 받기만
// 한다 — 이 함수만 이 패널 자신의 4초 타이머(`pollAll`)로 계속 네트워크를 두드린다.
// ★사유를 버리지 않는다★ 예전에는 `fetchStockOrderbook` 의 예외를 `catch` 로 삼켜
// `state:'error'` 만 냈고, 셀은 원인과 무관하게 '시세 연결 안 됨' 한 마디만 했다.
// 바로 옆 코인 셀은 같은 자리에서 사유를 갈라 말한다 — 주식만 남아 있었다.
async function fetchStockCellQuote(
  code: string,
  fromInstance: string | undefined,
  bridge: BridgeSituation,
): Promise<CellQuote> {
  const fallbackName = CODE_TO_NAME[code] ?? code
  {
    const res = await fetchStockOrderbookResult(code)
    if (!res.ok) {
      return {
        name: fallbackName, price: 0, asks: [], bids: [],
        state: 'error', synthetic: false,
        fail: stockOrderbookFailCellText(res),
      }
    }
    const ob = res.book
    const name = ob.stock_name || fallbackName
    const asks = (ob.asks ?? []).slice(0, LEVELS).map((a) => ({ price: a.price, volume: a.quantity }))
    const bids = (ob.bids ?? []).slice(0, LEVELS).map((b) => ({ price: b.price, volume: b.quantity }))
    const hasDepth = asks.length > 0 || bids.length > 0
    const price = ob.current_price ?? 0
    // 안내 문구는 짝인 `OrderBook.tsx` 와 **같은 한 벌**에서 가져온다. 두 패널이 같은
    // 원인에 다른 말을 하면 둘 중 하나는 고객에게 거짓이 된다(§178).
    const st = stockOrderbookState({
      hasStock: true,
      price,
      realLevelCount: asks.length + bids.length,
      assetClass: stockAssetOf(fromInstance),
      // ★장 마감이라 안 오는 호가를 「브리지 연결을 확인해주세요」로 뭉개지 않는다★
      // 짝인 `OrderBook.tsx:305` 와 **같은 두 인자**를 넘긴다 — 넣지 않으면
      // 같은 화면에서 넓은 호가창은 「장 마감」을, 이 셀은 「브리지를 확인하라」를
      // 나란히 말하게 된다 — 둘 중 하나는 고객에게 거짓이다(§178).
      marketClosed: bridge.marketClosed,
      bridgeReason: bridge.reason,
      // ★서버가 「왜 비었는지」를 보냈으면 그것을 쓴다★ 안 읽던 칸이다 — 브리지가
      // 애초에 없는 클라우드 고객에게 「키움 브리지 연결을 확인해주세요」라고 말하던
      // 자리를 서버가 아는 사유로 바꾼다(`stockOrderbookState.serverNotice`).
      serverNotice: ob.orderbook_notice,
    })
    // ★현재가의 이름표도 짝(`OrderBook.tsx:322`)과 같은 한 벌에서 가져온다★
    // 장이 끝났거나 아직 시작되지 않았으면 이 숫자는 「마지막 시세」다. 브리지가
    // 죽은 회에는 `stockPriceLabel` 이 스스로 아무 말도 하지 않는다(표식은 마지막으로
    // 성공한 `/balance` 응답의 것이라 끊긴 뒤에도 남는다).
    const pl = stockPriceLabel({
      assetClass: stockAssetOf(fromInstance),
      marketClosed: bridge.marketClosed,
      marketSession: bridge.session,
      bridgeReason: bridge.reason,
      // ★이 셀의 숫자는 «바로 이 응답의» `current_price` 다(`:281`)★ 그래서 서버가
      // 그 값에 대해 말해 준 출처를 그대로 붙일 수 있다. 짝인 넓은 호가창
      // (`OrderBook.tsx`)은 밴드 숫자가 store 의 `selectedStock.price` 라 — 브리지
      // WS 체결가가 같은 자리를 덮을 수 있다 — 같은 근거로 말할 수 없어 안 넘긴다.
      priceSource: ob.price_source,
    })
    return {
      name,
      price,
      asks,
      bids,
      state: hasDepth ? 'ok' : 'empty',   // depth 없으면 현재가만 (합성 금지)
      synthetic: false,
      stockNote: st.note ?? undefined,
      priceLabel: pl.kind === 'live' ? undefined : pl,
      // ★`priceLabel` 과 달리 `live` 회에도 그대로 싣는다★ 이 칸은 화면에 안 그린다 —
      // 더블클릭이 숫자와 **함께** 넘기는 서술이라, 서버가 말한 것을 있는 그대로 둔다.
      priceSource: ob.price_source ?? null,
      // ★스냅샷이면 그 사실을 셀까지 들고 온다★ 판정·글자는 짝인 넓은 호가창과
      // **같은 한 벌**(`stockStaleBookHead`)이고, 마감 여부를 가르는 두 인자도
      // 바로 위 `stockOrderbookState` 에 넘긴 그 둘이다 — 한 셀 안에서 「장마감」과
      // 「지난 호가」가 서로 다른 근거로 갈리면 둘 중 하나는 거짓이다(§178).
      staleBook: ob.stale
        ? stockStaleBookHead({
            marketClosed: bridge.marketClosed,
            bridgeReason: bridge.reason,
            savedAt: ob.orderbook_saved_at,
          })
        : undefined,
    }
  }
}

// ── 표시 포맷 ────────────────────────────────────────────────────────────────────
// 코인은 가격대마다 호가단위가, 종목마다 수량 크기가 달라 자릿수를 고정할 수 없다.
// 고정 4자리는 BTT 호가 30줄을 전부 '0.0004' 로, BTC 잔량 0.00004509 를 '0' 으로
// 만들었다 — 근거·실측값은 `lib/coinPriceText.ts` 에 있다.
// ★KRW 와 USDT 를 한 덩어리('코인')로 묶으면 안 된다★ 묶었더니 글로벌 셀의
// BTC/USDT 호가 80,250.5/.6/.7 이 전부 `80,251` 로 찍혔다 — 근거는 lib 머리말에.
const fmtPrice = (v: number, mode: CellMode) => cellPriceText(v, mode)
const fmtVol = (v: number, mode: CellMode) => cellQtyText(v, mode)

// ── 미니 호가창 셀 ────────────────────────────────────────────────────────────────
interface CellProps {
  code: string
  quote: CellQuote
  mode: CellMode
  // 거래소를 **패널 상단이 이미 적고 있는가**(백로그 조각 ㋵‴). 참이면 셀 헤더는
  // 심볼만 그린다 — 121px 셀에서 `BTC/USDT:USDT · OKX` 는 구조적으로 안 들어간다.
  hideExchange: boolean
  onChangeCode: (next: string) => void
}

function OrderbookCell({ code, quote, mode, hideExchange, onChangeCode }: CellProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(code)
  const setSelectedStock = useAppStore((s) => s.setSelectedStock)

  const commit = () => {
    const next = draft.trim()
    setEditing(false)
    if (next && next !== code) onChangeCode(next)
    else setDraft(code)  // 취소/무변경 — 원복
  }

  // 잔량 막대 스케일 — 셀 내 ★보이는 줄들 중 가장 두꺼운 칸★ 기준(매도·매수 함께).
  // ★종전에는 `Math.max(1, ...)` 였다★ 0 나눗셈을 막으려던 그 `1` 이 코인에서는
  //   ⟪기준 자체⟫ 가 됐다 — 가장 두꺼운 칸이 0.03 BTC 면 막대 최대 폭이 3% 다.
  //   주식은 잔량이 주식수(≥1)라 두 식이 같은 값이고 ★그림이 안 바뀐다★.
  //   짝인 넓은 호가창(`OrderBook.tsx:431`)·웹과 ★같은 한 벌★ 을 쓴다.
  const maxVol = orderbookDepthMax(quote.asks, quote.bids)
  const hasDepth = quote.state === 'ok' && (quote.asks.length > 0 || quote.bids.length > 0)

  return (
    <div className="multibook-cell-cq flex flex-col border border-navy-700 rounded-md bg-navy-900 overflow-hidden min-h-0">
      {/* 셀 헤더 — 종목명/코드 + 현재가 */}
      <div className="flex items-center justify-between gap-1 px-1.5 py-1 bg-navy-850 border-b border-navy-700 shrink-0">
        {editing ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit()
              if (e.key === 'Escape') { setDraft(code); setEditing(false) }
            }}
            className="w-full bg-navy-800 border border-navy-600 rounded px-1 py-0.5 text-xxs text-slate-200 font-mono focus:outline-none focus:border-blue-500"
            placeholder="종목코드"
          />
        ) : (
          <button
            className="flex-1 text-left truncate text-xxs font-semibold text-slate-200 hover:text-blue-400"
            title={`${quote.name} (${code}) — 클릭: 코드 변경 / 더블클릭: 선택`}
            onClick={() => { setDraft(code); setEditing(true) }}
            // ★숫자만 넘기면 방금 한 경고가 사라진다(백로그 ᵒᵇᵏ-c¹ᶜ²ᵃ¹)★ 이 셀이
            //   「마지막 시세 — 마지막 거래일의 일봉 종가입니다」라고 적어 둔 바로 그
            //   `current_price` 를 그대로 넘기면서, 넓은 호가창 밴드는 같은 숫자를
            //   「현재가」라 부르고 주문 폼(`orderPriceSeed`)은 그 값을 지정가 첫 값으로
            //   넣었다. 숫자와 **그 숫자에 대한 서버의 말**을 같이 넘긴다.
            onDoubleClick={() => setSelectedStock({
              code, name: quote.name, price: quote.price,
              change: 0, changeRate: 0, volume: 0,
            }, quote.priceSource)}
          >
            {hideExchange ? (quote.nameShort ?? quote.name) : quote.name}
          </button>
        )}
        {/* ★헤더에는 현재가를 다시 찍지 않는다★ 같은 값을 본문이 이미 그린다 —
          depth 가 있으면 현재가 밴드(아래)가, 없으면 본문 가운데 `text-sm` 이
          둘 다 `fmtPrice(quote.price, mode)` 를 그대로 찍는다. 그 중복이
          종목명을 굶어 좁은 배치에서 **이름 없이 가격만 보이는 칸**을 만들었다.
          실측(Chromium 오프스크린, `_preview_multibook_header.html`):
          · 셀폭 121px(호가열·주문열 드래그 최대 340·420 · 최소창 1280 · 8종목 4×2):
            5칸 중 **3칸** 잘렸다. `삼성바이오로직스` 필요 83 / 가진 **40px**(48%),
            글로벌 `BTC/USDT:USDT · OKX` 필요 127.1 / 가진 **47px**(37%).
          · 기본 배치 196px 에서도 글로벌 이름은 잘렸다(122/127.1).
          → 중복을 빼자 같은 실측에서 121px 잘림 **3칸 → 1칸**(글로벌 19자만 86% —
          `title` 로 전문이 읽힌다), 196px 은 **0칸**이 됐다. 헤더 높이는 그대로다. */}
      </div>

      {/* 본문 */}
      {/* ★조각 ㋿⁹⁰ 실측★ 이 갈래만 `min-h-0` 이 없었다 — 같은 셀의 형제 둘(:368 depth 있음 ·
          :423 depth 없음)은 둘 다 갖고 있다. `min-height:auto` 라 한 줄(좁은 셀에서는 두 줄)
          아래로 안 줄어드는데, 셀 루트(:317)가 `overflow-hidden` 이라 넘친 만큼은
          **스크롤바도 없이** 잘렸다. 그리드가 `overflow-auto`(:669)여도 소용없다 —
          `grid-rows-2` = `repeat(2, minmax(0,1fr))` 라 행 높이가 컨테이너에 묶여 안 늘어난다.
          하네스 `_measure_mbload.cjs` 96조합(폭 85/121/196/300 × 높이 40~140 × 배율 100~145%):
          **39개가 잘렸는데 스크롤도 없어 읽을 길이 없었고**, 배율 100%·기본 폭에서도 6개였다
          (최악 85x40 145% 에서 46.7px 밖). 그동안 이 칸은 시세를 기다리는 중이라는 말을
          한 마디도 못 하고 빈 채로 있었다.
          고침은 ㋿⁸⁶(호가창)·㋿⁸⁷(재무)·㋿⁸⁸(차트열)·㋿⁸⁹(투자분석)과 **같은 한 벌**이다 —
          `min-h-0 overflow-y-auto` 로 스크롤을 주고 가운데 정렬을 안쪽 `min-h-full` 로
          옮긴다(안 넘치면 0픽셀 변화). */}
      {quote.state === 'loading' && (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="min-h-full flex items-center justify-center text-xxs text-slate-500 px-2 text-center">
            호가 수신 중...
          </div>
        </div>
      )}

      {/* depth 있음 — 매도(위)/매수(아래) 5단계 + 잔량 막대 */}
      {hasDepth && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* ── 호가 행 배치 ──
              ★`grid-cols-2` 로 반씩 나누면 좁은 배치에서 가격이 잘린다★
              호가열·주문열은 드래그로 340·420px 까지 넓어진다(`store/useLayoutStore.ts:78·80`).
              최소 창폭 1280(`electron/main.ts`)에서 8종목(4×2)이면 셀폭
              (1280 − 340 − 420 − 16 `px-2` − 8 `p-1` − 12 `gap-1`) ÷ 4 = **121px**,
              테두리 2 · 행 `px-1` 8 을 빼면 안쪽이 **111px** 인데 반씩 나누면 가격 칸이
              **55px** 다. `80,250.9`(모노 12px, 9자 ≈ 58px)가 들어가지 않아
              **호가 10단계가 전부 `80,250…`** 으로 찍혔다 — 실측(Chromium, 121px 셀):
              가격 20칸 중 **10칸이 잘렸다**(필요 58 / 가진 57).
              → 반으로 나누지 않고 **가격이 제 폭을 갖게**(`shrink-0`) 하고 잔량이 남는 폭을
              쓰게 했다. 같은 실측에서 121px 잘림 **0칸**이 됐고(가격 57.6px + 잔량),
              행이 셀을 넘치지도 않는다. 국내 코인처럼 잔량이 긴 경우
              (`0.00004509`)는 잔량만 말줄임이 되므로 `title` 로 전체를 읽게 했다.
              ★행 높이는 안 늘렸다★ 한 셀에 10단계 + 현재가 밴드가 들어간다.
              미리보기: `_preview_multibook_title.html`(121·196px 전/후). */}
          {/* 매도호가 (파랑) — 높은 가격이 위로 오도록 역순 */}
          <div className="flex flex-col-reverse">
            {quote.asks.map((a, i) => {
              const vol = fmtVol(a.volume, mode)
              const volFull = cellQtyTitle(a.volume, mode)
              return (
                <div key={`a${i}`} className="relative flex items-center gap-1 text-xxs px-1 py-[1px]">
                  <div className="absolute left-0 top-0 bottom-0" style={{ ...orderbookDepthBarStyle(a.volume, maxVol), backgroundColor: DEPTH_SELL_FILL }} />
                  <span className="z-10 font-mono text-loss text-left shrink-0 whitespace-nowrap">{fmtPrice(a.price, mode)}</span>
                  <span className="z-10 text-slate-400 text-right ml-auto min-w-0 truncate" title={volFull}>{vol}</span>
                </div>
              )
            })}
          </div>
          {/* 현재가 밴드 — 지금 값이 아니면 파란 강조를 거두고 사유를 `title` 로 단다.
              ★이제는 이름표를 글자로도 말한다 — 넣기 전에 폭을 쟀다★ 직전 회차는
              「121px 에서 두 줄이 될 것」이라 보고 색과 `title` 까지만 했다. 실측
              (`_measure_multibook_band.cjs` · KRX 가격 5종 × 셀폭 2종)의 답:
              · 121px 셀: `1,050,000` 부터 필요 129.16 / 가진 113px → **정말로 두 줄**
                (밴드 23.8 → 43.59px). 그만큼 10단계 호가가 눌린다.
              · 196px 셀(기본 배치): 필요 123.69 / 가진 188px → **한 줄**, 밴드 23.8px 그대로.
              그래서 창 폭이 아니라 **그 셀이 실제로 받은 폭**으로 가른다
              (`.multibook-band-label`, `index.css` 의 컨테이너 쿼리 — 그 미만이면
              글자를 아예 안 그린다). 좁은 셀은 지금과 한 픽셀도 같고, 사유는 두 경우
              모두 이 `title` 이 말한다.
              ★그 기준값을 이번에 재서 내렸다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹)★ 종전 160px 은
              121·196 **두 점**만 보고 고른 값이었다. 110~200px 를 1px 씩 훑으니
              (`_measure_multibook_band_sweep.cjs`) 다섯 가격이 전부 한 줄이 되는 최소는
              **132px**(여유 0.31px)이고, 여유 8.31px 인 **140px** 을 기준으로 잡았다.
              셀폭 140~159px 로 끌어 쓰던 고객이 이제 이름표를 글자로 읽는다. */}
          {/* ★호가가 ⟪지금 값이 아니면⟫ 밴드 테두리부터 바뀐다★ 글자는 셀폭 140px
              미만에서 컨테이너 쿼리가 숨기므로(위 실측), 그 폭에서도 남는 신호가
              있어야 한다 — 색은 이 화면이 이미 쓰는 `warn` 하나다(새 색 0개).
              ★그 회의 겉모습만 바뀐다★ `staleBook` 이 없으면 아래 세 줄은 종전과
              한 글자도 같다. */}
          <div
            className={`px-1 py-[1px] text-center shrink-0 border-y ${
              quote.staleBook
                ? 'bg-warn/10 border-warn/30'
                : quote.priceLabel
                  ? 'bg-slate-600/10 border-slate-600/30'
                  : 'bg-blue-600/10 border-blue-600/30'
            }`}
            title={quote.staleBook
              ? `${quote.name} — ${quote.staleBook.text}${quote.priceLabel ? `
${quote.priceLabel.text} — ${quote.priceLabel.title}` : ''}`
              : quote.priceLabel
              ? `${quote.name} — ${quote.priceLabel.text}
${quote.priceLabel.title}`
              : undefined}
          >
            {/* ★스냅샷 회만 flex 한 줄로 바꾼다★ 「지난 호가 · 지금 값이 아닙니다 ·
                9/16 15:20 기준」은 30자 가까워, 종전의 inline 배치로는 셀폭 219px
                (플로팅 창 기본 900 · 4열)에서 밴드가 **두 줄**이 된다 — 이 파일이
                위에서 재어 둔 그 실패(밴드 23.8 → 43.59px · 그만큼 10단계가 눌린다)다.
                flex 한 줄 + `truncate` 로 밴드 높이를 종전에 묶고, 잘린 전문은 바로
                위 `title` 이 전부 말한다(이 셀이 사유를 말하는 그 방식).
                ★`.multibook-band-label` 은 그대로 쓴다★ flex 자식은 display 가
                블록화되므로 `display:inline` 이 `truncate` 를 막지 않고, 140px 미만의
                `display:none` 은 종전처럼 글자를 아예 안 그린다. */}
            {quote.staleBook ? (
              <span className="flex items-baseline justify-center gap-1 min-w-0">
                <span className={`font-mono font-bold text-xxs shrink-0 ${
                  quote.priceLabel ? 'text-slate-400' : 'text-blue-400'
                }`}>{fmtPrice(quote.price, mode)}</span>
                {/* 색 규칙은 짝인 넓은 호가창과 **같다** — 마감을 직접 잰 회만 회색,
                    모르는 회는 경고색이다(`OrderBook.tsx` · `stockStaleBookHead`). */}
                <span className={`multibook-band-label text-xxs truncate min-w-0 ${
                  quote.staleBook.marketClosed ? 'text-slate-400' : 'text-warn'
                }`}>{quote.staleBook.text}</span>
              </span>
            ) : (
            <>
            <span className={`font-mono font-bold text-xxs ${
              quote.priceLabel ? 'text-slate-400' : 'text-blue-400'
            }`}>{fmtPrice(quote.price, mode)}</span>
            {/* ★새 글자를 짓지 않는다★ 짝(`OrderBook.tsx:561`)이 이미 쓰는
                `stockPriceLabel().text` 를 같은 크기(`text-xxs`)·같은 색(`slate-500`)·
                같은 여백(`ml-1`)으로 그대로 낸다. 장중·미국주식·코인·브리지가 죽은
                회에는 `priceLabel` 이 `undefined`(`:314` — `kind === 'live'`)라 이 span
                자체가 없다: 그 화면은 종전과 한 글자도 같다.
                ★depth 가 없는 갈래(`:510`)에는 안 붙인다★ 거기는 「장 마감 후 —
                증권사가 10단계 호가를 더 보내지 않습니다」가 이미 글자로 서 있다
                (`stockNote`, `:549`). 같은 말을 두 번 하면 좁은 셀에서 줄만 눌린다. */}
            {quote.priceLabel && (
              <span className="multibook-band-label text-xxs text-slate-500 ml-1">
                {quote.priceLabel.text}
              </span>
            )}
            </>
            )}
          </div>
          {/* 매수호가 (빨강) — 높은 가격이 위로 (내림차순 그대로) */}
          <div className="flex flex-col">
            {quote.bids.map((b, i) => {
              const vol = fmtVol(b.volume, mode)
              const volFull = cellQtyTitle(b.volume, mode)
              return (
                <div key={`b${i}`} className="relative flex items-center gap-1 text-xxs px-1 py-[1px]">
                  <div className="absolute left-0 top-0 bottom-0" style={{ ...orderbookDepthBarStyle(b.volume, maxVol), backgroundColor: DEPTH_BUY_FILL }} />
                  <span className="z-10 font-mono text-profit text-left shrink-0 whitespace-nowrap">{fmtPrice(b.price, mode)}</span>
                  <span className="z-10 text-slate-400 text-right ml-auto min-w-0 truncate" title={volFull}>{vol}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* depth 없음 — 현재가만 정직하게 (합성 호가 생성 금지) */}
      {!hasDepth && quote.state !== 'loading' && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col items-center justify-center px-2 py-2 text-center gap-1">
          {quote.price > 0 ? (
            <>
              {/* depth 가 없는 셀도 같은 규칙이다 — 여기는 아래에 안내 줄이 이미 있어
                  글자를 더 넣지 않고 강조만 거둔다(사유는 `title`). */}
              <span
                className={`font-mono font-bold text-sm ${
                  quote.priceLabel ? 'text-slate-400' : 'text-blue-400'
                }`}
                title={quote.priceLabel
                  ? `${quote.name} — ${quote.priceLabel.text}
${quote.priceLabel.title}`
                  : undefined}
              >{fmtPrice(quote.price, mode)}</span>
              {quote.fail ? (
                // ★현재가는 있고 호가만 없다 — 그 둘을 갈라서 말한다★ 여기에 '브리지를
                // 연결하라' 고 적으면 사유가 다른데 같은 안내를 하는 것이다. 좁은 셀이라
                // 사유 제목만 두 줄까지 보이고, 전문은 마우스를 올리면 `title` 로 나온다.
                <div
                  className="max-h-full overflow-hidden flex flex-col gap-0.5"
                  title={`${quote.name} — ${quote.fail.title}
${quote.fail.detail}${quote.priceFrom ? `
현재가는 ${quote.priceFrom} 시세입니다.` : ''}`}
                >
                  <span
                    className={`text-xxs leading-tight line-clamp-2 ${
                      quote.fail.retryHelps ? 'text-slate-500' : 'text-warn'
                    }`}
                  >
                    {quote.fail.title}
                  </span>
                  {quote.priceFrom && (
                    // 헤더는 호가를 물은 거래소를 적는데 값은 다른 곳이 줬다 — 밝힌다.
                    <span className="text-xxs text-slate-600 leading-tight line-clamp-1">
                      현재가 {quote.priceFrom}
                    </span>
                  )}
                </div>
              ) : quote.stockNote ? (
                // ★주식은 국내/미국을 갈라 말한다★ 종전엔 둘 다 '브리지/거래소 연결 시
                // 표시' 한 문구였다 — 미국주식 고객에게 있지도 않은 키움 브리지를 걸라고
                // 읽히는 안내다. 문구는 짝인 `OrderBook.tsx` 와 같은 `stockOrderbookState`
                // 한 벌에서 온다. 셀이 좁아 두 줄까지 보이고 전문은 `title` 로 읽는다.
                <span
                  className="text-xxs text-slate-500 leading-tight line-clamp-2"
                  title={`${quote.name} — ${quote.stockNote}`}
                >
                  {quote.stockNote}
                </span>
              ) : (
                <span className="text-xxs text-slate-500 leading-tight">
                  호가 depth 는 브리지/거래소 연결 시 표시
                </span>
              )}
            </>
          ) : quote.fail ? ((() => {
            // ★쉬는 중이면 그 사실을 설명 문장에 **이어 붙인다 — 줄을 하나 더 만들지 않는다**★
            // 넓은 호가창(`OrderBook`)은 별도 줄로 낸다. 여기만 다른 이유는 실측이다:
            // 이 셀은 `max-h-full` 안의 flex 라 넘칠 때 **잘리는 게 아니라 줄들이 함께
            // 눌린다.** 3번째 줄을 만들면 사유(제목) 높이가 85x40 에서 10→7.2px,
            // 85x56 에서 18→13.6px, 110x64 에서 22→16.8px 로 깎여 **글자가 세로로 잘린다**
            // (`_measure_obpause.cjs` — 빌드된 CSS · 100/115/130/145%). 이어 붙이면
            // flex 항목 수가 그대로라 사유 줄의 기하는 **한 픽셀도 안 변한다**.
            // 좁은 셀에서 설명이 2줄로 잘리는 것은 종전과 같고, 전문은 `title` 로 읽는다.
            const pauseNote = orderbookRetryPauseNote(quote.fail)
            const detail = pauseNote ? `${quote.fail.detail} ${pauseNote}` : quote.fail.detail
            return (
              // ★셀이 좁아도 사유를 먼저 보여준다★ 창을 최소(360px)까지 줄이면 셀은
              // 85px 폭·40px 높이까지 작아진다. 그래서 제목·설명을 두 줄씩으로 자르고,
              // `max-h-full` 로 넘치는 쪽(설명)부터 잘리게 둔다 — 제목은 안 밀린다.
              // 잘린 전문은 마우스를 올리면 `title` 로 전부 보인다.
              <div
                className="max-h-full overflow-hidden flex flex-col gap-0.5"
                title={`${quote.name} — ${quote.fail.title}
${detail}`}
              >
                <span
                  className={`text-xxs leading-tight line-clamp-2 ${
                    // 기다려도 안 풀리는 사유(옛 서버)는 경고색 — '기다리면 된다'고 읽히면 안 된다.
                    quote.fail.retryHelps ? 'text-slate-400' : 'text-warn'
                  }`}
                >
                  {quote.fail.title}
                </span>
                <span className="text-xxs text-slate-600 leading-tight line-clamp-2">
                  {detail}
                </span>
              </div>
            )
          })()) : (
            <span className="text-xxs text-slate-500 leading-tight">
              {quote.state === 'error' ? '시세 연결 안 됨' : '시세 없음'}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

// ── 메인 — 멀티호가 그리드 ──────────────────────────────────────────────────────
export default function MultiOrderbook() {
  // ★값별 선택자로 읽는다★ `useAppStore()` 를 통째로 읽으면 스토어의 아무 값이나
  // 바뀔 때 이 화면이 다시 그려진다. 이 패널은 `orderBook`·`selectedStock` 을 한
  // 번도 안 읽는데(호가는 셀마다 직접 받아 `quotes` 에 둔다), 실측에서 호가·시세
  // 100 틱마다 각각 100 회씩 깨어났다 — 8슬롯 그리드라 그 깨움이 전부 헛것이다.
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)

  // 활성 인스턴스 자산군 (없으면 stock 취급) — 코인/주식 표시·포맷 분기에 사용
  const fromInstance = useMemo(() => {
    const active = instances.find((i) => i.id === activeInstanceId)
    return active?.assetClass ?? (active ? brokerAssetClass(active.brokerType) : undefined)
  }, [instances, activeInstanceId])

  // 국내 코인 호가를 어느 거래소에 물을지 — 활성 인스턴스의 증권사/거래소를 따른다.
  // `OrderBook.tsx` 가 쓰는 것과 같은 한 벌(`krExchangeFor`)이다.
  const krExchange = useMemo(() => {
    const active = instances.find((i) => i.id === activeInstanceId)
    return krExchangeFor(active?.brokerType)
  }, [instances, activeInstanceId])

  // 글로벌(USDT) 호가를 어느 거래소에 물을지 — `OrderBook.tsx:97` 과 같은 한 벌이다.
  // 두 패널이 다른 거래소에 물으면 같은 화면에서 서로 다른 호가벽을 나란히 보게 된다.
  const globalExchange = useMemo(() => {
    const active = instances.find((i) => i.id === activeInstanceId)
    return exchangeIdFor(active?.brokerType)
  }, [instances, activeInstanceId])

  // 표시 종목 개수 (그리드 단계). 기본 4(2×2).
  const [count, setCount] = useState<number>(4)

  // 종목 코드 목록 — 관심종목 초기화, 셀별 입력으로 변경 가능. count 만큼 슬롯 유지.
  const [codes, setCodes] = useState<string[]>(() => {
    const wl = loadWatchlistCodes()
    // 관심종목 + 기본 대형주를 '중복 없이' 이어붙여 8슬롯 채움 (같은 종목 반복 방지)
    const merged: string[] = []
    for (const c of [...wl, ...DEFAULT_CODES]) {
      if (c && !merged.includes(c)) merged.push(c)
    }
    return Array.from({ length: 8 }, (_, i) => merged[i] ?? DEFAULT_CODES[i % DEFAULT_CODES.length])
  })

  // ── 브리지 사정 (장 마감 표식 + 같은 회의 잔고 사정) ────────────────────────
  // 잔고 폴링이 이미 받아 둔 값이다. 이 패널이 따로 두드리지 않는다 — 새 요청 0건.
  const bridgeMarketClosed = useAppStore((s) => s.bridgeMarketClosed)
  const balanceUnloadedReason = useAppStore((s) => s.balanceUnloadedReason)
  // ★폴링 effect 의 deps 에 넣지 않는다★ 이 두 값은 잔고 폴링이 도는 동안 계속
  // 바뀌는데, deps 에 넣으면 그때마다 8슬롯 인터벌이 통째로 재설정되고 쉬던 셀의
  // `pausedUntilRef` 까지 풀린다(effect 첫 줄이 비운다). 저사양 PC 에서 분당 요청이
  // 늘어난다 — 그래서 ref 로 **최신값만** 읽는다.
  const bridgeMarketSession = useAppStore((s) => s.bridgeMarketSession)
  const bridgeRef = useRef<BridgeSituation>({ marketClosed: null, reason: null, session: null })
  bridgeRef.current = {
    marketClosed: bridgeMarketClosed, reason: balanceUnloadedReason, session: bridgeMarketSession,
  }

  // 셀별 호가 상태 (코드→호가). 초기값은 로딩.
  const [quotes, setQuotes] = useState<Record<string, CellQuote>>({})

  const visibleCodes = codes.slice(0, count)

  // ── 병렬 폴링 — 표시 종목 전체를 Promise.all 로 동시 조회 ──────────────────────
  const codesKey = visibleCodes.join(',')  // 종목 변경 감지용 안정 키
  // 폴링 정지 함수 보관 — setVisibleInterval 이 타이머와 리스너를 함께 정리한다
  const stopPollRef = useRef<(() => void) | null>(null)
  // 종목별 '다음 조회까지 쉬는 시각' — 기다려도 안 풀리는 사유(로그인 만료·옛 서버·
  // 시장 불일치)를 만난 셀만 5분 쉰다. ★셀별로 두는 이유★ 여기는 셀마다 타이머가
  // 있는 게 아니라 아래 effect 하나가 보이는 셀을 `Promise.all` 로 전부 친다 —
  // 타이머를 통째로 늦추면 멀쩡한 옆 셀의 호가까지 5분에 한 번이 된다.
  const pausedUntilRef = useRef<Record<string, number>>({})

  useEffect(() => {
    let cancelled = false

    // 종목·거래소가 바뀌면 쉬던 것을 즉시 푼다 — 옛 판단으로 새 셀을 막지 않는다.
    pausedUntilRef.current = {}

    // ★주식 셀만 돈다(2026-11-02)★ 코인 셀은 더 이상 이 타이머로 치지 않는다 —
    // 아래 별도 effect 가 공유 폴러(`cryptoQuoteHub`)를 구독해 받는다. 관심종목은
    // 보통 다른 종목이 섞여 있어 주식끼리의 중복은 코인만큼 크지 않다 — 그대로 둔다.
    const stockCodes = visibleCodes.filter((code) => resolveMode(fromInstance, code) === 'stock')

    const pollAll = async () => {
      const startedAt = Date.now()
      const results = await Promise.all(
        stockCodes.map(async (code) => {
          // ★말과 행동을 맞춘다★ 셀이 「다시 로그인하면 호가가 표시됩니다」·「앱을
          // 다시 켜도 달라지지 않습니다」라고 써 놓고 뒤에서 4초마다 같은 조회를
          // 계속 만들어 보내던 자리다(8슬롯이면 분당 120요청). 정지가 아니라 느린
          // 재확인이라 재로그인·서버 배포는 5분 안에 저절로 복구된다.
          if (orderbookPollPaused(pausedUntilRef.current[code] ?? 0, startedAt)) return null
          const q = await fetchStockCellQuote(code, fromInstance, bridgeRef.current)
          pausedUntilRef.current[code] = orderbookCellPauseUntilMs(q, Date.now())
          return [code, q] as const
        }),
      )
      if (cancelled) return
      const fresh = results.filter((r): r is readonly [string, CellQuote] => r !== null)
      if (fresh.length === 0) return   // 전부 쉬는 중 — 화면은 마지막 사유 그대로다
      setQuotes((prev) => {
        const next = { ...prev }
        for (const [code, q] of fresh) next[code] = q
        return next
      })
    }

    pollAll()
    // ★넓은 호가창(`OrderBook`)과 같은 규칙 — 두 패널이 갈라지지 않게 한 회차에서 함께 넣는다★
    // 주식 셀의 `auth` 사유는 「다시 로그인하면 호가가 표시됩니다」라고 말하면서 5분을 쉰다.
    // 재로그인 신호가 오면 쉬던 것을 전부 풀고 즉시 한 번 친다.
    // ★셀을 가리지 않고 다 푸는 이유★ 쉬는 시각만 들고 있고 **사유는 안 들고 있다**
    // (`pausedUntilRef` 는 `code → ms`). 재로그인은 하루에 몇 번이라, 코인 셀이 한 번 더
    // 헛치는 값보다 주식 셀이 5분 죽어 있는 값이 훨씬 비싸다.
    const onAuthToken = () => {
      pausedUntilRef.current = {}
      pollAll()
    }
    window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, onAuthToken)
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    stopPollRef.current = setVisibleInterval(pollAll, POLL_MS)

    return () => {
      cancelled = true
      window.removeEventListener(AUTH_TOKEN_CHANGED_EVENT, onAuthToken)
      if (stopPollRef.current !== null) {
        stopPollRef.current()
        stopPollRef.current = null
      }
    }
    // codesKey/count/fromInstance/krExchange/globalExchange 변경 시 인터벌 재설정
    // (언마운트 정리 포함)
    // ★krExchange·globalExchange 를 빼면 거래소를 바꿔도 옛 거래소 호가가 계속 폴링된다★
  }, [codesKey, count, fromInstance, krExchange, globalExchange])

  // ── 코인 셀 — 공유 폴러 구독(국내·글로벌) ────────────────────────────────────
  // ★타이머를 따로 안 돈다★ 위 `pollAll` 과 달리 이 effect 는 자기 `setVisibleInterval`
  // 을 만들지 않는다 — 구독만 하면 `cryptoQuoteHub` 가 심볼당 폴러 1개를 돌리고
  // (메인 호가창 등 다른 구독자와 공유), 새 값이 올 때마다 콜백으로 밀어준다.
  // ★재로그인 쉬는 로직도 여기서 안 다룬다★ 허브가 `AUTH_TOKEN_CHANGED_EVENT` 를
  // 전역에서 직접 듣고 쉬던 심볼을 전부 푼다 — 이 패널이 따로 할 일이 없다.
  useEffect(() => {
    let cancelled = false
    const unsubs: Array<() => void> = []

    for (const code of visibleCodes) {
      const mode = resolveMode(fromInstance, code)
      if (mode === 'coin_kr') {
        const sym = toUpbitSymbol(code)
        if (!sym) continue
        unsubs.push(subscribeKrOrderbook(sym, krExchange, (res) => {
          if (cancelled) return
          const q = cellQuoteFromKrOrderbook(sym, krExchange, res)
          setQuotes((prev) => ({ ...prev, [code]: q }))
        }))
      } else if (mode === 'coin_global') {
        const sym = toCcxtSymbol(code, globalCellMarket(fromInstance, code))
        if (!sym) continue
        const exLabel = exchangeDisplayName(globalExchange) ?? globalExchange
        const name = globalCellName(sym, exLabel)
        const nameShort = sym
        unsubs.push(subscribeGlobalOrderbook(sym, globalExchange, (res) => {
          if (cancelled) return
          void cellQuoteFromGlobalOrderbook(sym, globalExchange, exLabel, name, nameShort, res).then((q) => {
            if (cancelled) return
            setQuotes((prev) => ({ ...prev, [code]: q }))
          })
        }))
      }
    }

    return () => {
      cancelled = true
      unsubs.forEach((unsub) => unsub())
    }
  }, [codesKey, count, fromInstance, krExchange, globalExchange])

  // 셀 코드 변경 — 해당 슬롯만 교체, 이전 호가 캐시는 그대로 두고 재폴링 대기
  const changeCode = (index: number, next: string) => {
    setCodes((prev) => {
      const copy = [...prev]
      copy[index] = next
      return copy
    })
  }

  // 보이는 셀이 각각 어느 시장인지 — 상단 표기와 셀 렌더가 **같은 판단**을 쓴다.
  const visibleModes = visibleCodes.map((c) => resolveMode(fromInstance, c))
  // 거래소를 패널 상단에 한 번만 적을 수 있는가(백로그 조각 ㋵‴). 보이는 셀이 전부
  // 글로벌일 때만 — 섞여 있으면 `null` 이라 예전처럼 셀마다 적는다(§178).
  const gridExchange = globalGridExchangeLabel(
    visibleModes,
    exchangeDisplayName(globalExchange) ?? globalExchange,
  )

  // 그리드 컬럼 수 — 4/6/8 → 2열, 3열, 4열 (모두 2행)
  const cols = count / 2  // 4→2, 6→3, 8→4
  // 컬럼 폭은 `.multibook-grid`(index.css)가 `minmax(140px, 1fr)` 로 잡는다 —
  // 창을 좁혀도 셀이 140px 밑으로 눌리지 않는다(그 아래는 가로 스크롤).
  // ★`grid-cols-N` 을 쓰지 않는 이유★ 그 클래스는 `minmax(0,1fr)` 이라 하한이 없어,
  //   멀티호가를 '창'으로 띄우고 최소(360px)까지 줄이면 4열 셀이 84px 까지 눌렸다.
  // ★행 높이도 같은 클래스가 잡는다 — `grid-rows-2` 를 쓰지 않는 이유도 같다★
  //   그 클래스도 `minmax(0,1fr)` 이라 하한이 없어, 창 높이 597px 미만에서는
  //   셀 안 호가가 잘렸는데 `.depth` 가 `overflow-hidden` 이라 **스크롤로도 못 닿았다**
  //   (창 기본 560 에서 9단계 · 최소 220 에서 1단계). 실측·근거는 index.css 에.

  const canDec = count > GRID_STEPS[0]
  const canInc = count < GRID_STEPS[GRID_STEPS.length - 1]

  const stepCount = (dir: 1 | -1) => {
    setCount((c) => {
      const idx = GRID_STEPS.indexOf(c as (typeof GRID_STEPS)[number])
      const nextIdx = Math.min(GRID_STEPS.length - 1, Math.max(0, idx + dir))
      return GRID_STEPS[nextIdx]
    })
  }

  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-header shrink-0">
        <span className="text-xs font-semibold text-slate-300">멀티호가</span>
        <span className="text-xxs text-slate-500">
          {count}종목 · 실데이터{gridExchange ? ` · ${gridExchange}` : ''}
        </span>
      </div>

      {/* 그리드 본문 */}
      <div
        className="flex-1 min-h-0 grid multibook-grid gap-1 p-1 overflow-auto"
        style={{ '--multibook-cols': cols } as React.CSSProperties}
      >
        {visibleCodes.map((code, i) => {
          const quote = quotes[code] ?? EMPTY_QUOTE(CODE_TO_NAME[code] ?? code)
          return (
            <OrderbookCell
              key={`${code}-${i}`}
              code={code}
              quote={quote}
              mode={visibleModes[i]}
              hideExchange={gridExchange !== null}
              onChangeCode={(next) => changeCode(i, next)}
            />
          )
        })}
      </div>

      {/* 우하단 +/- — 표시 종목 개수 조절 (2×2 ↔ 3×2 ↔ 4×2) */}
      <div className="shrink-0 flex items-center justify-end gap-1 px-2 py-1 border-t border-navy-700">
        <span className="text-xxs text-slate-500 mr-1">
          {cols}×2
        </span>
        <button
          onClick={() => stepCount(-1)}
          disabled={!canDec}
          className="w-6 h-6 flex items-center justify-center rounded bg-navy-800 border border-navy-600 text-slate-300 text-xs hover:bg-navy-700 disabled:opacity-30 disabled:cursor-not-allowed"
          title="종목 줄이기"
        >
          −
        </button>
        <button
          onClick={() => stepCount(1)}
          disabled={!canInc}
          className="w-6 h-6 flex items-center justify-center rounded bg-navy-800 border border-navy-600 text-slate-300 text-xs hover:bg-navy-700 disabled:opacity-30 disabled:cursor-not-allowed"
          title="종목 늘리기"
        >
          +
        </button>
      </div>
    </div>
  )
}
