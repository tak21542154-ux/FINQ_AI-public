import { useRealtimeOrders } from '../hooks/useOrders'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

const field = (v: any) => (v === undefined || v === null ? '—' : v)

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    EXECUTED: { label: '체결', cls: 'bg-profit/15 text-profit border-profit/30' },
    PENDING: { label: '미체결', cls: 'bg-warn/15 text-warn border-warn/30' },
    PARTIAL: { label: '부분체결', cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
    CANCELLED: { label: '취소', cls: 'bg-slate-600/20 text-slate-400 border-slate-600/40' },
  }
  const s = map[status] || { label: status, cls: 'bg-slate-600/20 text-slate-400 border-slate-600/40' }
  return <span className={`text-xxs font-bold px-2 py-0.5 rounded-full border ${s.cls}`}>{s.label}</span>
}

export default function TradeMonitor() {
  const { data, isLoading, isError } = useRealtimeOrders(100)

  const orders = data || []

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="📈"
        title="실시간 거래"
        subtitle={<>총 <span className="text-alpha-red-bright font-bold tabular-nums">{orders.length.toLocaleString()}</span>건의 주문 피드 · 실시간 갱신</>}
        actions={
          <span className="flex items-center gap-1.5 text-xxs text-profit font-bold border border-profit/30 bg-profit/10 rounded-full px-2.5 py-1">
            <span className="status-dot status-dot--online" /> LIVE
          </span>
        }
      />

      {isError && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 거래 피드를 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
        </div>
      )}

      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : orders.length === 0 ? (
          <EmptyState icon="📭" title="거래 내역이 없습니다" description="현재 체결·주문 피드에 표시할 거래가 없습니다." />
        ) : (
          <div className="overflow-x-auto max-h-[74vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3">시간</th>
                  <th className="px-4 py-3">회원</th>
                  <th className="px-4 py-3">종목</th>
                  <th className="px-4 py-3">구분</th>
                  <th className="px-4 py-3 text-right">수량</th>
                  <th className="px-4 py-3 text-right">주문가</th>
                  <th className="px-4 py-3 text-right">체결가</th>
                  <th className="px-4 py-3 text-right">체결량</th>
                  <th className="px-4 py-3">상태</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o, i) => (
                  <tr
                    key={o.order_number}
                    className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}
                  >
                    <td className="px-4 py-3 text-xxs text-slate-500 font-mono tabular-nums">
                      {new Date(o.created_at).toLocaleTimeString('ko-KR')}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-200">{o.username}</td>
                    <td className="px-4 py-3 text-slate-300">{o.stock_name}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xxs font-bold px-2 py-0.5 rounded-full border ${
                          o.order_type === '매수'
                            ? 'bg-alpha-red/15 text-alpha-red-bright border-alpha-red/30'
                            : 'bg-loss/15 text-loss border-loss/30'
                        }`}
                      >
                        {o.order_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-300 tabular-nums">{o.order_quantity.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-slate-300 tabular-nums">{field(o.order_price).toLocaleString()}원</td>
                    <td className="px-4 py-3 text-right text-slate-300 tabular-nums">
                      {o.executed_price ? o.executed_price.toLocaleString() + '원' : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-400 tabular-nums">
                      {o.executed_quantity > 0 ? o.executed_quantity.toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={o.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
