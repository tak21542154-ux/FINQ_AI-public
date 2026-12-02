// 사용자 행동 분석 (v10 — 2026-05-13)
//
// /api/admin/activity/* — 일별 DAU/이벤트 + 이벤트 타입별 + Top 사용자
//
// MAU/DAU 흐름 + 어떤 기능이 가장 사용되나 + 누가 가장 활발한가.

import { useState } from 'react'
import {
  useActivityByDay,
  useActivityByEvent,
  useChurnRisk,
  useTopUsers,
} from '../hooks/useV10Admin'
import { LoadingSpinner } from '../components/QueryWrapper'
import CsvDownloadButton from '../components/CsvDownloadButton'

export default function UserActivity() {
  const [days, setDays] = useState(7)
  const [selectedUser, setSelectedUser] = useState<number | undefined>(undefined)

  const byDay = useActivityByDay(days)
  const byEvent = useActivityByEvent(days)
  const top = useTopUsers(30, 20)
  const churn = useChurnRisk(selectedUser)

  const maxDau = Math.max(1, ...(byDay.data ?? []).map((d) => d.dau))
  const maxEvents = Math.max(1, ...(byDay.data ?? []).map((d) => d.events))

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">📈 사용자 행동 분석</h2>
        <div className="flex gap-2 items-center">
          <CsvDownloadButton endpoint={`/api/admin/export/activity.csv?days=${days}`} label={`📊 활동 CSV (${days}일)`} variant="compact" />
          {[7, 14, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1 rounded text-xs ${
                days === d ? 'bg-alpha-green text-white' : 'bg-alpha-surface border border-alpha-border text-gray-400'
              }`}
            >
              {d}일
            </button>
          ))}
        </div>
      </div>

      {/* 일별 DAU + 이벤트 그래프 */}
      <div className="bg-alpha-surface border border-alpha-border rounded-xl p-4 mb-4">
        <h3 className="text-sm font-bold mb-3">일별 DAU + 이벤트</h3>
        {byDay.isLoading ? (
          <LoadingSpinner />
        ) : (
          <div className="space-y-1.5">
            {(byDay.data ?? []).map((d) => (
              <div key={d.date} className="flex items-center gap-3 text-xs">
                <span className="w-20 font-mono text-gray-500">{d.date}</span>
                <div className="flex-1 flex items-center gap-2">
                  <div className="flex-1 bg-navy-900 rounded h-5 overflow-hidden relative">
                    <div
                      className="h-full bg-alpha-green/40"
                      style={{ width: `${(d.events / maxEvents) * 100}%` }}
                    />
                    <span className="absolute inset-0 flex items-center justify-end pr-2 text-[10px]">
                      {d.events.toLocaleString()} 이벤트
                    </span>
                  </div>
                  <div className="w-20 text-right font-mono text-alpha-green">
                    DAU {d.dau}
                  </div>
                  <div className="w-16 bg-navy-900 rounded h-3 overflow-hidden">
                    <div
                      className="h-full bg-alpha-green"
                      style={{ width: `${(d.dau / maxDau) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
            {(byDay.data ?? []).length === 0 && (
              <div className="text-center text-gray-500 py-6">데이터 없음</div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        {/* 이벤트 타입별 */}
        <div className="bg-alpha-surface border border-alpha-border rounded-xl p-4">
          <h3 className="text-sm font-bold mb-3">이벤트 타입별 ({days}일)</h3>
          {byEvent.isLoading ? (
            <LoadingSpinner />
          ) : (
            <div className="space-y-2">
              {(byEvent.data ?? []).map((e) => (
                <div key={e.event_type} className="flex justify-between text-sm">
                  <span className="font-mono text-gray-300">{e.event_type}</span>
                  <span className="font-mono text-alpha-green">{e.count.toLocaleString()}</span>
                </div>
              ))}
              {(byEvent.data ?? []).length === 0 && (
                <div className="text-center text-gray-500 py-6">데이터 없음</div>
              )}
            </div>
          )}
        </div>

        {/* Top 사용자 */}
        <div className="bg-alpha-surface border border-alpha-border rounded-xl p-4">
          <h3 className="text-sm font-bold mb-3">Top 사용자 (30일)</h3>
          {top.isLoading ? (
            <LoadingSpinner />
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(top.data ?? []).map((u) => (
                <button
                  key={u.user_id}
                  onClick={() => setSelectedUser(u.user_id)}
                  className={`w-full flex justify-between text-sm px-2 py-1 rounded hover:bg-navy-900 ${
                    selectedUser === u.user_id ? 'bg-navy-900' : ''
                  }`}
                >
                  <span>
                    <span className="text-gray-500 mr-2">#{u.user_id}</span>
                    {u.username || u.email || '-'}
                  </span>
                  <span className="font-mono text-alpha-green">{u.events.toLocaleString()}</span>
                </button>
              ))}
              {(top.data ?? []).length === 0 && (
                <div className="text-center text-gray-500 py-6">데이터 없음</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 이탈 위험 (사용자 클릭 시) */}
      {selectedUser !== undefined && (
        <div className="bg-alpha-surface border border-alpha-border rounded-xl p-4">
          <h3 className="text-sm font-bold mb-3">⚠️ User #{selectedUser} 이탈 위험 스코어</h3>
          {churn.isLoading ? (
            <LoadingSpinner />
          ) : churn.data ? (
            <div className="grid grid-cols-4 gap-3">
              <div className="bg-navy-900 rounded p-3">
                <p className="text-xs text-gray-500">위험도</p>
                <p
                  className={`text-2xl font-bold ${
                    churn.data.score >= 70
                      ? 'text-alpha-red'
                      : churn.data.score >= 40
                        ? 'text-yellow-400'
                        : 'text-alpha-green'
                  }`}
                >
                  {churn.data.score}/100
                </p>
              </div>
              <div className="bg-navy-900 rounded p-3">
                <p className="text-xs text-gray-500">7일 활동</p>
                <p className="text-xl font-mono">{churn.data.events_7d}</p>
              </div>
              <div className="bg-navy-900 rounded p-3">
                <p className="text-xs text-gray-500">30일 활동</p>
                <p className="text-xl font-mono">{churn.data.events_30d}</p>
              </div>
              <div className="bg-navy-900 rounded p-3">
                <p className="text-xs text-gray-500">30일 주문</p>
                <p className="text-xl font-mono">{churn.data.orders_30d}</p>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
