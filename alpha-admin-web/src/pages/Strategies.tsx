import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import { LoadingSpinner, ErrorMessage } from '../components/QueryWrapper'
import { useStrategies } from '../hooks/useStrategies'

/**
 * Strategies — 전략관리
 *
 * ★§178 정직 원칙 — 가짜 전략 성과 제거됨★
 *   과거 이 페이지는 API 연동 없이 하드코딩된 전략 5종을 표로 렌더링했다:
 *     모멘텀 전략(사용자 342명·승률 65.2%·평균수익 +1.8%),
 *     역추세 전략(218명·58.7%·+1.2%), 변동성 돌파(156명·72.1%·+2.4%),
 *     골든크로스(89명·54.3%·+0.9%), AI 추천(423명·68.5%·+2.1%)
 *   실재하지 않는 승률·평균수익을 실적처럼 보여주는 것은 §178 위반이며
 *   수익률 오인 소지가 있다. 이제 /api/admin/strategy 응답만 표시한다.
 *   API 가 주지 않는 '사용자 수'는 컬럼에서 제외했다(추정치 금지).
 */
export default function Strategies() {
  const { data, isLoading, isError, error } = useStrategies()
  const strategies = data ?? []

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🧠"
        title="전략관리"
        subtitle={
          isLoading
            ? '전략 데이터를 불러오는 중…'
            : isError
              ? '전략 데이터를 불러오지 못했습니다'
              : `운영 전략 ${strategies.length}종 · 승률·누적수익 (관리자 API 기준)`
        }
      />

      {isLoading ? (
        <LoadingSpinner />
      ) : isError ? (
        <ErrorMessage message={error?.message || '전략 API 응답 실패 — 백엔드 상태를 확인하세요.'} />
      ) : (
        <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
          {strategies.length === 0 ? (
            <EmptyState icon="📭" title="등록된 전략이 없습니다" description="관리자 API 가 전략을 반환하지 않았습니다." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                    <th className="px-5 py-3">전략명</th>
                    <th className="px-5 py-3">유형</th>
                    <th className="px-5 py-3 text-right">승률</th>
                    <th className="px-5 py-3 text-right">누적수익률</th>
                    <th className="px-5 py-3 text-right">거래수</th>
                    <th className="px-5 py-3">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {strategies.map((s, i) => {
                    const perf = s.performance
                    return (
                      <tr
                        key={s.id}
                        className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}
                      >
                        <td className="px-5 py-3 font-medium text-slate-200">{s.name}</td>
                        <td className="px-5 py-3 text-slate-400 text-xxs">{s.strategy_type || '—'}</td>
                        <td className="px-5 py-3 text-right tabular-nums font-medium">
                          {perf?.win_rate != null ? (
                            <span className={perf.win_rate >= 60 ? 'text-profit' : 'text-warn'}>{perf.win_rate.toFixed(1)}%</span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right tabular-nums font-semibold">
                          {perf?.total_return != null ? (
                            <span className={perf.total_return >= 0 ? 'text-profit' : 'text-loss'}>
                              {perf.total_return >= 0 ? '+' : ''}
                              {perf.total_return.toFixed(2)}%
                            </span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right tabular-nums text-slate-300">
                          {perf?.trade_count != null ? perf.trade_count.toLocaleString() : '—'}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xxs font-bold border ${
                              s.is_active
                                ? 'bg-profit/15 text-profit border-profit/30'
                                : 'bg-slate-600/20 text-slate-400 border-slate-600/40'
                            }`}
                          >
                            {s.is_active ? '활성' : '중지'}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
