/**
 * Broker Sessions Monitor — 멀티 KIS 세션 + 토큰 만료 추적 (v9.4)
 *
 * - 활성 세션 목록 + 토큰 만료 임박 경고
 * - 강제 토큰 재발급
 * - 강제 세션 종료
 * - 1분 자동 폴링
 */
import { useEffect, useState, useCallback } from 'react'
import { get, post, del } from '../lib/api'

interface Session {
  key: string
  broker: string
  connected: boolean
  has_token?: boolean
  expires_at?: number
  expires_in_seconds?: number
  expires_in_hours?: number
  is_expired?: boolean
  needs_refresh?: boolean
}

interface SessionsResp {
  total: number
  by_broker: Record<string, number>
  sessions: Session[]
}

export default function BrokerSessions() {
  const [data, setData] = useState<SessionsResp | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError('')
    try {
      const r = await get<SessionsResp>('/api/admin/brokers/sessions')
      setData(r)
    } catch (e: any) {
      setError(e.message || '로드 실패')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [load])

  const parseKey = (key: string): { user_id: string; broker: string; account_no: string } => {
    // _session_key 형식: f"{user_id}:{broker_type}:{account_no}"
    const parts = key.split(':')
    return { user_id: parts[0], broker: parts[1], account_no: parts.slice(2).join(':') }
  }

  const refreshToken = async (key: string) => {
    const { user_id, broker, account_no } = parseKey(key)
    if (!confirm(`${broker} 세션 토큰을 강제 재발급할까요?`)) return
    setBusyKey(key)
    try {
      await post(`/api/admin/brokers/sessions/${user_id}/${broker}/${account_no}/refresh-token`, null)
      await load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusyKey(null)
    }
  }

  const disconnect = async (key: string) => {
    const { user_id, broker, account_no } = parseKey(key)
    if (!confirm(`${broker} 세션을 강제 종료할까요? (다음 호출 시 재연결)`)) return
    setBusyKey(key)
    try {
      await del(`/api/admin/brokers/sessions/${user_id}/${broker}/${account_no}`)
      await load()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusyKey(null)
    }
  }

  const fmtTime = (sec: number): string => {
    if (sec <= 0) return '만료'
    const h = Math.floor(sec / 3600)
    const m = Math.floor((sec % 3600) / 60)
    if (h > 0) return `${h}시간 ${m}분`
    return `${m}분`
  }

  if (loading) return <div className="p-6 text-text-muted">로딩 중...</div>

  const sessions = data?.sessions || []
  const expiring = sessions.filter((s) => s.needs_refresh)
  const expired = sessions.filter((s) => s.is_expired)

  return (
    <div className="p-6 space-y-6 text-text-primary">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">🔐 브로커 세션 모니터</h1>
        <button onClick={load} className="px-3 py-1.5 text-sm bg-surface hover:bg-gray-700 rounded">
          🔄 새로고침 (1분 자동)
        </button>
      </div>

      {error && <div className="p-3 bg-red-900/40 text-red-300 rounded">⚠ {error}</div>}

      {/* 요약 */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <SumCard label="총 세션" value={data.total} />
          <SumCard label="연결 OK" value={sessions.filter((s) => s.connected).length} color="text-green-400" />
          <SumCard
            label="만료 임박 (<1h)"
            value={expiring.length}
            color={expiring.length > 0 ? 'text-yellow-400' : ''}
          />
          <SumCard
            label="만료됨"
            value={expired.length}
            color={expired.length > 0 ? 'text-red-400' : ''}
          />
        </div>
      )}

      {/* 자동 갱신 안내 */}
      <div className="p-3 bg-surface rounded text-xs text-text-muted">
        🔁 백엔드 백그라운드 태스크가 5분마다 점검 → 1시간 이내 만료 토큰 자동 재발급.
        문제가 생기면 본 페이지에서 강제 재발급 또는 세션 종료 가능.
      </div>

      {/* 세션 테이블 */}
      <div>
        <h2 className="text-lg font-bold mb-3">📋 활성 세션 ({sessions.length})</h2>
        {sessions.length === 0 ? (
          <div className="text-text-muted">캐시된 세션이 없습니다.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-text-muted">
                <tr className="border-b border-borderDark">
                  <th className="text-left p-2">키 (user:broker:account)</th>
                  <th className="text-left p-2">브로커</th>
                  <th className="text-left p-2">연결</th>
                  <th className="text-left p-2">토큰 만료</th>
                  <th className="text-right p-2">잔여</th>
                  <th className="text-right p-2">동작</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => {
                  const needs = s.needs_refresh
                  const exp = s.is_expired
                  return (
                    <tr key={s.key} className={`border-b border-borderDark ${exp ? 'bg-red-900/20' : needs ? 'bg-yellow-900/20' : ''}`}>
                      <td className="p-2 font-mono text-xs">{s.key}</td>
                      <td className="p-2">{s.broker}</td>
                      <td className={`p-2 ${s.connected ? 'text-green-400' : 'text-red-400'}`}>
                        {s.connected ? '✓' : '✗'}
                      </td>
                      <td className="p-2 text-text-muted">
                        {s.expires_at ? new Date(s.expires_at * 1000).toLocaleString('ko-KR') : '-'}
                      </td>
                      <td className={`p-2 text-right ${exp ? 'text-red-400' : needs ? 'text-yellow-400' : ''}`}>
                        {s.expires_in_seconds != null ? fmtTime(s.expires_in_seconds) : '-'}
                      </td>
                      <td className="p-2 text-right">
                        <button
                          onClick={() => refreshToken(s.key)}
                          disabled={busyKey === s.key}
                          className="px-2 py-1 text-xs bg-alpha-red hover:bg-red-700 disabled:bg-gray-700 text-white rounded mr-1"
                        >
                          🔁
                        </button>
                        <button
                          onClick={() => disconnect(s.key)}
                          disabled={busyKey === s.key}
                          className="px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600 text-white rounded"
                        >
                          ✗
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function SumCard({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div className="p-4 bg-surface rounded">
      <div className="text-xs text-text-muted">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color || ''}`}>{value}</div>
    </div>
  )
}
