import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import { LoadingSpinner } from '../components/QueryWrapper'

// ─────────────────────────────────────────────────────────────
// 백엔드 계약 (prefix /api/admin/analytics · get_current_admin 인증)
//   GET /overview     → OverviewResp
//   GET /traffic      → TrafficResp
//   GET /sources      → SourcesResp
//   GET /pages        → PageRow[]
//   GET /devices      → DevicesResp
//   GET /attribution  → AttributionRow[]
// §178: 프런트는 실데이터만 표시한다. 값이 없으면 정직한 빈상태.
// ─────────────────────────────────────────────────────────────

interface SurfaceUsage { pageviews: number; sessions: number }
interface OverviewResp {
  /** 이 숫자들이 «무엇을 센 것인지». 기본은 홈페이지(web). */
  surface?: string
  surface_label?: string
  /** 홈페이지와 «섞지 않고» 따로 담아 온 폰 앱·PC 프로그램 사용량. */
  product_usage?: { app?: SurfaceUsage; pc?: SurfaceUsage }
  pageviews: number
  visitors: number
  sessions: number
  signups: number
  paid_signups: number
  paid_rate: number
  top_source: string | null
  conversion_rate: number
}
interface TrafficPoint { date: string; pageviews: number; sessions: number; visitors: number }
interface TrafficResp {
  series: TrafficPoint[]
  totals: { pageviews?: number; sessions?: number; visitors?: number }
}
interface NamedCount { value: string; sessions: number }
interface ReferrerRow { host: string; sessions: number; pageviews: number }
interface ChannelBreakdown {
  direct: number; referral: number; organic: number; paid: number; unknown: number
}
interface SourcesResp {
  referrers: ReferrerRow[]
  utm_source: NamedCount[]
  utm_medium: NamedCount[]
  utm_campaign: NamedCount[]
  channel: ChannelBreakdown
}
interface PageRow { path: string; pageviews: number; sessions: number }
interface DevicesResp { device_type: NamedCount[] }
interface AttributionRow {
  source: string; medium: string; campaign: string; signups: number
  paid: number; revenue: number; paid_rate: number
}
interface LeadRow {
  source: string; medium: string; campaign: string
  leads: number; matched_members: number
}

type Days = 7 | 30 | 90

// ── 데이터 훅 (기존 api 헬퍼 재사용) ──
function useOverview(days: Days) {
  return useQuery<OverviewResp>({
    queryKey: ['traffic', 'overview', days],
    queryFn: () => api.get('/api/admin/analytics/overview', { days }),
  })
}
function useTraffic(days: Days) {
  return useQuery<TrafficResp>({
    queryKey: ['traffic', 'traffic', days],
    queryFn: () => api.get('/api/admin/analytics/traffic', { days }),
  })
}
function useSources(days: Days) {
  return useQuery<SourcesResp>({
    queryKey: ['traffic', 'sources', days],
    queryFn: () => api.get('/api/admin/analytics/sources', { days }),
  })
}
function usePages(days: Days) {
  return useQuery<PageRow[]>({
    queryKey: ['traffic', 'pages', days],
    queryFn: () => api.get('/api/admin/analytics/pages', { days, limit: 20 }),
  })
}
function useDevices(days: Days) {
  return useQuery<DevicesResp>({
    queryKey: ['traffic', 'devices', days],
    queryFn: () => api.get('/api/admin/analytics/devices', { days }),
  })
}
function useAttribution(days: Days) {
  return useQuery<AttributionRow[]>({
    queryKey: ['traffic', 'attribution', days],
    queryFn: () => api.get('/api/admin/analytics/attribution', { days }),
  })
}
function useLeads(days: Days) {
  return useQuery<LeadRow[]>({
    queryKey: ['traffic', 'leads', days],
    queryFn: () => api.get('/api/admin/analytics/leads', { days }),
  })
}

// ── 포맷 헬퍼 ──
const num = (n: number | undefined | null) => (n ?? 0).toLocaleString()
const pct = (r: number | undefined | null) => {
  const v = r ?? 0
  // 백엔드가 비율(0~1) 또는 퍼센트(>1) 어느 쪽으로 줘도 정직하게 표기
  const p = v > 0 && v <= 1 ? v * 100 : v
  return `${p.toFixed(1)}%`
}

const CHANNEL_META: { key: keyof ChannelBreakdown; label: string; color: string }[] = [
  { key: 'direct', label: '직접(Direct)', color: '#38bdf8' },
  { key: 'referral', label: '리퍼럴(Referral)', color: '#a78bfa' },
  { key: 'organic', label: '검색(Organic)', color: '#34d399' },
  { key: 'paid', label: '광고(Paid)', color: '#fbbf24' },
  { key: 'unknown', label: '미분류(Unknown)', color: '#64748b' },
]

// ── 인라인 SVG 라인 차트 (3계열, 공유 Y축) ──
function TrendChart({ series }: { series: TrafficPoint[] }) {
  const W = 760
  const H = 220
  const PAD = { t: 12, r: 12, b: 26, l: 40 }
  const iw = W - PAD.l - PAD.r
  const ih = H - PAD.t - PAD.b
  const n = series.length
  const max = Math.max(
    1,
    ...series.map((d) => Math.max(d.pageviews, d.sessions, d.visitors)),
  )
  const x = (i: number) => PAD.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw)
  const y = (v: number) => PAD.t + ih - (v / max) * ih

  const lines: { key: keyof TrafficPoint; label: string; color: string }[] = [
    { key: 'pageviews', label: '페이지뷰', color: '#FF231F' },
    { key: 'sessions', label: '세션', color: '#38bdf8' },
    { key: 'visitors', label: '방문자', color: '#34d399' },
  ]

  const path = (key: keyof TrafficPoint) =>
    series.map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(d[key] as number).toFixed(1)}`).join(' ')

  const ticks = 4
  const gridVals = Array.from({ length: ticks + 1 }, (_, i) => Math.round((max / ticks) * i))
  // x축 라벨은 과밀 방지를 위해 최대 8개만
  const labelStep = Math.max(1, Math.ceil(n / 8))

  return (
    <div>
      <div className="flex items-center gap-4 mb-3">
        {lines.map((l) => (
          <div key={l.key} className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 rounded-full" style={{ backgroundColor: l.color }} />
            <span className="text-xxs text-slate-400 font-medium">{l.label}</span>
          </div>
        ))}
      </div>
      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[520px]" style={{ height: H }}>
          {/* 격자 + Y축 눈금 */}
          {gridVals.map((gv, i) => {
            const gy = PAD.t + ih - (i / ticks) * ih
            return (
              <g key={i}>
                <line x1={PAD.l} y1={gy} x2={W - PAD.r} y2={gy} stroke="#1e2d45" strokeWidth={1} />
                <text x={PAD.l - 6} y={gy + 3} textAnchor="end" fontSize={9} fill="#64748b">
                  {gv.toLocaleString()}
                </text>
              </g>
            )
          })}
          {/* 라인 */}
          {lines.map((l) => (
            <path key={l.key} d={path(l.key)} fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {/* x축 라벨 */}
          {series.map((d, i) =>
            i % labelStep === 0 ? (
              <text key={d.date} x={x(i)} y={H - 8} textAnchor="middle" fontSize={9} fill="#64748b">
                {d.date.slice(5)}
              </text>
            ) : null,
          )}
        </svg>
      </div>
    </div>
  )
}

// ── 인라인 SVG 도넛 (유입 채널) ──
function ChannelDonut({ channel }: { channel: ChannelBreakdown }) {
  const segs = CHANNEL_META.map((m) => ({ ...m, value: channel[m.key] ?? 0 }))
  const total = segs.reduce((s, x) => s + x.value, 0)
  const R = 54
  const C = 2 * Math.PI * R
  let acc = 0

  if (total === 0) {
    return <EmptyState icon="📭" title="유입 채널 데이터 없음" />
  }

  return (
    <div className="flex items-center gap-6">
      <svg viewBox="0 0 140 140" className="w-32 h-32 flex-shrink-0 -rotate-90">
        <circle cx={70} cy={70} r={R} fill="none" stroke="#1e2d45" strokeWidth={16} />
        {segs.map((s) => {
          if (s.value === 0) return null
          const len = (s.value / total) * C
          const dash = `${len} ${C - len}`
          const off = -acc
          acc += len
          return (
            <circle
              key={s.key}
              cx={70}
              cy={70}
              r={R}
              fill="none"
              stroke={s.color}
              strokeWidth={16}
              strokeDasharray={dash}
              strokeDashoffset={off}
            />
          )
        })}
      </svg>
      <div className="flex-1 space-y-2">
        {segs.map((s) => (
          <div key={s.key} className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
              <span className="text-slate-300">{s.label}</span>
            </div>
            <span className="tabular-nums text-slate-200 font-semibold">
              {s.value.toLocaleString()}
              <span className="text-slate-500 font-normal ml-1.5">
                {total ? ((s.value / total) * 100).toFixed(0) : 0}%
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── 이름·세션 막대 리스트 (UTM / 기기) ──
function NamedBars({ rows, unit = '세션' }: { rows: NamedCount[]; unit?: string }) {
  if (!rows || rows.length === 0) return <EmptyState icon="📭" title="데이터 없음" />
  const max = Math.max(1, ...rows.map((r) => r.sessions))
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.value}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm text-slate-300 truncate max-w-[70%]">{r.value || '(없음)'}</span>
            <span className="text-xxs text-slate-400 tabular-nums">{r.sessions.toLocaleString()} {unit}</span>
          </div>
          <div className="h-1.5 rounded-full bg-navy-900 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-alpha-red to-red-700"
              style={{ width: `${(r.sessions / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

const cardCls = 'rounded-xl bg-navy-800 border border-navy-700 shadow-card'
const panelHead = 'text-sm font-bold text-white mb-4 flex items-center gap-2'

export default function TrafficAnalytics() {
  const [days, setDays] = useState<Days>(30)

  const overview = useOverview(days)
  const traffic = useTraffic(days)
  const sources = useSources(days)
  const pages = usePages(days)
  const devices = useDevices(days)
  const attribution = useAttribution(days)
  const leads = useLeads(days)

  const anyError =
    overview.isError || traffic.isError || sources.isError ||
    pages.isError || devices.isError || attribution.isError || leads.isError
  const coreLoading = overview.isLoading || traffic.isLoading

  const ov = overview.data
  const tiles = [
    { label: '페이지뷰', value: num(ov?.pageviews), accent: 'from-cyan-500 to-blue-600', icon: '📄' },
    { label: '방문자', value: num(ov?.visitors), accent: 'from-emerald-500 to-green-600', icon: '👣' },
    { label: '세션', value: num(ov?.sessions), accent: 'from-violet-500 to-purple-600', icon: '🧭' },
    { label: '가입', value: num(ov?.signups), accent: 'from-amber-500 to-orange-600', icon: '🆕' },
    { label: '전환율', value: ov ? pct(ov.conversion_rate) : '—', accent: 'from-alpha-red to-red-700', icon: '🎯' },
    { label: '유료전환', value: ov ? `${num(ov.paid_signups)} (${pct(ov.paid_rate)})` : '—', accent: 'from-rose-500 to-pink-600', icon: '💳' },
    { label: '최다 유입', value: ov?.top_source || '—', accent: 'from-sky-500 to-indigo-600', icon: '🔗' },
  ]

  const periodBtn = (active: boolean) =>
    `px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all ${
      active
        ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
        : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white hover:bg-navy-700'
    }`

  const series = traffic.data?.series ?? []
  const src = sources.data

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🌐"
        title="트래픽·유입경로"
        subtitle={`${ov?.surface_label ?? '홈페이지'} 기준 · 방문 트래픽 추이 · 유입경로(referrer/UTM) · 페이지·기기·가입 귀속 · /api/admin/analytics`}
        actions={
          <div className="flex gap-2">
            {([7, 30, 90] as const).map((p) => (
              <button key={p} onClick={() => setDays(p)} className={periodBtn(days === p)}>
                {p}일
              </button>
            ))}
          </div>
        }
      />

      {anyError && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 일부 트래픽 지표를 불러오지 못했습니다 — 해당 영역 수치가 정확하지 않을 수 있습니다.
        </div>
      )}

      {/* ── 요약 타일 ── */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4 mb-6">
        {tiles.map((t) => (
          <div
            key={t.label}
            className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 hover:-translate-y-0.5 transition-all shadow-card overflow-hidden"
          >
            <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${t.accent}`} />
            <div className="flex items-start justify-between mb-3">
              <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase">{t.label}</p>
              <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${t.accent} flex items-center justify-center text-base shadow-lg`}>
                {t.icon}
              </div>
            </div>
            <p className={`text-xl font-extrabold tabular-nums truncate ${overview.isLoading ? 'text-slate-600' : 'text-white'}`} title={String(t.value)}>
              {overview.isLoading ? '…' : t.value}
            </p>
          </div>
        ))}
      </div>

      {/* ── 폰 앱 · PC 프로그램 사용량 ─────────────────────────────────────
          ★위 타일과 «섞지 않는다»★ 앱을 켠 것은 홈페이지 방문이 아니다. 섞으면
          「방문자」가 부풀고 전환율(가입/세션)의 분모만 커져 조용히 낮아진다(§178).
          그렇다고 버리지도 않는다 — 여기 따로 적는다. 서버가 `product_usage` 로
          가려서 보내 준다(`analytics_surface.py`). */}
      {ov?.product_usage && (
        <div className={`${cardCls} p-5 mb-6`}>
          <h3 className={panelHead}>📱 제품 사용량 — 위 트래픽과 별개</h3>
          <p className="text-xxs text-slate-500 mb-3">
            홈페이지 방문 수에 섞지 않았습니다. <b className="text-slate-400">세션은 «실행 횟수»</b>이지
            사람 수가 아닙니다 — 앱을 다시 켜면 새 세션입니다.
          </p>
          <div className="grid grid-cols-2 gap-4">
            {([
              { key: 'app' as const, label: '폰 앱', icon: '📱' },
              { key: 'pc' as const, label: 'PC 프로그램', icon: '🖥️' },
            ]).map((s) => {
              const u = ov.product_usage?.[s.key]
              return (
                <div key={s.key} className="rounded-lg p-4 bg-navy-850 border border-navy-700">
                  <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase mb-2">
                    {s.icon} {s.label}
                  </p>
                  {u ? (
                    <div className="flex items-end gap-4">
                      <div>
                        <p className="text-lg font-extrabold tabular-nums text-white">{num(u.pageviews)}</p>
                        <p className="text-xxs text-slate-500">화면 열람</p>
                      </div>
                      <div>
                        <p className="text-lg font-extrabold tabular-nums text-white">{num(u.sessions)}</p>
                        <p className="text-xxs text-slate-500">실행</p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">아직 기록이 없습니다.</p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── 트래픽 추이 ── */}
      <div className={`${cardCls} p-5 mb-6`}>
        <h3 className={panelHead}>📈 트래픽 추이 ({days}일)</h3>
        {traffic.isLoading ? (
          <LoadingSpinner />
        ) : series.length === 0 ? (
          <EmptyState icon="📭" title="트래픽 데이터가 없습니다" description="선택한 기간에 집계된 방문 기록이 없습니다." />
        ) : (
          <TrendChart series={series} />
        )}
      </div>

      {/* ── 유입 채널 · Top 리퍼러 ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
        <div className={`${cardCls} p-5`}>
          <h3 className={panelHead}>🍩 유입 채널</h3>
          {sources.isLoading ? (
            <LoadingSpinner />
          ) : src?.channel ? (
            <ChannelDonut channel={src.channel} />
          ) : (
            <EmptyState icon="📭" title="유입 채널 데이터 없음" />
          )}
        </div>

        <div className={`${cardCls} p-5`}>
          <h3 className={panelHead}>🔗 Top 리퍼러</h3>
          {sources.isLoading ? (
            <LoadingSpinner />
          ) : !src?.referrers || src.referrers.length === 0 ? (
            <EmptyState icon="📭" title="리퍼러 데이터 없음" />
          ) : (
            <div className="max-h-64 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="text-xxs text-slate-500 uppercase tracking-wider">
                  <tr className="border-b border-navy-700">
                    <th className="text-left font-bold py-2">호스트</th>
                    <th className="text-right font-bold py-2">세션</th>
                    <th className="text-right font-bold py-2">PV</th>
                  </tr>
                </thead>
                <tbody>
                  {src.referrers.map((r) => (
                    <tr key={r.host} className="border-b border-navy-800/60 hover:bg-navy-750/40">
                      <td className="py-2 text-slate-300 truncate max-w-[220px]">{r.host || '(직접 유입)'}</td>
                      <td className="py-2 text-right tabular-nums text-slate-200">{r.sessions.toLocaleString()}</td>
                      <td className="py-2 text-right tabular-nums text-slate-400">{r.pageviews.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── UTM source / medium / campaign ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-6">
        <div className={`${cardCls} p-5`}>
          <h3 className={panelHead}>🏷️ UTM Source</h3>
          {sources.isLoading ? <LoadingSpinner /> : <NamedBars rows={src?.utm_source ?? []} />}
        </div>
        <div className={`${cardCls} p-5`}>
          <h3 className={panelHead}>📡 UTM Medium</h3>
          {sources.isLoading ? <LoadingSpinner /> : <NamedBars rows={src?.utm_medium ?? []} />}
        </div>
        <div className={`${cardCls} p-5`}>
          <h3 className={panelHead}>📣 UTM Campaign</h3>
          {sources.isLoading ? <LoadingSpinner /> : <NamedBars rows={src?.utm_campaign ?? []} />}
        </div>
      </div>

      {/* ── Top 페이지 · 기기 분포 ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
        <div className={`${cardCls} p-5`}>
          <h3 className={panelHead}>📃 Top 페이지</h3>
          {pages.isLoading ? (
            <LoadingSpinner />
          ) : !pages.data || pages.data.length === 0 ? (
            <EmptyState icon="📭" title="페이지 데이터 없음" />
          ) : (
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="text-xxs text-slate-500 uppercase tracking-wider">
                  <tr className="border-b border-navy-700">
                    <th className="text-left font-bold py-2">경로</th>
                    <th className="text-right font-bold py-2">PV</th>
                    <th className="text-right font-bold py-2">세션</th>
                  </tr>
                </thead>
                <tbody>
                  {pages.data.map((p) => (
                    <tr key={p.path} className="border-b border-navy-800/60 hover:bg-navy-750/40">
                      <td className="py-2 text-slate-300 truncate max-w-[220px]" title={p.path}>{p.path}</td>
                      <td className="py-2 text-right tabular-nums text-slate-200">{p.pageviews.toLocaleString()}</td>
                      <td className="py-2 text-right tabular-nums text-slate-400">{p.sessions.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className={`${cardCls} p-5`}>
          <h3 className={panelHead}>📱 기기 분포</h3>
          {devices.isLoading ? <LoadingSpinner /> : <NamedBars rows={devices.data?.device_type ?? []} />}
        </div>
      </div>

      {/* ── 가입 귀속 ── */}
      <div className={`${cardCls} p-5`}>
        <h3 className={panelHead}>🧬 가입 귀속 (Attribution)</h3>
        {attribution.isLoading ? (
          <LoadingSpinner />
        ) : !attribution.data || attribution.data.length === 0 ? (
          <EmptyState icon="📭" title="가입 귀속 데이터 없음" description="선택한 기간에 유입경로가 귀속된 가입 건이 없습니다." />
        ) : (
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="text-xxs text-slate-500 uppercase tracking-wider">
                <tr className="border-b border-navy-700">
                  <th className="text-left font-bold py-2">Source</th>
                  <th className="text-left font-bold py-2">Medium</th>
                  <th className="text-left font-bold py-2">Campaign</th>
                  <th className="text-right font-bold py-2">가입</th>
                  <th className="text-right font-bold py-2">결제</th>
                  <th className="text-right font-bold py-2">전환율</th>
                  <th className="text-right font-bold py-2">매출</th>
                </tr>
              </thead>
              <tbody>
                {attribution.data.map((a, i) => (
                  <tr key={`${a.source}-${a.medium}-${a.campaign}-${i}`} className="border-b border-navy-800/60 hover:bg-navy-750/40">
                    <td className="py-2 text-slate-300 truncate max-w-[160px]">{a.source || '(직접)'}</td>
                    <td className="py-2 text-slate-400 truncate max-w-[140px]">{a.medium || '—'}</td>
                    <td className="py-2 text-slate-400 truncate max-w-[160px]">{a.campaign || '—'}</td>
                    <td className="py-2 text-right tabular-nums text-slate-200 font-semibold">{a.signups.toLocaleString()}</td>
                    <td className="py-2 text-right tabular-nums text-emerald-400 font-semibold">{(a.paid ?? 0).toLocaleString()}</td>
                    <td className="py-2 text-right tabular-nums text-slate-400">{pct(a.paid_rate ?? 0)}</td>
                    <td className="py-2 text-right tabular-nums text-slate-300">{(a.revenue ?? 0).toLocaleString()}원</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── 상담 리드 유입경로 ── */}
      <div className={`${cardCls} p-5`}>
        <h3 className={panelHead}>📞 상담 리드 유입경로 (Consult Leads)</h3>
        {leads.isLoading ? (
          <LoadingSpinner />
        ) : !leads.data || leads.data.length === 0 ? (
          <EmptyState icon="📭" title="상담 리드 데이터 없음" description="선택한 기간에 유입경로가 귀속된 상담 신청이 없습니다." />
        ) : (
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="text-xxs text-slate-500 uppercase tracking-wider">
                <tr className="border-b border-navy-700">
                  <th className="text-left font-bold py-2">Source</th>
                  <th className="text-left font-bold py-2">Medium</th>
                  <th className="text-left font-bold py-2">Campaign</th>
                  <th className="text-right font-bold py-2">상담수</th>
                  <th className="text-right font-bold py-2">기존회원</th>
                </tr>
              </thead>
              <tbody>
                {leads.data.map((a, i) => (
                  <tr key={`${a.source}-${a.medium}-${a.campaign}-${i}`} className="border-b border-navy-800/60 hover:bg-navy-750/40">
                    <td className="py-2 text-slate-300 truncate max-w-[160px]">{a.source || '(직접)'}</td>
                    <td className="py-2 text-slate-400 truncate max-w-[140px]">{a.medium || '—'}</td>
                    <td className="py-2 text-slate-400 truncate max-w-[160px]">{a.campaign || '—'}</td>
                    <td className="py-2 text-right tabular-nums text-slate-200 font-semibold">{a.leads.toLocaleString()}</td>
                    <td className="py-2 text-right tabular-nums text-sky-400">{(a.matched_members ?? 0).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {coreLoading && series.length === 0 && !anyError && (
        <div className="sr-only">로딩 중</div>
      )}
    </div>
  )
}
