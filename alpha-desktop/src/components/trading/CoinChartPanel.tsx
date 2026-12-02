// 코인 캔들 차트 — 패널 임베드 버전 (v13 — 2026-07-11)
//
// CoinChart 는 모달 전용. 메인 트레이딩 화면에 임베드할 때 쓰는 컴팩트 버전.
// v13 (회장님 지시): 트레이딩뷰 위젯 전면 제거 — 회원이 이용 중인 거래소 API 실캔들로
// 자체 렌더링(lightweight-charts)한다. 외부 스크립트(s3.tradingview.com) 의존 없음.
// - crypto(KR) 인스턴스: 백엔드 /api/crypto/candles (업비트/빗썸/코인원 실캔들)
// - spot/futures 인스턴스: 백엔드 /api/futures/candles (ccxt 공개 실캔들) +
//   /api/futures/ticker 실시세 헤더 유지.
// - 실패 시 가짜 캔들 폴백 금지(§178) — 정직한 에러/빈상태 표시.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createChart, ColorType, LineStyle, type IChartApi, type ISeriesApi } from 'lightweight-charts'
import { useAppStore } from '../../store/useAppStore'
import { brokerAssetClass } from '../../types'
import { candleColors, CHART_BG, CHART_GRID, CHART_BORDER, CHART_TEXT_MUTED, CHART_UP, CHART_DOWN, CHART_AXIS_MIN_WIDTH } from '../../lib/chartTheme'
import { fetchGlobalCandlesAcross, exchangeIdFor, krExchangeFor, fetchCryptoCandlesResult, fetchCryptoTradesResult, toCcxtSymbol, type CcxtTicker } from '../../api/coinmarket'
import { useGlobalTicker, useKrTicker } from '../../hooks/useCryptoQuote'
import { applyLiveTick, candleSeconds, type LiveCandle } from '../../lib/liveCandle'
import { quoteSourceNote } from '../../lib/quoteSourceNote'
import { exchangeDisplayName } from '../../lib/quoteExchange'
import { tickChartUnavailableReason } from '../../lib/coinTickChart'
import { candleChartUnavailableReason } from '../../lib/coinCandleChart'
import { globalCandleUnavailable, CandlesUnavailable } from '../../lib/globalCandleReason'
import { apiErrorText } from '../../lib/apiErrorText'
// S13 지표 커스터마이징 — ChartPanel 과 동일 훅/설정 공유 (kind='coin')
import { useChartSettingsStore } from '../../store/useChartSettingsStore'
import { applyOverlayIndicators, createIndicatorPanes, type IndicatorPanes, type IndCandle } from '../../hooks/useChartIndicators'
import { IndicatorSettingsPopover } from './ChartPanel'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { formatCoinPriceIn } from '../../lib/coinPriceText'

// be = 백엔드 interval 코드 (/api/crypto/candles · /api/futures/candles 공통)
const TIMEFRAMES = [
  { id: 'T', label: '틱', be: '' },
  { id: '1', label: '1분', be: '1m' },
  { id: '5', label: '5분', be: '5m' },
  { id: '15', label: '15분', be: '15m' },
  { id: '60', label: '1시', be: '1h' },
  { id: 'D', label: '일', be: '1d' },
] as const

// ★실시세 폴링은 더 이상 이 패널이 직접 돌리지 않는다(2026-11-02)★ 심볼당 폴러는
// `lib/cryptoQuoteHub.ts` 하나뿐이고, 호가창·종목바·재무패널과 공유한다.
const TICK_POLL_MS = 2_500    // 틱(체결) 차트 최신 체결 폴링 주기 — 이 패널 전용(공유 대상 아님)
const TICK_COUNT = 200        // 1회 로드 체결 건수
// 틱차트를 지원하는 KR 거래소 (백엔드 /api/crypto/trades 분기와 일치)
const TICK_EXCHANGES = new Set(['upbit', 'coinone'])

// 업비트 KRW 마켓 코드 정규화: BTC | KRW-BTC | BTCKRW | BTC/KRW → KRW-BTC
// USDT 마켓 코드는 null — 업비트 KRW 차트로 강제 변환하지 않는다 (시세 왜곡 금지).
function normalizeUpbitMarket(code: string): string | null {
  const c = code.trim().toUpperCase()
  if (!c) return null
  if (c.startsWith('KRW-')) return c
  if (c.includes('/')) {
    const [base, quote] = c.split('/')
    return base && quote === 'KRW' ? `KRW-${base}` : null
  }
  if (c.endsWith('USDT')) return null   // v11: KRW 변환 fallback 제거
  if (c.endsWith('KRW')) return `KRW-${c.slice(0, -3)}`
  return `KRW-${c}`
}

/**
 * 차트 자리에 그릴 것이 없을 때 화면이 낼 한 줄과 **그 성격**.
 * `failed` 가 갈래다 — 빨간 「로딩 실패」 로 그릴지, 담담한 안내로 그릴지가 여기서 갈린다.
 */
type ChartNotice = { text: string; failed: boolean }

/**
 * 차트 자리에 놓는 안내 상자 — **차트 대신** 이 자리를 채운다.
 *
 * ★`min-h-0` 이 없으면 이 상자는 패널을 뚫고 자란다★ 이 패널의 부모는
 * `TradingScreen.tsx:292` 의 `overflow-hidden min-h-0` 셀이고, 높이는 메인열을
 * `chartRowRatio` 로 나눈 몫이다 — 호가열(`:242`)과 달리 **`minHeight:120` 이 없어**
 * `useLayoutStore.ts:85` 의 `ROW_MIN_RATIO 0.2` 까지 눌린다. `flex-1` 만 걸면 flex
 * 항목의 `min-height:auto` 가 내용만큼 자라, 넘친 만큼이 **스크롤바도 없이 잘린다.**
 *
 * 실측(2026-09-04, 조각 ㋿⁸⁸ — Electron 오프스크린 + 빌드된 실제 CSS, 폭 496~1264 ×
 * 높이 80~460 × 배율 100~145%, `_measure_chartcol.cjs`): 이 파일의 다섯 자리
 * (실패/사유 · 종목 미선택 ×2 · 미지원 심볼 · KRW 마켓 아님) 480개 조합 중
 * **24개에서 마지막 줄이 잘리고 스크롤도 없어 읽을 길이 없었다.** 가장 자주 걸린 것은
 * 두 줄짜리 「KRW 마켓이 아닙니다」(13개)와 실패 사유 한 줄(7개)이다 — 실패 사유는
 * `coinTickChart.ts:49` 갈래가 길어 좁은 폭에서 두 줄이 된다. 고침 뒤 **0개.**
 * ★`min-h-full` 은 가운데 정렬을 지키려고 있다★ 안 넘칠 때의 화면은 종전과 같다.
 * 호가창 `OrderBookNotice`(㋿⁸⁶)·재무 `emptyBox`(㋿⁸⁷)와 같은 한 벌이다.
 */
function chartNoticeBox(children: ReactNode, tone = 'text-slate-500') {
  return (
    <div className={`flex-1 min-h-0 overflow-y-auto text-xxs px-3 text-center ${tone}`}>
      <div className="min-h-full flex flex-col items-center justify-center py-1">{children}</div>
    </div>
  )
}

export default function CoinChartPanel() {
  const selectedStock = useAppStore((s) => s.selectedStock)
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  // S13 — 지표 서브패널(RSI/MACD/거래량) 컨테이너 + 핸들
  const rsiRef = useRef<HTMLDivElement>(null)
  const macdRef = useRef<HTMLDivElement>(null)
  const volRef = useRef<HTMLDivElement>(null)
  const panesRef = useRef<IndicatorPanes | null>(null)
  // ★실시간 캔들(2026-11-14)★ 캔들을 한 번 그리고 끝나던 것을, 실시세 틱마다 마지막 봉을
  //   고치고 봉 길이가 지나면 새 봉을 연다(`lib/liveCandle.ts`). 시리즈 전체를 다시
  //   그리지 않는다(`series.update` 만) — 저사양 PC 기준.
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const lastCandleRef = useRef<LiveCandle | null>(null)
  const indicatorSettings = useChartSettingsStore((s) => s.settings.coin)
  const [tf, setTf] = useState<typeof TIMEFRAMES[number]['id']>('60')
  const [loading, setLoading] = useState(true)
  // ★'조회가 실패했다' 와 '그릴 것이 없다' 는 다른 말이다★ 종전에는 문자열 하나라
  // 화면이 둘 다 「차트 로딩 실패:」 빨강으로 그렸다 — 신규 상장 코인을 열어 본 고객이
  // 일어난 적 없는 장애를 읽었다(§178). 갈래를 값으로 들고 다닌다.
  const [error, setError] = useState<ChartNotice | null>(null)
  // 폴링(2.5초)이 같은 문구를 다시 넣어도 **객체가 새로 생겼다는 이유만으로** 리렌더가
  // 돌지 않게 한다 — 종전 문자열 상태가 공짜로 해 주던 일이다(저사양 PC 기준).
  const setNotice = useCallback((next: ChartNotice | null) => {
    setError((prev) => {
      if (prev === next) return prev
      if (prev && next && prev.text === next.text && prev.failed === next.failed) return prev
      return next
    })
  }, [])
  // 틱 모드 여부 — 캔들 대신 체결(trades) 라인/포인트로 표시 (KR 전용)
  const isTickMode = tf === 'T'
  const [ticker, setTicker] = useState<CcxtTicker | null>(null)
  const [tickerState, setTickerState] = useState<'loading' | 'ok' | 'unavailable'>('loading')
  /*
    ★이 헤더의 값을 준 거래소★ (백로그 조각 ㊸)
    캔들과 시세는 **다른 라우트**다. 시세는 이제 후보 거래소를 순서대로 두드리므로
    (`fetchGlobalTickerAcross`) 캔들이 온 거래소와 다를 수 있다 — 실제로 지금 운영이
    그렇다(바이낸스 티커 500 / OKX 200). 그래서 값이 캔들 거래소가 아닌 곳에서 왔으면
    헤더가 그 사실을 밝힌다.
  */
  const [tickerSource, setTickerSource] = useState<string | null>(null)
  /*
    ★이 차트를 실제로 그린 거래소★ (백로그 조각 ㊺)
    캔들도 이제 후보 거래소를 순서대로 두드린다(`fetchGlobalCandlesAcross`) — 그래서
    헤더 옆 칸이 **물어본 거래소**를 적으면 거짓이 될 수 있다(§178). 값이 오기 전과
    전부 실패했을 때만 물어본 거래소로 되돌아간다(그때는 화면에 캔들 자체가 없다).
  */
  const [candleExchange, setCandleExchange] = useState<string | null>(null)

  // 활성 인스턴스 자산군 — OrderPanelRouter 와 동일 우선순위
  const active = instances.find((i) => i.id === activeInstanceId)
  const assetClass = active?.assetClass ?? (active ? brokerAssetClass(active.brokerType) : undefined)
  const isGlobal = assetClass === 'spot' || assetClass === 'futures'

  const code = selectedStock?.code ?? ''
  const market = !isGlobal && code ? normalizeUpbitMarket(code) : null
  // 활성 인스턴스 거래소 (coin_kr: upbit|bithumb|coinone). 코인원 인스턴스면 코인원 캔들.
  const krExchange = !isGlobal ? krExchangeFor(active?.brokerType) : 'upbit'
  // 틱차트 지원 거래소만 '틱' 버튼 노출 (업비트/코인원). 빗썸은 체결 라우트 없음. 글로벌 미지원.
  const tickSupported = !isGlobal && TICK_EXCHANGES.has(krExchange)
  const ccxtSymbol = isGlobal && code ? toCcxtSymbol(code, assetClass as 'spot' | 'futures') : null
  const globalExchange = exchangeIdFor(active?.brokerType)
  const symbol = isGlobal
    ? (ccxtSymbol ? ccxtSymbol.split(':')[0] : '')
    : (market?.startsWith('KRW-') ? market.slice(4) : market ?? '')
  // 차트를 그릴 수 있는 상태인가 (KR=KRW 마켓 코드, 글로벌=ccxt 심볼 변환 성공)
  const canChart = isGlobal ? !!ccxtSymbol : !!market

  // ── 캔들 차트 — KR(백엔드 crypto candles) + 글로벌(백엔드 futures candles) 공통 ──
  useEffect(() => {
    // 서브패널 정리 헬퍼 — 메인 차트 remove 보다 먼저 dispose (동기화 구독 해제 순서)
    const disposePanes = () => {
      panesRef.current?.dispose()
      panesRef.current = null
    }
    if (!canChart || isTickMode) {
      // 심볼 없음/틱 모드 — 남아있는 차트 정리 (stale 차트 잔상 방지)
      // (틱 모드는 아래 별도 useEffect 가 담당)
      disposePanes()
      if (chartRef.current) {
        chartRef.current.remove()
        chartRef.current = null
      }
      setLoading(false)
      return
    }
    let cancelled = false
    const tfDef = TIMEFRAMES.find((t) => t.id === tf)!
    // 이번 로드에서 **실제로** 캔들을 준 거래소. 성공했을 때만 헤더에 적는다.
    let usedExchange: string | null = null

    setLoading(true)
    setNotice(null)

    // 캔들 소스: 전부 우리 백엔드 실캔들 라우트 (거래소 공개 API 프록시 — 가짜 생성 금지).
    // - KR(업비트/빗썸/코인원): /api/crypto/candles/{market}
    // - 글로벌(바이낸스/바이비트/OKX...): /api/futures/candles/{symbol} (ccxt public)
    // 반환은 공통 {time, open, high, low, close, volume} 배열(과거→최신).
    const loadCandles = async (): Promise<IndCandle[]> => {
      if (isGlobal) {
        // 거래소 하나가 죽었다고 차트가 통째로 비면 안 된다(조각 ㊺ · 운영 실측 근거는
        // `coinmarket.ts` 의 `fetchGlobalCandlesAcross` 주석에 있다 — 바이낸스 0개 / OKX 정상).
        const res = await fetchGlobalCandlesAcross(ccxtSymbol!, globalExchange, tfDef.be, 120)
        const rows = res.candles
        if (rows.length === 0) {
          // ★사유가 '어디를 물어봤는지' 를 정확히 말한다★ 여러 곳을 두드려 놓고
          // 한 곳 이름만 적으면 고객은 바이낸스만 확인하고 만다.
          const names = res.tried.map((ex) => exchangeDisplayName(ex) ?? ex).join('·')
          // ★어느 것이 사실이고 어느 것이 장애인지를 갈라 말한다★ 여태까지는 HTTP 500 도,
          // 인터넷 끊김도 전부 「캔들 없음」 한 줄이라 고객이 시장 사실로 읽었다.
          const view = globalCandleUnavailable({ failure: res.failure, triedLabel: names || globalExchange })
          throw new CandlesUnavailable(view.text, view.failed)
        }
        usedExchange = res.exchange
        return rows.map((c) => ({
          time: Math.floor(c.time / 1000),   // epoch ms → sec
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: c.volume,
        }))
      }
      // KR — 백엔드 candles (이미 과거→최신 정렬, ISO KST timestamp)
      // ★실패를 「캔들 없음」으로 위장하지 않는다★ 사유 문장은 `lib/coinCandleChart.ts` 가 만든다.
      const res = await fetchCryptoCandlesResult(market!, krExchange, tfDef.be, 120)
      const rows = res.candles
      if (rows.length === 0) {
        // 문장은 종전 그대로다. 달라진 것은 **갈래가 화면까지 살아서 간다**는 것 —
        // 종전엔 `Error` 로 던져 `catch` 에서 문자열만 남았고, 그래서 이 모듈이 애써
        // 갈라 놓은 「캔들 없음 — 업비트가 … 0개를 회신」 도 빨간 「로딩 실패」 로 뒤집혔다.
        throw new CandlesUnavailable(
          candleChartUnavailableReason({
            failure: res.failure,
            candleCount: rows.length,
            exchange: krExchange,
            timeframeLabel: tfDef.label,
            // ★이 경로의 0개는 «거래소가 0개를 줬다» 가 아니다★ 백엔드
            // `/api/crypto/candles` 는 조회 실패도 200+빈 목록으로 준다
            // (`coinCandleChart` 머리말의 실측). 그 사실을 문장이 말한다.
            zeroMeans: 'no_source',
          }),
          res.failure != null,
        )
      }
      return rows.map((c) => ({
        time: Math.floor(new Date(c.timestamp + '+09:00').getTime() / 1000),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      }))
    }

    loadCandles()
      .then((candles) => {
        if (cancelled || !containerRef.current) return

        disposePanes()
        if (chartRef.current) {
          chartRef.current.remove()
          chartRef.current = null
        }

        const chart = createChart(containerRef.current, {
          layout: {
            background: { type: ColorType.Solid, color: CHART_BG },
            textColor: CHART_TEXT_MUTED,
            attributionLogo: false, // #39 TradingView 로고 숨김
          },
          grid: {
            vertLines: { color: CHART_GRID },
            horzLines: { color: CHART_GRID },
          },
          timeScale: {
            borderColor: CHART_BORDER,
            timeVisible: true,
            secondsVisible: false,
          },
          rightPriceScale: { borderColor: CHART_BORDER, minimumWidth: CHART_AXIS_MIN_WIDTH },
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        })
        chartRef.current = chart

        const series = chart.addCandlestickSeries(candleColors)
        series.setData(candles as Parameters<typeof series.setData>[0])
        candleSeriesRef.current = series
        {
          const lc = candles[candles.length - 1]
          // 시각이 초(숫자)일 때만 실시간 봉을 잇는다 — 문자열 날짜면 격자를 계산할 수 없다.
          lastCandleRef.current = lc && typeof lc.time === 'number'
            ? { time: lc.time, open: lc.open, high: lc.high, low: lc.low, close: lc.close }
            : null
        }

        // S13 — 오버레이(다중 MA/EMA/볼린저) + 서브패널(RSI/MACD/거래량).
        // 계산식은 백엔드 app/engine/indicators.py 동일(useChartIndicators 참조).
        applyOverlayIndicators(chart, candles, indicatorSettings)
        panesRef.current = createIndicatorPanes({
          main: chart,
          mainSeries: series,
          candles,
          settings: indicatorSettings,
          els: { rsi: rsiRef.current, macd: macdRef.current, volume: volRef.current },
          timeVisible: true, // 분/시봉 — 하단 시간축에 시:분 표시
        })

        chart.timeScale().fitContent()
        setCandleExchange(usedExchange)
        setLoading(false)
      })
      .catch((e) => {
        if (cancelled) return
        // 캔들이 없으면 헤더도 어느 거래소라고 말하지 않는다 — 그릴 것이 없다.
        setCandleExchange(null)
        // ★모르는 예외는 '실패' 쪽으로 틀린다★ 갈래를 실어 보낸 것(`CandlesUnavailable`)만
        // 시장 사실일 수 있고, 나머지는 전부 진짜 사고다.
        setNotice(e instanceof CandlesUnavailable
          ? { text: e.message, failed: e.failed }
          // ★영어를 그대로 싣지 않는다(조각 ㉠²)★ 여기 오는 실패는 갈래를 실어 보낸
          // `CandlesUnavailable` 이 **아닌** 것들이라 사유가 백엔드 형식(`/path → 500: {…}`)
          // 이거나, 서버에 닿지도 못한 런타임의 영어(`Failed to fetch`)다.
          : { text: apiErrorText(e, '차트를 불러오지 못했습니다.'), failed: true })
        setLoading(false)
      })

    return () => {
      cancelled = true
      candleSeriesRef.current = null
      lastCandleRef.current = null
      disposePanes()
      if (chartRef.current) {
        chartRef.current.remove()
        chartRef.current = null
      }
    }
  }, [canChart, isGlobal, market, ccxtSymbol, globalExchange, tf, krExchange, isTickMode, indicatorSettings])

  // ── crypto(KR): 틱(체결) 차트 — 최근 체결을 시간축 가격 라인/포인트로 표시 ──────
  // 실데이터만: /api/crypto/trades 로 최근 N건 로드 후 2.5초 폴링으로 최신 체결 갱신.
  // 상승(bid 체결)=빨강, 하락(ask 체결)=파랑 포인트. 라인은 체결가 궤적.
  useEffect(() => {
    if (isGlobal || !market || !isTickMode) return
    if (!tickSupported) {
      // 틱 미지원 거래소(빗썸 등) — 차트 정리 후 에러 안내
      if (chartRef.current) {
        chartRef.current.remove()
        chartRef.current = null
      }
      setLoading(false)
      // 지원하지 않는 것은 **실패가 아니다** — 다시 눌러도 같으니 장애처럼 그리지 않는다.
      setNotice({ text: `${krExchange}는 틱(체결) 차트를 지원하지 않습니다.`, failed: false })
      return
    }
    let cancelled = false
    setLoading(true)
    setNotice(null)

    // 최신→과거로 내려온 체결을 과거→최신, 시간 오름차순(중복 time 제거)으로 정렬.
    // lightweight-charts 는 동일 time 값을 허용하지 않으므로 같은 초의 체결은 마지막 것만 사용.
    const toSeries = (trades: { time: number; price: number; side: 'bid' | 'ask' }[]) => {
      const bySec = new Map<number, { price: number; side: 'bid' | 'ask' }>()
      for (const t of trades) {
        if (!t.time || t.price <= 0) continue
        bySec.set(Math.floor(t.time / 1000), { price: t.price, side: t.side })
      }
      return Array.from(bySec.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([sec, v]) => ({
          time: sec as never,
          value: v.price,
          // 체결 방향 색: 매수=빨강 / 매도=파랑 (KRX 관례)
          color: v.side === 'ask' ? CHART_DOWN : CHART_UP,
        }))
    }

    // 라인 색은 마지막 체결 방향으로 동적 지정 (개별 포인트 색은 markers 로 표현 어려워
    // 라인 색만 최신 체결 방향에 맞춤). 포인트는 크게 표시해 체결 흐름을 드러냄.
    const render = (points: ReturnType<typeof toSeries>) => {
      if (cancelled || !containerRef.current || points.length === 0) return
      if (chartRef.current) {
        chartRef.current.remove()
        chartRef.current = null
      }
      const chart = createChart(containerRef.current, {
        layout: {
          background: { type: ColorType.Solid, color: CHART_BG },
          textColor: CHART_TEXT_MUTED,
          attributionLogo: false, // #39 TradingView 로고 숨김
        },
        grid: {
          vertLines: { color: CHART_GRID },
          horzLines: { color: CHART_GRID },
        },
        timeScale: {
          borderColor: CHART_BORDER,
          timeVisible: true,
          secondsVisible: true,   // 틱은 초 단위 표시
        },
        rightPriceScale: { borderColor: CHART_BORDER },
        width: containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      })
      chartRef.current = chart

      const lastSide = points[points.length - 1].color
      const line = chart.addLineSeries({
        color: lastSide,
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        pointMarkersVisible: true,   // 각 체결 지점 마커 표시
        pointMarkersRadius: 2,
        lastValueVisible: true,
        priceLineVisible: false,
      })
      line.setData(points.map((p) => ({ time: p.time, value: p.value })))
      chart.timeScale().fitContent()
    }

    // ★실패와 「체결이 없다」를 갈라 말한다(§178)★ 여태 HTTP 오류·네트워크 끊김·
    // 형식 불일치가 모두 빈 배열로 내려와 「체결 데이터 없음 (연결 확인)」 한 줄이 됐다 —
    // 고객은 서버가 죽은 순간을 "이 코인은 체결이 없구나" 로 읽었다. 그리고 체결이
    // 왔는데 좌표가 하나도 안 남으면 오류도 차트도 없는 **빈 상자**만 남았다.
    fetchCryptoTradesResult(symbol, krExchange, TICK_COUNT)
      .then(({ trades, failure }) => {
        if (cancelled) return
        const points = failure ? [] : toSeries(trades)
        const reason = tickChartUnavailableReason({
          failure, tradeCount: trades.length, pointCount: points.length, exchange: krExchange,
        })
        if (reason) {
          // `tickChartUnavailableReason` 이 이미 갈라 놓은 판정을 그대로 쓴다 —
          // failure 가 있으면 조회 실패, 없으면 체결이 0건이라는 사실이다.
          setNotice({ text: reason, failed: failure != null })
          setLoading(false)
          return
        }
        render(points)
        setLoading(false)
      })
      .catch((e) => {
        if (cancelled) return
        setNotice({ text: apiErrorText(e, '체결(틱) 데이터를 불러오지 못했습니다.'), failed: true })
        setLoading(false)
      })

    // 최신 체결 폴링 — 전체 재조회 후 시리즈 갱신 (실데이터만, 누적 재구성)
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(async () => {
      const { trades, failure } = await fetchCryptoTradesResult(symbol, krExchange, TICK_COUNT)
      if (cancelled) return
      const points = failure ? [] : toSeries(trades)
      if (points.length === 0) {
        // ★이미 그려진 차트를 폴링 한 번 실패로 지우지 않는다★ 사유를 띄우면 화면이
        // 오류 뷰로 바뀌며 차트가 통째로 사라진다 — 2.5초짜리 순간 장애에 그러면
        // 보던 체결 궤적을 잃는다. 그릴 것이 아예 없을 때만 사유를 낸다.
        if (!chartRef.current) {
          setNotice({
            text: tickChartUnavailableReason({
              failure, tradeCount: trades.length, pointCount: 0, exchange: krExchange,
            }),
            failed: failure != null,
          })
        }
        return
      }
      setNotice(null)
      // 차트가 없으면(초기 로드 실패 후 복구) 새로 생성, 있으면 기존 시리즈 교체
      if (!chartRef.current) {
        render(points)
      } else {
        chartRef.current.remove()
        chartRef.current = null
        render(points)
      }
    }, TICK_POLL_MS)

    return () => {
      cancelled = true
      stop()
      if (chartRef.current) {
        chartRef.current.remove()
        chartRef.current = null
      }
    }
  }, [isGlobal, market, isTickMode, krExchange, symbol, tickSupported])

  // ── spot/futures: 실시세 — 공유 폴러 구독 (/api/futures/ticker) ───────────────
  // ★더 이상 이 패널이 직접 두드리지 않는다★ 호가창·종목바·재무패널이 같은 심볼을
  // 동시에 볼 수 있다 — 실제 네트워크 호출은 심볼당 1개뿐이다(`lib/cryptoQuoteHub.ts`).
  const globalTickerExchange = exchangeIdFor(active?.brokerType)
  const globalTickerRes = useGlobalTicker(isGlobal && ccxtSymbol ? ccxtSymbol : null, globalTickerExchange)
  useEffect(() => {
    if (!isGlobal || !ccxtSymbol) {
      setTicker(null)
      setTickerSource(null)
      return
    }
    if (globalTickerRes === null) {
      setTickerState('loading')
      return
    }
    const t = globalTickerRes.ok ? globalTickerRes.hit.ticker : null
    if (t && typeof t.last === 'number' && t.last > 0) {
      setTicker(t)
      // 물어본 거래소가 아니라 **응답이 스스로 밝힌 거래소**를 적는다.
      setTickerSource(globalTickerRes.ok ? globalTickerRes.hit.exchange : null)
      setTickerState('ok')
    } else {
      // mock 폴백/미지원 거래소 — 가짜 시세 표시 금지, 정직한 빈상태
      setTicker(null)
      setTickerSource(null)   // 낡은 출처가 빈 화면에 남으면 '저기서 받고 있다' 로 읽힌다
      setTickerState('unavailable')
    }
  }, [isGlobal, ccxtSymbol, globalTickerRes])

  // ── 실시간 캔들 — 실시세 틱(WS 1순위·폴링 안전망, `cryptoQuoteHub`)으로 마지막 봉 갱신 ──
  //   호가창·종목바와 **같은 공유 구독**이라 네트워크 호출이 늘지 않는다.
  const krLiveTicker = useKrTicker(!isGlobal && !isTickMode && symbol ? symbol : null, krExchange)
  const livePrice = isGlobal
    ? (globalTickerRes && globalTickerRes.ok ? Number(globalTickerRes.hit.ticker.last ?? 0) : 0)
    : (krLiveTicker && krLiveTicker.ok ? Number(krLiveTicker.ticker.price ?? 0) : 0)
  useEffect(() => {
    if (isTickMode || !(livePrice > 0)) return
    const series = candleSeriesRef.current
    const r = applyLiveTick(lastCandleRef.current, livePrice, Math.floor(Date.now() / 1000), candleSeconds(tf))
    if (!series || !r) return
    lastCandleRef.current = r.candle
    series.update(r.candle as Parameters<typeof series.update>[0])
  }, [livePrice, tf, isTickMode])

  // 컨테이너 크기 변화(창 최대화·패널 리사이즈) 추적 — 차트를 컨테이너에 맞춰 리사이즈.
  // 컨테이너가 나타나는 조건(심볼·error)이 바뀔 때마다 재부착해 항상 살아있게 한다.
  // 심볼 없음·에러 상태에선 컨테이너(ref div)가 없으므로 미부착.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        })
      }
      // S13 — 서브패널도 함께 리사이즈
      panesRef.current?.charts.forEach(({ chart, el: paneEl }) => {
        chart.applyOptions({ width: paneEl.clientWidth, height: paneEl.clientHeight })
      })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [isGlobal, market, ccxtSymbol, error])

  // ── 공통 차트 본문 — 메인 차트 스택 + S13 서브패널 + 로딩/에러 오버레이 ────────
  const chartBody = error ? (
    // ★실패만 실패라고 부른다★ 응답이 정상이었고 그릴 것만 없었으면 빨강도, 「실패」 라는
    // 말도 쓰지 않는다 — 고객이 있지도 않은 장애를 확인하러 가지 않게.
    chartNoticeBox(
      error.failed ? `차트 로딩 실패: ${error.text}` : error.text,
      error.failed ? 'text-loss' : 'text-slate-500',
    )
  ) : (
    <div className="flex-1 relative min-h-0">
      {/* S13 차트 스택 — 메인(flex-1) + 활성 서브패널(고정 높이, 틱 모드 제외) */}
      <div className="absolute inset-0 flex flex-col">
        <div ref={containerRef} className="flex-1 min-h-0" />
        {!isTickMode && indicatorSettings.rsi.enabled && (
          <div ref={rsiRef} className="h-20 shrink-0 border-t border-navy-800" />
        )}
        {!isTickMode && indicatorSettings.macd.enabled && (
          <div ref={macdRef} className="h-20 shrink-0 border-t border-navy-800" />
        )}
        {!isTickMode && indicatorSettings.volume.enabled && (
          <div ref={volRef} className="h-14 shrink-0 border-t border-navy-800" />
        )}
      </div>
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center text-xxs text-slate-500 bg-navy-950/60">
          차트 로딩 중...
        </div>
      )}
    </div>
  )

  // 타임프레임 버튼 — 글로벌은 '틱' 제외(체결 라우트 없음), KR 은 지원 거래소만 노출
  const tfButtons = (
    <>
      {TIMEFRAMES.filter((t) => t.id !== 'T' || tickSupported).map((t) => (
        <button
          key={t.id}
          onClick={() => setTf(t.id)}
          className={`px-1.5 py-0.5 rounded text-xxs transition ${
            tf === t.id
              ? 'bg-warn/30 text-warn font-bold'
              : 'text-slate-500 hover:text-slate-200'
          }`}
        >{t.label}</button>
      ))}
      {/* #37 — 활성 보조지표 라벨(코인 차트). 캔들 모드에서만. */}
      {!isTickMode && (
        <div className="flex items-center gap-1 ml-1">
          {indicatorSettings.mas.map((ma, i) =>
            ma.enabled ? <span key={`ma-${i}`} className="text-xxs text-slate-500 px-1 rounded bg-navy-800">MA{ma.period}</span> : null,
          )}
          {indicatorSettings.ema.enabled && <span className="text-xxs text-slate-500 px-1 rounded bg-navy-800">EMA{indicatorSettings.ema.period}</span>}
          {indicatorSettings.bollinger.enabled && <span className="text-xxs text-slate-500 px-1 rounded bg-navy-800">BB{indicatorSettings.bollinger.period}</span>}
          {indicatorSettings.rsi.enabled && <span className="text-xxs text-slate-500 px-1 rounded bg-navy-800">RSI{indicatorSettings.rsi.period}</span>}
          {indicatorSettings.macd.enabled && <span className="text-xxs text-slate-500 px-1 rounded bg-navy-800">MACD</span>}
          {indicatorSettings.volume.enabled && <span className="text-xxs text-slate-500 px-1 rounded bg-navy-800">거래량</span>}
        </div>
      )}
      {/* S13 — 지표 설정 ⚙ (캔들 모드에서만 적용. 틱 모드는 미적용) */}
      {!isTickMode && (
        <div className="ml-1">
          <IndicatorSettingsPopover kind="coin" />
        </div>
      )}
    </>
  )

  // ── 글로벌(spot/futures) 렌더 — 실시세 헤더 + 거래소 실캔들 차트 (v13) ─────────
  if (isGlobal) {
    const changePct = ticker?.percentage ?? 0
    const up = changePct >= 0
    return (
      <div className="panel h-full flex flex-col">
        <div className="panel-header shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-warn text-xs font-bold">
              ₿ {assetClass === 'futures' ? '선물 차트' : '현물 차트'}
            </span>
            {/* ★이 칸은 '차트를 그린 거래소' 다★ 캔들이 후보 거래소를 돌아 오므로
                물어본 거래소를 적으면 거짓이 될 수 있다(조각 ㊺). 캔들이 없을 때만
                물어본 거래소로 되돌아간다 — 그때는 차트 자리에 사유가 떠 있다. */}
            {symbol && (
              <span className="text-xxs text-slate-400">
                {symbol} (USDT) · {exchangeDisplayName(candleExchange ?? globalExchange) ?? globalExchange}
              </span>
            )}
            {ticker && tickerState === 'ok' && (
              <span className="flex items-center gap-1.5">
                {/* 값이 캔들과 다른 거래소에서 왔을 때만 적는다 — 같으면 옆 칸이 이미 말했다. */}
                {quoteSourceNote(tickerSource, candleExchange ?? globalExchange) && (
                  <span className="text-xxs text-slate-500">
                    출처 {quoteSourceNote(tickerSource, candleExchange ?? globalExchange)}
                  </span>
                )}
                <span className="font-mono font-bold text-xs text-slate-100">
                  {/* 고정 4자리로는 0.000401 이 `0.0004`, 그보다 싼 종목은 `0` 이 됐다.
                      시세를 못 받았으면 `0` 이 아니라 `-` 다(§178 — 0 은 값이다).
                      ★이 헤더는 언제나 USDT 다★ (`isGlobal` 갈래 안이고 바로 옆에
                      `(USDT)` 라고 쓴다) KRW 표를 걸면 `82150.5` 가 `82,151` 이 된다. */}
                  {formatCoinPriceIn(ticker.last, 'USDT')}
                </span>
                {/* 상승=빨강 / 하락=파랑 */}
                <span className={`font-mono text-xxs ${up ? 'text-profit' : 'text-loss'}`}>
                  {up ? '+' : ''}{changePct.toFixed(2)}%
                </span>
              </span>
            )}
            {code && ccxtSymbol && tickerState === 'unavailable' && (
              <span className="text-xxs text-slate-600">실시세 연결 안 됨</span>
            )}
          </div>
          <div className="flex items-center gap-0.5">{tfButtons}</div>
        </div>

        {!code && chartNoticeBox('코인 종목을 선택하세요.')}
        {code && !ccxtSymbol && chartNoticeBox(<>지원하지 않는 심볼 형식입니다: {code}</>)}
        {code && ccxtSymbol && chartBody}
      </div>
    )
  }

  // ── crypto(KR) 렌더 — 거래소 실캔들 차트 (v13: 트레이딩뷰 토글 제거) ───────────
  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-header shrink-0 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-warn text-xs font-bold">₿ 코인 차트</span>
          {symbol && (
            <span className="text-xxs text-slate-400">
              {symbol} (KRW) · {krExchange === 'coinone' ? '코인원' : krExchange === 'bithumb' ? '빗썸' : '업비트'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5">{tfButtons}</div>
      </div>

      {!market && !code && chartNoticeBox('코인 종목을 선택하세요.')}
      {!market && code && chartNoticeBox(
        <div>
          <div>{code} — 업비트 KRW 마켓이 아닙니다.</div>
          <div className="text-slate-600 mt-1">차트 준비 중 (가짜 환산 표시 안 함)</div>
        </div>,
      )}
      {market && chartBody}
    </div>
  )
}
