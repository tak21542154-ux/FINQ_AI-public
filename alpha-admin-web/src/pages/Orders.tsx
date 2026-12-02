import { useRealtimeOrders } from '../hooks/useOrders'
import { LoadingSpinner, ErrorMessage } from '../components/QueryWrapper'

export default function Orders() {
  const { data, isLoading, isError } = useRealtimeOrders(100)

  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorMessage />

  const orders = data || []
  const executed = orders.filter((o) => o.status === 'EXECUTED').length
  const pending  = orders.filter((o) => o.status === 'PENDING').length
  const partial  = orders.filter((o) => o.status === 'PARTIAL').length
  const cancelled = orders.filter((o) => o.status === 'CANCELLED').length

  return (
    <div className="p-6 flex flex-col gap-4">
      {/* 헤더 */}
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">주문 관리</h1>
          <p className="text-xs text-slate-500 mt-1">실시간 주문 — 자동 갱신 10초</p>
        </div>
        <span className="flex items-center gap-1.5 text-xxs text-profit font-bold">
          <span className="w-1.5 h-1.5 bg-profit rounded-full animate-pulse" />
          LIVE
        </span>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-4 gap-4">
        <KPI label="체결" value={executed}  accent="from-emerald-500 to-green-600" icon="✓" />
        <KPI label="부분체결" value={partial} accent="from-blue-500 to-blue-700" icon="◐" />
        <KPI label="미체결" value={pending}  accent="from-amber-500 to-orange-600" icon="⌛" />
        <KPI label="취소"  value={cancelled} accent="from-slate-500 to-slate-700"  icon="✕" />
      </div>

      {/* 테이블 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xxs text-slate-500 uppercase tracking-wider bg-navy-850">
                <th className="p-3 font-bold">주문번호</th>
                <th className="p-3 font-bold">회원</th>
                <th className="p-3 font-bold">종목</th>
                <th className="p-3 font-bold">구분</th>
                <th className="p-3 font-bold text-right">수량</th>
                <th className="p-3 font-bold text-right">가격</th>
                <th className="p-3 font-bold">상태</th>
                <th className="p-3 font-bold">시간</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const isBuy = o.order_type === '매수'
                return (
                  <tr key={o.order_number} className="border-b border-navy-700/50 hover:bg-navy-750 transition-colors">
                    <td className="p-3 text-slate-500 font-mono text-xxs">{o.order_number.slice(-8)}</td>
                    <td className="p-3 font-medium text-slate-200">{o.username}</td>
                    <td className="p-3 text-slate-300">{o.stock_name}</td>
                    <td className="p-3">
                      <span className={`text-xxs font-bold px-2 py-0.5 rounded ${
                        isBuy ? 'bg-loss/15 text-loss border border-loss/30' : 'bg-alpha-red/15 text-alpha-red-bright border border-alpha-red/30'
                      }`}>
                        {o.order_type}
                      </span>
                    </td>
                    <td className="p-3 text-right text-slate-300 font-mono tabular-nums">{o.order_quantity.toLocaleString()}주</td>
                    <td className="p-3 text-right text-slate-300 font-mono tabular-nums">{o.order_price.toLocaleString()}</td>
                    <td className="p-3">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="p-3 text-xxs text-slate-500 font-mono">
                      {new Date(o.created_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </td>
                  </tr>
                )
              })}
              {orders.length === 0 && (
                <tr><td colSpan={8} className="p-12 text-center text-slate-500 text-xs">주문 내역이 없습니다</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function KPI({ label, value, accent, icon }: { label: string; value: number; accent: string; icon: string }) {
  return (
    <div className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 transition-all shadow-card overflow-hidden">
      <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${accent}`} />
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xxs text-slate-500 font-bold tracking-wider uppercase mb-2">{label}</div>
          <div className="text-2xl font-extrabold text-white tabular-nums">{value.toLocaleString()}</div>
        </div>
        <div className={`w-9 h-9 rounded-lg bg-gradient-to-br ${accent} flex items-center justify-center text-base font-bold text-white shadow-lg`}>
          {icon}
        </div>
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    EXECUTED:  { label: '체결',   cls: 'bg-profit/15 text-profit border-profit/30' },
    PENDING:   { label: '미체결', cls: 'bg-warn/15 text-warn border-warn/30' },
    PARTIAL:   { label: '부분체결', cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
    CANCELLED: { label: '취소',   cls: 'bg-slate-600/20 text-slate-400 border-slate-600/40' },
  }
  const s = map[status] || { label: status, cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30' }
  return <span className={`text-xxs font-bold px-2 py-0.5 rounded-full border ${s.cls}`}>{s.label}</span>
}
