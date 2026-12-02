import { useState } from 'react'
import { useProfitSummary, useMemberProfits, useAdminStats } from '../hooks/useProfit'
import { useHealth } from '../hooks/useHealth'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

const won = (n: number) => `${Math.round(n).toLocaleString()}원`
const pnlColor = (n: number) => (n >= 0 ? 'text-profit' : 'text-loss')

function ConnectionPill() {
  const { status } = useHealth()
  const cfg = {
    online: { dot: 'status-dot--online', box: 'bg-profit/10 border-profit/30 text-profit', label: '실시간 연결됨' },
    offline: { dot: 'status-dot--offline', box: 'bg-loss/10 border-loss/30 text-loss', label: '연결 끊김' },
    checking: { dot: 'status-dot--degraded', box: 'bg-amber-500/10 border-amber-500/30 text-amber-400', label: '연결 확인 중…' },
  }[status]
  return (
    <div className={`flex items-center gap-1.5 border rounded-full px-2.5 py-1 text-xxs font-medium ${cfg.box}`}>
      <span className={`status-dot ${cfg.dot}`} />
      {cfg.label}
    </div>
  )
}

export default function ProfitStats() {
  const { data: summary, isLoading: sumLoading, isError: sumError } = useProfitSummary()
  const { data: adminStats } = useAdminStats()
  const [page, setPage] = useState(1)
  const { data: profits, isLoading: listLoading, isError: listError } = useMemberProfits(page, 20)

  const items = profits?.items || []
  const total = profits?.total || 0
  const totalPages = profits?.total_pages || 1

  const totalProfit = summary?.total_profit ?? 0
  const avgRate = summary?.average_profit_rate ?? 0

  const kpis = [
    {
      label: '총 투자금',
      value: won(summary?.total_invested || 0),
      sub: adminStats?.total_users != null ? `전체 회원 ${adminStats.total_users.toLocaleString()}명` : '집계 회원 기준',
      accent: 'from-violet-500 to-purple-600',
      icon: '💼',
      color: 'text-white',
    },
    {
      label: '총 수익',
      value: won(totalProfit),
      sub: totalProfit >= 0 ? '누적 실현/평가 손익' : '누적 손실',
      accent: totalProfit >= 0 ? 'from-alpha-red to-red-700' : 'from-sky-500 to-blue-600',
      icon: '📈',
      color: pnlColor(totalProfit),
    },
    {
      label: '평균 수익률',
      value: `${avgRate.toFixed(2)}%`,
      sub: '계좌 보유자 평균',
      accent: avgRate >= 0 ? 'from-alpha-red to-red-700' : 'from-sky-500 to-blue-600',
      icon: '🎯',
      color: pnlColor(avgRate),
    },
    {
      label: '계좌 보유자',
      value: `${(summary?.total_members_with_account || 0).toLocaleString()}명`,
      sub: '수익 집계 대상',
      accent: 'from-cyan-500 to-blue-600',
      icon: '👥',
      color: 'text-white',
    },
  ]

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="💰"
        title="수익 통계"
        subtitle="회원별 실현·평가 손익 현황 · /api/admin/profit 실시간 집계"
        actions={<ConnectionPill />}
      />

      {sumError && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 수익 요약을 불러오지 못했습니다 — 표시된 요약값은 정확하지 않을 수 있습니다.
        </div>
      )}

      {/* ── KPI ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 hover:-translate-y-0.5 transition-all shadow-card overflow-hidden"
          >
            <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${k.accent}`} />
            <div className="flex items-start justify-between mb-3">
              <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase">{k.label}</p>
              <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${k.accent} flex items-center justify-center text-base shadow-lg`}>
                {k.icon}
              </div>
            </div>
            <p className={`text-2xl font-extrabold tabular-nums ${sumLoading ? 'text-slate-600' : k.color}`}>
              {sumLoading ? '…' : k.value}
            </p>
            <p className="text-xxs mt-1.5 text-slate-400 font-medium">{k.sub}</p>
          </div>
        ))}
      </div>

      {/* ── 회원별 수익 테이블 ── */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-navy-700">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            📋 회원별 수익 현황
          </h3>
          <span className="text-xxs text-slate-500 font-medium tabular-nums">총 {total.toLocaleString()}명</span>
        </div>

        {listLoading ? (
          <LoadingSpinner />
        ) : listError ? (
          <EmptyState
            icon="⚠️"
            title="수익 데이터를 불러올 수 없습니다"
            description="백엔드 연결 상태를 확인한 뒤 다시 시도해 주세요."
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon="📭"
            title="표시할 수익 데이터가 없습니다"
            description="계좌를 연동한 회원이 아직 없거나 집계 기간에 거래가 없습니다."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                  <th className="px-5 py-3">회원ID</th>
                  <th className="px-5 py-3">이름</th>
                  <th className="px-5 py-3">이메일</th>
                  <th className="px-5 py-3 text-right">투자금</th>
                  <th className="px-5 py-3 text-right">총수익</th>
                  <th className="px-5 py-3 text-right">수익률</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p, i) => (
                  <tr
                    key={p.user_id}
                    className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}
                  >
                    <td className="px-5 py-3 font-mono text-slate-500 tabular-nums">#{p.user_id}</td>
                    <td className="px-5 py-3 font-medium text-slate-200">{p.username}</td>
                    <td className="px-5 py-3 text-slate-500">{p.email || '—'}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-300">{p.invested_amount.toLocaleString()}원</td>
                    <td className={`px-5 py-3 text-right tabular-nums font-semibold ${pnlColor(p.total_profit)}`}>
                      {p.total_profit >= 0 ? '+' : ''}{p.total_profit.toLocaleString()}원
                    </td>
                    <td className={`px-5 py-3 text-right tabular-nums font-medium ${pnlColor(p.total_profit_rate)}`}>
                      {p.total_profit_rate >= 0 ? '▲' : '▼'} {Math.abs(p.total_profit_rate).toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── 페이지네이션 ── */}
      {!listLoading && !listError && items.length > 0 && totalPages > 1 && (
        <div className="flex justify-center items-center gap-1.5 mt-5">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="w-8 h-8 rounded-lg text-sm text-slate-400 hover:bg-navy-700 disabled:opacity-30 disabled:hover:bg-transparent transition"
          >
            ‹
          </button>
          {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              onClick={() => setPage(p)}
              className={`w-8 h-8 rounded-lg text-sm font-medium transition ${
                p === page
                  ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
                  : 'text-slate-400 hover:bg-navy-700'
              }`}
            >
              {p}
            </button>
          ))}
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="w-8 h-8 rounded-lg text-sm text-slate-400 hover:bg-navy-700 disabled:opacity-30 disabled:hover:bg-transparent transition"
          >
            ›
          </button>
        </div>
      )}
    </div>
  )
}
