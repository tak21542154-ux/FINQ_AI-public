import { useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import api from '../lib/api'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import { LoadingSpinner } from '../components/QueryWrapper'

// ─────────────────────────────────────────────────────────────
// 백엔드 계약 (get_current_admin 인증)
//   GET /api/admin/access-logs?user_id=&username=&days=&event=&limit=&offset=
//     → { count, total, limit, offset, items: AccessLog[] }
// §178: 프런트는 실데이터만 표시한다. 값이 없으면 정직한 빈상태.
// ─────────────────────────────────────────────────────────────

interface AccessLog {
  user_id: number | null
  username: string | null
  username_tried: string | null
  event: string
  device_type: string | null
  ip_prefix: string | null
  created_at: string
}

interface AccessLogsResp {
  count: number
  total: number
  limit: number
  offset: number
  items: AccessLog[]
}

type EventFilter = '' | 'login' | 'login_fail' | 'token_refresh'

const EVENT_META: Record<string, { label: string; cls: string }> = {
  login: { label: '로그인', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  login_fail: { label: '로그인 실패', cls: 'bg-loss/15 text-loss border-loss/40' },
  token_refresh: { label: '토큰 갱신', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
}

const cardCls = 'rounded-xl bg-navy-800 border border-navy-700 shadow-card'

function fmtTime(s: string): string {
  if (!s) return '—'
  // ISO 문자열을 로컬 한국시간으로 정직하게 표기
  const d = new Date(s)
  if (isNaN(d.getTime())) return s.slice(0, 19).replace('T', ' ')
  return d.toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'medium' })
}

function EventBadge({ event }: { event: string }) {
  const m = EVENT_META[event]
  return (
    <span
      className={`inline-block px-2 py-0.5 rounded-full text-xxs font-bold border ${
        m ? m.cls : 'bg-navy-900 text-slate-400 border-navy-700'
      }`}
    >
      {m ? m.label : event}
    </span>
  )
}

const inputCls =
  'px-3 py-2 bg-navy-900 border border-navy-700 rounded-lg text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-alpha-red/60'

export default function AccessLogs() {
  const [userId, setUserId] = useState('')
  const [username, setUsername] = useState('')
  const [days, setDays] = useState(7)
  const [event, setEvent] = useState<EventFilter>('')
  const [limit, setLimit] = useState(50)
  const [offset, setOffset] = useState(0)

  const query = useQuery<AccessLogsResp>({
    queryKey: ['access-logs', { userId, username, days, event, limit, offset }],
    queryFn: () =>
      api.get('/api/admin/access-logs', {
        user_id: userId ? Number(userId) : undefined,
        username: username || undefined,
        days,
        event: event || undefined,
        limit,
        offset,
      }),
    placeholderData: keepPreviousData,
  })

  const data = query.data
  const items = data?.items ?? []
  const total = data?.total ?? 0
  const pageFrom = total === 0 ? 0 : offset + 1
  const pageTo = offset + items.length
  const canPrev = offset > 0
  const canNext = offset + limit < total

  // 필터 변경 시 첫 페이지로
  const resetOffset = () => setOffset(0)

  const periodBtn = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-sm font-bold transition-all ${
      active
        ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
        : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white hover:bg-navy-700'
    }`

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🔐"
        title="접속 로그"
        subtitle="회원별 로그인·로그인 실패·토큰 갱신 접속 이력 · /api/admin/access-logs"
        actions={
          <div className="flex gap-2">
            {[1, 7, 30, 90].map((d) => (
              <button
                key={d}
                onClick={() => {
                  setDays(d)
                  resetOffset()
                }}
                className={periodBtn(days === d)}
              >
                {d}일
              </button>
            ))}
          </div>
        }
      />

      {query.isError && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-loss/10 border border-loss/40 text-loss">
          ⚠️ 접속 로그를 불러오지 못했습니다 — {(query.error as Error)?.message || '서버 연결을 확인하세요.'}
        </div>
      )}

      {/* ── 필터 ── */}
      <div className={`${cardCls} p-4 mb-5`}>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xxs text-slate-500 font-bold uppercase tracking-wider mb-1">회원 ID</label>
            <input
              type="number"
              value={userId}
              onChange={(e) => {
                setUserId(e.target.value)
                resetOffset()
              }}
              placeholder="전체"
              className={`${inputCls} w-28`}
            />
          </div>
          <div>
            <label className="block text-xxs text-slate-500 font-bold uppercase tracking-wider mb-1">아이디</label>
            <input
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value)
                resetOffset()
              }}
              placeholder="전체"
              className={`${inputCls} w-40`}
            />
          </div>
          <div>
            <label className="block text-xxs text-slate-500 font-bold uppercase tracking-wider mb-1">이벤트</label>
            <select
              value={event}
              onChange={(e) => {
                setEvent(e.target.value as EventFilter)
                resetOffset()
              }}
              className={inputCls}
            >
              <option value="">전체</option>
              <option value="login">로그인</option>
              <option value="login_fail">로그인 실패</option>
              <option value="token_refresh">토큰 갱신</option>
            </select>
          </div>
          <div>
            <label className="block text-xxs text-slate-500 font-bold uppercase tracking-wider mb-1">페이지 크기</label>
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value))
                resetOffset()
              }}
              className={inputCls}
            >
              {[20, 50, 100, 200].map((n) => (
                <option key={n} value={n}>
                  {n}건
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={() => query.refetch()}
            className="px-3.5 py-2 rounded-lg text-sm font-bold bg-navy-800 border border-navy-700 text-slate-300 hover:text-white hover:bg-navy-700 transition"
          >
            🔄 새로고침
          </button>
        </div>
      </div>

      {/* ── 표 ── */}
      <div className={`${cardCls} p-5`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            📜 접속 이력
            {data && (
              <span className="text-xxs text-slate-500 font-normal">
                (총 {total.toLocaleString()}건 중 {pageFrom.toLocaleString()}–{pageTo.toLocaleString()})
              </span>
            )}
          </h3>
        </div>

        {query.isLoading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState icon="📭" title="접속 로그가 없습니다" description="선택한 조건에 해당하는 접속 기록이 없습니다." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xxs text-slate-500 uppercase tracking-wider">
                <tr className="border-b border-navy-700">
                  <th className="text-left font-bold py-2 pr-3">시각</th>
                  <th className="text-left font-bold py-2 pr-3">회원</th>
                  <th className="text-left font-bold py-2 pr-3">이벤트</th>
                  <th className="text-left font-bold py-2 pr-3">기기</th>
                  <th className="text-left font-bold py-2 pr-3">IP 앞자리</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r, i) => {
                  const fail = r.event === 'login_fail'
                  return (
                    <tr
                      key={`${r.created_at}-${i}`}
                      className={`border-b border-navy-800/60 hover:bg-navy-750/40 ${fail ? 'bg-loss/5' : ''}`}
                    >
                      <td className="py-2 pr-3 text-slate-400 tabular-nums whitespace-nowrap">{fmtTime(r.created_at)}</td>
                      <td className="py-2 pr-3">
                        {r.username || r.username_tried ? (
                          <span className={fail ? 'text-loss font-semibold' : 'text-slate-200'}>
                            {r.username || r.username_tried}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                        {r.user_id != null && <span className="text-slate-600 ml-1.5 text-xxs">#{r.user_id}</span>}
                      </td>
                      <td className="py-2 pr-3">
                        <EventBadge event={r.event} />
                      </td>
                      <td className="py-2 pr-3 text-slate-400">{r.device_type || '—'}</td>
                      <td className="py-2 pr-3 text-slate-400 font-mono tabular-nums">{r.ip_prefix || '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ── 페이지네이션 ── */}
        {data && total > 0 && (
          <div className="flex items-center justify-between mt-4 pt-3 border-t border-navy-800">
            <span className="text-xxs text-slate-500 tabular-nums">
              {pageFrom.toLocaleString()}–{pageTo.toLocaleString()} / 총 {total.toLocaleString()}건
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={!canPrev}
                onClick={() => setOffset(Math.max(0, offset - limit))}
                className="px-3 py-1.5 rounded-lg text-sm font-bold bg-navy-800 border border-navy-700 text-slate-300 hover:bg-navy-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                ← 이전
              </button>
              <button
                disabled={!canNext}
                onClick={() => setOffset(offset + limit)}
                className="px-3 py-1.5 rounded-lg text-sm font-bold bg-navy-800 border border-navy-700 text-slate-300 hover:bg-navy-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                다음 →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
