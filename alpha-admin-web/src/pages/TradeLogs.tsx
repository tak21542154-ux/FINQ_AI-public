import { useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import api from '../lib/api'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import { LoadingSpinner } from '../components/QueryWrapper'

// ─────────────────────────────────────────────────────────────
// 백엔드 계약 (get_current_admin 인증)
//   GET /api/admin/trade-logs
//     ?user_id=&instance_id=&symbol=&event=&is_mock=&days=&limit=&offset=
//     → { count, total, filters, limit, offset, items: TradeLog[] }
// §178: 프런트는 실데이터만 표시한다. 값이 없으면 정직한 빈상태.
// ─────────────────────────────────────────────────────────────

interface TradeLog {
  id: number
  user_id: number | null
  event: string
  source: string | null
  side: string | null
  symbol: string | null
  symbol_name: string | null
  qty: number | null
  price: number | null
  filled_qty: number | null
  filled_price: number | null
  order_no: string | null
  broker: string | null
  account_no: string | null
  is_mock: boolean
  status: string | null
  message: string | null
  created_at: string
}

interface TradeLogsResp {
  count: number
  total: number
  filters?: Record<string, unknown>
  limit: number
  offset: number
  items: TradeLog[]
}

type EventFilter =
  | ''
  | 'submit'
  | 'fill'
  | 'entry'
  | 'exit'
  | 'dca'
  | 'half_sell'
  | 'split'
  | 'reject'
  | 'fail'

const EVENT_LABEL: Record<string, string> = {
  submit: '주문접수',
  fill: '체결',
  entry: '진입',
  exit: '청산',
  dca: '분할매수(DCA)',
  half_sell: '절반매도',
  split: '분할',
  reject: '거부',
  fail: '실패',
}

const EVENT_OPTIONS: EventFilter[] = [
  'submit',
  'fill',
  'entry',
  'exit',
  'dca',
  'half_sell',
  'split',
  'reject',
  'fail',
]

const cardCls = 'rounded-xl bg-navy-800 border border-navy-700 shadow-card'
const inputCls =
  'px-3 py-2 bg-navy-900 border border-navy-700 rounded-lg text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-alpha-red/60'

function fmtTime(s: string): string {
  if (!s) return '—'
  const d = new Date(s)
  if (isNaN(d.getTime())) return s.slice(0, 19).replace('T', ' ')
  return d.toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'medium' })
}

const num = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString())

// KRX 관례: 매수=빨강, 매도=파랑
function sideMeta(side: string | null): { label: string; cls: string } {
  const s = (side || '').toLowerCase()
  if (s === 'buy' || s === 'b' || s === 'long' || s === '매수') return { label: '매수', cls: 'text-alpha-red font-bold' }
  if (s === 'sell' || s === 's' || s === 'short' || s === '매도') return { label: '매도', cls: 'text-sky-400 font-bold' }
  return { label: side || '—', cls: 'text-slate-500' }
}

// 이벤트 성격에 따른 배지 색
function eventCls(event: string): string {
  if (event === 'fail' || event === 'reject') return 'bg-loss/15 text-loss border-loss/40'
  if (event === 'fill' || event === 'entry') return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
  if (event === 'exit' || event === 'half_sell') return 'bg-sky-500/15 text-sky-400 border-sky-500/30'
  return 'bg-navy-900 text-slate-300 border-navy-700'
}

export default function TradeLogs() {
  const [userId, setUserId] = useState('')
  const [symbol, setSymbol] = useState('')
  const [event, setEvent] = useState<EventFilter>('')
  const [isMock, setIsMock] = useState<'' | 'true' | 'false'>('')
  const [days, setDays] = useState(7)
  const [limit, setLimit] = useState(50)
  const [offset, setOffset] = useState(0)

  const query = useQuery<TradeLogsResp>({
    queryKey: ['trade-logs', { userId, symbol, event, isMock, days, limit, offset }],
    queryFn: () =>
      api.get('/api/admin/trade-logs', {
        user_id: userId ? Number(userId) : undefined,
        symbol: symbol || undefined,
        event: event || undefined,
        is_mock: isMock === '' ? undefined : isMock,
        days,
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
        icon="📒"
        title="매매 로그"
        subtitle="회원별 시스템트레이딩 주문·체결·진입·청산 이력 · /api/admin/trade-logs"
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
          ⚠️ 매매 로그를 불러오지 못했습니다 — {(query.error as Error)?.message || '서버 연결을 확인하세요.'}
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
            <label className="block text-xxs text-slate-500 font-bold uppercase tracking-wider mb-1">종목</label>
            <input
              type="text"
              value={symbol}
              onChange={(e) => {
                setSymbol(e.target.value)
                resetOffset()
              }}
              placeholder="종목코드"
              className={`${inputCls} w-32`}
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
              {EVENT_OPTIONS.map((ev) => (
                <option key={ev} value={ev}>
                  {EVENT_LABEL[ev]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xxs text-slate-500 font-bold uppercase tracking-wider mb-1">모의여부</label>
            <select
              value={isMock}
              onChange={(e) => {
                setIsMock(e.target.value as '' | 'true' | 'false')
                resetOffset()
              }}
              className={inputCls}
            >
              <option value="">전체</option>
              <option value="true">모의</option>
              <option value="false">실거래</option>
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
            📜 매매 이력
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
          <EmptyState icon="📭" title="매매 로그가 없습니다" description="선택한 조건에 해당하는 매매 기록이 없습니다." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm whitespace-nowrap">
              <thead className="text-xxs text-slate-500 uppercase tracking-wider">
                <tr className="border-b border-navy-700">
                  <th className="text-left font-bold py-2 pr-3">시각</th>
                  <th className="text-left font-bold py-2 pr-3">회원</th>
                  <th className="text-left font-bold py-2 pr-3">source</th>
                  <th className="text-left font-bold py-2 pr-3">event</th>
                  <th className="text-left font-bold py-2 pr-3">종목</th>
                  <th className="text-left font-bold py-2 pr-3">방향</th>
                  <th className="text-right font-bold py-2 pr-3">수량</th>
                  <th className="text-right font-bold py-2 pr-3">가격</th>
                  <th className="text-right font-bold py-2 pr-3">체결가</th>
                  <th className="text-left font-bold py-2 pr-3">주문번호</th>
                  <th className="text-left font-bold py-2 pr-3">모의</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => {
                  const sm = sideMeta(r.side)
                  return (
                    <tr key={r.id} className="border-b border-navy-800/60 hover:bg-navy-750/40">
                      <td className="py-2 pr-3 text-slate-400 tabular-nums">{fmtTime(r.created_at)}</td>
                      <td className="py-2 pr-3 text-slate-300">
                        {r.user_id != null ? <span className="tabular-nums">#{r.user_id}</span> : '—'}
                      </td>
                      <td className="py-2 pr-3 text-slate-400">{r.source || '—'}</td>
                      <td className="py-2 pr-3">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-xxs font-bold border ${eventCls(r.event)}`}>
                          {EVENT_LABEL[r.event] || r.event}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-slate-200">
                        {r.symbol || '—'}
                        {r.symbol_name && <span className="text-slate-500 ml-1.5 text-xxs">{r.symbol_name}</span>}
                      </td>
                      <td className={`py-2 pr-3 ${sm.cls}`}>{sm.label}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-slate-300">
                        {num(r.qty)}
                        {r.filled_qty != null && r.filled_qty !== r.qty && (
                          <span className="text-slate-500 text-xxs"> ({num(r.filled_qty)})</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-slate-300">{num(r.price)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-slate-200 font-semibold">{num(r.filled_price)}</td>
                      <td className="py-2 pr-3 text-slate-500 font-mono text-xxs">{r.order_no || '—'}</td>
                      <td className="py-2 pr-3">
                        {r.is_mock ? (
                          <span className="inline-block px-2 py-0.5 rounded-full text-xxs font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            모의
                          </span>
                        ) : (
                          <span className="inline-block px-2 py-0.5 rounded-full text-xxs font-bold bg-navy-900 text-slate-400 border border-navy-700">
                            실거래
                          </span>
                        )}
                      </td>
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
