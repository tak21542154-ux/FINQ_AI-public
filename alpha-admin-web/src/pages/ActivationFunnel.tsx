// v11 활성화 funnel (2026-05-19)
//
// 신규 사용자의 가입 → 첫 실거래까지 5단계 funnel 시각화.
// 데이터 소스: GET /api/admin/onboarding/funnel + /time-to-trade

import { useEffect, useState } from 'react'
import { LoadingSpinner } from '../components/QueryWrapper'
import api from '../lib/api'

interface FunnelStage {
  key: string
  label: string
  users: number
  conv_from_prev: number
}

interface FunnelData {
  days: number
  total_signups: number
  stages: FunnelStage[]
}

interface TimeToTradeData {
  days: number
  users_reached: number
  avg_hours: number | null
  median_hours: number | null
}

const STAGE_COLORS: Record<string, string> = {
  signup: 'from-slate-500 to-slate-700',
  broker_added: 'from-blue-500 to-cyan-600',
  paper_run: 'from-amber-500 to-yellow-600',
  ai_used: 'from-violet-500 to-purple-600',
  real_run: 'from-emerald-500 to-green-600',
}

const STAGE_ICONS: Record<string, string> = {
  signup: '👤',
  broker_added: '🔌',
  paper_run: '📊',
  ai_used: '🤖',
  real_run: '💰',
}

export default function ActivationFunnel() {
  const [funnel, setFunnel] = useState<FunnelData | null>(null)
  const [ttt, setTtt] = useState<TimeToTradeData | null>(null)
  const [days, setDays] = useState(30)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    Promise.all([
      api.get<FunnelData>(`/api/admin/onboarding/funnel?days=${days}`),
      api.get<TimeToTradeData>(`/api/admin/onboarding/time-to-trade?days=${days}`),
    ])
      .then(([f, t]) => {
        setFunnel(f)
        setTtt(t)
      })
      .finally(() => setLoading(false))
  }, [days])

  if (loading && !funnel) return <LoadingSpinner />
  if (!funnel) return <div className="p-4 text-textMuted">데이터를 불러올 수 없습니다.</div>

  const maxUsers = Math.max(...funnel.stages.map((s) => s.users), 1)

  return (
    <div className="p-4 space-y-4">
      {/* 헤더 + 필터 */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-textPrimary">🚀 활성화 Funnel (v11)</h1>
          <p className="text-sm text-textMuted mt-1">
            신규 가입 → 증권사 연결 → 모의투자 → AI 사용 → 첫 실거래 5단계 전환율
          </p>
        </div>
        <div className="flex gap-2">
          {[7, 30, 90, 365].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 rounded text-sm ${
                days === d
                  ? 'bg-primary text-white font-semibold'
                  : 'bg-surface text-textMuted hover:bg-surfaceLight'
              }`}
            >
              {d}일
            </button>
          ))}
        </div>
      </div>

      {/* KPI 카드 4장 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard label="신규 가입자" value={funnel.total_signups.toLocaleString()} suffix="명" />
        <KpiCard
          label="실거래 도달"
          value={(funnel.stages.find((s) => s.key === 'real_run')?.users ?? 0).toLocaleString()}
          suffix="명"
        />
        <KpiCard
          label="가입→실거래 전환율"
          value={
            funnel.total_signups
              ? (
                  ((funnel.stages.find((s) => s.key === 'real_run')?.users ?? 0) /
                    funnel.total_signups) *
                  100
                ).toFixed(1)
              : '0'
          }
          suffix="%"
        />
        <KpiCard
          label="평균 도달 시간"
          value={ttt?.avg_hours != null ? ttt.avg_hours.toFixed(1) : '—'}
          suffix={ttt?.avg_hours != null ? '시간' : ''}
        />
      </div>

      {/* Funnel 시각화 */}
      <div className="bg-surface rounded-lg p-4 border border-border">
        <h2 className="text-lg font-semibold text-textPrimary mb-4">단계별 사용자 + 전환율</h2>
        <div className="space-y-3">
          {funnel.stages.map((s, idx) => {
            const widthPct = (s.users / maxUsers) * 100
            const color = STAGE_COLORS[s.key] ?? 'from-slate-500 to-slate-700'
            const icon = STAGE_ICONS[s.key] ?? '•'
            return (
              <div key={s.key} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{icon}</span>
                    <span className="text-textPrimary font-medium">
                      {idx + 1}. {s.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-textPrimary font-bold">{s.users.toLocaleString()}명</span>
                    {idx > 0 && (
                      <span
                        className={`text-xs px-2 py-0.5 rounded ${
                          s.conv_from_prev >= 70
                            ? 'bg-profit/20 text-profit'
                            : s.conv_from_prev >= 40
                            ? 'bg-warn/20 text-warn'
                            : 'bg-loss/20 text-loss'
                        }`}
                      >
                        {s.conv_from_prev.toFixed(1)}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="h-8 bg-background rounded overflow-hidden">
                  <div
                    className={`h-full bg-gradient-to-r ${color} flex items-center justify-end pr-3`}
                    style={{ width: `${widthPct}%` }}
                  >
                    {widthPct > 15 && (
                      <span className="text-xs text-white font-semibold">
                        {((s.users / Math.max(funnel.total_signups, 1)) * 100).toFixed(0)}%
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 평균 시간 카드 */}
      {ttt && ttt.users_reached > 0 && (
        <div className="bg-surface rounded-lg p-4 border border-border">
          <h2 className="text-lg font-semibold text-textPrimary mb-3">⏱ 가입 → 첫 실거래 시간</h2>
          <div className="grid grid-cols-3 gap-4 text-center">
            <Stat label="도달 사용자" value={`${ttt.users_reached}명`} />
            <Stat
              label="평균"
              value={ttt.avg_hours != null ? `${ttt.avg_hours.toFixed(1)}시간` : '—'}
            />
            <Stat
              label="중앙값"
              value={ttt.median_hours != null ? `${ttt.median_hours.toFixed(1)}시간` : '—'}
            />
          </div>
        </div>
      )}

      {/* 안내 */}
      <div className="text-xs text-textMuted leading-relaxed p-3 bg-surface/40 rounded border border-border">
        💡 단계 정의: <b>signup</b> 가입 / <b>broker_added</b> 첫 인스턴스 생성 /{' '}
        <b>paper_run</b> 모의투자 화면 진입 / <b>ai_used</b> AI 코파일럿 또는 연구실 사용 /{' '}
        <b>real_run</b> 첫 예약매매 등록. 데이터 출처: UserActivityEvent (event_type =
        onboarding_*).
      </div>
    </div>
  )
}

function KpiCard({
  label,
  value,
  suffix,
}: {
  label: string
  value: string
  suffix?: string
}) {
  return (
    <div className="bg-surface rounded-lg p-3 border border-border">
      <div className="text-xs text-textMuted">{label}</div>
      <div className="text-2xl font-bold text-textPrimary mt-1">
        {value}
        {suffix && <span className="text-sm text-textMuted ml-1">{suffix}</span>}
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-textMuted">{label}</div>
      <div className="text-lg font-bold text-textPrimary mt-1">{value}</div>
    </div>
  )
}
