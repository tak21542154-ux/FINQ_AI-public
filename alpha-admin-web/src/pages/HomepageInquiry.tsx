import { useState } from 'react'
import { useGnuInquiries, useGnuReplyInquiry } from '../hooks/useGnuboard'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

const inputCls =
  'bg-navy-900 border border-navy-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-alpha-red/50 focus:ring-1 focus:ring-alpha-red/30 transition'

export default function HomepageInquiry() {
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [replyText, setReplyText] = useState('')

  const { data, isLoading, isError } = useGnuInquiries(page, 20, statusFilter, search)
  const replyMut = useGnuReplyInquiry()

  const handleSearch = () => {
    setSearch(searchInput)
    setPage(1)
  }

  const handleReply = () => {
    if (selectedId === null || !replyText.trim()) return
    replyMut.mutate(
      { id: selectedId, reply: replyText, status: 'replied' },
      { onSuccess: () => { setSelectedId(null); setReplyText('') } }
    )
  }

  const items = data?.items || []
  const total = data?.total || 0
  const totalPages = data?.total_pages || 1
  const pending = items.filter((q) => q.status === 'pending').length
  const replied = items.filter((q) => q.status === 'replied').length
  const spam = items.filter((q) => q.status === 'spam').length
  const selected = items.find((q) => q.id === selectedId)

  const kpis = [
    { label: '전체', value: total, icon: '📬', accent: 'from-cyan-500 to-blue-600', color: 'text-white' },
    { label: '대기중', value: pending, icon: '⏳', accent: 'from-amber-500 to-orange-600', color: 'text-warn' },
    { label: '답변완료', value: replied, icon: '✅', accent: 'from-alpha-red to-red-700', color: 'text-profit' },
    { label: '스팸', value: spam, icon: '🚫', accent: 'from-sky-500 to-blue-600', color: 'text-loss' },
  ]

  const filterBtn = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
      active ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red' : 'text-slate-400 hover:bg-navy-700 hover:text-white'
    }`

  const statusBadge = (s: string) =>
    s === 'pending'
      ? 'bg-warn/15 text-warn border-warn/30'
      : s === 'replied'
        ? 'bg-profit/15 text-profit border-profit/30'
        : 'bg-loss/15 text-loss border-loss/30'

  return (
    <div className="p-6 min-h-screen">
      <PageHeader icon="📬" title="체험신청 관리" subtitle="체험 신청·문의 접수 및 답변 관리" />

      {isError && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 문의 내역을 불러오지 못했습니다 — 그누보드 연동 상태를 확인해 주세요.
        </div>
      )}

      {/* 통계 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {kpis.map((s) => (
          <div
            key={s.label}
            className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 transition-all shadow-card overflow-hidden"
          >
            <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${s.accent}`} />
            <div className="flex items-start justify-between mb-3">
              <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase">{s.label}</p>
              <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${s.accent} flex items-center justify-center text-base shadow-lg`}>{s.icon}</div>
            </div>
            <p className={`text-2xl font-extrabold tabular-nums ${s.color}`}>{s.value.toLocaleString()}</p>
          </div>
        ))}
      </div>

      {/* 필터 */}
      <div className="flex gap-2 mb-4 items-center flex-wrap">
        {['', 'pending', 'replied', 'spam'].map((s) => (
          <button key={s} onClick={() => { setStatusFilter(s); setPage(1) }} className={filterBtn(statusFilter === s)}>
            {s === '' ? '전체' : s === 'pending' ? '대기' : s === 'replied' ? '답변완료' : '스팸'}
          </button>
        ))}
        <div className="flex-1" />
        <div className="flex items-center gap-2 bg-navy-800 border border-navy-700 rounded-lg px-3 py-1.5 min-w-56">
          <span className="text-slate-500 text-sm">🔍</span>
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="이름 / 전화번호 / 이메일…"
            className="flex-1 bg-transparent border-0 outline-none text-sm text-white placeholder-slate-600 focus:ring-0"
          />
          <button onClick={handleSearch} className="px-3 py-1 bg-gradient-to-r from-alpha-red to-red-700 hover:shadow-glow-red text-white text-xxs font-bold rounded-lg transition-all">
            검색
          </button>
        </div>
      </div>

      {/* 테이블 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState icon="📭" title="신청 내역이 없습니다" description="조건에 맞는 체험 신청·문의가 없습니다." />
        ) : (
          <div className="overflow-x-auto max-h-[64vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3 w-12">#</th>
                  <th className="px-4 py-3">이름</th>
                  <th className="px-4 py-3">연락처</th>
                  <th className="px-4 py-3">이메일</th>
                  <th className="px-4 py-3">문의내용</th>
                  <th className="px-4 py-3 w-24">상태</th>
                  <th className="px-4 py-3 w-32">등록일</th>
                  <th className="px-4 py-3 w-20">관리</th>
                </tr>
              </thead>
              <tbody>
                {items.map((q, i) => (
                  <tr key={q.id} className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}>
                    <td className="px-4 py-3 text-slate-500 font-mono text-xxs tabular-nums">{q.id}</td>
                    <td className="px-4 py-3 font-medium text-slate-200">{q.name}</td>
                    <td className="px-4 py-3 text-slate-300 tabular-nums">{q.phone}</td>
                    <td className="px-4 py-3 text-slate-500 text-xxs">{q.email}</td>
                    <td className="px-4 py-3 truncate max-w-[220px] text-slate-400">{q.message}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xxs font-bold border ${statusBadge(q.status)}`}>
                        {q.status === 'pending' ? '대기' : q.status === 'replied' ? '완료' : '스팸'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xxs text-slate-500 tabular-nums">{q.created_at?.slice(0, 16)}</td>
                    <td className="px-4 py-3">
                      <button onClick={() => { setSelectedId(q.id); setReplyText(q.reply || '') }} className="text-xxs font-medium text-loss hover:underline">
                        {q.status === 'replied' ? '보기' : '답변'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 페이지네이션 */}
      {!isLoading && items.length > 0 && totalPages > 1 && (
        <div className="flex justify-center gap-1.5 mt-5">
          {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              onClick={() => setPage(p)}
              className={`w-8 h-8 rounded-lg text-xs font-bold transition-all ${
                p === page ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red' : 'text-slate-400 hover:bg-navy-700 hover:text-white'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {/* 답변 모달 */}
      {selected && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setSelectedId(null)}>
          <div className="bg-navy-800 rounded-2xl border border-navy-700 shadow-card p-6 w-[500px]" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg text-white mb-4">💬 문의 상세 / 답변</h3>
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-500 text-xxs uppercase tracking-wider">이름</span>
                  <p className="font-medium text-slate-200">{selected.name}</p>
                </div>
                <div>
                  <span className="text-slate-500 text-xxs uppercase tracking-wider">연락처</span>
                  <p className="text-slate-300 tabular-nums">{selected.phone}</p>
                </div>
              </div>
              <div>
                <span className="text-slate-500 text-xxs uppercase tracking-wider">문의내용</span>
                <p className="mt-1 p-3 bg-navy-900 border border-navy-700 rounded-lg text-slate-300">{selected.message}</p>
              </div>
              <div>
                <span className="text-slate-500 text-xxs uppercase tracking-wider">답변</span>
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="답변 내용 입력…"
                  rows={4}
                  className={`w-full mt-1 resize-none ${inputCls}`}
                />
              </div>
            </div>
            {replyMut.isError && <p className="text-loss text-xs mt-3">답변 저장에 실패했습니다. 다시 시도해 주세요.</p>}
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setSelectedId(null)} className="btn btn-ghost">닫기</button>
              <button onClick={handleReply} disabled={replyMut.isPending} className="btn btn-primary">
                {replyMut.isPending ? '저장 중…' : '답변 저장'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
