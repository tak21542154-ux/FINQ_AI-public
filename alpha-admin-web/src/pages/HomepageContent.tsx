import { useState } from 'react'
import { useGnuBoards, useGnuPosts, useGnuWritePost } from '../hooks/useGnuboard'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

const inputCls =
  'bg-navy-900 border border-navy-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-alpha-red/50 focus:ring-1 focus:ring-alpha-red/30 transition'

export default function HomepageContent() {
  const [board, setBoard] = useState('')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [showWrite, setShowWrite] = useState(false)
  const [writeForm, setWriteForm] = useState({ bo_table: '', wr_subject: '', wr_content: '' })

  const { data: boards } = useGnuBoards()
  const { data: posts, isLoading, isError } = useGnuPosts(board, page, 20, search)
  const writeMut = useGnuWritePost()

  const handleSearch = () => {
    setSearch(searchInput)
    setPage(1)
  }

  const handleWrite = () => {
    if (!writeForm.bo_table || !writeForm.wr_subject) return
    writeMut.mutate(writeForm, {
      onSuccess: () => {
        setShowWrite(false)
        setWriteForm({ bo_table: '', wr_subject: '', wr_content: '' })
      },
    })
  }

  const items = posts?.items || []
  const totalPages = posts?.total_pages || 1

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="📝"
        title="콘텐츠 관리"
        subtitle="게시판·게시글 조회 및 신규 콘텐츠 작성"
        actions={
          <button onClick={() => setShowWrite(true)} className="btn btn-primary">
            + 새 글
          </button>
        }
      />

      {isError && (
        <div className="mb-4 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 게시글을 불러오지 못했습니다 — 그누보드 연동 상태를 확인해 주세요.
        </div>
      )}

      {/* 필터 */}
      <div className="flex gap-3 mb-4 flex-wrap">
        <select value={board} onChange={(e) => { setBoard(e.target.value); setPage(1) }} className={inputCls}>
          <option value="">전체 게시판</option>
          {(boards || []).map((b) => (
            <option key={b.bo_table} value={b.bo_table}>
              {b.bo_subject} ({b.bo_count_write})
            </option>
          ))}
        </select>
        <div className="flex-1 min-w-56 flex items-center gap-2 bg-navy-800 border border-navy-700 rounded-lg px-3 py-1.5">
          <span className="text-slate-500 text-sm">🔍</span>
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="제목 / 작성자 검색…"
            className="flex-1 bg-transparent border-0 outline-none text-sm text-white placeholder-slate-600 focus:ring-0"
          />
          <button onClick={handleSearch} className="px-3 py-1 bg-gradient-to-r from-alpha-red to-red-700 hover:shadow-glow-red text-white text-xxs font-bold rounded-lg transition-all">
            검색
          </button>
        </div>
      </div>

      {/* 게시판 카드 */}
      {boards && boards.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 mb-4">
          {boards.map((b) => (
            <div
              key={b.bo_table}
              onClick={() => { setBoard(b.bo_table); setPage(1) }}
              className={`rounded-xl p-3 bg-gradient-to-br from-navy-800 to-navy-850 border cursor-pointer hover:border-navy-600 transition-all ${
                board === b.bo_table ? 'border-alpha-red shadow-glow-red' : 'border-navy-700'
              }`}
            >
              <p className="text-sm font-medium text-slate-200 truncate">{b.bo_subject}</p>
              <p className="text-xxs text-slate-500 mt-1 tabular-nums">글 {b.bo_count_write} · 댓글 {b.bo_count_comment}</p>
            </div>
          ))}
        </div>
      )}

      {/* 테이블 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState icon="📭" title="게시글이 없습니다" description="선택한 게시판·조건에 해당하는 글이 없습니다." />
        ) : (
          <div className="overflow-x-auto max-h-[64vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3 w-16">#</th>
                  <th className="px-4 py-3 w-24">게시판</th>
                  <th className="px-4 py-3">제목</th>
                  <th className="px-4 py-3 w-24">작성자</th>
                  <th className="px-4 py-3 w-32">작성일</th>
                  <th className="px-4 py-3 w-20 text-right">조회</th>
                  <th className="px-4 py-3 w-16 text-right">댓글</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p, i) => (
                  <tr key={`${p.bo_table}-${p.wr_id}`} className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}>
                    <td className="px-4 py-3 text-slate-500 font-mono text-xxs tabular-nums">{p.wr_id}</td>
                    <td className="px-4 py-3">
                      <span className="text-xxs font-medium bg-navy-700 text-slate-300 px-2 py-0.5 rounded-full">{p.bo_table}</span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-200">{p.wr_subject}</td>
                    <td className="px-4 py-3 text-slate-300">{p.wr_name}</td>
                    <td className="px-4 py-3 text-xxs text-slate-500 tabular-nums">{p.wr_datetime?.slice(0, 16)}</td>
                    <td className="px-4 py-3 text-right text-slate-400 tabular-nums">{p.wr_hit}</td>
                    <td className="px-4 py-3 text-right text-slate-400 tabular-nums">{p.wr_comment}</td>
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

      {/* 글 작성 모달 */}
      {showWrite && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-navy-800 rounded-2xl border border-navy-700 shadow-card p-6 w-[500px]">
            <h3 className="font-bold text-lg text-white mb-4">✏️ 새 글 작성</h3>
            <div className="space-y-3">
              <select value={writeForm.bo_table} onChange={(e) => setWriteForm((f) => ({ ...f, bo_table: e.target.value }))} className={`w-full ${inputCls}`}>
                <option value="">게시판 선택</option>
                {(boards || []).map((b) => (
                  <option key={b.bo_table} value={b.bo_table}>
                    {b.bo_subject}
                  </option>
                ))}
              </select>
              <input
                value={writeForm.wr_subject}
                onChange={(e) => setWriteForm((f) => ({ ...f, wr_subject: e.target.value }))}
                placeholder="글 제목을 입력하세요"
                className={`w-full ${inputCls}`}
              />
              <textarea
                value={writeForm.wr_content}
                onChange={(e) => setWriteForm((f) => ({ ...f, wr_content: e.target.value }))}
                placeholder="내용을 입력하세요…"
                rows={8}
                className={`w-full resize-none ${inputCls}`}
              />
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setShowWrite(false)} className="btn btn-ghost">취소</button>
              <button onClick={handleWrite} disabled={writeMut.isPending} className="btn btn-primary">
                {writeMut.isPending ? '등록 중…' : '등록'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
