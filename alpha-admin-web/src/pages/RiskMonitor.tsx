// 실시간 리스크 모니터 (v10 — 2026-05-13)
//
// /api/admin/risk/alerts — 활성/해소 알림
// /api/admin/risk/scan — 전체 사용자 일괄 스캔
// /api/admin/reports/run-daily — 일일 다이제스트 즉시 발송 (테스트용)

import { useMemo, useState } from 'react'
import {
  useResolveAlert,
  useRiskAlerts,
  useRunDailyDigest,
  useScanRisk,
  type RiskAlert,
} from '../hooks/useV10Admin'
import { LoadingSpinner } from '../components/QueryWrapper'

const SEVERITY_FILTER = [
  { v: '', label: '전체' },
  { v: 'critical', label: 'CRITICAL' },
  { v: 'warning', label: 'WARNING' },
  { v: 'info', label: 'INFO' },
]

export default function RiskMonitor() {
  const [severity, setSeverity] = useState('')
  const [resolved, setResolved] = useState<boolean | undefined>(false)

  const alerts = useRiskAlerts({
    severity: severity || undefined,
    resolved,
  })
  const scanMut = useScanRisk()
  const resolveMut = useResolveAlert()
  const digestMut = useRunDailyDigest()

  // §178: 조회 실패를 "알림 없음"으로 위장하지 않는다.
  //   과거 alerts.isError 를 무시해 API 가 죽어도 CRITICAL/WARNING/INFO = 0 과
  //   "알림 없음" 이 떠서, 리스크가 없는 것처럼 보였다.
  const isError = alerts.isError
  const rows = isError ? [] : (alerts.data ?? [])

  const summary = useMemo(() => {
    const counts: Record<string, number> = { critical: 0, warning: 0, info: 0 }
    for (const r of rows) {
      counts[r.severity] = (counts[r.severity] ?? 0) + 1
    }
    return counts
  }, [rows])

  const onScan = async () => {
    try {
      const r = await scanMut.mutateAsync()
      alert(`스캔 완료 — ${r.scanned}명 검사, ${r.new_alerts}건 신규 알림`)
    } catch (e: any) {
      alert('실패: ' + (e?.message ?? '알 수 없음'))
    }
  }

  const onResolve = async (a: RiskAlert) => {
    try {
      await resolveMut.mutateAsync(a.id)
    } catch (e: any) {
      alert('실패: ' + (e?.message ?? '알 수 없음'))
    }
  }

  const onDigest = async () => {
    if (!confirm('지금 모든 등록 사용자에게 일일 다이제스트를 발송합니까?')) return
    try {
      const r = await digestMut.mutateAsync()
      alert(`발송 — sent ${r.sent} · skipped ${r.skipped} · failed ${r.failed}`)
    } catch (e: any) {
      alert('실패: ' + (e?.message ?? '알 수 없음'))
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">🛑 실시간 리스크 모니터</h2>
        <div className="flex gap-2">
          <button
            onClick={onScan}
            disabled={scanMut.isPending}
            className="px-3 py-1 rounded text-xs bg-alpha-green text-white disabled:opacity-50"
          >
            {scanMut.isPending ? '스캔 중…' : '🔍 일괄 스캔'}
          </button>
          <button
            onClick={onDigest}
            disabled={digestMut.isPending}
            className="px-3 py-1 rounded text-xs bg-blue-500 text-white disabled:opacity-50"
          >
            {digestMut.isPending ? '발송 중…' : '📨 일일 리포트 발송'}
          </button>
        </div>
      </div>

      {isError && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-500/10 border border-red-500/40 text-red-300">
          ⚠️ 리스크 알림을 불러오지 못했습니다 ({alerts.error?.message || '서버 응답 없음'}) — 아래 수치는 집계할 수 없습니다.
          알림이 실제로 0건이라는 뜻이 아닙니다.
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 mb-4">
        <Kpi label="CRITICAL" value={isError ? '—' : (summary.critical ?? 0)} color="text-alpha-red" />
        <Kpi label="WARNING" value={isError ? '—' : (summary.warning ?? 0)} color="text-yellow-400" />
        <Kpi label="INFO" value={isError ? '—' : (summary.info ?? 0)} color="text-gray-300" />
      </div>

      <div className="flex gap-3 mb-4 items-center text-sm">
        <label className="text-gray-400">심각도</label>
        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="bg-alpha-surface border border-alpha-border rounded px-2 py-1"
        >
          {SEVERITY_FILTER.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>

        <label className="text-gray-400 ml-3">상태</label>
        <div className="flex gap-1">
          <button
            onClick={() => setResolved(false)}
            className={`px-2 py-1 rounded text-xs ${
              resolved === false
                ? 'bg-alpha-red text-white'
                : 'bg-alpha-surface border border-alpha-border text-gray-400'
            }`}
          >
            활성
          </button>
          <button
            onClick={() => setResolved(true)}
            className={`px-2 py-1 rounded text-xs ${
              resolved === true
                ? 'bg-gray-600 text-white'
                : 'bg-alpha-surface border border-alpha-border text-gray-400'
            }`}
          >
            해소됨
          </button>
          <button
            onClick={() => setResolved(undefined)}
            className={`px-2 py-1 rounded text-xs ${
              resolved === undefined
                ? 'bg-blue-500 text-white'
                : 'bg-alpha-surface border border-alpha-border text-gray-400'
            }`}
          >
            전체
          </button>
        </div>
      </div>

      {alerts.isLoading ? (
        <LoadingSpinner />
      ) : isError ? (
        <div className="bg-alpha-surface border border-red-500/40 rounded-xl p-10 text-center text-red-300">
          알림 목록을 불러오지 못했습니다 — 백엔드 상태를 확인한 뒤 다시 시도해 주세요.
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-alpha-surface border border-alpha-border rounded-xl p-10 text-center text-gray-500">
          알림 없음 (스캔 또는 필터 변경 시도)
        </div>
      ) : (
        <div className="bg-alpha-surface border border-alpha-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-navy-900 text-gray-400 text-xs">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-center">심각도</th>
                <th className="px-3 py-2 text-left">사용자</th>
                <th className="px-3 py-2 text-left">규칙</th>
                <th className="px-3 py-2 text-left">메시지</th>
                <th className="px-3 py-2 text-right">관측값/임계</th>
                <th className="px-3 py-2 text-left">시각</th>
                <th className="px-3 py-2 text-center">액션</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-alpha-border hover:bg-navy-900/40">
                  <td className="px-3 py-2 font-mono text-gray-400">{r.id}</td>
                  <td className="px-3 py-2 text-center">
                    <SeverityBadge severity={r.severity} />
                  </td>
                  <td className="px-3 py-2 font-mono">#{r.user_id}</td>
                  <td className="px-3 py-2 text-xs">{r.rule}</td>
                  <td className="px-3 py-2 text-xs">{r.message}</td>
                  <td className="px-3 py-2 text-right text-xs font-mono">
                    {r.value_observed?.toFixed(2)} / {r.threshold?.toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-xs text-gray-500">
                    {r.created_at ? new Date(r.created_at).toLocaleString() : '-'}
                  </td>
                  <td className="px-3 py-2 text-center">
                    {!r.resolved_at && (
                      <button
                        onClick={() => onResolve(r)}
                        className="text-xs px-2 py-1 bg-green-500/20 text-green-300 border border-green-500/40 rounded hover:bg-green-500/30"
                      >
                        해소
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Kpi({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <div className="bg-alpha-surface rounded-xl p-4 border border-alpha-border">
      <p className="text-xs text-gray-400">{label}</p>
      <p className={`text-3xl font-bold ${color}`}>{value}</p>
    </div>
  )
}

function SeverityBadge({ severity }: { severity: string }) {
  const map: Record<string, string> = {
    critical: 'bg-red-500/20 text-red-300 border-red-500/40',
    warning: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
    info: 'bg-gray-700 text-gray-300 border-gray-600',
  }
  return (
    <span
      className={`inline-block px-2 py-0.5 rounded-full text-xs border font-bold ${
        map[severity] ?? 'bg-gray-800 text-gray-400 border-gray-700'
      }`}
    >
      {severity.toUpperCase()}
    </span>
  )
}
