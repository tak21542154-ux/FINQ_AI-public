import { useState } from 'react'
import { useMemberStats, useMemberList, useUpdateMemberStatus, type MemberDetail } from '../hooks/useMembers'
import { LoadingSpinner, ErrorMessage } from '../components/QueryWrapper'

export default function Members() {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [statusForm, setStatusForm] = useState<string>('')

  const { data: stats } = useMemberStats()
  const { data: list, isLoading, isError } = useMemberList(page, 20, search, statusFilter)
  const updateMut = useUpdateMemberStatus()

  const handleSearch = () => { setSearch(searchInput); setPage(1) }
  const total = list?.total || 0
  const totalPages = list?.total_pages || 1
  const items = list?.items || []

  const openModal = (m: MemberDetail) => { setSelectedId(m.id); setStatusForm(m.is_active ? 'active' : 'inactive') }
  const handleStatusUpdate = () => { if (selectedId !== null) updateMut.mutate({ id: selectedId, status: statusForm }) }

  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorMessage />

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold">👥 회원 관리</h2>
      </div>

      {/* 통계 */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {[
          { label: '전체 회원', value: stats?.total_members?.toLocaleString() || '0', icon: '👥', color: 'text-blue-400' },
          { label: '활성', value: stats?.active_members?.toLocaleString() || '0', icon: '✅', color: 'text-green-400' },
          { label: '체험', value: stats?.trial_members?.toLocaleString() || '0', icon: '🎯', color: 'text-yellow-400' },
          { label: '구독', value: stats?.subscribed_members?.toLocaleString() || '0', icon: '💎', color: 'text-purple-400' },
        ].map(s => (
          <div key={s.label} className="bg-alpha-surface rounded-xl p-4 border border-alpha-border">
            <div className="flex items-center gap-2"><span>{s.icon}</span><span className="text-xs text-gray-400">{s.label}</span></div>
            <p className={`text-2xl font-bold mt-1 ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* 검색/필터 */}
      <div className="flex gap-3 mb-4">
        <input value={searchInput} onChange={e => setSearchInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSearch()}
          placeholder="아이디 / 이름 / 이메일 검색..."
          className="flex-1 min-w-48 bg-alpha-bg border border-alpha-border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-alpha-red" />
        <button onClick={handleSearch} className="bg-alpha-red px-4 py-2 rounded-lg text-sm font-bold">검색</button>
      </div>

      {/* 테이블 */}
      <div className="bg-alpha-surface rounded-xl border border-alpha-border overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-alpha-border text-left text-xs text-gray-400">
              <th className="p-3">ID</th><th className="p-3">아이디</th><th className="p-3">이름/이메일</th>
              <th className="p-3">라이센스</th><th className="p-3 w-24">상태</th><th className="p-3 w-24">가입일</th><th className="p-3 w-20">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-alpha-border">
            {items.map(m => (
              <tr key={m.id} className="hover:bg-alpha-border/30 text-sm">
                <td className="p-3 text-gray-500">{m.id}</td>
                <td className="p-3 font-medium">{m.username}</td>
                <td className="p-3">
                  <div>{m.full_name || ''}</div>
                  <div className="text-xs text-gray-400">{m.email}</div>
                </td>
                <td className="p-3">
                  <div className="text-xs">{m.license_type || '없음'}</div>
                  <div className={`text-xs ${m.license_status === 'active' ? 'text-green-400' : 'text-gray-400'}`}>
                    {m.license_status || '—'}
                  </div>
                </td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded text-xs ${m.is_active ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                    {m.is_active ? '활성' : '비활성'}
                  </span>
                </td>
                <td className="p-3 text-xs text-gray-400">{new Date(m.created_at).toLocaleDateString('ko-KR')}</td>
                <td className="p-3">
                  <button onClick={() => openModal(m)} className="text-xs text-alpha-blue hover:underline">관리</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 페이지네이션 */}
      <div className="flex justify-center gap-2 mt-4">
        {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => i + 1).map(p => (
          <button key={p} onClick={() => setPage(p)}
            className={`w-8 h-8 rounded text-sm ${p === page ? 'bg-alpha-red text-white' : 'text-gray-400 hover:bg-alpha-border'}`}>{p}</button>
        ))}
      </div>

      {/* 상태 수정 모달 */}
      {selectedId !== null && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-alpha-surface rounded-xl border border-alpha-border p-6 w-80">
            <h3 className="font-bold text-lg mb-4">회원 상태 변경</h3>
            <div className="space-y-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-gray-400">활성화</span>
                <select value={statusForm} onChange={e => setStatusForm(e.target.value)}
                  className="bg-alpha-bg border border-alpha-border rounded-lg px-3 py-2 text-sm text-white">
                  <option value="active">활성</option>
                  <option value="inactive">비활성</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setSelectedId(null)} className="px-4 py-2 text-sm text-gray-400 hover:text-white">취소</button>
              <button onClick={handleStatusUpdate} disabled={updateMut.isPending}
                className="bg-alpha-red px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-50">변경</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
