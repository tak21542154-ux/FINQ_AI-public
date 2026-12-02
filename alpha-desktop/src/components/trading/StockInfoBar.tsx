import { useState, useRef, useEffect } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { brokerAssetClass } from '../../types'
import { searchStocks, CODE_TO_NAME } from '../../data/stocks'
import { searchPaperStocks } from '../../api/backend'
import { mergeSearchResults } from '../../lib/mergeSearchResults'
import { fetchCryptoMarketsResult, fetchKrTradingFee, toCcxtSymbol, exchangeIdFor, krExchangeFor, krExchangeLabel, type CryptoMarket } from '../../api/coinmarket'
import { exchangeDisplayName } from '../../lib/quoteExchange'
import { coinSearchNotice, type CoinMarketsFailure } from '../../lib/coinSearchNotice'
import { stockSearchNotice, stockSearchPartialNotice } from '../../lib/stockSearchNotice'
import { stockSearchSource } from '../../lib/stockSearchMarket'
import { calcSignal, SIGNAL_COLOR, SIGNAL_LABEL } from '../../data/aiSignal'
import { selectedQuoteState } from '../../lib/selectedQuoteState'
import { krCoinSymbol, coinHeadQuote, coinHeadQuoteFromCcxt, type CoinHeadQuoteView } from '../../lib/coinHeadQuote'
import { formatCoinPriceIn } from '../../lib/coinPriceText'
import { useKrTicker, useGlobalTicker } from '../../hooks/useCryptoQuote'
import AIStockAnalysisModal from '../modals/AIStockAnalysisModal'

// 검색 드롭다운 공용 항목 — 주식(KRX)·코인(KRW 마켓) 모두 이 형태로 정규화
interface SearchItem {
  code: string   // '005930' | 'KRW-BTC'
  name: string   // '삼성전자' | '비트코인'
  meta: string   // 'KOSPI' | 'BTC'
}

// 코인 검색: 한글명(비트코인)·심볼(BTC)·마켓코드(KRW-BTC) 부분일치
function searchCoins(query: string, list: CryptoMarket[], limit = 8): CryptoMarket[] {
  const q = query.trim().toUpperCase()
  if (!q) return []
  return list
    .filter((c) =>
      c.name.includes(query.trim()) ||
      c.symbol.toUpperCase().includes(q) ||
      c.market.toUpperCase().includes(q))
    .slice(0, limit)
}

export default function StockInfoBar() {
  const stock = useAppStore((s) => s.selectedStock)
  const setSelectedStock = useAppStore((s) => s.setSelectedStock)
  const setCoinHeadPrice = useAppStore((s) => s.setCoinHeadPrice)
  const setOrderBook = useAppStore((s) => s.setOrderBook)
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [highlightIdx, setHighlightIdx] = useState(0)
  const [coinList, setCoinList] = useState<CryptoMarket[]>([])
  // 마켓 목록 조회의 사실 — 빈 목록이 '실패' 인지 '정말 0개' 인지 화면이 알아야 한다(§178).
  const [coinLoading, setCoinLoading] = useState(false)
  const [coinFailure, setCoinFailure] = useState<CoinMarketsFailure | null>(null)
  const [coinReloadKey, setCoinReloadKey] = useState(0)
  const [remoteStocks, setRemoteStocks] = useState<SearchItem[]>([])
  /**
   * ★조각 ㋿¹⁴⁷★ 전종목 검색이 **어느 검색어에 대해** 어떻게 끝났는가.
   * 종전에는 `catch { setRemoteStocks([]) }` 라 실패가 «0건» 과 같은 모양이었다 —
   * 번들 95종목 밖을 친 고객에게는 드롭다운이 아예 안 떠 침묵이 «그런 종목 없음»
   * 으로 읽혔다(§178). 서버가 갈라 주는 `available`·`reason` 도 함께 들고 있는다.
   * 검색어를 같이 담는 이유: 앞 검색어의 실패를 새 검색어에 옮겨 붙이지 않기 위해서다.
   */
  const [stockSearch, setStockSearch] = useState<
    { query: string; failure: unknown; available: boolean; reason: string } | null
  >(null)
  const [stockReloadKey, setStockReloadKey] = useState(0)
  const [aiOpen, setAiOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  // 활성 인스턴스 자산군 — 코인 계열이면 KRX 정적 검색 대신 코인 마켓 검색
  const active = instances.find((i) => i.id === activeInstanceId)
  const assetClass = active?.assetClass ?? (active ? brokerAssetClass(active.brokerType) : undefined)
  const isCoin = assetClass === 'crypto' || assetClass === 'spot' || assetClass === 'futures'
  /*
    ★주식 검색은 국내 하나가 아니다(조각 ㋿¹⁴⁸)★ 해외주식 인스턴스에서도 이 검색창은
    `market=kr_stock` 으로 물었고 번들(KRX 95종목)까지 섞었다 — `AAPL` 을 쳐도 미국
    종목이 한 줄도 안 뜨고 KRX 종목이 대신 떴다. 백엔드는 이미 `us_stock` 을 받아
    약 7,000종목을 찾아 준다. 판정은 순수 함수에 있다(`lib/stockSearchMarket`).
  */
  const searchSource = stockSearchSource(assetClass)

  // 시세 숫자를 낼지 말지 — 판정은 순수 함수에 있다(`selectedQuoteState`).
  // 종목 미선택 / 골랐지만 시세 미수신 / 정상 세 갈래를 여기 한 곳에서 가른다.
  // ★해외주식은 사유 문구가 다르다(조각 ㋿¹⁴⁸′)★ 위 검색 배선이 열어 준 뒤로
  // 미국 종목을 고를 수 있게 됐는데, 시세 미수신 줄이 국내용 「키움 브리지 연결을
  // 확인해주세요」였다 — 그 브리지는 국내(KRX) 경로라 해도 안 풀린다.
  const quote = selectedQuoteState(stock, { isCoin, isUsStock: assetClass === 'us_stock' })

  /*
    ★코인은 이 바에 시세가 영영 안 들어왔다★ (백로그 '호가 빈 상태' 조각 ㊙)
    `setSelectedStock` 어느 호출부에도 코인 틱 경로가 없어 `price` 가 계속 `0` 이라,
    바로 아래 호가창이 실호가를 그리는 동안 머리에는 "시세를 아직 받지 못했습니다"
    만 떠 있었다. `a19c785c` 가 거짓말을 지웠으니 이제 **값을 붙인다.**
    출처는 백엔드가 이미 내주는 실시세 하나뿐이다(`/api/crypto/ticker/{market}`,
    실패 시 503 → `null` → 화면은 예전 그대로 사유 한 줄).
    ★스토어에는 안 쓴다★ `CoinOrderPanel` 이 `selectedStock?.price` 를 주문 입력
    기본값으로 읽는다 — 표시를 고치자고 주문 경로의 숫자를 바꾸지 않는다.
  */
  /*
    ★국내(KRW)와 글로벌(USDT)은 소스도 통화도 다르다★ (백로그 조각 ㊛)
    KRW 라우트는 글로벌 코인을 모르고(`krCoinSymbol('BTCUSDT') === null`), 반대로
    글로벌 인스턴스의 체결 통화는 USDT 다. 한 경로로 묶으면 USDT 값이 `KRW` 라벨
    아래 찍혀 **112,000 이 원화 11만원으로 읽힌다.** 그래서 갈라서 부르고,
    통화는 값과 함께 들고 다닌다(`CoinHeadQuoteView.currency`).
    글로벌 쪽 소스는 `FinancePanel.tsx:105` 이 이미 쓰던 그 한 벌이다 — 새로 만들지 않았다.
  */
  const isGlobalCoin = assetClass === 'spot' || assetClass === 'futures'
  const coinSymbol = !isCoin || !stock?.code
    ? null
    : isGlobalCoin
      ? toCcxtSymbol(stock.code, assetClass as 'spot' | 'futures')
      : krCoinSymbol(stock.code)
  const coinExchange = isGlobalCoin
    ? exchangeIdFor(active?.brokerType)
    : krExchangeFor(active?.brokerType)
  const [coinHead, setCoinHead] = useState<CoinHeadQuoteView | null>(null)
  /*
    ★값을 준 거래소를 화면이 그대로 적는다★ (백로그 조각 ㊭)
    글로벌은 이제 후보 거래소를 순서대로 두드린다(`fetchGlobalTickerAcross`) —
    운영 실측에서 바이낸스 공개 시세가 500 이고 OKX 만 살아 있었기 때문이다.
    그런데 종목 목록은 `Binance` 라고 적혀 있다. 값이 OKX 인데 라벨이 바이낸스면
    **다른 거래소의 값을 그 거래소 것이라고 말하는 것**이라(§178), 물어본 거래소가
    아니라 **응답이 스스로 밝힌 거래소**를 여기 담아 바로 옆에 찍는다.
    실패하면 `null` 로 지운다 — 낡은 출처가 빈 화면에 남으면 '저기서 받고 있다' 로 읽힌다.
  */
  const [coinSource, setCoinSource] = useState<string | null>(null)
  // ★더 이상 이 바가 직접 두드리지 않는다(2026-11-02)★ 호가창·멀티호가·차트·재무패널이
  // 같은 심볼을 동시에 볼 수 있다 — 실제 네트워크 호출은 심볼당 1개뿐이다
  // (`lib/cryptoQuoteHub.ts`). 심볼이 바뀌면 훅이 렌더 중에 즉시 `null` 로 되돌려
  // "안 지우면 새 코인 이름 아래에 이전 코인 가격이 남는다"던 종전 문제를 그대로 막는다.
  const krTickerRes = useKrTicker(!isGlobalCoin ? coinSymbol : null, coinExchange)
  const globalTickerRes = useGlobalTicker(isGlobalCoin ? coinSymbol : null, coinExchange)
  useEffect(() => {
    if (!coinSymbol) { setCoinHead(null); setCoinSource(null); return }
    if (isGlobalCoin) {
      if (globalTickerRes === null) { setCoinHead(null); setCoinSource(null); return }
      const view = coinHeadQuoteFromCcxt(globalTickerRes.ok ? globalTickerRes.hit.ticker : null)
      setCoinHead(view)
      setCoinSource(view && globalTickerRes.ok ? exchangeDisplayName(globalTickerRes.hit.exchange) : null)
      return
    }
    if (krTickerRes === null) { setCoinHead(null); setCoinSource(null); return }
    const view = coinHeadQuote(krTickerRes.ok ? krTickerRes.ticker : null)
    setCoinHead(view)
    setCoinSource(null)
  }, [coinSymbol, isGlobalCoin, krTickerRes, globalTickerRes])

  /*
    ★계정별 실제 수수료율 — 1회만 묻는다(2026-10-18, BACKLOG ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵇ)★
    위 시세는 5초마다 다시 묻지만 수수료는 **인증된 호출**(업비트 주문 가능 정보)
    이라 같은 주기로 늘리지 않는다 — 종목·거래소가 바뀔 때만 한 번 묻고, 받으면
    `CoinOrderPanel` 이 이미 구독해 둔 memo 에 남긴다(글로벌 코인과 같은 자리).
    업비트·코인원·빗썸만 묻는다(2026-10-18 빗썸 추가, BACKLOG ⓨ-1) — 그 밖 거래소는
    백엔드가 `known:false` 를 내므로 memo 가 비어 있는 그대로, 주문 패널은 종전
    「0.05% 가정」을 그대로 쓴다.
  */
  useEffect(() => {
    if (isGlobalCoin || !coinSymbol
      || (coinExchange !== 'upbit' && coinExchange !== 'coinone' && coinExchange !== 'bithumb')) return
    void fetchKrTradingFee(coinSymbol, coinExchange)
  }, [coinSymbol, coinExchange, isGlobalCoin])

  /*
    ★머리가 받은 값을 주문 패널도 쓰게 한다(BACKLOG ᵒᵇᵏ-c¹ᶜ²ᵃ¹ˣ² 의 코인 갈래)★
    코인은 `selectedStock.price` 가 구조적으로 언제나 `0` 이라(위 주석), 주문 패널의
    [%]·[▲▼] 가 지정가 칸이 비면 기준을 못 잡고 「현재가를 아직 받지 못했습니다」를
    냈다 — **이 바가 바로 위에서 그 현재가를 그리고 있는 동안에**. 같은 화면이 두
    말을 하지 않게, 받은 값을 스토어의 **별도 칸**으로 넘긴다.
    ★`selectedStock` 은 여전히 안 건드린다★ 그 칸을 채우면 지정가 씨앗이 자동으로
    박힌다 — `lib/coinHeadQuote.ts` 가 정한 결정 그대로다.
    ★의존성은 원시값이다★ `coinHead` 는 폴링마다 새 객체라 그대로 걸면 값이 같아도
    5초마다 스토어를 건드려 주문 패널을 깨운다(저사양 PC 규칙).
  */
  const coinHeadPriceValue = coinHead?.price ?? null
  const coinHeadCurrency = coinHead?.currency ?? null
  useEffect(() => {
    const code = stock?.code?.trim()
    // 코인이 아니거나 값을 못 받았으면 **지운다** — 낡은 기준이 남으면 §178 위반이다.
    if (!isCoin || !code || coinHeadPriceValue === null || coinHeadCurrency === null) {
      setCoinHeadPrice(null)
      return
    }
    setCoinHeadPrice({ code, price: coinHeadPriceValue, currency: coinHeadCurrency })
  }, [isCoin, stock?.code, coinHeadPriceValue, coinHeadCurrency, setCoinHeadPrice])

  // 틱이 실제로 들어온 종목(주식)은 그 값이 우선이다 — 코인 폴링은 **빈 자리만** 채운다.
  const coinShow = !quote.showQuote ? coinHead : null
  const coinUp = (coinShow?.changeRate ?? 0) >= 0

  // 코인 모드 진입 시 마켓 목록 1회 로드 (fetchCryptoMarketsResult 는 모듈 캐시).
  // 실패하면 모듈 캐시가 비어 있어 [다시 시도]가 같은 길로 재조회한다.
  useEffect(() => {
    if (!isCoin) return
    let cancelled = false
    setCoinLoading(true)
    fetchCryptoMarketsResult().then(({ coins, failure }) => {
      if (cancelled) return
      setCoinList(coins)
      setCoinFailure(failure)
      setCoinLoading(false)
    })
    return () => { cancelled = true }
  }, [isCoin, coinReloadKey])

  /*
    ★번들 목록은 95종목뿐이다★ `data/stocks.ts` 주석에 "실제 운영 단계에서는 종목
    마스터 API 로 동기화" 라고 적혀 있던 그 자리다. 그 95개 밖의 종목은 아예 찾을
    수 없었다 — KRX 는 약 2,900종목이다.

    ★번들 검색을 없애지 않는다★ 즉시 뜨고 오프라인에서도 된다. 백엔드는 **보완**
    으로만 쓴다. 실패하면 조용히 번들 결과만 남는다 — 검색이 죽지 않는다.
  */
  useEffect(() => {
    const q = query.trim()
    if (isCoin || q.length < 1) { setRemoteStocks([]); setStockSearch(null); return }
    let alive = true
    // 타이핑이 멎은 뒤 한 번만. 글자마다 부르면 결과 도착 순서가 뒤집힌다.
    const t = setTimeout(() => {
      void (async () => {
        try {
          const r = await searchPaperStocks(q, 12, searchSource.market)
          if (!alive) return
          setRemoteStocks((r.items ?? []).map((i) => ({
            code: i.code,
            name: i.name,
            // ★거래소가 지정한 사실만 붙인다★ 막지 않는다 — 실전에서도 살 수
            //   있는 종목이다. 좋다·나쁘다는 말하지 않는다.
            // 거래소를 안 알려준 항목에 이름을 지어 붙이지 않는다 — 미국은 빈칸이다(§178).
            meta: i.caution ? `${i.market || searchSource.exchangeFallback} · ${i.caution}` : (i.market || searchSource.exchangeFallback),
          })))
          // 서버가 «못 물어봤다(available:false + 사유)» 와 «물어봤는데 0건» 을
          // 갈라 준다(`kr_stock_search.py`). 그 구분을 버리지 않는다.
          setStockSearch({ query: q, failure: null, available: r.available !== false, reason: r.reason ?? '' })
        } catch (e) {
          // 백엔드가 없어도 번들 검색은 그대로 동작해야 한다 — 목록은 종전대로 비운다.
          // 다만 **왜 비었는지**는 버리지 않는다. 화면이 그 사유로 말한다.
          if (!alive) return
          setRemoteStocks([])
          setStockSearch({ query: q, failure: e ?? new Error(''), available: false, reason: '' })
        }
      })()
    }, 300)
    return () => { alive = false; clearTimeout(t) }
    // 인스턴스를 바꾸면 시장이 바뀐다 — 같은 검색어라도 다시 물어야 한다.
  }, [query, isCoin, searchSource.market, searchSource.exchangeFallback, stockReloadKey])

  // 외부 클릭 시 드롭다운 닫기
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!wrapRef.current) return
      if (!wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const isUp = (stock?.change ?? 0) >= 0

  // 자산군별 검색 소스 분기: 코인=백엔드 마켓 목록(KRW-BTC) / 주식=KRX 목록
  // 번들은 KRX 전용이다 — 미국주식 고객에게 섞으면 못 사는 종목이 뜬다(㋿¹⁴⁸).
  const localStocks: SearchItem[] = query.trim() && !isCoin && searchSource.useBundle
    ? searchStocks(query, 8).map((s) => ({ code: s.code, name: s.name, meta: s.market }))
    : []

  const matches: SearchItem[] = query.trim()
    ? (isCoin
        ? searchCoins(query, coinList, 8).map((c) => ({ code: c.market, name: c.name, meta: c.symbol }))
        // 번들 먼저(즉시·오프라인) + 백엔드가 찾아준 나머지. 규칙은
        // lib/mergeSearchResults 에 있고 거기서 테스트한다.
        : mergeSearchResults(localStocks, remoteStocks, 12))
    : []

  /*
    ★검색이 0건일 때 침묵하지 않는다★ 코인 검색은 백엔드 마켓 목록이 **유일한
    출처**라(주식과 달리 번들 폴백이 없다) 그 호출이 실패하면 무엇을 쳐도 0건이었고,
    드롭다운 조건이 `matches.length > 0` 이라 화면에 **아무것도 안 떴다.**
    고객은 그 침묵을 "그런 코인이 없다" 로 읽었다. 이제 사유를 낸다.
    주식 검색(`isCoin === false`)은 한 글자도 안 바뀐다.
  */
  const coinNotice = isCoin
    ? coinSearchNotice({
        query,
        loading: coinLoading,
        failure: coinFailure,
        marketCount: coinList.length,
        matchCount: matches.length,
      })
    : null

  /*
    ★주식 검색도 침묵하지 않는다(조각 ㋿¹⁴⁷)★ 위 코인 갈래와 같은 병이 주식에도
    있었다 — 번들 95종목 밖을 치면 백엔드가 유일한 출처인데, 그 호출이 실패하면
    `matches` 가 0건이라 드롭다운 자체가 안 떴다. 판정은 순수 함수에 있고 화면은
    그대로 띄운다. **찾은 것이 있거나 서버가 «정말 0건» 이라고 답한 갈래는
    한 글자도 안 바뀐다.**
  */
  const stockNotice = !isCoin
    ? stockSearchNotice({
        query,
        settledQuery: stockSearch?.query ?? null,
        failure: stockSearch?.failure ?? null,
        available: stockSearch?.available ?? true,
        reason: stockSearch?.reason ?? '',
        matchCount: matches.length,
      })
    : null

  /** 코인·주식 중 지금 자산군의 안내 한 줄. 자산군이 갈라져 있어 둘이 겹치지 않는다. */
  const notice = coinNotice ?? stockNotice

  /*
    ★목록이 떴는데 그게 전부가 아닌 경우(조각 ㋿¹⁴⁷′)★ 번들 95종목에서는 몇 개가
    찾아졌지만 백엔드 전종목 검색(KRX 약 2,900)이 실패한 갈래다. 위 `stockNotice` 는
    «찾은 줄이 있으면 목록이 답이다» 라 여기서 침묵하는데, 그 목록은 KRX 의 3% 남짓이라
    고객은 뜬 몇 줄을 **그게 전부**로 읽는다. 이 한 줄은 결과 **아래**에 둔다 —
    드롭다운은 스크롤되는 목록이고, 위에 넣으면 이미 뜬 결과 줄이 밀린다.
  */
  const partialNotice = !isCoin
    ? stockSearchPartialNotice({
        query,
        settledQuery: stockSearch?.query ?? null,
        failure: stockSearch?.failure ?? null,
        available: stockSearch?.available ?? true,
        reason: stockSearch?.reason ?? '',
        matchCount: matches.length,
        bundleUsed: searchSource.useBundle,
      })
    : null

  const pick = (entry: SearchItem) => {
    if (stock && entry.code === stock.code) {
      setQuery('')
      setOpen(false)
      return
    }
    setSelectedStock({
      code: entry.code,
      name: entry.name,
      price: 0,
      change: 0,
      changeRate: 0,
      volume: 0,
    })
    setOrderBook({ askPrices: [], bidPrices: [] })
    // 주식 전용 WS 구독 이벤트 — 코인은 OrderBook/CoinChartPanel 이 자체 폴링
    if (!isCoin) {
      window.dispatchEvent(new CustomEvent('alpha:request-subscribe', { detail: { code: entry.code } }))
    }
    setQuery('')
    setOpen(false)
    setHighlightIdx(0)
  }

  // 입력값 자체로도 직접 선택 (주식: 6자리 코드 입력 시 자동완성에 없어도 시도)
  const submitRaw = () => {
    const trimmed = query.trim()
    if (matches[highlightIdx]) {
      pick(matches[highlightIdx])
      return
    }
    if (!isCoin && searchSource.allowsSixDigitCode && /^\d{6}$/.test(trimmed)) {
      pick({ code: trimmed, name: CODE_TO_NAME[trimmed] || trimmed, meta: 'KOSPI' })
    }
  }

  return (
    /* ★flex-wrap 이 없으면 줄 끝 「거래량」 값이 잘린다★ (백로그 항목 7879 조각 ㋸″)
       이 패널은 부모 줄에서 `flex-1` 인데 `min-w-0` 이 없다 — flex 항목의 최소폭은
       `auto`(=min-content) 라 검색창 `w-64`(shrink-0) + AI분석 + 구분선 4개 +
       종목/가격/등락/신호/거래량 블록의 합 아래로는 줄어들지 않는다. 부모 줄은 조각 ㋸′
       (`71a59ac43`)의 `flex-wrap` 으로 이미 접히지만, 그래도 안 들어가면 이 패널 **자신이**
       넘치고 `App.tsx:48`·`:53` 의 `overflow-hidden` 이 가로 스크롤 없이 잘라 낸다.
       Electron 오프스크린 실측(3창폭 × 4배율 = 12조합, `_preview_infobar_measure.cjs`):
       최소창 1280px × 145% 한 조합에서 패널이 **15px** 넘쳐 마지막 칸 거래량 값이
       **14px** 잘렸다(㋸′ 회차가 남긴 유일한 잔여다). 나머지 11조합은 이미 0px.
       고침은 이 패널 안에서도 줄을 접는 것뿐이다 — 값을 숨기지도(§178) 가로 스크롤로
       덮지도 않는다. ★`overflow-x-auto` 를 쓰면 안 된다★ 이 div 는 검색 자동완성
       `<ul>`(아래 `absolute top-full`)의 조상이라 스크롤 컨테이너가 되는 순간
       **드롭다운이 잘린다.**
       후 실측: 12조합 전부 잘림 0px. 기본 창·기본 글씨(1600×100%)는 패널 높이 76px·
       줄 높이 80px 로 **전후 동일** — 대부분의 고객 화면은 한 픽셀도 안 바뀐다.
       접히는 조합에서는 오히려 줄 높이가 준다(1280×145% 383→330 · 1280×130% 322→245 ·
       1280×115% 227→148 · 1600×145% 284→186): 패널이 스스로 접히면서 부모 줄이 접힐
       필요가 없어진다. 가로 간격은 `gap-x-5` 로 전과 같고(1.25rem) 접힌 줄 사이만
       `gap-y-2` 로 좁힌다. */
    <div className="panel flex-1 flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2">
      {/* 종목 검색 — 선두 위치로 이동 + 🔍아이콘 + 확대(w-64, text-sm) + 브랜드 포커스링.
          어디서든 바로 눈에 띄는 종목 선택 진입점. (#9 위치 개선) */}
      <div className="relative shrink-0" ref={wrapRef}>
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none text-sm">🔍</span>
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setHighlightIdx(0)
          }}
          onFocus={() => { if (query) setOpen(true) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setOpen(true)
              setHighlightIdx((i) => Math.min(i + 1, matches.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setHighlightIdx((i) => Math.max(i - 1, 0))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              submitRaw()
            } else if (e.key === 'Escape') {
              setOpen(false)
            }
          }}
          placeholder={isCoin ? '코인 검색 (비트코인·BTC)' : '종목명·코드 검색'}
          className="bg-navy-800 border border-navy-600 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 focus:ring-2 focus:ring-alpha-500/25 w-64 transition-shadow"
          autoComplete="off"
        />

        {open && (matches.length > 0 || notice) && (
          <ul className="absolute left-0 top-full mt-1 w-72 max-h-72 overflow-auto bg-navy-900 border border-navy-700 rounded-lg shadow-xl z-50">
            {notice && (
              <li className="px-3 py-2 text-xxs text-slate-400 leading-relaxed">
                <span>{notice.text}</span>
                {notice.canRetry && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      // 코인은 마켓 목록을, 주식은 전종목 검색을 다시 부른다.
                      if (isCoin) setCoinReloadKey((k) => k + 1)
                      else setStockReloadKey((k) => k + 1)
                    }}
                    className="mt-1.5 block px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-slate-300 hover:border-navy-500 transition-colors"
                  >
                    다시 시도
                  </button>
                )}
              </li>
            )}
            {matches.map((m, i) => (
              <li
                key={`${m.code}-${i}`}
                onMouseEnter={() => setHighlightIdx(i)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(m)
                }}
                className={`px-3 py-2 cursor-pointer flex items-start justify-between gap-3 text-xs ${
                  i === highlightIdx ? 'bg-alpha-500/15 text-alpha-300' : 'text-slate-200 hover:bg-navy-800'
                }`}
              >
                {/* ★종목명은 잘라서 덮지 않는다★ 이 목록은 고객이 **주문을 넣을 종목을
                    고르는 자리**다. 폭: ul `w-72`(288) − li `px-3`(24) − `gap-3`(12) = 이름칸
                    252 − 우측칸. 우측 `meta` 는 `KOSPI · 관리종목` 까지 온다(≈107px,
                    `kr_stock_search._caution_of`) → 이름칸이 145px 로 줄어, 번들 목록에 이미
                    있는 `한국타이어앤테크놀로지`(text-xs 14px 한글 11자 = 154px)조차 잘렸다.
                    `title` 도 없어 hover 로도 못 읽었다 — 접두어가 같은 두 종목이 같은 글자로
                    잘리면 고객이 **다른 종목에 주문을 넣는다**. 그래서 한 줄에 우겨넣는 대신
                    두 줄까지 풀고(`line-clamp-2 break-words`) 전체 이름을 `title` 로 남긴다.
                    (같은 병을 `d2c8292b` 가 조건검색 카드에서 이미 이 방식으로 고쳤다.) */}
                <span
                  className="min-w-0 font-medium line-clamp-2 break-words leading-snug"
                  title={m.name}
                >
                  {m.name}
                </span>
                {/* 우측칸은 `shrink-0` 라 길어지면 이름칸을 그만큼 먹는다 — 절반 아래로
                    묶어 이름이 굶지 않게 한다. 코드(6자 모노 ≈43px)는 늘 온전히 보인다. */}
                <div className="flex flex-col items-end shrink-0 max-w-[45%]">
                  <span className="font-mono text-xxs text-slate-400">{m.code}</span>
                  <span className="text-xxs text-slate-500 truncate max-w-full" title={m.meta}>
                    {m.meta}
                  </span>
                </div>
              </li>
            ))}
            {/* ★결과 아래에 둔다(조각 ㋿¹⁴⁷′)★ 목록은 떴지만 그게 전부가 아니라는 말이다.
                위쪽 안내 자리에 넣으면 이미 뜬 결과 줄이 밀린다 — 여기 두면 0픽셀이다. */}
            {partialNotice && (
              <li className="px-3 py-2 text-xxs text-slate-400 leading-relaxed border-t border-navy-800">
                <span>{partialNotice.text}</span>
                {partialNotice.canRetry && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      setStockReloadKey((k) => k + 1)
                    }}
                    className="mt-1.5 block px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-slate-300 hover:border-navy-500 transition-colors"
                  >
                    다시 시도
                  </button>
                )}
              </li>
            )}
          </ul>
        )}
      </div>

      {/* 🤖 AI분석 — 현재 선택 종목 종합분석 모달 열기. 종목 미선택 시 비활성.
          크림슨(alpha-*) 톤. 실주문과 무관한 '서술형 분석' 진입점. */}
      <button
        type="button"
        onClick={() => stock && setAiOpen(true)}
        disabled={!stock}
        title={stock ? 'AI 종합분석 보기' : '종목을 먼저 선택하세요'}
        className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors bg-alpha-500/15 border-alpha-500/40 text-alpha-300 hover:bg-alpha-500/25 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-alpha-500/15"
      >
        <span>🤖</span>
        <span>AI분석</span>
      </button>

      <div className="w-px h-8 bg-navy-700 shrink-0" />

      {stock ? (<>
      {/* Stock name & code */}
      <div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-bright">{stock.name}</span>
          <span className="text-xxs text-slate-500 font-mono">{stock.code}</span>
        </div>
        {/* ★부제도 통화를 따라간다★ (백로그 조각 ㊜) 글로벌 인스턴스(spot·futures)의
            거래 대상은 USDT 마켓이다(`toCcxtSymbol` 주석). 예전에는 `isCoin` 이면
            무조건 「코인 · KRW 마켓」 이라 아래 값의 통화와 서로 다른 말을 했다. */}
        <div className="text-xxs text-slate-500">
          {isCoin ? (isGlobalCoin ? '코인 · USDT 마켓' : '코인 · KRW 마켓') : searchSource.venueLabel}
        </div>
      </div>

      {/* ★시세를 받기 전에는 숫자를 아예 그리지 않는다★ 종목 선택 네 경로가 모두
          `price/change/changeRate/volume` 을 `0` 으로 채워 넣고 시작하는데(판정 근거는
          `lib/selectedQuoteState.ts` 주석), 예전에는 그 `0` 이 가격 `0 KRW` · `▼ 0` ·
          `0.00%` · 거래량 `0` 으로 **측정값처럼** 찍히고 그 옆에 등락률 신호 배지
          「관망」까지 떴다. 받은 적 없는 등락률로 구간을 판정한 것이다(§178).
          이제 무엇을 해야 값이 나오는지 한 줄만 낸다. 종목명·코드는 사실이라 그대로 둔다. */}
      {!quote.showQuote && !coinShow ? (
        <div className="text-xs text-slate-500">{quote.note}</div>
      ) : coinShow ? (<>

      {/* ★코인 실시세 — 백엔드 `/api/crypto/ticker/{market}` 이 준 값 그대로★
          주식 틱과 달리 이 값은 `selectedStock` 에 쓰지 않는다(주문 입력 기본값을
          바꾸지 않기 위해서다 — `lib/coinHeadQuote.ts` 주석 참고). 그래서 아래
          블록은 주식 블록과 **따로** 그린다. 주식 화면은 한 픽셀도 안 바뀐다. */}
      <div className="w-px h-8 bg-navy-700" />

      {/* 현재가 — 고정 자릿수는 BTT 0.000401 을 `0` 으로 만든다(`coinPriceText.ts`).
          ★통화마다 자릿수가 다르다★ (백로그 조각 ㊝) KRW 표를 USDT 에 걸면
          `82150.5` 가 `82,151` 로, `109.18` 이 `109.2` 로 찍혀 **받은 값을 지운다**.
          `coinShow.currency` 를 그대로 넘겨 갈라 준다 — KRW 표기는 안 바뀐다. */}
      <div>
        <div className={`text-xl font-bold font-mono ${coinUp ? 'text-profit' : 'text-loss'}`}>
          {formatCoinPriceIn(coinShow.price, coinShow.currency)}
        </div>
        <div className="text-xs text-slate-500 font-mono">
          {coinShow.currency} · {isGlobalCoin ? (coinSource ?? exchangeDisplayName(coinExchange) ?? coinExchange) : krExchangeLabel(coinExchange)}
        </div>
      </div>

      {/* 24h 등락률 — ★변동 '금액' 은 응답에 없다★ 등락률로 역산해 만들어 내지 않는다.
          받은 것(%)만 낸다(§178). */}
      {coinShow.changeRate != null && (
        <div>
          <div className="text-xxs text-slate-500">24h 등락</div>
          <div className={`text-sm font-mono font-semibold ${coinUp ? 'text-profit' : 'text-loss'}`}>
            {coinUp ? '▲' : '▼'} {coinUp ? '+' : ''}{coinShow.changeRate.toFixed(2)}%
          </div>
        </div>
      )}

      <div className="w-px h-8 bg-navy-700" />

      {/* 등락률 신호 배지 — 주식과 **같은 규칙·같은 라벨**(`calcSignal`).
          한 벌로 둔다: 두 벌로 두면 같은 등락률에 다른 배지가 붙는다. */}
      {coinShow.changeRate != null && (() => {
        const sig = calcSignal({ ...stock, changeRate: coinShow.changeRate })
        return (
          <div className="flex flex-col items-start gap-0.5">
            <div className="text-xxs text-slate-500">등락률 신호</div>
            <div className="flex items-center gap-1.5">
              <span className={`text-xxs font-bold px-2 py-0.5 rounded ${SIGNAL_COLOR[sig.kind]}`}>
                {SIGNAL_LABEL[sig.kind]}
              </span>
            </div>
            <div className="text-xxs text-slate-600 whitespace-nowrap">{sig.basis}</div>
          </div>
        )
      })()}

      <div className="w-px h-8 bg-navy-700" />

      {/* ★'거래량' 이 아니라 '거래대금' 이다★ 이 라우트가 싣는 값은 업비트
          `acc_trade_price_24h`(원)다. 주식 칸과 같은 라벨을 붙이면 수량으로 읽힌다. */}
      <div>
        <div className="text-xs text-slate-400">24h 거래대금 ({coinShow.currency})</div>
        <div className="text-sm font-mono text-slate-200">
          {coinShow.tradeValue24h != null ? Math.round(coinShow.tradeValue24h).toLocaleString() : '-'}
        </div>
      </div>
      </>) : (<>

      <div className="w-px h-8 bg-navy-700" />

      {/* Price */}
      <div>
        <div className={`text-xl font-bold font-mono ${isUp ? 'text-profit' : 'text-loss'}`}>
          {stock.price.toLocaleString()}
        </div>
        <div className="text-xs text-slate-500 font-mono">KRW</div>
      </div>

      {/* Change */}
      <div>
        <div className={`text-sm font-mono font-semibold ${isUp ? 'text-profit' : 'text-loss'}`}>
          {isUp ? '▲' : '▼'} {Math.abs(stock.change).toLocaleString()}
        </div>
        <div className={`text-xs font-mono ${isUp ? 'text-profit' : 'text-loss'}`}>
          {isUp ? '+' : ''}{stock.changeRate.toFixed(2)}%
        </div>
      </div>

      <div className="w-px h-8 bg-navy-700" />

      {/* 등락률 규칙 신호 배지 — 라벨·확신도·사유가 모두 §178 이었다(`data/aiSignal.ts` 주석).
          「AI 시그널 85%」였는데 모델도 확신도도 없다. 이름은 무엇으로 판정했는지로 바꾸고,
          박아 둔 확신도 대신 **그 판정을 만든 구간**을 그대로 띄운다.
          기준 문구는 가장 긴 것이 `등락률 -5% ~ -2%`(text-xxs 12px·한글 전각 → ~110px)라
          예전의 `max-w-[12rem]`(192px) 안에 다 들어간다 — 잘릴 일이 없어 `truncate` 를 뺐다.
          (백로그 '좁은 패널' 항목 조각 ㉣ 이 지목한 자리다. 폭을 재고 원인을 없앴다.) */}
      {(() => {
        const sig = calcSignal(stock)
        return (
          <div className="flex flex-col items-start gap-0.5">
            <div className="text-xxs text-slate-500">등락률 신호</div>
            <div className="flex items-center gap-1.5">
              <span className={`text-xxs font-bold px-2 py-0.5 rounded ${SIGNAL_COLOR[sig.kind]}`}>
                {SIGNAL_LABEL[sig.kind]}
              </span>
            </div>
            <div className="text-xxs text-slate-600 whitespace-nowrap">
              {sig.basis}
            </div>
          </div>
        )
      })()}

      <div className="w-px h-8 bg-navy-700" />

      {/* Volume */}
      <div>
        <div className="text-xs text-slate-400">거래량</div>
        <div className="text-sm font-mono text-slate-200">{stock.volume.toLocaleString()}</div>
      </div>
      </>)}
      </>) : (
        /* 빈상태 — 종목 미선택: 가짜 시세 대신 안내 문구만 (검색창은 위에 이미 노출) */
        <div className="text-sm text-slate-500">{quote.note}</div>
      )}

      {aiOpen && stock && (
        <AIStockAnalysisModal
          code={stock.code}
          name={stock.name}
          asset={isCoin ? 'coin' : 'stock'}
          /* ★분석 소스(업비트 KRW)와 지금 계좌가 다른 시장이면 창이 그렇게 적는다★
             거래소 이름은 위 시세 줄(`:427`)이 쓰는 그 한 벌 그대로다 — 새로 짓지 않는다. */
          assetClass={assetClass}
          /* ★글로벌은 백엔드가 그 거래소를 봐야 한다★ 시세바·차트·호가창이 쓰는
             그 심볼·거래소 한 벌 그대로 넘긴다(새로 만들지 않는다). 국내 원화는
             업비트 소스가 맞으므로 안 싣는다. */
          symbol={isGlobalCoin ? coinSymbol : undefined}
          exchange={isGlobalCoin ? coinExchange : undefined}
          accountLabel={
            isCoin
              ? (isGlobalCoin ? (exchangeDisplayName(coinExchange) ?? coinExchange) : krExchangeLabel(coinExchange))
              : undefined
          }
          onClose={() => setAiOpen(false)}
        />
      )}
    </div>
  )
}
