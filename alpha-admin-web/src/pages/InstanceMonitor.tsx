// 운영 인스턴스 모니터 (v9 — 2026-05-10)
//
// /api/admin/instances/all 폴링 → 자산군별 KPI + 인스턴스 테이블.
// 5초 주기 새로고침 — instance_sync_engine 캐시와 통합.

import { useMemo, useState } from 'react'
import { useAllInstances, type AdminInstance } from '../hooks/useAllInstances'
import { LoadingSpinner } from '../components/QueryWrapper'
import CsvDownloadButton from '../components/CsvDownloadButton'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import AssetClassBadge from '../components/ui/AssetClassBadge'
import { blindNotice, blindBadge, rowBlindLabel } from '../lib/instanceBlindNotice'

// 5자산군 라벨 — AssetClassBadge 와 동일 순서/표기 (crypto = '코인 KR' 통일)
const ASSET_LABEL: Record<string, string> = {
  stock: '국내주식',
  us_stock: '해외주식',
  crypto: '코인 KR',
  spot: '코인 현물',
  futures: '코인 선물',
}

const ASSET_COLOR: Record<string, string> = {
  stock: 'text-blue-400',
  us_stock: 'text-indigo-400',
  crypto: 'text-orange-400',
  spot: 'text-amber-400',
  futures: 'text-violet-400',
}

const ASSET_ACCENT: Record<string, string> = {
  stock: 'from-cyan-500 to-blue-600',
  us_stock: 'from-indigo-500 to-blue-600',
  crypto: 'from-orange-500 to-amber-600',
  spot: 'from-amber-500 to-yellow-600',
  futures: 'from-violet-500 to-purple-600',
}

const STATUS_BADGE: Record<string, string> = {
  running: 'bg-profit/15 text-profit border-profit/30',
  paused: 'bg-warn/15 text-warn border-warn/30',
  stopped: 'bg-slate-600/20 text-slate-400 border-slate-600/40',
  error: 'bg-loss/15 text-loss border-loss/30',
}

const pnlColor = (n: number) => (n >= 0 ? 'text-profit' : 'text-loss')

export default function InstanceMonitor() {
  const { data, isLoading, isError } = useAllInstances()
  // ★서버가 판정한다★ 어느 증권사가 미연동인지 화면이 제 목록을 들지 않는다.
  const notice = blindNotice(data?.running_blind_total, data?.running_broker_unknown_total)
  const [filter, setFilter] = useState<'all' | 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'>('all')
  const [search, setSearch] = useState('')

  const filtered = useMemo<AdminInstance[]>(() => {
    if (!data?.instances) return []
    return data.instances.filter((i) => {
      if (filter !== 'all' && i.asset_class !== filter) return false
      if (search) {
        const q = search.toLowerCase()
        return (
          i.name.toLowerCase().includes(q) ||
          (i.user_email || '').toLowerCase().includes(q) ||
          (i.user_name || '').toLowerCase().includes(q) ||
          i.broker_type.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [data, filter, search])

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🌐"
        title="운영 인스턴스"
        subtitle="자산군별 인스턴스·평가금액·손익 실시간 감시 · 5초 갱신"
        actions={
          <span className="flex items-center gap-1.5 text-xxs text-profit font-bold border border-profit/30 bg-profit/10 rounded-full px-2.5 py-1">
            <span className="status-dot status-dot--online" /> LIVE
          </span>
        }
      />

      {isLoading ? (
        <LoadingSpinner />
      ) : isError ? (
        <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
          <EmptyState icon="⚠️" title="인스턴스 상태를 불러올 수 없습니다" description="백엔드 연결 상태를 확인한 뒤 다시 시도해 주세요." />
        </div>
      ) : (
        <>
          {/* KPI 카드 — 전체 + 5자산군 */}
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-6">
            <div className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 transition-all shadow-card overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-alpha-red to-red-700" />
              <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase mb-2">전체 인스턴스</p>
              <p className="text-2xl font-extrabold text-white tabular-nums">{data?.total || 0}</p>
              <p className="text-xxs text-slate-500 mt-1 tabular-nums">실행중: {data?.running_total || 0}</p>
              {notice.blindText && (
                <p className="text-xxs text-loss font-bold mt-1 leading-snug">{notice.blindText}</p>
              )}
              {notice.unknownText && (
                <p className="text-xxs text-slate-400 mt-1 leading-snug">{notice.unknownText}</p>
              )}
            </div>
            {(['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const).map((ac) => {
              const stat = data?.by_asset_class?.[ac] || { count: 0, running: 0, asset: 0 }
              return (
                <div key={ac} className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 transition-all shadow-card overflow-hidden">
                  <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${ASSET_ACCENT[ac]}`} />
                  <p className={`text-xxs font-bold tracking-wider uppercase mb-2 ${ASSET_COLOR[ac]}`}>{ASSET_LABEL[ac]}</p>
                  <p className="text-2xl font-extrabold text-white tabular-nums">{stat.count}</p>
                  <p className="text-xxs text-slate-500 mt-1 tabular-nums">
                    실행 {stat.running} · {(stat.asset / 1_000_000).toFixed(1)}M원
                  </p>
                  {blindBadge(data?.blind_by_asset_class?.[ac]) && (
                    <p className="text-xxs text-loss font-bold mt-0.5 tabular-nums">
                      {blindBadge(data?.blind_by_asset_class?.[ac])}
                    </p>
                  )}
                </div>
              )
            })}
          </div>

          {/* 필터 + CSV 내보내기 */}
          <div className="flex gap-2 mb-4 items-center flex-wrap">
            <div className="flex gap-1 bg-navy-800 border border-navy-700 rounded-lg p-1">
              {(['all', 'stock', 'us_stock', 'crypto', 'spot', 'futures'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                    filter === f ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {f === 'all' ? '전체' : ASSET_LABEL[f]}
                </button>
              ))}
            </div>
            <div className="flex-1 max-w-xs flex items-center gap-2 bg-navy-800 border border-navy-700 rounded-lg px-3 py-1.5">
              <span className="text-slate-500 text-sm">🔍</span>
              <input
                type="text"
                placeholder="이름·이메일·브로커 검색"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 bg-transparent border-0 outline-none text-sm text-white placeholder-slate-600 focus:ring-0"
              />
            </div>
            <span className="text-xxs text-slate-500 tabular-nums">{filtered.length}건</span>
            <CsvDownloadButton endpoint="/api/admin/export/instances.csv" label="📊 인스턴스 CSV" variant="compact" />
          </div>

          {/* 테이블 */}
          <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
            {filtered.length === 0 ? (
              <EmptyState icon={search ? '🔍' : '📭'} title={search ? '검색 결과가 없습니다' : '인스턴스가 없습니다'} description="조건에 맞는 운영 인스턴스가 없습니다." />
            ) : (
              <div className="overflow-x-auto max-h-[64vh]">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-navy-850 text-slate-500 text-xxs font-bold uppercase tracking-wider">
                      <th className="text-left px-4 py-3">사용자</th>
                      <th className="text-left px-4 py-3">인스턴스</th>
                      <th className="text-left px-4 py-3">자산군</th>
                      <th className="text-left px-4 py-3">브로커</th>
                      <th className="text-left px-4 py-3">계좌</th>
                      <th className="text-right px-4 py-3">평가금액</th>
                      <th className="text-right px-4 py-3">손익</th>
                      <th className="text-center px-4 py-3">상태</th>
                      <th className="text-center px-4 py-3">모드</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((i, idx) => (
                      <tr key={i.id} className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${idx % 2 ? 'bg-navy-850/30' : ''}`}>
                        <td className="px-4 py-3">
                          <div className="text-slate-200">{i.user_name || '-'}</div>
                          <div className="text-xxs text-slate-500">{i.user_email || `id:${i.user_id}`}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-200">{i.name}</td>
                        <td className="px-4 py-3">
                          <AssetClassBadge assetClass={i.asset_class} />
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {i.broker_type}
                          {i.connection_type === 'ocx' && (
                            <span className="ml-1.5 px-1.5 py-0.5 text-xxs rounded bg-blue-600/20 text-blue-300 border border-blue-500/30">🔌 OCX</span>
                          )}
                          {i.connection_type === 'openapi' && (
                            <span className="ml-1.5 px-1.5 py-0.5 text-xxs rounded bg-emerald-600/20 text-emerald-300 border border-emerald-500/30">🌐 API</span>
                          )}
                          {i.auto_start && (
                            <span className="ml-1.5 px-1.5 py-0.5 text-xxs rounded bg-purple-600/20 text-purple-300 border border-purple-500/30" title="부팅 시 자동 시작">⚡ AUTO</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xxs text-slate-400 font-mono tabular-nums">{i.account_no || '-'}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">{(i.asset || 0).toLocaleString()}</td>
                        <td className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${pnlColor(i.pnl || 0)}`}>
                          {(i.pnl || 0) >= 0 ? '+' : ''}{(i.pnl || 0).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {/* ★초록으로 칠하지 않는다★ 서버가 «가동인데 주문이 못 나간다» 고 한
                              계좌는 상태 글자(running)는 그대로 두되 색을 빨강으로 바꾸고,
                              왜 그런지를 아래 한 줄로 적는다. 글자를 바꾸면 DB 값과 갈린다. */}
                          <span className={`inline-block px-2 py-0.5 rounded-full border text-xxs font-bold ${
                            rowBlindLabel(i)
                              ? 'bg-loss/15 text-loss border-loss/30'
                              : STATUS_BADGE[i.status] || 'bg-slate-600/20 text-slate-400 border-slate-600/40'
                          }`}>
                            {i.status}
                          </span>
                          {rowBlindLabel(i) && (
                            <p className="text-xxs text-loss font-bold mt-1 whitespace-nowrap">⛔ {rowBlindLabel(i)}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center text-xxs">
                          {i.is_mock ? <span className="text-warn font-medium">모의</span> : <span className="text-loss font-medium">실계좌</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
