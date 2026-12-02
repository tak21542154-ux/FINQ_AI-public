import { useState } from 'react'
import { useMemberList, useResetMemberPassword, type PasswordResetResult } from '../hooks/useMembers'
import { LoadingSpinner } from '../components/QueryWrapper'
import CsvDownloadButton from '../components/CsvDownloadButton'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

export default function MemberList() {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')

  const { data, isLoading, isError } = useMemberList(page, 20, search, '')
  const handleSearch = () => { setSearch(searchInput); setPage(1) }

  // 비밀번호 강제 초기화 — 임시 비번을 발급받아 모달로 1회 노출
  const resetPw = useResetMemberPassword()
  const [resetResult, setResetResult] = useState<PasswordResetResult | null>(null)
  const [copied, setCopied] = useState(false)

  const handleReset = (m: { id: number; username: string }) => {
    if (resetPw.isPending) return
    if (!window.confirm(`'${m.username}' 회원의 비밀번호를 임시 비번으로 초기화할까요?\n로그인 후 변경 안내가 필요합니다.`)) return
    resetPw.mutate(
      { id: m.id },
      {
        onSuccess: (r) => { setResetResult(r); setCopied(false) },
        onError: (e) => alert(`초기화 실패: ${e.message}`),
      },
    )
  }

  const items = data?.items || []
  const totalPages = data?.total_pages || 1
  const totalCount = data?.total || items.length

  return (
    <div className="p-6 min-h-screen flex flex-col gap-4">
      {/* 헤더 */}
      <PageHeader
        icon="👥"
        title="회원 목록"
        subtitle={<>전체 <span className="text-alpha-red-bright font-bold tabular-nums">{totalCount.toLocaleString()}</span>명 · 아이디·역할·상태 조회</>}
        actions={<CsvDownloadButton endpoint="/api/admin/export/users.csv?active_only=true" label="📊 회원 CSV" />}
      />

      {isError && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 회원 목록을 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
        </div>
      )}

      {/* 검색 바 */}
      <div className="flex gap-2 items-center bg-navy-800 border border-navy-700 rounded-xl p-3">
        <span className="text-slate-500 px-2">🔍</span>
        <input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          placeholder="아이디 / 이름 / 이메일 검색"
          className="flex-1 bg-transparent border-0 outline-none text-sm text-white placeholder-slate-600 focus:ring-0"
        />
        <button
          onClick={handleSearch}
          className="px-4 py-1.5 bg-gradient-to-r from-alpha-red to-red-700 hover:shadow-glow-red text-white text-xs font-bold rounded-lg transition-all"
        >
          검색
        </button>
      </div>

      {/* 테이블 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState
            icon={search ? '🔍' : '📭'}
            title={search ? '검색 결과가 없습니다' : '표시할 회원이 없습니다'}
            description={search ? '다른 아이디·이름·이메일로 다시 검색해 주세요.' : '아직 등록된 회원이 없습니다.'}
          />
        ) : (
          <div className="overflow-x-auto max-h-[70vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-left text-xxs text-slate-500 uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3 font-bold">ID</th>
                  <th className="px-4 py-3 font-bold">아이디</th>
                  <th className="px-4 py-3 font-bold">이름</th>
                  <th className="px-4 py-3 font-bold">이메일</th>
                  <th className="px-4 py-3 font-bold">역할</th>
                  <th className="px-4 py-3 font-bold">상태</th>
                  <th className="px-4 py-3 font-bold">가입일</th>
                  <th className="px-4 py-3 font-bold text-right">관리</th>
                </tr>
              </thead>
              <tbody>
                {items.map((m, i) => (
                  <tr
                    key={m.id}
                    className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}
                  >
                    <td className="px-4 py-3 text-slate-500 font-mono text-xxs tabular-nums">#{m.id}</td>
                    <td className="px-4 py-3 font-medium text-slate-200">{m.username}</td>
                    <td className="px-4 py-3 text-slate-300">{m.full_name || '—'}</td>
                    <td className="px-4 py-3 text-slate-500 text-xxs">{m.email}</td>
                    <td className="px-4 py-3">
                      {m.is_admin ? (
                        <span className="text-xxs font-bold px-2 py-0.5 rounded-full bg-alpha-red/15 text-alpha-red-bright border border-alpha-red/30">관리자</span>
                      ) : (
                        <span className="text-xxs font-bold px-2 py-0.5 rounded-full bg-slate-600/20 text-slate-400 border border-slate-600/40">회원</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {m.is_active ? (
                        <span className="inline-flex items-center gap-1.5 text-xxs font-bold px-2 py-0.5 rounded-full bg-profit/15 text-profit border border-profit/30">
                          <span className="status-dot status-dot--online" /> 활성
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xxs font-bold px-2 py-0.5 rounded-full bg-loss/15 text-loss border border-loss/30">
                          <span className="status-dot status-dot--offline" /> 비활성
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xxs text-slate-500 tabular-nums">{new Date(m.created_at).toLocaleDateString('ko-KR')}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleReset({ id: m.id, username: m.username })}
                        disabled={resetPw.isPending}
                        className="px-2.5 py-1 rounded-lg text-xxs font-bold bg-navy-700 hover:bg-alpha-red/20 hover:text-alpha-red-bright text-slate-300 border border-navy-600 hover:border-alpha-red/40 transition-all disabled:opacity-50"
                        title="비밀번호를 임시 비번으로 강제 초기화"
                      >
                        🔑 비번 초기화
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
        <div className="flex justify-center gap-1.5 mt-2">
          {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              onClick={() => setPage(p)}
              className={`w-8 h-8 rounded-lg text-xs font-bold transition-all ${
                p === page
                  ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
                  : 'text-slate-400 hover:bg-navy-700 hover:text-white'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {/* 비밀번호 초기화 결과 — 임시 비번 1회 노출(닫으면 다시 못 봄).
          ★배경 클릭으로는 닫지 않는다★ — 실수로 배경을 눌러 임시비번을 놓치는 것 방지. */}
      {resetResult && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <div
            className="w-full max-w-md bg-navy-800 border border-navy-600 rounded-2xl p-6 shadow-card"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">🔑 임시 비밀번호 발급</h3>
            <p className="text-xs text-slate-400 mt-1">
              <span className="text-slate-200 font-medium">{resetResult.username}</span> (#{resetResult.user_id}) 회원의 임시 비밀번호입니다.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <code className="flex-1 px-3 py-2.5 rounded-lg bg-navy-900 border border-navy-600 text-alpha-red-bright font-mono text-lg tracking-wider select-all">
                {resetResult.temp_password}
              </code>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(resetResult.temp_password)
                    setCopied(true)
                  } catch {
                    // 클립보드 API 실패(비보안 컨텍스트 등) → 사용자에게 수동 복사 안내
                    setCopied(false)
                    alert('자동 복사에 실패했습니다. 임시 비밀번호를 직접 선택해 복사해주세요.')
                  }
                }}
                className="px-3 py-2.5 rounded-lg text-xs font-bold bg-alpha-red/15 hover:bg-alpha-red/25 text-alpha-red-bright border border-alpha-red/30 transition-all whitespace-nowrap"
              >
                {copied ? '✓ 복사됨' : '복사'}
              </button>
            </div>
            <p className="text-xxs text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 mt-3 leading-snug">
              ⚠️ 이 비번은 지금만 표시됩니다. 회원에게 전달 후 <b>로그인하여 즉시 변경</b>하도록 안내하세요.
            </p>
            <button
              onClick={() => setResetResult(null)}
              className="w-full mt-4 py-2.5 rounded-lg text-sm font-bold bg-navy-700 hover:bg-navy-600 text-slate-200 transition-all"
            >
              닫기
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
