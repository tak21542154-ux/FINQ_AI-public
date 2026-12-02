import { useState } from 'react'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import { LoadingSpinner, ErrorMessage } from '../components/QueryWrapper'
import { useMemberList } from '../hooks/useMembers'

/**
 * Users — 회원관리
 *
 * §178 정직 원칙: 과거 이 페이지는 하드코딩된 가짜 회원 5명(김철수/이영희/…)과
 * 가짜 손익(+234,000 등)을 실데이터처럼 표에 렌더링했다. 삭제하고
 * 실제 관리자 API(/api/admin/members)만 표시하도록 교체.
 * API 가 주지 않는 값(최종접속·손익)은 컬럼 자체를 제거했다 — 추정치를 만들지 않는다.
 */

const planBadge = (plan: string) =>
  plan === '프리미엄' || plan === 'premium'
    ? 'bg-alpha-red/15 text-alpha-red-bright border-alpha-red/30'
    : plan === '베이직' || plan === 'basic'
      ? 'bg-loss/15 text-loss border-loss/30'
      : 'bg-slate-600/20 text-slate-400 border-slate-600/40'

export default function Users() {
  const [search, setSearch] = useState('')
  const { data, isLoading, isError, error } = useMemberList(1, 50, search)

  const items = data?.items ?? []
  const total = data?.total

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="👤"
        title="회원관리"
        subtitle={
          isLoading
            ? '회원 데이터를 불러오는 중…'
            : isError
              ? '회원 데이터를 불러오지 못했습니다'
              : `전체 ${(total ?? 0).toLocaleString()}명 · 요금제·상태 현황 (관리자 API 기준)`
        }
        actions={
          <div className="flex items-center gap-2 bg-navy-800 border border-navy-700 rounded-lg px-3 py-1.5 w-72">
            <span className="text-slate-500 text-sm">🔍</span>
            <input
              className="flex-1 bg-transparent border-0 outline-none text-sm text-white placeholder-slate-600 focus:ring-0"
              placeholder="이름 또는 이메일 검색"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        }
      />

      {isLoading ? (
        <LoadingSpinner />
      ) : isError ? (
        <ErrorMessage message={error?.message || '회원 API 응답 실패 — 백엔드 상태를 확인하세요.'} />
      ) : (
        <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                  <th className="px-5 py-3">이름</th>
                  <th className="px-5 py-3">이메일</th>
                  <th className="px-5 py-3">요금제</th>
                  <th className="px-5 py-3">상태</th>
                  <th className="px-5 py-3">가입일</th>
                </tr>
              </thead>
              <tbody>
                {items.map((u, i) => (
                  <tr
                    key={u.id}
                    className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}
                  >
                    <td className="px-5 py-3 font-medium text-slate-200">{u.full_name || u.username}</td>
                    <td className="px-5 py-3 text-slate-500 text-xxs">{u.email || '—'}</td>
                    <td className="px-5 py-3">
                      {u.license_type ? (
                        <span className={`px-2 py-0.5 rounded-full text-xxs font-bold border ${planBadge(u.license_type)}`}>
                          {u.license_type}
                        </span>
                      ) : (
                        <span className="text-xxs text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1.5 text-xxs font-medium text-slate-300">
                        <span className={`status-dot ${u.is_active ? 'status-dot--online' : 'status-dot--offline'}`} />
                        {u.is_active ? '활성' : '비활성'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-500 text-xxs tabular-nums">
                      {u.created_at ? u.created_at.slice(0, 10) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.length === 0 && (
            <EmptyState
              icon="📭"
              title="표시할 회원이 없습니다"
              description={
                search
                  ? '검색 조건에 맞는 회원이 없습니다. 다른 이름 또는 이메일로 다시 검색해 주세요.'
                  : '관리자 API 가 회원을 반환하지 않았습니다.'
              }
            />
          )}
        </div>
      )}
    </div>
  )
}
