import { useCallback, useEffect, useState } from 'react'
import api from '../lib/api'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

// ── SSOT 타입: GET /api/admin/ai-team (alpha-backend/app/api/routes/ai_team.py) ──
type AgentStatus = 'active' | 'planned' | 'blocked' | string

interface Agent {
  id: string
  character: string
  team: string
  unit: string
  role: string
  status: AgentStatus
  runtime: string
  triggers: string[]
  notes?: string
}

interface Cron {
  name: string
  schedule: string
  command?: string
  runtime: string
  status: AgentStatus
  fixRef?: string
}

interface Unit {
  name: string
  summary: string
  agentId?: string
}

interface AiTeamResponse {
  version: string | null
  summary: {
    total: number
    active: number
    planned: number
    blocked: number
    crons: number
    units: number
  }
  teams: Record<string, string[]>
  agents: Agent[]
  crons: Cron[]
  units: Unit[]
  error?: string | null
}

// 팀 표시 순서/라벨 (orchestrator → dev → ops → shared)
const TEAM_ORDER: { key: string; label: string; icon: string }[] = [
  { key: 'orchestrator', label: '오케스트레이터', icon: '🎛️' },
  { key: 'dev', label: '개발', icon: '🛠️' },
  { key: 'ops', label: '운영', icon: '⚙️' },
  { key: 'shared', label: '공용', icon: '🤝' },
]

// §178 정직: status 그대로 색·뱃지로 구분 (active 초록 · planned 회색 · blocked 빨강)
function statusStyle(status: AgentStatus): { badge: string; dot: string; label: string } {
  switch (status) {
    case 'active':
      return { badge: 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400', dot: 'bg-emerald-400', label: '가동' }
    case 'planned':
      return { badge: 'bg-slate-500/10 border-slate-500/40 text-slate-400', dot: 'bg-slate-400', label: '계획' }
    case 'blocked':
      return { badge: 'bg-red-500/10 border-red-500/40 text-red-400', dot: 'bg-red-400', label: '차단' }
    default:
      return { badge: 'bg-navy-700 border-navy-600 text-slate-400', dot: 'bg-slate-500', label: status }
  }
}

function StatusBadge({ status }: { status: AgentStatus }) {
  const s = statusStyle(status)
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-xxs font-bold ${s.badge}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  )
}

export default function AITeamPage() {
  const [data, setData] = useState<AiTeamResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.get<AiTeamResponse>('/api/admin/ai-team')
      setData(res)
    } catch (e: any) {
      setError(e?.message || 'AI팀 레지스트리를 불러오지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const summary = data?.summary

  // 요약 타일 (총/가동/계획/차단/크론/사업부)
  const tiles = summary
    ? [
        { label: '총 에이전트', value: summary.total, accent: 'from-indigo-500 to-blue-600', icon: '🛡️' },
        { label: '가동 (active)', value: summary.active, accent: 'from-emerald-500 to-green-600', icon: '🟢' },
        { label: '계획 (planned)', value: summary.planned, accent: 'from-slate-500 to-slate-600', icon: '⚪' },
        { label: '차단 (blocked)', value: summary.blocked, accent: 'from-red-500 to-red-700', icon: '🔴' },
        { label: '크론', value: summary.crons, accent: 'from-amber-500 to-orange-600', icon: '⏱️' },
        { label: '사업부', value: summary.units, accent: 'from-violet-500 to-purple-600', icon: '🏢' },
      ]
    : []

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🛡️"
        title="AI팀"
        subtitle="지큐그룹 AI팀 레지스트리(SSOT) — 홈페이지·프로그램 어드민 공통. §178 정직: status(가동/계획/차단) 그대로 표시."
        actions={
          <div className="flex items-center gap-2">
            {data?.version && (
              <span className="px-2.5 py-1 rounded-lg text-xxs font-bold bg-navy-800 border border-navy-700 text-slate-400">
                v{data.version}
              </span>
            )}
            <button
              onClick={load}
              disabled={loading}
              className="px-3.5 py-1.5 rounded-lg text-sm font-bold bg-navy-800 border border-navy-700 text-slate-300 hover:text-white hover:bg-navy-700 transition-all disabled:opacity-50"
            >
              {loading ? '불러오는 중…' : '↻ 새로고침'}
            </button>
          </div>
        }
      />

      {/* 레지스트리 자체 경고(파일 없음/파싱 오류 등) — 정직하게 노출 */}
      {data?.error && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 레지스트리 경고: {data.error}
        </div>
      )}

      {/* 네트워크/인증 오류 */}
      {error && !loading && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-red-500/10 border border-red-500/40 text-red-400">
          ⚠️ {error} — 백엔드 연결 및 관리자 권한을 확인해 주세요.
        </div>
      )}

      {loading && !data ? (
        <LoadingSpinner />
      ) : !data ? (
        <EmptyState icon="📭" title="표시할 데이터가 없습니다" description="AI팀 레지스트리 응답이 비어 있습니다." />
      ) : (
        <>
          {/* 요약 타일 */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4 mb-6">
            {tiles.map((t) => (
              <div
                key={t.label}
                className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 hover:-translate-y-0.5 transition-all shadow-card overflow-hidden"
              >
                <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${t.accent}`} />
                <div className="flex items-start justify-between mb-3">
                  <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase">{t.label}</p>
                  <span className="text-base leading-none">{t.icon}</span>
                </div>
                <p className="text-2xl font-extrabold text-white tabular-nums">{t.value.toLocaleString()}</p>
              </div>
            ))}
          </div>

          {/* 팀별 에이전트 카드 */}
          <div className="space-y-6 mb-6">
            {TEAM_ORDER.map((team) => {
              const members = data.agents.filter((a) => a.team === team.key)
              if (members.length === 0) return null
              return (
                <section key={team.key}>
                  <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                    <span>{team.icon}</span>
                    {team.label}
                    <span className="text-xxs text-slate-500 font-normal">({members.length})</span>
                  </h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {members.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5 hover:border-navy-600 transition-all"
                      >
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div className="min-w-0">
                            <h4 className="text-sm font-bold text-white leading-snug">{a.character}</h4>
                            <p className="text-xxs text-slate-500 mt-0.5">{a.unit}</p>
                          </div>
                          <StatusBadge status={a.status} />
                        </div>
                        <p className="text-sm text-slate-300 leading-relaxed mb-3">{a.role}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mb-3">
                          <span className="px-2 py-0.5 rounded-md text-xxs font-medium bg-navy-750 border border-navy-700 text-slate-400">
                            runtime · {a.runtime}
                          </span>
                          {a.triggers?.slice(0, 6).map((t) => (
                            <span
                              key={t}
                              className="px-2 py-0.5 rounded-md text-xxs bg-accent/10 border border-accent/25 text-accent-bright"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                        {a.notes && (
                          <p className="text-xxs text-slate-500 leading-relaxed border-t border-navy-700 pt-2 line-clamp-3">
                            {a.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )
            })}
            {data.agents.length === 0 && (
              <EmptyState icon="📭" title="등록된 에이전트가 없습니다" description="레지스트리에 agents 항목이 없습니다." />
            )}
          </div>

          {/* 크론 표 */}
          <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5 mb-6">
            <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">⏱️ 크론 ({data.crons.length})</h3>
            {data.crons.length === 0 ? (
              <EmptyState icon="📭" title="등록된 크론이 없습니다" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xxs text-slate-500 uppercase tracking-wider border-b border-navy-700">
                      <th className="text-left font-bold py-2 pr-4">이름</th>
                      <th className="text-left font-bold py-2 pr-4">스케줄</th>
                      <th className="text-left font-bold py-2 pr-4">런타임</th>
                      <th className="text-left font-bold py-2 pr-4">상태</th>
                      <th className="text-left font-bold py-2">수정 참조</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.crons.map((c) => (
                      <tr key={c.name} className="border-b border-navy-750 last:border-0 align-top">
                        <td className="py-2.5 pr-4 text-slate-200 font-medium">{c.name}</td>
                        <td className="py-2.5 pr-4 text-slate-400 font-mono text-xxs max-w-md">{c.schedule}</td>
                        <td className="py-2.5 pr-4 text-slate-400">{c.runtime}</td>
                        <td className="py-2.5 pr-4"><StatusBadge status={c.status} /></td>
                        <td className="py-2.5 text-slate-500 text-xxs">{c.fixRef || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 사업부 */}
          <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5">
            <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">🏢 사업부 ({data.units.length})</h3>
            {data.units.length === 0 ? (
              <EmptyState icon="📭" title="등록된 사업부가 없습니다" />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {data.units.map((u) => (
                  <div key={u.name} className="rounded-lg bg-navy-850 border border-navy-700 p-4">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h4 className="text-sm font-bold text-white">{u.name}</h4>
                      {u.agentId && (
                        <span className="text-xxs text-slate-500 font-mono">{u.agentId}</span>
                      )}
                    </div>
                    <p className="text-xxs text-slate-400 leading-relaxed">{u.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
