/**
 * 인스턴스 단위 [전략 일괄 재개] 결과를 고객 말로 옮기는 규칙 — 화면에서 판정을
 * 만들지 않는다.
 *
 * ★왜 필요한가★ (2026-09-06) 백엔드 `POST /api/instances/{id}/resume-strategies` 는
 * **아무것도 켜지 않았을 때도 HTTP 200** 이다. 인스턴스가 running 이 아니면 본문이
 * `{ok:false, reason:'instance_not_running'}` 으로 온다. api 클라이언트는 `res.ok`
 * (HTTP)만 보고 던지므로 **예외가 안 났다고 성공이라 읽으면** 고객은 전략이 켜진 줄
 * 알고 기다린다 — 시작·정지·일시정지 쪽에서 막은 그 거짓말의 재개판이다(§178).
 *
 * ★안 켠 것을 반드시 말한다★ 같은 'paused' 라도 멈춘 이유가 다르면 백엔드가 켜지
 * 않고 건수만 돌려준다(서킷브레이커·긴급정지·고객이 직접 멈춘 것). 그 건수를 안
 * 적으면 「N건 재개」만 보고 전부 켜진 줄 안다.
 */

import { INSTANCE_START_WHERE } from './instanceStartGuide'

export interface InstanceResumeStrategiesLike {
  ok?: unknown
  reason?: unknown
  instance_status?: unknown
  resumed?: unknown
  skipped?: { circuit_breaker?: unknown; emergency_stop?: unknown; manual_pause?: unknown }
  paused_total?: unknown
}

export interface InstanceResumeStrategiesVerdict {
  /** 실제로 한 건이라도 되살아났는가 — 목록을 다시 읽어야 하는지 */
  resumed: boolean
  /** 성공 토스트로 띄울지(true) 실패 토스트로 띄울지(false) */
  success: boolean
  /** 고객에게 띄울 한 줄 */
  text: string
}

const INSTANCE_STATUS_LABEL: Record<string, string> = {
  paused: '일시정지',
  stopped: '중지',
  error: '오류',
}

function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
}

/** 켜지 않은 것들을 한 문장으로 — 없으면 빈 문자열(0건은 말하지 않는다). */
function skippedText(res: InstanceResumeStrategiesLike | null | undefined): string {
  const cb = count(res?.skipped?.circuit_breaker)
  const em = count(res?.skipped?.emergency_stop)
  const mp = count(res?.skipped?.manual_pause)
  const parts: string[] = []
  if (cb > 0) parts.push(`연속 실패로 자동정지된 ${cb}건(원인 확인 후 개별 재개)`)
  if (em > 0) parts.push(`긴급정지된 ${em}건`)
  if (mp > 0) parts.push(`직접 멈추신 ${mp}건`)
  if (parts.length === 0) return ''
  return ` ${parts.join(' · ')}은 켜지 않았습니다 — 전략별로 확인해 주세요.`
}

export function instanceResumeStrategiesVerdict(
  res: InstanceResumeStrategiesLike | null | undefined,
): InstanceResumeStrategiesVerdict {
  // 인스턴스가 안 돌고 있어 아무것도 켜지 않은 갈래 — 이유를 그대로 말한다.
  if (res?.ok === false) {
    if (res?.reason === 'instance_not_running') {
      const raw = typeof res?.instance_status === 'string' ? res.instance_status.trim() : ''
      const label = INSTANCE_STATUS_LABEL[raw] || raw
      // ★상태를 모르면 지어내지 않는다★ 서버가 안 알려 준 것은 괄호를 아예 안 붙인다.
      const state = label ? `계좌가 «${label}» 상태입니다` : '계좌가 가동 중이 아닙니다'
      return {
        resumed: false,
        success: false,
        text:
          `${state} — 전략을 켜지 않았습니다. 먼저 ${INSTANCE_START_WHERE} 을 눌러 주세요. ` +
          '(멈춰 있는 계좌의 전략만 켜면 화면은 중지인데 주문이 나갑니다.)',
      }
    }
    const why = typeof res?.reason === 'string' && res.reason.trim() ? ` 사유: ${res.reason.trim()}` : ''
    return { resumed: false, success: false, text: `전략을 켜지 못했습니다.${why}` }
  }

  // ★셀 수 있을 때만 건수를 말한다★ 배열이 아니면 서버가 아무 말도 안 한 것이다.
  const n = Array.isArray(res?.resumed) ? res.resumed.length : 0
  const skipped = skippedText(res)

  if (n > 0) {
    return {
      resumed: true,
      success: true,
      text: `전략 ${n}건을 다시 켰습니다.${skipped}`,
    }
  }

  // 켠 것이 0건 — 왜 0건인지가 다르다. 「재개됨」이라고 말하지 않는다.
  if (skipped) {
    return {
      resumed: false,
      success: false,
      text: `다시 켠 전략이 없습니다.${skipped}`,
    }
  }
  return {
    resumed: false,
    success: false,
    text: '계좌와 함께 멈춘 전략이 없습니다 — 다시 켤 것이 없었습니다.',
  }
}

// ── 누르기 «전에» 할 말 ──────────────────────────────────────────────────────

/**
 * 이 판정이 보는 전략 한 줄(`ScheduledStrategyDto` 의 부분집합).
 * ★`exit_reason` 도 본다★ 백엔드가 서킷브레이커를 마커뿐 아니라 그 칸으로도 가른다
 * (`scheduled_strategy_engine.resume_strategies_for_instance`).
 */
export interface ResumeAllRowLike {
  instance_id?: unknown
  status?: string | null
  note?: string | null
  exit_reason?: string | null
}

export interface InstanceResumeAllView {
  /** 버튼을 그리는가 — 이 계좌에 «함께 멈춘» 전략이 한 건이라도 있을 때만 참. */
  show: boolean
  /** 이 계좌에서 실제로 켜질 건수(백엔드와 같은 잣대로 센다). */
  count: number
  /** 버튼에 적을 글자. `show` 가 거짓이면 빈 문자열. */
  buttonLabel: string
  /**
   * 누르기 «전에» 적어 줄 한 줄. 계좌가 `running` 이 아닐 때만 채워진다.
   * ★상태를 모르면 빈 문자열이다(§178)★ 같은 화면의 전략별 [재개] 와 같은 규약
   * (`singleResumeWhileStopped.singleResumeWarning` — `if (!raw) return null`).
   * 폰(`alpha-mobile/src/lib/instanceResumeStrategies.instanceStopPausedGroups`)은
   * 상태가 비어도 「가동 중이 아닙니다」를 적는데, PC 는 그 단정을 하지 않는다.
   */
  notRunningNote: string
}

const EMPTY_RESUME_ALL_VIEW: InstanceResumeAllView = {
  show: false,
  count: 0,
  buttonLabel: '',
  notRunningNote: '',
}

/** 백엔드가 실제로 켜는 줄인가 — `resume_strategies_for_instance` 와 같은 잣대. */
function resumableByInstanceStop(row: ResumeAllRowLike): boolean {
  if (String(row?.status ?? '').trim() !== 'paused') return false
  const note = String(row?.note ?? '')
  if (String(row?.exit_reason ?? '').trim() === 'circuit_breaker') return false
  if (note.includes('[circuit_breaker]')) return false
  if (note.includes('[emergency_stop]')) return false
  return note.includes('[instance_stop]')
}

/**
 * [「계좌」 함께 멈춘 전략 재개] 버튼을 그릴지·무슨 말을 덧붙일지.
 *
 * ★고치는 것(2026-09-20 · 소스로 셌다)★ PC 는 이 버튼을 **`paused` 가 한 건이라도
 * 있으면** 그렸는데, 그 목록은 계좌를 가리지 않는다(`listScheduled`). 그래서
 *  · 지금 보는 계좌에 «함께 멈춘» 전략이 **0건**이어도 버튼이 서고 — 누르면
 *    「계좌와 함께 멈춘 전략이 없습니다」 만 나왔다(다른 계좌 것이었다).
 *  · 계좌가 멈춰 있어도 버튼이 서고 — 백엔드가 `instance_not_running` 으로 막아
 *    「먼저 계좌를 [시작] 해 주세요」 가 **누른 뒤에야** 나왔다.
 * 폰은 같은 자리를 `instanceStopPausedGroups` 로 **그리기 전에** 가른다.
 *
 * ★막지 않는다 — 말한다★ 계좌가 멈춰 있어도 버튼은 그대로 둔다(서버가 판정한다).
 * 바뀌는 것은 「누른 뒤에 알던 것을 누르기 전에 안다」 뿐이다.
 */
export function instanceResumeAllView(input: {
  /** 화면이 들고 있는 전체 전략(계좌 무관 — 여기서 이 계좌 것만 고른다). */
  rows: ReadonlyArray<ResumeAllRowLike> | null | undefined
  /** 지금 보고 있는 계좌의 백엔드 id. 없으면 버튼을 그리지 않는다. */
  instanceId: number | null | undefined
  instanceName?: string | null
  instanceStatus?: string | null
}): InstanceResumeAllView {
  const id = input.instanceId
  if (typeof id !== 'number' || !Number.isFinite(id) || id <= 0) return EMPTY_RESUME_ALL_VIEW
  if (!Array.isArray(input.rows) || input.rows.length === 0) return EMPTY_RESUME_ALL_VIEW

  let count = 0
  for (const row of input.rows) {
    const rid = typeof row?.instance_id === 'number' ? row.instance_id : Number(row?.instance_id)
    if (!Number.isFinite(rid) || rid !== id) continue
    if (resumableByInstanceStop(row)) count += 1
  }
  if (count === 0) return EMPTY_RESUME_ALL_VIEW

  const rawName = typeof input.instanceName === 'string' ? input.instanceName.trim() : ''
  const name = rawName ? `「${rawName}」 ` : ''
  const raw = typeof input.instanceStatus === 'string' ? input.instanceStatus.trim() : ''
  const label = INSTANCE_STATUS_LABEL[raw] || raw

  return {
    show: true,
    count,
    buttonLabel: `⏵ ${name}함께 멈춘 전략 ${count}건 재개`,
    // 상태를 모르면(빈 값) 한 글자도 안 적는다 — 전략별 [재개] 와 같은 규약이다.
    notRunningNote:
      !raw || raw === 'running'
        ? ''
        : `이 계좌는 «${label}» 상태입니다 — 먼저 ${INSTANCE_START_WHERE} 을 눌러야 전략이 켜집니다.`,
  }
}
