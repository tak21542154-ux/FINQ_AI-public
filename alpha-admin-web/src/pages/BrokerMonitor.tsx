import { useBrokerStatus, type BrokerStatus } from '../hooks/useBrokerStatus'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

function KPI({ label, value, accent, icon, color = 'text-white' }: { label: string; value: number; accent: string; icon: string; color?: string }) {
  return (
    <div className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 transition-all shadow-card overflow-hidden">
      <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${accent}`} />
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xxs text-slate-500 font-bold tracking-wider uppercase mb-2">{label}</div>
          <div className={`text-2xl font-extrabold tabular-nums ${color}`}>{value.toLocaleString()}</div>
        </div>
        <div className={`w-9 h-9 rounded-lg bg-gradient-to-br ${accent} flex items-center justify-center text-base shadow-lg`}>{icon}</div>
      </div>
    </div>
  )
}

export default function BrokerMonitor() {
  const { data, isLoading, isError } = useBrokerStatus()
  const countByStatus = (statuses: BrokerStatus[]) => {
    const counts: Record<string, number> = {}
    statuses.forEach((s) => {
      counts[s.status] = (counts[s.status] || 0) + 1
    })
    return counts
  }
  const counts = data ? countByStatus(data) : {}

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🏦"
        title="증권사 모니터"
        subtitle="증권사 API 연결 상태 · 지연·오류 실시간 감시"
      />

      {isLoading ? (
        <LoadingSpinner />
      ) : isError ? (
        <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
          <EmptyState icon="⚠️" title="증권사 상태를 불러올 수 없습니다" description="백엔드 연결 상태를 확인한 뒤 다시 시도해 주세요." />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KPI label="전체" value={data?.length || 0} accent="from-cyan-500 to-blue-600" icon="🔌" />
            <KPI label="연결됨" value={counts['connected'] || 0} accent="from-alpha-red to-red-700" icon="✓" color="text-profit" />
            <KPI label="오류" value={counts['error'] || 0} accent="from-sky-500 to-blue-600" icon="✕" color="text-loss" />
            <KPI label="지연" value={counts['degraded'] || 0} accent="from-amber-500 to-orange-600" icon="⌛" color="text-warn" />
          </div>

          <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
            {(data?.length ?? 0) === 0 ? (
              <EmptyState icon="📭" title="등록된 증권사가 없습니다" description="연결된 증권사 세션이 아직 없습니다." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                      <th className="px-5 py-3">증권사</th>
                      <th className="px-5 py-3">상태</th>
                      <th className="px-5 py-3 text-right">지연</th>
                      <th className="px-5 py-3">최근 확인</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.map((b, i) => {
                      const cfg =
                        b.status === 'connected'
                          ? { dot: 'status-dot--online', cls: 'bg-profit/15 text-profit border-profit/30', label: '연결' }
                          : b.status === 'error'
                            ? { dot: 'status-dot--offline', cls: 'bg-loss/15 text-loss border-loss/30', label: '오류' }
                            : { dot: 'status-dot--degraded', cls: 'bg-warn/15 text-warn border-warn/30', label: '지연' }
                      return (
                        <tr
                          key={b.broker}
                          className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}
                        >
                          <td className="px-5 py-3 font-medium text-slate-200">{b.broker}</td>
                          <td className="px-5 py-3">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xxs font-bold border ${cfg.cls}`}>
                              <span className={`status-dot ${cfg.dot}`} /> {cfg.label}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right text-slate-300 tabular-nums">{b.latency_ms ? `${b.latency_ms}ms` : '—'}</td>
                          <td className="px-5 py-3 text-xxs text-slate-500 tabular-nums">{new Date(b.last_checked).toLocaleString('ko-KR')}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
