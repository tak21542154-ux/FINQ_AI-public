/**
 * ChartPanel — 국내주식 차트 (2026-07 실캔들 전환 + S13 지표 커스터마이징)
 *
 * 이전: generateMockCandles(랜덤워크)로 전 기간 캔들을 날조해 라벨 없이 렌더 — 제거.
 * 현재: 백엔드 GET /api/market/chart/{code} (FDR 실일봉)만 사용.
 *  - 기간 탭도 실데이터가 존재하는 일봉 구간(1주/1개월/3개월/1년)만 제공
 *    (분봉은 실소스 확보 전까지 미제공 — 가짜 생성 금지, 정직 원칙)
 *  - 조회 실패/빈 데이터 → '차트 데이터를 불러오지 못했습니다' 빈상태 + 재시도
 *  - 실시간 tick(alpha:tick)은 마지막 일봉의 고가/저가/종가만 갱신
 *
 * S13 (2026-07-09 회장님 지시) — 지표 커스터마이징:
 *  - 오버레이: 다중 MA(기간 커스텀)·EMA·볼린저밴드 / 서브패널: RSI·MACD·거래량
 *  - 계산은 클라이언트(useChartIndicators — 백엔드 indicators.py 동일 수식)
 *  - 설정은 우상단 ⚙ 팝오버, useChartSettingsStore 로 localStorage 영속
 *  - 기본값 = 기존 화면과 동일(MA5·MA20·거래량 — 급변 방지), 캔들 색은 KRX 불변
 */

import { useEffect, useRef, useState } from 'react'
import { createChart, ColorType, type IChartApi, type ISeriesApi } from 'lightweight-charts'
import type { Stock } from '../../types'
import { useAppStore } from '../../store/useAppStore'
import { fetchMarketChart, getAuthToken, type MarketCandle } from '../../api/backend'
import { chartEmptyView } from '../../lib/chartLoadState'
import {
  candleColors, CHART_BG, CHART_GRID, CHART_BORDER, CHART_TEXT,
  CHART_EMA, CHART_BB, MA_SLOT_COLORS, CHART_AXIS_MIN_WIDTH,
} from '../../lib/chartTheme'
import {
  useChartSettingsStore, type ChartKind,
} from '../../store/useChartSettingsStore'
import {
  applyOverlayIndicators, createIndicatorPanes,
  type IndicatorPanes, type IndCandle,
} from '../../hooks/useChartIndicators'

type Period = '1주' | '1개월' | '3개월' | '1년'

const PERIOD_API: Record<Period, '1W' | '1M' | '3M' | '1Y'> = {
  '1주': '1W',
  '1개월': '1M',
  '3개월': '3M',
  '1년': '1Y',
}

// ─────────────────────────────────────────────────────────────────────────────
// 숫자 입력 필드 — 유효 범위 안의 값만 커밋 (타이핑 중 임시 문자열은 로컬 유지)
// ─────────────────────────────────────────────────────────────────────────────
function NumField({
  value, onChange, min = 1, max = 250, step = 1, w = 'w-12',
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  w?: string
}) {
  const [text, setText] = useState(String(value))
  useEffect(() => { setText(String(value)) }, [value])
  return (
    <input
      type="number"
      className={`${w} bg-navy-950 border border-navy-600 rounded px-1 py-0.5 text-xxs text-slate-200 focus:border-navy-500 outline-none`}
      value={text}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        setText(e.target.value)
        const v = step < 1 ? parseFloat(e.target.value) : parseInt(e.target.value, 10)
        if (!Number.isNaN(v) && v >= min && v <= max) onChange(v)
      }}
    />
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// ⚙ 지표 설정 팝오버 — ChartPanel/CoinChartPanel 공용 (kind 로 설정 분리)
// ─────────────────────────────────────────────────────────────────────────────
export function IndicatorSettingsPopover({ kind }: { kind: ChartKind }) {
  const settings = useChartSettingsStore((s) => s.settings[kind])
  const patch = useChartSettingsStore((s) => s.patch)
  const setMa = useChartSettingsStore((s) => s.setMa)
  const reset = useChartSettingsStore((s) => s.reset)
  const [open, setOpen] = useState(false)

  return (
    <div className="relative">
      <button
        title="지표 설정"
        onClick={() => setOpen((o) => !o)}
        className={`px-1 py-0.5 rounded text-xs transition-colors ${
          open ? 'bg-navy-700 text-slate-200' : 'text-slate-500 hover:text-slate-200'
        }`}
      >⚙</button>
      {open && (
        <>
          {/* 바깥 클릭 시 닫기 */}
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-6 z-50 w-64 bg-navy-900 border border-navy-600 rounded shadow-xl p-2.5 space-y-1.5 text-xxs">
            <div className="text-slate-400 font-semibold">오버레이 지표</div>
            {settings.mas.map((ma, i) => (
              <label key={i} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-blue-500"
                  checked={ma.enabled}
                  onChange={(e) => setMa(kind, i, { enabled: e.target.checked })}
                />
                <span
                  className="w-2.5 h-0.5 inline-block shrink-0"
                  style={{ background: MA_SLOT_COLORS[i % MA_SLOT_COLORS.length] }}
                />
                <span className="text-slate-300 flex-1">MA 기간</span>
                <NumField value={ma.period} onChange={(v) => setMa(kind, i, { period: v })} />
              </label>
            ))}
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                className="accent-blue-500"
                checked={settings.ema.enabled}
                onChange={(e) => patch(kind, { ema: { ...settings.ema, enabled: e.target.checked } })}
              />
              <span className="w-2.5 h-0.5 inline-block shrink-0" style={{ background: CHART_EMA }} />
              <span className="text-slate-300 flex-1">EMA 기간</span>
              <NumField
                value={settings.ema.period}
                onChange={(v) => patch(kind, { ema: { ...settings.ema, period: v } })}
              />
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                className="accent-blue-500"
                checked={settings.bollinger.enabled}
                onChange={(e) =>
                  patch(kind, { bollinger: { ...settings.bollinger, enabled: e.target.checked } })}
              />
              <span className="w-2.5 h-0.5 inline-block shrink-0" style={{ background: CHART_BB }} />
              <span className="text-slate-300 flex-1">볼린저</span>
              <NumField
                value={settings.bollinger.period}
                onChange={(v) => patch(kind, { bollinger: { ...settings.bollinger, period: v } })}
              />
              <NumField
                value={settings.bollinger.stdDev}
                min={0.5} max={5} step={0.1} w="w-10"
                onChange={(v) => patch(kind, { bollinger: { ...settings.bollinger, stdDev: v } })}
              />
            </label>

            <div className="text-slate-400 font-semibold pt-1.5 border-t border-navy-700">서브패널 지표</div>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                className="accent-blue-500"
                checked={settings.rsi.enabled}
                onChange={(e) => patch(kind, { rsi: { ...settings.rsi, enabled: e.target.checked } })}
              />
              <span className="text-slate-300 flex-1">RSI 기간 (기준선 30/70)</span>
              <NumField
                value={settings.rsi.period}
                onChange={(v) => patch(kind, { rsi: { ...settings.rsi, period: v } })}
              />
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                className="accent-blue-500"
                checked={settings.macd.enabled}
                onChange={(e) => patch(kind, { macd: { ...settings.macd, enabled: e.target.checked } })}
              />
              <span className="text-slate-300 flex-1">MACD (F/S/Sig)</span>
              <NumField
                value={settings.macd.fast} w="w-9"
                onChange={(v) => patch(kind, { macd: { ...settings.macd, fast: v } })}
              />
              <NumField
                value={settings.macd.slow} w="w-9"
                onChange={(v) => patch(kind, { macd: { ...settings.macd, slow: v } })}
              />
              <NumField
                value={settings.macd.signal} w="w-9"
                onChange={(v) => patch(kind, { macd: { ...settings.macd, signal: v } })}
              />
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                className="accent-blue-500"
                checked={settings.volume.enabled}
                onChange={(e) => patch(kind, { volume: { enabled: e.target.checked } })}
              />
              <span className="text-slate-300 flex-1">거래량</span>
            </label>

            <div className="pt-1.5 border-t border-navy-700 flex items-center justify-between">
              {/* §178 정직 — 캔들 수 부족 지표는 그리지 않음을 명시 */}
              <span className="text-slate-600">캔들 수 부족 지표는 미표시</span>
              <button
                onClick={() => reset(kind)}
                className="px-1.5 py-0.5 rounded bg-navy-800 border border-navy-600 text-slate-400 hover:text-slate-200 transition-colors"
              >기본값</button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 메인 차트 패널
// ─────────────────────────────────────────────────────────────────────────────
export default function ChartPanel() {
  const mainRef = useRef<HTMLDivElement>(null)
  const rsiRef = useRef<HTMLDivElement>(null)
  const macdRef = useRef<HTMLDivElement>(null)
  const volRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const panesRef = useRef<IndicatorPanes | null>(null)
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const lastCandleRef = useRef<{ time: string; open: number; high: number; low: number; close: number } | null>(null)
  const [activePeriod, setActivePeriod] = useState<Period>('3개월')
  const [state, setState] = useState<'loading' | 'ok' | 'empty' | 'error'>('loading')
  const [reloadKey, setReloadKey] = useState(0)
  const [candles, setCandles] = useState<MarketCandle[] | null>(null)
  // ★조각 ㋿⁷⁶★ 조회가 **던졌는지**를 값과 따로 들고 있는다. 종전에는 `catch` 가 사유를
  //   통째로 버려, '못 불러왔다' 와 '캔들이 0건이다' 가 화면에서 같은 문구가 됐다.
  const [loadErr, setLoadErr] = useState<unknown>(null)
  const selectedStock = useAppStore((s) => s.selectedStock)
  const settings = useChartSettingsStore((s) => s.settings.stock)
  // 빈상태 가드 — 종목 미선택 시 기본 종목으로 위장하지 않는다 (정직 원칙)
  const stockCode = selectedStock?.code ?? ''

  // ── 실캔들 조회 (인증 필요 — 미로그인 시 빈상태) ─────────────────────────
  useEffect(() => {
    if (!stockCode) { setCandles(null); return }
    let cancelled = false
    setState('loading')
    setCandles(null)
    setLoadErr(null)
    ;(async () => {
      let rows: MarketCandle[] = []
      let err: unknown = null
      if (getAuthToken()) {
        try {
          rows = await fetchMarketChart(stockCode, PERIOD_API[activePeriod])
        } catch (e) {
          // ★삼키지 않는다★ 사유는 화면이 한 줄로 말한다(`lib/chartLoadState`).
          err = e
          rows = []
        }
      }
      if (cancelled) return
      if (!rows.length) {
        setLoadErr(err)
        setState(getAuthToken() ? 'error' : 'empty')
        return
      }
      setCandles(rows)
      setState('ok')
    })()
    return () => { cancelled = true }
  }, [stockCode, activePeriod, reloadKey])

  // ── 차트 빌드 — 캔들/지표 설정이 바뀔 때 재구성 ───────────────────────────
  useEffect(() => {
    const el = mainRef.current
    if (!el || !candles || !candles.length) return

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
      timeScale: { borderColor: CHART_BORDER },
      width: el.clientWidth,
      height: el.clientHeight,
    })
    chartRef.current = chart

    const data: IndCandle[] = candles.map((c) => ({
      time: c.date,
      open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume,
    }))

    // Candlestick series — 실일봉 (KRX: 상승 빨강/하락 파랑 불변)
    const candleSeries = chart.addCandlestickSeries(candleColors)
    candleSeries.setData(
      data.map(({ volume: _v, ...c }) => c) as Parameters<typeof candleSeries.setData>[0]
    )
    candleSeriesRef.current = candleSeries
    const last = data[data.length - 1]
    lastCandleRef.current = {
      time: last.time as string, open: last.open, high: last.high, low: last.low, close: last.close,
    }

    // 오버레이 지표(다중 MA/EMA/볼린저) — 계산식은 백엔드 indicators.py 동일
    applyOverlayIndicators(chart, data, settings)

    // 서브패널(RSI/MACD/거래량) — 차트 스택 + timeScale/크로스헤어 동기화
    panesRef.current = createIndicatorPanes({
      main: chart,
      mainSeries: candleSeries,
      candles: data,
      settings,
      els: { rsi: rsiRef.current, macd: macdRef.current, volume: volRef.current },
    })

    chart.timeScale().fitContent()

    return () => {
      // 서브패널 dispose 를 메인 차트 remove 보다 먼저 (동기화 구독 해제 순서)
      panesRef.current?.dispose()
      panesRef.current = null
      chart.remove()
      chartRef.current = null
      candleSeriesRef.current = null
    }
  }, [candles, settings])

  // 컨테이너 크기 변화(창 최대화·패널 리사이즈) 추적 — 메인+서브패널 전부 리사이즈.
  useEffect(() => {
    const el = mainRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      if (mainRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: mainRef.current.clientWidth,
          height: mainRef.current.clientHeight,
        })
      }
      panesRef.current?.charts.forEach(({ chart, el: paneEl }) => {
        chart.applyOptions({ width: paneEl.clientWidth, height: paneEl.clientHeight })
      })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [selectedStock])

  // 실시간 tick → 마지막 일봉의 고/저/종가 갱신 (실틱만 — 가짜 tick 발원지는 제거됨)
  useEffect(() => {
    const onTick = (ev: Event) => {
      const detail = (ev as CustomEvent<Stock>).detail
      if (!detail || !candleSeriesRef.current || !lastCandleRef.current) return
      if (detail.code !== stockCode) return
      const price = detail.price
      if (!price || price <= 0) return
      const cur = lastCandleRef.current
      const updated = {
        time: cur.time,
        open: cur.open,
        high: Math.max(cur.high, price),
        low:  Math.min(cur.low, price),
        close: price,
      }
      lastCandleRef.current = updated
      candleSeriesRef.current.update(updated as Parameters<NonNullable<typeof candleSeriesRef.current>['update']>[0])
    }
    window.addEventListener('alpha:tick', onTick as EventListener)
    return () => window.removeEventListener('alpha:tick', onTick as EventListener)
  }, [stockCode])

  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-header shrink-0">
        <span className="text-xs font-semibold text-slate-300">차트 (일봉)</span>
        <div className="flex items-center gap-2">
          {(['1주', '1개월', '3개월', '1년'] as Period[]).map((t) => (
            <button
              key={t}
              onClick={() => setActivePeriod(t)}
              className={`text-xxs transition-colors px-1.5 py-0.5 rounded ${
                activePeriod === t
                  ? 'bg-blue-600/30 text-blue-300 font-semibold'
                  : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              {t}
            </button>
          ))}
          {/* 활성 오버레이 범례 — 설정 연동 (S13) */}
          <div className="flex items-center gap-1 ml-2">
            {settings.mas.map((ma, i) =>
              ma.enabled ? (
                <span key={`ma-${i}`} className="flex items-center gap-0.5">
                  <span
                    className="w-3 h-0.5 inline-block"
                    style={{ background: MA_SLOT_COLORS[i % MA_SLOT_COLORS.length] }}
                  />
                  <span className="text-xxs text-slate-500">MA{ma.period}</span>
                </span>
              ) : null,
            )}
            {settings.ema.enabled && (
              <span className="flex items-center gap-0.5">
                <span className="w-3 h-0.5 inline-block" style={{ background: CHART_EMA }} />
                <span className="text-xxs text-slate-500">EMA{settings.ema.period}</span>
              </span>
            )}
            {settings.bollinger.enabled && (
              <span className="flex items-center gap-0.5">
                <span className="w-3 h-0.5 inline-block" style={{ background: CHART_BB }} />
                <span className="text-xxs text-slate-500">BB{settings.bollinger.period}</span>
              </span>
            )}
            {/* #37: 서브패널 지표(RSI/MACD/거래량)도 활성 시 라벨 표기 */}
            {settings.rsi.enabled && (
              <span className="text-xxs text-slate-500 px-1 rounded bg-navy-800">RSI{settings.rsi.period}</span>
            )}
            {settings.macd.enabled && (
              <span className="text-xxs text-slate-500 px-1 rounded bg-navy-800">MACD</span>
            )}
            {settings.volume.enabled && (
              <span className="text-xxs text-slate-500 px-1 rounded bg-navy-800">거래량</span>
            )}
          </div>
          <IndicatorSettingsPopover kind="stock" />
        </div>
      </div>
      {!selectedStock ? (
        /* 빈상태 — 종목 미선택: 가짜 캔들 대신 안내 문구 표시 */
        <div className="flex-1 min-h-0 flex items-center justify-center text-xxs text-slate-500">
          종목을 선택하면 차트가 표시됩니다.
        </div>
      ) : (
        <div className="flex-1 min-h-0 relative">
          {/* 차트 스택 — 메인(flex-1) + 활성 서브패널(고정 높이) */}
          <div className="absolute inset-0 flex flex-col">
            <div ref={mainRef} className="flex-1 min-h-0" />
            {candles && settings.rsi.enabled && (
              <div ref={rsiRef} className="h-20 shrink-0 border-t border-navy-800" />
            )}
            {candles && settings.macd.enabled && (
              <div ref={macdRef} className="h-20 shrink-0 border-t border-navy-800" />
            )}
            {candles && settings.volume.enabled && (
              <div ref={volRef} className="h-14 shrink-0 border-t border-navy-800" />
            )}
          </div>
          {state !== 'ok' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xxs text-slate-500 bg-navy-950/60">
              {state === 'loading' && <span>차트 불러오는 중...</span>}
              {state === 'empty' && <span>로그인 후 실시간 차트가 표시됩니다.</span>}
              {state === 'error' && (() => {
                // 실패(사유 있음) 와 '응답은 정상인데 캔들 0건' 을 여기서 가른다.
                const v = chartEmptyView(loadErr)
                return (
                  <>
                    <span>{v.note}</span>
                    <span className="text-slate-600 text-center px-4">{v.hint}</span>
                    {v.canRetry && (
                      <button
                        onClick={() => setReloadKey((k) => k + 1)}
                        className="px-2 py-1 rounded bg-navy-800 border border-navy-600 text-slate-300 hover:border-navy-500 transition-colors"
                      >
                        다시 시도
                      </button>
                    )}
                  </>
                )
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
