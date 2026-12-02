/**
 * useChartIndicators — 차트 지표 계산 + lightweight-charts 부착 헬퍼 (S13, 2026-07-09)
 *
 * ⚠️ 계산식은 백엔드 `app/engine/indicators.py` 와 **동일 수식**이다(값 불일치 방지).
 *    각 함수 주석에 대응 백엔드 함수를 명시 — 수식을 바꿀 땐 반드시 양쪽을 함께 바꿀 것.
 * ⚠️ 정직 원칙(§178): 캔들 수가 지표 워밍업 기간에 못 미치면 해당 지표는 그리지 않는다
 *    (워밍업 구간 = null → 필터링. 가짜 패딩/외삽/랜덤 값 생성 금지).
 *
 * lightweight-charts(v4)는 멀티페인이 없으므로 서브패널(RSI/MACD/거래량)은
 * 차트 인스턴스 스택 + timeScale 동기화(subscribeVisibleLogicalRangeChange) +
 * 크로스헤어 동기화(subscribeCrosshairMove/setCrosshairPosition)로 구현한다.
 */
import {
  createChart, ColorType, LineStyle,
  type IChartApi, type ISeriesApi, type SeriesType, type Time,
  type MouseEventParams, type LogicalRange,
} from 'lightweight-charts'
import {
  CHART_BG, CHART_GRID, CHART_BORDER, CHART_TEXT, CHART_BASELINE,
  CHART_UP_FILL, CHART_DOWN_FILL,
  CHART_EMA, CHART_BB, CHART_RSI, CHART_MACD, CHART_MACD_SIGNAL,
  MA_SLOT_COLORS, CHART_AXIS_MIN_WIDTH,
} from '../lib/chartTheme'
import {
  useChartSettingsStore,
  type ChartKind, type ChartIndicatorSettings,
} from '../store/useChartSettingsStore'

// 차트에 이미 로드된 실캔들 (주식=일봉 'YYYY-MM-DD' 문자열, 코인=unix 초)
export interface IndCandle {
  time: string | number
  open: number
  high: number
  low: number
  close: number
  volume?: number
}

const round2 = (v: number) => Math.round(v * 100) / 100

// ─────────────────────────────────────────────────────────────────────────────
// 지표 계산 (백엔드 app/engine/indicators.py 와 1:1 대응)
// ─────────────────────────────────────────────────────────────────────────────

/** 단순 이동평균 ↔ indicators.sma(prices, period) — 윈도우 직접 합산(부동소수 결과까지 동일) */
export function smaSeries(prices: number[], period: number): (number | null)[] {
  if (period < 1 || prices.length < period) return prices.map(() => null)
  const out: (number | null)[] = new Array(period - 1).fill(null)
  for (let i = period - 1; i < prices.length; i++) {
    let sum = 0
    for (let j = i - period + 1; j <= i; j++) sum += prices[j]
    out.push(sum / period)
  }
  return out
}

/** 지수 이동평균 ↔ indicators.ema(prices, period) — k=2/(period+1), 시드=첫 period 단순평균 */
export function emaSeries(prices: number[], period: number): (number | null)[] {
  if (period < 1 || prices.length < period) return prices.map(() => null)
  const k = 2 / (period + 1)
  const out: (number | null)[] = new Array(period - 1).fill(null)
  let prev = prices.slice(0, period).reduce((a, b) => a + b, 0) / period
  out.push(prev)
  for (let i = period; i < prices.length; i++) {
    prev = prices[i] * k + prev * (1 - k)
    out.push(prev)
  }
  return out
}

/** RSI ↔ indicators.rsi(prices, period) — Wilder 평활. 백엔드처럼 2번째 값부터 round(…, 2) */
export function rsiSeries(prices: number[], period = 14): (number | null)[] {
  if (period < 1 || prices.length <= period) return prices.map(() => null)
  const out: (number | null)[] = new Array(period).fill(null)
  const gains: number[] = []
  const losses: number[] = []
  for (let i = 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1]
    gains.push(Math.max(diff, 0))
    losses.push(Math.max(-diff, 0))
  }
  let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period
  out.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss))
  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period
    out.push(avgLoss === 0 ? 100 : round2(100 - 100 / (1 + avgGain / avgLoss)))
  }
  return out
}

/** MACD ↔ indicators.macd(prices, fast, slow, signal) — 시그널=유효 MACD 값의 EMA */
export function macdSeries(prices: number[], fast = 12, slow = 26, signal = 9): {
  macd: (number | null)[]
  signal: (number | null)[]
  histogram: (number | null)[]
} {
  const emaFast = emaSeries(prices, fast)
  const emaSlow = emaSeries(prices, slow)
  const macdLine: (number | null)[] = prices.map((_, i) =>
    emaFast[i] != null && emaSlow[i] != null
      ? round2((emaFast[i] as number) - (emaSlow[i] as number))
      : null,
  )
  const validMacd = macdLine.filter((v): v is number => v != null)
  const signalRaw = validMacd.length >= signal ? emaSeries(validMacd, signal) : []
  const pad: (number | null)[] = new Array(macdLine.length - signalRaw.length).fill(null)
  const signalLine: (number | null)[] = pad.concat(signalRaw)
  const histogram = macdLine.map((m, i) =>
    m != null && signalLine[i] != null ? round2(m - (signalLine[i] as number)) : null,
  )
  return { macd: macdLine, signal: signalLine, histogram }
}

/** 볼린저밴드 ↔ indicators.bollinger_bands(prices, period, num_std) */
export function bollingerSeries(prices: number[], period = 20, numStd = 2): {
  upper: (number | null)[]
  middle: (number | null)[]
  lower: (number | null)[]
} {
  const middle = smaSeries(prices, period)
  const upper: (number | null)[] = []
  const lower: (number | null)[] = []
  for (let i = 0; i < prices.length; i++) {
    const m = middle[i]
    if (m != null) {
      let variance = 0
      for (let j = i - period + 1; j <= i; j++) variance += (prices[j] - m) ** 2
      const std = Math.sqrt(variance / period)
      upper.push(round2(m + numStd * std))
      lower.push(round2(m - numStd * std))
    } else {
      upper.push(null)
      lower.push(null)
    }
  }
  return { upper, middle: middle.map((v) => (v != null ? round2(v) : null)), lower }
}

// ─────────────────────────────────────────────────────────────────────────────
// lightweight-charts 부착 헬퍼
// ─────────────────────────────────────────────────────────────────────────────

// (number|null)[] → 라인 데이터 (null=워밍업 구간은 정직하게 제외 — §178)
function toLineData(candles: IndCandle[], values: (number | null)[]) {
  const out: { time: Time; value: number }[] = []
  for (let i = 0; i < candles.length; i++) {
    const v = values[i]
    if (v != null) out.push({ time: candles[i].time as Time, value: v })
  }
  return out
}

// 크로스헤어 동기화용 time 정규화 키.
// 주의: 'YYYY-MM-DD' 문자열로 넣은 time 은 이벤트에서 BusinessDay 객체로 돌아온다.
function timeKey(t: Time): string {
  if (typeof t === 'number') return String(t)
  if (typeof t === 'string') return t
  return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`
}

/**
 * 오버레이 지표(다중 MA / EMA / 볼린저밴드)를 메인 캔들 차트에 추가.
 * 캔들 수 부족(워밍업 미달) 지표는 시리즈 자체를 추가하지 않는다(정직 미표시).
 */
export function applyOverlayIndicators(
  chart: IChartApi,
  candles: IndCandle[],
  s: ChartIndicatorSettings,
): void {
  const closes = candles.map((c) => c.close)

  // 다중 MA — 슬롯 색 고정(MA_SLOT_COLORS), 기간 커스텀
  s.mas.forEach((ma, idx) => {
    if (!ma.enabled) return
    const data = toLineData(candles, smaSeries(closes, ma.period))
    if (!data.length) return
    chart
      .addLineSeries({
        color: MA_SLOT_COLORS[idx % MA_SLOT_COLORS.length],
        lineWidth: 1,
        priceLineVisible: false,
      })
      .setData(data)
  })

  // EMA
  if (s.ema.enabled) {
    const data = toLineData(candles, emaSeries(closes, s.ema.period))
    if (data.length) {
      chart
        .addLineSeries({ color: CHART_EMA, lineWidth: 1, priceLineVisible: false })
        .setData(data)
    }
  }

  // 볼린저밴드 — 상/하단 실선, 중심선 점선
  if (s.bollinger.enabled) {
    const bb = bollingerSeries(closes, s.bollinger.period, s.bollinger.stdDev)
    const upper = toLineData(candles, bb.upper)
    const lower = toLineData(candles, bb.lower)
    const middle = toLineData(candles, bb.middle)
    if (upper.length && lower.length) {
      const lineOpts = {
        color: CHART_BB, lineWidth: 1 as const,
        priceLineVisible: false, lastValueVisible: false,
      }
      chart.addLineSeries(lineOpts).setData(upper)
      chart.addLineSeries(lineOpts).setData(lower)
      chart
        .addLineSeries({ ...lineOpts, lineStyle: LineStyle.Dashed })
        .setData(middle)
    }
  }
}

export interface IndicatorPanes {
  /** 서브패널 차트 목록 (main 제외) — 컴포넌트 ResizeObserver 에서 크기 재적용용 */
  charts: { chart: IChartApi; el: HTMLElement }[]
  /** 구독 해제 + 서브패널 차트 제거. ⚠️ 메인 차트 remove() **이전에** 호출할 것. */
  dispose: () => void
}

export interface IndicatorPaneOptions {
  main: IChartApi
  mainSeries: ISeriesApi<'Candlestick'>
  candles: IndCandle[]
  settings: ChartIndicatorSettings
  els: {
    rsi?: HTMLElement | null
    macd?: HTMLElement | null
    volume?: HTMLElement | null
  }
  /** 분/시봉(코인) = true — 하단 시간축에 시:분 표시 */
  timeVisible?: boolean
}

/**
 * 서브패널(RSI/MACD/거래량) 차트 스택 생성 + 메인 차트와 줌/팬·크로스헤어 동기화.
 * 호출 후 main.timeScale().fitContent() 를 실행하면 동기화 핸들러가 전 패널에 전파한다.
 */
export function createIndicatorPanes(opts: IndicatorPaneOptions): IndicatorPanes {
  const { main, mainSeries, candles, settings: s, els, timeVisible = false } = opts
  const closes = candles.map((c) => c.close)
  const subs: { chart: IChartApi; el: HTMLElement }[] = []
  // 크로스헤어 앵커 — 차트별 대표 시리즈 + (time → 값) 맵
  const anchors: { chart: IChartApi; series: ISeriesApi<SeriesType>; byTime: Map<string, number> }[] = []
  const insufficientNodes: HTMLElement[] = []

  const mkPane = (el: HTMLElement): IChartApi => {
    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: CHART_BG },
        textColor: CHART_TEXT,
        attributionLogo: false, // #39 TradingView 로고 숨김
      },
      grid: {
        vertLines: { color: CHART_GRID },
        horzLines: { color: CHART_GRID },
      },
      crosshair: { mode: 1 },
      rightPriceScale: { borderColor: CHART_BORDER, minimumWidth: CHART_AXIS_MIN_WIDTH },
      timeScale: { borderColor: CHART_BORDER, visible: false, timeVisible, secondsVisible: false },
      width: el.clientWidth,
      height: el.clientHeight,
    })
    subs.push({ chart, el })
    return chart
  }

  // 캔들 부족 시 정직한 안내(§178) — 빈 패널 방치/가짜 라인 금지
  const markInsufficient = (el: HTMLElement, label: string) => {
    const node = document.createElement('div')
    node.textContent = `${label} — 캔들 수 부족(표시 불가)`
    node.style.cssText =
      'display:flex;align-items:center;justify-content:center;height:100%;font-size:10px;color:#556278;'
    el.appendChild(node)
    insufficientNodes.push(node)
  }

  const mapOf = (data: { time: Time; value: number }[]) =>
    new Map(data.map((d) => [timeKey(d.time), d.value]))

  // ── RSI 패널 (30/70 기준선) ────────────────────────────────────────────────
  if (els.rsi && s.rsi.enabled) {
    const data = toLineData(candles, rsiSeries(closes, s.rsi.period))
    if (data.length) {
      const chart = mkPane(els.rsi)
      const line = chart.addLineSeries({ color: CHART_RSI, lineWidth: 1, priceLineVisible: false })
      line.setData(data)
      for (const level of [30, 70]) {
        line.createPriceLine({
          price: level, color: CHART_BASELINE, lineWidth: 1,
          lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '',
        })
      }
      anchors.push({ chart, series: line, byTime: mapOf(data) })
    } else {
      markInsufficient(els.rsi, `RSI(${s.rsi.period})`)
    }
  }

  // ── MACD 패널 (히스토그램 + MACD/시그널선) ────────────────────────────────
  if (els.macd && s.macd.enabled) {
    const { macd, signal, histogram } = macdSeries(closes, s.macd.fast, s.macd.slow, s.macd.signal)
    const macdData = toLineData(candles, macd)
    if (macdData.length) {
      const chart = mkPane(els.macd)
      // 히스토그램 — 양수=상승 빨강 / 음수=하락 파랑 반투명 (KRX 색 관례)
      const histData: { time: Time; value: number; color: string }[] = []
      for (let i = 0; i < candles.length; i++) {
        const h = histogram[i]
        if (h != null) {
          histData.push({
            time: candles[i].time as Time,
            value: h,
            color: h >= 0 ? CHART_UP_FILL : CHART_DOWN_FILL,
          })
        }
      }
      if (histData.length) chart.addHistogramSeries({ priceLineVisible: false }).setData(histData)
      const macdLine = chart.addLineSeries({ color: CHART_MACD, lineWidth: 1, priceLineVisible: false })
      macdLine.setData(macdData)
      const signalData = toLineData(candles, signal)
      if (signalData.length) {
        chart
          .addLineSeries({ color: CHART_MACD_SIGNAL, lineWidth: 1, priceLineVisible: false })
          .setData(signalData)
      }
      anchors.push({ chart, series: macdLine, byTime: mapOf(macdData) })
    } else {
      markInsufficient(els.macd, `MACD(${s.macd.fast},${s.macd.slow},${s.macd.signal})`)
    }
  }

  // ── 거래량 패널 ───────────────────────────────────────────────────────────
  if (els.volume && s.volume.enabled) {
    const hasVolume = candles.some((c) => (c.volume ?? 0) > 0)
    if (hasVolume) {
      const chart = mkPane(els.volume)
      const vol = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceLineVisible: false,
      })
      const volData = candles.map((c) => ({
        time: c.time as Time,
        value: c.volume ?? 0,
        color: c.close >= c.open ? CHART_UP_FILL : CHART_DOWN_FILL,
      }))
      vol.setData(volData)
      anchors.push({
        chart, series: vol,
        byTime: new Map(volData.map((d) => [timeKey(d.time), d.value])),
      })
    } else {
      markInsufficient(els.volume, '거래량 데이터 없음')
    }
  }

  // ── 시간축: 스택 최하단 차트만 표시 ───────────────────────────────────────
  if (subs.length) {
    main.applyOptions({ timeScale: { visible: false } })
    subs.forEach(({ chart }, i) =>
      chart.applyOptions({ timeScale: { visible: i === subs.length - 1 } }),
    )
  }

  // ── 줌/팬 + 크로스헤어 동기화 ─────────────────────────────────────────────
  const all: { chart: IChartApi; series: ISeriesApi<SeriesType>; byTime: Map<string, number> }[] = [
    {
      chart: main,
      series: mainSeries,
      byTime: new Map(candles.map((c) => [timeKey(c.time as Time), c.close])),
    },
    ...anchors,
  ]
  let syncing = false

  const rangeUnsubs = all.map(({ chart }) => {
    const handler = (range: LogicalRange | null) => {
      if (syncing || !range) return
      syncing = true
      for (const other of all) {
        if (other.chart !== chart) other.chart.timeScale().setVisibleLogicalRange(range)
      }
      syncing = false
    }
    chart.timeScale().subscribeVisibleLogicalRangeChange(handler)
    return () => chart.timeScale().unsubscribeVisibleLogicalRangeChange(handler)
  })

  const crosshairUnsubs = all.map((src) => {
    const handler = (param: MouseEventParams) => {
      if (syncing) return
      syncing = true
      const t = param.time
      for (const other of all) {
        if (other.chart === src.chart) continue
        const v = t != null ? other.byTime.get(timeKey(t)) : undefined
        if (t != null && v != null) other.chart.setCrosshairPosition(v, t, other.series)
        else other.chart.clearCrosshairPosition()
      }
      syncing = false
    }
    src.chart.subscribeCrosshairMove(handler)
    return () => src.chart.unsubscribeCrosshairMove(handler)
  })

  return {
    charts: subs,
    dispose: () => {
      // 메인 차트가 이미 제거된 경우에도 안전하게 (호출 순서 실수 방어)
      try {
        rangeUnsubs.forEach((u) => u())
        crosshairUnsubs.forEach((u) => u())
      } catch { /* chart already disposed */ }
      for (const { chart } of subs) {
        try { chart.remove() } catch { /* already removed */ }
      }
      for (const node of insufficientNodes) node.remove()
    },
  }
}

/**
 * 차트 지표 훅 — kind('stock'|'coin') 별 영속 설정 + 부착 헬퍼를 함께 반환.
 * (계산/부착 함수는 순수 함수라 직접 import 해도 된다)
 */
export function useChartIndicators(kind: ChartKind) {
  const settings = useChartSettingsStore((s) => s.settings[kind])
  return { settings, applyOverlayIndicators, createIndicatorPanes }
}
