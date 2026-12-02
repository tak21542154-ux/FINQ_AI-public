/**
 * TrialManage.tsx — 무료체험 회원 관리 (v2)
 *
 * - 체험 D-day 뱃지 (D-3 이하 위험 표시)
 * - 브로커 / 투자금액 / 전화번호 컬럼
 * - 전환 버튼 → POST /api/v1/trial/convert
 * - 만료된 체험 회원 필터링
 * - 검색 + 페이지네이션
 *
 * v2.0 — 2026-03-28
 */
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemberList } from '../hooks/useMembers'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import api from '../lib/api'

// ──────────────────────────────
// 타입
// ──────────────────────────────

interface TrialRegistration {
  id: number
  user_id: number
  full_name: string
  email: string
  phone: string
  broker: string
  investment_amount?: string
  /** 랜딩에서 만들어 본 규칙·확인 맥락(JSON 문자열). 규칙 없이 바로 신청했으면 없다. */
  rule_context?: string | null
  created_at: string
}

interface TrialStatus {
  user_id: number
  status: string
  license_type: string
  license_key: string
  trial_end: string | null
  days_left: number
  is_expired: boolean
}

// ──────────────────────────────
// 랜딩 규칙 맥락 (2026-08-25)
//
// 상담원이 "이 분이 무엇을 보고 왔는지" 를 알고 전화하기 위한 값이다.
// 백엔드가 화이트리스트로 거른 코드만 오므로, 여기서는 코드→한글로 옮기기만 한다.
// ★모르는 코드는 코드 그대로 보여준다★ 지어낸 이름을 붙이면 상담이 틀어진다.
// ──────────────────────────────

const RULE_ENTRY: Record<string, string> = {
  rsi: 'RSI 과매도 반등', golden: '골든크로스', volume: '거래량 급증·전고점 돌파',
  volatility: '변동성 돌파', bollinger: '볼린저 하단 반등', macd: 'MACD 상향 돌파',
}
const RULE_EXEC: Record<string, string> = {
  split: '3회 분할', once: '일괄', split5: '5회 분할',
}
const RULE_RISK: Record<string, string> = {
  both: '목표·손절', target: '목표 도달', trailing: '추적 손절', stop: '손절만',
}
const RULE_STRICT: Record<string, string> = {
  loose: '느슨하게', base: '기본', tight: '엄격하게', custom: '직접 조정',
}
const RULE_ASSET: Record<string, string> = { stock: '주식', coin: '코인' }
const RULE_BAR: Record<string, string> = { day: '일봉', week: '주봉', month: '월봉' }
const RULE_FROM: Record<string, string> = {
  builder: '규칙만 만들어 봄', check: '한 종목 확인함', scan: '여러 종목 훑어봄',
}

interface RuleContext {
  asset?: string; entry?: string; exec?: string; risk?: string; splits?: number
  entry2?: string; win?: number; strict?: string; bar?: string
  market?: string; market_name?: string
  days?: number; hits?: number; scan?: number; from?: string
}

function parseRuleContext(raw?: string | null): RuleContext | null {
  if (!raw) return null
  try {
    const o = JSON.parse(raw)
    return (o && typeof o === 'object') ? (o as RuleContext) : null
  } catch {
    return null   // 깨진 값은 없는 것으로 — 억지로 보여주지 않는다
  }
}

/** 규칙 한 줄 요약. 담긴 것만 이어 붙인다(없는 항목은 그냥 빠진다). */
function ruleSummary(c: RuleContext): string {
  const parts: string[] = []
  if (c.asset) parts.push(RULE_ASSET[c.asset] || c.asset)
  if (c.entry) {
    let e = RULE_ENTRY[c.entry] || c.entry
    if (c.entry2) {
      e += ' + ' + (RULE_ENTRY[c.entry2] || c.entry2)
      e += c.win && c.win > 0 ? ` (${c.win}일 이내)` : ' (같은 날)'
    }
    parts.push(e)
  }
  // 분할 횟수가 왔으면 그 숫자를 쓴다 — RULE_EXEC 는 1·3·5 만 표현할 수 있어서,
  // 7회로 고르고 온 사람이 '3회 분할 매수' 로 보이면 상담이 어긋난다.
  if (typeof c.splits === 'number' && c.splits >= 1 && c.splits <= 20) {
    parts.push(c.splits === 1 ? '한 번에 매수' : `${c.splits}회 분할 매수`)
  } else if (c.exec) parts.push(RULE_EXEC[c.exec] || c.exec)
  if (c.risk) parts.push(RULE_RISK[c.risk] || c.risk)
  if (c.strict) parts.push('강도 ' + (RULE_STRICT[c.strict] || c.strict))
  // 같은 규칙도 일봉과 주봉은 성격이 완전히 다르다 — 상담에서 바로 쓰인다.
  if (c.bar) parts.push(RULE_BAR[c.bar] || c.bar)
  return parts.join(' · ')
}

/** 실제 시세로 확인해 본 맥락. 확인을 안 했으면 빈 문자열. */
function checkSummary(c: RuleContext): string {
  if (!c.market || c.days === undefined || c.hits === undefined) return ''
  const name = c.market_name || c.market
  let t = `${name} 최근 ${c.days}일 · 조건 성립 ${c.hits}일`
  if (c.scan) t += ` · 다른 ${c.scan}종목도 훑어봄`
  return t
}

function RuleContextCell({ raw }: { raw?: string | null }) {
  const c = parseRuleContext(raw)
  // ★없으면 없다고 한다★ 규칙 없이 바로 신청한 사람이 훨씬 많다(§178).
  if (!c) return <span className="text-slate-600 text-xxs">—</span>
  const rule = ruleSummary(c)
  const check = checkSummary(c)
  return (
    <div className="max-w-[280px] leading-relaxed">
      {rule && <div className="text-xxs text-slate-300">{rule}</div>}
      {check && <div className="text-xxs text-slate-500 mt-0.5">{check}</div>}
      {c.from && (
        <div className="text-xxs text-slate-600 mt-0.5">{RULE_FROM[c.from] || c.from}</div>
      )}
    </div>
  )
}

// ──────────────────────────────
// "무엇을 보고 신청했나" — 신청서에 딸려 온 규칙 맥락 집계 (2026-08-25)
//
// 한 건씩은 위 표에서 볼 수 있지만 "요즘 어떤 조건을 보고 오는가" 는 아무도 답할 수 없었다.
// 그 답이 있어야 랜딩 기본값·프리셋·상담 스크립트를 근거로 정할 수 있다.
// ★없으면 없다고 한다★ 규칙을 담아 온 신청이 없으면 빈 그래프 대신 사유를 보여 준다.
// ──────────────────────────────

interface Tally { value: string; count: number; name?: string | null }

interface RuleSummary {
  days: number
  total_trials: number
  with_rule: number
  with_check: number
  scan_count: number
  avg_scan_markets?: number | null
  by_entry: Tally[]
  by_asset: Tally[]
  by_bar: Tally[]
  by_strict: Tally[]
  by_from: Tally[]
  by_days: Tally[]
  top_markets: Tally[]
  reason: string
}

function TallyBars({ title, rows, label }: { title: string; rows: Tally[]; label?: (v: string) => string }) {
  if (!rows || rows.length === 0) return null
  const total = rows.reduce((a, x) => a + x.count, 0) || 1
  return (
    <div className="panel p-4">
      <h4 className="text-xxs font-bold text-slate-400 mb-2">{title}</h4>
      <div className="space-y-1.5">
        {rows.map(r => (
          <div key={r.value} className="flex items-center gap-2">
            <span className="text-xxs text-slate-300 w-40 shrink-0 truncate">
              {label ? label(r.value) : r.value}{r.name ? ` (${r.name})` : ''}
            </span>
            <div className="flex-1 h-2 bg-navy-800 rounded-full overflow-hidden">
              <div className="h-full bg-alpha-red/70" style={{ width: `${Math.round((r.count / total) * 100)}%` }} />
            </div>
            <span className="text-xxs font-bold text-slate-200 tabular-nums w-10 text-right">{r.count}건</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function RuleSummaryPanel() {
  const q = useQuery<RuleSummary>({
    queryKey: ['trial', 'rule-summary'],
    queryFn: () => api.get('/api/admin/trials/rule-summary?days=90'),
    staleTime: 300_000,
    retry: false,
  })
  if (q.isLoading) return null
  if (q.isError) {
    return (
      <div className="mb-5 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
        ⚠️ 규칙 집계를 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
      </div>
    )
  }
  const d = q.data
  if (!d) return null

  return (
    <div className="mb-6">
      <h3 className="text-sm font-bold text-white mb-1">무엇을 보고 신청했나 <span className="text-xxs font-normal text-slate-500">최근 {d.days}일</span></h3>
      <p className="text-[11px] text-gray-500 mb-3">
        랜딩에서 규칙을 만들고 신청까지 온 사람들이 무엇을 보고 있었는지입니다.
        숫자는 랜딩이 보내 준 사실만 쓰며, 규칙 없이 바로 신청한 사람은 여기에 들어가지 않습니다.
      </p>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
        {[
          { k: '신청 전체', v: `${d.total_trials}건` },
          { k: '규칙을 담아 옴', v: `${d.with_rule}건` },
          { k: '시세로 확인까지', v: `${d.with_check}건` },
          { k: '여러 종목 훑어봄', v: d.scan_count ? `${d.scan_count}건${d.avg_scan_markets ? ` · 평균 ${d.avg_scan_markets}종목` : ''}` : '0건' },
        ].map(c => (
          <div key={c.k} className="panel p-3">
            <div className="text-xxs text-slate-500">{c.k}</div>
            <div className="text-base font-bold text-slate-100 mt-0.5">{c.v}</div>
          </div>
        ))}
      </div>

      {d.reason ? (
        <div className="panel p-4 text-xxs text-slate-400">{d.reason}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <TallyBars title="어떤 조건" rows={d.by_entry} label={v => RULE_ENTRY[v] ?? v} />
          <TallyBars title="어디까지 해 보고 왔나" rows={d.by_from} label={v => RULE_FROM[v] ?? v} />
          <TallyBars title="봉 단위" rows={d.by_bar} label={v => RULE_BAR[v] ?? v} />
          <TallyBars title="조건 강도" rows={d.by_strict} label={v => RULE_STRICT[v] ?? v} />
          <TallyBars title="자산" rows={d.by_asset} label={v => RULE_ASSET[v] ?? v} />
          <TallyBars title="기간" rows={d.by_days} label={v => `${v}일`} />
          <TallyBars title="어떤 종목을 확인했나" rows={d.top_markets} />
        </div>
      )}
    </div>
  )
}

// ──────────────────────────────
// D-day 뱃지
// ──────────────────────────────

function DDayBadge({ days, expired }: { days: number; expired: boolean }) {
  const base = 'px-2 py-0.5 rounded-full text-xxs font-bold border'
  if (expired) return <span className={`${base} bg-slate-600/20 text-slate-400 border-slate-600/40`}>만료</span>
  if (days <= 1) return <span className={`${base} bg-loss/15 text-loss border-loss/30`}>D-{days}</span>
  if (days <= 3) return <span className={`${base} bg-warn/15 text-warn border-warn/30`}>D-{days}</span>
  return <span className={`${base} bg-profit/15 text-profit border-profit/30`}>D-{days}</span>
}

// ──────────────────────────────
// 전환 모달
// ──────────────────────────────

const PLAN_OPTIONS = [
  { value: 'starter', label: '스타터 (30일)', color: 'text-blue-400' },
  { value: 'pro', label: '프로 (90일)', color: 'text-purple-400' },
  { value: 'vip', label: 'VIP (365일)', color: 'text-yellow-400' },
]

function ConvertModal({ userId, name, onClose }: { userId: number; name: string; onClose: () => void }) {
  const [plan, setPlan] = useState('starter')
  const qc = useQueryClient()

  const convert = useMutation({
    mutationFn: () => api.post('/api/v1/trial/convert', { user_id: userId, plan }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'members'] })
      qc.invalidateQueries({ queryKey: ['trial', 'list'] })
      onClose()
    },
  })

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-navy-800 border border-navy-700 rounded-2xl shadow-card p-6 w-80" onClick={e => e.stopPropagation()}>
        <h3 className="text-lg font-bold text-white mb-1">정식 회원 전환</h3>
        <p className="text-sm text-slate-400 mb-4">{name} 회원을 정식 구독으로 전환합니다.</p>

        <div className="space-y-2 mb-5">
          {PLAN_OPTIONS.map(opt => (
            <label key={opt.value} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${plan === opt.value ? 'border-alpha-red bg-alpha-red/10' : 'border-navy-700 hover:border-navy-600'}`}>
              <input type="radio" name="plan" value={opt.value} checked={plan === opt.value} onChange={() => setPlan(opt.value)} className="accent-alpha-red" />
              <span className={`font-medium text-sm ${opt.color}`}>{opt.label}</span>
            </label>
          ))}
        </div>

        {convert.isError && (
          <p className="text-loss text-xs mb-3">전환 실패. 다시 시도해주세요.</p>
        )}

        <div className="flex gap-2">
          <button onClick={onClose} className="btn btn-ghost flex-1">취소</button>
          <button
            onClick={() => convert.mutate()}
            disabled={convert.isPending}
            className="btn btn-primary flex-1"
          >
            {convert.isPending ? '처리중...' : '전환 확정'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ──────────────────────────────
// 체험 일괄 연장 (회장님 지시 2026-09-07: "무료체험 신청한 사람들 9월말까지 전부 다")
//
// 이 경로는 어드민 화면에 없었다 — 서버토큰(`/api/admin/maintenance/extend_all_trials`)
// 을 아는 사람이 curl 로만 부를 수 있었고, 그때까지 만료로 잠긴 체험 고객은
// 로그인조차 못 한 채 기다렸다. 여기서 부르는 것은 관리자 JWT 경로다.
//
// ★반영 전에 반드시 미리보기를 먼저 본다★ 무엇이 어떻게 바뀌는지(이전 만료일 →
//   새 만료일, 되살아날 계정 수)를 본 뒤에만 [반영] 이 열린다.
// ★성공을 위장하지 않는다(§178)★ 예외가 안 났다고 성공이라 하지 않고 응답 본문의
//   ok 를 직접 본다. 실패하면 "고객 라이센스는 그대로입니다"라고 분명히 적는다.
// ──────────────────────────────

interface ExtendRow {
  user_id: number
  license_id: number
  prev_end_date_kst: string
  new_end_date_kst: string
  prev_status: string
  new_status: string
  will_reactivate_account: boolean
}

interface ExtendResult {
  ok?: boolean
  error?: string
  dry_run?: boolean
  until_date?: string
  count?: number
  would_update?: ExtendRow[]
  updated_count?: number
  reactivated_accounts?: number
  updated?: ExtendRow[]
}

// ★하드코딩 날짜가 부패했었다(2026-10-10)★ 이 화면이 열릴 때 입력창을
//   고정 날짜('2026-09-30')로 채웠다. 그 날이 지나면 관리자가 화면을 열자마자
//   "이미 지난 날짜로 연장"을 누를 수 있는 상태가 됐다 — 운영 중 실제로 그
//   값이 그대로 남아 있었다. 열 때마다 "지금부터 N일 뒤"로 다시 계산한다.
function _defaultUntilDate(days = 30): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

function BulkExtendModal({ onClose }: { onClose: () => void }) {
  const [until, setUntil] = useState(_defaultUntilDate)
  const [preview, setPreview] = useState<ExtendResult | null>(null)
  const [applied, setApplied] = useState<ExtendResult | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const qc = useQueryClient()

  // 날짜를 바꾸면 앞서 본 미리보기는 더 이상 이 날짜의 것이 아니다.
  // 옛 미리보기를 근거로 새 날짜를 반영하는 일이 없도록 지운다.
  function changeUntil(v: string) {
    setUntil(v)
    setPreview(null)
    setApplied(null)
    setFailure(null)
  }

  const dryRun = useMutation({
    mutationFn: () => api.post<ExtendResult>('/api/v1/trial/extend_all', { until_date: until, dry_run: true }),
    onSuccess: (r: ExtendResult) => {
      if (r?.ok !== true) {
        setPreview(null)
        setFailure(r?.error || '미리보기를 가져오지 못했습니다.')
        return
      }
      setFailure(null)
      setPreview(r)
    },
    onError: (e: any) => {
      setPreview(null)
      setFailure(e?.message || '미리보기 요청이 실패했습니다.')
    },
  })

  const apply = useMutation({
    mutationFn: () => api.post<ExtendResult>('/api/v1/trial/extend_all', { until_date: until, dry_run: false }),
    onSuccess: (r: ExtendResult) => {
      // ★HTTP 200 이 곧 성공이 아니다★ 반영이 안 됐는데 "연장했습니다"라고 적으면
      //   운영자는 끝난 줄 알고 손을 떼고, 고객은 계속 잠긴 채로 남는다.
      if (r?.ok !== true || r?.dry_run !== false) {
        setFailure((r?.error || '연장되지 않았습니다.') + ' — 고객 라이센스는 그대로입니다.')
        return
      }
      setFailure(null)
      setApplied(r)
      qc.invalidateQueries({ queryKey: ['trial'] })
      qc.invalidateQueries({ queryKey: ['admin', 'members'] })
    },
    onError: (e: any) => {
      setFailure((e?.message || '요청이 실패했습니다.') + ' — 고객 라이센스는 그대로입니다.')
    },
  })

  const rows = applied?.updated ?? preview?.would_update ?? []
  const targetCount = applied?.updated_count ?? preview?.count ?? 0
  const willReactivate = (preview?.would_update ?? []).filter(r => r.will_reactivate_account).length

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-navy-800 border border-navy-700 rounded-2xl shadow-card p-6 w-[600px] max-w-full max-h-[86vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        <h3 className="text-lg font-bold text-white mb-1">체험 일괄 연장</h3>
        <p className="text-xxs text-slate-400 leading-relaxed mb-4">
          모든 무료체험 라이센스의 만료일을 지정한 날짜(그날 23:59:59 KST)까지 늘립니다.
          만료로 <b className="text-slate-200">잠긴</b> 계정만 다시 열리고, 직접 취소한 계정은
          만료일만 늘어납니다. 정지된 예약매매·인스턴스는 자동으로 다시 켜지지 않습니다.
        </p>

        <div className="flex items-end gap-2 mb-4">
          <label className="flex-1">
            <span className="block text-xxs text-slate-500 mb-1">연장할 날짜</span>
            <input
              type="date"
              value={until}
              onChange={e => changeUntil(e.target.value)}
              className="w-full bg-navy-850 border border-navy-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-alpha-red"
            />
          </label>
          <button
            onClick={() => dryRun.mutate()}
            disabled={dryRun.isPending || apply.isPending}
            className="btn btn-ghost"
          >
            {dryRun.isPending ? '확인중...' : '미리보기'}
          </button>
        </div>

        {failure && (
          <div className="mb-4 px-3 py-2.5 rounded-lg text-xs bg-loss/10 border border-loss/40 text-loss">
            ⚠️ {failure}
          </div>
        )}

        {applied && (
          <div className="mb-4 px-3 py-2.5 rounded-lg text-xs bg-profit/10 border border-profit/40 text-profit">
            ✅ 체험 {applied.updated_count ?? 0}건의 만료일을 {applied.until_date} 까지 늘렸습니다.
            {' '}만료로 잠겨 있던 계정 {applied.reactivated_accounts ?? 0}개가 다시 열렸습니다.
          </div>
        )}

        {!applied && preview && (
          <div className="mb-4 px-3 py-2.5 rounded-lg text-xs bg-warn/10 border border-warn/40 text-warn">
            {targetCount === 0
              ? '연장할 체험 라이센스가 없습니다 — 아직 아무것도 바꾸지 않았습니다.'
              : `대상 ${targetCount}건 · 이 중 ${willReactivate}개 계정이 다시 열립니다. 아직 반영하지 않았습니다.`}
          </div>
        )}

        {rows.length > 0 && (
          <div className="mb-4 border border-navy-700 rounded-lg overflow-hidden">
            <div className="max-h-56 overflow-y-auto">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-navy-850">
                  <tr className="text-xxs text-slate-500 font-bold uppercase tracking-wider">
                    <th className="px-3 py-2">회원</th>
                    <th className="px-3 py-2">이전 만료일</th>
                    <th className="px-3 py-2">새 만료일</th>
                    <th className="px-3 py-2">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.license_id} className="text-xxs border-t border-navy-700/60">
                      <td className="px-3 py-2 text-slate-400 font-mono tabular-nums">#{r.user_id}</td>
                      <td className="px-3 py-2 text-slate-500 tabular-nums">{r.prev_end_date_kst}</td>
                      <td className="px-3 py-2 text-slate-200 tabular-nums">{r.new_end_date_kst}</td>
                      <td className="px-3 py-2">
                        {r.will_reactivate_account
                          ? <span className="text-profit">{r.prev_status} → {r.new_status} · 계정 열림</span>
                          : <span className="text-slate-500">{r.prev_status} 유지</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex gap-2">
          <button onClick={onClose} className="btn btn-ghost flex-1">닫기</button>
          {!applied && (
            <button
              onClick={() => apply.mutate()}
              disabled={!preview || targetCount === 0 || apply.isPending || dryRun.isPending}
              className="btn btn-primary flex-1 disabled:opacity-40 disabled:cursor-not-allowed"
              title={!preview ? '먼저 미리보기로 대상을 확인하세요' : undefined}
            >
              {apply.isPending ? '반영중...' : '이 내용으로 반영'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ──────────────────────────────
// 체험 상태 행
// ──────────────────────────────

function TrialRow({ member, trialInfo, onConvert, index }: {
  member: { id: number; username: string; email: string; full_name: string | null; created_at: string }
  trialInfo?: TrialRegistration
  onConvert: (userId: number, name: string) => void
  index: number
}) {
  const statusQuery = useQuery<TrialStatus>({
    queryKey: ['trial', 'status', member.id],
    queryFn: () => api.get(`/api/v1/trial/status/${member.id}`),
    staleTime: 60_000,
    retry: false,
  })
  const status = statusQuery.data

  return (
    <tr className={`text-sm border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${index % 2 ? 'bg-navy-850/30' : ''}`}>
      <td className="px-4 py-3 text-slate-500 font-mono text-xxs tabular-nums">#{member.id}</td>
      <td className="px-4 py-3 font-medium text-slate-200">{member.username}</td>
      <td className="px-4 py-3 text-slate-300">{member.full_name || trialInfo?.full_name || '—'}</td>
      <td className="px-4 py-3 text-xxs text-slate-400 tabular-nums">{trialInfo?.phone || '—'}</td>
      <td className="px-4 py-3 text-xxs text-slate-400">{trialInfo?.broker || '—'}</td>
      <td className="px-4 py-3 text-xxs text-slate-400 tabular-nums">{trialInfo?.investment_amount || '—'}</td>
      <td className="px-4 py-3"><RuleContextCell raw={trialInfo?.rule_context} /></td>
      <td className="px-4 py-3">
        {status ? (
          <DDayBadge days={status.days_left} expired={status.is_expired} />
        ) : (
          <span className="text-slate-600 text-xxs">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-xxs text-slate-500 tabular-nums">
        {status?.trial_end ? new Date(status.trial_end).toLocaleDateString('ko-KR') : '—'}
      </td>
      <td className="px-4 py-3 text-xxs text-slate-500 tabular-nums">
        {new Date(member.created_at).toLocaleDateString('ko-KR')}
      </td>
      <td className="px-4 py-3">
        {(!status?.is_expired) && (
          <button
            onClick={() => onConvert(member.id, member.full_name || member.username)}
            className="px-3 py-1 rounded-lg bg-alpha-red/15 text-alpha-red-bright border border-alpha-red/30 text-xxs font-bold hover:bg-alpha-red hover:text-white transition-colors"
          >
            전환
          </button>
        )}
      </td>
    </tr>
  )
}

// ──────────────────────────────
// 메인 컴포넌트
// ──────────────────────────────

export default function TrialManage() {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [showExpired, setShowExpired] = useState(false)
  const [convertTarget, setConvertTarget] = useState<{ userId: number; name: string } | null>(null)
  const [showBulkExtend, setShowBulkExtend] = useState(false)

  const { data, isLoading, isError } = useMemberList(page, 20, search, 'trial')

  // TrialRegistration 목록 (broker/phone/investment_amount 등 상세정보)
  const trialListQuery = useQuery<TrialRegistration[]>({
    queryKey: ['trial', 'list'],
    queryFn: () => api.get('/api/admin/trials/list'),
    staleTime: 120_000,
    retry: false,
  })
  const trialMap = new Map<number, TrialRegistration>(
    (trialListQuery.data || []).map(t => [t.user_id, t])
  )

  const members = (data?.items || []).filter(m => {
    if (!showExpired && m.license_status === 'locked') return false
    return true
  })

  const todayNew = members.filter(m => {
    const d = new Date(m.created_at)
    const today = new Date()
    return d.toDateString() === today.toDateString()
  }).length

  return (
    <div className="p-6 min-h-screen">
      {/* 헤더 */}
      <PageHeader
        icon="🎯"
        title="무료체험 관리"
        subtitle="체험 D-day · 증권사·투자금액 · 정식 구독 전환"
        actions={
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowBulkExtend(true)}
              className="px-3 py-1.5 rounded-lg bg-alpha-red/15 text-alpha-red-bright border border-alpha-red/30 text-xs font-bold hover:bg-alpha-red hover:text-white transition-colors"
            >
              📅 체험 일괄 연장
            </button>
            <label className="flex items-center gap-2 text-sm text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={showExpired}
                onChange={e => setShowExpired(e.target.checked)}
                className="accent-alpha-red"
              />
              만료 회원 포함
            </label>
            <div className="flex items-center gap-2 bg-navy-800 border border-navy-700 rounded-lg px-3 py-1.5 w-56">
              <span className="text-slate-500 text-sm">🔍</span>
              <input
                type="text"
                placeholder="이름 / 아이디 / 이메일…"
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1) }}
                className="flex-1 bg-transparent border-0 outline-none text-sm text-white placeholder-slate-600 focus:ring-0"
              />
            </div>
          </div>
        }
      />

      {isError && (
        <div className="mb-5 flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 체험 회원 목록을 불러오지 못했습니다 — 백엔드 연결 상태를 확인해 주세요.
        </div>
      )}

      <RuleSummaryPanel />

      {/* 요약 카드 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        {[
          { label: '전체 체험 신청', value: data?.total ?? '—', accent: 'from-cyan-500 to-blue-600', icon: '📋', color: 'text-white' },
          { label: '현재 체험 중', value: members.length, accent: 'from-alpha-red to-red-700', icon: '🎯', color: 'text-profit' },
          { label: '오늘 신규', value: todayNew, accent: 'from-amber-500 to-orange-600', icon: '✨', color: 'text-warn' },
        ].map(k => (
          <div
            key={k.label}
            className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 hover:-translate-y-0.5 transition-all shadow-card overflow-hidden"
          >
            <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${k.accent}`} />
            <div className="flex items-start justify-between mb-3">
              <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase">{k.label}</p>
              <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${k.accent} flex items-center justify-center text-base shadow-lg`}>{k.icon}</div>
            </div>
            <p className={`text-2xl font-extrabold tabular-nums ${isLoading ? 'text-slate-600' : k.color}`}>{isLoading ? '…' : k.value}</p>
          </div>
        ))}
      </div>

      {/* 테이블 */}
      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : members.length === 0 ? (
          <EmptyState
            icon={search ? '🔍' : '📭'}
            title={search ? '검색 결과가 없습니다' : '체험 회원이 없습니다'}
            description={search ? '다른 조건으로 다시 검색해 주세요.' : '현재 체험 중인 회원이 없습니다.'}
          />
        ) : (
          <div className="overflow-x-auto max-h-[64vh]">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">아이디</th>
                  <th className="px-4 py-3">이름</th>
                  <th className="px-4 py-3">전화번호</th>
                  <th className="px-4 py-3">증권사</th>
                  <th className="px-4 py-3">투자예정금액</th>
                  <th className="px-4 py-3">확인한 규칙</th>
                  <th className="px-4 py-3">D-day</th>
                  <th className="px-4 py-3">만료일</th>
                  <th className="px-4 py-3">신청일</th>
                  <th className="px-4 py-3">전환</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m, i) => (
                  <TrialRow
                    key={m.id}
                    index={i}
                    member={m}
                    trialInfo={trialMap.get(m.id)}
                    onConvert={(userId, name) => setConvertTarget({ userId, name })}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 페이지네이션 */}
      {!isLoading && members.length > 0 && (data?.total_pages || 1) > 1 && (
        <div className="flex justify-center gap-1.5 mt-5">
          {Array.from({ length: Math.min(data?.total_pages || 1, 5) }, (_, i) => i + 1).map(p => (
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

      {/* 체험 일괄 연장 모달 */}
      {showBulkExtend && <BulkExtendModal onClose={() => setShowBulkExtend(false)} />}

      {/* 전환 모달 */}
      {convertTarget && (
        <ConvertModal
          userId={convertTarget.userId}
          name={convertTarget.name}
          onClose={() => setConvertTarget(null)}
        />
      )}
    </div>
  )
}
