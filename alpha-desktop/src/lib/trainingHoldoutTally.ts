/**
 * 트레이닝 시스템 요약 4칸 옆에 세우는 **앞/뒤 구간 종목 세기**.
 *
 * ★왜 표 전체를 한 날짜로 가르지 않나(코드보다 먼저 잰 것)★
 * 이 화면은 종목마다 `/api/backtest/run` 을 **따로** 부르고 응답마다 자기 `period` 를
 * 달고 온다(`TrainingSystem` `runOne`). 상장일·거래정지 때문에 같은 `days` 를 넣어도
 * 종목마다 실제 구간이 다르므로, 여러 종목의 거래를 한 덩어리로 모아 한 날짜에서
 * 자르면 그 날짜가 **어느 종목에도 맞지 않는 자리**가 된다(§178). 그래서 종목마다
 * 이미 갈라 둔 판정(`TrainingRow.holdout`)을 **세기만** 한다.
 *
 * ★잣대를 새로 만들지 않았다★ '떨어졌다/올라갔다/차이가 작다' 를 가르는 기준은
 * `backtestHoldout` 의 `compareNote` 와 **같은 값**이다(표본 하한 `HOLDOUT_MIN_TRADES` ·
 * 문턱 `HOLDOUT_GAP_PP` · 반올림 자리). 두 벌로 두면 펼친 줄과 요약이 조용히 갈려,
 * 「떨어진 종목 3개」라는데 펴 보면 넷이 떨어져 있는 일이 생긴다.
 *
 * ★한쪽으로 밀지 않는다★ 나빠진 종목만 세면 그것도 편드는 것이다 — 좋아진 쪽도
 * 같은 잣대로 센다. ★비중이나 매매를 권하지 않는다★ 센 값까지다.
 */
import {
  HOLDOUT_GAP_PP,
  HOLDOUT_MIN_TRADES,
  type HoldoutState,
} from './backtestHoldout'

/** 종목 하나가 어느 칸에 들어갔는지. */
export type TrainingHoldoutVerdict =
  /** 뒤 구간 승률이 문턱 넘게 낮다. */
  | 'worse'
  /** 뒤 구간 승률이 문턱 넘게 높다. */
  | 'better'
  /** 문턱 미만 — 갈렸다고 말하지 않는다. */
  | 'flat'
  /** 한쪽 표본이 작다 — 단정하지 않는다. */
  | 'thin'
  /** 못 갈랐거나 한쪽 구간에 거래가 0건이다. */
  | 'unmeasured'

export interface TrainingHoldoutTally {
  total: number
  worse: number
  better: number
  flat: number
  thin: number
  unmeasured: number
  /** 견줄 수 있었던 종목 수(`worse + better + flat`). */
  compared: number
  /** 화면에 그대로 세우는 한 문장. */
  note: string
}

/**
 * 종목 하나의 판정. `compareNote` 와 **같은 갈래**를 탄다.
 */
export function trainingHoldoutVerdict(state: HoldoutState | null | undefined): TrainingHoldoutVerdict {
  if (!state || state.kind !== 'ok') return 'unmeasured'
  const front = state.front
  const back = state.back
  if (!front || !back) return 'unmeasured'
  const a = front.winRatePct
  const b = back.winRatePct
  // 한쪽 구간에 진입한 거래가 0건이면 승률이 null 이다 — 0% 로 읽어 '떨어졌다' 고
  // 세지 않는다(§178).
  if (a === null || b === null) return 'unmeasured'
  if (front.tradeCount < HOLDOUT_MIN_TRADES || back.tradeCount < HOLDOUT_MIN_TRADES) return 'thin'
  const gap = Math.round(Math.abs(a - b) * 10) / 10
  if (gap < HOLDOUT_GAP_PP) return 'flat'
  return b < a ? 'worse' : 'better'
}

/** 「… ${n}개」 조각들을 ` · ` 로 잇는다. 0인 칸은 아예 적지 않는다. */
function reasonTail(thin: number, unmeasured: number): string {
  const parts: string[] = []
  if (thin > 0) parts.push(`표본이 작음 ${thin}개`)
  if (unmeasured > 0) parts.push(`구간을 가르지 못함 ${unmeasured}개`)
  return parts.join(' · ')
}

/**
 * 도착한 종목들의 앞/뒤 판정을 센다. 종목이 하나도 없으면 `null` —
 * 그 화면은 이미 '결과 없음' 을 말하고 있어 두 번 말하지 않는다.
 */
export function trainingHoldoutTally(
  states: ReadonlyArray<HoldoutState | null | undefined> | null | undefined,
): TrainingHoldoutTally | null {
  const rows = Array.isArray(states) ? states : []
  const total = rows.length
  if (total === 0) return null

  let worse = 0
  let better = 0
  let flat = 0
  let thin = 0
  let unmeasured = 0
  for (const s of rows) {
    switch (trainingHoldoutVerdict(s)) {
      case 'worse': worse += 1; break
      case 'better': better += 1; break
      case 'flat': flat += 1; break
      case 'thin': thin += 1; break
      default: unmeasured += 1; break
    }
  }
  const compared = worse + better + flat

  // 견줄 수 있었던 종목이 하나도 없으면 **숫자를 내지 않는다** — 「떨어진 종목 0개」는
  // '전부 괜찮다' 로 읽힌다(§178). 못 견준 사유만 적는다.
  const note =
    compared === 0
      ? `종목 ${total}개 모두 앞·뒤 구간 승률을 견주지 못했습니다(${reasonTail(thin, unmeasured)}).`
      : (() => {
          const head =
            `종목 ${total}개 중 뒤 구간에서 승률이 떨어진 종목 ${worse}개 · ` +
            `올라간 종목 ${better}개 · 차이가 ${HOLDOUT_GAP_PP}%p 미만인 종목 ${flat}개입니다.`
          const tail = reasonTail(thin, unmeasured)
          return tail ? `${head} 나머지 ${thin + unmeasured}개는 견주지 않았습니다(${tail}).` : head
        })()

  return { total, worse, better, flat, thin, unmeasured, compared, note }
}

/** 이 줄이 늘 달고 다니는 한 줄 — 무엇을 센 값인지. */
export const TRAINING_HOLDOUT_TALLY_SCOPE =
  '종목마다 따로 앞 70% · 뒤 30% 로 갈라 센 것입니다. ' +
  '위 4칸은 전 구간을 뭉친 값이라 이 셈과 다릅니다 — 종목을 펴면 그 종목의 두 구간이 보입니다.'
