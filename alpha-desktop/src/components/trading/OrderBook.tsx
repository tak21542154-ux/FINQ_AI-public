// 호가창 (v11 — 2026-07-04)
//
// - stock(KRX·미국): bridge/WS 유입 + REST '마지막 정규장 호가' 스냅샷 — 합성 생성 금지
//   (2026-09-04: 현재가만 오면 20단계를 지어내던 자리다 — `lib/stockOrderbookState.ts`)
// - crypto(KR): /api/crypto/orderbook 업비트 실호가 폴링(4초) — 합성 생성 금지
// - spot/futures: /api/futures/orderbook 공개 ccxt 실호가 폴링(4초) — 합성 생성 금지
//   (2026-08-28: 라우트가 없어 '준비 중' 빈상태로 떠 있던 자리다)

import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { brokerAssetClass } from '../../types'
import { DEPTH_BUY_FILL, DEPTH_SELL_FILL } from '../../lib/chartTheme'
import { formatCoinPrice, formatCoinPriceIn, formatCoinQty } from '../../lib/coinPriceText'
import {
  krExchangeFor, KR_EXCHANGE_LABEL,
  toCcxtSymbol, exchangeIdFor, type CoinOrderbook, type GlobalOrderbookFailure,
  type KrOrderbookFailure,
} from '../../api/coinmarket'
import { useKrOrderbook, useGlobalOrderbook } from '../../hooks/useCryptoQuote'
import { stockQtyExact, stockQtyShort } from '../../lib/orderQtyText'
import { orderbookFailText } from '../../lib/orderbookFailText'
import { AUTH_TOKEN_CHANGED_EVENT, fetchStockOrderbookResult, type StockOrderbookFailure } from '../../api/backend'
import { stockOrderbookFailCellText } from '../../lib/stockOrderbookFailText'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { stockOrderbookState, stockStaleBookHead } from '../../lib/stockOrderbookState'
import { stockPriceLabel } from '../../lib/stockPriceLabel'
import { orderbookPriceBand, PRICE_BAND_NO_PRICE_TEXT } from '../../lib/orderbookPriceBand'
import { orderbookRetryPauseMs, orderbookPollPaused, orderbookRetryPauseNote } from '../../lib/orderbookPollPlan'
import { nextRestPriceFill, type RestPriceOwn } from '../../lib/orderbookRestPriceFill'
import { orderbookDepthMax, orderbookDepthBarStyle } from '../../lib/orderbookDepthScale'

// ★코인 호가 폴링은 더 이상 이 컴포넌트가 직접 돌리지 않는다(2026-11-02)★
// 심볼당 폴러는 `lib/cryptoQuoteHub.ts` 하나뿐이고, 멀티호가·차트·종목바와 공유한다.
// 주기(4초)는 그 허브의 `CRYPTO_QUOTE_POLL_MS` 가 유일한 정의처다.

// ★호가단위표(`getTick`)를 지웠다★ 이 표는 오직 **없는 호가를 지어내는 데에만**
// 쓰였다(현재가 ± tick×n 으로 20단계를 만들었다). 판정·문구는
// `lib/stockOrderbookState.ts` 로 옮겼고 근거는 그 파일에 적어 두었다.

// 업비트 KRW 마켓 심볼 추출: KRW-BTC | BTC | BTC/KRW | BTCKRW → BTC (USDT 계열은 null)
function toUpbitSymbol(code?: string | null): string | null {
  if (!code) return null
  const c = code.trim().toUpperCase()
  if (!c) return null
  if (c.startsWith('KRW-')) return c.slice(4) || null
  if (c.includes('/')) {
    const [base, quoteCur] = c.split('/')
    return base && quoteCur === 'KRW' ? base : null
  }
  if (c.endsWith('USDT')) return null
  if (c.endsWith('KRW')) return c.slice(0, -3) || null
  if (/^\d{6}$/.test(c)) return null  // KRX 코드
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

/**
 * 빈상태·조회 실패 사유를 그리는 자리. 열 곳이 같은 상자를 쓴다.
 *
 * ★`min-h-0` 이 없으면 이 상자는 패널을 뚫고 자란다★ 부모는
 * `TradingScreen.tsx:236` 의 **고정 높이 + `overflow-hidden`** 래퍼다(둘 다 켜지면
 * `minHeight:120`). `flex-1` 만 걸면 flex 항목의 `min-height:auto` 가 내용만큼
 * 밀어 올려, 넘친 만큼이 **스크롤바도 없이 잘려 나간다.**
 * 실측(2026-09-04, 조각 ㋿⁸⁶ — Electron 오프스크린 + 빌드된 실제 CSS,
 * 폭 140~340 × 높이 120~220 × 배율 100~145%, `_measure_obwide.cjs`):
 * 고치기 전 120개 조합 중 **75개에서 마지막 줄이 잘리고 49개는 아예 안 보였다.**
 * 배율 100%·기본 폭에서도 났다(140x120 100% 에서 마지막 줄 전체가 사라짐).
 * ★`overflow-y-auto` 를 함께 둔 이유★ 좁은 폭에서 문장이 여러 줄로 접히면
 * 아무리 줄여도 안 들어가는 조합이 남는다 — 그때 **읽을 길**은 남겨야 한다.
 * ★`min-h-full` 은 가운데 정렬을 지키려고 있다★ 안 넘칠 때의 화면은 종전과 같고,
 * 넘칠 때만 위에서부터 쌓여 스크롤된다(`items-center` 만 두면 넘친 윗부분을
 * 스크롤로도 못 읽는다 — 그래서 안쪽에서 정렬한다).
 */
function OrderBookNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-3 text-xxs text-slate-500">
      <div className="min-h-full flex flex-col items-center justify-center text-center py-1">
        {children}
      </div>
    </div>
  )
}

/**
 * 호가 행 한 줄. **레이아웃은 종전 `div` 그대로다** — 오프스크린 실측
 * (`_measure_obkey.cjs`: 열 폭 140~340px[`useLayoutStore.ts:77` 클램프] x 배율
 * 100/115/130/145% x 잔량 짧은것/긴것 x 매도/매수 = **80조합**)에서 행 높이·잔량바
 * 폭/위치·가격 칸·잔량 칸이 **80/80 전부 0.00px 차이**였다(Tailwind preflight 가
 * button 의 UA 기본값 font/border/background/padding 을 이미 되돌려 둔다).
 * 그래서 `role="button"`+`tabIndex` 우회가 아니라 진짜 `button` 으로 갔다.
 * 더한 것은 `w-full text-left`(button 이 기본으로 가운데 정렬·내용폭이라 종전 모양을
 * 지키려고 되돌리는 값)와 `focus-visible`(box-shadow 라 자리를 안 차지한다) 뿐 —
 * 이제 마우스 없이 Tab·Enter 로도 호가를 고를 수 있다. 모의투자 호가창과 같은 한 벌이다
 * (`PaperTradingPanel.tsx` `BOOK_ROW_CLASS`).
 */
const BOOK_ROW_CLASS =
  'relative grid grid-cols-[1.25fr_1.5fr_1.25fr] items-center text-xxs px-2 py-0.5 w-full text-left ' +
  'hover:bg-navy-800 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-alpha-500'

export default function OrderBook() {
  // ★이 패널은 호가 틱으로 깨어나는 것이 옳다 — 그런데 잔고 폴링으로도 깨어났다★
  // (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗⁗ᵃ⁗) 통째 읽기 한 줄은 스토어의 아무 값이나 바뀌면
  // 깨어난다. `useBridgePortfolio` 는 **1초마다** 세터 아홉 개를 부르는데
  // (`setPositions`·`setOrders`·`setDeposit` …) 그중 이 패널이 읽는 값은
  // `bridgeMarketClosed`·`bridgeMarketSession`·`balanceUnloadedReason` 셋뿐이고
  // 그 셋은 대개 안 바뀐다. 실측(react-dom 렌더 수, 호가 0틱):
  // 잔고 폴링 100 회 → 통째 100 회 / 선택자 **0 회**. 호가·시세 틱 몫은 둘 다 100 회로
  // **그대로다** — 지운 것은 헛깨움뿐이다.
  const orderBook = useAppStore((s) => s.orderBook)
  const selectedStock = useAppStore((s) => s.selectedStock)
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const setStrategyEntryPrice = useAppStore((s) => s.setStrategyEntryPrice)
  const setOrderTab = useAppStore((s) => s.setOrderTab)
  const bridgeMarketClosed = useAppStore((s) => s.bridgeMarketClosed)
  const bridgeMarketSession = useAppStore((s) => s.bridgeMarketSession)
  const balanceUnloadedReason = useAppStore((s) => s.balanceUnloadedReason)
  // ★밴드의 숫자가 «어디서 온 것인지» 를 이제 store 가 말한다(백로그 ᵒᵇᵏ-c¹ᶜ²ᵃ¹)★
  //   여태 이 자리는 숫자만 있어서, 서버가 「이건 일봉 종가다」라고 해 준 말을 붙일
  //   근거가 없었다 — 브리지 WS 체결가가 같은 자리를 덮을 수 있기 때문이다.
  //   `setSelectedStock` 의 출처 인자는 기본값이 `null` 이라 WS 갈래는 이 칸을 비운다.
  const selectedStockPriceSource = useAppStore((s) => s.selectedStockPriceSource)
  // ★코인 갈래의 밴드가 읽는 칸 — 머리(`StockInfoBar`)가 이미 받아 둔 현재가다★
  //   코인은 `selectedStock.price` 를 채우는 자리가 0곳이라(`lib/coinHeadQuote`의 결정)
  //   이 칸이 없으면 밴드가 「0」을 현재가로 적는다. 새 요청은 0건이다.
  const coinHeadPrice = useAppStore((s) => s.coinHeadPrice)
  const price = selectedStock?.price ?? 0
  // ★이 패널이 직접 친 REST 응답의 현재가를 이제 버리지 않는다(백로그 ᵒᵇᵏ-c¹ᶜ²ᵃ¹ˣ)★
  //   써도 되는 회인지·WS 체결가를 덮는 것은 아닌지의 판정은 화면에서 뗐다 —
  //   근거와 규칙은 `lib/orderbookRestPriceFill.ts` 에 있다. 여기 ref 는 «우리가
  //   마지막으로 써 넣은 값» 하나뿐이고, 그것이 그대로 남아 있을 때만 다시 쓴다.
  const restPriceOwn = useRef<RestPriceOwn>(null)

  // 호가(가격) 클릭 → 전략매매 진입가 프리필 + 전략매매 탭으로 이동 (구 알파식 흐름)
  const pickPrice = (p: number) => {
    if (p > 0) {
      setStrategyEntryPrice(p)
      setOrderTab('strategy')
    }
  }

  // ── 자산군 판별 — OrderPanelRouter 와 동일 우선순위 ─────────────────────────
  const active = instances.find((i) => i.id === activeInstanceId)
  const fromInstance = active?.assetClass ?? (active ? brokerAssetClass(active.brokerType) : undefined)

  let mode: 'stock' | 'coin_kr' | 'coin_global' = 'stock'
  if (fromInstance === 'crypto') mode = 'coin_kr'
  else if (fromInstance === 'spot' || fromInstance === 'futures') mode = 'coin_global'
  else if (fromInstance === 'us_stock' || fromInstance === 'stock') mode = 'stock'
  else {
    if (looksLikeKrwCryptoCode(selectedStock?.code)) mode = 'coin_kr'
    else if (looksLikeUsdtCode(selectedStock?.code)) mode = 'coin_global'
  }

  const upbitSymbol = mode === 'coin_kr' ? toUpbitSymbol(selectedStock?.code) : null
  // 활성 인스턴스 거래소 (coin_kr: upbit|bithumb|coinone). 코인원 인스턴스면 코인원 시세.
  const krExchange = mode === 'coin_kr' ? krExchangeFor(active?.brokerType) : 'upbit'
  // 글로벌(USDT) — ccxt 통일 심볼. ★콜론 유무가 시장을 정한다★ 현물 인스턴스에
  // 콜론을 붙이면 백엔드가 무기한 선물 호가를 돌려준다(`market_type_for`).
  const globalMarket: 'spot' | 'futures' = fromInstance === 'futures' ? 'futures' : 'spot'
  const globalSymbol = mode === 'coin_global'
    ? toCcxtSymbol(selectedStock?.code ?? '', globalMarket)
    : null
  const globalExchange = exchangeIdFor(active?.brokerType)

  // ── 코인(KR) 실호가 폴링 ─────────────────────────────────────────────────────
  const [coinBook, setCoinBook] = useState<CoinOrderbook | null>(null)
  const [coinBookState, setCoinBookState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')
  // 글로벌 호가 실패 사유 — 화면이 '연결 안 됨' 한 마디로 뭉뚱그리지 않게 한다.
  const [globalFail, setGlobalFail] = useState<GlobalOrderbookFailure | null>(null)
  // KRW 호가도 같다 — 업비트/빗썸/코인원이 안 뜰 때 사유가 서로 다르다.
  const [krFail, setKrFail] = useState<KrOrderbookFailure | null>(null)
  // #11: 주식 실시간 호가(WS store)가 비었을 때 REST로 '마지막 정규장 호가' 스냅샷을 받아온다.
  const [restSnap, setRestSnap] = useState<{ asks: { price: number; volume: number }[]; bids: { price: number; volume: number }[]; stale: boolean; savedAt: string | null } | null>(null)
  // ★조회 실패 사유★ 예전에는 `catch { /* 미연결 — 조용히 */ }` 로 통째로 버렸다.
  // 그래서 로그인이 만료된 고객에게도 화면은 '키움 브리지 연결을 확인해주세요' 라고
  // 말했다 — 브리지를 아무리 켜도 안 풀리는 자리다. 멀티호가 셀은 이미 사유를
  // 갈라 말하는데(`281de4ef7`) 넓은 화면인 이쪽만 남아 있었다.
  const [stockFail, setStockFail] = useState<StockOrderbookFailure | null>(null)
  // ★200 인데 단계가 0 일 때 서버가 실어 보낸 사유(`orderbook_notice`)★ 여태 이 칸을
  // 아무도 읽지 않아, 화면은 국내주식이면 무조건 「키움 브리지 연결을 확인해주세요」라고
  // 했다 — 브리지가 애초에 없는 클라우드 고객에게는 아무리 해도 안 풀리는 지시다.
  const [stockNotice, setStockNotice] = useState<string | null>(null)
  const storeHasStockBook = orderBook.askPrices.length > 0 || orderBook.bidPrices.length > 0
  useEffect(() => {
    if (mode !== 'stock' || storeHasStockBook || !selectedStock?.code) {
      setRestSnap(null)
      setStockFail(null)   // 화면을 떠나면 지난 사유가 남지 않게 한다 (코인 갈래와 같은 규칙)
      setStockNotice(null)
      restPriceOwn.current = null   // 다른 종목의 소유 기록을 들고 가지 않는다
      return
    }
    let cancelled = false
    // 기다려도 안 풀리는 사유(로그인 만료·옛 서버)일 때 다음 조회까지 쉬는 시각.
    // ★화면에 하던 말과 행동을 맞춘다★ 근거·기간은 `lib/orderbookPollPlan.ts`.
    let pausedUntil = 0
    const load = async () => {
      if (orderbookPollPaused(pausedUntil, Date.now())) return
      const r = await fetchStockOrderbookResult(selectedStock.code)
      if (cancelled) return
      if (!r.ok) {
        // 합성으로 채우지 않는다 — 대신 **왜** 못 받았는지를 그대로 말한다.
        setRestSnap(null)
        setStockFail(r)
        setStockNotice(null)   // 조회 자체가 실패한 회는 지난 회의 사유를 끌고 가지 않는다
        pausedUntil = Date.now() + orderbookRetryPauseMs(stockOrderbookFailCellText(r))
        return
      }
      setStockFail(null)
      pausedUntil = 0
      const book = r.book
      // ★서버가 말한 사유를 버리지 않는다★ 값이 있으면 서버가 `null` 로 보낸다.
      setStockNotice(book.orderbook_notice ?? null)
      // ★현재가도 버리지 않는다★ 브리지가 없는 클라우드 고객이 **검색으로** 종목을
      //   고르면 store 의 `price` 는 `0` 이라(검색은 0 을 넣고 WS 틱을 기다린다)
      //   밴드가 아예 안 뜨고 주문 폼 가격 칸도 씨앗을 못 받는데, 같은 화면의
      //   멀티호가 셀은 **이 응답의 숫자**를 보여 주고 있었다 — 한 화면이 두 답을 했다.
      //   숫자만 넘기지 않는다: 그 숫자에 대한 서버의 말(`price_source`)을 짝으로
      //   넣어야 밴드가 「마지막 시세 — … 일봉 종가」라고 말할 수 있다(§178).
      {
        const cur = useAppStore.getState()
        const sel = cur.selectedStock
        const fill = nextRestPriceFill({
          code: selectedStock.code,
          currentPrice: book.current_price,
          priceSource: book.price_source,
          selected: sel ? { code: sel.code, price: sel.price } : null,
          selectedSource: cur.selectedStockPriceSource,
          own: restPriceOwn.current,
        })
        restPriceOwn.current = fill.own
        if (fill.write && sel) cur.setSelectedStock({ ...sel, price: fill.price }, fill.source)
      }
      if ((book.asks?.length || book.bids?.length)) {
        setRestSnap({
          asks: book.asks.map((a) => ({ price: a.price, volume: a.quantity })),
          bids: book.bids.map((b) => ({ price: b.price, volume: b.quantity })),
          stale: !!book.stale,
          // ★언제 받아 둔 호가인가★ 서버가 스냅샷 갈래에서만 싣는다. 없으면 `null` —
          //   옛 서버에는 이 칸이 없고, 모르는 시각을 지어내지 않는다(§178).
          savedAt: book.orderbook_saved_at ?? null,
        })
      } else {
        // 조회는 됐는데 단계가 비었다 — 이건 실패가 아니라 '브리지 미연결'이다.
        // 그 갈래의 문구는 `stockOrderbookState` 의 `no_book` 이 이미 갖고 있다.
        setRestSnap(null)
      }
    }
    load()
    // ★고객이 시킨 대로 했으면 기다리게 하지 않는다★ 이 갈래의 `auth` 사유는 화면에
    // 「다시 로그인하면 호가가 표시됩니다」라고 말하면서 `retryHelps:false` 라 5분을 쉰다
    // (`lib/orderbookPollPlan.ts`). 그래서 재로그인 신호가 오면 쉬는 것을 즉시 풀고 바로 친다 —
    // 안 그러면 로그인해 놓고 최대 5분을 빈 호가창 앞에서 기다린다.
    const onAuthToken = () => { pausedUntil = 0; load() }
    window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, onAuthToken)
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(load, 10_000)
    return () => {
      cancelled = true
      window.removeEventListener(AUTH_TOKEN_CHANGED_EVENT, onAuthToken)
      stop()
    }
  }, [mode, storeHasStockBook, selectedStock?.code])

  // ── 코인(KR) 실호가 — 공유 폴러 구독(`lib/cryptoQuoteHub.ts`) ─────────────────
  // ★더 이상 이 컴포넌트가 직접 두드리지 않는다★ 같은 심볼을 멀티호가·종목바·차트가
  // 동시에 구독할 수 있다 — 실제 네트워크 호출은 심볼당 1개뿐이다(2026-11-02).
  const krOrderbookRes = useKrOrderbook(mode === 'coin_kr' ? upbitSymbol : null, krExchange)
  useEffect(() => {
    if (mode !== 'coin_kr' || !upbitSymbol) {
      setCoinBook(null)
      setCoinBookState('idle')
      setKrFail(null)   // 화면을 떠나면 지난 사유가 남지 않게 한다
      return
    }
    if (krOrderbookRes === null) {
      setKrFail(null)
      setCoinBookState('loading')
      return
    }
    if (krOrderbookRes.ok) {
      setCoinBook(krOrderbookRes.book)
      setKrFail(null)
      setCoinBookState('ok')
    } else {
      // 503/실패 — 합성 호가로 채우지 않는다 (정직한 빈상태). 대신 왜 못 받았는지 말한다.
      setCoinBook(null)
      setKrFail(krOrderbookRes)
      setCoinBookState('error')
    }
  }, [mode, upbitSymbol, krOrderbookRes])

  // ── 코인(글로벌 USDT) 실호가 — 같은 공유 폴러, 같은 모양 ─────────────────────
  const globalOrderbookRes = useGlobalOrderbook(mode === 'coin_global' ? globalSymbol : null, globalExchange)
  useEffect(() => {
    if (mode !== 'coin_global' || !globalSymbol) {
      setGlobalFail(null)   // 화면을 떠나면 지난 사유가 남지 않게 한다
      return
    }
    if (globalOrderbookRes === null) {
      setCoinBookState('loading')
      return
    }
    if (globalOrderbookRes.ok) {
      setCoinBook(globalOrderbookRes.book)
      setGlobalFail(null)
      setCoinBookState('ok')
    } else {
      // 합성 호가로 채우지 않는다 — 대신 왜 못 받았는지를 그대로 말한다.
      setCoinBook(null)
      setGlobalFail(globalOrderbookRes)
      setCoinBookState('error')
    }
  }, [mode, globalSymbol, globalOrderbookRes])

  // ── stock(KRX·미국): 호가를 그릴지 · 없으면 무엇을 해야 하는지 ───────────────
  // ★판정을 화면에서 뗐다★ 근거·문구는 `lib/stockOrderbookState.ts` 에 있다.
  // 예전에는 '현재가가 있는데 호가가 없다'(`no_book`)는 갈래가 아예 없어서 그
  // 자리를 합성 호가가 메웠다.
  // 호가 안내와 현재가 밴드 이름표가 **같은 자산군 판정**을 본다 — 한 화면에서
  // 「장 마감 후」와 「현재가」가 동시에 나오면 그중 하나는 고객에게 거짓이다.
  const stockAsset = fromInstance === 'us_stock' ? 'us_stock'
    : fromInstance === 'stock' ? 'stock' : null

  // 정지된 호가창 머리 한 줄 — 「장마감」은 **직접 잰 회에만** 말한다(§178).
  // 「지난 호가」가 **얼마나** 지난 것인지도 같은 한 벌이 이어 붙인다(모르면 0글자).
  // ★이 한 벌을 멀티호가 셀이 같이 쓴다★ 두 패널이 각자 이으면 한쪽이 바뀔 때
  //   다른 쪽이 조용히 어긋난다(`lib/stockOrderbookState.stockStaleBookHead`).
  const staleHead = stockStaleBookHead({
    marketClosed: bridgeMarketClosed,
    bridgeReason: balanceUnloadedReason,
    savedAt: restSnap?.savedAt,
  })
  const stockState = useMemo(() => stockOrderbookState({
    hasStock: !!selectedStock?.code,
    price,
    // **실제로 받은** 단계만 센다 — 브리지 WS(store) 또는 REST 스냅샷.
    realLevelCount:
      orderBook.askPrices.length + orderBook.bidPrices.length
      + (restSnap ? restSnap.asks.length + restSnap.bids.length : 0),
    assetClass: stockAsset,
    fail: stockFail,
    // ★장 마감이라 호가가 안 오는 회를 「브리지 연결을 확인해주세요」로 뭉개지 않는다★
    // (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶) 표식은 잔고 폴링이 이미 받아 둔 것이고, 같은 회의
    // 잔고 사정을 함께 넘겨 **브리지가 죽은 회에는 이 말을 하지 않는다**.
    marketClosed: bridgeMarketClosed,
    bridgeReason: balanceUnloadedReason,
    // ★짝인 `MultiOrderbook.tsx` 와 같은 인자다★ 한쪽만 넘기면 같은 화면에서 넓은
    // 호가창과 멀티 셀이 같은 원인에 다른 말을 한다(§178).
    serverNotice: stockNotice,
  }), [selectedStock?.code, price, orderBook, restSnap, fromInstance, stockFail,
    bridgeMarketClosed, balanceUnloadedReason, stockNotice])

  // ── 현재가 밴드의 이름표 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′) ────────────────────────────────
  // ★판정을 화면에서 뗐다★ 근거·문구는 `lib/stockPriceLabel.ts` 에 있다.
  //   정규장이 끝난 뒤에도 「현재가」라 적혀 있으면, 고객은 멈춘 값으로 지정가를
  //   잡는다(`orderPriceSeed` 가 이 값을 주문 가격 칸의 첫 값으로 넣는다).
  //   ★새 요청 0건★ 두 표식은 잔고 폴링이 이미 받아 둔 값이다.
  //   ★개장 전도 같은 사정이다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ)★ 그때는 마감 표식이 `false` 라
  //   위 갈래에 걸리지 않는데, 화면의 숫자는 **어제 종가**다. 구간 표식만이 근거다.
  const priceLabel = useMemo(() => stockPriceLabel({
    assetClass: stockAsset,
    marketClosed: bridgeMarketClosed,
    marketSession: bridgeMarketSession,
    bridgeReason: balanceUnloadedReason,
    // ★이제 넘길 수 있다 — 그 숫자를 넣은 쪽이 출처를 같이 넣기 때문이다★
    //   멀티호가 셀 더블클릭은 자기 REST 응답의 `current_price` 와 `price_source` 를
    //   **짝으로** 넣고, WS 체결가가 덮으면 그 칸이 `null` 로 비워진다. 그래서 이
    //   서술은 언제나 **지금 그린 그 숫자**에 대한 말이다(§178).
    priceSource: selectedStockPriceSource,
  }), [stockAsset, bridgeMarketClosed, bridgeMarketSession, balanceUnloadedReason,
    selectedStockPriceSource])

  // ── 현재가 밴드가 적을 것 (조각 `ᵈʳᵛ-ᵒᵇᵏᶜᵒᴵⁿᵇᵃⁿᵈ`) ────────────────────
  // ★주식은 한 글자도 안 바뀜다★ 코인만 갈라 다룬다 — 그 갈래는 `selectedStock.price`
  //   가 구조적으로 언제나 `0` 이라 여태 진짜 호가 30줄 한가운데에 「0 현재가」를
  //   굵게 적었다. 판정·문구는 `lib/orderbookPriceBand.ts` 에 있다(그 머리말에 근거).
  const band = useMemo(() => orderbookPriceBand({
    mode,
    stockPrice: price,
    stockLabel: priceLabel,
    coinMemo: coinHeadPrice,
    code: selectedStock?.code,
  }), [mode, price, priceLabel, coinHeadPrice, selectedStock?.code])

  // stock: 실시간 호가 → REST '마지막 정규장 호가' 스냅샷 순. **둘 다 없으면 비운다** —
  // 예전에는 여기서 20단계를 지어냈다(`stockOrderbookState.ts` 참고).
  const display = useMemo(() => {
    if (mode === 'coin_kr' || mode === 'coin_global') {
      // 코인 실호가 — 가격 폭이 커 매도 15 + 매수 15 = 30단계 표시 (합성 없음)
      const askPrices = (coinBook?.asks ?? []).slice(0, 15).map((a) => ({ price: a.price, volume: a.quantity }))
      const bidPrices = (coinBook?.bids ?? []).slice(0, 15).map((b) => ({ price: b.price, volume: b.quantity }))
      return { askPrices, bidPrices, stale: false }
    }
    if (orderBook.askPrices.length > 0 || orderBook.bidPrices.length > 0) {
      return { ...orderBook, stale: false }
    }
    // #11: 실시간 호가가 없으면 합성 대신 REST '마지막 정규장 호가' 스냅샷을 우선 사용.
    if (restSnap && (restSnap.asks.length > 0 || restSnap.bids.length > 0)) {
      return { askPrices: restSnap.asks, bidPrices: restSnap.bids, stale: restSnap.stale }
    }
    return { ...orderBook, stale: false }
  }, [mode, coinBook, orderBook, restSnap])

  // 잔량바 기준 — ★지금 보이는 줄들 중 가장 두꺼운 칸★ (매도·매수를 함께 견준다).
  // ★종전에는 `Math.max(1, ...)` 였다★ 0 으로 나누기를 막으려던 그 `1` 이 코인에서는
  //   ⟪기준 자체⟫ 가 됐다 — BTC 호가 한 칸은 1 BTC 를 한참 밑돌아(0.001~0.3), 가장
  //   두꺼운 칸이 0.03 이면 막대 최대 폭이 3% = 이 칸(31.25% ≈ 44~63px)에서 ★1~2px★
  //   이다. 주식은 잔량이 주식수(≥1)라 ★한 픽셀도 안 바뀐다★(두 식이 같은 값이다).
  //   잣대는 웹(`alpha-web-trading/src/lib/orderbookDepth.ts`)과 같은 한 벌이다.
  const maxVol = orderbookDepthMax(display.askPrices, display.bidPrices)

  // 잔량 표기 — KRX 는 **축약한** 주식수(`123만`), 코인은 크기에 맞춘 소수 수량
  // (고정 4자리는 BTC 잔량 0.00004509 를 '0' 으로 만들었다 — coinPriceText.ts 참고)
  // ★주식만 줄인다★ 이 칸은 폭이 px 고정인데 글자가 rem 이라 배율에 커진다.
  // 맨몸 `toLocaleString()` 은 `1,234,567`(9자)을 그대로 보내 기본 200px·100% 에서도
  // 잘렸다(실측 근거·절사 규칙은 `lib/orderQtyText.ts`). 코인은 줄이면 값이 사라진다.
  const fmtVol = (v: number) =>
    mode === 'stock' ? stockQtyShort(v) : formatCoinQty(v)

  // hover 원값 — 축약이 버린 자릿수를 읽을 자리다. 표시값과 **갈라야** 한다.
  const fmtVolTitle = (v: number) =>
    mode === 'stock' ? stockQtyExact(v) : formatCoinQty(v)

  // 코인 가격은 가격대마다 호가단위가 달라 자릿수를 고정할 수 없다
  // (고정 4자리는 BTT 호가 30줄을 전부 '0.0004' 로 만들었다)
  // ★글로벌은 KRW 호가단위 표를 쓰면 안 된다★ USDT 값에 그 표를 걸면
  // 80,393.09 가 `80,393` 이 되고 PEPE 0.00000389 는 `0` 이 된다(실측 2026-08-28).
  const fmtPrice = (v: number) =>
    mode === 'coin_kr' ? formatCoinPrice(v)
      : mode === 'coin_global' ? formatCoinPriceIn(v, 'USDT')
        : v.toLocaleString()

  // 코인 모드 빈상태 여부
  const coinEmpty = mode !== 'stock' && coinBookState !== 'ok'

  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-header shrink-0">
        <span className="text-xs font-semibold text-slate-300">호가창</span>
        {mode === 'coin_kr' && coinBookState === 'ok' ? (
          <span className="text-xxs text-slate-500">{KR_EXCHANGE_LABEL[krExchange] ?? krExchange} 실시세 · 15단계</span>
        ) : mode === 'coin_global' && coinBookState === 'ok' ? (
          // 어느 시장을 읽었는지 밝힌다 — 현물과 무기한은 값이 다르다(`market_type_for`).
          <span className="text-xxs text-slate-500">{globalMarket === 'futures' ? '무기한' : '현물'} 실시세 · 15단계</span>
        ) : mode === 'stock' && display.stale ? (
          // ★「장마감」이라고 단정하지 않는다★ 스냅샷으로 떨어지는 이유는 마감 말고도
          //   여럿이다(KIS 키 미설정·조회 거절·장중 브리지 끊김) — 전부 장이 열려 있는
          //   동안 일어난다. 직접 잰 회에만 마감이라고 말한다(`stockStaleBookLabel`).
          //   ★마감을 잰 회의 겉모습은 종전 그대로다★ 글자도 색도 안 바뀐다.
          //   모르는 회에만 회색 대신 경고색을 쓴다 — 지금 값이 아닌 호가를 눌러
          //   전략 진입가로 넣는 자리라, 회색 한 줄로는 눈에 안 걸린다.
          //   ★언제 것인지 알면 함께 적는다★ 종전에는 「지난 호가」가 1분 전인지
          //   며칠 전인지 구별할 단서가 화면 어디에도 없었다(서버가 시각을 안 보냈다).
          <span className={staleHead.marketClosed ? 'text-xxs text-slate-400' : 'text-xxs text-warn'}>
            {staleHead.text}
          </span>
        ) : (
          <span className="text-xxs text-slate-500">10단계</span>
        )}
      </div>

      {/* stock: 비어있을 때 사유 표시 */}
      {mode === 'stock' && stockState.kind === 'no_stock' && (
        <OrderBookNotice>
          {stockState.note}
        </OrderBookNotice>
      )}
      {mode === 'stock' && stockState.kind === 'no_quote' && (
        <OrderBookNotice>
          <div>
            <div>{selectedStock?.name ?? selectedStock?.code}</div>
            <div className="text-slate-600 mt-1">시세 수신 중...</div>
          </div>
        </OrderBookNotice>
      )}
      {/* ★조회 자체가 실패했다 — 사유를 안다★ 코인 갈래와 **같은 모양**이다:
          기다려도 안 풀리는 사유(로그인 만료·옛 서버)에 '자동 재시도' 라고 말하지 않고
          경고색으로 낸다. 문구 한 벌은 멀티호가 셀과 공유한다(`stockOrderbookFailCellText`). */}
      {mode === 'stock' && stockState.kind === 'fetch_failed' && stockState.fail && (() => {
        const t = stockOrderbookFailCellText(stockState.fail)
        return (
          <OrderBookNotice>
            <div>
              <div>{selectedStock?.name ?? selectedStock?.code}</div>
              <div className={t.retryHelps ? 'mt-1' : 'mt-1 text-warn'}>{t.title}</div>
              <div className="text-slate-600 mt-1">{t.detail}</div>
              {/* ★쉬는 중이라는 사실도 말한다★ 위 문구는 「앱을 다시 켜도 달라지지
                  않습니다」라고만 해서, 조회가 아예 멈춘 줄 알고 앱을 껐다 켜게 만들었다.
                  주기는 `ORDERBOOK_RETRY_PAUSE_MS` 에서 온다 — 손으로 적지 않는다. */}
              {orderbookRetryPauseNote(t) && (
                <div className="text-slate-600 mt-1">{orderbookRetryPauseNote(t)}</div>
              )}
            </div>
          </OrderBookNotice>
        )
      })()}
      {/* ★현재가는 있는데 호가가 없다 — 예전에는 이 자리에 20단계를 지어냈다★
          코인 갈래와 같은 모양으로, 지어내는 대신 무엇을 해야 값이 나오는지 말한다. */}
      {mode === 'stock' && stockState.kind === 'no_book' && (
        <OrderBookNotice>
          <div>
            <div>{selectedStock?.name ?? selectedStock?.code}</div>
            <div className="text-slate-600 mt-1">{stockState.note}</div>
          </div>
        </OrderBookNotice>
      )}

      {/* 코인 빈상태 — 합성 호가 대체 금지, 사유 명시 */}
      {mode === 'coin_kr' && !upbitSymbol && (
        <OrderBookNotice>
          코인 종목을 선택하면 호가가 표시됩니다.
        </OrderBookNotice>
      )}
      {mode === 'coin_kr' && upbitSymbol && (coinBookState === 'loading' || coinBookState === 'idle') && (
        <OrderBookNotice>
          <div>
            <div>{upbitSymbol} (KRW)</div>
            <div className="text-slate-600 mt-1">호가 수신 중...</div>
          </div>
        </OrderBookNotice>
      )}
      {mode === 'coin_kr' && upbitSymbol && coinBookState === 'error' && (() => {
        // 글로벌과 같은 문구 한 벌을 쓴다 — 기다려도 안 풀리는 사유(옛 서버)에
        // '잠시 후 자동 재시도' 라고 말하지 않는다.
        const t = orderbookFailText(
          krFail ?? { ok: false, reason: 'unreachable' },
          upbitSymbol,
          KR_EXCHANGE_LABEL[krExchange] ?? krExchange,
        )
        return (
          <OrderBookNotice>
            <div>
              <div className={t.retryHelps ? undefined : 'text-warn'}>{t.title}</div>
              <div className="text-slate-600 mt-1">{t.detail}</div>
              {/* 주식 갈래와 같은 한 벌 — 세 갈래가 같은 규칙으로 쉬므로 같은 말을 한다. */}
              {orderbookRetryPauseNote(t) && (
                <div className="text-slate-600 mt-1">{orderbookRetryPauseNote(t)}</div>
              )}
            </div>
          </OrderBookNotice>
        )
      })()}
      {mode === 'coin_global' && !globalSymbol && (
        <OrderBookNotice>
          코인 종목을 선택하면 호가가 표시됩니다.
        </OrderBookNotice>
      )}
      {mode === 'coin_global' && globalSymbol && (coinBookState === 'loading' || coinBookState === 'idle') && (
        <OrderBookNotice>
          <div>
            <div>{globalSymbol}</div>
            <div className="text-slate-600 mt-1">호가 수신 중...</div>
          </div>
        </OrderBookNotice>
      )}
      {mode === 'coin_global' && globalSymbol && coinBookState === 'error' && (() => {
        // 사유별로 다른 말을 한다 — 기다려도 안 풀리는 사유에 '재시도' 라고 하지 않는다.
        const t = orderbookFailText(
          globalFail ?? { ok: false, reason: 'unreachable' }, globalSymbol, globalExchange,
        )
        return (
          <OrderBookNotice>
            <div>
              <div className={t.retryHelps ? undefined : 'text-warn'}>{t.title}</div>
              <div className="text-slate-600 mt-1">{t.detail}</div>
              {/* 주식 갈래와 같은 한 벌 — 세 갈래가 같은 규칙으로 쉬므로 같은 말을 한다. */}
              {orderbookRetryPauseNote(t) && (
                <div className="text-slate-600 mt-1">{orderbookRetryPauseNote(t)}</div>
              )}
            </div>
          </OrderBookNotice>
        )
      })()}

      {((mode === 'stock' && stockState.showRows) || (mode !== 'stock' && !coinEmpty)) && (<>

      {/* Header */}
      {/* ★잔량 칸이 가격 칸에 폭을 뺏겨 잘리던 것★ 종전 `1fr_2fr_1fr` 은 가격에 절반을 줬는데
          가격은 mono 12px `128,500` 기준 max-content 가 **46px** 뿐이라 기본 200px 열(안쪽 184px)에서
          92px 중 절반이 놀았다. 반대로 잔량 칸은 46px 이라 `1,234,567`(56px)·큰글씨 145% 의
          `12,345`(56px) 이 잘렸다(오프스크린 실측). 1.25/1.5/1.25 로 옮기면 잔량이 58px 이 되어
          기본 열에서 7자리 잔량까지 다 보이고, 가격은 1.5fr 이 드래그 최소 140px 에서도 46.5px 라
          여전히 안 잘린다. ★잔량바 `w-1/4` 도 같이 31.25%(=1.25/4) 로 옮겨 칸과의 비율을 그대로 뒀다★ */}
      <div className="grid grid-cols-[1.25fr_1.5fr_1.25fr] text-xxs text-slate-500 px-2 py-1 shrink-0">
        <span className="text-left">잔량</span>
        <span className="text-center">가격</span>
        <span className="text-right">잔량</span>
      </div>

      {/* 현재가 밴드를 asks 바닥·bids 꼭대기에 딱 붙임 — asks 는 아래정렬(끝을 밴드에 붙게),
          bids 는 위정렬(시작을 밴드에 붙게). flex-1 여백이 밴드를 밀어내지 않도록 justify 로 몰아줌. */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {/* Ask prices (매도) — reverse order, highest at top.
            잔량 셀은 좌측(col1) → 잔량바(파랑 DEPTH_SELL_FILL)를 좌측 1/4(잔량 칸) 영역에 배치.
            바 스케일: maxVol 대비 최대 100% (셀 폭 기준). 가격 텍스트는 중립(색 강조 제거). */}
        <div className="flex-1 overflow-auto flex flex-col justify-end">
          {[...display.askPrices].reverse().map((a, i) => {
            return (
              <button key={i} type="button" onClick={() => pickPrice(a.price)} title="클릭 → 전략매매 진입가로 반영"
                className={BOOK_ROW_CLASS}>
                {/* 잔량바 — 좌측 1/4(잔량 셀) 안에서 바깥(좌)→안으로 채움 (가격과 겹치지 않게) */}
                <div className="absolute left-0 top-0 bottom-0 w-[31.25%] z-0">
                  <div className="absolute left-0 top-0 bottom-0" style={{ ...orderbookDepthBarStyle(a.volume, maxVol), backgroundColor: DEPTH_SELL_FILL }} />
                </div>
                {/* 매도 잔량 — 왼쪽 정렬(바깥). 좁은 열에서 가격 칸을 침범하지 않도록 자기 칸 안에서 끊는다.
                    ★끊긴 잔량을 읽을 방법을 준다★ 이 칸은 호가열 폭(`useLayoutStore` 프리셋 140~200px)에
                    묶여 있는데 옆 가격 칸은 `whitespace-nowrap` 이라 min-content 를 먼저 가져간다.
                    실측(`_preview_orderbook_vol.cjs`, 패널 5 × 배율 4 × 잔량 6): **240칸 중 154칸이 잘렸다.**
                    기본 200px·100% 에서도 `0.00004509`(BTC 잔량)는 30px 잘린다. 잘리는 것이 이름이 아니라
                    숫자라 `1,234,5…` 는 다른 수로 읽힌다. 열 비율을 넓히는 안은 재고 버렸다(154→142칸뿐 —
                    가격의 min-content 가 여백을 먼저 먹어 비율로는 안 풀린다). */}
                <span title={`매도 잔량 ${fmtVolTitle(a.volume)} · 클릭 → 전략매매 진입가로 반영`}
                  className="text-slate-300 text-left col-span-1 z-10 min-w-0 truncate pr-1">{fmtVol(a.volume)}</span>
                <span className="text-center font-mono font-semibold z-10 text-slate-200 whitespace-nowrap">
                  {fmtPrice(a.price)}
                </span>
                <span className="col-span-1 z-10"></span>
              </button>
            )
          })}
        </div>

        {/* Current price band — asks/bids 사이에 딱 붙게 (여백 최소, 현재가 크게·굵게) */}
        <div className="bg-blue-600/10 border-y border-blue-600/40 px-2 py-0.5 text-center shrink-0 leading-none">
          <span className={`font-mono font-bold text-base ${band.price === null ? 'text-slate-500' : 'text-blue-400'}`}>
            {band.price === null ? PRICE_BAND_NO_PRICE_TEXT : fmtPrice(band.price)}
          </span>
          <span className="text-xxs text-slate-500 ml-1" title={band.title ?? undefined}>{band.label}</span>
        </div>

        {/* Bid prices (매수) — 잔량 셀은 우측(col3) → 잔량바(빨강 DEPTH_BUY_FILL)를 우측 1/4(잔량 칸) 영역에 배치. */}
        <div className="flex-1 overflow-auto flex flex-col justify-start">
          {display.bidPrices.map((b, i) => {
            return (
              <button key={i} type="button" onClick={() => pickPrice(b.price)} title="클릭 → 전략매매 진입가로 반영"
                className={BOOK_ROW_CLASS}>
                {/* 잔량바 — 우측 1/4(잔량 셀) 안에서 바깥(우)→안으로 채움 (가격과 겹치지 않게) */}
                <div className="absolute right-0 top-0 bottom-0 w-[31.25%] z-0">
                  <div className="absolute right-0 top-0 bottom-0" style={{ ...orderbookDepthBarStyle(b.volume, maxVol), backgroundColor: DEPTH_BUY_FILL }} />
                </div>
                <span className="col-span-1 z-10"></span>
                <span className="text-center font-mono font-semibold z-10 text-slate-200 whitespace-nowrap">
                  {fmtPrice(b.price)}
                </span>
                {/* 매수 잔량 — 오른쪽 정렬(바깥). 좁은 열에서 가격 칸을 침범하지 않도록 자기 칸 안에서 끊는다.
                    잘린 값을 읽는 방법은 매도 잔량(위)과 같은 한 벌이다 — 그쪽 주석에 실측이 있다. */}
                <span title={`매수 잔량 ${fmtVolTitle(b.volume)} · 클릭 → 전략매매 진입가로 반영`}
                  className="text-slate-300 text-right col-span-1 z-10 min-w-0 truncate pl-1">{fmtVol(b.volume)}</span>
              </button>
            )
          })}
        </div>
      </div>
      </>)}
    </div>
  )
}
