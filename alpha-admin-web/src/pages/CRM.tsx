// 통합 CRM — 지표 · 영업 Funnel · 고객 테이블 · 고객360 · 자동화 룰 (한 페이지 탭)
// 컴플라이언스: '시스템트레이딩' 용어 사용, 수익보장/자동매매 표현 금지.
// 데이터는 API 응답만 표시(하드코딩 금지). 미응답 시 정직한 오류/빈 표시.

import { useEffect, useState } from 'react'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import {
  useCrmSummary,
  useCrmCustomers,
  useLifecycleFunnel,
  useCustomerDetail,
  useUpdateStage,
  useUpdateNotes,
  useAddTouchpoint,
  useCrmAutomations,
  useToggleAutomation,
  useCrmActivation,
  type CrmCustomer,
  type RiskLevel,
} from '../hooks/useCrm'

// ── 단계 taxonomy ─────────────────────────────────────────────────────────
// 파이프라인 순서(방문→리드→상담→체험→결제→활성→갱신→로열), 이탈은 별도.
const STAGE_ORDER = ['visitor', 'lead', 'consult', 'trial', 'paid', 'active', 'renew', 'loyal'] as const
const ALL_STAGES = [...STAGE_ORDER, 'churned'] as const

const STAGE_KR: Record<string, string> = {
  visitor: '방문', lead: '리드', consult: '상담', trial: '체험', paid: '결제',
  active: '활성', renew: '갱신', loyal: '로열', churned: '이탈',
}

const STAGE_COLOR: Record<string, string> = {
  visitor: 'from-slate-500 to-slate-700',
  lead: 'from-slate-500 to-slate-700',
  consult: 'from-blue-500 to-cyan-600',
  trial: 'from-amber-500 to-yellow-600',
  paid: 'from-emerald-500 to-green-600',
  active: 'from-cyan-500 to-blue-600',
  renew: 'from-orange-500 to-amber-600',
  loyal: 'from-violet-500 to-purple-600',
  churned: 'from-rose-500 to-red-700',
}

function stageBadge(stage: string) {
  return `text-xxs font-bold px-2 py-0.5 rounded-full bg-gradient-to-r ${STAGE_COLOR[stage] || 'from-slate-500 to-slate-700'} text-white`
}

// ── 위험도 ────────────────────────────────────────────────────────────────
const RISK_KR: Record<string, string> = { high: '높음', med: '보통', low: '낮음' }

function riskBadgeClass(level: string) {
  if (level === 'high') return 'bg-loss/15 text-loss border border-loss/30'
  if (level === 'med') return 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
  return 'bg-slate-600/20 text-slate-400 border border-slate-600/40'
}

function riskScoreColor(score: number) {
  if (score >= 80) return 'text-loss font-bold'
  if (score >= 60) return 'text-orange-400 font-bold'
  if (score >= 40) return 'text-warn'
  if (score >= 20) return 'text-amber-300'
  return 'text-profit'
}

function fmtDate(s: string | null | undefined) {
  return s ? s.slice(0, 10) : '—'
}
function fmtDateTime(s: string | null | undefined) {
  return s ? s.slice(0, 16).replace('T', ' ') : '—'
}

// 분(minute) → 사람이 읽기 쉬운 경과 표기. null 이면 표본 없음 → '—'(가짜 수치 금지).
function fmtMinutes(m: number | null | undefined) {
  if (m === null || m === undefined) return '—'
  if (m < 60) return `${Math.round(m)}분`
  if (m < 1440) return `${(m / 60).toFixed(1)}시간`
  return `${(m / 1440).toFixed(1)}일`
}

type Tab = 'overview' | 'customers' | 'automations'

export default function CRM() {
  const [tab, setTab] = useState<Tab>('overview')
  const [selectedUser, setSelectedUser] = useState<number | null>(null)

  return (
    <div className="p-6 min-h-screen flex flex-col gap-4">
      <PageHeader
        icon="🎛️"
        title="통합 CRM"
        subtitle="고객 라이프사이클 · 영업 Funnel · 고객360 · 여정 자동화 (핀큐AI)"
      />

      {/* 탭 */}
      <div className="flex gap-1.5">
        {([
          ['overview', '📊 지표 · Funnel'],
          ['customers', '👥 고객'],
          ['automations', '⚙️ 자동화 룰'],
        ] as [Tab, string][]).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === key
                ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
                : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <OverviewTab />}
      {tab === 'customers' && <CustomersTab onSelect={setSelectedUser} />}
      {tab === 'automations' && <AutomationsTab />}

      {selectedUser !== null && (
        <Customer360 userId={selectedUser} onClose={() => setSelectedUser(null)} />
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// 1) 지표 카드 + 2) 영업 Funnel 보드
// ══════════════════════════════════════════════════════════════════════════
function OverviewTab() {
  const { data: summary, isLoading, isError } = useCrmSummary()
  const { data: funnel } = useLifecycleFunnel()

  if (isLoading && !summary) return <LoadingSpinner />

  if (isError || !summary) {
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
        ⚠️ CRM 지표를 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
      </div>
    )
  }

  // 파이프라인 최대값(막대 정규화용)
  const maxStage = Math.max(1, ...STAGE_ORDER.map((s) => summary.by_stage?.[s] || 0))

  return (
    <div className="flex flex-col gap-4">
      {/* 상단 지표 카드 */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <KPICard label="총 고객" value={summary.total_customers.toLocaleString()} accent="from-blue-500 to-cyan-600" icon="👥" />
        <KPICard label="전환율 (체험→결제)" value={`${summary.conversion_rate}%`} accent="from-emerald-500 to-green-600" icon="💰" />
        <KPICard label="이탈률" value={`${summary.churn_rate}%`} accent="from-rose-500 to-red-600" icon="📉" />
        <KPICard label="이탈위험 고객" value={summary.at_risk_count.toLocaleString()} accent="from-orange-500 to-amber-600" icon="⚠️" />
        <KPICard label="누적 매출 (결제원장)" value={`${Math.round((summary.revenue_krw ?? 0) / 10000).toLocaleString()}만`} accent="from-violet-500 to-purple-600" icon="💎" />
        <KPICard label="최근 7일 활성" value={summary.active_last_7d.toLocaleString()} accent="from-cyan-500 to-blue-600" icon="🔥" />
      </div>

      {/* 영업 Funnel 보드 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-slate-200">📊 영업 파이프라인 (단계별 고객 수)</h2>
          <span className="text-xxs text-slate-500">평균 이탈위험 {summary.avg_churn_risk}</span>
        </div>
        <div className="grid grid-cols-4 md:grid-cols-8 gap-2">
          {STAGE_ORDER.map((stage) => {
            const count = summary.by_stage?.[stage] || 0
            const pct = (count / maxStage) * 100
            return (
              <div key={stage} className="text-center">
                <div className="relative h-28 bg-navy-900 rounded-lg overflow-hidden flex items-end">
                  <div
                    className={`w-full bg-gradient-to-t ${STAGE_COLOR[stage]} transition-all`}
                    style={{ height: `${Math.max(pct, count > 0 ? 8 : 0)}%` }}
                  />
                </div>
                <div className="mt-1 text-xxs font-bold text-slate-400">{STAGE_KR[stage]}</div>
                <div className="text-base font-extrabold text-white tabular-nums">{count.toLocaleString()}</div>
              </div>
            )
          })}
        </div>

        {/* 이탈 + 전환율 요약 */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mt-4">
          <MiniStat label="이탈 (churned)" value={summary.churned_count.toLocaleString()} tone="loss" />
          {funnel && (
            <>
              <MiniStat label="리드→체험" value={`${funnel.conversions.lead_to_trial}%`} tone="slate" />
              <MiniStat label="체험→결제" value={`${funnel.conversions.trial_to_paid}%`} tone="profit" />
              <MiniStat label="로열 전환" value={`${funnel.conversions.loyal_rate}%`} tone="slate" />
              <MiniStat label="이탈률(funnel)" value={`${funnel.conversions.churn_rate}%`} tone="loss" />
            </>
          )}
        </div>
      </div>

      {/* 온보딩 활성화 보드 (B3) */}
      <ActivationBoard />
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// 1-b) 온보딩 활성화 보드 — 가입→전략→모의체결→실계좌 퍼널 + 중앙값 + 최근 가입 활성화
// ══════════════════════════════════════════════════════════════════════════
function ActivationDots({ strat, exec }: { strat: boolean; exec: boolean }) {
  const dot = (on: boolean, title: string) => (
    <span title={title} className={`inline-block w-2 h-2 rounded-full ${on ? 'bg-profit' : 'bg-navy-600'}`} />
  )
  return (
    <span className="inline-flex items-center gap-1" aria-label="온보딩 진행: 가입 / 첫 전략 / 첫 체결">
      {dot(true, '가입')}
      {dot(strat, '첫 전략')}
      {dot(exec, '첫 체결')}
    </span>
  )
}

function ActivationBoard() {
  const { data, isLoading, isError } = useCrmActivation()

  if (isLoading && !data) {
    return (
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5">
        <LoadingSpinner />
      </div>
    )
  }

  if (isError || !data) {
    return (
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5">
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 활성화 지표를 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
        </div>
      </div>
    )
  }

  const f = data.activation_funnel
  const steps = [
    { key: 'signed_up', label: '가입', count: f.signed_up, color: 'from-slate-500 to-slate-700' },
    { key: 'strategy_created', label: '전략 생성', count: f.strategy_created, color: 'from-blue-500 to-cyan-600' },
    { key: 'mock_executed', label: '모의 체결', count: f.mock_executed, color: 'from-amber-500 to-yellow-600' },
    { key: 'real_linked', label: '실계좌 연동', count: f.real_linked, color: 'from-emerald-500 to-green-600' },
  ]
  const maxCount = Math.max(1, ...steps.map((s) => s.count))
  const conv = (cur: number, prev: number) => (prev > 0 ? Math.round((cur / prev) * 1000) / 10 : 0)

  return (
    <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-200">🚀 온보딩 활성화 퍼널 (가입 → 첫 매매)</h2>
        <span className="text-xxs text-slate-500">시스템 트레이딩 온보딩 진행</span>
      </div>

      {/* 퍼널 바 */}
      <div className="grid grid-cols-4 gap-2">
        {steps.map((s, i) => {
          const pct = (s.count / maxCount) * 100
          const prev = i === 0 ? s.count : steps[i - 1].count
          return (
            <div key={s.key} className="text-center">
              <div className="relative h-28 bg-navy-900 rounded-lg overflow-hidden flex items-end">
                <div
                  className={`w-full bg-gradient-to-t ${s.color} transition-all`}
                  style={{ height: `${Math.max(pct, s.count > 0 ? 8 : 0)}%` }}
                />
              </div>
              <div className="mt-1 text-xxs font-bold text-slate-400">{s.label}</div>
              <div className="text-base font-extrabold text-white tabular-nums">{s.count.toLocaleString()}</div>
              {i > 0 && <div className="text-xxs text-slate-500 tabular-nums">전환 {conv(s.count, prev)}%</div>}
            </div>
          )
        })}
      </div>

      {/* 첫 전략/첫 체결까지 중앙값 */}
      <div className="grid grid-cols-2 gap-2 mt-4">
        <MiniStat label="첫 전략까지 (중앙값)" value={fmtMinutes(data.median_minutes_to_first_strategy)} tone="slate" />
        <MiniStat label="첫 체결까지 (중앙값)" value={fmtMinutes(data.median_minutes_to_first_execution)} tone="profit" />
      </div>

      {/* 최근 가입 회원 활성화 테이블 */}
      <div className="mt-4">
        <h3 className="text-xs font-semibold text-slate-200 mb-2">🆕 최근 가입 회원 활성화 ({data.recent.length})</h3>
        {data.recent.length === 0 ? (
          <div className="text-xxs text-slate-600 p-2">최근 가입 회원이 없습니다.</div>
        ) : (
          <div className="rounded-lg bg-navy-850 border border-navy-700 overflow-hidden">
            <div className="overflow-x-auto max-h-[42vh]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="text-left text-xxs text-slate-500 uppercase tracking-wider bg-navy-850">
                    <th className="px-3 py-2 font-bold">회원</th>
                    <th className="px-3 py-2 font-bold">단계</th>
                    <th className="px-3 py-2 font-bold">가입</th>
                    <th className="px-3 py-2 font-bold">첫 전략</th>
                    <th className="px-3 py-2 font-bold">첫 체결</th>
                    <th className="px-3 py-2 font-bold text-right">진행</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent.map((u, i) => {
                    const hasStrat = !!u.first_strategy_at
                    const hasExec = !!u.first_execution_at
                    return (
                      <tr key={u.user_id} className={`border-t border-navy-700/60 ${i % 2 ? 'bg-navy-850/30' : ''}`}>
                        <td className="px-3 py-2 text-slate-200">{u.name || `#${u.user_id}`}</td>
                        <td className="px-3 py-2">
                          {u.stage ? (
                            <span className={stageBadge(u.stage)}>{STAGE_KR[u.stage] || u.stage}</span>
                          ) : (
                            <span className="text-xxs text-slate-600">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-xxs text-slate-500 tabular-nums">{fmtDate(u.signed_up_at)}</td>
                        <td className="px-3 py-2 text-xxs tabular-nums">
                          <span className={hasStrat ? 'text-slate-300' : 'text-slate-600'}>{fmtDate(u.first_strategy_at)}</span>
                        </td>
                        <td className="px-3 py-2 text-xxs tabular-nums">
                          <span className={hasExec ? 'text-slate-300' : 'text-slate-600'}>{fmtDate(u.first_execution_at)}</span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <ActivationDots strat={hasStrat} exec={hasExec} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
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

function MiniStat({ label, value, tone }: { label: string; value: string; tone: 'loss' | 'profit' | 'slate' }) {
  const color = tone === 'loss' ? 'text-loss' : tone === 'profit' ? 'text-profit' : 'text-slate-200'
  return (
    <div className="bg-navy-900 rounded-lg p-3 border border-navy-700 text-center">
      <div className="text-xxs text-slate-500 mb-1">{label}</div>
      <div className={`text-lg font-extrabold tabular-nums ${color}`}>{value}</div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// 3) 고객 테이블 (필터 + 검색 + 페이지네이션)
// ══════════════════════════════════════════════════════════════════════════
function CustomersTab({ onSelect }: { onSelect: (id: number) => void }) {
  const [stage, setStage] = useState('')
  const [risk, setRisk] = useState<RiskLevel | ''>('')
  const [plan, setPlan] = useState('')
  const [q, setQ] = useState('')
  const [qInput, setQInput] = useState('')
  const [page, setPage] = useState(1)

  const { data, isLoading, isError } = useCrmCustomers({ stage, risk, plan, q, page, page_size: 20 })

  const items = data?.items || []
  const totalPages = data?.total_pages || 1
  const totalCount = data?.total ?? items.length

  const resetPage = () => setPage(1)
  const applySearch = () => { setQ(qInput); resetPage() }

  return (
    <div className="flex flex-col gap-4">
      {/* 필터 바 */}
      <div className="flex flex-wrap gap-2 items-center bg-navy-800 border border-navy-700 rounded-xl p-3">
        <select
          value={stage}
          onChange={(e) => { setStage(e.target.value); resetPage() }}
          className="bg-navy-900 border border-navy-700 rounded-lg text-xs text-slate-200 px-2.5 py-1.5 outline-none focus:border-alpha-red/50"
        >
          <option value="">전체 단계</option>
          {ALL_STAGES.map((s) => (
            <option key={s} value={s}>{STAGE_KR[s]}</option>
          ))}
        </select>

        <select
          value={risk}
          onChange={(e) => { setRisk(e.target.value as RiskLevel | ''); resetPage() }}
          className="bg-navy-900 border border-navy-700 rounded-lg text-xs text-slate-200 px-2.5 py-1.5 outline-none focus:border-alpha-red/50"
        >
          <option value="">전체 위험도</option>
          <option value="high">위험 높음</option>
          <option value="med">위험 보통</option>
          <option value="low">위험 낮음</option>
        </select>

        <input
          value={plan}
          onChange={(e) => { setPlan(e.target.value); resetPage() }}
          placeholder="플랜"
          className="w-28 bg-navy-900 border border-navy-700 rounded-lg text-xs text-slate-200 px-2.5 py-1.5 outline-none focus:border-alpha-red/50 placeholder-slate-600"
        />

        <div className="flex-1 flex gap-2 items-center min-w-[200px]">
          <span className="text-slate-500 px-1">🔍</span>
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && applySearch()}
            placeholder="아이디 / 이름 / 이메일 검색"
            className="flex-1 bg-transparent border-0 outline-none text-sm text-white placeholder-slate-600 focus:ring-0"
          />
          <button
            onClick={applySearch}
            className="px-4 py-1.5 bg-gradient-to-r from-alpha-red to-red-700 hover:shadow-glow-red text-white text-xs font-bold rounded-lg transition-all"
          >
            검색
          </button>
        </div>
      </div>

      {isError && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 고객 목록을 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
        </div>
      )}

      <div className="text-xxs text-slate-500">
        전체 <span className="text-alpha-red-bright font-bold tabular-nums">{totalCount.toLocaleString()}</span>명
      </div>

      {/* 테이블 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState
            icon={q || stage || risk || plan ? '🔍' : '📭'}
            title={q || stage || risk || plan ? '조건에 맞는 고객이 없습니다' : '표시할 고객이 없습니다'}
            description={q || stage || risk || plan ? '필터·검색어를 바꿔 다시 시도해 주세요.' : '아직 등록된 고객이 없습니다.'}
          />
        ) : (
          <div className="overflow-x-auto max-h-[62vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xxs text-slate-500 uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3 font-bold">고객</th>
                  <th className="px-4 py-3 font-bold">단계</th>
                  <th className="px-4 py-3 font-bold">위험도</th>
                  <th className="px-4 py-3 font-bold">플랜</th>
                  <th className="px-4 py-3 font-bold text-right">누적결제</th>
                  <th className="px-4 py-3 font-bold text-right">주문</th>
                  <th className="px-4 py-3 font-bold">최근 로그인</th>
                  <th className="px-4 py-3 font-bold">만료일</th>
                </tr>
              </thead>
              <tbody>
                {items.map((c: CrmCustomer, i) => (
                  <tr
                    key={c.user_id}
                    onClick={() => onSelect(c.user_id)}
                    className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors cursor-pointer ${i % 2 ? 'bg-navy-850/30' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-200">{c.full_name || c.username}</div>
                      <div className="text-xxs text-slate-500">{c.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={stageBadge(c.stage)}>{STAGE_KR[c.stage] || c.stage}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1.5 text-xxs font-bold px-2 py-0.5 rounded-full ${riskBadgeClass(c.risk_level)}`}>
                        {RISK_KR[c.risk_level] || c.risk_level}
                        <span className={`font-mono tabular-nums ${riskScoreColor(c.churn_risk_score)}`}>{c.churn_risk_score}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xxs text-slate-400">{c.plan || '—'}</td>
                    <td className="px-4 py-3 text-right text-slate-300 font-mono tabular-nums">{c.total_paid.toLocaleString()}만</td>
                    <td className="px-4 py-3 text-right text-slate-400 font-mono tabular-nums">{c.total_orders.toLocaleString()}건</td>
                    <td className="px-4 py-3 text-xxs text-slate-500 tabular-nums">{fmtDate(c.last_login_at)}</td>
                    <td className="px-4 py-3 text-xxs text-slate-500 tabular-nums">{fmtDate(c.license_expires_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 페이지네이션 */}
      {!isLoading && items.length > 0 && totalPages > 1 && (
        <div className="flex justify-center gap-1.5 mt-2">
          {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => i + 1).map((p) => (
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
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// 4) 고객 360 상세 (드로어)
// ══════════════════════════════════════════════════════════════════════════
const CHANNELS: [string, string][] = [
  ['telegram', '텔레그램'], ['sms', 'SMS'], ['email', '이메일'],
  ['call', '전화'], ['kakao', '카카오'], ['manual', '기타/메모'],
]

function Customer360({ userId, onClose }: { userId: number; onClose: () => void }) {
  const { data, isLoading, isError } = useCustomerDetail(userId)
  const updateStage = useUpdateStage()
  const updateNotes = useUpdateNotes()
  const addTouchpoint = useAddTouchpoint()

  const [stageVal, setStageVal] = useState('')
  const [notes, setNotes] = useState('')
  const [tpChannel, setTpChannel] = useState('telegram')
  const [tpDirection, setTpDirection] = useState('out')
  const [tpContent, setTpContent] = useState('')

  const lc = data?.lifecycle || null

  // 상세 로드/갱신 시 편집 필드 동기화
  useEffect(() => {
    if (lc) {
      setStageVal(lc.stage)
      setNotes(lc.notes || '')
    }
  }, [lc?.stage, lc?.notes])

  const saveStage = () => {
    if (!stageVal || stageVal === lc?.stage) return
    updateStage.mutate({ id: userId, stage: stageVal })
  }
  const saveNotes = () => {
    updateNotes.mutate({ id: userId, notes })
  }
  const submitTouchpoint = () => {
    if (!tpContent.trim()) return
    addTouchpoint.mutate(
      { id: userId, channel: tpChannel, direction: tpDirection, content: tpContent.trim() },
      { onSuccess: () => setTpContent('') },
    )
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex justify-end" onClick={onClose}>
      <div
        className="bg-navy-900 border-l border-navy-700 w-full max-w-lg h-full overflow-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="sticky top-0 bg-navy-900 border-b border-navy-700 p-5 flex items-center justify-between z-10">
          <div>
            <h2 className="text-lg font-bold text-white">
              {data?.user?.full_name || data?.user?.username || `#${userId}`}
            </h2>
            <p className="text-xxs text-slate-500">{data?.user?.email || ''}</p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-200 text-xl">×</button>
        </div>

        {isLoading && <LoadingSpinner />}

        {isError && (
          <div className="m-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
            ⚠️ 고객 상세를 불러오지 못했습니다.
          </div>
        )}

        {data && data.ok === false && (
          <div className="m-5 text-sm text-slate-400">고객 정보를 찾을 수 없습니다.</div>
        )}

        {data && data.ok !== false && (
          <div className="p-5 space-y-5">
            {/* Lifecycle 요약 */}
            {lc ? (
              <div className="grid grid-cols-2 gap-3">
                <InfoBox label="단계">
                  <span className={`inline-block ${stageBadge(lc.stage)}`}>{STAGE_KR[lc.stage] || lc.stage}</span>
                </InfoBox>
                <InfoBox label="이탈 위험">
                  <span className={`text-lg font-extrabold ${riskScoreColor(lc.churn_risk_score)}`}>{lc.churn_risk_score}</span>
                </InfoBox>
                <InfoBox label="누적 결제">
                  <span className="text-lg font-extrabold text-white tabular-nums">{lc.total_paid.toLocaleString()}만</span>
                </InfoBox>
                <InfoBox label="주문 / 마지막 로그인">
                  <span className="text-sm text-slate-200 tabular-nums">{lc.total_orders.toLocaleString()}건 · {fmtDate(lc.last_login_at)}</span>
                </InfoBox>
              </div>
            ) : (
              <div className="text-xxs text-slate-500 bg-navy-800 rounded-lg p-3 border border-navy-700">
                라이프사이클 데이터가 아직 없습니다.
              </div>
            )}

            {/* 단계 수동 이동 */}
            <div className="bg-navy-800 rounded-xl p-4 border border-navy-700">
              <h3 className="text-xs font-semibold text-slate-200 mb-2">🔀 단계 수동 이동</h3>
              <div className="flex items-center gap-2">
                <select
                  value={stageVal}
                  onChange={(e) => setStageVal(e.target.value)}
                  className="flex-1 bg-navy-900 border border-navy-700 rounded-lg text-sm text-slate-200 px-3 py-2 outline-none focus:border-alpha-red/50"
                >
                  {ALL_STAGES.map((s) => (
                    <option key={s} value={s}>{STAGE_KR[s]}</option>
                  ))}
                </select>
                <button
                  onClick={saveStage}
                  disabled={updateStage.isPending || !stageVal || stageVal === lc?.stage}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-alpha-red to-red-700 text-white hover:shadow-glow-red transition-all disabled:opacity-40"
                >
                  {updateStage.isPending ? '저장 중…' : '이동'}
                </button>
              </div>
              {updateStage.isError && <p className="text-xxs text-loss mt-1.5">단계 변경 실패: {(updateStage.error as Error)?.message}</p>}
              {updateStage.isSuccess && <p className="text-xxs text-profit mt-1.5">✓ 단계가 변경되었습니다.</p>}
            </div>

            {/* 노트 편집 */}
            <div className="bg-navy-800 rounded-xl p-4 border border-navy-700">
              <h3 className="text-xs font-semibold text-slate-200 mb-2">📝 상담 노트</h3>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="고객 상담 메모를 입력하세요"
                className="w-full bg-navy-900 border border-navy-700 rounded-lg text-sm text-slate-200 px-3 py-2 outline-none focus:border-alpha-red/50 placeholder-slate-600 resize-y"
              />
              <div className="flex items-center justify-between mt-2">
                {updateNotes.isSuccess ? (
                  <span className="text-xxs text-profit">✓ 저장됨</span>
                ) : updateNotes.isError ? (
                  <span className="text-xxs text-loss">저장 실패: {(updateNotes.error as Error)?.message}</span>
                ) : <span />}
                <button
                  onClick={saveNotes}
                  disabled={updateNotes.isPending}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-navy-700 hover:bg-navy-600 text-slate-200 border border-navy-600 transition-all disabled:opacity-40"
                >
                  {updateNotes.isPending ? '저장 중…' : '노트 저장'}
                </button>
              </div>
            </div>

            {/* 접점 수동 기록 */}
            <div className="bg-navy-800 rounded-xl p-4 border border-navy-700">
              <h3 className="text-xs font-semibold text-slate-200 mb-2">➕ 접점 기록</h3>
              <div className="flex gap-2 mb-2">
                <select
                  value={tpChannel}
                  onChange={(e) => setTpChannel(e.target.value)}
                  className="flex-1 bg-navy-900 border border-navy-700 rounded-lg text-xs text-slate-200 px-2.5 py-1.5 outline-none focus:border-alpha-red/50"
                >
                  {CHANNELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <select
                  value={tpDirection}
                  onChange={(e) => setTpDirection(e.target.value)}
                  className="bg-navy-900 border border-navy-700 rounded-lg text-xs text-slate-200 px-2.5 py-1.5 outline-none focus:border-alpha-red/50"
                >
                  <option value="out">발신</option>
                  <option value="in">수신</option>
                </select>
              </div>
              <textarea
                value={tpContent}
                onChange={(e) => setTpContent(e.target.value)}
                rows={2}
                placeholder="접점 내용 (예: 갱신 안내 발송)"
                className="w-full bg-navy-900 border border-navy-700 rounded-lg text-sm text-slate-200 px-3 py-2 outline-none focus:border-alpha-red/50 placeholder-slate-600 resize-y"
              />
              <div className="flex items-center justify-between mt-2">
                {addTouchpoint.isError && <span className="text-xxs text-loss">기록 실패: {(addTouchpoint.error as Error)?.message}</span>}
                <button
                  onClick={submitTouchpoint}
                  disabled={addTouchpoint.isPending || !tpContent.trim()}
                  className="ml-auto px-4 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-alpha-red to-red-700 text-white hover:shadow-glow-red transition-all disabled:opacity-40"
                >
                  {addTouchpoint.isPending ? '기록 중…' : '접점 기록'}
                </button>
              </div>
            </div>

            {/* 접점 타임라인 */}
            <div>
              <h3 className="text-sm font-semibold text-slate-200 mb-2">📨 접점 타임라인 ({data.touchpoints.length})</h3>
              <div className="space-y-2">
                {data.touchpoints.length === 0 && <div className="text-xxs text-slate-600 p-2">접점 기록이 없습니다.</div>}
                {data.touchpoints.map((t) => (
                  <div key={t.id} className="bg-navy-800 rounded-lg p-3 border border-navy-700">
                    <div className="flex items-center justify-between text-xxs text-slate-500 mb-1">
                      <span><b className="text-slate-300">{t.channel}</b> · {t.direction === 'in' ? '수신' : '발신'}</span>
                      <span className="tabular-nums">{fmtDateTime(t.occurred_at)}</span>
                    </div>
                    <div className="text-xs text-slate-200 whitespace-pre-line">{t.content}</div>
                    {t.created_by && <div className="text-xxs text-slate-600 mt-1">by {t.created_by}</div>}
                  </div>
                ))}
              </div>
            </div>

            {/* 최근 매매(시스템트레이딩) */}
            {data.orders.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-slate-200 mb-2">📑 최근 주문 ({data.orders.length})</h3>
                <div className="space-y-1">
                  {data.orders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between bg-navy-800 rounded px-3 py-1.5 text-xxs border border-navy-700">
                      <span className="text-slate-500 tabular-nums">{fmtDateTime(o.created_at)}</span>
                      <span className="text-slate-200">{o.code} · {o.type} · {o.qty}주</span>
                      <span className="text-slate-400 font-mono tabular-nums">{o.price.toLocaleString()}원</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function InfoBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-navy-800 rounded-lg p-3 border border-navy-700">
      <div className="text-xxs text-slate-500 mb-1">{label}</div>
      {children}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════
// 5) 자동화 룰 패널
// ══════════════════════════════════════════════════════════════════════════
function AutomationsTab() {
  const { data, isLoading, isError } = useCrmAutomations()
  const toggle = useToggleAutomation()

  if (isLoading) return <LoadingSpinner />

  if (isError) {
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
        ⚠️ 자동화 룰을 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
      </div>
    )
  }

  const rules = data || []

  if (rules.length === 0) {
    return <EmptyState icon="⚙️" title="등록된 자동화 룰이 없습니다" description="고객 여정 자동화 룰이 설정되면 여기에 표시됩니다." />
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xxs text-slate-500">
        단계 진입 시점 기준으로 안내 메시지를 자동 발송합니다. (수익보장·투자권유 아님 — 여정 알림용)
      </p>
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xxs text-slate-500 uppercase tracking-wider bg-navy-850">
                <th className="px-4 py-3 font-bold">룰</th>
                <th className="px-4 py-3 font-bold">트리거 단계</th>
                <th className="px-4 py-3 font-bold">채널</th>
                <th className="px-4 py-3 font-bold">오프셋</th>
                <th className="px-4 py-3 font-bold">템플릿</th>
                <th className="px-4 py-3 font-bold text-right">활성</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r, i) => (
                <tr key={r.id} className={`border-t border-navy-700/60 ${i % 2 ? 'bg-navy-850/30' : ''}`}>
                  <td className="px-4 py-3 font-medium text-slate-200 font-mono text-xxs">{r.action_key}</td>
                  <td className="px-4 py-3">
                    <span className={stageBadge(r.trigger_stage)}>{STAGE_KR[r.trigger_stage] || r.trigger_stage}</span>
                  </td>
                  <td className="px-4 py-3 text-xxs text-slate-300">{r.channel}</td>
                  <td className="px-4 py-3 text-xxs text-slate-400 tabular-nums">
                    {r.trigger_offset_hours >= 0 ? '+' : ''}{r.trigger_offset_hours}시간
                  </td>
                  <td className="px-4 py-3 text-xxs text-slate-400 max-w-xs truncate" title={r.template}>{r.template}</td>
                  <td className="px-4 py-3 text-right">
                    <ToggleSwitch
                      checked={r.is_active}
                      disabled={toggle.isPending}
                      onChange={(next) => toggle.mutate({ id: r.id, is_active: next })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {toggle.isError && <p className="text-xxs text-loss">토글 실패: {(toggle.error as Error)?.message}</p>}
    </div>
  )
}

function ToggleSwitch({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-40 ${
        checked ? 'bg-gradient-to-r from-alpha-red to-red-700' : 'bg-navy-600'
      }`}
    >
      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${checked ? 'translate-x-[18px]' : 'translate-x-[3px]'}`} />
    </button>
  )
}
