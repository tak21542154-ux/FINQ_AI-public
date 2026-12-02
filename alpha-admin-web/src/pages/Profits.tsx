import { useMemberProfits, useProfitSummary } from '../hooks/useProfit'
import { LoadingSpinner, ErrorMessage } from '../components/QueryWrapper'

export default function Profits() {
  const { data: summary, isLoading: sumLoading, isError: sumError } = useProfitSummary()
  const { data: profitsData, isLoading: listLoading, isError: listError } = useMemberProfits(1, 50)

  if (sumLoading || listLoading) return <LoadingSpinner />
  if (sumError || listError) return <ErrorMessage />

  const items = profitsData?.items.slice(0, 20) || []
  const totalProfit = summary?.total_profit || 0
  const avgRate = summary?.average_profit_rate || 0
  const maxProfitInList = Math.max(...items.map((p) => p.total_profit), 1)

  return (
    <div className="p-6 flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">수익 분석</h1>
        <p className="text-xs text-slate-500 mt-1">전략별 수익 현황 및 회원 순위</p>
      </div>

      {/* KPI 카드 3개 */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: '총 누적 수익',  value: `₩${(totalProfit / 100000000).toFixed(1)}억`, sub: '전체 회원',   accent: 'from-emerald-500 to-green-600', icon: '💰' },
          { label: '평균 수익률',   value: `+${avgRate.toFixed(1)}%`,                    sub: '회원 평균',   accent: 'from-blue-500 to-cyan-600',     icon: '📊' },
          { label: '최고 수익',     value: `₩${(maxProfitInList / 10000).toFixed(0)}만`, sub: '개인 최대',   accent: 'from-rose-500 to-pink-600',     icon: '🏆' },
        ].map((c) => (
          <div
            key={c.label}
            className="relative rounded-xl p-5 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 hover:-translate-y-0.5 transition-all shadow-card overflow-hidden"
          >
            <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${c.accent}`} />
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xxs text-slate-500 font-bold tracking-wider uppercase mb-2">{c.label}</div>
                <div className="text-3xl font-extrabold text-white tabular-nums">{c.value}</div>
                <div className="text-xxs text-slate-500 mt-1">{c.sub}</div>
              </div>
              <div className={`w-10 h-10 rounded-lg bg-gradient-to-br ${c.accent} flex items-center justify-center text-lg shadow-lg`}>
                {c.icon}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Top 20 회원 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-navy-700">
          <h2 className="text-sm font-semibold text-slate-200">🏆 상위 수익자 Top 20</h2>
          <span className="text-xxs text-slate-500">실시간 순위</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xxs text-slate-500 uppercase tracking-wider bg-navy-850">
                <th className="p-3 font-bold">순위</th>
                <th className="p-3 font-bold">회원</th>
                <th className="p-3 font-bold text-right">투자금</th>
                <th className="p-3 font-bold text-right">수익</th>
                <th className="p-3 font-bold text-right">수익률</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p, idx) => {
                const rankStyle =
                  idx === 0 ? 'text-warn' :
                  idx === 1 ? 'text-slate-300' :
                  idx === 2 ? 'text-orange-400' :
                  'text-slate-500'
                return (
                  <tr key={p.user_id} className="border-b border-navy-700/50 hover:bg-navy-750 transition-colors">
                    <td className="p-3 font-bold">
                      <span className={rankStyle}>#{idx + 1}</span>
                    </td>
                    <td className="p-3 text-slate-200 font-medium">{p.username}</td>
                    <td className="p-3 text-right text-slate-300 font-mono tabular-nums">{p.invested_amount.toLocaleString()}원</td>
                    <td className="p-3 text-right text-profit font-mono tabular-nums">+{p.total_profit.toLocaleString()}원</td>
                    <td className="p-3 text-right text-profit font-mono tabular-nums font-bold">+{p.total_profit_rate.toFixed(2)}%</td>
                  </tr>
                )
              })}
              {items.length === 0 && (
                <tr><td colSpan={5} className="p-8 text-center text-slate-500 text-xs">데이터 없음</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
