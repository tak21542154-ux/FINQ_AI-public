// 관리자 액션 감사 로그 (v10 — 2026-05-13)
//
// 모든 어드민의 force-cancel / license-edit / push-send 등 추적.
// 합법성 강화 + 어드민 책임 추적성.

import { useState } from 'react'
import { useAdminAudit, type AdminAuditEntry } from '../hooks/useV10Admin'
import { LoadingSpinner, ErrorMessage } from '../components/QueryWrapper'

export default function AdminAuditActions() {
  const [action, setAction] = useState('')
  const [detail, setDetail] = useState<AdminAuditEntry | null>(null)
  const { data, isLoading, isError } = useAdminAudit({ action: action || undefined })
  const rows = data ?? []

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">🛡 관리자 액션 감사 로그</h2>
        <p className="text-xs text-gray-500">10초 자동 갱신 · 누가/언제/무엇을/어디서</p>
      </div>

      <div className="flex gap-3 mb-4 items-center">
        <label className="text-sm text-gray-400">액션 필터</label>
        <input
          type="text"
          placeholder="예: force_cancel_scheduled"
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="bg-alpha-surface border border-alpha-border rounded px-2 py-1 text-sm w-72"
        />
      </div>

      {isLoading ? (
        <LoadingSpinner />
      ) : isError ? (
        <ErrorMessage />
      ) : rows.length === 0 ? (
        <div className="bg-alpha-surface border border-alpha-border rounded-xl p-10 text-center text-gray-500">
          감사 로그가 없습니다.
        </div>
      ) : (
        <div className="bg-alpha-surface border border-alpha-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-navy-900 text-gray-400 text-xs">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">시각</th>
                <th className="px-3 py-2 text-left">관리자</th>
                <th className="px-3 py-2 text-left">액션</th>
                <th className="px-3 py-2 text-left">대상</th>
                <th className="px-3 py-2 text-left">요약</th>
                <th className="px-3 py-2 text-left">IP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className="border-t border-alpha-border hover:bg-navy-900/40 cursor-pointer"
                  onClick={() => setDetail(r)}
                >
                  <td className="px-3 py-2 font-mono text-gray-400">{r.id}</td>
                  <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">
                    {r.created_at ? new Date(r.created_at).toLocaleString() : '-'}
                  </td>
                  <td className="px-3 py-2 font-medium">{r.admin_username}</td>
                  <td className="px-3 py-2">
                    <span className="px-2 py-0.5 rounded-full text-xs bg-blue-500/20 text-blue-300 border border-blue-500/40">
                      {r.action}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs text-gray-400">
                    {r.target_type ? `${r.target_type} #${r.target_id ?? '-'}` : '-'}
                  </td>
                  <td className="px-3 py-2 text-xs">{r.summary ?? '-'}</td>
                  <td className="px-3 py-2 text-xs font-mono text-gray-500">{r.client_ip ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detail && (
        <div
          className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
          onClick={() => setDetail(null)}
        >
          <div
            className="bg-alpha-surface border border-alpha-border rounded-xl max-w-xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold">감사 #{detail.id}</h3>
              <button onClick={() => setDetail(null)} className="text-gray-400 text-2xl">
                ×
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-y-2 text-sm mb-4">
              <dt className="text-gray-500">관리자</dt>
              <dd>{detail.admin_username}</dd>
              <dt className="text-gray-500">액션</dt>
              <dd className="font-mono">{detail.action}</dd>
              <dt className="text-gray-500">대상</dt>
              <dd>
                {detail.target_type} #{detail.target_id ?? '-'}
              </dd>
              <dt className="text-gray-500">IP</dt>
              <dd className="font-mono">{detail.client_ip ?? '-'}</dd>
              <dt className="text-gray-500">시각</dt>
              <dd>{detail.created_at ?? '-'}</dd>
            </dl>
            {detail.payload && (
              <div>
                <div className="text-xs text-gray-500 mb-1">상세 payload</div>
                <pre className="bg-black/30 rounded p-3 text-xs whitespace-pre-wrap overflow-auto max-h-64">
                  {detail.payload}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
