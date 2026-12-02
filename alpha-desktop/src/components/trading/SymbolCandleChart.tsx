// SymbolCandleChart — 주식/코인 공용 미니 캔들 차트 (2026-07-11)
//
// 조건검색(S12)·테마매매 화면에 임베드하는 경량 실캔들 차트.
// 트레이딩뷰 등 외부 위젯 의존 없음 — lightweight-charts 자체 렌더링.
//
// 데이터 소스 (전부 우리 백엔드 실데이터 — 가짜 캔들 생성 금지 §178):
//  - stock / us_stock: GET /api/market/chart/{code} (FDR 실일봉 · 인증 필요)
//    해외주식은 티커(AAPL)를 그대로 넘긴다 — FDR 이 국내코드와 같은 길로 받는다.
//  - coin:  GET /api/crypto/candles/{market} (업비트/빗썸/코인원 실캔들 · 무인증)
// 실패/미로그인 시 정직한 빈상태 + 재시도 버튼.

import { useEffect, useMemo, useRef, useState } from 'react'
import { createChart, ColorType, type IChartApi } from 'lightweight-charts'
import { fetchMarketChart, getAuthToken } from '../../api/backend'
import { fetchCryptoCandlesResult, resolveKrExchange, krExchangeLabel } from '../../api/coinmarket'
import { useAppStore } from '../../store/useAppStore'
import {
  candleColors, CHART_BG, CHART_GRID, CHART_BORDER, CHART_TEXT_MUTED, CHART_AXIS_MIN_WIDTH,
} from '../../lib/chartTheme'
import { symbolCandleNote, type SymbolCandleNote } from '../../lib/symbolCandleNote'

interface SymbolCandleChartProps {
  asset: 'stock' | 'us_stock' | 'coin'
  /** stock: '005930' / us_stock: 'AAPL' / coin: 'KRW-BTC' */
  code: string
  /** coin 전용 — 캔들 거래소를 명시할 때만. 안 주면 활성 인스턴스 거래소를 따른다. */
  exchange?: string
}

// 주식 기간 탭(일봉 구간) / 코인 주기 탭 — 실데이터가 있는 조합만 제공
const STOCK_PERIODS = [
  { id: '1M', label: '1개월' },
  { id: '3M', label: '3개월' },
  { id: '1Y', label: '1년' },
] as const
const COIN_INTERVALS = [
  { id: '1h', label: '1시' },
  { id: '1d', label: '일' },
] as const

type Candle = { time: string | number; open: number; high: number; low: number; close: number }

export default function SymbolCandleChart({ asset, code, exchange }: SymbolCandleChartProps) {
  // 국내주식·해외주식은 같은 일봉 소스(FDR)를 쓴다 — 코인만 갈라진다.
  const isCoin = asset === 'coin'
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const [stockPeriod, setStockPeriod] = useState<typeof STOCK_PERIODS[number]['id']>('3M')
  const [coinInterval, setCoinInterval] = useState<typeof COIN_INTERVALS[number]['id']>('1d')
  const [state, setState] = useState<'loading' | 'ok' | 'empty' | 'error'>('loading')
  const [reloadKey, setReloadKey] = useState(0)
  const [candles, setCandles] = useState<Candle[] | null>(null)
  // ★버려지던 사유를 여기에 담는다★ 종전에는 `catch { rows = [] }` 뒤 `state='error'`
  // 하나뿐이라 401(세션 종료)·500·네트워크 끊김·«캔들 0개 회신» 이 같은 말로 합류했다.
  // 판정·문구는 `lib/symbolCandleNote.ts`.
  const [note, setNote] = useState<SymbolCandleNote | null>(null)

  // ★어느 거래소의 캔들인지★ — 호출부가 지정하지 않으면 활성 인스턴스 거래소를 쓴다.
  // 예전엔 무조건 upbit 였다: 빗썸·코인원 고객이 옆 호가창과 다른 거래소의 캔들을
  // 보면서도 화면에는 그 사실이 적혀 있지 않았다(§178).
  const instances = useAppStore((st) => st.instances)
  const activeInstanceId = useAppStore((st) => st.activeInstanceId)
  const krExchange = useMemo(
    () => resolveKrExchange(exchange, instances.find((i) => i.id === activeInstanceId)?.brokerType),
    [exchange, instances, activeInstanceId],
  )

  // 주기 표기(1시 / 일) — 빈상태 문장이 «무엇의 캔들이 0개인지» 를 말하려면 필요하다.
  // 아래 주기 탭이 쓰는 `COIN_INTERVALS` 그대로라 화면에서 두 표기가 갈리지 않는다.
  const coinTimeframeLabel = useMemo(
    () => COIN_INTERVALS.find((t) => t.id === coinInterval)?.label ?? coinInterval,
    [coinInterval],
  )

  // ── 실캔들 조회 ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!code) { setCandles(null); setNote(null); setState('empty'); return }
    let cancelled = false
    setState('loading')
    setCandles(null)
    setNote(null)
    ;(async () => {
      let rows: Candle[] = []
      // 못 그렸을 때의 사유. 성공하면 끝까지 null 이라 화면이 0픽셀 바뀐다.
      let why: SymbolCandleNote | null = null
      try {
        if (!isCoin) {
          if (!getAuthToken()) { if (!cancelled) setState('empty'); return }
          const data = await fetchMarketChart(code, stockPeriod)
          rows = data.map((c) => ({
            time: c.date, open: c.open, high: c.high, low: c.low, close: c.close,
          }))
          // 던지지 않았다 = 서버가 답했다. 0건이면 그것은 실패가 아니라 시장 사실이다.
          why = symbolCandleNote({ asset: 'stock', error: null, candleCount: rows.length })
        } else {
          // ★사유를 떼어 내지 않는 쪽을 쓴다★ `fetchCryptoCandles` 는 던지지 않고
          // `failure` 를 버린 캔들만 준다 — 그래서 코인에서는 아래 `catch` 가 영영
          // 돌지 않았고 HTTP 500·네트워크 끊김·형식 오류가 전부 한 마디로 합류했다.
          const r = await fetchCryptoCandlesResult(code, krExchange, coinInterval, 120)
          rows = r.candles.map((c) => ({
            time: Math.floor(new Date(c.timestamp + '+09:00').getTime() / 1000),
            open: c.open, high: c.high, low: c.low, close: c.close,
          }))
          why = symbolCandleNote({
            asset: 'coin',
            failure: r.failure,
            candleCount: rows.length,
            exchange: krExchange,
            timeframeLabel: coinTimeframeLabel,
            // ★이 경로의 0개는 «시장 사실» 이 아니다★ 백엔드 `/api/crypto/candles` 는
            // 거래소 조회가 실패해도 200+빈 목록을 준다(`coinCandleChart` 머리말의 실측).
            zeroMeans: 'no_source',
          })
        }
      } catch (e) {
        rows = []
        why = isCoin
          // 코인 갈래는 조회가 안 던지므로 여기 오면 응답을 읽다 깨진 것이다 —
          // 없는 원인을 지어내지 않고 받은 말을 그대로 `network` 갈래로 전한다.
          ? symbolCandleNote({
              asset: 'coin',
              failure: { kind: 'network', message: e instanceof Error ? e.message : String(e) },
              candleCount: 0,
              exchange: krExchange,
              timeframeLabel: coinTimeframeLabel,
              zeroMeans: 'no_source',
            })
          : symbolCandleNote({ asset: 'stock', error: e, candleCount: 0 })
      }
      if (cancelled) return
      if (!rows.length) { setNote(why); setState('error'); return }
      setCandles(rows)
      setNote(null)
      setState('ok')
    })()
    return () => { cancelled = true }
  }, [isCoin, code, krExchange, stockPeriod, coinInterval, coinTimeframeLabel, reloadKey])

  // ── 차트 빌드 ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const el = containerRef.current
    if (!el || !candles || !candles.length) return

    const chart = createChart(el, {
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
        // 코인 시봉은 시:분 표시, 주식/일봉은 날짜만
        timeVisible: isCoin && coinInterval !== '1d',
        secondsVisible: false,
      },
      rightPriceScale: { borderColor: CHART_BORDER, minimumWidth: CHART_AXIS_MIN_WIDTH },
      width: el.clientWidth,
      height: el.clientHeight,
    })
    chartRef.current = chart

    const series = chart.addCandlestickSeries(candleColors)   // KRX: 상승 빨강/하락 파랑
    series.setData(candles as Parameters<typeof series.setData>[0])
    chart.timeScale().fitContent()

    return () => {
      chart.remove()
      chartRef.current = null
    }
  }, [candles, isCoin, coinInterval])

  // 컨테이너 리사이즈 추적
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
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [code])

  const tabs = isCoin ? COIN_INTERVALS : STOCK_PERIODS
  const activeTab = isCoin ? coinInterval : stockPeriod

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* 주기/기간 탭 */}
      <div className="flex items-center gap-1 px-2 py-1 shrink-0">
        {/* 데이터 출처(§178) — 9px 고정이면 큰글씨(접근성) 배율에 안 걸린다.
            옆 기간/주기 탭은 `text-xxs`(rem)라 커지는데 출처만 제자리였다.
            0.5625rem = 100% 에서 9px 과 같은 크기 → 기본 화면은 0픽셀 변화.
            ★키워도 안 접힌다 — 쟀다(조각 ㋿⁵¹, `_measure_candlelabel.cjs`)★
            임베드 3폭 × 배율 4종 × 주식/코인 = 48케이스에서 라벨은 전부 **한 줄**,
            가로 넘침 0, 차트 높이(flex-1)도 px/rem 이 동일. 줄 높이는 `text-xxs`
            버튼이 이미 정하고 있어 이 라벨이 커져도 0px 늘어난다.
            최악(ThemePanel narrow 358px · 145% · `일봉 · FDR 실데이터` + 기간탭 3개)에서도
            `mr-auto` 가 흡수하는 여유가 **58.9px** 남는다(100% 151.6px 에서 줄어든 값). */}
        <span className="text-[0.5625rem] text-slate-600 mr-auto">
          {isCoin ? `${krExchangeLabel(krExchange)} 실캔들` : '일봉 · FDR 실데이터'}
        </span>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => (isCoin
              ? setCoinInterval(t.id as typeof COIN_INTERVALS[number]['id'])
              : setStockPeriod(t.id as typeof STOCK_PERIODS[number]['id']))}
            className={`px-1.5 py-0.5 rounded text-xxs transition ${
              activeTab === t.id
                ? 'bg-blue-600/30 text-blue-300 font-semibold'
                : 'text-slate-500 hover:text-slate-200'
            }`}
          >{t.label}</button>
        ))}
      </div>

      <div className="flex-1 relative min-h-0">
        <div ref={containerRef} className="absolute inset-0" />
        {state !== 'ok' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-xxs text-slate-500 bg-navy-950/60">
            {state === 'loading' && <span>차트 불러오는 중...</span>}
            {state === 'empty' && (
              <span>{isCoin ? '종목을 선택하세요.' : '로그인 후 차트가 표시됩니다.'}</span>
            )}
            {state === 'error' && (
              <>
                {/* ★사유를 못 얻은 갈래는 종전 문구 그대로다★ 모르는 것을 아는 척하지
                    않는다. 사유가 있으면 그 말을 하고, 「다시 시도」는 **눌러서 풀리는
                    갈래에서만** 낸다(401·«0건 회신» 에서는 눌러도 같은 답이 온다). */}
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
                    className="px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-slate-300 hover:border-navy-500 transition-colors"
                  >
                    다시 시도
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
