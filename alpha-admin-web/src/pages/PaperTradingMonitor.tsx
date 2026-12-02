/**
 * Paper Trading Monitor — 실전 모의투자 어드민 모니터 (v9.2)
 *
 * - 자산군별 포트폴리오 + 손익
 * - 일별 P&L breakdown
 * - 종목별 기여도
 * - 누적 Sharpe / Win rate / Max DD
 * - equity 시계열 차트 (mini sparkline)
 * - 거래 로그
 * - 어드민 액션: 강제 틱 / 리셋
 */
import { useEffect, useState } from 'react'
import { get, post } from '../lib/api'

type AssetClass = 'kospi' | 'crypto'

interface Position {
  symbol: string
  notional: number
  entry_price: number
  last_price: number
  unrealized_pct: number
}

interface PaperSummary {
  started: boolean
  asset_class: AssetClass
  started_at?: number
  last_tick_at?: number
  initial_capital?: number
  cash?: number
  equity?: number
  pnl_abs?: number
  pnl_pct?: number
  bar_count?: number
  positions?: Position[]
}

interface Trade {
  trade_id: string
  symbol: string
  side: 'BUY' | 'SELL'
  price: number
  delta_notional: number
  fee: number
  datetime_kst: string
}

interface EquityPoint {
  ts: number
  equity: number
}

interface Stats {
  lifetime: {
    ticks: number
    sharpe_tick: number
    max_drawdown_pct: number
    winning_ticks: number
    losing_ticks: number
    win_rate_pct: number
  }
  daily_pnl: Array<{ date: string; equity: number; pnl_abs: number; pnl_pct: number }>
  symbol_contribution: Array<{
    symbol: string
    trades: number
    estimated_pnl: number
    current_position: number
  }>
}

export default function PaperTradingMonitor() {
  const [assetClass, setAssetClass] = useState<AssetClass>('kospi')
  const [summary, setSummary] = useState<PaperSummary | null>(null)
  const [trades, setTrades] = useState<Trade[]>([])
  const [equity, setEquity] = useState<EquityPoint[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>('')

  const load = async () => {
    setError('')
    try {
      const [s, t, e, st] = await Promise.all([
        get<PaperSummary>('/api/ai/paper/summary', { asset_class: assetClass }),
        get<{ trades: Trade[] }>('/api/ai/paper/trades', { asset_class: assetClass, limit: 50 }),
        get<{ series: EquityPoint[] }>('/api/ai/paper/equity-history', { asset_class: assetClass, limit: 200 }),
        get<Stats>('/api/ai/paper/stats', { asset_class: assetClass, days: 30 }),
      ])
      setSummary(s)
      setTrades(t.trades)
      setEquity(e.series)
      setStats(st)
    } catch (err: any) {
      setError(err.message || '로드 실패')
    }
  }

  useEffect(() => { load() }, [assetClass])

  const forceTick = async () => {
    setBusy(true)
    try {
      await post('/api/admin/ai/paper/tick', null)
      await load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    if (!confirm('포트폴리오를 초기화하시겠습니까? 모든 거래 기록이 사라집니다.')) return
    setBusy(true)
    try {
      await post(`/api/admin/ai/paper/reset?asset_class=${assetClass}`, null)
      await load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const pnlPct = summary?.pnl_pct ?? 0
  const pnlColor = pnlPct > 0 ? 'text-red-400' : pnlPct < 0 ? 'text-blue-400' : 'text-text-muted'

  return (
    <div className="p-6 space-y-6 text-text-primary">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">📈 실전 모의투자 모니터</h1>
        <div className="flex gap-2">
          {(['kospi', 'crypto'] as AssetClass[]).map((a) => (
            <button
              key={a}
              onClick={() => setAssetClass(a)}
              className={`px-3 py-1.5 rounded text-sm ${
                assetClass === a ? 'bg-alpha-red text-white' : 'bg-surface text-text-muted'
              }`}
            >
              {a === 'kospi' ? '🇰🇷 KOSPI' : '₿ Crypto'}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="p-3 bg-red-900/40 text-red-300 rounded">⚠ {error}</div>}

      {!summary?.started ? (
        <div className="p-12 bg-surface rounded text-center text-text-muted">
          아직 모의투자가 시작되지 않았습니다. 어드민 액션으로 시작하세요.
          <div className="mt-4">
            <button onClick={forceTick} disabled={busy} className="px-4 py-2 bg-alpha-red hover:bg-red-700 text-white rounded">
              {busy ? '실행 중...' : '첫 틱 실행'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 손익 + 통계 카드 */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricCard label="총 자산" value={`${(summary.equity || 0).toLocaleString()}원`} />
            <MetricCard label="손익" value={`${(summary.pnl_abs || 0) >= 0 ? '+' : ''}${(summary.pnl_abs || 0).toLocaleString()}원`} color={pnlColor} />
            <MetricCard label="수익률" value={`${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%`} color={pnlColor} />
            <MetricCard label="처리 바" value={`${summary.bar_count || 0}`} />
          </div>

          {/* 누적 통계 */}
          {stats && (
            <div>
              <h3 className="text-lg font-bold mb-3">📊 누적 통계 (틱 기준)</h3>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <MetricCard label="총 틱" value={`${stats.lifetime.ticks}`} />
                <MetricCard label="Sharpe (tick)" value={stats.lifetime.sharpe_tick.toFixed(2)} />
                <MetricCard label="Max DD" value={`${stats.lifetime.max_drawdown_pct.toFixed(2)}%`} />
                <MetricCard label="승리 / 패배" value={`${stats.lifetime.winning_ticks} / ${stats.lifetime.losing_ticks}`} />
                <MetricCard label="승률" value={`${stats.lifetime.win_rate_pct.toFixed(1)}%`} />
              </div>
            </div>
          )}

          {/* equity 차트 (mini sparkline SVG) */}
          {equity.length >= 2 && summary.initial_capital && (
            <div className="p-4 bg-surface rounded">
              <h3 className="text-lg font-bold mb-3">📈 자산 추이</h3>
              <Sparkline data={equity} initial={summary.initial_capital} />
            </div>
          )}

          {/* 액션 버튼 */}
          <div className="flex gap-2">
            <button onClick={forceTick} disabled={busy} className="px-4 py-2 bg-alpha-red hover:bg-red-700 disabled:opacity-50 text-white rounded">
              {busy ? '실행 중...' : '▶ 강제 틱'}
            </button>
            <button onClick={reset} disabled={busy} className="px-4 py-2 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-white rounded">
              🔄 포트폴리오 리셋
            </button>
          </div>

          {/* 보유 포지션 */}
          <div>
            <h3 className="text-lg font-bold mb-3">📍 보유 포지션 ({summary.positions?.length || 0})</h3>
            {(summary.positions?.length || 0) === 0 ? (
              <div className="text-text-muted text-sm">현재 보유 포지션이 없습니다.</div>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-text-muted text-xs">
                  <tr>
                    <th className="text-left p-2">종목</th>
                    <th className="text-left p-2">방향</th>
                    <th className="text-right p-2">진입가</th>
                    <th className="text-right p-2">현재가</th>
                    <th className="text-right p-2">평가금액</th>
                    <th className="text-right p-2">미실현</th>
                  </tr>
                </thead>
                <tbody>
                  {(summary.positions || []).map((p) => {
                    const long = p.notional > 0
                    const uc = p.unrealized_pct > 0 ? 'text-red-400' : p.unrealized_pct < 0 ? 'text-blue-400' : 'text-text-muted'
                    return (
                      <tr key={p.symbol} className="border-t border-borderDark">
                        <td className="p-2 font-semibold">{p.symbol}</td>
                        <td className={`p-2 ${long ? 'text-red-400' : 'text-blue-400'}`}>{long ? '롱' : '숏'}</td>
                        <td className="p-2 text-right">{Math.round(p.entry_price).toLocaleString()}</td>
                        <td className="p-2 text-right">{Math.round(p.last_price).toLocaleString()}</td>
                        <td className="p-2 text-right">{Math.round(Math.abs(p.notional)).toLocaleString()}</td>
                        <td className={`p-2 text-right font-semibold ${uc}`}>
                          {p.unrealized_pct >= 0 ? '+' : ''}{p.unrealized_pct.toFixed(2)}%
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* 종목별 기여도 */}
          {stats && stats.symbol_contribution.length > 0 && (
            <div>
              <h3 className="text-lg font-bold mb-3">🎯 종목별 기여도 (30일)</h3>
              <table className="w-full text-sm">
                <thead className="text-text-muted text-xs">
                  <tr>
                    <th className="text-left p-2">종목</th>
                    <th className="text-right p-2">거래수</th>
                    <th className="text-right p-2">추정 손익</th>
                    <th className="text-right p-2">현재 보유</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.symbol_contribution.map((s) => {
                    const c = s.estimated_pnl > 0 ? 'text-red-400' : s.estimated_pnl < 0 ? 'text-blue-400' : 'text-text-muted'
                    return (
                      <tr key={s.symbol} className="border-t border-borderDark">
                        <td className="p-2 font-semibold">{s.symbol}</td>
                        <td className="p-2 text-right">{s.trades}</td>
                        <td className={`p-2 text-right font-semibold ${c}`}>{Math.round(s.estimated_pnl).toLocaleString()}</td>
                        <td className="p-2 text-right text-text-muted">{Math.round(s.current_position).toLocaleString()}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* 거래 로그 */}
          <div>
            <h3 className="text-lg font-bold mb-3">📜 거래 로그 (최근 50건)</h3>
            <div className="text-xs space-y-1 max-h-80 overflow-y-auto">
              {trades.map((t) => (
                <div key={t.trade_id} className="flex justify-between p-2 bg-surface rounded">
                  <span className="text-text-muted">{t.datetime_kst}</span>
                  <span className="font-semibold">{t.symbol}</span>
                  <span className={t.side === 'BUY' ? 'text-red-400' : 'text-blue-400'}>
                    {t.side} {Math.abs(t.delta_notional).toLocaleString()}원
                  </span>
                  <span className="text-text-muted">@ {Math.round(t.price).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function MetricCard({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="p-4 bg-surface rounded">
      <div className="text-xs text-text-muted">{label}</div>
      <div className={`text-lg font-bold mt-1 ${color || ''}`}>{value}</div>
    </div>
  )
}

function Sparkline({ data, initial }: { data: EquityPoint[]; initial: number }) {
  const W = 800, H = 120, pad = 8
  const vals = data.map((d) => d.equity)
  const minV = Math.min(initial, ...vals)
  const maxV = Math.max(initial, ...vals)
  const span = Math.max(maxV - minV, 1)
  const x = (i: number) => pad + (i / Math.max(data.length - 1, 1)) * (W - pad * 2)
  const y = (v: number) => pad + (1 - (v - minV) / span) * (H - pad * 2)
  const points = data.map((d, i) => `${x(i)},${y(d.equity)}`).join(' ')
  const lastV = vals[vals.length - 1]
  const isProfit = lastV > initial
  const stroke = isProfit ? '#FF231F' : lastV < initial ? '#3691FF' : '#9CA3AF'
  const baseY = y(initial)

  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      <line x1={pad} x2={W - pad} y1={baseY} y2={baseY} stroke="#666" strokeDasharray="4 3" strokeWidth={1} />
      <polyline points={points} fill="none" stroke={stroke} strokeWidth={2} />
    </svg>
  )
}
