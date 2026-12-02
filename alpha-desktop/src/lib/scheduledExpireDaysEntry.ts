// PC 「➕ 새 전략 등록」(예약 매매) 폼의 **유효기간 한 칸**이 화면에 적힌 그 일수로
// 등록되는지 판정한다 (2026-10-04 · BACKLOG `ᵈʳᵛ-ᵉˣᵖᵈʸˢ` 남은 조각 ㊀)
//
// ★폰 짝과 ★한 글자도 다르지 않은 식★ 이 이 패널에도 살아 있었다★
//   `ScheduledStrategyPanel.tsx:961` ::
//     `expires_in_days: Math.max(1, Math.min(30, Number(expireDays)))`
//   폰 `app/scheduled-new.tsx:1112` 과 동일하다. 형제 칸들이 전부 가진 `|| 기본값`
//   이 ★0곳★ 이라, 하한이 1 로 깎인 값이 ★422 가 아니라 등록 성공★ 으로 간다.
//
// ★그런데 같은 앱의 형제 폼 하나는 멀쩡하다 — 그래서 이 파일이 필요하다★
//   `StrategyForm.tsx:880` 은 `Math.min(30, Math.round(num(expireDays)) || 5)` 라 빈칸·숫자아님이
//   ★화면 기본값 5★ 로 떨어진다. PC 는 예약 전략을 등록하는 폼 둘 중 ★이 패널★
//   하나만 결함이었다.
//
// 근거(2026-10-04 코드·모델 실측 · 추측 0건):
//  - 백엔드 Create 는 `int` 이고 Optional 이 아니다 —
//    `expires_in_days: int = Field(default=5, ge=1, le=30)`
//    (`app/api/routes/scheduled_strategy.py:150`). 그 값이 그대로 만료 시각이 된다 —
//    `expires = now + timedelta(days=body.expires_in_days)` (같은 파일 `:1684`).
//  - 그 여섯 값을 백엔드 모델에 그대로 넣어 본 결과(pydantic 2.7.1) ::
//      `5`·`1`·`30` → OK  ·  `null` → 422 「Input should be a valid integer」
//      `7.5` → 422 「… got a number with a fractional part」
//    ⟹ ★빈칸·`45`·`0.5` 는 422 가 아니다★ — 등록이 ★성공★ 하고 화면에 적힌 것과
//    다른 만료일로 돈다. 빈칸이 가장 나쁘다: 화면 기본도 서버 기본도 ★5일★ 인데
//    실리는 값만 ★1일★ 이라, 하루 안에 조건이 맞지 않으면 ★진입 전에 만료★ 된다.
//
// ★PC 칸은 폰 칸과 입력 경로가 다르다 — 그래서 갈래 수가 다르다(세어 적는다)★
//   이 칸은 `type="number"`(`ScheduledStrategyPanel.tsx:1491`)라 브라우저가 「.」·
//   「abc」 를 `''` 로 준다 — 폰에서 `NaN` → JSON `null` → 422 로 가던 `not_number`
//   갈래는 PC 에서 ★빈칸으로 합쳐진다★. 그래도 판정은 다섯 갈래를 그대로 둔다:
//   `value` 를 코드로 넣는 자리(테스트·프리필)가 있고, 갈래를 지우면 그때 조용히
//   422 가 난다.
//
// ★이 파일은 고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ 30 으로 깎거나 반올림하거나
// 5 로 되돌려 보내지 않는다 — 화면과 다른 만료일로 도는 것이 애초에 이 결함이다.
// ★금액·손익을 한 글자도 말하지 않는다★ 등록되는가 / 언제 만료되는가만 적는다.

/** 백엔드 `Field(ge=1, le=30)` — 유효기간(일). */
export const SCHEDULED_EXPIRE_DAYS_MIN = 1
export const SCHEDULED_EXPIRE_DAYS_MAX = 30
/** 화면 기본값이자 백엔드 `default` — 둘이 같은 5 다(`useState('5')`). */
export const SCHEDULED_EXPIRE_DAYS_DEFAULT = 5

/** 화면에 찍혀 있는 칸 이름 그대로 — 새 낱말을 짓지 않는다(폰은 「유효기간 (일)」). */
const FIELD = '유효기간'

export type ScheduledExpireDaysKind =
  /** 실리는 값이 1~30 의 정수이고 칸에 적힌 그 수다(정상). */
  | 'runs'
  /** 칸이 비었거나 하한 아래라 `Math.max(1, …)` 이 ★1일★ 로 깎아 등록한다. */
  | 'shortened'
  /** 31 이상을 적어 `Math.min(30, …)` 이 ★30일★ 로 깎아 등록한다. */
  | 'capped'
  /** `NaN` → JSON `null` → 서버가 422 로 거부한다. */
  | 'not_number'
  /** 소수점이 있다 → `int` 필드라 서버가 422 로 거부한다. */
  | 'not_integer'

export interface ScheduledExpireDaysVerdict {
  kind: ScheduledExpireDaysKind
  /** 이대로 등록해도 화면이 말하는 대로 도는가. */
  ok: boolean
  /** 문제가 난 칸의 화면 이름. 정상이면 `null`. */
  field: string | null
  /** 고객에게 보여줄 한 문단. 정상이면 `null`. */
  note: string | null
}

const OK: ScheduledExpireDaysVerdict = { kind: 'runs', ok: true, field: null, note: null }

function bad(kind: ScheduledExpireDaysKind, note: string): ScheduledExpireDaysVerdict {
  return { kind, ok: false, field: FIELD, note }
}

/**
 * 폼이 **실제로 싣는 값**을 그대로 만든다 — `Math.max(1, Math.min(30, Number(raw)))`.
 * 갈라지면 문구가 거짓말이 된다(§178).
 */
export function scheduledExpireDaysSentValue(raw: number | string | null | undefined): number {
  const n =
    raw === null || raw === undefined
      ? NaN
      : typeof raw === 'number'
        ? raw
        : Number(String(raw).trim())
  return Math.max(SCHEDULED_EXPIRE_DAYS_MIN, Math.min(SCHEDULED_EXPIRE_DAYS_MAX, n))
}

/** 빈칸인가 — `Number('')`·`Number('   ')` 이 0 이라 따로 센다. */
function isBlank(raw: number | string | null | undefined): boolean {
  if (raw === null || raw === undefined) return true
  return typeof raw === 'string' && raw.trim() === ''
}

/**
 * 유효기간 칸이 등록되는 값인지, 그리고 ★화면에 적힌 그 일수로★ 등록되는지 판정한다.
 *
 * 이 칸은 토글이 없다 — 항상 실린다. 그래서 `off` 갈래가 없다.
 */
export function scheduledExpireDaysVerdict(
  raw: number | string | null | undefined,
): ScheduledExpireDaysVerdict {
  const range = `${SCHEDULED_EXPIRE_DAYS_MIN}~${SCHEDULED_EXPIRE_DAYS_MAX}일`
  const sent = scheduledExpireDaysSentValue(raw)

  // ⑴ 빈칸 — 가장 나쁜 갈래다. 422 가 아니라 ★성공★ 하고 1일로 돈다.
  if (isBlank(raw)) {
    return bad(
      'shortened',
      `«${FIELD}» 칸이 비어 있습니다 — 이대로 [등록]을 누르면 ${SCHEDULED_EXPIRE_DAYS_DEFAULT}일이 아니라 ` +
        `★${SCHEDULED_EXPIRE_DAYS_MIN}일★ 짜리로 등록되고, 하루 안에 진입 조건이 맞지 않으면 ` +
        `진입 전에 만료됩니다. ${range} 중에서 적으세요.`,
    )
  }

  // ⑵ 숫자로 안 읽힌다 — `NaN` 이 JSON `null` 로 실려 422 다.
  if (!Number.isFinite(sent)) {
    return bad(
      'not_number',
      `«${FIELD}» 칸을 숫자로 읽을 수 없습니다 — 이대로 [등록]을 누르면 서버가 거절합니다. ` +
        `${range} 중에서 숫자만 적으세요.`,
    )
  }

  // ⑶ 소수 — 범위 안이어도 `int` 필드라 422 다.
  if (!Number.isInteger(sent)) {
    return bad(
      'not_integer',
      `«${FIELD}» 은 정수만 등록됩니다 — 지금 실리는 값은 ${sent}일 이라 [등록]을 누르면 ` +
        `서버가 거절합니다. 소수점을 빼고 적으세요.`,
    )
  }

  // ⑷ 상한 넘침 — 조용히 30 으로 깎여 ★등록은 성공★ 한다.
  const typed = typeof raw === 'number' ? raw : Number(String(raw).trim())
  if (typed > SCHEDULED_EXPIRE_DAYS_MAX) {
    return bad(
      'capped',
      `«${FIELD}» 은 최대 ${SCHEDULED_EXPIRE_DAYS_MAX}일까지만 등록됩니다 — 이대로 [등록]을 누르면 ` +
        `${typed}일이 아니라 ★${SCHEDULED_EXPIRE_DAYS_MAX}일★ 짜리로 등록됩니다. ` +
        `${SCHEDULED_EXPIRE_DAYS_MAX} 이하로 적으세요.`,
    )
  }

  // ⑸ 하한 아래 — `0`·`0.5`·`-3` 이 조용히 1 로 깎여 ★등록은 성공★ 한다.
  if (typed < SCHEDULED_EXPIRE_DAYS_MIN) {
    return bad(
      'shortened',
      `«${FIELD}» 은 최소 ${SCHEDULED_EXPIRE_DAYS_MIN}일부터 등록됩니다 — 이대로 [등록]을 누르면 ` +
        `${typed}일이 아니라 ★${SCHEDULED_EXPIRE_DAYS_MIN}일★ 짜리로 등록되고, 하루 안에 진입 조건이 ` +
        `맞지 않으면 진입 전에 만료됩니다. ${range} 중에서 적으세요.`,
    )
  }

  return OK
}

/** 칸 바로 아래에 그대로 띄울 고지. 정상이면 `null`. */
export function scheduledExpireDaysNote(raw: number | string | null | undefined): string | null {
  return scheduledExpireDaysVerdict(raw).note
}

/** 등록 직전 마지막 문 — 막아야 할 때만 그 한 문단, 아니면 `null`(형제들과 같은 꼴). */
export function scheduledExpireDaysError(raw: number | string | null | undefined): string | null {
  return scheduledExpireDaysVerdict(raw).note
}
