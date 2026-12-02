/**
 * OrderbookPlayback — 호가플레이어 (구 알파시스템 도구탭 재현 · 정직한 변형)
 *
 * 구 호가플레이어 = 과거 특정일의 호가/차트를 ×1~×128 배속으로 시간순 재생하는
 * 학습 시뮬레이터. 그러나 백엔드에는 과거 '호가 틱' 히스토리가 없다(조사 완료).
 * 그래서 호가 틱 대신 과거 시세(일봉 캔들)를 시간순으로 재생하는 형태로 구현한다.
 *
 * ⚠️ 정직 원칙(자본시장법 §178): 가짜 캔들/호가를 절대 생성하지 않는다.
 *    - fetchMarketChart(FDR 실일봉)만 사용. 빈 배열이면 '데이터 없음' 안내.
 *    - 화면 상단에 "호가 틱 데이터 미보유 — 일봉 시세를 재생합니다"를 명시.
 *
 * 재생 메커니즘: setInterval 로 currentIndex 를 1틱씩 증가시키고, 그때마다
 *    candleSeries.setData(캔들[0..currentIndex]) 로 누적 slice 를 다시 그린다
 *    → 좌→우로 봉이 하나씩 쌓이며 시간이 흐르듯 애니메이션.
 *    주기 = BASE_TICK_MS(400ms) / 배속. 배속·재생상태 변경 시 인터벌 재설정.
 */

import { useEffect, useRef, useState, useCallback } from 'react'
import { createChart, ColorType, type IChartApi, type ISeriesApi } from 'lightweight-charts'
import { useAppStore } from '../../store/useAppStore'
import { fetchMarketChart, getAuthToken, type MarketCandle } from '../../api/backend'
import {
  playbackFailView, isPlaybackCode, type PlaybackFail,
} from '../../lib/playbackLoadReason'
import {
  candleColors, CHART_UP, CHART_DOWN,
  CHART_BG, CHART_GRID, CHART_BORDER, CHART_TEXT, CHART_VOLUME,
  CHART_UP_FILL, CHART_DOWN_FILL,
} from '../../lib/chartTheme'

// UI 기간 → API period 매핑 (ChartPanel 과 동일 시그니처)
type Period = '1M' | '3M' | '1Y'
const PERIODS: Period[] = ['1M', '3M', '1Y']
const PERIOD_LABEL: Record<Period, string> = { '1M': '1개월', '3M': '3개월', '1Y': '1년' }

// 배속 옵션 — 구 호가플레이어와 동일하게 ×1~×128, 기본 ×4
const SPEEDS = [1, 2, 4, 8, 16, 32, 64, 128] as const
const DEFAULT_SPEED = 4
const BASE_TICK_MS = 400 // ×1 기준 틱 주기. 실제 주기 = BASE_TICK_MS / 배속

// 로딩 상태 머신
type LoadState = 'idle' | 'loading' | 'ok' | 'empty' | 'error'

export default function OrderbookPlayback() {
  const selectedStock = useAppStore((s) => s.selectedStock)

  // ── 컨트롤 입력 상태 ────────────────────────────────────────────────
  const [codeInput, setCodeInput] = useState(selectedStock?.code ?? '')
  const [period, setPeriod] = useState<Period>('3M')

  // ── 데이터/재생 상태 ────────────────────────────────────────────────
  const [candles, setCandles] = useState<MarketCandle[]>([])
  const [loadState, setLoadState] = useState<LoadState>('idle')
  // ★㋿¹⁴⁰★ `error` 한 값에 세 원인이 접혀 있었다 — 무엇 때문에 못 실었는지를 따로 든다.
  //   이 값이 없으면 화면은 종전 문장으로 돌아가지 않는다(널이면 error 갈래에 들어오지 않는다).
  const [fail, setFail] = useState<PlaybackFail | null>(null)
  const [loadedLabel, setLoadedLabel] = useState('') // 불러온 종목/기간 표시용
  const [isPlaying, setIsPlaying] = useState(false)
  const [speed, setSpeed] = useState<number>(DEFAULT_SPEED)
  const [currentIndex, setCurrentIndex] = useState(0) // 현재 재생 위치 (0-base, 마지막으로 그린 캔들 인덱스)

  // ── 차트 refs ──────────────────────────────────────────────────────
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // 인터벌 콜백에서 최신 값을 참조하기 위한 ref (stale closure 방지)
  const candlesRef = useRef<MarketCandle[]>([])
  candlesRef.current = candles

  // ── setInterval 정리 헬퍼 ──────────────────────────────────────────
  const clearTimer = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
  }, [])

  // ── 캔들 불러오기 ([불러오기] 버튼) ─────────────────────────────────
  const loadCandles = useCallback(async () => {
    const code = codeInput.trim()
    if (!isPlaybackCode(code)) {
      // 서버에 묻지 않았다 — «데이터가 없다» 고 말하지 않는다(§178).
      setFail(playbackFailView('bad_code'))
      setLoadState('error')
      setCandles([])
      return
    }
    // 재생 중이면 정지 + 타이머 정리
    clearTimer()
    setIsPlaying(false)
    setFail(null)
    setLoadState('loading')

    // 미인증 시 실데이터 조회 불가 → 빈상태 (가짜 생성 금지)
    if (!getAuthToken()) {
      setCandles([])
      setLoadState('empty')
      return
    }

    // ★사유를 버리지 않는다★ 종전에는 `catch { data = [] }` 라 미연결·콜드스타트·401·500 이
    //   전부 '봉이 0개' 와 같은 자리로 합류해 «종목코드/기간 확인» 을 읽게 했다.
    let data: MarketCandle[] = []
    try {
      data = await fetchMarketChart(code, period)
    } catch (err) {
      setCandles([])
      setFail(playbackFailView('unreachable', err))
      setLoadState('error')
      return
    }

    if (!data.length) {
      // 여기까지 왔으면 응답은 받았다 — 연결을 의심하게 만들지 않는다.
      setCandles([])
      setFail(playbackFailView('no_candles'))
      setLoadState('error')
      return
    }

    setCandles(data)
    setFail(null)
    setCurrentIndex(0)
    setLoadedLabel(`${code} · ${PERIOD_LABEL[period]}`)
    setLoadState('ok')
  }, [codeInput, period, clearTimer])

  // ── 캔들 누적 slice 렌더 (0..idx 까지) ──────────────────────────────
  // 재생 애니메이션의 핵심: setData 로 처음부터 idx 까지 통째로 다시 그린다.
  const drawUpTo = useCallback((idx: number) => {
    const cs = candleSeriesRef.current
    const vs = volumeSeriesRef.current
    const all = candlesRef.current
    if (!cs || !vs || !all.length) return
    const clamped = Math.max(0, Math.min(idx, all.length - 1))
    const slice = all.slice(0, clamped + 1)

    cs.setData(
      slice.map((c) => ({
        time: c.date,
        open: c.open, high: c.high, low: c.low, close: c.close,
      })) as Parameters<typeof cs.setData>[0]
    )
    vs.setData(
      slice.map((c) => ({
        time: c.date,
        value: c.volume,
        color: c.close >= c.open ? CHART_UP_FILL : CHART_DOWN_FILL,
      })) as Parameters<typeof vs.setData>[0]
    )
  }, [])

  // ── 차트 생성 (데이터 로드 성공 시 1회) ─────────────────────────────
  useEffect(() => {
    if (loadState !== 'ok' || !containerRef.current || !candles.length) return

    // 기존 차트 제거 후 재생성
    if (chartRef.current) {
      chartRef.current.remove()
      chartRef.current = null
      candleSeriesRef.current = null
      volumeSeriesRef.current = null
    }

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: CHART_BG },
        textColor: CHART_TEXT,
      },
      grid: {
        vertLines: { color: CHART_GRID },
        horzLines: { color: CHART_GRID },
      },
      crosshair: { mode: 1 },
      rightPriceScale: { borderColor: CHART_BORDER },
      timeScale: { borderColor: CHART_BORDER },
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
    })
    chartRef.current = chart

    const candleSeries = chart.addCandlestickSeries(candleColors)
    candleSeriesRef.current = candleSeries

    const volSeries = chart.addHistogramSeries({
      color: CHART_VOLUME,
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    })
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    })
    volumeSeriesRef.current = volSeries

    // 초기엔 첫 캔들 1개만 그린다 (currentIndex=0 부터 재생)
    drawUpTo(0)
    chart.timeScale().fitContent()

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
      chart.remove()
      chartRef.current = null
      candleSeriesRef.current = null
      volumeSeriesRef.current = null
    }
  }, [loadState, candles, drawUpTo])

  // currentIndex 변경 시마다 해당 위치까지 다시 그린다 (재생·슬라이더 공통 경로)
  useEffect(() => {
    if (loadState !== 'ok') return
    drawUpTo(currentIndex)
  }, [currentIndex, loadState, drawUpTo])

  // ── 재생 인터벌 (재생상태/배속/데이터 변경 시 재설정) ────────────────
  useEffect(() => {
    clearTimer()
    if (!isPlaying || loadState !== 'ok' || !candles.length) return

    const periodMs = Math.max(20, Math.round(BASE_TICK_MS / speed)) // 배속에 따른 주기
    intervalRef.current = setInterval(() => {
      setCurrentIndex((prev) => {
        const last = candlesRef.current.length - 1
        if (prev >= last) {
          // 끝 도달 → 자동 정지
          setIsPlaying(false)
          clearTimer()
          return last
        }
        return prev + 1
      })
    }, periodMs)

    return clearTimer
  }, [isPlaying, speed, loadState, candles, clearTimer])

  // ── 언마운트 시 타이머·차트 정리 ────────────────────────────────────
  useEffect(() => {
    return () => {
      clearTimer()
      if (chartRef.current) {
        chartRef.current.remove()
        chartRef.current = null
      }
    }
  }, [clearTimer])

  // ── 재생/일시정지 토글 ──────────────────────────────────────────────
  const togglePlay = useCallback(() => {
    if (loadState !== 'ok') return
    setIsPlaying((p) => {
      // 끝에서 다시 ▶ 누르면 처음부터 재생
      if (!p && currentIndex >= candles.length - 1) {
        setCurrentIndex(0)
      }
      return !p
    })
  }, [loadState, currentIndex, candles.length])

  // ── 슬라이더 드래그로 임의 위치 이동 ────────────────────────────────
  const onSeek = useCallback((v: number) => {
    setIsPlaying(false) // 드래그 중엔 자동재생 멈춤
    setCurrentIndex(v)
  }, [])

  // ── 현재 봉 정보 (재생 위치) ────────────────────────────────────────
  const total = candles.length
  const cur = candles[currentIndex] ?? null
  const prev = currentIndex > 0 ? candles[currentIndex - 1] : null
  // 등락률: 직전 봉 종가 대비. 직전 봉이 없으면 당일 시가 대비.
  const baseClose = prev ? prev.close : cur?.open ?? 0
  const changeRate = cur && baseClose > 0 ? ((cur.close - baseClose) / baseClose) * 100 : 0
  const isUp = changeRate >= 0

  const fmt = (n: number) => n.toLocaleString('ko-KR')

  return (
    <div className="panel h-full flex flex-col">
      {/* ── 헤더 + 이용안내 (정직 원칙 문구) ───────────────────────────── */}
      <div className="panel-header shrink-0 flex-col items-start gap-1">
        <div className="w-full flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300">호가플레이어</span>
          <span className="text-xxs text-slate-500">과거 시세 배속 재생 (학습용)</span>
        </div>
      </div>

      {/* 이용안내 — 호가 틱 미보유 명시 */}
      <div className="shrink-0 px-2 py-1 bg-amber-500/10 border-b border-amber-500/20">
        <p className="text-xxs text-amber-300/90 leading-relaxed">
          이용안내 · 호가 틱 데이터 미보유 — 일봉 시세를 시간순으로 재생합니다.
          (실제 과거 호가창 재현이 아닌 일봉 캔들 재생이며, 가짜 데이터는 생성하지 않습니다.)
        </p>
      </div>

      {/* ── 상단 컨트롤: 종목코드 + 기간 + 불러오기 ─────────────────────── */}
      <div className="shrink-0 flex flex-wrap items-center gap-2 gap-y-1 px-2 py-1.5 border-b border-navy-700">
        <label className="text-xxs text-slate-500 shrink-0">종목코드</label>
        <input
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
          onKeyDown={(e) => { if (e.key === 'Enter') loadCandles() }}
          placeholder="6자리"
          inputMode="numeric"
          maxLength={6}
          className="w-20 px-1.5 py-0.5 text-xs bg-navy-900 border border-navy-600 rounded text-slate-200 focus:border-blue-500 focus:outline-none"
        />
        <div className="flex items-center gap-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`text-xxs px-1.5 py-0.5 rounded transition-colors ${
                period === p
                  ? 'bg-blue-600/30 text-blue-300 font-semibold'
                  : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              {PERIOD_LABEL[p]}
            </button>
          ))}
        </div>
        <button
          onClick={loadCandles}
          disabled={loadState === 'loading'}
          className="ml-1 text-xxs px-2 py-0.5 rounded bg-blue-600/80 hover:bg-blue-600 text-white font-semibold transition-colors disabled:opacity-50"
        >
          {loadState === 'loading' ? '불러오는 중...' : '불러오기'}
        </button>
        {loadState === 'ok' && loadedLabel && (
          <span className="text-xxs text-slate-500 ml-auto whitespace-nowrap">{loadedLabel} · {total}봉</span>
        )}
      </div>

      {/* ── 메인 차트 영역 ──────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 relative">
        <div ref={containerRef} className="absolute inset-0" />
        {loadState !== 'ok' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xxs text-slate-500 bg-navy-950/60">
            {loadState === 'idle' && <span>종목코드와 기간을 선택한 뒤 [불러오기]를 누르세요.</span>}
            {loadState === 'loading' && <span>과거 시세를 불러오는 중...</span>}
            {loadState === 'empty' && <span>로그인 후 과거 시세를 재생할 수 있습니다.</span>}
            {loadState === 'error' && fail && (
              <>
                <span className="text-slate-300 font-semibold">{fail.note}</span>
                <span className="max-w-[80%] break-words text-center">{fail.hint}</span>
                <button
                  onClick={loadCandles}
                  className="px-2 py-1 rounded bg-navy-800 border border-navy-600 text-slate-300 hover:border-navy-500 transition-colors"
                >
                  다시 시도
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* ── 현재 봉 정보 ────────────────────────────────────────────────── */}
      {loadState === 'ok' && cur && (
        <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 px-2 py-1 border-t border-navy-700 text-xxs">
          <span className="text-slate-400 font-mono whitespace-nowrap">{cur.date}</span>
          <span className="text-slate-500 whitespace-nowrap">시 <span className="text-slate-300">{fmt(cur.open)}</span></span>
          <span className="text-slate-500 whitespace-nowrap">고 <span style={{ color: CHART_UP }}>{fmt(cur.high)}</span></span>
          <span className="text-slate-500 whitespace-nowrap">저 <span style={{ color: CHART_DOWN }}>{fmt(cur.low)}</span></span>
          <span className="text-slate-500 whitespace-nowrap">
            종 <span style={{ color: isUp ? CHART_UP : CHART_DOWN }}>{fmt(cur.close)}</span>
          </span>
          <span
            className="font-semibold ml-auto whitespace-nowrap"
            style={{ color: isUp ? CHART_UP : CHART_DOWN }}
          >
            {isUp ? '▲' : '▼'} {isUp ? '+' : ''}{changeRate.toFixed(2)}%
          </span>
        </div>
      )}

      {/* ── 하단 재생 컨트롤: ▶/⏸ + 배속 + 진행 슬라이더 ──────────────── */}
      <div className="shrink-0 flex flex-wrap items-center gap-2 gap-y-1 px-2 py-1.5 border-t border-navy-700">
        {/* 재생/일시정지 */}
        <button
          onClick={togglePlay}
          disabled={loadState !== 'ok'}
          className="w-7 h-7 shrink-0 flex items-center justify-center rounded bg-blue-600/80 hover:bg-blue-600 text-white transition-colors disabled:opacity-40"
          title={isPlaying ? '일시정지' : '재생'}
        >
          {isPlaying ? '⏸' : '▶'}
        </button>

        {/* 배속 버튼 (활성 = 파란 강조) */}
        <div className="flex flex-wrap items-center gap-0.5">
          {SPEEDS.map((s) => (
            <button
              key={s}
              onClick={() => setSpeed(s)}
              disabled={loadState !== 'ok'}
              className={`text-xxs px-1 py-0.5 rounded transition-colors disabled:opacity-40 ${
                speed === s
                  ? 'bg-blue-600/40 text-blue-200 font-semibold'
                  : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              ×{s}
            </button>
          ))}
        </div>

        {/* 진행 슬라이더 */}
        <input
          type="range"
          min={0}
          max={Math.max(0, total - 1)}
          value={currentIndex}
          disabled={loadState !== 'ok'}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="flex-1 min-w-[120px] h-1 accent-blue-500 disabled:opacity-40"
        />
        <span className="text-xxs text-slate-500 font-mono tabular-nums shrink-0 w-16 text-right">
          {total ? currentIndex + 1 : 0} / {total}
        </span>
      </div>
    </div>
  )
}
