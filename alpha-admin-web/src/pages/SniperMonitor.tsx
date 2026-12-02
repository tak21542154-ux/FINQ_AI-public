// WILD_SNIPER 봇 모니터 (어드민, v9 — 2026-05-11)
//
// /api/sniper/active 폴링 → 가동 중인 모든 봇 표시.
// 5초마다 새로고침 — 인스턴스/포지션/통계 실시간.
//
// 2026-09-10 — 봇마다 «누구의 어떤 계좌인가» 를 함께 적는다. 계좌를 [정지] 로
// 내려둔 채 봇만 도는 회가 실제로 만들어지는데(봇 시작 라우트가 인스턴스 상태를
// 보지 않는다), 그때 고객 화면은 '중지' 인데 거래소에서는 주문이 나간다.
// ★모르면 「정상」이라 하지 않는다(§178)★ 서버가 소유자를 못 찾으면 null 이 오고,
// 화면은 「확인 불가」라고 적지 어긋남 없음이라고 적지 않는다.

import { useMemo } from 'react'
import { useSniperBots, instanceStatusLabel, type SniperBot } from '../hooks/useSniperBots'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

const pnlColor = (n: number) => (n >= 0 ? 'text-profit' : 'text-loss')

export default function SniperMonitor() {
  const { data, isLoading, isError } = useSniperBots()
  const bots = data?.bots ?? []

  const aggregate = useMemo(() => {
    let total = 0
    let running = 0
    let pnlToday = 0
    let pnlTotal = 0
    let tradesToday = 0
    let positions = 0
    let mismatched = 0
    let unknownOwner = 0
    for (const b of bots) {
      total += 1
      if (b.running) running += 1
      pnlToday += b.stats.pnl_today || 0
      pnlTotal += b.stats.pnl_total || 0
      tradesToday += b.stats.trades_total || 0
      positions += b.positions.length
      // ★확인된 것만 센다★ null(모름)은 어긋남으로도 정상으로도 세지 않는다.
      if (b.bot_running_on_inactive_instance === true) mismatched += 1
      if (b.running && b.bot_running_on_inactive_instance == null) unknownOwner += 1
    }
    return { total, running, pnlToday, pnlTotal, tradesToday, positions, mismatched, unknownOwner }
  }, [bots])

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🚀"
        title="WILD_SNIPER 봇 모니터"
        subtitle="가동 봇·포지션·손익 실시간 감시 · 5초 갱신"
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
          <EmptyState icon="⚠️" title="봇 상태를 불러올 수 없습니다" description="백엔드 연결 상태를 확인한 뒤 다시 시도해 주세요." />
        </div>
      ) : (
        <>
          {/* KPI */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 mb-6">
            <Kpi label="가동 봇" value={`${aggregate.running} / ${aggregate.total}`} accent="from-alpha-red to-red-700" icon="🚀" />
            <Kpi
              label="오늘 PnL"
              value={`${aggregate.pnlToday >= 0 ? '+' : ''}${aggregate.pnlToday.toFixed(2)}`}
              sub="USDT"
              accent="from-emerald-500 to-green-600"
              color={pnlColor(aggregate.pnlToday)}
            />
            <Kpi
              label="누적 PnL"
              value={`${aggregate.pnlTotal >= 0 ? '+' : ''}${aggregate.pnlTotal.toFixed(2)}`}
              sub="USDT"
              accent="from-violet-500 to-purple-600"
              color={pnlColor(aggregate.pnlTotal)}
            />
            <Kpi label="오늘 거래" value={`${aggregate.tradesToday}회`} accent="from-cyan-500 to-blue-600" icon="🔁" />
            <Kpi label="진행 포지션" value={`${aggregate.positions}건`} accent="from-amber-500 to-orange-600" icon="📌" />
          </div>

          {aggregate.mismatched > 0 && (
            <div className="mb-6 rounded-xl border border-loss/40 bg-loss/10 px-4 py-3">
              <p className="text-sm font-bold text-loss">
                ⚠️ 계좌를 멈춰 뒀는데 봇만 도는 계좌 {aggregate.mismatched}건
              </p>
              <p className="text-xxs text-slate-400 mt-1">
                고객 화면에는 '중지'로 보이지만 거래소에서는 주문이 나갑니다. 아래 카드에서 소유자를 확인한 뒤 봇을 정지시켜 주세요.
              </p>
            </div>
          )}
          {aggregate.unknownOwner > 0 && (
            <div className="mb-6 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3">
              <p className="text-sm font-bold text-warn">
                ℹ️ 소유자·계좌 상태를 확인하지 못한 가동 봇 {aggregate.unknownOwner}건
              </p>
              <p className="text-xxs text-slate-400 mt-1">
                인스턴스 기록을 찾지 못했거나 조회에 실패했습니다 — 어긋남이 없다는 뜻이 아닙니다.
              </p>
            </div>
          )}

          {/* 봇 카드 그리드 */}
          {bots.length === 0 ? (
            <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
              <EmptyState icon="🛰️" title="가동 중인 봇이 없습니다" description="현재 가동 중인 WILD_SNIPER 봇이 없습니다." />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {bots.map((b) => (
                <BotCard key={b.instance_id} bot={b} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Kpi({
  label,
  value,
  sub,
  color = 'text-white',
  accent,
  icon,
}: {
  label: string
  value: string
  sub?: string
  color?: string
  accent: string
  icon?: string
}) {
  return (
    <div className="relative rounded-xl p-4 bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 transition-all shadow-card overflow-hidden">
      <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${accent}`} />
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xxs text-slate-500 font-bold tracking-wider uppercase mb-2">{label}</p>
          <p className={`text-2xl font-extrabold tabular-nums ${color}`}>{value}</p>
          {sub && <p className="text-xxs text-slate-500 mt-1 font-medium">{sub}</p>}
        </div>
        {icon && (
          <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${accent} flex items-center justify-center text-base shadow-lg`}>{icon}</div>
        )}
      </div>
    </div>
  )
}

function BotCard({ bot }: { bot: SniperBot }) {
  return (
    <div className="rounded-xl bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 hover:border-navy-600 transition-all shadow-card p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className={`text-xl ${bot.running ? 'text-profit' : 'text-slate-500'}`}>🚀</span>
            <h3 className="text-base font-bold text-white">인스턴스 #{bot.instance_id}</h3>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xxs font-bold border ${
                bot.running ? 'bg-profit/15 text-profit border-profit/30' : 'bg-slate-600/20 text-slate-400 border-slate-600/40'
              }`}
            >
              <span className={`status-dot ${bot.running ? 'status-dot--online' : 'status-dot--offline'}`} />
              {bot.running ? '가동' : '정지'}
            </span>
          </div>
          <OwnerLine bot={bot} />
          {bot.halted_reason && <p className="text-xxs text-loss mt-1">⚠️ {bot.halted_reason}</p>}
        </div>
        <div className="text-right text-xxs text-slate-500 tabular-nums">
          추적 {bot.tracked_symbols.length} · 포지션 {bot.positions.length}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 mb-3">
        <Stat label="거래" value={`${bot.stats.trades_total}`} />
        <Stat label="승률" value={`${bot.stats.win_rate.toFixed(1)}%`} />
        <Stat
          label="오늘"
          value={`${bot.stats.pnl_today >= 0 ? '+' : ''}${bot.stats.pnl_today.toFixed(2)}`}
          color={pnlColor(bot.stats.pnl_today)}
        />
        <Stat
          label="누적"
          value={`${bot.stats.pnl_total >= 0 ? '+' : ''}${bot.stats.pnl_total.toFixed(2)}`}
          color={pnlColor(bot.stats.pnl_total)}
        />
      </div>

      {bot.positions.length > 0 && (
        <div className="mb-2">
          <p className="text-xxs text-slate-500 font-bold uppercase tracking-wider mb-1.5">진행 포지션</p>
          <div className="space-y-1">
            {bot.positions.map((p) => (
              <div key={p.symbol} className="flex justify-between text-xxs bg-navy-900 border border-navy-700/60 px-2 py-1.5 rounded-lg">
                <span className="font-mono text-slate-300">
                  {p.symbol}
                  {p.trailing_armed && <span className="text-warn ml-1">·TRAIL</span>}
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  {p.qty.toFixed(6)} @ {p.entry_price.toFixed(4)}
                </span>
                <span className="font-mono text-slate-500 tabular-nums">{Math.floor(p.elapsed_sec / 60)}m</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {bot.tracked_symbols.length > 0 && (
        <div>
          <p className="text-xxs text-slate-500 font-bold uppercase tracking-wider mb-1.5">추적 종목</p>
          <div className="flex flex-wrap gap-1">
            {bot.tracked_symbols.slice(0, 12).map((s) => (
              <span key={s} className="text-xxs bg-navy-900 border border-navy-700/60 px-2 py-0.5 rounded font-mono text-slate-300">
                {s}
              </span>
            ))}
            {bot.tracked_symbols.length > 12 && <span className="text-xxs text-slate-500 self-center">+{bot.tracked_symbols.length - 12}</span>}
          </div>
        </div>
      )}
    </div>
  )
}

/** 봇 카드의 «누구의 어떤 계좌인가» 한 줄. */
function OwnerLine({ bot }: { bot: SniperBot }) {
  const known = bot.bot_running_on_inactive_instance != null
  if (!known) {
    return <p className="text-xxs text-slate-500 mt-1">소유자 확인 불가 · 인스턴스 기록을 찾지 못했습니다</p>
  }
  const owner = bot.owner?.username ?? `회원 #${bot.owner?.user_id ?? '?'}`
  return (
    <div className="mt-1 space-y-0.5">
      <p className="text-xxs text-slate-400">
        <span className="text-slate-500">소유자</span> {owner}
        {bot.instance_name ? <span className="text-slate-500"> · {bot.instance_name}</span> : null}
        <span className="text-slate-500"> · 계좌 </span>
        {instanceStatusLabel(bot.instance_status)}
        {bot.account_locked === true && <span className="text-loss font-bold"> · 계정 잠김</span>}
      </p>
      {bot.bot_running_on_inactive_instance === true && (
        <p className="text-xxs text-loss font-bold">
          ⚠️ 계좌는 «{instanceStatusLabel(bot.instance_status)}» 인데 봇이 돌며 주문을 냅니다
        </p>
      )}
    </div>
  )
}

function Stat({ label, value, color = 'text-white' }: { label: string; value: string; color?: string }) {
  return (
    <div className="bg-navy-900 border border-navy-700/60 rounded-lg p-2">
      <p className="text-xxs text-slate-500">{label}</p>
      <p className={`text-sm font-bold font-mono tabular-nums ${color}`}>{value}</p>
    </div>
  )
}
