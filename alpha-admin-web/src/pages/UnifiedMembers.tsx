/**
 * UnifiedMembers — 통합 회원관리 (v17.4 — 2026-05-21)
 * cafe24 alpha_member_full 4,630명 + 결제이력 + 등급 + 라이센스 만료 한 화면.
 * 모바일 친화적 SPA — 검색/필터/카드뷰 + 페이징.
 */
import { useState, useMemo } from 'react'
import { useCafe24Members, UnifiedMember } from '../hooks/useCafe24Members'
import { LoadingSpinner, ErrorMessage } from '../components/QueryWrapper'

const GRADE_META: Record<string, { emoji: string; label: string; color: string }> = {
  diamond:  { emoji: '💎', label: 'Diamond',  color: '#1bc6c6' },
  platinum: { emoji: '👑', label: 'Platinum', color: '#4a90e2' },
  gold:     { emoji: '🥇', label: 'Gold',     color: '#f5a623' },
  trial:    { emoji: '🌱', label: 'Trial',    color: '#9b9b9b' },
}

export default function UnifiedMembers() {
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [q, setQ] = useState('')
  const [grade, setGrade] = useState('')
  const [source, setSource] = useState('')
  const [paidOnly, setPaidOnly] = useState<0 | 1>(0)
  const [sort, setSort] = useState<'paid'|'recent'|'name'|'expires'>('paid')
  const [selected, setSelected] = useState<UnifiedMember | null>(null)

  const { data, isLoading, isError, refetch } = useCafe24Members({
    page, limit: 30, q, grade, source, paid_only: paidOnly, sort,
  })

  const handleSearch = () => { setQ(searchInput); setPage(1) }
  const handleReset = () => {
    setSearchInput(''); setQ(''); setGrade(''); setSource(''); setPaidOnly(0); setSort('paid'); setPage(1)
  }

  const kpi = data?.kpi
  const dist = data?.grade_distribution || {}
  const items = data?.items || []
  const total = data?.total || 0
  const totalPages = data?.total_pages || 1

  const today = useMemo(() => new Date().toISOString().slice(0, 10), [])

  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorMessage />

  return (
    <div className="p-4 sm:p-6 flex flex-col gap-4">
      {/* 헤더 */}
      <div className="flex items-start justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">👥 통합 회원관리</h1>
          <p className="text-xs text-slate-500 mt-1">
            winnerstock + 카톡결제 + 백엔드 통합 — 검색·필터·등급·결제 한눈에
          </p>
        </div>
        <button
          onClick={() => refetch()}
          className="px-3 py-1.5 bg-navy-700 hover:bg-navy-600 text-xs text-white rounded-lg"
        >🔄 새로고침</button>
      </div>

      {/* KPI 5장 — 모바일에서 2열, 데스크톱 5열 */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3">
        {[
          { icon: '🧑‍🤝‍🧑', label: '전체 회원', value: kpi?.total ?? 0, unit: '명', color: '#4a90e2' },
          { icon: '💳', label: '결제 회원',     value: kpi?.paid ?? 0,   unit: '명', color: '#f5a623' },
          { icon: '💰', label: '총 매출',       value: kpi?.revenue_manwon ?? 0, unit: '만원', color: '#7ed321' },
          { icon: '🆕', label: '최근 30일 가입', value: kpi?.new_30d ?? 0, unit: '명', color: '#9013fe' },
          { icon: '✅', label: '활성 라이센스',  value: kpi?.active_licenses ?? 0, unit: '명', color: '#1bc6c6' },
        ].map((k, i) => (
          <div key={i} className="bg-navy-800 border border-navy-700 rounded-lg p-3 border-l-4" style={{ borderLeftColor: k.color }}>
            <div className="text-[10px] sm:text-xs text-slate-500">{k.icon} {k.label}</div>
            <div className="text-lg sm:text-xl font-bold text-white mt-1">
              {k.value.toLocaleString()}
              <span className="text-[10px] sm:text-xs text-slate-500 font-normal ml-1">{k.unit}</span>
            </div>
          </div>
        ))}
      </div>

      {/* 등급 분포 */}
      <div className="bg-navy-800 border border-navy-700 rounded-lg p-3 sm:p-4">
        <h3 className="text-sm font-semibold text-white mb-3">🏅 등급 분포</h3>
        <div className="space-y-2">
          {(['diamond','platinum','gold','trial'] as const).map(g => {
            const meta = GRADE_META[g]
            const cnt = dist[g] || 0
            const pct = kpi?.total ? (cnt * 100 / kpi.total) : 0
            return (
              <div key={g}>
                <div className="flex justify-between text-xs text-slate-300 mb-1">
                  <span>{meta.emoji} {meta.label}</span>
                  <span><b>{cnt.toLocaleString()}</b> 명 ({pct.toFixed(1)}%)</span>
                </div>
                <div className="bg-navy-900 h-1.5 rounded-full overflow-hidden">
                  <div className="h-full rounded-full" style={{ background: meta.color, width: `${pct}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 검색/필터 */}
      <div className="bg-navy-800 border border-navy-700 rounded-lg p-3 sm:p-4">
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <div className="flex gap-2 items-center flex-1">
            <span className="text-slate-500 px-1">🔍</span>
            <input
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSearch()}
              placeholder="이름 · 아이디 · 전화 · 이메일"
              className="flex-1 bg-navy-900 border border-navy-700 outline-none text-sm text-white placeholder-slate-600 px-3 py-2 rounded-md focus:border-alpha-red"
            />
            <button onClick={handleSearch}
              className="px-3 sm:px-4 py-2 bg-alpha-red hover:bg-red-700 text-white text-xs font-bold rounded-md">검색</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <select value={grade} onChange={e => { setGrade(e.target.value); setPage(1) }}
              className="bg-navy-900 border border-navy-700 text-xs text-white px-2 py-2 rounded-md">
              <option value="">전체 등급</option>
              <option value="diamond">💎 Diamond</option>
              <option value="platinum">👑 Platinum</option>
              <option value="gold">🥇 Gold</option>
              <option value="trial">🌱 Trial</option>
            </select>
            <select value={source} onChange={e => { setSource(e.target.value); setPage(1) }}
              className="bg-navy-900 border border-navy-700 text-xs text-white px-2 py-2 rounded-md">
              <option value="">전체 소스</option>
              <option value="winnerstock">winnerstock</option>
              <option value="winnerstock+payment">winnerstock+결제</option>
              <option value="payment-only">결제만</option>
              <option value="backend-only">백엔드</option>
            </select>
            <select value={sort} onChange={e => setSort(e.target.value as any)}
              className="bg-navy-900 border border-navy-700 text-xs text-white px-2 py-2 rounded-md">
              <option value="paid">총결제 ↓</option>
              <option value="recent">가입일 ↓</option>
              <option value="name">이름</option>
              <option value="expires">만료일 ↓</option>
            </select>
            <label className="text-xs text-slate-300 flex items-center gap-1 px-2">
              <input type="checkbox" checked={paidOnly === 1}
                onChange={e => { setPaidOnly(e.target.checked ? 1 : 0); setPage(1) }} />
              💳 결제만
            </label>
            <button onClick={handleReset}
              className="px-2 py-2 text-xs text-slate-400 hover:text-white border border-navy-700 rounded-md">초기화</button>
          </div>
        </div>
      </div>

      {/* 회원 카드 리스트 (모바일) / 테이블 (PC) */}
      <div className="bg-navy-800 border border-navy-700 rounded-lg p-3 sm:p-4">
        <h3 className="text-sm font-semibold text-white mb-3">
          📋 회원 목록 — <span className="text-alpha-red font-bold">{total.toLocaleString()}</span>명
        </h3>

        {/* 모바일 카드 뷰 */}
        <div className="sm:hidden flex flex-col gap-2">
          {items.length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-sm">결과 없음</div>
          ) : items.map((m: UnifiedMember) => {
            const meta = GRADE_META[m.grade] || { emoji: '❓', label: m.grade, color: '#666' }
            const expired = m.license_expires_at && m.license_expires_at < today
            return (
              <div key={m.seq} onClick={() => setSelected(m)}
                   className="bg-navy-900 border border-navy-700 rounded-md p-3 cursor-pointer active:bg-navy-700">
                <div className="flex justify-between items-start mb-1">
                  <div>
                    <div className="text-white font-semibold">{m.name}</div>
                    <div className="text-xs text-slate-500">{m.member_id || '-'} · {m.phone || '-'}</div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full text-white font-bold" style={{ background: meta.color }}>
                    {meta.emoji} {meta.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-xs text-slate-400 mt-2">
                  <div>💰 총결제: <b className={m.total_paid_manwon > 0 ? 'text-green-400' : 'text-slate-500'}>
                    {m.total_paid_manwon.toLocaleString()}만</b></div>
                  <div>📦 결제수: <b>{m.deposit_count || '-'}</b></div>
                  <div>📅 가입: {m.joined_at || '-'}</div>
                  <div className={expired ? 'text-red-400' : ''}>
                    ⏰ {m.license_expires_at || '-'}{expired && ' (만료)'}
                  </div>
                </div>
                <div className="text-[10px] text-slate-600 mt-1">{m.source}</div>
              </div>
            )
          })}
        </div>

        {/* PC 테이블 */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-navy-700 text-slate-400">
                <th className="text-left py-2 px-2">#</th>
                <th className="text-left py-2 px-2">이름</th>
                <th className="text-left py-2 px-2">아이디</th>
                <th className="text-left py-2 px-2">전화</th>
                <th className="text-center py-2 px-2">등급</th>
                <th className="text-right py-2 px-2">총결제</th>
                <th className="text-center py-2 px-2">건수</th>
                <th className="text-center py-2 px-2">만료일</th>
                <th className="text-center py-2 px-2">가입일</th>
                <th className="text-center py-2 px-2">소스</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={10} className="py-8 text-center text-slate-500">결과 없음</td></tr>
              ) : items.map(m => {
                const meta = GRADE_META[m.grade] || { emoji: '❓', label: m.grade, color: '#666' }
                const expired = m.license_expires_at && m.license_expires_at < today
                return (
                  <tr key={m.seq} onClick={() => setSelected(m)}
                      className="border-b border-navy-700/50 hover:bg-navy-900 cursor-pointer">
                    <td className="py-2 px-2 text-slate-600 text-[10px]">{m.seq}</td>
                    <td className="py-2 px-2 text-white font-semibold">{m.name}</td>
                    <td className="py-2 px-2 text-slate-400">{m.member_id || '-'}</td>
                    <td className="py-2 px-2 text-slate-400">{m.phone || '-'}</td>
                    <td className="py-2 px-2 text-center">
                      <span className="text-[10px] px-2 py-0.5 rounded-full text-white font-bold" style={{ background: meta.color }}>
                        {meta.emoji} {meta.label}
                      </span>
                    </td>
                    <td className={`py-2 px-2 text-right font-bold ${m.total_paid_manwon > 0 ? 'text-green-400' : 'text-slate-600'}`}>
                      {m.total_paid_manwon.toLocaleString()} 만
                    </td>
                    <td className="py-2 px-2 text-center text-slate-400">{m.deposit_count || '-'}</td>
                    <td className={`py-2 px-2 text-center ${expired ? 'text-red-400' : 'text-slate-400'}`}>
                      {m.license_expires_at || '-'}{expired && <span className="text-[9px]"> (만료)</span>}
                    </td>
                    <td className="py-2 px-2 text-center text-slate-500 text-[11px]">{m.joined_at || '-'}</td>
                    <td className="py-2 px-2 text-center text-[10px] text-slate-600">{m.source}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* 페이징 */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-1 mt-4 flex-wrap">
            <button disabled={page <= 1} onClick={() => setPage(1)}
              className="px-2 py-1 text-xs text-slate-400 disabled:opacity-30">«</button>
            <button disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}
              className="px-2 py-1 text-xs text-slate-400 disabled:opacity-30">‹</button>
            <span className="text-xs text-white px-3">
              <b>{page}</b> / {totalPages}
            </span>
            <button disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              className="px-2 py-1 text-xs text-slate-400 disabled:opacity-30">›</button>
            <button disabled={page >= totalPages} onClick={() => setPage(totalPages)}
              className="px-2 py-1 text-xs text-slate-400 disabled:opacity-30">»</button>
          </div>
        )}
      </div>

      {/* 회원 디테일 모달 */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
             onClick={() => setSelected(null)}>
          <div className="bg-navy-800 border border-navy-700 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
               onClick={e => e.stopPropagation()}>
            {(() => {
              const meta = GRADE_META[selected.grade] || { emoji: '❓', label: selected.grade, color: '#666' }
              let auths: any[] = []
              try {
                if (selected.auths_json) {
                  auths = typeof selected.auths_json === 'string'
                    ? JSON.parse(selected.auths_json)
                    : (selected.auths_json as any)
                }
              } catch {}
              return (
                <>
                  <div className="p-4 sm:p-5 border-b border-navy-700 flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <h2 className="text-lg sm:text-xl font-bold text-white">{selected.name}</h2>
                        <span className="text-xs px-2 py-0.5 rounded-full text-white font-bold"
                              style={{ background: meta.color }}>{meta.emoji} {meta.label}</span>
                      </div>
                      <div className="text-xs text-slate-400">
                        ID {selected.member_id || '-'} · seq {selected.seq} · {selected.source}
                      </div>
                    </div>
                    <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-white text-xl">×</button>
                  </div>

                  <div className="p-4 sm:p-5 space-y-4">
                    {/* 기본 정보 */}
                    <section>
                      <h3 className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wider">기본 정보</h3>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div><span className="text-slate-500">전화: </span><span className="text-white">{selected.phone || '-'}</span></div>
                        <div><span className="text-slate-500">이메일: </span><span className="text-white">{selected.email || '-'}</span></div>
                        <div><span className="text-slate-500">닉네임: </span><span className="text-white">{selected.nickname || '-'}</span></div>
                        <div><span className="text-slate-500">win권한: </span><span className="text-white">{selected.win_role || '-'}</span></div>
                        <div><span className="text-slate-500">가입: </span><span className="text-white">{selected.joined_at || '-'}</span></div>
                        <div><span className="text-slate-500">마지막접속: </span><span className="text-white">{selected.last_login_at || '-'}</span></div>
                      </div>
                    </section>

                    {/* 프로그램 권한 디테일 */}
                    <section>
                      <h3 className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wider">프로그램 권한 (winnerstock)</h3>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div><span className="text-slate-500">증권사: </span>
                          <span className="text-white font-semibold">{selected.broker_primary || '-'}</span>
                        </div>
                        <div><span className="text-slate-500">투자금: </span>
                          <span className="text-white font-semibold">
                            {selected.invest_manwon != null
                              ? (selected.invest_manwon / 10000).toLocaleString() + '만원'
                              : '-'}
                          </span>
                        </div>
                        <div><span className="text-slate-500">권한수: </span><span className="text-white">{selected.auth_count ?? 0}개</span></div>
                        <div><span className="text-slate-500">실거래: </span>
                          <span className={selected.tr_enabled ? 'text-green-400' : 'text-slate-500'}>
                            {selected.tr_enabled ? 'ON' : 'OFF'}
                          </span>
                        </div>
                        <div className="col-span-2"><span className="text-slate-500">라이센스 만료: </span>
                          <span className={selected.license_end_dt && selected.license_end_dt < today ? 'text-red-400' : 'text-white'}>
                            {selected.license_end_dt || '-'}
                            {selected.license_end_dt && selected.license_end_dt < today && ' (만료)'}
                          </span>
                        </div>
                      </div>
                      {auths.length > 0 && (
                        <details className="mt-2">
                          <summary className="text-xs text-slate-500 cursor-pointer">▸ 전체 권한 {auths.length}개 보기</summary>
                          <pre className="text-[10px] text-slate-400 bg-navy-900 p-2 rounded mt-1 overflow-x-auto">
                            {JSON.stringify(auths, null, 2)}
                          </pre>
                        </details>
                      )}
                    </section>

                    {/* 프로그램 접속 */}
                    <section>
                      <h3 className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wider">프로그램 접속 (winnerstock adm022)</h3>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div><span className="text-slate-500">누적 접속일: </span>
                          <span className="text-white font-semibold">{(selected.login_days ?? 0).toLocaleString()}일</span>
                        </div>
                        <div><span className="text-slate-500">누적 로그인: </span>
                          <span className="text-white font-semibold">{(selected.login_total ?? 0).toLocaleString()}회</span>
                        </div>
                        <div className="col-span-2"><span className="text-slate-500">최근 접속일: </span>
                          <span className="text-white">{selected.last_login_dt || '-'}</span>
                        </div>
                      </div>
                    </section>

                    {/* 결제 정보 */}
                    <section>
                      <h3 className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wider">결제 이력</h3>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div><span className="text-slate-500">총결제: </span>
                          <span className={selected.total_paid_manwon > 0 ? 'text-green-400 font-bold' : 'text-slate-500'}>
                            {selected.total_paid_manwon.toLocaleString()} 만원
                          </span>
                        </div>
                        <div><span className="text-slate-500">결제건수: </span><span className="text-white">{selected.deposit_count}건</span></div>
                        <div><span className="text-slate-500">최근결제: </span><span className="text-white">{selected.latest_payment_date || '-'}</span></div>
                        <div><span className="text-slate-500">만료일: </span><span className="text-white">{selected.license_expires_at || '-'}</span></div>
                      </div>
                    </section>

                    {/* 연동 정보 */}
                    <section>
                      <h3 className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wider">연동</h3>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div><span className="text-slate-500">백엔드ID: </span><span className="text-white">{selected.backend_user_id ?? '-'}</span></div>
                        <div><span className="text-slate-500">텔레그램: </span><span className="text-white">{selected.telegram_chat_id ?? '-'}</span></div>
                      </div>
                    </section>
                  </div>
                </>
              )
            })()}
          </div>
        </div>
      )}
    </div>
  )
}
