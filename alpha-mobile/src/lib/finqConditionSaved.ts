// 목록에 이미 등록된 **조건검색식 진입** 전략을 고객 말로 적는다.
//
// ★왜 필요한가(2026-08-27 코드 실측)★ 목록의 진입조건 칸은 조건검색식 진입을
// 그냥 `'조건검색식 충족'` 으로 찍는다(`src/api/client.ts` 의 `scheduledEntryLabel`,
// PC 는 `alpha-desktop/src/lib/scheduledEntry.ts` — 같은 표다). 저장된
// `entry_value` 가 가격이 아니라 **조건식 ID** 라 숫자를 붙일 수 없었기 때문인데,
// 그 결과 고객이 두 가지를 알 수 없었다:
//
//   1. 조건식을 여러 개 만든 고객은 이 전략이 그중 **어느 것**으로 사는지 모른다.
//   2. 그 조건식을 **지우면** 전략은 영영 진입하지 않는데 화면은 그대로
//      '조건검색식 충족 / 감시중' 이다. 엔진은 로그만 남기고 보류한다
//      (`scheduled_strategy_engine._finq_condition_met`).
//
// ★문구를 폰에서 만들지 않는다★ '조건식이 없다' 는 고지문은 서버가 내려준
// `entry_condition_notice` 를 **그대로** 띄운다(`instance_notice` 와 같은 한 벌).
// 폰이 판단하는 것은 '조건식 이름을 라벨에 넣을지' 뿐이다.
//
// ★구버전 서버에는 침묵한다★ 필드가 없으면(`undefined`) 화면이 한 글자도 바뀌지
// 않는다 — 모르는 것을 '사라졌다' 고 말하지 않는다(§178).

/** 조건식 이름이 목록 한 줄을 넘기지 않도록 자르는 길이(폰 화면 기준). */
const NAME_MAX = 24

export interface FinqConditionSavedInput {
  /** 저장된 진입 조건 종류. `'finq_condition'` 이 아니면 아무 일도 하지 않는다. */
  entryConditionType?: string | null
  /** 서버가 읽어 준 조건식 이름. 사라졌거나 구버전 서버면 빈 문자열/`undefined`. */
  entryConditionName?: string | null
  /** 서버 판정 — 조건식이 삭제됐거나 규칙이 비었는가. 구버전 서버면 `undefined`. */
  entryConditionMissing?: boolean | null
  /** 서버가 내려준 고지문. 비어 있으면 아무 말도 하지 않는다. */
  entryConditionNotice?: string | null
}

/**
 * 이 전략의 조건검색식을 화면이 어떻게 다뤄야 하는가.
 *
 * - `silent` — 조건검색식 진입이 아니거나, 서버가 아무것도 알려주지 않았다.
 * - `named`  — 조건식이 살아 있고 이름을 안다. 라벨에 이름을 넣는다.
 * - `gone`   — 조건식이 없다. 라벨은 그대로 두고 서버 고지문을 띄운다.
 */
export type FinqConditionSavedVerdict = 'silent' | 'named' | 'gone'

function cleanName(raw: string | null | undefined): string {
  const s = (raw ?? '').trim()
  if (!s) return ''
  return s.length > NAME_MAX ? `${s.slice(0, NAME_MAX)}…` : s
}

export function finqConditionSavedVerdict(i: FinqConditionSavedInput): FinqConditionSavedVerdict {
  if (i.entryConditionType !== 'finq_condition') return 'silent'
  if (i.entryConditionMissing === true) return 'gone'
  // ★'없다' 는 서버만 단정할 수 있다★ 이름이 비었다고 사라진 것으로 보지 않는다
  //   — 구버전 서버는 이름 자체를 안 내려준다.
  if (i.entryConditionMissing === false && cleanName(i.entryConditionName)) return 'named'
  return 'silent'
}

/**
 * 목록 진입조건 칸에 찍을 최종 문구.
 *
 * 조건식이 살아 있고 이름을 알 때만 그 이름을 끼워 넣는다. 그 외에는 넘겨받은
 * 라벨을 **한 글자도 바꾸지 않는다** — 라벨 표는 PC 와 한 벌이라 여기서 손대면
 * 같은 전략을 두 기기로 보는 고객이 다른 말을 읽는다.
 */
export function finqConditionSavedLabel(baseLabel: string, i: FinqConditionSavedInput): string {
  if (finqConditionSavedVerdict(i) !== 'named') return baseLabel
  const name = cleanName(i.entryConditionName)
  // 라벨 표가 내주는 현재 문구는 '조건검색식 충족' 이다. 그 모양이면 이름을 가운데
  // 끼우고, 표가 나중에 바뀌면 단정하지 말고 뒤에 붙인다.
  return baseLabel === '조건검색식 충족' ? `조건검색식 '${name}' 충족` : `${baseLabel} — '${name}'`
}

/** 고지 한 줄을 띄워야 하는가 — 서버가 문구를 내려줬을 때만. */
export function finqConditionSavedApplies(i: FinqConditionSavedInput): boolean {
  return finqConditionSavedVerdict(i) === 'gone' && !!(i.entryConditionNotice ?? '').trim()
}

/** 띄울 고지문 — 서버 문장 그대로. 없으면 빈 문자열. */
export function finqConditionSavedNote(i: FinqConditionSavedInput): string {
  return finqConditionSavedApplies(i) ? (i.entryConditionNotice ?? '').trim() : ''
}

/**
 * 재지정('다시 지정')을 띄울지 판정할 때 쓰는 입력.
 *
 * ★서버가 받는 것과 **같은 잣대**여야 한다★ 백엔드
 * (`retarget_entry_condition`)는 조건검색식 진입 + `pending_entry` 만 받는다.
 * 화면이 더 넓게 보여주면 고객이 누르는 순간 400 이 뜬다 — 되살릴 수 없는 것을
 * 되살릴 수 있는 것처럼 보이는 게 더 나쁘다. PC(`StrategyRunList.canRetargetCondition`)
 * 와 한 벌이다.
 */
export interface FinqConditionRetargetInput extends FinqConditionSavedInput {
  /** 전략 상태(`pending_entry` / `entered` / `paused` / …). */
  status?: string | null
}

/**
 * 이 전략을 **조건식 재지정으로 되살릴 수 있는가.**
 *
 * ★진입 전 전략만★ 이미 산 전략의 진입 조건을 바꾸는 것은 지난 이야기를 고쳐 쓰는
 * 것이고, 엔진도 `pending_entry` 일 때만 진입 조건을 본다.
 * ★서버가 '사라졌다' 고 말했을 때만★ `undefined`(구버전 서버)는 '모른다' 다 —
 * 모르는 것을 근거로 고객에게 고칠 것을 시키지 않는다(§178).
 */
export function finqConditionRetargetApplies(i: FinqConditionRetargetInput): boolean {
  return finqConditionSavedVerdict(i) === 'gone' && i.status === 'pending_entry'
}
