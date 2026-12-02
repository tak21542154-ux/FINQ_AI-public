import { useState } from 'react'
import { useMemberList, type MemberDetail } from '../hooks/useMembers'
import LicenseExtendModal from '../components/LicenseExtendModal'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

export default function LicenseManage() {
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState<'active' | 'expired' | 'all'>('active')

  // 계좌이체 입금을 확인한 뒤 여기서 바로 연장한다 — 예전엔 이 화면이 읽기 전용이라
  // curl 이나 가계부봇을 쓸 줄 알아야 고객 라이센스가 연장됐다.
  const [extendTarget, setExtendTarget] = useState<MemberDetail | null>(null)

  const { data, isLoading, isError } = useMemberList(page, 20)

  const allItems = data?.items || []
  const items = allItems.filter((m) => {
    if (filter === 'all') return true
    return filter === 'active' ? m.license_status === 'active' : m.license_status !== 'active'
  })

  // 상단 KPI
  const totalActive  = allItems.filter((m) => m.license_status === 'active').length
  const totalExpired = allItems.filter((m) => m.license_status !== 'active').length
  const totalAll     = allItems.length

  const filterCount = filter === 'active' ? totalActive : filter === 'expired' ? totalExpired : totalAll

  return (
    <div className="p-6 min-h-screen flex flex-col gap-4">
      {/* 헤더 */}
      <PageHeader
        icon="🔑"
        title="라이센스 관리"
        subtitle={<>활성 / 만료 / 전체 — 현재 페이지 <span className="text-alpha-red-bright font-bold tabular-nums">{filterCount}</span>건</>}
      />

      {isError && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 라이센스 데이터를 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
        </div>
      )}

      {/* KPI */}
      <div className="grid grid-cols-3 gap-4">
        <KPI label="활성 라이센스" value={totalActive} accent="from-emerald-500 to-green-600" icon="🟢" />
        <KPI label="만료/대기"      value={totalExpired} accent="from-rose-500 to-red-600"   icon="🔴" />
        <KPI label="전체"            value={totalAll}     accent="from-blue-500 to-cyan-600"  icon="🔑" />
      </div>

      {/* 필터 탭 */}
      <div className="flex gap-2">
        {(['active', 'expired', 'all'] as const).map((f) => {
          const labels = { active: '활성', expired: '만료', all: '전체' }
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                filter === f
                  ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
                  : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white hover:border-navy-600'
              }`}
            >
              {labels[f]}
            </button>
          )
        })}
      </div>

      {/* 테이블 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState icon="📭" title="해당 조건의 라이센스가 없습니다" description="다른 필터를 선택하거나 데이터를 확인해 주세요." />
        ) : (
          <div className="overflow-x-auto max-h-[68vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xxs text-slate-500 uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3 font-bold">회원</th>
                  <th className="px-4 py-3 font-bold">등급</th>
                  <th className="px-4 py-3 font-bold">상태</th>
                  <th className="px-4 py-3 font-bold">만료일</th>
                  <th className="px-4 py-3 font-bold">가입일</th>
                  <th className="px-4 py-3 font-bold text-right">연장</th>
                </tr>
              </thead>
              <tbody>
                {items.map((m, i) => (
                  <tr key={m.id} className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-200">{m.username}</div>
                      <div className="text-xxs text-slate-500">{m.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <LicenseBadge type={m.license_type} />
                    </td>
                    <td className="px-4 py-3">
                      {m.license_status === 'active' ? (
                        <span className="inline-flex items-center gap-1.5 text-xxs font-bold px-2 py-0.5 rounded-full bg-profit/15 text-profit border border-profit/30">
                          <span className="status-dot status-dot--online" /> 활성
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xxs font-bold px-2 py-0.5 rounded-full bg-loss/15 text-loss border border-loss/30">
                          <span className="status-dot status-dot--offline" /> {m.license_status || '만료'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xxs font-mono text-slate-400 tabular-nums">{m.license_end_date ? m.license_end_date.slice(0, 10) : '—'}</td>
                    <td className="px-4 py-3 text-xxs text-slate-500 tabular-nums">{new Date(m.created_at).toLocaleDateString('ko-KR')}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setExtendTarget(m)}
                        className="px-2.5 py-1 rounded-lg text-xxs font-bold bg-navy-750 border border-navy-600 text-slate-300 hover:text-white hover:border-alpha-red transition-all"
                      >
                        수기 연장
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 페이지네이션 */}
      {!isLoading && items.length > 0 && (data?.total_pages || 0) > 1 && (
        <div className="flex justify-center gap-1.5 mt-2">
          {Array.from({ length: Math.min(data?.total_pages || 1, 10) }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              onClick={() => setPage(p)}
              className={`w-8 h-8 rounded-lg text-xs font-bold transition-all ${
                p === page
                  ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
                  : 'text-slate-400 hover:bg-navy-700 hover:text-white'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      <LicenseExtendModal member={extendTarget} onClose={() => setExtendTarget(null)} />
    </div>
  )
}

function KPI({ label, value, accent, icon }: { label: string; value: number; accent: string; icon: string }) {
  return (
    <div className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 transition-all shadow-card overflow-hidden">
      <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${accent}`} />
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xxs text-slate-500 font-bold tracking-wider uppercase mb-2">{label}</div>
          <div className="text-2xl font-extrabold text-white tabular-nums">{value.toLocaleString()}</div>
        </div>
        <div className={`w-9 h-9 rounded-lg bg-gradient-to-br ${accent} flex items-center justify-center text-base shadow-lg`}>
          {icon}
        </div>
      </div>
    </div>
  )
}

function LicenseBadge({ type }: { type?: string | null }) {
  if (!type) return <span className="text-xxs text-slate-600">N/A</span>
  const lower = type.toLowerCase()
  let cls = 'bg-slate-600/20 text-slate-300 border-slate-600/40'
  if (lower.includes('gold'))     cls = 'bg-gradient-to-r from-amber-600/25 to-yellow-500/15 text-amber-400 border-amber-500/40'
  if (lower.includes('platinum')) cls = 'bg-gradient-to-r from-slate-400/25 to-slate-300/15 text-slate-200 border-slate-400/40'
  if (lower.includes('diamond'))  cls = 'bg-gradient-to-r from-violet-500/25 to-purple-500/15 text-purple-300 border-purple-500/40'
  return <span className={`text-xxs font-bold px-2 py-0.5 rounded-full border ${cls}`}>{type}</span>
}
