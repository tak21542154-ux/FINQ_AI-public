import { useState } from 'react'
import { useMemberList } from '../hooks/useMembers'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

/**
 * ExpiryManage — 만료 관리 대시보드
 *
 * 그누보드 alpha_expiry_manager.php 가 cafe24 서버 의존성으로 오류 발생.
 * React 어드민에서 동일 기능을 자체 데이터(useMembers)로 구현.
 *
 * 단계: 만료/D-day/D-3/D-7/D-14/D-30/safe
 */

type Stage = 'expired' | 'dday' | 'd3' | 'd7' | 'd14' | 'd30' | 'safe'

const STAGE_META: Record<Stage, { label: string; tone: string; accent: string; days: [number, number] }> = {
  expired: { label: '이미 만료',      tone: '🔴', accent: 'from-rose-600 to-red-700',     days: [-9999, -1] },
  dday:    { label: 'D-day',         tone: '🚨', accent: 'from-rose-500 to-pink-600',    days: [0, 0] },
  d3:      { label: 'D-3',           tone: '⚠️', accent: 'from-orange-500 to-amber-600', days: [1, 3] },
  d7:      { label: 'D-7',           tone: '🟠', accent: 'from-amber-500 to-yellow-600', days: [4, 7] },
  d14:    { label: 'D-14',          tone: '🟡', accent: 'from-yellow-500 to-lime-600',  days: [8, 14] },
  d30:    { label: 'D-30',          tone: '🟢', accent: 'from-emerald-500 to-green-600', days: [15, 30] },
  safe:    { label: '안전 (30일+)',  tone: '✅', accent: 'from-blue-500 to-cyan-600',     days: [31, 9999] },
}

function daysUntil(endDate: string | null | undefined): number | null {
  if (!endDate) return null
  const end = new Date(endDate)
  const now = new Date()
  const diff = Math.floor((end.getTime() - now.getTime()) / 86400000)
  return diff
}

function classifyStage(days: number | null): Stage | null {
  if (days === null) return null
  if (days < 0) return 'expired'
  if (days === 0) return 'dday'
  if (days <= 3) return 'd3'
  if (days <= 7) return 'd7'
  if (days <= 14) return 'd14'
  if (days <= 30) return 'd30'
  return 'safe'
}

export default function ExpiryManage() {
  const [filter, setFilter] = useState<Stage | 'all_risk' | 'all'>('all_risk')
  const [page, setPage] = useState(1)

  // 모든 활성 회원 가져옴 (라이센스 정보 포함)
  const { data, isLoading, isError } = useMemberList(page, 50)

  const all = data?.items || []

  // 단계별 분류 + KPI
  const counts: Record<Stage, number> = {
    expired: 0, dday: 0, d3: 0, d7: 0, d14: 0, d30: 0, safe: 0,
  }
  const enriched = all.map((m) => {
    const days = daysUntil(m.license_end_date)
    const stage = classifyStage(days)
    if (stage) counts[stage]++
    return { ...m, days, stage }
  })

  // 필터 적용
  const filtered = enriched.filter((m) => {
    if (!m.stage) return false
    if (filter === 'all') return true
    if (filter === 'all_risk') return ['expired', 'dday', 'd3', 'd7'].includes(m.stage)
    return m.stage === filter
  })

  // 만료 임박 KPI 계산
  const totalRisk = counts.expired + counts.dday + counts.d3 + counts.d7
  const totalActive = enriched.filter((m) => m.license_status === 'active').length

  return (
    <div className="p-6 min-h-screen flex flex-col gap-4">
      {/* 헤더 */}
      <PageHeader
        icon="⏰"
        title="만료 관리"
        subtitle="만료 임박 + 갱신 유도 + 이탈 방지"
        actions={
          <div className="flex items-center gap-2 text-xxs bg-navy-800 border border-navy-700 rounded-lg px-3 py-1.5">
            <span className="text-slate-500">활성 회원</span>
            <span className="text-alpha-red-bright font-bold text-sm tabular-nums">{totalActive}</span>
            <span className="text-slate-700">/</span>
            <span className="text-slate-500">위험</span>
            <span className="text-loss font-bold text-sm tabular-nums">{totalRisk}</span>
          </div>
        }
      />

      {isError && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 만료 데이터를 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
        </div>
      )}

      {/* 단계별 KPI */}
      <div className="grid grid-cols-7 gap-3">
        {(Object.keys(STAGE_META) as Stage[]).map((stage) => {
          const meta = STAGE_META[stage]
          const count = counts[stage]
          const isActive = filter === stage
          return (
            <button
              key={stage}
              onClick={() => setFilter(stage)}
              className={`relative rounded-xl p-3 bg-gradient-to-br from-navy-800 to-navy-850 border transition-all overflow-hidden text-left ${
                isActive ? 'border-alpha-red shadow-glow-red scale-105' : 'border-navy-700 hover:border-navy-600'
              }`}
            >
              <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${meta.accent}`} />
              <div className="text-base mb-1">{meta.tone}</div>
              <div className="text-xxs text-slate-500 font-bold uppercase tracking-wider">{meta.label}</div>
              <div className="text-xl font-extrabold text-white tabular-nums mt-1">{count}</div>
            </button>
          )
        })}
      </div>

      {/* 필터 */}
      <div className="flex gap-2 flex-wrap">
        {[
          { id: 'all_risk' as const, label: '⚠️ 위험 (D-7 이내)' },
          { id: 'all' as const, label: '전체' },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              filter === f.id
                ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
                : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* 테이블 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : filtered.length === 0 ? (
          <EmptyState icon="✅" title="해당 단계의 회원이 없습니다" description="선택한 만료 단계에 해당하는 회원이 없습니다." />
        ) : (
          <div className="overflow-x-auto max-h-[64vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xxs text-slate-500 uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3 font-bold">회원</th>
                  <th className="px-4 py-3 font-bold">등급</th>
                  <th className="px-4 py-3 font-bold">만료일</th>
                  <th className="px-4 py-3 font-bold text-center">남은 일수</th>
                  <th className="px-4 py-3 font-bold">단계</th>
                  <th className="px-4 py-3 font-bold text-center">액션</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((m, idx) => {
                const meta = m.stage ? STAGE_META[m.stage] : null
                const days = m.days
                const dayBadge = days === null ? '—'
                  : days < 0 ? `만료 +${Math.abs(days)}일`
                  : days === 0 ? 'D-day'
                  : `D-${days}`
                const dayColor = days === null ? 'text-slate-500'
                  : days < 0 ? 'text-loss font-bold'
                  : days <= 3 ? 'text-loss font-bold'
                  : days <= 7 ? 'text-warn font-bold'
                  : days <= 30 ? 'text-amber-400'
                  : 'text-profit'

                return (
                  <tr key={m.id} className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${idx % 2 ? 'bg-navy-850/30' : ''}`}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-200">{m.username}</div>
                      <div className="text-xxs text-slate-500">{m.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xxs font-bold text-slate-300">{m.license_type || '—'}</td>
                    <td className="px-4 py-3 text-xxs font-mono text-slate-400 tabular-nums">{m.license_end_date?.slice(0, 10) || '—'}</td>
                    <td className={`px-4 py-3 text-center font-mono tabular-nums ${dayColor}`}>{dayBadge}</td>
                    <td className="px-4 py-3">
                      {meta ? (
                        <span className={`text-xxs font-bold px-2 py-0.5 rounded-full bg-gradient-to-r ${meta.accent} text-white`}>
                          {meta.tone} {meta.label}
                        </span>
                      ) : (
                        <span className="text-xxs text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex gap-1 justify-center">
                        <button
                          title="갱신 알림 발송"
                          className="text-xxs px-2 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/40 border border-blue-500/40 text-blue-300 transition"
                          onClick={() => alert('갱신 알림 기능 구현 예정 (백엔드 /api/admin/expiry/notify)')}
                        >
                          📨
                        </button>
                        <button
                          title="할인 쿠폰 발급"
                          className="text-xxs px-2 py-1 rounded-lg bg-warn/20 hover:bg-warn/40 border border-warn/40 text-warn transition"
                          onClick={() => alert('쿠폰 발급 기능 구현 예정')}
                        >
                          🎟️
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-xxs text-slate-600 text-center mt-2">
        💡 그누보드 alpha_expiry_manager.php 의 cafe24 의존성 오류 대안 — 본 React 페이지가 동일 기능 제공
      </p>
    </div>
  )
}
