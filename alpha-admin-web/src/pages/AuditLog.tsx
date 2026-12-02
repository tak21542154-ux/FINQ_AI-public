/**
 * Audit Log — 실주문 감사 로그 (v9.4 compliance 증빙)
 *
 * - 기간 + action + user_id 필터
 * - 시계열 카운트 그래프 (BUY/SELL/CANCEL)
 * - 상세 테이블 (timestamp, user, symbol, qty, price, result, strategy)
 */
import { useEffect, useState, useMemo } from 'react'
import { get } from '../lib/api'
import CsvDownloadButton from '../components/CsvDownloadButton'

interface AuditRecord {
  timestamp: string
  user_id: number
  action: string
  symbol: string
  qty: number
  price: number
  order_id: string | null
  result: string | null
  strategy: string | null
  ip: string | null
  session_id: string | null
}

interface AuditResp {
  count: number
  days: number
  filters?: { action: string | null; user_id: number | null }
  items: AuditRecord[]
}

export default function AuditLog() {
  const [days, setDays] = useState(7)
  const [action, setAction] = useState<'' | 'BUY' | 'SELL' | 'CANCEL'>('')
  const [userId, setUserId] = useState<string>('')
  const [data, setData] = useState<AuditResp | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const params: Record<string, any> = { days, limit: 500 }
      if (action) params.action = action
      if (userId) params.user_id = Number(userId)
      const r = await get<AuditResp>('/api/admin/audit/orders', params)
      setData(r)
    } catch (e: any) {
      setError(e.message || '로드 실패')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [days, action, userId])

  // 일별 + action별 카운트
  const dailyCounts = useMemo(() => {
    if (!data) return []
    const agg: Record<string, { date: string; BUY: number; SELL: number; CANCEL: number }> = {}
    for (const r of data.items) {
      const d = (r.timestamp || '').slice(0, 10)
      if (!d) continue
      if (!agg[d]) agg[d] = { date: d, BUY: 0, SELL: 0, CANCEL: 0 }
      const a = r.action as 'BUY' | 'SELL' | 'CANCEL'
      if (a in agg[d]) (agg[d] as any)[a] += 1
    }
    return Object.values(agg).sort((a, b) => a.date.localeCompare(b.date))
  }, [data])

  const maxCount = useMemo(() => {
    if (dailyCounts.length === 0) return 1
    return Math.max(...dailyCounts.map((d) => d.BUY + d.SELL + d.CANCEL), 1)
  }, [dailyCounts])

  return (
    <div className="p-6 space-y-6 text-text-primary">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">📋 실주문 감사 로그</h1>
        <div className="flex items-center gap-2">
          <CsvDownloadButton endpoint="/api/admin/export/audit-orders.csv?days=30" label="📊 감사 CSV (30일)" />
          <button onClick={load} className="px-3 py-1.5 text-sm bg-surface hover:bg-gray-700 rounded">
            🔄 새로고침
          </button>
        </div>
      </div>

      {error && <div className="p-3 bg-red-900/40 text-red-300 rounded">⚠ {error}</div>}

      {/* 필터 */}
      <div className="flex flex-wrap gap-3 items-end p-4 bg-surface rounded">
        <div>
          <label className="block text-xs text-text-muted mb-1">기간 (일)</label>
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="px-3 py-2 bg-inputBg rounded text-sm"
          >
            {[1, 3, 7, 14, 30, 90].map((d) => <option key={d} value={d}>{d}일</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-text-muted mb-1">동작</label>
          <select
            value={action}
            onChange={(e) => setAction(e.target.value as any)}
            className="px-3 py-2 bg-inputBg rounded text-sm"
          >
            <option value="">전체</option>
            <option value="BUY">BUY 매수</option>
            <option value="SELL">SELL 매도</option>
            <option value="CANCEL">CANCEL 취소</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-text-muted mb-1">사용자 ID (선택)</label>
          <input
            type="number"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="전체"
            className="px-3 py-2 bg-inputBg rounded text-sm w-32"
          />
        </div>
      </div>

      {/* 요약 */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <SummaryCard label="총 기록" value={`${data.count}`} />
          <SummaryCard label="BUY" value={`${data.items.filter((r) => r.action === 'BUY').length}`} color="text-red-400" />
          <SummaryCard label="SELL" value={`${data.items.filter((r) => r.action === 'SELL').length}`} color="text-blue-400" />
          <SummaryCard label="실패" value={`${data.items.filter((r) => (r.result || '').startsWith('FAILED') || (r.result || '').startsWith('ERROR')).length}`} color="text-yellow-400" />
        </div>
      )}

      {/* 일별 막대 차트 */}
      {dailyCounts.length > 0 && (
        <div className="p-4 bg-surface rounded">
          <h2 className="text-lg font-bold mb-3">📊 일별 거래 (BUY/SELL/CANCEL stacked)</h2>
          <svg width="100%" height={160} viewBox={`0 0 800 160`}>
            {dailyCounts.map((d, i) => {
              const x = 30 + (i / Math.max(dailyCounts.length, 1)) * 750
              const w = Math.max(8, 750 / dailyCounts.length - 4)
              const total = d.BUY + d.SELL + d.CANCEL
              const h_total = (total / maxCount) * 120
              const h_buy = (d.BUY / Math.max(total, 1)) * h_total
              const h_sell = (d.SELL / Math.max(total, 1)) * h_total
              const h_cancel = h_total - h_buy - h_sell
              const yTop = 140 - h_total
              return (
                <g key={i}>
                  <rect x={x} y={yTop} width={w} height={h_buy} fill="#FF231F" />
                  <rect x={x} y={yTop + h_buy} width={w} height={h_sell} fill="#3691FF" />
                  <rect x={x} y={yTop + h_buy + h_sell} width={w} height={h_cancel} fill="#999" />
                  <text x={x + w / 2} y={155} fontSize={8} fill="#999" textAnchor="middle">
                    {d.date.slice(5)}
                  </text>
                </g>
              )
            })}
            <line x1={28} x2={28 + 750} y1={140} y2={140} stroke="#444" strokeWidth={0.5} />
          </svg>
        </div>
      )}

      {/* 상세 테이블 */}
      <div>
        <h2 className="text-lg font-bold mb-3">📜 상세 기록 ({data?.count || 0})</h2>
        {loading ? (
          <div className="text-text-muted">로딩 중...</div>
        ) : !data?.items.length ? (
          <div className="text-text-muted">기록 없음</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-text-muted">
                <tr className="border-b border-borderDark">
                  <th className="text-left p-2">시각 (UTC)</th>
                  <th className="text-left p-2">User</th>
                  <th className="text-left p-2">Action</th>
                  <th className="text-left p-2">종목</th>
                  <th className="text-right p-2">수량</th>
                  <th className="text-right p-2">가격</th>
                  <th className="text-left p-2">결과</th>
                  <th className="text-left p-2">전략 / venue</th>
                </tr>
              </thead>
              <tbody>
                {data.items.slice(0, 200).map((r, i) => {
                  const failed = (r.result || '').startsWith('FAILED') || (r.result || '').startsWith('ERROR')
                  return (
                    <tr key={i} className={`border-b border-borderDark ${failed ? 'bg-red-900/20' : ''}`}>
                      <td className="p-2 text-text-muted whitespace-nowrap">{r.timestamp?.slice(0, 19).replace('T', ' ')}</td>
                      <td className="p-2">#{r.user_id}</td>
                      <td className={`p-2 font-semibold ${r.action === 'BUY' ? 'text-red-400' : r.action === 'SELL' ? 'text-blue-400' : ''}`}>
                        {r.action}
                      </td>
                      <td className="p-2">{r.symbol}</td>
                      <td className="p-2 text-right">{r.qty.toLocaleString()}</td>
                      <td className="p-2 text-right">{r.price.toLocaleString()}</td>
                      <td className={`p-2 ${failed ? 'text-yellow-400' : 'text-green-400'}`}>
                        {(r.result || '').slice(0, 40)}
                      </td>
                      <td className="p-2 text-text-muted">{r.strategy || '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="p-3 bg-surface rounded text-xs text-text-muted italic">
        ⚠️ 본 감사 로그는 변경 불가능 (append-only). 자본시장법 compliance 증빙 용도이며 영구 보관됩니다.
      </div>
    </div>
  )
}

function SummaryCard({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="p-4 bg-surface rounded">
      <div className="text-xs text-text-muted">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color || ''}`}>{value}</div>
    </div>
  )
}
