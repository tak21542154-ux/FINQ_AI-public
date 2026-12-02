/**
 * 코인 봇 패널의 「오늘 잡은 신호」 한 줄.
 *
 * ★수치 칸 넷이 구조적으로 영영 0 이었다(2026-09-27 · 백엔드 소스로 셌다 · 추측 0건)★
 * 패널이 그리는 값은 봇 스냅샷의 `stats` 넷이다 — 「오늘 거래」·「오늘 PnL」·「승률」·
 * 「누적 PnL」. 그런데 v9 LEGAL 에서 이 봇은 **주문을 한 건도 내지 않는다**
 * (`wild_sniper._try_entry` 는 알림만 보내고, `_monitor_position` 은 `return` 한 줄
 * 짜리 no-op 이며, `positions` 를 채우는 자리는 `_close_position` 자신의 되돌리기
 * 한 곳뿐이라 `trades_total`·`pnl_today` 를 올리는 곳에 닿는 길이 없다). 그래서
 * 「오늘 거래 0회」·「오늘 PnL +0.00」 은 날마다 한 글자도 안 바뀌고, 승률·누적은
 * 이미 «못 쟀다» 로 «—» 를 적는다(`sniperWinRateTile`·`sniperCumulativePnlTile`).
 *
 * ★정작 봇이 한 일을 말하는 자리가 이 화면에 0곳이었다★ 이 봇이 하루 동안 하는 일은
 * 「🔔 신호 포착」 알림 하나다. 앞 회차(`90efa7159`)가 그것을 세는 칸 둘
 * (`signals_today`·`signal_symbols_today`)을 만들었지만 **아침 리포트에만** 실었다 —
 * 알림을 지나친 고객이 낮에 패널을 열어도 어젯밤·오늘 무엇이 잡혔는지 볼 곳이 없었다.
 *
 * ★새 어휘를 0줄 지었다★ 문장은 리포트가 쓰는 그 글자다
 * (`wild_sniper._daily_signal_line` — `신호 포착 N회 (…)` · 0인 회의 사유까지).
 * 아침 리포트와 낮의 패널이 **같은 말**을 해야 고객이 두 수를 맞춰 볼 수 있다.
 *
 * ★모르는 회에 0 이라고 말하지 않는다(§178)★ 스냅샷을 못 읽은 회, 그리고 **그 칸을
 * 안 싣는 옛 백엔드**(운영은 이 글을 쓰는 지금 `bca2b415` 다)에서는 `undefined` 가
 * 온다 — 그때는 `null` 을 돌려 줄을 아예 그리지 않는다. 「0회 — 조건을 통과한 종목이
 * 없었습니다」로 적으면 «못 물어봤다» 를 «없었다» 로 바꿔 말하는 꼴이다.
 */

import { kstDayTimeLabel } from './kstLabel'

/** 봇 스냅샷의 `stats` 중 이 줄이 보는 칸만. */
export interface SniperSignalsTodayLike {
  signals_today?: number | null
  signal_symbols_today?: string[] | null
  /** 이 셈이 시작된 시각(서버 ISO). 봇을 다시 시작하면 그 시각으로 다시 찍힌다. */
  signals_since?: string | null
}

/** 리포트와 같은 말 — 잡은 것이 없으면 그 사실을 적는다. */
const NO_SIGNAL_NOTE = '설정한 조건을 통과한 종목이 없었습니다'

export function sniperSignalsTodayNote(
  stats: SniperSignalsTodayLike | null | undefined,
): string | null {
  const count = stats?.signals_today
  // ★칸이 없으면 말하지 않는다★ 못 읽은 회·옛 백엔드가 여기로 온다.
  if (typeof count !== 'number' || !Number.isFinite(count)) return null

  const syms = Array.isArray(stats?.signal_symbols_today)
    ? stats!.signal_symbols_today!
        .filter((x): x is string => typeof x === 'string' && x.trim() !== '')
        .map((x) => x.trim())
    : []

  const n = Math.max(0, Math.trunc(count))
  if (n <= 0) {
    // ★«없었다» 는 어느 구간을 두고 하는 말인가(§178)★ 이 셈은 봇을 다시 시작하면
    //   0 으로 돌아간다(백엔드 `SniperStats.signals_since` 머리말). 구간을 안 적으면
    //   낮에 [정지]→[시작] 한 고객은 몇 시간 전에 실제로 잡힌 신호를 «없었던 일» 로
    //   읽는다. 시각을 못 읽은 회·그 칸을 안 싣는 옛 백엔드에서는 **종전 문장 그대로**
    //   다 — 지어낸 구간을 적지 않는다. 시각 산술은 폰 한 벌(`kstLabel`)이고
    //   PC 는 그쪽 한 벌(`scheduledFailAt`)을 쓴다 — 두 글자가 같은 꼴이다.
    const since = kstDayTimeLabel(stats?.signals_since)
    if (since) return `신호 포착 0회 — ${since} 부터 ${NO_SIGNAL_NOTE}`
    return `신호 포착 0회 — ${NO_SIGNAL_NOTE}`
  }
  if (syms.length === 0) return `신호 포착 ${n}회`
  // ★종목을 늘어놓는 꼴은 제품 규약 그대로다★ `, ` 로 셋까지 · 나머지는 ` 외 N건`
  //   (`instanceSniperHalt.ts` · 백엔드 `_daily_signal_line`).
  const head = syms.slice(0, 3).join(', ')
  const more = syms.length > 3 ? ` 외 ${syms.length - 3}건` : ''
  return `신호 포착 ${n}회 (${head}${more})`
}
