/**
 * PC 「📅 예약 매매」 패널의 **누적 성과 토막** 을 만든다.
 *
 * ★고치기 전에 있던 것(2026-10-08 실측 · 추측 0건)★
 * 서버는 `GET /api/strategies/scheduled/performance` 로 내 예약 전략 전부의
 * 청산 건수·승·패·승률·총 실현손익(원화 환산)·평균을 내려준다
 * (`alpha-backend/app/api/routes/scheduled_strategy.py` `my_scheduled_performance`).
 * 폰은 「예약매매」 탭에서 그것을 「전략 성과」 카드로 그린다
 * (`alpha-mobile/app/(tabs)/scheduled.tsx:780`).
 * 그런데 ★PC 는 그 호출이 0건★ 이었다 ::
 *   `grep -rn 'scheduled/performance' alpha-desktop/src` → ★0건★
 *   `grep -rn 'ScheduledPerformance' alpha-desktop/src`  → ★0건★
 * ⟹ PC 로만 쓰는 고객은 예약 전략을 몇 건 청산했고 **합쳐서 벌었는지 깎였는지**
 * 를 볼 자리가 ★0곳★ 이었다. 패널은 «지금 돌고 있는 것» 만 그렸다.
 *
 * ★폰 글자를 베끼지 않고 한 벌을 옮겨 왔다★ 갈래 판정(`scheduledPerfView`)·
 * 연습분 한 줄(`scheduledPaperNote`)은 폰 정본을 같은 폴더로 옮겨 `check_qty_text_parity.py`
 * 가 글자까지 견준다. 이 파일은 ★PC 패널 폭에만 있는 문제★ 를 푼다 —
 * 폰은 타일 두 장(`StatCard`)으로 그리지만 이 패널은 **고정 300px** 라
 * 타일이 안 들어간다. 그래서 같은 수를 ⟪두 토막⟫ 으로 접어 적는다.
 *
 * ★없는 수를 적지 않는다(§178)★ 숫자가 아니거나 안 온 칸은 그 토막을 ★빼고★
 * 그린다 — 0 으로 메우지 않는다. 청산이 0건이면 토막 자체가 0개다
 * (그때는 `scheduledPerfView` 가 카드를 안 세운다).
 */

/** 이 토막이 실제로 읽는 칸만 받는다(순수 모듈로 두기 위해). */
export interface ScheduledPerfLineLike {
  closed_trades?: number | null
  wins?: number | null
  losses?: number | null
  win_rate?: number | null
  total_realized_pnl?: number | null
  avg_realized_pnl?: number | null
}

/** 유한한 수일 때만 돌려준다 — 아니면 `null`(그 토막을 안 그린다). */
function num(v: unknown): number | null {
  const n = Number(v ?? NaN)
  return Number.isFinite(n) ? n : null
}

/** 0 이상 정수로 읽는다. 아니면 `null`. */
function count(v: unknown): number | null {
  const n = num(v)
  return n === null ? null : Math.max(0, Math.trunc(n))
}

/** 「+1,250,000원」 — 0 은 부호를 안 붙인다(「+0원」 은 번 것처럼 읽힌다). */
export function scheduledPerfMoney(v: number): string {
  const r = Math.round(v)
  return `${r > 0 ? '+' : ''}${r.toLocaleString()}원`
}

/**
 * 패널에 그릴 토막들. 화면은 이 배열을 `·` 로 이어 두 줄로 접는다.
 *
 * 첫 줄 — 「실현손익 +1,250,000원」 · 「승률 62.5%」
 * 둘째 줄 — 「5승 3패 / 8건」 · 「평균 +156,250원」
 */
export interface ScheduledPerfLineView {
  /** 고객이 먼저 읽어야 하는 수. 하나도 못 읽었으면 빈 배열이다. */
  head: string[]
  /** 그 수를 검산하게 하는 토막. 빈 배열일 수 있다. */
  tail: string[]
}

export function scheduledPerfLine(
  perf: ScheduledPerfLineLike | null | undefined,
): ScheduledPerfLineView {
  const head: string[] = []
  const tail: string[] = []
  if (!perf) return { head, tail }

  const pnl = num(perf.total_realized_pnl)
  if (pnl !== null) head.push(`실현손익 ${scheduledPerfMoney(pnl)}`)

  const rate = num(perf.win_rate)
  // 승률은 서버가 소수 한 자리로 내려준다 — 여기서 다시 깎지 않는다.
  if (rate !== null) head.push(`승률 ${rate}%`)

  const wins = count(perf.wins)
  const losses = count(perf.losses)
  const closed = count(perf.closed_trades)
  // ★셋이 다 있을 때만 적는다★ 「5승 / 8건」 처럼 한 칸이 빈 꼴은 고객이
  // 나머지를 뺄셈으로 지어내게 만든다.
  if (wins !== null && losses !== null && closed !== null) {
    tail.push(`${wins.toLocaleString()}승 ${losses.toLocaleString()}패 / ${closed.toLocaleString()}건`)
  }

  const avg = num(perf.avg_realized_pnl)
  if (avg !== null) tail.push(`평균 ${scheduledPerfMoney(avg)}`)

  return { head, tail }
}

/** 실현손익이 양수인가 — 화면이 색을 고르는 데만 쓴다. 모르면 `null`. */
export function scheduledPerfTone(
  perf: ScheduledPerfLineLike | null | undefined,
): 'profit' | 'loss' | null {
  const pnl = num(perf?.total_realized_pnl)
  if (pnl === null || pnl === 0) return null
  return pnl > 0 ? 'profit' : 'loss'
}

export default scheduledPerfLine
