// 코인 캔들 차트 — 업비트 API 직접 호출
// CoinTicker 의 코인 클릭 시 모달로 표시

import { useEffect, useRef, useState } from 'react'
import { createChart, ColorType, type IChartApi, type ISeriesApi } from 'lightweight-charts'
import { candleColors, CHART_BG, CHART_GRID, CHART_BORDER, CHART_TEXT_MUTED } from '../../lib/chartTheme'
// ★실패 문장은 캔들 차트 한 벌이 만든다★ 형제 `CoinChartPanel:170` 이 쓰는 것과 같은 함수다 —
// 같은 실패에 두 벌의 말이 생기지 않게. 이 파일은 갈래(`TickFailure`)만 정한다.
import { candleChartUnavailableReason, candleTimeoutMessage, EXCHANGE_CANDLE_TIMEOUT_MS } from '../../lib/coinCandleChart'
import type { TickFailure } from '../../lib/coinTickChart'
// ★헤더의 "실시간 캔들" 을 사실로 만든다★ 종전엔 REST 1회성 fetch 뿐이라 모달을 열어
// 둬도 마지막 캔들이 안 자랐다(§178 — 라벨-동작 불일치). 틱 소스는 1단계에서 만든
// 심볼당 공유 폴러(`useKrTicker` — 4초 주기, WS 아님)를 그대로 쓴다. 마지막 캔들만
// 갱신하는 틀은 `ChartPanel.tsx`(주식, `alpha:tick` 구독)와 같다 — 틀은 베끼고
// 틱 소스만 바꾼다.
import { useKrTicker } from '../../hooks/useCryptoQuote'

/** 갈래를 정한 실패 — `message` 는 이미 고객이 읽을 말이다(브라우저가 던진 것과 구분한다). */
class CandleLoadError extends Error {}

interface UpbitCandle {
  candle_date_time_kst: string
  opening_price: number
  high_price: number
  low_price: number
  trade_price: number
  candle_acc_trade_volume: number
}

interface Props {
  symbol: string  // BTC, ETH, ...
  name: string
  onClose: () => void
}

const TIMEFRAMES = [
  { id: '1', label: '1분', api: 'minutes/1' },
  { id: '5', label: '5분', api: 'minutes/5' },
  { id: '15', label: '15분', api: 'minutes/15' },
  { id: '60', label: '1시', api: 'minutes/60' },
  { id: 'D', label: '일', api: 'days' },
] as const

export default function CoinChart({ symbol, name, onClose }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  // 마지막 캔들 — 틱이 올 때마다 여기만 갱신하고 `series.update(...)`로 반영한다
  // (`series.setData` 전체 재호출 없이 마지막 봉만 실시간으로 자란다).
  const lastCandleRef = useRef<{ time: number; open: number; high: number; low: number; close: number } | null>(null)
  const [tf, setTf] = useState<typeof TIMEFRAMES[number]['id']>('60')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>('')

  useEffect(() => {
    let cancelled = false

    const tfDef = TIMEFRAMES.find((t) => t.id === tf)!
    const market = `KRW-${symbol}`
    const url = `https://api.upbit.com/v1/candles/${tfDef.api}?market=${market}&count=120`

    setLoading(true)
    setError('')

    // 갈래 → 문장. `exchange` 표기는 형제(`CoinChartPanel`)가 넘기는 것과 같은 토큰이다.
    const failText = (failure: TickFailure | null, candleCount: number) =>
      candleChartUnavailableReason({
        failure,
        candleCount,
        exchange: 'upbit',
        timeframeLabel: tfDef.label,
        // ★여기만 «0개 = 시장 사실» 이다★ 위 `url` 이 `api.upbit.com` 을 **직접**
        // 두드리므로 200+0개는 업비트가 실제로 0개를 준 것이다. 우리 백엔드를 거치는
        // 형제들(`CoinChartPanel`·`SymbolCandleChart`)은 `'no_source'` 다.
        zeroMeans: 'absent',
      })

    // ★㋿¹³⁸ — `fetch` 는 스스로 끊지 않는다★ 상한이 없으면 응답이 끝내 안 올 때
    // `.then`·`.catch` 어느 쪽도 돌지 않아 `setLoading(false)` 가 영영 실행되지 않고
    // 「⟳ 로딩 중...」이 멈추지 않는다. 우리 백엔드가 아니라 외부 거래소라 `timedFetch`
    // (BACKEND_BASE·콜드스타트 재시도 전제)는 맞지 않으므로 `AbortController` 로 건다.
    let timedOut = false
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      timedOut = true
      ctl.abort()
    }, EXCHANGE_CANDLE_TIMEOUT_MS)

    fetch(url, { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw new CandleLoadError(failText({ kind: 'http', status: r.status }, 0))
        // 200 인데 본문이 JSON 이 아니면 파서가 영어로 던진다 — 그 전에 갈래를 정한다.
        return r.json().catch(() => {
          throw new CandleLoadError(failText({ kind: 'shape' }, 0))
        })
      })
      .then((raw: unknown) => {
        if (cancelled || !containerRef.current) return
        if (!Array.isArray(raw)) throw new CandleLoadError(failText({ kind: 'shape' }, 0))
        const data = raw as UpbitCandle[]
        // ★빈 차트로 넘기지 않는다★ 0개는 "이 코인엔 이 주기 캔들이 없다" 는 사실이고,
        // 종전에는 아무 말 없이 빈 차트만 그렸다(§178 — 실패를 시장 사실로 위장).
        if (data.length === 0) throw new CandleLoadError(failText(null, 0))

        // 기존 차트 제거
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
          rightPriceScale: { borderColor: CHART_BORDER },
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        })
        chartRef.current = chart

        const series = chart.addCandlestickSeries(candleColors)

        // 업비트는 최신순 → 과거순으로 뒤집기
        const candles = data
          .slice()
          .reverse()
          .map((c) => ({
            time: Math.floor(new Date(c.candle_date_time_kst + '+09:00').getTime() / 1000),
            open: c.opening_price,
            high: c.high_price,
            low: c.low_price,
            close: c.trade_price,
          }))

        series.setData(candles as Parameters<typeof series.setData>[0])
        chart.timeScale().fitContent()
        candleSeriesRef.current = series
        const last = candles[candles.length - 1]
        lastCandleRef.current = { ...last }
        setLoading(false)
      })
      .catch((e) => {
        if (cancelled) return
        // 갈래를 정한 것은 이미 고객이 읽을 말이다. 그 밖은 브라우저가 던진 `Failed to
        // fetch` 뿐이라 **사유가 아니다** — 지어내지 않고 '닿지 못했다'만 말한다.
        // ★상한에 걸린 경우는 갈라 말한다★ 그때 `e` 는 영문 `AbortError` 라 화면에 흘리면
        // 안 되고, '닿지 못했다'도 참이 아니다(닿았는지는 모른다). `network` 갈래의
        // `message` 슬롯에 그 사실만 싣는다 — 새 갈래 0개.
        setError(e instanceof CandleLoadError
          ? e.message
          : failText({ kind: 'network', message: timedOut ? candleTimeoutMessage() : '' }, 0))
        setLoading(false)
      })
      .finally(() => clearTimeout(timer))

    return () => {
      cancelled = true
      clearTimeout(timer)
      // 종목·주기를 바꾸면 이전 조회는 결과가 버려진다(`cancelled`) — 매달아 두지 않고 끊는다.
      // 이때의 거절은 위 `.catch` 가 `cancelled` 로 먼저 걸러 화면에 닿지 않는다.
      ctl.abort()
    }
  }, [symbol, tf])

  // 리사이즈 옵저버
  useEffect(() => {
    if (!containerRef.current) return
    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        })
      }
    })
    ro.observe(containerRef.current)
    return () => {
      ro.disconnect()
      if (chartRef.current) {
        chartRef.current.remove()
        chartRef.current = null
      }
      candleSeriesRef.current = null
      lastCandleRef.current = null
    }
  }, [])

  // 실시간 틱 → 마지막 캔들의 고/저/종가 갱신.
  // 틱 소스는 WS 가 아니라 1단계에서 만든 심볼당 공유 폴러(4초 주기) — 과장하지 않는다.
  // 틀은 `ChartPanel.tsx`(주식, `alpha:tick`)와 같되, 코인은 그런 이벤트가 없어
  // `useKrTicker` 훅(현재 심볼을 그대로 구독)을 쓴다.
  const krTicker = useKrTicker(symbol, 'upbit')
  useEffect(() => {
    if (!krTicker || !krTicker.ok) return
    if (!candleSeriesRef.current || !lastCandleRef.current) return
    // 심볼 불일치 가드 — `useKrTicker` 가 이미 `symbol` 로 스코프돼 있지만,
    // `ChartPanel.tsx`(`detail.code !== stockCode`)와 같은 잣대를 한 벌 더 둔다.
    if (krTicker.ticker.symbol !== symbol) return
    const price = krTicker.ticker.price
    if (!price || price <= 0) return
    const cur = lastCandleRef.current
    const updated = {
      time: cur.time,
      open: cur.open,
      high: Math.max(cur.high, price),
      low: Math.min(cur.low, price),
      close: price,
    }
    lastCandleRef.current = updated
    candleSeriesRef.current.update(updated as Parameters<NonNullable<typeof candleSeriesRef.current>['update']>[0])
  }, [krTicker, symbol])

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="bg-navy-900 border border-navy-700 rounded-2xl w-[90%] max-w-4xl h-[80%] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-navy-700 shrink-0">
          <div>
            <h2 className="text-base font-bold text-bright">{name} ({symbol})</h2>
            <p className="text-xxs text-slate-500">업비트 KRW 마켓 · 실시간 캔들</p>
          </div>
          <div className="flex items-center gap-1">
            {TIMEFRAMES.map((t) => (
              <button
                key={t.id}
                onClick={() => setTf(t.id)}
                className={`px-2 py-1 rounded text-xxs transition ${
                  tf === t.id
                    ? 'bg-blue-600/30 text-blue-300 font-bold'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
            <button
              onClick={onClose}
              className="ml-2 w-7 h-7 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-200 hover:bg-navy-700"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 차트 영역 */}
        <div className="flex-1 relative">
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500 z-10">
              <span className="animate-spin mr-2">⟳</span> 로딩 중...
            </div>
          )}
          {error && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-loss z-10">
              차트 로딩 실패: {error}
            </div>
          )}
          <div ref={containerRef} className="w-full h-full" />
        </div>
      </div>
    </div>
  )
}
