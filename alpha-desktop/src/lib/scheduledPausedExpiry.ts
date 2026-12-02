/**
 * scheduledPausedExpiry — **일시정지해 둔** 예약 전략 한 줄이, 멈춰 있는 동안에도
 * ⟪유효기간이 그대로 흐르고 있다⟫ 는 사실을 [재개] 를 누르기 **전에** 스스로
 * 말하게 한다 (순수)
 *
 * ★무슨 결함을 막는가(2026-10-04 · 소스로 셌다 · 추측 0건)★
 * `paused` 는 엔진의 `ACTIVE_STATUSES` 에 **없다**
 * (`scheduled_strategy_engine.py:72`) — 일시정지한 전략은 평가 자체가 돌지 않으므로
 * 그동안 만료 판정도 돌지 않는다. 그런데 `expires_at` 은 등록 때 박히는 **절대
 * 시각**이고(`routes/scheduled_strategy.py:150`·`:1684`) 그 값을 **미루는 라우트는
 * 0개**다. 즉 「3일 멈춤」 은 유효기간 3일을 **그냥 태운다.**
 *
 * 직전 조각(`18d57b4e2`)이 세운 것은 ⟪이미 늦은 뒤⟫ 의 문이다 — 유효기간이 지난
 * 뒤 [재개] 를 누르면 라우트가 400 으로 막고 사유를 적어 준다
 * (`scheduled_resume_expiry_block`). 그 전까지 **화면 어디에도 그 말이 0글자**였다 ::
 *   · `grep -n 'expires_at' ScheduledStrategyPanel.tsx StrategyRunList.tsx` → **0건**
 *     (DTO 는 `backend.ts:1927` 로 진작 내려받고 있었다 — 읽는 자리가 없었다).
 * 그래서 고객은 ⟪멈춰 두면 그동안은 안 센다⟫ 고 믿은 채 멈추고, 며칠 뒤 [재개] 를
 * 눌러 「재개할 수 없습니다」 를 **그때 처음** 읽는다. 그 시점에는 되돌릴 길이
 * 없다 — 만료를 미루는 길이 0개라 **새로 등록**밖에 없다.
 *
 * ★막는 집합과 말하는 집합을 **같게** 둔다★ 백엔드의 문은 복귀 자리가
 * `pending_entry` 인 회에만 선다(`scheduled_resume_target`) — 보유분(`entered`)의
 * 재개는 지금도 옳은 일이라 막지 않기 때문이다(만료는 **신규 매수만** 막고
 * 손절·익절은 계속 관리한다 — `_expired_blocks_buy`). 화면이 그보다 넓게 말하면
 * 「막힌다」 고 읽은 고객이 막히지 않는 전략을 포기한다. 그래서 복귀 자리 규칙을
 * **백엔드와 같은 꼴**로 베껴 두고(마커 → 보유 보정) 그 집합에만 적는다.
 *
 * ★모르는 것은 적지 않는다(§178)★
 *   · `status !== 'paused'` — 멈춘 줄이 아니면 0글자다(돌고 있는 전략의 만료는
 *     엔진이 제때 판정한다).
 *   · `expires_at` 이 없거나(구버전 서버 · 옛 행) 날짜로 안 읽히면 0글자다.
 *     손상된 값 하나로 「곧 만료」 라고 적는 쪽이 더 나쁘다 — 백엔드의 같은 자리도
 *     해석 못 하는 값에는 입을 다문다.
 *
 * ★값을 바꾸지 않는다★ 이 파일은 **문장만** 만든다. [재개] 단추를 잠그지도 않는다 —
 * 만료 전이면 재개는 옳은 일이고, 만료 뒤면 라우트가 400 으로 막는다(한 벌).
 *
 * ★시간대★ `expires_at` 은 `iso(s.expires_at)` 로 나가는데 그 컬럼은 offset 이 안
 * 붙어 올 수 있다. 그대로 `new Date()` 에 넣으면 UTC 를 **현지시각으로 오해**해
 * 9시간 어긋난 만료일을 적는다 — 같은 카드의 다른 시각 줄과 **한 벌**인
 * `parseFailAt`·`scheduledFailAtLabel`(KST) 을 그대로 쓴다.
 */

import { parseFailAt, scheduledFailAtLabel } from './scheduledFailAt'

/** 이 판정에 필요한 칸만 — `ScheduledStrategyDto` 가 그대로 들어맞는다. */
export interface PausedExpiryRow {
  status: string
  expires_at?: string | null
  note?: string | null
  entry_fill_qty?: number | null
}

export interface PausedExpiryLine {
  /** `burning` — 아직 남았다 · `expired` — 이미 지났다(재개가 400 으로 막힌다). */
  kind: 'burning' | 'expired'
  /** 화면 색 한 벌. 지난 쪽이 더 센 색이다. */
  tone: 'warn' | 'loss'
  text: string
}

/** `[paused_from=X]` 마커. 백엔드 `clear_pause_markers`·`scheduled_resume_target` 과 같은 꼴. */
const PAUSED_FROM = /\[paused_from=(\w+)\]/

/**
 * 이 전략을 재개하면 **어느 status 로 돌아가는가** — 백엔드
 * `scheduled_resume_target`(`scheduled_strategy_engine.py:1995`) 과 같은 규칙.
 *
 * 마커가 없으면 **보유 여부로 보정**한다(무조건 감시로 돌리면 이미 사 둔 포지션이
 * 청산 감시 없이 방치된다 — 백엔드가 그렇게 적어 둔 그대로다).
 */
export function scheduledPausedResumeTarget(row: PausedExpiryRow): 'pending_entry' | 'entered' {
  const m = PAUSED_FROM.exec(row.note || '')
  if (m && (m[1] === 'pending_entry' || m[1] === 'entered')) return m[1]
  return (row.entry_fill_qty || 0) > 0 ? 'entered' : 'pending_entry'
}

/** `3일 4시간` · `5시간 20분` · `12분` · `1분 미만`. */
function remainText(ms: number): string {
  const totalMin = Math.floor(ms / 60_000)
  if (totalMin < 1) return '1분 미만'
  const days = Math.floor(totalMin / 1440)
  const hours = Math.floor((totalMin % 1440) / 60)
  const mins = totalMin % 60
  if (days > 0) return hours > 0 ? `${days}일 ${hours}시간` : `${days}일`
  if (hours > 0) return mins > 0 ? `${hours}시간 ${mins}분` : `${hours}시간`
  return `${mins}분`
}

/**
 * 멈춘 줄에 적을 한 문장. 적을 것이 없으면 `null`(화면은 줄째 안 그린다).
 *
 * @param now 재는 때. 안 넘기면 지금.
 */
export function scheduledPausedExpiryLine(
  row: PausedExpiryRow,
  now?: Date | number,
): PausedExpiryLine | null {
  if (row.status !== 'paused') return null
  //: 막는 집합과 같게 둔다 — 보유분의 재개는 막히지 않는다(머리말 참조).
  if (scheduledPausedResumeTarget(row) !== 'pending_entry') return null
  const exp = parseFailAt(row.expires_at)
  if (!exp) return null
  const stamp = scheduledFailAtLabel(row.expires_at)
  if (!stamp) return null
  const at = now === undefined ? Date.now() : (now instanceof Date ? now.getTime() : now)
  if (!Number.isFinite(at)) return null
  const left = exp.getTime() - at
  if (left <= 0) {
    return {
      kind: 'expired',
      tone: 'loss',
      text:
        `⏰ 유효기간이 이미 지났습니다(만료 ${stamp}) — 일시정지 중에도 유효기간은 ` +
        '그대로 흐릅니다. 지금 [재개] 를 눌러도 재개되지 않습니다 — ' +
        '같은 조건으로 새로 등록해주세요.',
    }
  }
  return {
    kind: 'burning',
    tone: 'warn',
    text:
      `⏰ 일시정지 중에도 유효기간은 그대로 흐릅니다 — ${stamp} 만료(남은 ` +
      `${remainText(left)}). 그 전에 재개하지 않으면 진입하지 못하고 만료됩니다.`,
  }
}
