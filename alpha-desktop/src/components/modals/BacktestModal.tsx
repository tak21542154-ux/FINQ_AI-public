import { useState, useCallback } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { API_BASE } from '../../lib/config'
import { CHART_UP, CHART_DOWN, CHART_UP_FILL, CHART_DOWN_FILL, CHART_BASELINE, CHART_GRID, CHART_TEXT } from '../../lib/chartTheme'
import { winRateText, winRateTone, winRateSubText, hasNoWinTrade, hasNoLossTrade, avgProfitText, avgLossText, profitFactorText, profitFactorTone, sharpeRatioText, sharpeRatioSubText, sharpeRatioTone, backtestAvgStatNote, displayName, toTrainingTrades, TRAINING_REQUEST_TIMEOUT_MS, singleRunTimeoutReason, type BacktestRunTrade, type BacktestRunResponse } from '../../lib/backtestRun'
import { apiErrorText } from '../../lib/apiErrorText'
import { backtestUnavailableReason } from '../../lib/backtestModalResult'
import { backtestRunHoldout } from '../../lib/backtestRunHoldout'
import HoldoutBlock from '../common/HoldoutBlock'
import { backtestTradeCountText, BACKTEST_TRADE_ROW_LIMIT } from '../../lib/backtestModalTrades'
import { toEquityCurve, backtestChartRangeText, equityAxisLabel, type EquityPoint } from '../../lib/backtestModalChart'
import { useAccessibilityStore } from '../../store/useAccessibilityStore'

// ──────────────────────────────────────────────────────────────────────────────
// 타입
// ──────────────────────────────────────────────────────────────────────────────

interface BacktestParams {
  stock_code: string
  days: number
  drop_rate: number
  multiplier: number
  max_rounds: number
  target_rate: number
  stop_loss: number
  hold_ratio: number
  split_count: number
  initial_amount: number
}

/**
 * 엔진(`app/engine/backtester.py:318`)이 실제로 주는 한 줄 — `{date, value}` 뿐이다.
 * 없던 `cumulative` 를 읽던 탓에 곡선 좌표가 전부 NaN 이었다.
 */
interface DailyReturn {
  date: string
  value: number
}

interface BacktestResult {
  total_return: number
  total_return_pct: number
  win_rate: number
  max_drawdown: number
  sharpe_ratio: number
  total_trades: number
  winning_trades: number
  losing_trades: number
  avg_profit: number
  avg_loss: number
  profit_factor: number
  /** 엔진은 **매도 시점만** 기록한다(`type`·`pnl_pct`). 매수·차수는 애초에 없다. */
  trades: BacktestRunTrade[]
  daily_returns: DailyReturn[]
  /** 백엔드가 실시세를 못 받으면 'none'. 구버전 백엔드는 필드가 아예 없다. */
  data_source?: string
  /** 결과를 못 낸 사유. 화면은 이것을 그대로 쓴다(지어내지 않는다). */
  note?: string
  /** 백엔드가 KRX 상장목록에서 찾은 종목명. 모르는 코드면 빈 문자열로 온다. */
  stock_name?: string
  /**
   * 자르기 전의 전 구간. `daily_returns` 는 마지막 90 거래일만 오므로 그것으로
   * 기간을 읽으면 안 된다. 구버전 백엔드는 이 필드가 없다 — 그때는 앞/뒤 구간을
   * 못 가르고 사유를 낸다.
   */
  period?: { start?: string | null; end?: string | null; bars?: number }
  /**
   * 자르지 않은 표식 목록(진입 시점 · 손익률). `trades` 는 표를 위해 50건에서
   * 끊겨 오지만 이 값은 전부 온다 — 거래가 많아도 앞/뒤 구간을 가를 수 있다.
   * 구버전 백엔드는 이 필드가 없다.
   */
  trade_marks?: { entry_date?: string | null; pnl_pct?: number }[]
  /**
   * 백엔드가 **자르기 전 자산곡선**에서 잰 앞/뒤 구간의 최대낙폭·샤프.
   * `daily_returns` 는 마지막 90 거래일만 오므로 화면이 직접 잴 수 없는 값이다 —
   * 라우트가 자르기 전 곡선에서 재서 숫자 넷만 싣는다. 구버전 백엔드는 없다.
   */
  holdout_curve?: BacktestRunResponse['holdout_curve']
}

// ──────────────────────────────────────────────────────────────────────────────
// 미니 차트 컴포넌트 (SVG 기반 누적수익 라인 차트)
// ──────────────────────────────────────────────────────────────────────────────

/** 눈금 기준 크기. 100% 에서 이 값 그대로여야 한다(규칙 ① — 0픽셀). */
const BASE_AXIS_PX = 9

function MiniLineChart({ points }: { points: EquityPoint[] }) {
  const fontScale = useAccessibilityStore((s) => s.fontScale)
  // 두 점이 없으면 선이 안 된다 - 빈 상자 대신 왜 못 그리는지 적는다(§178).
  if (!points || points.length < 2) {
    return (
      <div className="text-xxs text-slate-500 py-6 text-center">
        곡선을 그릴 만큼의 일별 기록이 오지 않았습니다.
      </div>
    )
  }

  const W = 560
  const H = 100
  const PAD = { top: 8, right: 8, bottom: 20, left: 48 }
  // 큰글씨(접근성) — 이 SVG 는 viewBox 배율이라 글자가 rem 을 안 탄다. 그냥 두면 배율을
  // 올릴수록 모달 안쪽 여백(p-6·p-4 는 rem)이 커져 상자가 좁아지고 눈금이 **오히려 작아진다**
  // (실측 10.90 → 10.32px). 글자와 왼쪽 여백을 **같은 k 로 함께** 키운다 — 글자만 키우면
  // 라벨이 textAnchor="end" 로 왼쪽으로 뻗어 카드 밖까지 샌다(실측 최악 6.34px).
  const LEFT_CAP = Math.max(PAD.left, Math.round(W * 0.18))
  const axisK = Math.max(1, Math.min(fontScale / 100, LEFT_CAP / PAD.left))
  const axisPx = BASE_AXIS_PX * axisK
  const padL = PAD.left * axisK
  const innerW = W - padL - PAD.right
  const innerH = H - PAD.top - PAD.bottom

  const values = points.map((d) => d.profit)
  const minV = Math.min(...values)
  const maxV = Math.max(...values)
  const span = maxV - minV
  const range = span || 1

  const xs = points.map((_, i) => padL + (i / (points.length - 1)) * innerW)
  const ys = values.map((v) => PAD.top + innerH - ((v - minV) / range) * innerH)

  const polyline = xs.map((x, i) => `${x},${ys[i]}`).join(' ')

  // fill path (close below)
  const fillPath =
    `M ${xs[0]},${PAD.top + innerH} ` +
    xs.map((x, i) => `L ${x},${ys[i]}`).join(' ') +
    ` L ${xs[xs.length - 1]},${PAD.top + innerH} Z`

  const isPositive = (values[values.length - 1] ?? 0) >= 0
  // KRX: 수익(+) = 빨강, 손실(-) = 파랑
  const lineColor = isPositive ? CHART_UP : CHART_DOWN
  const fillColor = isPositive ? CHART_UP_FILL : CHART_DOWN_FILL

  // y axis labels
  const yLabels = [minV, (minV + maxV) / 2, maxV]

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} className="overflow-visible">
      <defs>
        <linearGradient id="btLineGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={lineColor} stopOpacity="0.3" />
          <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Zero line */}
      {minV < 0 && maxV > 0 && (
        <line
          x1={padL}
          x2={padL + innerW}
          y1={PAD.top + innerH - ((0 - minV) / range) * innerH}
          y2={PAD.top + innerH - ((0 - minV) / range) * innerH}
          stroke={CHART_BASELINE}
          strokeDasharray="4 4"
          strokeWidth="0.8"
        />
      )}

      {/* Grid */}
      {[0.25, 0.5, 0.75].map((t) => (
        <line
          key={t}
          x1={padL}
          x2={padL + innerW}
          y1={PAD.top + innerH * t}
          y2={PAD.top + innerH * t}
          stroke={CHART_GRID}
          strokeWidth="0.8"
        />
      ))}

      {/* Fill */}
      <path d={fillPath} fill={fillColor} />

      {/* Line */}
      <polyline points={polyline} fill="none" stroke={lineColor} strokeWidth="1.5" strokeLinejoin="round" />

      {/* Endpoint dot */}
      <circle cx={xs[xs.length - 1]} cy={ys[ys.length - 1]} r="3" fill={lineColor} />

      {/* Y-axis labels */}
      {yLabels.map((v, i) => (
        <text
          key={i}
          x={padL - 4}
          y={PAD.top + innerH - ((v - minV) / range) * innerH + 4 * axisK}
          textAnchor="end"
          fontSize={axisPx}
          fill={CHART_TEXT}
          fontFamily="monospace"
        >
          {equityAxisLabel(v, span)}
        </text>
      ))}
    </svg>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// 메인 모달
// ──────────────────────────────────────────────────────────────────────────────

/**
 * 승률 칸의 색. 거래 0건은 성과가 아니므로 회색 — 미리보기의 `unmeasurableColor` 와 같다.
 */
const WIN_RATE_TONE_CLASS: Record<'profit' | 'loss' | 'none', string> = {
  profit: 'text-profit',
  loss: 'text-loss',
  none: 'text-slate-500',
}

/**
 * 「수익 팩터」 칸의 색 — 위 승률 칸과 **같은 규약**이다(못 잰 회는 회색).
 * 판정은 `profitFactorTone` 한 벌이고 글자는 `profitFactorText` 가 낸다.
 */
const PROFIT_FACTOR_TONE_CLASS: Record<'profit' | 'warn' | 'none', string> = {
  profit: 'text-profit',
  warn: 'text-warn',
  none: 'text-slate-500',
}

const DEFAULT_PARAMS: BacktestParams = {
  stock_code: '005930',
  days: 365,
  drop_rate: 5.0,
  multiplier: 1.0,
  max_rounds: 4,
  target_rate: 5.0,
  stop_loss: -99,
  hold_ratio: 50,
  split_count: 10,
  initial_amount: 1_000_000,
}

const PRESET_STOCKS = [
  { code: '005930', name: '삼성전자' },
  { code: '000660', name: 'SK하이닉스' },
  { code: '035420', name: 'NAVER' },
  { code: '035720', name: '카카오' },
  { code: '005490', name: 'POSCO홀딩스' },
]

export default function BacktestModal() {
  const { setShowBacktestModal } = useAppStore()
  const [params, setParams] = useState<BacktestParams>(DEFAULT_PARAMS)
  const [result, setResult] = useState<BacktestResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 서버는 응답했지만 실데이터가 없어 결과를 낼 수 없었던 경우의 사유
  const [unavailable, setUnavailable] = useState<string | null>(null)
  // 결과가 '무엇을' 돌린 것인지 — 실행 시점 값으로 못 박는다.
  // 파라미터 칸은 결과를 본 뒤에도 고칠 수 있어서, 살아 있는 params 를 그대로 쓰면
  // 60일치 숫자 옆에 '120일' 이 적히는 일이 난다.
  const [ran, setRan] = useState<{ label: string; days: number; amount: number } | null>(null)
  const [activeTab, setActiveTab] = useState<'params' | 'trades' | 'chart'>('params')

  const fmt = (n: number) => n.toLocaleString('ko-KR')
  const fmtPct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`

  const handleRun = useCallback(async () => {
    setLoading(true)
    setError(null)
    setUnavailable(null)
    setResult(null)
    setRan(null)
    // ★스스로 끊는다★ `fetch` 는 상한이 없어서, 응답이 끝내 오지 않으면 아래 `finally` 가
    //   영영 돌지 않는다 — 「⏳ 실행 중...」 스피너가 멈추지 않고 [백테스트 실행] 버튼도
    //   잠긴 채로 남는다(Render 콜드스타트 2026-08-23 실측 64.6초 구간이 이 자리다).
    //   같은 `/api/backtest/run` 을 부르는 형제 화면(`screens/TrainingSystem.tsx`)은 이미
    //   같은 상한을 걸고 있다 — 단일 실행 모달만 빠져 있었다. 상한 값도 그것을 그대로 쓴다.
    const ctrl = new AbortController()
    let timedOut = false
    const timer = window.setTimeout(() => {
      timedOut = true
      ctrl.abort()
    }, TRAINING_REQUEST_TIMEOUT_MS)
    try {
      const res = await fetch(`${API_BASE}/api/backtest/run`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        // ★거래 내역 표를 50건에서 끊지 않는다★ 라우트 기본값은 종전대로 50 이고,
        // 본문이 스크롤되는 이 모달만 더 달라고 한다(상한은 서버가 건다).
        body: JSON.stringify({ ...params, trade_rows: BACKTEST_TRADE_ROW_LIMIT }),
      })
      if (!res.ok) {
        // ★고객이 읽던 것★ `detail` 이 없으면 `HTTP 500`, 422 검증 오류처럼 `detail` 이
        //   **배열**이면 `[object Object]` 가 그대로 경고 상자에 찍혔다(§178 — 사유가 아니다).
        //   `<상태코드>: <본문>` 으로 던져 두면 표시 직전에 `apiErrorText` 가 사유만 뽑고,
        //   사유가 없을 때만 상태코드를 괄호로 남긴다. 이 형식으로 분기하는 코드는 없다
        //   (throw·catch 가 이 함수 안에서 닫힌다).
        const text = await res.text().catch(() => '')
        throw new Error(`${res.status}: ${text || res.statusText}`)
      }
      const data: BacktestResult = await res.json()
      // 돌려 보지 못한 것을 0원·0.00% 성과로 그리지 않는다(§178).
      const reason = backtestUnavailableReason(data)
      if (reason) {
        setUnavailable(reason)
        setActiveTab('params') // 사유가 그려지는 탭으로 — 빈 결과 탭에 남겨 두지 않는다
        return
      }
      setRan({
        label: displayName(params.stock_code, data.stock_name),
        days: params.days,
        amount: params.initial_amount,
      })
      setResult(data)
      setActiveTab('chart')
    } catch (e) {
      // 상한에 걸린 것과 그 밖의 실패는 고객이 할 일이 다르므로 갈라서 말한다.
      // (상한이면 `e` 는 AbortError — 영어 «The operation was aborted» 를 그대로
      //  보여 주면 사유가 아니다. 재시도는 붙이지 않는다: POST 라 서버가 이미 받았을
      //  수 있고, 상한은 '못 받았다' 가 아니라 '받았는지 모른다' 는 뜻이다.)
      // ㋕ᵈ‴: 그 밖의 실패는 사유만 — 상태코드·JSON 껍데기를 걷어낸다. 경고 상자에
      //   접두사가 없어 fallback 이 '무엇이' 실패했는지 말한다.
      setError(
        timedOut
          ? singleRunTimeoutReason()
          : apiErrorText(e, '백테스트를 실행하지 못했습니다. 잠시 후 다시 시도해주세요'),
      )
      setActiveTab('params') // 사유가 그려지는 탭으로
    } finally {
      window.clearTimeout(timer)
      setLoading(false)
    }
  }, [params])

  const set = (key: keyof BacktestParams, val: string | number) => {
    setParams((p) => ({ ...p, [key]: typeof val === 'string' ? parseFloat(val) || val : val }))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm">
      {/*
        큰글씨(접근성) — 상자 폭도 rem 이어야 한다. `w-[760px]` 고정이던 시절엔 안쪽
        여백(`p-6`·`p-4`)만 rem 으로 커져 **배율을 올릴수록 칸이 좁아졌다**
        (실측: 요약 카드 안쪽 137 → 112.6px, 반대로 값 글자는 16 → 23.2px).
        그래서 145% 에서 「총 수익」 값이 카드 밖으로 26.5~82.2px 새고, 옆 카드의
        「승률」 값과 18.45px 겹쳐 두 숫자가 서로를 덮었다.
        47.5rem = 100% 에서 정확히 760px — **기본 배율 화면은 한 픽셀도 안 바뀐다.**
        145% 여도 1102px 이라 창 최소폭 1280 안에 들어온다(92vw 는 그보다 좁은 창의 보험).
      */}
      <div className="bg-navy-900 border border-navy-700 rounded-2xl w-[min(47.5rem,92vw)] max-h-[90vh] flex flex-col shadow-2xl">

        {/* ── 헤더 ── */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-700 shrink-0">
          <div>
            <h2 className="text-base font-bold text-bright">📊 전략 백테스트</h2>
            <p className="text-xxs text-slate-400 mt-0.5">과거 데이터로 전략 성과를 검증합니다</p>
          </div>
          <button
            onClick={() => setShowBacktestModal(false)}
            className="text-slate-400 hover:text-bright hover:bg-navy-700 w-8 h-8 flex items-center justify-center rounded-lg transition-colors"
          >
            ✕
          </button>
        </div>

        {/* ── 탭 ── */}
        <div className="flex border-b border-navy-700 shrink-0 px-6">
          {[
            { key: 'params', label: '⚙️ 파라미터' },
            { key: 'chart', label: '📈 결과 차트', disabled: !result },
            { key: 'trades', label: '📋 거래 내역', disabled: !result },
          ].map(({ key, label, disabled }) => (
            <button
              key={key}
              onClick={() => !disabled && setActiveTab(key as typeof activeTab)}
              className={`py-2.5 px-4 text-xs font-semibold border-b-2 transition-colors ${
                activeTab === key
                  ? 'border-blue-500 text-blue-400'
                  : disabled
                  ? 'border-transparent text-slate-600 cursor-not-allowed'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ── 본문 ── */}
        <div className="flex-1 overflow-auto">

          {/* ── 파라미터 탭 ── */}
          {activeTab === 'params' && (
            <div className="p-6 space-y-6">
              {/* 종목 선택 */}
              <div>
                <label className="text-xxs text-slate-500 mb-2 block font-semibold uppercase tracking-wider">
                  종목 선택
                </label>
                <div className="flex gap-2 flex-wrap">
                  {PRESET_STOCKS.map((s) => (
                    <button
                      key={s.code}
                      onClick={() => set('stock_code', s.code)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        params.stock_code === s.code
                          ? 'bg-blue-600 text-white'
                          : 'bg-navy-800 border border-navy-600 text-slate-400 hover:border-blue-500'
                      }`}
                    >
                      {s.name}
                      <span className="ml-1 text-xxs opacity-60">{s.code}</span>
                    </button>
                  ))}
                  <input
                    value={params.stock_code}
                    onChange={(e) => set('stock_code', e.target.value)}
                    placeholder="직접 입력 (예: 035420)"
                    className="px-3 py-1.5 rounded-lg text-xs bg-navy-800 border border-navy-600 text-slate-200 placeholder-slate-600 focus:outline-none focus:border-alpha-500 w-44"
                  />
                </div>
              </div>

              {/* 백테스트 기간 */}
              <div>
                <label className="text-xxs text-slate-500 mb-2 block font-semibold uppercase tracking-wider">
                  백테스트 기간
                </label>
                <div className="flex gap-2">
                  {[30, 90, 180, 365, 730].map((d) => (
                    <button
                      key={d}
                      onClick={() => set('days', d)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        params.days === d
                          ? 'bg-blue-600 text-white'
                          : 'bg-navy-800 border border-navy-600 text-slate-400 hover:border-blue-500'
                      }`}
                    >
                      {d < 365 ? `${d}일` : `${d / 365}년`}
                    </button>
                  ))}
                </div>
              </div>

              {/* 전략 파라미터 */}
              <div>
                <label className="text-xxs text-slate-500 mb-3 block font-semibold uppercase tracking-wider">
                  전략 파라미터
                </label>
                <div className="grid grid-cols-2 gap-4">
                  {[
                    { key: 'initial_amount', label: '초기 투자금', unit: '원', color: 'text-slate-200', step: 100000 },
                    { key: 'target_rate', label: '목표 수익률', unit: '%', color: 'text-profit', step: 0.5 },
                    { key: 'drop_rate', label: '매수 조건 하락률', unit: '%', color: 'text-loss', step: 0.5 },
                    { key: 'hold_ratio', label: '보유선 비율', unit: '%', color: 'text-blue-400', step: 5 },
                    { key: 'stop_loss', label: '손절선', unit: '%', color: 'text-loss', step: 1 },
                    { key: 'max_rounds', label: '최대 매수 차수', unit: '차', color: 'text-slate-200', step: 1 },
                    { key: 'split_count', label: '분할 횟수', unit: '회', color: 'text-slate-200', step: 1 },
                    { key: 'multiplier', label: '수량 배율', unit: 'x', color: 'text-slate-200', step: 0.5 },
                  ].map(({ key, label, unit, color, step }) => (
                    <div key={key} className="flex items-center gap-3 bg-navy-800 rounded-xl p-3">
                      <div className="flex-1">
                        <div className="text-xxs text-slate-500 mb-1">{label}</div>
                        <input
                          type="number"
                          step={step}
                          value={params[key as keyof BacktestParams]}
                          onChange={(e) => set(key as keyof BacktestParams, parseFloat(e.target.value))}
                          className={`w-full bg-navy-900 border border-navy-600 rounded-lg px-3 py-1.5 text-xs font-mono ${color} focus:outline-none focus:border-alpha-500`}
                        />
                      </div>
                      <span className={`text-xxs ${color} w-4 text-right shrink-0`}>{unit}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 에러 */}
              {error && (
                <div className="bg-loss/10 border border-loss/30 rounded-xl px-4 py-3 text-xs text-loss">
                  ⚠️ {error}
                </div>
              )}

              {/* 실데이터가 없어 결과를 내지 못한 경우 — 숫자 대신 사유를 낸다 */}
              {unavailable && (
                <div className="bg-warn/10 border border-warn/30 rounded-xl px-4 py-3 text-xs text-warn">
                  <div className="font-semibold mb-1">결과를 내지 못했습니다</div>
                  <div className="text-slate-300">{unavailable}</div>
                </div>
              )}
            </div>
          )}

          {/* ── 결과 차트 탭 ── */}
          {activeTab === 'chart' && result && (
            <div className="p-6 space-y-4">
              {/* 이 숫자가 어느 종목의 것인지 — 실행 시점 값이라 뒤에 칸을 고쳐도 안 바뀐다 */}
              {ran && (
                <div className="text-xs text-slate-400">
                  <span className="text-slate-200 font-semibold">{ran.label}</span> 백테스트 결과
                </div>
              )}

              {/* 요약 카드 */}
              <div className="grid grid-cols-4 gap-3">
                {[
                  {
                    label: '총 수익',
                    value: `${result.total_return >= 0 ? '+' : ''}${fmt(Math.round(result.total_return))}원`,
                    sub: fmtPct(result.total_return_pct),
                    color: result.total_return >= 0 ? 'text-profit' : 'text-loss',
                  },
                  {
                    label: '승률',
                    value: winRateText(result.winning_trades, result.total_trades),
                    sub: winRateSubText(result.winning_trades, result.losing_trades, result.total_trades),
                    color: WIN_RATE_TONE_CLASS[winRateTone(result.winning_trades, result.total_trades)],
                  },
                  {
                    label: '최대 낙폭 (MDD)',
                    value: fmtPct(result.max_drawdown),
                    sub: '기간 내 최대 손실',
                    color: 'text-loss',
                  },
                  /* ★「샤프 비율 0.00 · 보통(<1.0)」 이 ⟪잰 값⟫ 이 아니던 자리(§178)★ 엔진은
                     자산곡선이 한 번도 안 움직인 회(= 한 주도 안 산 회)에 `0` 을 적는다
                     (`backtester.py:372` — `std_ret > 0` 이 아니면 `0`). 그런데 이 카드는 그
                     0 을 노랑 「보통」 으로 단언해, 아래 「앞/뒤 구간」 이 같은 회에 샤프를
                     ★비워 두는 것★(`holdout_curve` 의 `null`)과 한 모달 안에서 어긋났다.
                     판정·글자·색은 `lib/backtestRun` 한 벌이고 ★실제로 잰 회는 종전과 한
                     글자도 같다★. */
                  {
                    label: '샤프 비율',
                    value: sharpeRatioText(result),
                    sub: sharpeRatioSubText(result),
                    color: PROFIT_FACTOR_TONE_CLASS[sharpeRatioTone(result)],
                  },
                ].map((c, i) => (
                  <div key={i} className="bg-navy-800 rounded-xl p-4">
                    <div className="text-xxs text-slate-500 mb-1">{c.label}</div>
                    <div className={`text-sm font-bold font-mono ${c.color}`}>
                      {c.value}
                    </div>
                    <div className="text-xxs text-slate-500 mt-0.5">{c.sub}</div>
                  </div>
                ))}
              </div>

              {/* 세부 통계 */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: '총 거래수', value: `${result.total_trades}건` },
                  /* ★나눌 거래가 없는 칸에 0원·999.00 을 적지 않는다(§178)★ 엔진은 이익
                     청산이 0건이면 `avg_profit`, 손실 청산이 0건이면 `avg_loss` 를 `0` 으로,
                     `profit_factor` 를 ★`999`★ 로 채운다(`backtester.py:377~379`) — 잰 값이
                     아니라 자리표다. 그런데 이 상자는 「평균 손실 0원 · 수익 팩터 999.00」 을
                     ★초록(양호)★ 으로 적어, 못 잰 회가 가장 좋은 전략처럼 보였다. 바로 옆
                     「승률」 칸은 이미 `-` 와 사유를 내고 있었다. 판정·글자·색은
                     `lib/backtestRun` 한 벌이고 ★이익·손실이 실제로 있는 회는 종전과 한
                     글자도 같다★. */
                  { label: '평균 수익', value: avgProfitText(result), color: hasNoWinTrade(result) ? 'text-slate-500' : 'text-profit' },
                  { label: '평균 손실', value: avgLossText(result), color: hasNoLossTrade(result) ? 'text-slate-500' : 'text-loss' },
                  {
                    label: '수익 팩터',
                    value: profitFactorText(result),
                    color: PROFIT_FACTOR_TONE_CLASS[profitFactorTone(result)],
                  },
                  { label: '총 수익률', value: fmtPct(result.total_return_pct), color: result.total_return_pct >= 0 ? 'text-profit' : 'text-loss' },
                  // 폼(`params`)이 아니라 **실행 시점**(`ran`) 값이다 - 돌린 뒤 폼을 만져도 결과가 말을 바꾸지 않는다.
                  { label: '기간', value: ran ? `${ran.days}일` : '-' },
                ].map((s, i) => (
                  <div key={i} className="flex justify-between items-center bg-navy-800 rounded-lg px-3 py-2">
                    <span className="text-xxs text-slate-500">{s.label}</span>
                    <span className={`text-xs font-mono font-semibold ${s.color ?? 'text-slate-200'}`}>{s.value}</span>
                  </div>
                ))}
              </div>

              {/* ★위 세 칸의 「-」·「정의 불가」가 무슨 뜻인지 — 설명 없는 자리표는 고장으로 읽힌다★
                  이익·손실이 둘 다 있는 회에는 `null` 이라 ★0픽셀★ 이고 모달 세로가 한 픽셀도
                  안 바뀐다(미리보기 모달의 `noTradeStatNote` 와 같은 규약). */}
              {backtestAvgStatNote(result) && (
                <div className="text-xxs text-slate-500 leading-relaxed">{backtestAvgStatNote(result)}</div>
              )}

              {/* 앞 구간 / 뒤 구간 — 위 카드는 전 구간을 뭉친 값이라 '표본 안' 만 보여 준다.
                  기준값을 만지다 보면 과거에만 맞는 규칙이 나오는데, 잘 나온 결과일수록
                  화면에 의심할 근거가 없던 자리다. 판정은 `backtestRunHoldout`(미리보기
                  모달과 **같은 잣대·같은 문구**), 그림은 `HoldoutBlock`(트레이닝 시스템과
                  **같은 한 벌** — 두 벌로 두면 같은 값을 두 화면이 다르게 그린다). */}
              <HoldoutBlock state={backtestRunHoldout(result)} />


              {/* 누적 수익 라인 차트 — 엔진이 주는 평가액을 실행 시점 투자금 기준 누적 손익으로 그린다 */}
              <div className="bg-navy-800 rounded-xl p-4">
                <div className="text-xxs text-slate-400 mb-3 font-semibold">📈 누적 수익 곡선</div>
                {(() => {
                  const rangeText = backtestChartRangeText(result.daily_returns?.length ?? 0, ran?.days)
                  return (
                    <>
                      {/* 라우트가 마지막 90 거래일만 보낸다 - 그림과 글이 다른 기간을 말하지 않게 밝힌다(§178). */}
                      {rangeText && (
                        <div className="text-xxs text-slate-500 mb-2">{rangeText}</div>
                      )}
                      <MiniLineChart points={toEquityCurve(result.daily_returns, ran?.amount ?? Number.NaN)} />
                    </>
                  )
                })()}
              </div>
            </div>
          )}

          {/* ── 거래 내역 탭 ── */}
          {activeTab === 'trades' && result && (
            <div className="p-4">
              <div className="text-xxs text-slate-500 mb-2">
                {backtestTradeCountText(result.trades.length, result.total_trades)}
              </div>
              {result.trades.length > 0 && (
                <table className="w-full">
                  <thead>
                    <tr className="bg-navy-800 text-xxs text-slate-500 sticky top-0">
                      <th className="text-left px-2 py-1.5">날짜</th>
                      <th className="text-center px-2 py-1.5">청산 사유</th>
                      <th className="text-right px-2 py-1.5">매도가</th>
                      <th className="text-right px-2 py-1.5">수량</th>
                      <th className="text-right px-2 py-1.5">손익</th>
                      <th className="text-right px-2 py-1.5">수익률</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* 엔진이 실제로 주는 것만 그린다 — 매수가·차수는 기록 자체가 없다. */}
                    {toTrainingTrades(result.trades).map((t, i) => (
                      <tr key={i} className="border-b border-navy-800 hover:bg-navy-800 transition-colors text-xs">
                        <td className="px-2 py-1.5 text-xxs font-mono text-slate-500">{t.date}</td>
                        <td className="px-2 py-1.5 text-center">
                          <span className={`text-xxs px-1.5 py-0.5 rounded font-semibold ${t.reason === '목표가' ? 'bg-profit/20 text-profit' : 'bg-loss/20 text-loss'}`}>
                            {t.reason}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono text-slate-300">{fmt(Math.round(t.sell_price))}</td>
                        <td className="px-2 py-1.5 text-right font-mono text-slate-300">{t.qty}</td>
                        <td className={`px-2 py-1.5 text-right font-mono ${t.profit >= 0 ? 'text-profit' : 'text-loss'}`}>
                          {`${t.profit >= 0 ? '+' : ''}${fmt(Math.round(t.profit))}`}
                        </td>
                        <td className={`px-2 py-1.5 text-right font-mono ${t.pnl_pct >= 0 ? 'text-profit' : 'text-loss'}`}>
                          {fmtPct(t.pnl_pct)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>

        {/* ── 푸터 ── */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-navy-700 shrink-0">
          <button
            onClick={() => setShowBacktestModal(false)}
            className="px-5 py-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-sm rounded-lg transition-colors shrink-0 whitespace-nowrap"
          >
            닫기
          </button>

          <div className="flex items-center gap-3">
            {/* 버튼은 절대 줄이지 않는다. 넘치면 이 요약 텍스트가 줄을 나눈다.
                글씨 배율 145% + 긴 ETF 이름(예: `KODEX 인버스 코스닥150`)이면
                카드 폭 760px 은 rem 을 안 따라가 여유가 0 이 된다 — 그때 버튼이
                같이 줄어 「▶ 백테스트 실행」이 두 줄로 접혔다(실측 384행 중 24행).
                truncate 로 덮지 않는다 — 하필 끝의 투자금 금액이 잘려 나간다. */}
            {result && ran && (
              <span className="text-xxs text-slate-500 min-w-0">
                {ran.label} · {ran.days}일 · 투자금 {fmt(ran.amount)}원
              </span>
            )}
            <button
              onClick={handleRun}
              disabled={loading}
              className={`px-6 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center gap-2 shrink-0 whitespace-nowrap ${
                loading
                  ? 'bg-navy-700 text-slate-500 cursor-not-allowed'
                  : 'bg-alpha-500 hover:bg-alpha-600 text-white'
              }`}
            >
              {loading ? (
                <>
                  <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  분석 중...
                </>
              ) : (
                <>▶ 백테스트 실행</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
