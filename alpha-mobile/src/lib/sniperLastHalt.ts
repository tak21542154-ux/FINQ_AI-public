/**
 * 서버가 재시작된 뒤에도 **왜 멈췄는지**를 잃지 않기 위한 화면 말. — 폰 한 벌.
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁷⁹ᵖ) — 추측 0건, 소스로 셌다★
 * · 봇이 스스로 멈춘 사유는 `WildSniperBot._halted_reason` — **프로세스 메모리**다
 *   (`wild_sniper.py`). `SniperRegistry._bots` 도 메모리다.
 * · 그래서 서버가 재시작되면(Render 프리티어 슬립·배포·크래시) 레지스트리가 비고
 *   `GET /api/sniper/{id}/status` 가 `snapshot: null` 을 준다(`sniper.py`).
 *   → 폰 `app/(tabs)/sniper.tsx` 의 `sniperHaltNotice(snap)` 도 `snap` 이 `null` 이라
 *     **아무 말도 못 했다.** PC 는 조각 26(`f1bd7b493`)에서 이 자리를 메웠고
 *     **폰만 남아 있었다.**
 * · 결과: 일일 손실 한도에 닿아 멈춘 봇이 화면에는 사유 없이 서 있고, 고객은
 *   그대로 다시 켠다. 다시 켜면 오늘 집계가 0 으로 돌아가 **한도가 그만큼 다시
 *   열린다** — 같은 손실을 한 번 더 낼 수 있는 자리다.
 *
 * 백엔드가 사유를 `SniperBotConfig.extra_settings["last_halt"]` 에 남기고(조각 26),
 * 이 파일이 그 기록을 화면 말로 옮긴다. 판정·문장은 **가동 중일 때와 같은 한 벌**
 * (`sniperHaltNotice`)을 쓴다 — 서버 재시작 여부에 따라 설명이 갈리면 안 된다.
 *
 * ★모르면 지어내지 않는다(§178)★ 기록이 없거나 사유가 문자열이 아니면 `null` —
 * 배너를 그리지 않는다. 시각·손익·거래 수는 기록이 실제로 준 값일 때만 적는다.
 */
import { sniperHaltNotice, type SniperHaltNotice } from './sniperHaltNotice'
import { sniperPriceText } from './sniperPriceText'

export interface SniperLastHaltRecord {
  halted_reason?: string | null
  at?: string | null
  pnl_today?: number | null
  trades_total?: number | null
  open_positions?: unknown
  /**
   * 언제«부터» 켜져 있었는지. 돌던 중 서버가 내려간 갈래에서만 온다
   * (`_read_lost_run`). ★`at`(언제 멈췄는지)과 다른 값이다★ 그 갈래는 멈춘 시각을
   * 모르므로 `at` 이 `null` 인데, 이 값을 거기에 넣으면 「그때 멈췄다」는 거짓말이 된다.
   */
  started_at?: string | null
  /**
   * 봇이 «마지막으로 살아 있는 것이 확인된» 시각. 돌던 중 서버가 내려간 갈래에서만
   * 온다(`_read_lost_run`). ★`at`(멈춘 시각)이 아니다★ 그 뒤 언제 내려갔는지는
   * 서버도 모른다 — 아는 것은 「적어도 이때까지는 돌고 있었다」 하나뿐이다.
   * 하트비트를 한 번도 못 남기고 내려갔으면(켠 직후) 없다.
   */
  last_seen_at?: string | null
  config?: {
    quote_currency?: string | null
    daily_loss_limit_usdt?: number | null
    daily_max_trades?: number | null
    is_testnet?: boolean | null
  } | null
}

export interface SniperLastHaltView {
  /** 가동 중일 때와 **같은** 사유 설명. */
  notice: SniperHaltNotice
  /** 언제 멈췄는지. 기록에 시각이 없거나 못 읽으면 `null`. */
  when: string | null
  /** 멈출 때의 오늘 집계 한 줄. 적을 값이 없으면 `null`. */
  tally: string | null
  /** 멈출 때 남아 있던 포지션 종목. 없으면 `null`(0건과 미상을 섞지 않는다). */
  openPositions: string[] | null
  /**
   * 언제부터 켜져 있었는지. 기록에 없거나 못 읽으면 `null`.
   * ★`when` 과 절대 섞지 않는다★ 「멈춘 시각」과 「켜진 시각」은 다른 사실이다.
   */
  startedAt: string | null
  /**
   * 마지막으로 살아 있는 것이 확인된 시각. 기록에 없거나 못 읽으면 `null`.
   * ★`when`·`startedAt` 과 절대 섞지 않는다★ 「멈춘 시각」도 「켜진 시각」도 아니다.
   */
  lastSeenAt: string | null
}

function whenText(at: unknown): string | null {
  if (typeof at !== 'string' || !at.trim()) return null
  const ms = Date.parse(at)
  if (!Number.isFinite(ms)) return null
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/**
 * 멈출 때의 오늘 집계.
 *
 * ★테스트넷이면 그 손익은 가상이다★ 그 사실을 빼면 고객이 실계좌 손실로 읽는다.
 * `is_testnet` 이 참/거짓이 아니면 어느 쪽인지 **말하지 않는다.**
 */
function tallyText(rec: SniperLastHaltRecord): string | null {
  const parts: string[] = []
  const pnl = rec.pnl_today
  if (typeof pnl === 'number' && Number.isFinite(pnl)) {
    const quote = typeof rec.config?.quote_currency === 'string' ? rec.config.quote_currency.trim() : ''
    const sign = pnl > 0 ? '+' : pnl < 0 ? '-' : ''
    parts.push(`오늘 손익 ${sign}${sniperPriceText(Math.abs(pnl))}${quote ? ` ${quote}` : ''}`)
  }
  const trades = rec.trades_total
  if (typeof trades === 'number' && Number.isFinite(trades) && trades >= 0) {
    parts.push(`거래 ${Math.trunc(trades).toLocaleString()}회`)
  }
  if (parts.length === 0) return null
  const line = `멈출 때 ${parts.join(' · ')}`
  if (rec.config?.is_testnet === true) return `${line} — 테스트넷(가상 자금) 기준입니다.`
  if (rec.config?.is_testnet === false) return `${line} — 실거래 기준입니다.`
  return line
}

function positionsOf(rec: SniperLastHaltRecord): string[] | null {
  const raw = rec.open_positions
  if (!Array.isArray(raw)) return null
  const syms = raw.filter((s): s is string => typeof s === 'string' && s.trim() !== '')
  return syms.length > 0 ? syms : null
}

/**
 * 지난 정지 기록 → 화면 말. 기록이 없으면 `null`.
 *
 * ★가동 중이면 부르지 마라★ 지금 도는 봇의 상태는 스냅샷이 말한다. 이 배너는
 * 스냅샷이 없을 때(서버 재시작 뒤)만 그 자리를 메운다.
 */
export function sniperLastHaltView(
  rec: SniperLastHaltRecord | null | undefined,
): SniperLastHaltView | null {
  if (!rec || typeof rec !== 'object') return null
  const notice = sniperHaltNotice({
    halted_reason: rec.halted_reason,
    config: rec.config ?? null,
  })
  if (!notice) return null
  return {
    notice,
    when: whenText(rec.at),
    tally: tallyText(rec),
    openPositions: positionsOf(rec),
    startedAt: whenText(rec.started_at),
    lastSeenAt: whenText(rec.last_seen_at),
  }
}
