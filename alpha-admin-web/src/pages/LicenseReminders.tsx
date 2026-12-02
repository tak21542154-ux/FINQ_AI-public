// v13 라이선스 만료 D-day 알림 어드민 (2026-05-19)
//
// - 일일 reminder 즉시 실행
// - type + D-day 지정 일괄 발송
// - 최근 N일 발송 통계

import { useEffect, useState } from 'react'
import { LoadingSpinner } from '../components/QueryWrapper'
import api from '../lib/api'

interface RunResult {
  ok?: boolean
  sent: number
  skipped: number
  total: number
  errors: number
  details?: Array<{
    user_id: number
    days_left: number
    channels_tried: string[]
    channels_ok: string[]
  }>
}

interface StatsResult {
  days: number
  by_d_day: Record<string, number>
  total: number
}

const D_DAYS = [7, 3, 1, 0, -3] as const
const D_DAY_LABEL: Record<number, string> = {
  7: 'D-7 (사전 알림)',
  3: 'D-3 (urgency)',
  1: 'D-1 (마지막 경고)',
  0: 'D-0 (오늘 만료)',
  [-3]: 'D+3 (복귀 유도)',
}

const TYPES = [
  { value: '', label: '전체' },
  { value: 'trial', label: '🎯 무료체험' },
  { value: 'starter', label: '🥉 스타터' },
  { value: 'pro', label: '🏆 프로' },
  { value: 'vip', label: '💎 VIP' },
] as const

export default function LicenseReminders() {
  const [stats, setStats] = useState<StatsResult | null>(null)
  const [statsDays, setStatsDays] = useState(30)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [lastRun, setLastRun] = useState<RunResult | null>(null)

  // bulk-remind form
  const [bulkDay, setBulkDay] = useState<number>(7)
  const [bulkType, setBulkType] = useState<string>('')
  const [bulkResult, setBulkResult] = useState<{ sent: number; skipped: number } | null>(null)

  const loadStats = (days: number) => {
    setLoading(true)
    api
      .get<StatsResult>(`/api/admin/license/reminder-stats?days=${days}`)
      .then(setStats)
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadStats(statsDays)
  }, [statsDays])

  const runDaily = async () => {
    setRunning(true)
    try {
      const r = await api.post<RunResult>('/api/admin/license/run-reminders')
      setLastRun(r)
      loadStats(statsDays)
    } catch (e: any) {
      alert(`실행 실패: ${e?.message || e}`)
    } finally {
      setRunning(false)
    }
  }

  const runBulk = async () => {
    setRunning(true)
    setBulkResult(null)
    try {
      const qs = new URLSearchParams({ days_left: String(bulkDay) })
      if (bulkType) qs.set('license_type', bulkType)
      const r = await api.post<{ sent: number; skipped: number }>(
        `/api/admin/license/bulk-remind?${qs}`,
      )
      setBulkResult(r)
      loadStats(statsDays)
    } catch (e: any) {
      alert(`발송 실패: ${e?.message || e}`)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="p-4 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-textPrimary">🔔 라이선스 만료 알림 (v13)</h1>
        <p className="text-sm text-textMuted mt-1">
          D-7 / D-3 / D-1 / D-0 / D+3 시점에 활성 라이선스 보유 사용자에게 자동 알림. 텔레그램 +
          디스코드 + 슬랙 멀티 채널 동시 발송. idempotency 보장 (같은 D-day 1회만).
        </p>
      </div>

      {/* 일일 reminder 즉시 실행 */}
      <div className="bg-surface rounded-lg p-4 border border-border">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-lg font-semibold text-textPrimary">📅 일일 알림 즉시 실행</h2>
            <p className="text-xs text-textMuted mt-1">
              cron(매일 09:00) 대기 없이 지금 바로 실행. 활성 라이선스 전수 → D-day 매칭만 발송.
            </p>
          </div>
          <button
            onClick={runDaily}
            disabled={running}
            className="px-4 py-2 bg-primary text-white rounded font-semibold disabled:opacity-50"
          >
            {running ? '실행 중...' : '지금 실행'}
          </button>
        </div>
        {lastRun && (
          <div className="grid grid-cols-4 gap-3 mt-3">
            <Stat label="발송" value={lastRun.sent} color="text-profit" />
            <Stat label="건너뜀" value={lastRun.skipped} color="text-textMuted" />
            <Stat label="전체 라이선스" value={lastRun.total} color="text-textPrimary" />
            <Stat label="오류" value={lastRun.errors} color="text-loss" />
          </div>
        )}
      </div>

      {/* 일괄 발송 (type + D-day) */}
      <div className="bg-surface rounded-lg p-4 border border-border">
        <h2 className="text-lg font-semibold text-textPrimary mb-3">🎯 type + D-day 일괄 발송</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
          <div>
            <label className="text-xs text-textMuted">D-day</label>
            <select
              value={bulkDay}
              onChange={(e) => setBulkDay(Number(e.target.value))}
              className="w-full mt-1 p-2 bg-background border border-border rounded text-textPrimary"
            >
              {D_DAYS.map((d) => (
                <option key={d} value={d}>
                  {D_DAY_LABEL[d]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-textMuted">라이선스 type</label>
            <select
              value={bulkType}
              onChange={(e) => setBulkType(e.target.value)}
              className="w-full mt-1 p-2 bg-background border border-border rounded text-textPrimary"
            >
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              onClick={runBulk}
              disabled={running}
              className="w-full px-4 py-2 bg-primary text-white rounded font-semibold disabled:opacity-50"
            >
              {running ? '발송 중...' : '일괄 발송'}
            </button>
          </div>
        </div>
        {bulkResult && (
          <div className="text-sm text-textMuted">
            ✅ 발송 <b className="text-profit">{bulkResult.sent}</b>건 / 건너뜀{' '}
            <b>{bulkResult.skipped}</b>건 (idempotency 또는 채널 미등록)
          </div>
        )}
        <p className="text-xs text-textMuted mt-2 leading-relaxed">
          ⚠ 같은 사용자에 같은 D-day 두 번째 발송은 자동 skip (UserActivityEvent 기반). 메시지 중복
          방지.
        </p>
      </div>

      {/* 발송 통계 */}
      <div className="bg-surface rounded-lg p-4 border border-border">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-textPrimary">📊 발송 통계</h2>
          <div className="flex gap-2">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                onClick={() => setStatsDays(d)}
                className={`px-3 py-1 rounded text-sm ${
                  statsDays === d
                    ? 'bg-primary text-white font-semibold'
                    : 'bg-background text-textMuted'
                }`}
              >
                {d}일
              </button>
            ))}
          </div>
        </div>
        {loading ? (
          <LoadingSpinner />
        ) : stats ? (
          <>
            <div className="text-sm text-textMuted mb-3">
              최근 {stats.days}일 총 발송: <b className="text-textPrimary">{stats.total}건</b>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {D_DAYS.map((d) => {
                const key = `d${d}`
                const count = stats.by_d_day[key] ?? 0
                return (
                  <div key={d} className="p-3 bg-background rounded border border-border text-center">
                    <div className="text-xs text-textMuted">{D_DAY_LABEL[d].split(' ')[0]}</div>
                    <div className="text-2xl font-bold text-textPrimary mt-1">{count}</div>
                    <div className="text-xs text-textMuted">건</div>
                  </div>
                )
              })}
            </div>
          </>
        ) : (
          <div className="text-textMuted">데이터 없음</div>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="p-3 bg-background rounded border border-border text-center">
      <div className="text-xs text-textMuted">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color}`}>{value.toLocaleString()}</div>
    </div>
  )
}
