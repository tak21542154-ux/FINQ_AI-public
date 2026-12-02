import { useAdminStats } from '../hooks/useAdminStats'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

const won = (n: number) => `₩${Math.round(n).toLocaleString()}`

export default function Analytics() {
  const { data, isLoading, isError } = useAdminStats()

  // §178: 백엔드에 월별 매출/추이 집계 엔드포인트(/api/admin/analytics/monthly 등)가
  // 아직 없다. 가짜/랜덤 데이터를 고객에게 노출하지 않는다 — 실제 집계 API가
  // 생기기 전까지는 /api/admin/stats 의 실데이터만 표시하고, 추이 영역은 정직한 빈상태.

  const kpis = [
    {
      label: '총 회원',
      value: (data?.total_users ?? 0).toLocaleString(),
      sub: '누적 가입 회원',
      accent: 'from-cyan-500 to-blue-600',
      icon: '👥',
      color: 'text-white',
    },
    {
      label: '활성 회원',
      value: (data?.active_users ?? 0).toLocaleString(),
      sub: '활성 상태 회원',
      accent: 'from-emerald-500 to-green-600',
      icon: '✅',
      color: 'text-white',
    },
    {
      label: '총 주문',
      value: (data?.total_orders ?? 0).toLocaleString(),
      sub: '누적 체결/접수 건수',
      accent: 'from-violet-500 to-purple-600',
      icon: '🧾',
      color: 'text-white',
    },
    {
      label: '총 거래대금',
      value: won(data?.total_trade_volume ?? 0),
      sub: `운영 전략 ${(data?.total_strategies ?? 0).toLocaleString()}개`,
      accent: 'from-alpha-red to-red-700',
      icon: '💵',
      color: 'text-white',
    },
  ]

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="📉"
        title="접속 분석"
        subtitle="회원·주문·거래대금 현황 · /api/admin/stats 실시간 집계"
      />

      {isError && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 통계 요약을 불러오지 못했습니다 — 회원·주문 수치가 정확하지 않을 수 있습니다.
        </div>
      )}

      {/* ── KPI (실데이터) ── */}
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
            <p className={`text-2xl font-extrabold tabular-nums ${isLoading ? 'text-slate-600' : k.color}`}>
              {isLoading ? '…' : k.value}
            </p>
            <p className="text-xxs mt-1.5 text-slate-400 font-medium">{k.sub}</p>
          </div>
        ))}
      </div>

      {/* ── 월별 현황 (집계 API 대기 — 정직한 빈상태) ── */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-navy-700">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">📊 월별 추이</h3>
        </div>
        <EmptyState
          icon="📭"
          title="월별 추이 집계가 아직 없습니다"
          description="월별 매출·회원 추이 집계 API가 연동되면 이곳에 실데이터가 표시됩니다."
        />
      </div>
    </div>
  )
}
