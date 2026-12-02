import { useState } from 'react'
import { useGnuStats, type GnuStats } from '../hooks/useGnuboard'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

export default function HomepageStats() {
  const [period, setPeriod] = useState<'7' | '14' | '30'>('30')
  const { data, isLoading, isError } = useGnuStats(period)

  const stats: GnuStats = data || {
    total_members: 0,
    today_visitors: 0,
    total_pageviews: 0,
    total_posts: 0,
    sns_breakdown: [],
    board_stats: [],
    daily_visitors: [],
  }

  const MAX_VIS = Math.max(...stats.daily_visitors.map((d) => d.visitors), 1)

  const periodBtn = (active: boolean) =>
    `px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all ${
      active
        ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
        : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white hover:bg-navy-700'
    }`

  const kpis = [
    { label: '총 회원', value: stats.total_members, accent: 'from-cyan-500 to-blue-600', icon: '👥' },
    { label: '오늘 방문', value: stats.today_visitors, accent: 'from-alpha-red to-red-700', icon: '👣' },
    { label: '누적 PV', value: stats.total_pageviews, accent: 'from-amber-500 to-orange-600', icon: '📄' },
    { label: '총 게시글', value: stats.total_posts, accent: 'from-violet-500 to-purple-600', icon: '✍️' },
  ]

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="📊"
        title="홈페이지 통계"
        subtitle="방문·회원·게시판 활동 추이"
        actions={
          <div className="flex gap-2">
            {(['7', '14', '30'] as const).map((p) => (
              <button key={p} onClick={() => setPeriod(p)} className={periodBtn(period === p)}>
                {p}일
              </button>
            ))}
          </div>
        }
      />

      {isError && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 홈페이지 통계를 불러오지 못했습니다 — 그누보드 연동 상태를 확인해 주세요.
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner />
      ) : (
        <>
          {/* 회원/방문 KPI */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {kpis.map((s) => (
              <div
                key={s.label}
                className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 hover:-translate-y-0.5 transition-all shadow-card overflow-hidden"
              >
                <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${s.accent}`} />
                <div className="flex items-start justify-between mb-3">
                  <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase">{s.label}</p>
                  <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${s.accent} flex items-center justify-center text-base shadow-lg`}>{s.icon}</div>
                </div>
                <p className="text-2xl font-extrabold text-white tabular-nums">{s.value.toLocaleString()}</p>
              </div>
            ))}
          </div>

          {/* 일일 방문자 차트 */}
          <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5 mb-6">
            <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">📈 일일 방문자 추이 ({period}일)</h3>
            {stats.daily_visitors.length === 0 ? (
              <EmptyState icon="📭" title="방문 데이터가 없습니다" description="선택한 기간에 집계된 방문 기록이 없습니다." />
            ) : (
              <div className="h-48 flex items-end gap-1">
                {stats.daily_visitors.map((d) => {
                  const h = (d.visitors / MAX_VIS) * 180
                  return (
                    <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group">
                      <div
                        className="w-full bg-gradient-to-t from-alpha-red/50 to-alpha-red group-hover:from-alpha-red group-hover:to-red-400 rounded-t transition-all"
                        style={{ height: `${h}px` }}
                        title={`${d.date}: ${d.visitors}`}
                      />
                      <span className="text-[9px] text-slate-500 truncate w-full text-center tabular-nums">{d.date.slice(5)}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* SNS 분포 · 게시판 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5">
              <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">📱 SNS 로그인 분포</h3>
              {stats.sns_breakdown.length === 0 ? (
                <EmptyState icon="📭" title="SNS 로그인 데이터 없음" />
              ) : (
                <div className="space-y-3">
                  {stats.sns_breakdown.map((s) => (
                    <div key={s.sns} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {s.sns === 'kakao' && <span>💛</span>}
                        {s.sns === 'naver' && <span>💚</span>}
                        {s.sns === 'google' && <span>🔵</span>}
                        <span className="capitalize text-sm text-slate-300">{s.sns}</span>
                      </div>
                      <span className="font-bold text-slate-200 tabular-nums">{s.count}명</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-5">
              <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">📊 게시판 현황</h3>
              {stats.board_stats.length === 0 ? (
                <EmptyState icon="📭" title="게시판 데이터 없음" />
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {stats.board_stats.map((b) => (
                    <div key={b.board} className="flex items-center justify-between py-1">
                      <span className="text-sm text-slate-300 truncate flex-1">{b.board}</span>
                      <span className="text-xxs text-slate-500 tabular-nums">{b.count}개</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
