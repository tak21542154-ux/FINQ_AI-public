import RealtimeChart from '../components/RealtimeChart'
import { useAdminStats } from '../hooks/useAdminStats'
import { useRealtimeOrders } from '../hooks/useOrders'
import { useBrokerStatus } from '../hooks/useBrokerStatus'
import { useHealth } from '../hooks/useHealth'

/* ══════════════════════════════════════════════════════════
   SYSTEM STATUS DOT
══════════════════════════════════════════════════════════ */
type Status = 'online' | 'degraded' | 'offline' | 'unknown'
function StatusDot({ status }: { status: Status }) {
  const colors: Record<Status, string> = {
    online: '#10b981',
    degraded: '#f59e0b',
    offline: '#ef4444',
    unknown: '#64748b',
  }
  const labels: Record<Status, string> = { online: '정상', degraded: '지연', offline: '오프라인', unknown: '알수없음' }
  return (
    <span className="flex items-center gap-1.5 text-xs" style={{ color: colors[status] }}>
      <span
        className={`w-2 h-2 rounded-full inline-block ${status === 'online' || status === 'degraded' ? 'animate-pulse' : ''}`}
        style={{ background: colors[status] }}
      />
      {labels[status]}
    </span>
  )
}

const DASH = '—'

/* ══════════════════════════════════════════════════════════
   MAIN DASHBOARD — 실제 API 값만 표시. 없으면 "데이터 없음".
══════════════════════════════════════════════════════════ */
export default function Dashboard() {
  // ── 백엔드 연결상태 ──
  const { status: backendStatus } = useHealth()

  // ── API 데이터 ──
  const { data: apiStats, isLoading: statsLoading, isError: statsError } = useAdminStats()
  const { data: apiOrders, isLoading: ordersLoading } = useRealtimeOrders(20)
  const { data: apiBrokers } = useBrokerStatus()

  const formatMoney = (n: number) =>
    n >= 1e9 ? `₩${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `₩${(n / 1e6).toFixed(1)}M` : `₩${n.toLocaleString()}`

  // 실제 값 또는 데이터 없음(—)
  const totalOrders = apiStats?.total_orders != null ? apiStats.total_orders.toLocaleString() + '건' : DASH
  const activeUsers = apiStats?.active_users != null ? apiStats.active_users.toLocaleString() + '명' : DASH
  const totalStrategies = apiStats?.total_strategies != null ? `${apiStats.total_strategies.toLocaleString()}개 전략` : DASH
  const totalVolume = apiStats?.total_trade_volume != null ? formatMoney(apiStats.total_trade_volume) : DASH
  const totalUsers = apiStats?.total_users != null ? apiStats.total_users.toLocaleString() + '명' : DASH

  const orders = apiOrders ?? []

  const backendBadge = {
    online:   { cls: 'bg-profit/10 border-profit/30 text-profit', label: '● 백엔드 연결됨' },
    offline:  { cls: 'bg-loss/10 border-loss/30 text-loss',       label: '● 백엔드 연결 끊김' },
    checking: { cls: 'bg-amber-500/10 border-amber-500/30 text-amber-400', label: '● 연결 확인 중…' },
  }[backendStatus]

  return (
    <div className="min-h-screen text-slate-100 p-6">

      {/* ── Header ── */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">실시간 대시보드</h2>
          <p className="text-xs text-slate-500 mt-0.5">백엔드 API 기준 · 30초 자동 동기화</p>
        </div>
        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium ${backendBadge.cls}`}>
          {backendBadge.label}
        </div>
      </div>

      {/* ── 백엔드 끊김 경고 배너 ── */}
      {backendStatus === 'offline' && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-loss/10 border border-loss/40 text-loss">
          ⚠️ 백엔드에 연결할 수 없습니다. 아래 지표는 최신 값이 아닐 수 있습니다.
        </div>
      )}
      {statsError && backendStatus !== 'offline' && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          통계 API 응답 오류 — 일부 지표를 불러오지 못했습니다.
        </div>
      )}

      {/* ── KPI Cards (실제 API 값) ── */}
      <div className="grid grid-cols-4 gap-4 mb-5">
        {[
          { label: '오늘 거래 수',   value: statsLoading ? '…' : totalOrders,     sub: `전체 회원 ${statsLoading ? '…' : totalUsers}`, accent: 'from-cyan-500 to-blue-600',     icon: '📊' },
          { label: '활성 사용자',    value: statsLoading ? '…' : activeUsers,      sub: '최근 활동 기준',                              accent: 'from-emerald-500 to-green-600', icon: '👥' },
          { label: '운영 전략',      value: statsLoading ? '…' : totalStrategies,  sub: '등록 전략 수',                                accent: 'from-rose-500 to-pink-600',     icon: '💹' },
          { label: '누적 거래금액',  value: statsLoading ? '…' : totalVolume,      sub: '전체 체결 기준',                              accent: 'from-violet-500 to-purple-600', icon: '💰' },
        ].map(card => (
          <div
            key={card.label}
            className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 hover:-translate-y-0.5 transition-all shadow-card overflow-hidden group"
          >
            <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${card.accent}`} />
            <div className="flex items-start justify-between mb-3">
              <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase">{card.label}</p>
              <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${card.accent} flex items-center justify-center text-base shadow-lg`}>
                {card.icon}
              </div>
            </div>
            <p className="text-2xl font-extrabold text-white tabular-nums">{card.value}</p>
            <p className="text-xxs mt-1.5 text-slate-400 font-medium">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* ── Bottom Row: Order Feed + System Status ── */}
      <div className="grid grid-cols-3 gap-4">

        {/* Realtime order feed (실제 주문) */}
        <div className="col-span-2 rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-navy-700">
            <h3 className="text-sm font-semibold text-slate-300">⚡ 실시간 주문 피드</h3>
            {backendStatus === 'online' ? (
              <span className="flex items-center gap-1.5 text-xxs text-profit font-bold">
                <span className="w-1.5 h-1.5 bg-profit rounded-full animate-pulse inline-block" />
                LIVE
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xxs text-slate-500 font-bold">
                <span className="w-1.5 h-1.5 bg-slate-500 rounded-full inline-block" />
                OFFLINE
              </span>
            )}
          </div>
          <div className="overflow-auto" style={{ maxHeight: 380 }}>
            {ordersLoading ? (
              <div className="p-8 text-center text-sm text-slate-500">불러오는 중…</div>
            ) : orders.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">📭 표시할 주문이 없습니다.</div>
            ) : (
              orders.map((o, i) => {
                const isBuy = o.order_type?.includes('매수') || o.order_type?.toLowerCase() === 'buy'
                const isSell = o.order_type?.includes('매도') || o.order_type?.toLowerCase() === 'sell'
                const price = o.executed_price ?? o.order_price
                const qty = o.executed_quantity || o.order_quantity
                return (
                  <div
                    key={o.order_number || i}
                    className="flex items-center justify-between px-4 py-2.5 text-sm border-b transition-all"
                    style={{ borderColor: '#1e1e3a', background: i === 0 ? 'rgba(0,229,255,0.04)' : 'transparent' }}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                        style={{ background: '#2a2a4a' }}
                      >
                        {(o.username || '?')[0]}
                      </div>
                      <div>
                        <span className="font-medium text-gray-200">{o.username || `#${o.user_id}`}</span>
                        <span className="text-gray-500 text-xs ml-2">{o.status}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-right">
                      <span
                        className="text-xs font-semibold px-2 py-0.5 rounded"
                        style={{
                          background: isBuy ? 'rgba(239,68,68,0.15)' : isSell ? 'rgba(59,130,246,0.15)' : 'rgba(245,158,11,0.15)',
                          color: isBuy ? '#ef4444' : isSell ? '#3b82f6' : '#f59e0b',
                        }}
                      >
                        {o.order_type}
                      </span>
                      <div className="text-right">
                        <p className="text-gray-300 text-xs font-medium">{o.stock_name || o.stock_code}</p>
                        <p className="text-gray-500 text-xs">{qty?.toLocaleString()}주 · {price?.toLocaleString()}원</p>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* System Status (실제 브로커 상태) */}
        <div className="rounded-xl p-4 bg-navy-800 border border-navy-700 shadow-card">
          <h3 className="text-sm font-semibold text-slate-300 mb-4">🖥️ 시스템 상태</h3>
          <div className="space-y-3">
            {/* 백엔드 자체 상태 */}
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-300">백엔드 API</span>
              <StatusDot status={backendStatus === 'online' ? 'online' : backendStatus === 'checking' ? 'degraded' : 'offline'} />
            </div>
            {/* 브로커별 상태 (실제 API) */}
            {apiBrokers && apiBrokers.length > 0 ? (
              apiBrokers.map((b) => {
                const st: Status =
                  b.status === 'connected' || b.status === 'online' ? 'online'
                  : b.status === 'error' || b.status === 'offline' || b.status === 'disconnected' ? 'offline'
                  : b.status === 'degraded' ? 'degraded'
                  : 'unknown'
                return (
                  <div key={b.broker} className="flex items-center justify-between">
                    <span className="text-sm text-gray-300">{b.broker}</span>
                    <StatusDot status={st} />
                  </div>
                )
              })
            ) : (
              <div className="text-xs text-slate-500 py-2">브로커 상태 데이터 없음</div>
            )}
          </div>

          {/* 오늘 거래량 분포 — 데이터 소스 없음: 명시적 빈 상태 */}
          <div className="mt-6 pt-4 border-t border-navy-700">
            <p className="text-xs text-slate-500 mb-2">오늘 거래량 분포</p>
            {apiStats?.total_orders ? (
              <RealtimeChart
                data={[{ label: '누적', value: apiStats.total_orders }]}
                type="bar"
                color="#7c3aed"
                height={100}
                showGrid={false}
              />
            ) : (
              <div className="text-xs text-slate-600 py-4 text-center">데이터 없음</div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
