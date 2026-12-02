import { useState } from 'react'
import { useGnuMembers } from '../hooks/useGnuboard'
import { useHealth } from '../hooks/useHealth'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

function ConnectionPill() {
  const { status } = useHealth()
  const cfg = {
    online: { dot: 'status-dot--online', box: 'bg-profit/10 border-profit/30 text-profit', label: '실시간 연결됨' },
    offline: { dot: 'status-dot--offline', box: 'bg-loss/10 border-loss/30 text-loss', label: '연결 끊김' },
    checking: { dot: 'status-dot--degraded', box: 'bg-amber-500/10 border-amber-500/30 text-amber-400', label: '연결 확인 중…' },
  }[status]
  return (
    <div className={`flex items-center gap-1.5 border rounded-full px-2.5 py-1 text-xxs font-medium ${cfg.box}`}>
      <span className={`status-dot ${cfg.dot}`} />
      {cfg.label}
    </div>
  )
}

const SNS_STYLE: Record<string, string> = {
  kakao: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30',
  naver: 'bg-green-500/15 text-green-400 border-green-500/30',
  google: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
}

export default function HomepageMembers() {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')

  const { data, isLoading, isError } = useGnuMembers(page, 20, search)

  const handleSearch = () => {
    setSearch(searchInput)
    setPage(1)
  }

  const items = data?.items || []
  const total = data?.total || 0
  const totalPages = data?.total_pages || 1

  const snsCount = (sns: string) => items.filter((m) => m.sns === sns).length
  const mappedCount = items.filter((m) => m.mb_level > 1).length

  const stats = [
    { label: '전체 회원', value: total.toLocaleString(), icon: '👥', accent: 'from-cyan-500 to-blue-600' },
    { label: '카카오', value: snsCount('kakao').toLocaleString(), icon: '💛', accent: 'from-yellow-400 to-amber-500' },
    { label: '네이버', value: snsCount('naver').toLocaleString(), icon: '💚', accent: 'from-emerald-500 to-green-600' },
    { label: '구글', value: snsCount('google').toLocaleString(), icon: '🔵', accent: 'from-sky-500 to-blue-600' },
    { label: '알파 매핑', value: mappedCount.toLocaleString(), icon: '🔗', accent: 'from-alpha-red to-red-700' },
  ]

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🌐"
        title="홈페이지 회원"
        subtitle="그누보드 회원 DB · /api/gnuboard/members 실시간 연동"
        actions={<ConnectionPill />}
      />

      {/* ── 통계 카드 ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 mb-6">
        {stats.map((s) => (
          <div
            key={s.label}
            className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 hover:-translate-y-0.5 transition-all shadow-card overflow-hidden"
          >
            <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${s.accent}`} />
            <div className="flex items-start justify-between mb-3">
              <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase">{s.label}</p>
              <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${s.accent} flex items-center justify-center text-base shadow-lg`}>
                {s.icon}
              </div>
            </div>
            <p className="text-2xl font-extrabold text-white tabular-nums">{isLoading ? '…' : s.value}</p>
            <p className="text-xxs mt-1.5 text-slate-400 font-medium">현재 페이지 기준</p>
          </div>
        ))}
      </div>

      {/* ── 검색 ── */}
      <div className="flex gap-2 mb-4">
        <div className="relative flex-1 max-w-md">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm pointer-events-none">🔍</span>
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="아이디 / 이름 / 이메일 검색…"
            className="w-full bg-navy-900 border border-navy-700 rounded-lg pl-9 pr-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-alpha-red transition-all"
          />
        </div>
        <button
          onClick={handleSearch}
          className="px-5 py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-alpha-red to-red-700 hover:brightness-110 active:scale-[0.98] transition-all shadow-glow-red"
        >
          검색
        </button>
        {search && (
          <button
            onClick={() => {
              setSearch('')
              setSearchInput('')
              setPage(1)
            }}
            className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-400 bg-navy-800 border border-navy-700 hover:bg-navy-700 hover:text-white transition"
          >
            초기화
          </button>
        )}
      </div>

      {/* ── 테이블 ── */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : isError ? (
          <EmptyState
            icon="⚠️"
            title="회원 목록을 불러올 수 없습니다"
            description="백엔드 프록시(/api/gnuboard/members) 연결 상태를 확인해 주세요."
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon="📭"
            title={search ? '검색 결과가 없습니다' : '표시할 회원이 없습니다'}
            description={search ? `'${search}' 와(과) 일치하는 회원을 찾지 못했습니다.` : '아직 가입한 홈페이지 회원이 없습니다.'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                  <th className="px-5 py-3">아이디</th>
                  <th className="px-5 py-3">이름</th>
                  <th className="px-5 py-3">이메일</th>
                  <th className="px-5 py-3">SNS</th>
                  <th className="px-5 py-3 text-right">레벨</th>
                  <th className="px-5 py-3 text-right">포인트</th>
                  <th className="px-5 py-3">가입일</th>
                  <th className="px-5 py-3">최근접속</th>
                </tr>
              </thead>
              <tbody>
                {items.map((m, i) => (
                  <tr
                    key={m.mb_id}
                    className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}
                  >
                    <td className="px-5 py-3 font-medium text-slate-200">{m.mb_id}</td>
                    <td className="px-5 py-3 text-slate-300">{m.mb_name || '—'}</td>
                    <td className="px-5 py-3 text-slate-500">{m.mb_email || '—'}</td>
                    <td className="px-5 py-3">
                      {m.sns ? (
                        <span className={`px-2 py-0.5 rounded-full text-xxs font-medium border ${SNS_STYLE[m.sns] || 'bg-navy-700 text-slate-400 border-navy-600'}`}>
                          {m.sns}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-300">{m.mb_level}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-300">{m.mb_point.toLocaleString()}</td>
                    <td className="px-5 py-3 text-xxs text-slate-500 tabular-nums">{m.mb_datetime?.slice(0, 10) || '—'}</td>
                    <td className="px-5 py-3 text-xxs text-slate-500 tabular-nums">{m.mb_last_login?.slice(0, 10) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── 페이지네이션 ── */}
      {!isLoading && !isError && items.length > 0 && totalPages > 1 && (
        <div className="flex justify-center items-center gap-1.5 mt-5">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="w-8 h-8 rounded-lg text-sm text-slate-400 hover:bg-navy-700 disabled:opacity-30 disabled:hover:bg-transparent transition"
          >
            ‹
          </button>
          {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              onClick={() => setPage(p)}
              className={`w-8 h-8 rounded-lg text-sm font-medium transition ${
                p === page
                  ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
                  : 'text-slate-400 hover:bg-navy-700'
              }`}
            >
              {p}
            </button>
          ))}
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="w-8 h-8 rounded-lg text-sm text-slate-400 hover:bg-navy-700 disabled:opacity-30 disabled:hover:bg-transparent transition"
          >
            ›
          </button>
        </div>
      )}
    </div>
  )
}
