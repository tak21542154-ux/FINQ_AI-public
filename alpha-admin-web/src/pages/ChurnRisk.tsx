import { useEffect, useState } from 'react'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import api from '../lib/api'

interface AtRiskUser {
  user_id: number
  username: string
  full_name: string
  email: string
  stage: string
  stage_started_at: string | null
  total_paid: number
  total_orders: number
  last_trade_at: string | null
  churn_risk_score: number
  next_action: string | null
  next_action_at: string | null
}

interface FunnelData {
  total: number
  stages: Record<string, number>
  conversions: {
    lead_to_trial: number
    trial_to_paid: number
    loyal_rate: number
    churn_rate: number
  }
  ltv: {
    avg_paid_amount: number
    avg_churn_risk: number
  }
}

const STAGE_KR: Record<string, string> = {
  lead: '리드', consult: '상담', trial: '체험', paid: '결제',
  active: '활성', renew: '갱신', loyal: '로열', churned: '이탈',
}

const STAGE_COLOR: Record<string, string> = {
  lead: 'from-slate-500 to-slate-700',
  consult: 'from-blue-500 to-cyan-600',
  trial: 'from-amber-500 to-yellow-600',
  paid: 'from-emerald-500 to-green-600',
  active: 'from-cyan-500 to-blue-600',
  renew: 'from-orange-500 to-amber-600',
  loyal: 'from-violet-500 to-purple-600',
  churned: 'from-rose-500 to-red-700',
}

function riskColor(score: number) {
  if (score >= 80) return 'text-loss font-bold'
  if (score >= 60) return 'text-orange-400 font-bold'
  if (score >= 40) return 'text-warn'
  if (score >= 20) return 'text-amber-300'
  return 'text-profit'
}

export default function ChurnRisk() {
  const [funnel, setFunnel] = useState<FunnelData | null>(null)
  const [atRisk, setAtRisk] = useState<AtRiskUser[]>([])
  const [threshold, setThreshold] = useState(30)
  const [loading, setLoading] = useState(true)
  const [selectedUser, setSelectedUser] = useState<number | null>(null)

  useEffect(() => {
    Promise.all([
      api.get<FunnelData & { ok: boolean }>('/api/admin/lifecycle/funnel'),
      api.get<{ ok: boolean; items: AtRiskUser[] }>(`/api/admin/lifecycle/at-risk?threshold=${threshold}`),
    ])
      .then(([f, r]) => {
        setFunnel(f)
        setAtRisk(r.items || [])
      })
      .finally(() => setLoading(false))
  }, [threshold])

  if (loading && !funnel) return <LoadingSpinner />

  return (
    <div className="p-6 min-h-screen flex flex-col gap-4">
      <PageHeader
        icon="⚠️"
        title="이탈 위험 + 영업 Funnel"
        subtitle="고객 라이프사이클 단계별 KPI + 갱신 유도 대상"
      />

      {/* Funnel KPI */}
      {funnel && (
        <>
          <div className="grid grid-cols-4 gap-4">
            <KPICard label="전체 회원"   value={funnel.total}                                                  accent="from-blue-500 to-cyan-600"     icon="👥" />
            <KPICard label="결제 전환율"  value={`${funnel.conversions.trial_to_paid}%`}                       accent="from-emerald-500 to-green-600" icon="💰" />
            <KPICard label="이탈률"      value={`${funnel.conversions.churn_rate}%`}                          accent="from-rose-500 to-red-600"      icon="📉" />
            <KPICard label="평균 LTV"    value={`${funnel.ltv.avg_paid_amount.toFixed(1)}만`}                  accent="from-violet-500 to-purple-600" icon="💎" />
          </div>

          {/* Stage 막대 */}
          <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5">
            <h2 className="text-sm font-semibold text-slate-200 mb-3">📊 단계별 분포</h2>
            <div className="grid grid-cols-8 gap-2">
              {Object.entries(STAGE_KR).map(([stage, kr]) => {
                const count = funnel.stages[stage] || 0
                const pct = funnel.total > 0 ? (count / funnel.total) * 100 : 0
                return (
                  <div key={stage} className="text-center">
                    <div className="relative h-32 bg-navy-900 rounded-lg overflow-hidden flex items-end">
                      <div
                        className={`w-full bg-gradient-to-t ${STAGE_COLOR[stage]} transition-all`}
                        style={{ height: `${Math.max(pct, count > 0 ? 8 : 0)}%` }}
                      />
                    </div>
                    <div className="mt-1 text-xxs font-bold text-slate-400 uppercase">{kr}</div>
                    <div className="text-base font-extrabold text-white tabular-nums">{count}</div>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}

      {/* threshold + at-risk 테이블 */}
      <div className="flex items-center gap-3 mt-2">
        <span className="text-xs text-slate-500">위험 임계값</span>
        <div className="flex gap-1">
          {[20, 40, 60, 80].map((t) => (
            <button
              key={t}
              onClick={() => setThreshold(t)}
              className={`px-3 py-1.5 rounded-lg text-xxs font-bold transition-all ${
                threshold === t ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red' : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white'
              }`}
            >
              ≥ {t}
            </button>
          ))}
        </div>
        <span className="text-xxs text-slate-500 ml-auto">{atRisk.length}명 매칭</span>
      </div>

      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {atRisk.length === 0 ? (
          <EmptyState icon="✨" title={`위험도 ≥ ${threshold} 회원이 없습니다`} description="선택한 임계값 이상의 이탈 위험 회원이 없습니다." />
        ) : (
          <div className="overflow-x-auto max-h-[60vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xxs text-slate-500 uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3 font-bold">회원</th>
                  <th className="px-4 py-3 font-bold">단계</th>
                  <th className="px-4 py-3 font-bold text-right">위험도</th>
                  <th className="px-4 py-3 font-bold text-right">누적결제</th>
                  <th className="px-4 py-3 font-bold text-right">매매</th>
                  <th className="px-4 py-3 font-bold">최근 매매</th>
                  <th className="px-4 py-3 font-bold">다음 액션</th>
                </tr>
              </thead>
              <tbody>
                {atRisk.map((u, i) => (
                  <tr
                    key={u.user_id}
                    onClick={() => setSelectedUser(u.user_id)}
                    className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors cursor-pointer ${i % 2 ? 'bg-navy-850/30' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-200">{u.full_name || u.username}</div>
                      <div className="text-xxs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xxs font-bold px-2 py-0.5 rounded-full bg-gradient-to-r ${STAGE_COLOR[u.stage] || 'from-slate-500 to-slate-700'} text-white`}>
                        {STAGE_KR[u.stage] || u.stage}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-mono tabular-nums ${riskColor(u.churn_risk_score)}`}>{u.churn_risk_score}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-300 font-mono tabular-nums">{u.total_paid}만</td>
                    <td className="px-4 py-3 text-right text-slate-400 font-mono tabular-nums">{u.total_orders}건</td>
                    <td className="px-4 py-3 text-xxs text-slate-500 tabular-nums">{u.last_trade_at ? u.last_trade_at.slice(0, 10) : '—'}</td>
                    <td className="px-4 py-3 text-xxs">
                      {u.next_action ? (
                        <span className="font-mono text-alpha-red-bright">{u.next_action}</span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedUser && (
        <UserDetailModal userId={selectedUser} onClose={() => setSelectedUser(null)} />
      )}
    </div>
  )
}

function KPICard({ label, value, accent, icon }: { label: string; value: string | number; accent: string; icon: string }) {
  return (
    <div className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 transition-all shadow-card overflow-hidden">
      <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${accent}`} />
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xxs text-slate-500 font-bold tracking-wider uppercase mb-2">{label}</div>
          <div className="text-2xl font-extrabold text-white tabular-nums">{value}</div>
        </div>
        <div className={`w-9 h-9 rounded-lg bg-gradient-to-br ${accent} flex items-center justify-center text-base shadow-lg`}>{icon}</div>
      </div>
    </div>
  )
}

interface UserDetail {
  ok: boolean
  user: { id: number; username: string; full_name: string; email: string }
  lifecycle: {
    stage: string
    churn_risk_score: number
    total_paid: number
    total_orders: number
    next_action: string | null
  } | null
  touchpoints: Array<{ id: number; channel: string; direction: string; content: string; occurred_at: string; created_by: string }>
  orders: Array<{ id: number; code: string; type: string; qty: number; price: number; status: string; created_at: string }>
}

function UserDetailModal({ userId, onClose }: { userId: number; onClose: () => void }) {
  const [data, setData] = useState<UserDetail | null>(null)

  useEffect(() => {
    api.get<UserDetail>(`/api/admin/lifecycle/user/${userId}`).then(setData)
  }, [userId])

  if (!data) return null

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center" onClick={onClose}>
      <div className="bg-navy-900 border border-navy-700 rounded-2xl w-[90%] max-w-3xl max-h-[85vh] overflow-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-navy-900 border-b border-navy-700 p-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">{data.user.full_name || data.user.username}</h2>
            <p className="text-xxs text-slate-500">{data.user.email}</p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-200 text-xl">×</button>
        </div>

        <div className="p-5 space-y-5">
          {/* Lifecycle */}
          {data.lifecycle && (
            <div className="grid grid-cols-4 gap-3">
              <div className="bg-navy-800 rounded-lg p-3 border border-navy-700">
                <div className="text-xxs text-slate-500 mb-1">단계</div>
                <div className={`text-xs font-bold px-2 py-0.5 rounded-full inline-block bg-gradient-to-r ${STAGE_COLOR[data.lifecycle.stage] || 'from-slate-500 to-slate-700'} text-white`}>
                  {STAGE_KR[data.lifecycle.stage] || data.lifecycle.stage}
                </div>
              </div>
              <div className="bg-navy-800 rounded-lg p-3 border border-navy-700">
                <div className="text-xxs text-slate-500 mb-1">이탈 위험</div>
                <div className={`text-lg font-extrabold ${riskColor(data.lifecycle.churn_risk_score)}`}>
                  {data.lifecycle.churn_risk_score}
                </div>
              </div>
              <div className="bg-navy-800 rounded-lg p-3 border border-navy-700">
                <div className="text-xxs text-slate-500 mb-1">누적 결제</div>
                <div className="text-lg font-extrabold text-white">{data.lifecycle.total_paid}만</div>
              </div>
              <div className="bg-navy-800 rounded-lg p-3 border border-navy-700">
                <div className="text-xxs text-slate-500 mb-1">매매 횟수</div>
                <div className="text-lg font-extrabold text-white">{data.lifecycle.total_orders}건</div>
              </div>
            </div>
          )}

          {/* Touchpoints */}
          <div>
            <h3 className="text-sm font-semibold text-slate-200 mb-2">📨 접점 이력 ({data.touchpoints.length})</h3>
            <div className="space-y-2 max-h-60 overflow-auto">
              {data.touchpoints.length === 0 && <div className="text-xxs text-slate-600 p-2">접점 기록 없음</div>}
              {data.touchpoints.map((t) => (
                <div key={t.id} className="bg-navy-800 rounded-lg p-3 border border-navy-700">
                  <div className="flex items-center justify-between text-xxs text-slate-500 mb-1">
                    <span><b>{t.channel}</b> · {t.direction === 'in' ? '수신' : '발신'}</span>
                    <span>{t.occurred_at?.slice(0, 16)}</span>
                  </div>
                  <div className="text-xs text-slate-200 whitespace-pre-line">{t.content}</div>
                  <div className="text-xxs text-slate-600 mt-1">by {t.created_by}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Orders */}
          {data.orders.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-200 mb-2">📑 최근 매매 ({data.orders.length})</h3>
              <div className="space-y-1 max-h-40 overflow-auto">
                {data.orders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between bg-navy-800 rounded px-3 py-1.5 text-xxs">
                    <span className="text-slate-400">{o.created_at?.slice(0, 16)}</span>
                    <span className="text-slate-200">{o.code} · {o.type} · {o.qty}주</span>
                    <span className="text-slate-400 font-mono">{o.price.toLocaleString()}원</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
