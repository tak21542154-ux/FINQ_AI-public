/**
 * 회원 모의투자·예약매매 현황 모니터 (관리자용)
 * 
 * - API 경로: /api/paper-trading/..., /api/strategies/scheduled
 * - 컴플라이언스(§178): '시스템 트레이딩' 용어 사용. 가짜 데이터 렌더링 금지.
 */
import { useEffect, useState } from 'react'
import { get } from '../lib/api'

type Market = 'kr_stock' | 'crypto'

interface Portfolio {
  cash: number
  reserved_cash: number
  available_cash: number
  total_equity: number
  pnl_abs: number
  pnl_pct: number
  partial: boolean
  notice?: string
  holdings: Array<{
    symbol: string
    name?: string
    qty: number
    entry_price: number
    last_price?: number
    valuation?: number
    unrealized_abs?: number
    unrealized_pct?: number
    valuation_available: boolean
  }>
  trades_count: number
}

interface Performance {
  win_rate: number
  profit_factor: number
  max_drawdown_pct: number
  reliable: boolean
  notice?: string
  equity_curve: Array<{ timestamp: string; equity: number }>
}

interface Trade {
  id: string
  symbol: string
  side: string
  qty: number
  price: number
  filled_at: string
}

interface ScheduledStrategy {
  id: string
  user_id: string | number
  symbol: string
  status: string
  last_check_at?: string
  last_check_note?: string
  created_at: string
}

export default function MemberSystemTradingMonitor() {
  const [market, setMarket] = useState<Market>('kr_stock')
  
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null)
  const [performance, setPerformance] = useState<Performance | null>(null)
  const [trades, setTrades] = useState<Trade[]>([])
  const [scheduled, setScheduled] = useState<ScheduledStrategy[]>([])
  
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true)
      setError('')
      try {
        const [pf, perf, tr, sched] = await Promise.all([
          get<Portfolio>('/api/paper-trading/portfolio', { market }).catch((e) => {
            console.error('Portfolio Error:', e); return null;
          }),
          get<Performance>('/api/paper-trading/performance', { market }).catch((e) => {
            console.error('Performance Error:', e); return null;
          }),
          get<{ trades: Trade[] }>('/api/paper-trading/trades', { market }).catch((e) => {
            console.error('Trades Error:', e); return { trades: [] };
          }),
          get<ScheduledStrategy[]>('/api/strategies/scheduled').catch((e) => {
            console.error('Scheduled Error:', e); return [];
          })
        ])
        
        setPortfolio(pf)
        setPerformance(perf)
        setTrades(tr?.trades || [])
        setScheduled(sched || [])
      } catch (err: any) {
        setError(err.message || '데이터를 불러오는 중 오류가 발생했습니다.')
      } finally {
        setLoading(false)
      }
    }
    
    fetchData()
  }, [market])

  return (
    <div className="p-6 space-y-6 text-slate-100">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">회원 시스템 트레이딩 및 모의투자 현황</h1>
        <div className="flex gap-2">
          {(['kr_stock', 'crypto'] as Market[]).map((m) => (
            <button
              key={m}
              onClick={() => setMarket(m)}
              className={`px-4 py-2 rounded text-sm font-medium transition-colors ${
                market === m ? 'bg-alpha-red text-white' : 'bg-navy-800 text-slate-400 hover:bg-navy-700'
              }`}
            >
              {m === 'kr_stock' ? '국내주식' : '가상자산'}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-loss/10 border border-loss/30 text-loss rounded">
          {error}
        </div>
      )}

      {loading && (
        <div className="text-slate-400 text-sm">데이터를 불러오는 중입니다...</div>
      )}

      {!loading && !portfolio && !error && (
        <div className="p-8 bg-navy-850 rounded text-center border border-navy-700">
          <p className="text-slate-400">데이터가 없습니다. (API 호출 실패 또는 빈 상태)</p>
        </div>
      )}

      {/* 포트폴리오 요약 */}
      {portfolio && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold border-b border-navy-700 pb-2">모의투자 포트폴리오 요약</h2>
          {portfolio.partial && portfolio.notice && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-400 text-sm rounded">
              ⚠️ {portfolio.notice}
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-navy-850 border border-navy-700 rounded">
              <div className="text-xs text-slate-500 mb-1">총 자산 (추정)</div>
              <div className="text-xl font-bold">
                {portfolio.partial ? '확인 불가' : `${portfolio.total_equity.toLocaleString()}원`}
              </div>
            </div>
            <div className="p-4 bg-navy-850 border border-navy-700 rounded">
              <div className="text-xs text-slate-500 mb-1">총 손익</div>
              <div className={`text-xl font-bold ${portfolio.pnl_abs > 0 ? 'text-profit' : portfolio.pnl_abs < 0 ? 'text-loss' : ''}`}>
                {portfolio.partial ? '-' : `${portfolio.pnl_abs > 0 ? '+' : ''}${portfolio.pnl_abs.toLocaleString()}원`}
              </div>
            </div>
            <div className="p-4 bg-navy-850 border border-navy-700 rounded">
              <div className="text-xs text-slate-500 mb-1">가용 현금</div>
              <div className="text-xl font-bold">{portfolio.available_cash.toLocaleString()}원</div>
            </div>
            <div className="p-4 bg-navy-850 border border-navy-700 rounded">
              <div className="text-xs text-slate-500 mb-1">체결 건수</div>
              <div className="text-xl font-bold">{portfolio.trades_count}건</div>
            </div>
          </div>
        </div>
      )}

      {/* 성과 지표 */}
      {performance && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold border-b border-navy-700 pb-2">모의투자 성과 지표</h2>
          {(!performance.reliable || performance.notice) && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-400 text-sm rounded">
              ⚠️ {performance.notice || '표본이 적어 승률 등 통계가 부정확할 수 있습니다.'}
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-4 bg-navy-850 border border-navy-700 rounded">
              <div className="text-xs text-slate-500 mb-1">승률 (청산 기준)</div>
              <div className="text-xl font-bold">
                {!performance.reliable ? '표본 부족' : `${(performance.win_rate * 100).toFixed(1)}%`}
              </div>
            </div>
            <div className="p-4 bg-navy-850 border border-navy-700 rounded">
              <div className="text-xs text-slate-500 mb-1">손익비 (Profit Factor)</div>
              <div className="text-xl font-bold">
                {!performance.reliable ? '표본 부족' : performance.profit_factor.toFixed(2)}
              </div>
            </div>
            <div className="p-4 bg-navy-850 border border-navy-700 rounded">
              <div className="text-xs text-slate-500 mb-1">최대 낙폭 (Max DD)</div>
              <div className="text-xl font-bold text-loss">
                {(performance.max_drawdown_pct * 100).toFixed(2)}%
              </div>
            </div>
          </div>
          
          {/* 자산 곡선 - 시간축이 일정하지 않으므로 주의해서 표시 */}
          {performance.equity_curve && performance.equity_curve.length > 0 && (
            <div className="p-4 bg-navy-850 border border-navy-700 rounded">
              <div className="text-sm font-medium mb-3">자산 곡선 (비균등 시간축)</div>
              <div className="h-32 flex items-end gap-1 overflow-x-auto">
                {performance.equity_curve.map((pt, idx) => {
                  const min = Math.min(...performance.equity_curve.map(p => p.equity))
                  const max = Math.max(...performance.equity_curve.map(p => p.equity))
                  const range = max - min || 1
                  const heightPct = 10 + ((pt.equity - min) / range) * 90
                  return (
                    <div 
                      key={idx} 
                      className="w-2 bg-alpha-red/50 hover:bg-alpha-red" 
                      style={{ height: `${heightPct}%` }}
                      title={`${new Date(pt.timestamp).toLocaleString()} : ${pt.equity.toLocaleString()}`}
                    />
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 보유 종목 & 최근 체결 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <h2 className="text-lg font-bold border-b border-navy-700 pb-2 mb-4">보유 종목</h2>
          {!portfolio?.holdings?.length ? (
            <div className="text-sm text-slate-500 bg-navy-850 p-4 rounded text-center">보유 종목이 없습니다.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-navy-800 text-slate-400">
                  <tr>
                    <th className="px-3 py-2">종목</th>
                    <th className="px-3 py-2 text-right">수량</th>
                    <th className="px-3 py-2 text-right">진입가</th>
                    <th className="px-3 py-2 text-right">현재가</th>
                    <th className="px-3 py-2 text-right">손익(%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-700">
                  {portfolio.holdings.map((h, idx) => (
                    <tr key={idx} className="hover:bg-navy-850">
                      <td className="px-3 py-2 font-medium">{h.name || h.symbol}</td>
                      <td className="px-3 py-2 text-right">{h.qty.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right">{h.entry_price.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right">
                        {h.valuation_available ? h.last_price?.toLocaleString() : '-'}
                      </td>
                      <td className={`px-3 py-2 text-right font-medium ${
                        !h.valuation_available ? 'text-slate-500' :
                        (h.unrealized_pct || 0) > 0 ? 'text-profit' : 
                        (h.unrealized_pct || 0) < 0 ? 'text-loss' : ''
                      }`}>
                        {!h.valuation_available 
                          ? '평가 불가' 
                          : `${(h.unrealized_pct || 0) > 0 ? '+' : ''}${(h.unrealized_pct || 0).toFixed(2)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div>
          <h2 className="text-lg font-bold border-b border-navy-700 pb-2 mb-4">최근 체결 내역 (최대 100건)</h2>
          {!trades.length ? (
            <div className="text-sm text-slate-500 bg-navy-850 p-4 rounded text-center">체결 내역이 없습니다.</div>
          ) : (
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-sm text-left">
                <thead className="bg-navy-800 text-slate-400 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">시간</th>
                    <th className="px-3 py-2">종목</th>
                    <th className="px-3 py-2 text-center">구분</th>
                    <th className="px-3 py-2 text-right">수량</th>
                    <th className="px-3 py-2 text-right">가격</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-700">
                  {trades.map((t, idx) => (
                    <tr key={t.id || idx} className="hover:bg-navy-850">
                      <td className="px-3 py-2 text-xs text-slate-400">{new Date(t.filled_at).toLocaleString()}</td>
                      <td className="px-3 py-2 font-medium">{t.symbol}</td>
                      <td className={`px-3 py-2 text-center font-bold ${t.side.toLowerCase() === 'buy' ? 'text-profit' : 'text-loss'}`}>
                        {t.side.toUpperCase()}
                      </td>
                      <td className="px-3 py-2 text-right">{t.qty.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right">{t.price.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 시스템 트레이딩 (예약 매매) */}
      <div className="pt-6">
        <h2 className="text-xl font-bold border-b border-navy-700 pb-2 mb-4">시스템 트레이딩 (예약매매) 현황</h2>
        {!scheduled.length ? (
          <div className="text-sm text-slate-500 bg-navy-850 p-4 rounded text-center">예약매매 등록 내역이 없습니다.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-navy-800 text-slate-400">
                <tr>
                  <th className="px-4 py-3">전략 ID</th>
                  <th className="px-4 py-3">회원 ID</th>
                  <th className="px-4 py-3">종목</th>
                  <th className="px-4 py-3">상태</th>
                  <th className="px-4 py-3">최근 검사 일시</th>
                  <th className="px-4 py-3">검사 노트 (사유)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-700">
                {scheduled.map((s) => (
                  <tr key={s.id} className="hover:bg-navy-850">
                    <td className="px-4 py-3 font-mono text-xs">{s.id}</td>
                    <td className="px-4 py-3">{s.user_id}</td>
                    <td className="px-4 py-3 font-medium">{s.symbol}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${
                        s.status === 'active' ? 'bg-profit/20 text-profit' :
                        s.status === 'paused' ? 'bg-amber-500/20 text-amber-500' :
                        'bg-slate-700 text-slate-300'
                      }`}>
                        {s.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-400 text-xs">
                      {s.last_check_at ? new Date(s.last_check_at).toLocaleString() : '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-300 max-w-xs truncate" title={s.last_check_note}>
                      {s.last_check_note || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
