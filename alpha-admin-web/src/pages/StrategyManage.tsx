import { useState } from 'react'
import { useStrategies, useUpdateStrategy, type Strategy } from '../hooks/useStrategies'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

/**
 * §178: 성과 지표는 백엔드 목록 API(/api/admin/strategy)가 반환하지 않는다.
 *   과거 이 표는 `s.performance.win_rate.toFixed(1)` 처럼 무조건 값이 있다고 가정하고,
 *   수익률은 항상 `+` 초록, MDD 는 항상 `-` 빨강으로 부호를 하드코딩해
 *   집계되지 않은 값(또는 음수 수익률)을 실적처럼 보여줬다.
 *   값이 없으면 '—' 로 두고, 부호·색은 실제 값으로 판정한다.
 */
const pct = (v: number | null | undefined) => (v == null ? '—' : `${v.toFixed(1)}%`)

export default function StrategyManage() {
  const { data, isLoading, isError } = useStrategies()
  const updateMut = useUpdateStrategy()
  const [editId, setEditId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editType, setEditType] = useState('')

  const handleEdit = (s: Strategy) => {
    setEditId(s.id)
    setEditName(s.name)
    setEditType(s.strategy_type)
  }
  const handleSave = () => {
    if (editId !== null) updateMut.mutate({ id: editId, name: editName, strategy_type: editType }, { onSuccess: () => setEditId(null) })
  }

  const strategies = data || []
  const inputCls = 'bg-navy-900 border border-navy-700 rounded-lg px-2 py-1 text-sm text-white focus:border-alpha-red/50 focus:outline-none focus:ring-1 focus:ring-alpha-red/30 transition'

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="⚙️"
        title="전략 관리"
        subtitle="전략별 성과·승률·MDD 및 운영 상태 관리 (성과 미집계 항목은 — 로 표시)"
      />

      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : isError ? (
          <EmptyState icon="⚠️" title="전략 목록을 불러올 수 없습니다" description="백엔드 연결 상태를 확인한 뒤 다시 시도해 주세요." />
        ) : strategies.length === 0 ? (
          <EmptyState icon="📭" title="등록된 전략이 없습니다" description="운영 중인 전략이 아직 없습니다." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">이름</th>
                  <th className="px-4 py-3">유형</th>
                  <th className="px-4 py-3 text-right">승률</th>
                  <th className="px-4 py-3 text-right">수익률</th>
                  <th className="px-4 py-3 text-right">MDD</th>
                  <th className="px-4 py-3 text-right">거래수</th>
                  <th className="px-4 py-3">상태</th>
                  <th className="px-4 py-3 w-20">작업</th>
                </tr>
              </thead>
              <tbody>
                {strategies.map((s, i) => (
                  <tr
                    key={s.id}
                    className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}
                  >
                    <td className="px-4 py-3 text-slate-500 font-mono text-xxs tabular-nums">#{s.id}</td>
                    {editId === s.id ? (
                      <>
                        <td className="px-4 py-3">
                          <input value={editName} onChange={(e) => setEditName(e.target.value)} className={`${inputCls} w-full`} />
                        </td>
                        <td className="px-4 py-3">
                          <input value={editType} onChange={(e) => setEditType(e.target.value)} className={`${inputCls} w-24`} />
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-3 font-medium text-slate-200">{s.name}</td>
                        <td className="px-4 py-3">
                          <span className="text-xxs font-medium bg-navy-700 text-slate-300 px-2 py-0.5 rounded-full">{s.strategy_type}</span>
                        </td>
                      </>
                    )}
                    <td className="px-4 py-3 text-right tabular-nums text-slate-300 font-medium">{pct(s.performance?.win_rate)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      {s.performance?.total_return == null ? (
                        <span className="text-slate-600">—</span>
                      ) : (
                        <span className={s.performance.total_return >= 0 ? 'text-profit' : 'text-loss'}>
                          {s.performance.total_return >= 0 ? '+' : ''}
                          {s.performance.total_return.toFixed(1)}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {s.performance?.max_drawdown == null ? (
                        <span className="text-slate-600">—</span>
                      ) : (
                        <span className="text-loss">-{Math.abs(s.performance.max_drawdown).toFixed(1)}%</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-400">
                      {s.performance?.trade_count != null ? s.performance.trade_count.toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xxs font-bold border ${
                          s.is_active ? 'bg-profit/15 text-profit border-profit/30' : 'bg-slate-600/20 text-slate-400 border-slate-600/40'
                        }`}
                      >
                        <span className={`status-dot ${s.is_active ? 'status-dot--online' : 'status-dot--offline'}`} />
                        {s.is_active ? '운영중' : '중지'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {editId === s.id ? (
                        <div className="flex gap-2">
                          <button onClick={handleSave} className="text-xxs font-bold text-profit hover:underline">저장</button>
                          <button onClick={() => setEditId(null)} className="text-xxs font-medium text-slate-400 hover:text-white">취소</button>
                        </div>
                      ) : (
                        <button onClick={() => handleEdit(s)} className="text-xxs font-medium text-loss hover:underline">편집</button>
                      )}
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
