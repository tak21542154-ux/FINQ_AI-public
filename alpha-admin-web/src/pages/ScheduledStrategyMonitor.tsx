// 예약 매매 (ScheduledStrategy) 어드민 모니터 (v9.5 — 2026-05-13)
//
// /api/admin/strategies/scheduled — 전체 사용자 예약 매매 + 필터(상태/자산군)
// /api/admin/strategies/scheduled/summary — 통계
// /api/admin/strategies/scheduled/{id}/force-cancel — 관리자 강제 취소
//
// 한국 자본시장법 합법 운영 감사 화면 — 모든 매매가 사용자 사전 동의 기반이며,
// 관리자는 동의 텍스트 + IP + 시각 영속 정보를 확인할 수 있음.

import { useMemo, useState } from 'react'
import {
  useScheduledStrategies,
  useScheduledSummary,
  useForceCancelScheduled,
  type ScheduledStrategy,
} from '../hooks/useScheduledStrategies'
import { LoadingSpinner, ErrorMessage } from '../components/QueryWrapper'

const STATUS_OPTIONS = [
  { v: '', label: '전체' },
  { v: 'pending_entry', label: '진입대기' },
  { v: 'entering', label: '진입중' },
  { v: 'entered', label: '보유중' },
  { v: 'exiting', label: '청산중' },
  { v: 'exited', label: '청산' },
  { v: 'paused', label: '정지(서킷브레이커)' },
  { v: 'expired', label: '만료' },
  { v: 'cancelled', label: '취소' },
]

const ASSET_OPTIONS = [
  { v: '', label: '전체' },
  { v: 'stock', label: '🇰🇷 국내주식' },
  { v: 'us_stock', label: '🇺🇸 해외주식' },
  { v: 'crypto', label: '🪙 코인 KR' },
  { v: 'spot', label: '₿ 코인 현물' },
  { v: 'futures', label: '⚡ 코인 선물' },
]

export default function ScheduledStrategyMonitor() {
  const [status, setStatus] = useState('')
  const [assetClass, setAssetClass] = useState('')
  const [detail, setDetail] = useState<ScheduledStrategy | null>(null)

  const summary = useScheduledSummary()
  const list = useScheduledStrategies({
    status: status || undefined,
    asset_class: assetClass || undefined,
  })
  const cancelMut = useForceCancelScheduled()

  const rows = list.data ?? []
  const s = summary.data

  const aggregate = useMemo(() => {
    let pending = 0
    let entered = 0
    let exited = 0
    let realizedSum = 0
    for (const r of rows) {
      if (r.status === 'pending_entry') pending++
      else if (r.status === 'entered') entered++
      else if (r.status === 'exited') {
        exited++
        realizedSum += r.realized_pnl
      }
    }
    return { pending, entered, exited, realizedSum }
  }, [rows])

  const onForceCancel = async (id: number) => {
    if (!confirm(`정말로 #${id} 를 강제 취소합니까? (사용자에게는 보여집니다)`)) return
    try {
      await cancelMut.mutateAsync(id)
      alert('강제 취소 완료')
    } catch (e: any) {
      alert('실패: ' + (e?.message ?? '알 수 없음'))
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">📅 예약 매매 모니터 (시스템트레이딩)</h2>
        <p className="text-xs text-gray-500">
          한국 자본시장법 §6 합법 — 모든 매매는 사용자 사전 동의 기반
        </p>
      </div>

      {/* 통계 카드 */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        <Kpi label="전체 등록" value={`${s?.total ?? 0}`} sub="건" />
        <Kpi label="진입 대기" value={`${aggregate.pending}`} sub="건" color="text-yellow-400" />
        <Kpi label="보유 중" value={`${aggregate.entered}`} sub="건" color="text-alpha-green" />
        <Kpi label="청산 완료" value={`${aggregate.exited}`} sub="건" />
        <Kpi
          label="누적 실현손익"
          value={`${(s?.total_realized_pnl ?? 0) >= 0 ? '+' : ''}${(s?.total_realized_pnl ?? 0).toFixed(2)}`}
          sub={`평균 ${(s?.avg_realized_pnl_pct ?? 0).toFixed(2)}%`}
          color={(s?.total_realized_pnl ?? 0) >= 0 ? 'text-alpha-green' : 'text-alpha-red'}
        />
      </div>

      {/* 필터 */}
      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <label className="text-sm text-gray-400">상태</label>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="bg-alpha-surface border border-alpha-border rounded px-2 py-1 text-sm"
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>

        <label className="text-sm text-gray-400 ml-3">자산군</label>
        <select
          value={assetClass}
          onChange={(e) => setAssetClass(e.target.value)}
          className="bg-alpha-surface border border-alpha-border rounded px-2 py-1 text-sm"
        >
          {ASSET_OPTIONS.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>

        <span className="text-xs text-gray-500 ml-auto">5초 자동 갱신</span>
      </div>

      {/* 표 */}
      {list.isLoading ? (
        <LoadingSpinner />
      ) : list.isError ? (
        <ErrorMessage />
      ) : rows.length === 0 ? (
        <div className="bg-alpha-surface border border-alpha-border rounded-xl p-10 text-center text-gray-500">
          조건에 맞는 예약 매매가 없습니다.
        </div>
      ) : (
        <div className="bg-alpha-surface border border-alpha-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-navy-900 text-gray-400 text-xs">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">사용자</th>
                <th className="px-3 py-2 text-left">자산/종목</th>
                <th className="px-3 py-2 text-left">진입 조건</th>
                <th className="px-3 py-2 text-right">사이즈</th>
                <th className="px-3 py-2 text-right">TP/SL</th>
                <th className="px-3 py-2 text-center">상태</th>
                <th className="px-3 py-2 text-right">실현손익</th>
                <th className="px-3 py-2 text-left">만료</th>
                <th className="px-3 py-2 text-center">액션</th>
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
                  <td className="px-3 py-2">
                    <div className="font-medium">{r.username || `#${r.user_id}`}</div>
                    {r.email && <div className="text-xs text-gray-500">{r.email}</div>}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <AssetBadge a={r.asset_class} />
                      <span className="font-mono">{r.symbol}</span>
                    </div>
                    {r.symbol_name && (
                      <div className="text-xs text-gray-500">{r.symbol_name}</div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <div>{r.entry_condition_type}</div>
                    {r.entry_condition_type !== 'market' && (
                      <div className="font-mono text-gray-400">@ {r.entry_value.toLocaleString()}</div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-xs">
                    {r.entry_size_value.toLocaleString()}
                    <div className="text-gray-500">{r.entry_size_type}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-xs">
                    <span className="text-alpha-green">+{r.take_profit_pct}%</span>
                    <span className="text-gray-500"> / </span>
                    <span className="text-alpha-red">-{r.stop_loss_pct}%</span>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-xs">
                    {r.status === 'exited' ? (
                      <span className={r.realized_pnl >= 0 ? 'text-alpha-green' : 'text-alpha-red'}>
                        {r.realized_pnl >= 0 ? '+' : ''}
                        {r.realized_pnl.toFixed(2)}
                        <div className="text-gray-500">
                          {r.realized_pnl_pct >= 0 ? '+' : ''}
                          {r.realized_pnl_pct.toFixed(2)}%
                        </div>
                      </span>
                    ) : (
                      <span className="text-gray-600">-</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-gray-500">
                    {r.expires_at ? new Date(r.expires_at).toLocaleDateString() : '-'}
                  </td>
                  <td
                    className="px-3 py-2 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {['pending_entry', 'entered'].includes(r.status) && (
                      <button
                        onClick={() => onForceCancel(r.id)}
                        disabled={cancelMut.isPending}
                        className="text-xs px-2 py-1 bg-red-500/20 text-red-300 border border-red-500/40 rounded hover:bg-red-500/30 disabled:opacity-50"
                      >
                        강제취소
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 상세 모달 */}
      {detail && <DetailModal s={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}

function Kpi({
  label,
  value,
  sub,
  color,
}: {
  label: string
  value: string
  sub?: string
  color?: string
}) {
  return (
    <div className="bg-alpha-surface rounded-xl p-4 border border-alpha-border">
      <p className="text-xs text-gray-400">{label}</p>
      <p className={`text-2xl font-bold ${color ?? ''}`}>{value}</p>
      {sub && <p className="text-xs text-gray-500 mt-1">{sub}</p>}
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    pending_entry: { label: '대기', cls: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40' },
    entering: { label: '진입중', cls: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40' },
    entered: { label: '보유', cls: 'bg-green-500/20 text-green-300 border-green-500/40' },
    exiting: { label: '청산중', cls: 'bg-green-500/20 text-green-300 border-green-500/40' },
    exited: { label: '청산', cls: 'bg-gray-700 text-gray-300 border-gray-600' },
    paused: { label: '정지(서킷브레이커)', cls: 'bg-pink-500/20 text-pink-300 border-pink-500/40' },
    expired: { label: '만료', cls: 'bg-orange-500/20 text-orange-300 border-orange-500/40' },
    cancelled: { label: '취소', cls: 'bg-red-500/20 text-red-300 border-red-500/40' },
  }
  const v = map[status] ?? { label: status, cls: 'bg-gray-800 text-gray-400 border-gray-700' }
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs border ${v.cls}`}>
      {v.label}
    </span>
  )
}

function AssetBadge({ a }: { a: string }) {
  const map: Record<string, string> = {
    stock: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
    us_stock: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    crypto: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    spot: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    futures: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  }
  const label: Record<string, string> = {
    stock: '🇰🇷 주식',
    us_stock: '🇺🇸 해외',
    crypto: '🪙 코인',
    spot: '₿ 현물',
    futures: '⚡ 선물',
  }
  return (
    <span
      className={`inline-block px-1.5 py-0.5 rounded text-[10px] border ${
        map[a] ?? 'bg-gray-700 text-gray-300 border-gray-600'
      }`}
    >
      {label[a] ?? a}
    </span>
  )
}

function DetailModal({ s, onClose }: { s: ScheduledStrategy; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-alpha-surface border border-alpha-border rounded-xl max-w-2xl w-full p-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">예약 매매 #{s.id} 감사 상세</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-2xl">
            ×
          </button>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm mb-4">
          <Row k="사용자" v={`${s.username || s.user_id} (${s.email ?? ''})`} />
          <Row k="인스턴스" v={`#${s.instance_id}`} />
          <Row k="자산군 / 거래소" v={`${s.asset_class} / ${s.venue}`} />
          <Row k="종목" v={`${s.symbol} ${s.symbol_name}`} />
          <Row
            k="진입 조건"
            v={`${s.entry_condition_type}${
              s.entry_condition_type === 'market' ? '' : ` @ ${s.entry_value.toLocaleString()}`
            }`}
          />
          <Row k="사이즈" v={`${s.entry_size_value} ${s.entry_size_type}`} />
          <Row k="TP / SL" v={`+${s.take_profit_pct}% / -${s.stop_loss_pct}%`} />
          {s.trailing_arm_pct && (
            <Row
              k="트레일링"
              v={`arm +${s.trailing_arm_pct}%, dist ${s.trailing_distance_pct}%`}
            />
          )}
          <Row k="시장가 청산" v={s.use_market_exit ? '예' : '아니오'} />
          <Row k="상태" v={s.status} />
          <Row k="만료" v={s.expires_at ?? '-'} />
          {s.status === 'exited' && (
            <>
              {/* 체결가가 '확인된 값'인지 '접수 시점 가정값'인지 구분해 보여준다(§178).
                  어드민이 이 숫자를 확정 체결가로 믿고 CS 대응하면 고객 기록과 어긋난다.
                  미확정은 실패가 아니라 아직 체결 확인이 안 된 것이다. */}
              <Row
                k="진입 체결"
                v={
                  `${s.entry_fill_qty} @ ${s.entry_fill_price}` +
                  (s.entry_fill_confirmed === false ? ' (미확인 — 접수 시점 가정값)' : '')
                }
              />
              <Row k="청산 사유" v={s.exit_reason ?? '-'} />
              <Row
                k="실현 손익"
                v={
                  `${s.realized_pnl.toFixed(2)} (${s.realized_pnl_pct.toFixed(2)}%)` +
                  (s.exit_fill_confirmed === false ? ' ※ 가정 체결가 기준' : '')
                }
              />
            </>
          )}
        </dl>

        <div className="bg-navy-900 rounded-lg p-3 border border-alpha-border">
          <p className="text-xs text-gray-400 mb-2">📜 사용자 사전 동의 감사 기록</p>
          <div className="text-xs text-gray-300 space-y-1">
            <div>
              <span className="text-gray-500">동의 시각:</span> {s.user_consent_at ?? '-'}
            </div>
            <div>
              <span className="text-gray-500">동의 IP:</span> {s.user_consent_ip ?? '-'}
            </div>
            <div className="mt-2">
              <span className="text-gray-500">동의 텍스트:</span>
              <pre className="whitespace-pre-wrap text-[11px] mt-1 bg-black/30 rounded p-2 max-h-32 overflow-y-auto">
                {s.user_consent_text ?? '(없음)'}
              </pre>
            </div>
          </div>
        </div>

        {s.note && (
          <div className="mt-3 text-xs">
            <span className="text-gray-500">메모:</span> {s.note}
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ k, v }: { k: string; v: string | number }) {
  return (
    <>
      <dt className="text-gray-500">{k}</dt>
      <dd className="font-mono">{v}</dd>
    </>
  )
}
