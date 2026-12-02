/**
 * WChartPanel — 구 알파시스템 'W차트' 재현 (2026-07)
 *
 * 구 W차트의 핵심 = 단일 종목 대형 캔들차트 + '봉별 등락률(%) 분포' 서브패널.
 *  - 상단  : 종목명/코드 표시 + 종목코드 직접입력(6자리) + 기간 버튼(1개월/3개월/1년)
 *  - 메인  : 일봉 캔들 + MA5/MA20 이동평균 + 거래량 히스토그램 (ChartPanel 방식 재사용)
 *  - 하단★: 각 봉의 전일대비 등락률(%) 막대 (상승=빨강, 하락=파랑, 0선 기준 위/아래)
 *           + 상단에 "N% 이상 / N% 이하" 카운트 요약(구 원본 스타일)
 *
 * 실데이터 원칙(자본시장법 §178): fetchMarketChart 실데이터만 사용.
 *  - 빈 배열이면 '차트 데이터 없음' 빈상태. 가짜 캔들/랜덤 생성 절대 금지.
 *  - lightweight-charts import 시그니처는 ChartPanel.tsx와 100% 동일(v4.1.x API).
 */

import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { createChart, ColorType, type IChartApi } from 'lightweight-charts'
import { useAppStore } from '../../store/useAppStore'
import { fetchMarketChart, getAuthToken, type MarketCandle } from '../../api/backend'
import {
  candleColors, CHART_BG, CHART_GRID, CHART_BORDER, CHART_TEXT,
  CHART_MA5, CHART_MA20, CHART_UP, CHART_DOWN, CHART_UP_FILL, CHART_DOWN_FILL,
} from '../../lib/chartTheme'
import { symbolCandleNote, type SymbolCandleNote } from '../../lib/symbolCandleNote'

type Period = '1개월' | '3개월' | '1년'

// 등락률 요약 카운트 임계치(%) — 구 원본의 "N% 이상/이하" 배지
const RATE_THRESHOLD = 3

const PERIOD_API: Record<Period, '1M' | '3M' | '1Y'> = {
  '1개월': '1M',
  '3개월': '3M',
  '1년': '1Y',
}

// 종목별 전일대비 등락률(%) 파생 — (close - prevClose) / prevClose * 100
interface RateBar {
  date: string
  rate: number   // 등락률 %
}

export default function WChartPanel() {
  // 메인(캔들/거래량) 차트 컨테이너
  const mainRef = useRef<HTMLDivElement>(null)
  const mainChartRef = useRef<IChartApi | null>(null)
  // 등락률 분포 서브 차트 컨테이너 (별도 lightweight-charts 인스턴스)
  const rateRef = useRef<HTMLDivElement>(null)
  const rateChartRef = useRef<IChartApi | null>(null)

  const [activePeriod, setActivePeriod] = useState<Period>('3개월')
  const [state, setState] = useState<'loading' | 'ok' | 'empty' | 'error'>('loading')
  const [reloadKey, setReloadKey] = useState(0)
  const [rateBars, setRateBars] = useState<RateBar[]>([])
  // ★버려지던 사유를 여기에 담는다★ 종전에는 `catch { candles = [] }` 뒤 `state='error'`
  // 하나뿐이라 401(세션 종료)·500·네트워크 끊김·«일봉 0개 회신» 이 같은 말로 합류했고,
  // 그 말이 「종목을 선택하거나 코드를 입력하세요」 — **이미 고른 고객에게 틀린 지시**였다.
  // 판정·문구는 임베드 차트와 같은 한 벌(`lib/symbolCandleNote.ts`)을 쓴다.
  const [note, setNote] = useState<SymbolCandleNote | null>(null)

  const selectedStock = useAppStore((s) => s.selectedStock)
  const setSelectedStock = useAppStore((s) => s.setSelectedStock)

  // 직접입력 코드(6자리) — selectedStock 없거나 다른 종목을 볼 때 사용
  const [codeInput, setCodeInput] = useState('')
  // 실제 조회 대상 코드 — 직접입력이 우선, 없으면 selectedStock
  const [queryCode, setQueryCode] = useState<string>(selectedStock?.code ?? '')

  // selectedStock 변경 시 조회 코드 동기화(직접입력으로 덮어쓰기 전까지)
  useEffect(() => {
    if (selectedStock?.code) setQueryCode(selectedStock.code)
  }, [selectedStock?.code])

  const stockCode = queryCode
  // 종목명: 선택종목 코드와 일치하면 종목명, 아니면 코드 표기
  const stockName =
    selectedStock && selectedStock.code === stockCode ? selectedStock.name : stockCode || '-'

  // 직접입력 조회 핸들러 — 6자리 숫자만 허용
  const handleQuery = useCallback(() => {
    const code = codeInput.trim()
    if (!/^\d{6}$/.test(code)) return
    setQueryCode(code)
    // 선택종목과 다른 코드면 스토어에도 반영(다른 패널과 종목 싱크)
    if (selectedStock?.code !== code) {
      setSelectedStock({ code, name: code, price: 0, change: 0, changeRate: 0, volume: 0 })
    }
  }, [codeInput, selectedStock?.code, setSelectedStock])

  // ── 차트 빌드(메인 캔들/거래량 + 등락률 서브패널) ─────────────────────────
  const buildChart = useCallback(async (period: Period) => {
    if (!stockCode || !mainRef.current || !rateRef.current) return

    // 기존 차트 정리
    if (mainChartRef.current) { mainChartRef.current.remove(); mainChartRef.current = null }
    if (rateChartRef.current) { rateChartRef.current.remove(); rateChartRef.current = null }
    setRateBars([])

    // ── 실캔들 조회 (인증 필요 — 미로그인 시 빈상태) ──────────────────────────
    setState('loading')
    setNote(null)
    let candles: MarketCandle[] = []
    // 못 그렸을 때의 사유. 그릴 수 있으면 끝까지 null 이라 화면이 0픽셀 바뀐다.
    let why: SymbolCandleNote | null = null
    const authed = !!getAuthToken()
    if (authed) {
      try {
        candles = await fetchMarketChart(stockCode, PERIOD_API[period])
        // 던지지 않았다 = 서버가 답했다. 0건이면 그것은 실패가 아니라 시장 사실이다.
        why = symbolCandleNote({ asset: 'stock', error: null, candleCount: candles.length })
      } catch (e) {
        candles = []
        why = symbolCandleNote({ asset: 'stock', error: e, candleCount: 0 })
      }
    }
    if (!mainRef.current || !rateRef.current) return
    if (!candles.length) {
      // 미로그인은 종전 그대로 `empty`(그 문구는 옳다) — 사유는 로그인한 갈래에만 있다.
      setNote(authed ? why : null)
      setState(authed ? 'error' : 'empty')
      return
    }

    const data = candles.map((c) => ({
      time: c.date,
      open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume,
    }))

    // ══ 메인 차트: 캔들 + MA5/MA20 + 거래량 ═════════════════════════════════
    const mainChart = createChart(mainRef.current, {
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
      rightPriceScale: { borderColor: CHART_BORDER },
      timeScale: { borderColor: CHART_BORDER },
      width: mainRef.current.clientWidth,
      height: mainRef.current.clientHeight,
    })
    mainChartRef.current = mainChart

    // Candlestick series — 실일봉 (ChartPanel과 동일 색 옵션)
    const candleSeries = mainChart.addCandlestickSeries(candleColors)
    candleSeries.setData(
      data.map(({ volume: _v, ...c }) => c) as Parameters<typeof candleSeries.setData>[0]
    )

    // MA5 (실데이터 이동평균)
    const ma5 = mainChart.addLineSeries({ color: CHART_MA5, lineWidth: 1, priceLineVisible: false })
    ma5.setData(
      data.slice(4).map((c, i) => ({
        time: c.time,
        value: data.slice(i, i + 5).reduce((s, d) => s + d.close, 0) / 5,
      })) as Parameters<typeof ma5.setData>[0]
    )

    // MA20
    if (data.length >= 20) {
      const ma20 = mainChart.addLineSeries({ color: CHART_MA20, lineWidth: 1, priceLineVisible: false })
      ma20.setData(
        data.slice(19).map((c, i) => ({
          time: c.time,
          value: data.slice(i, i + 20).reduce((s, d) => s + d.close, 0) / 20,
        })) as Parameters<typeof ma20.setData>[0]
      )
    }

    // Volume histogram (상승 빨강 / 하락 파랑, ChartPanel과 동일)
    const volSeries = mainChart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    })
    mainChart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    })
    volSeries.setData(
      data.map((c) => ({
        time: c.time,
        value: c.volume,
        color: c.close >= c.open ? CHART_UP_FILL : CHART_DOWN_FILL,
      })) as Parameters<typeof volSeries.setData>[0]
    )
    mainChart.timeScale().fitContent()

    // ══ ★ 등락률 분포 서브 차트 (W차트 핵심) ═════════════════════════════════
    // 전일 종가 대비 등락률(%)을 별도 lightweight-charts 히스토그램으로 렌더.
    // 첫 봉은 전일 종가가 없으므로 등락률 0(기준)으로 둔다.
    const bars: RateBar[] = data.map((c, i) => {
      if (i === 0) return { date: c.time, rate: 0 }
      const prevClose = data[i - 1].close
      const rate = prevClose > 0 ? ((c.close - prevClose) / prevClose) * 100 : 0
      return { date: c.time, rate }
    })
    setRateBars(bars)

    // ★접힌 칸을 재는 창이 있는가★ 아래에서 `empty`·`error` 갈래는 이 칸을 접는다
    // (`display:none` → clientWidth/Height 0). 이 자리에 닿으려면 위 `await` 를
    // 지났어야 하고, 그 사이 React 가 `loading` 을 흘려 칸이 이미 펼쳐져 있다 —
    // 그래서 실제로는 0 이 나오지 않는다. 다만 0 이 나오면 차트가 0폭으로 만들어져
    // 보이는 구간이 어긋나므로, 아래 ResizeObserver 에서 **한 번만** 다시 맞춘다.
    const rateW0 = rateRef.current.clientWidth
    const rateH0 = rateRef.current.clientHeight
    let rateNeedsFit = rateW0 === 0 || rateH0 === 0

    const rateChart = createChart(rateRef.current, {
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
      rightPriceScale: { borderColor: CHART_BORDER },
      timeScale: { borderColor: CHART_BORDER },
      width: rateW0,
      height: rateH0,
    })
    rateChartRef.current = rateChart

    // 등락률 히스토그램 — 0선 기준 위(빨강)/아래(파랑) 막대.
    // base: 0 으로 0선 기준을 명시(음수 막대가 아래로 뻗음).
    const rateSeries = rateChart.addHistogramSeries({
      base: 0,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      priceLineVisible: false,
    })
    rateSeries.setData(
      bars.map((b) => ({
        time: b.date,
        value: b.rate,
        color: b.rate >= 0 ? CHART_UP : CHART_DOWN,
      })) as Parameters<typeof rateSeries.setData>[0]
    )
    rateChart.timeScale().fitContent()

    // 메인/서브 차트 시간축 동기화 — 한쪽 스크롤/줌 시 다른쪽도 맞춤
    const syncFromMain = (range: import('lightweight-charts').LogicalRange | null) => {
      if (range) rateChart.timeScale().setVisibleLogicalRange(range)
    }
    const syncFromRate = (range: import('lightweight-charts').LogicalRange | null) => {
      if (range) mainChart.timeScale().setVisibleLogicalRange(range)
    }
    mainChart.timeScale().subscribeVisibleLogicalRangeChange(syncFromMain)
    rateChart.timeScale().subscribeVisibleLogicalRangeChange(syncFromRate)

    setState('ok')

    // 리사이즈 — 두 컨테이너 모두 추적
    const ro = new ResizeObserver(() => {
      if (mainRef.current && mainChartRef.current) {
        mainChartRef.current.applyOptions({
          width: mainRef.current.clientWidth,
          height: mainRef.current.clientHeight,
        })
      }
      if (rateRef.current && rateChartRef.current) {
        rateChartRef.current.applyOptions({
          width: rateRef.current.clientWidth,
          height: rateRef.current.clientHeight,
        })
        if (rateNeedsFit && rateRef.current.clientWidth > 0) {
          rateChartRef.current.timeScale().fitContent()
          rateNeedsFit = false
        }
      }
    })
    ro.observe(mainRef.current)
    ro.observe(rateRef.current)

    return () => {
      ro.disconnect()
      mainChart.remove()
      rateChart.remove()
      mainChartRef.current = null
      rateChartRef.current = null
    }
  }, [stockCode])

  useEffect(() => {
    buildChart(activePeriod)
    return () => {
      if (mainChartRef.current) { mainChartRef.current.remove(); mainChartRef.current = null }
      if (rateChartRef.current) { rateChartRef.current.remove(); rateChartRef.current = null }
    }
  }, [buildChart, activePeriod, reloadKey])

  // 등락률 요약 카운트 — "N% 이상 상승 / N% 이하 하락" (구 원본 배지)
  const rateSummary = useMemo(() => {
    let up = 0, down = 0
    for (const b of rateBars) {
      if (b.rate >= RATE_THRESHOLD) up++
      else if (b.rate <= -RATE_THRESHOLD) down++
    }
    return { up, down, total: rateBars.length }
  }, [rateBars])

  // ★그릴 것이 없는 칸은 접는다★ `rateChart` 는 캔들을 얻은 뒤에만 만들어지므로
  // (`:210`) 캔들이 없는 갈래에서 이 칸은 «아무것도 없는 사각형» 이다 — 실측
  // (`_measure_wsub.cjs`, 192조합) 결과 캔버스·자식·글자 0개, 배경도 투명이라
  // 패널 바탕만 보이고, 그 사각형이 패널 높이의 18.2~29.0% 를 먹고 있었다.
  // 위 오버레이는 이미 사유를 말하고 있으므로 **새 문구를 만들지 않고 칸을 접는다** —
  // 접으면 그 사유가 +66~208px(55~87%) 넓은 자리에서 읽힌다.
  // `loading` 은 접지 않는다: 그 구간이 곧 성공 갈래가 칸 크기를 재는 창이다.
  const rateFolded = state === 'empty' || state === 'error'

  return (
    <div className="panel h-full flex flex-col">
      {/* ── 헤더: 종목/코드입력 + 기간 버튼 ─────────────────────────────── */}
      <div className="panel-header shrink-0 flex-wrap gap-y-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-300">W차트</span>
          <span className="text-xxs text-slate-500">{stockName}</span>
        </div>
        <div className="flex items-center gap-2">
          {/* 종목코드 직접입력(6자리) */}
          <input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
            onKeyDown={(e) => { if (e.key === 'Enter') handleQuery() }}
            placeholder="종목코드 6자리"
            inputMode="numeric"
            className="w-24 bg-navy-800 border border-navy-700 rounded px-1.5 py-0.5 text-xxs text-slate-200 placeholder:text-slate-600 focus:border-navy-500 focus:outline-none"
          />
          <button
            onClick={handleQuery}
            className="text-xxs px-1.5 py-0.5 rounded bg-navy-800 border border-navy-700 text-slate-300 hover:border-navy-500 transition-colors"
          >
            조회
          </button>
          <span className="w-px h-3 bg-navy-700 mx-0.5" />
          {(['1개월', '3개월', '1년'] as Period[]).map((t) => (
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
          <div className="flex items-center gap-1 ml-1">
            <span className="w-3 h-0.5 bg-warn inline-block" />
            <span className="text-xxs text-slate-500">MA5</span>
            <span className="w-3 h-0.5 bg-blue-500 inline-block ml-1" />
            <span className="text-xxs text-slate-500">MA20</span>
          </div>
        </div>
      </div>

      {!stockCode ? (
        /* 빈상태 — 종목 미선택 & 코드 미입력 */
        <div className="flex-1 min-h-0 flex items-center justify-center text-xxs text-slate-500">
          차트 데이터 없음 (종목을 선택하거나 코드를 입력하세요)
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* 메인 캔들/거래량 (약 68%) */}
          <div className="relative flex-[68] min-h-0">
            <div ref={mainRef} className="absolute inset-0" />
            {state !== 'ok' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xxs text-slate-500 bg-navy-950/60">
                {state === 'loading' && <span>차트 불러오는 중...</span>}
                {state === 'empty' && <span>로그인 후 실시간 차트가 표시됩니다.</span>}
                {state === 'error' && (
                  <>
                    {/* ★종전 문구는 그냥 틀린 말이었다★ 이 오버레이는 바깥 삼항의
                        `stockCode` 가 있는 쪽에서만 그려진다 — 고객은 이미 종목을
                        골랐거나 6자리를 쳐서 조회한 상태인데 「종목을 선택하거나
                        코드를 입력하세요」라고 시켰다(§178). 사유를 못 얻은 갈래는
                        모르는 것을 아는 척하지 않고 사실만 말하고, 「다시 시도」는
                        **눌러서 풀리는 갈래에서만** 낸다(401·«0건 회신» 은 안 낸다). */}
                    <span className="px-3 text-center leading-relaxed">
                      {note?.head ?? '차트 데이터를 불러오지 못했습니다.'}
                    </span>
                    {note?.detail && (
                      <span className="px-3 text-center text-slate-600 leading-relaxed">
                        {note.detail}
                      </span>
                    )}
                    {(note?.canRetry ?? true) && (
                      <button
                        onClick={() => setReloadKey((k) => k + 1)}
                        className="px-2 py-1 rounded bg-navy-800 border border-navy-600 text-slate-300 hover:border-navy-500 transition-colors"
                      >
                        다시 시도
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* ── 등락률 분포 서브패널 헤더(요약 카운트) ───────────────────── */}
          <div className={`shrink-0 flex items-center justify-between px-2 py-0.5 border-t border-navy-700/60${rateFolded ? ' hidden' : ''}`}>
            <span className="text-xxs text-slate-400">봉별 등락률 (%)</span>
            {/* ★센 봉이 하나도 없을 때 「0봉」 은 측정 결과가 아니다★ `rateBars` 는
                캔들을 실제로 그린 뒤에만 채워지므로(`:199`) loading·empty·error 에서는
                늘 `[]` 다. 그런데 이 줄은 오버레이(`:349` `absolute inset-0`)가 덮는
                메인 칸의 **형제**라 가려지지 않는다 — 실측 192/192 조합(폭 360~1100px x
                높이 200~640px x 배율 100/115/130/145% x loading·empty·error)에서 한 번도
                안 가려졌다. 그래서 위에서 「일봉 0개를 회신했습니다」라고 사유를 말하는
                동안 아래에서는 재지도 않은 0 을 셋이나 결과처럼 찍고 있었다(§178).
                셀 것이 있을 때만 센다. 없으면 수치줄을 아예 렌더하지 않는다 —
                무엇을 해야 값이 나오는지는 바로 위 오버레이가 이미 말한다. */}
            {rateSummary.total > 0 && (
              <div className="flex items-center gap-2 text-xxs">
                <span className="text-profit">
                  +{RATE_THRESHOLD}% 이상 {rateSummary.up}봉
                </span>
                <span className="text-slate-600">/</span>
                <span className="text-loss">
                  -{RATE_THRESHOLD}% 이하 {rateSummary.down}봉
                </span>
                <span className="text-slate-600">/</span>
                <span className="text-slate-500">전체 {rateSummary.total}봉</span>
              </div>
            )}
          </div>

          {/* 등락률 히스토그램 서브차트 (약 32%) */}
          {/* ★언마운트하면 안 된다★ `buildChart` 는 `rateRef.current` 가 없으면 즉시
              return 하므로, 이 칸을 조건부로 빼면 성공 갈래가 통째로 죽는다.
              접을 때도 노드는 그대로 두고 `hidden` 으로만 접는다. */}
          <div className={`relative flex-[32] min-h-0${rateFolded ? ' hidden' : ''}`}>
            <div ref={rateRef} className="absolute inset-0" />
          </div>
        </div>
      )}
    </div>
  )
}
