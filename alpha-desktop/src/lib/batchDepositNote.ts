/**
 * ★「N개 전부 등록」이 ⟪이 계좌에 그 돈이 있는가⟫ 를 등록 전에 말한다
 *   (2026-10-16 · 조각 `ᵈʳᵛ-ⁱᵐᵍᵈᵉᵖ`)★
 *
 * ── 왜 생겼나 (실측 — 추측 0건, 소스로 셌다) ───────────────────────────────
 * PC 에서 예약전략을 만드는 화면은 ★넷★ 이다 ::
 *   `StrategyForm`(`3eea2d9b4`) · `AIRecommendations`(`7fd105ad5`) ·
 *   `RegisterConfirmModal`(`851f0d9be`) · ★`ImageProposeModal`★.
 * 앞의 셋은 2026-10-16 에 ⟪이 계좌 예수금으로는 이 전략이 다 안 들어간다⟫ 를 등록
 * 전에 적게 되었는데(`strategyDepositNote`), ★넷째만 0글자였다★ —
 * `grep -nE "deposit|예수금|buyable" components/modals/ImageProposeModal.tsx` → ★0건★.
 *
 * ★그런데 넷 중에 ⟪예수금이 가장 잘 모자라는⟫ 것이 바로 그 화면이다★ 이 창만
 * **한 번에 N개 종목**을 등록하고(`handleRegisterBatch` 가 `createScheduled` 를 N 번
 * 부른다) N 개의 1회 투입금은 ★전부 같은 수★ 다(루프 밖 `batchEntrySize` 하나를
 * 돌려 쓴다). ⟹ 1회 투입 500,000원으로 20개를 등록하면 1차만으로 ★10,000,000원★ 이
 * 필요한데, 그 돈이 없으면 엔진은 ⟪조건이 맞은 순간⟫ 증권사에서 되돌아오는 것을
 * 하나씩 겪는다 — 엔진은 예수금을 ⟪한 번도⟫ 보지 않는다
 * (`scheduled_strategy_engine.py` 에 `deposit`·「예수금」 grep ⇒ ★0건★).
 * 고객이 그 사실을 읽는 자리는 종전에 ★막힌 뒤 카드의 점검 한 줄★ 뿐이었고,
 * 그마저 N 장을 하나씩 열어야 보였다.
 *
 * ── 왜 형제 한 벌(`strategyDepositNote`)을 그대로 못 쓰나 ───────────────────
 * 그 한 벌은 ⟪한 종목의 차수들⟫ 을 센다(`tierAmounts`). 이 창이 걸리는 자리는
 * ⟪여러 종목의 1차들⟫ 이다 — 같은 지갑을 다른 축으로 쓴다(형제
 * `batchOrderLimitNote` 가 한도에서 같은 이유로 갈라진 그 자리다).
 * ★§178 문턱은 ⟪같은 한 벌⟫ 을 부른다★ `comparableDeposit` — 사본 0줄이다.
 * ★거절 낱말·원 표기도 한 벌 그대로다★ `CAPACITY_BUY_REJECT`·`depositWon`.
 *
 * ── ★1차만 센다 — 그 사실을 문장에 적는다★ ────────────────────────────────
 * 2차 이후 물타기는 하락을 기다리므로 같은 날 나갈지 알 수 없고 종목마다 차수·배수가
 * 다르다(AI 가 종목별로 제안한다). 그래서 ⟪각 종목 1차⟫ 로만 견준다 — 실제로는
 * **더 일찍** 모자랄 수 있는데 그 방향은 ⟪말을 덜 하는 쪽⟫ 이라 거짓 경고가 되지
 * 않는다. 모르는 것을 셈에 넣지 않되 ⟪안 넣었다⟫ 를 숨기지도 않는다(형제
 * `batchDailyOrderLimitNote` 의 마지막 괄호와 같은 규율).
 *
 * ── ★어느 종목이 들어가는지는 말하지 않는다 (§178)★ ──────────────────────
 * 엔진은 조건이 맞는 순서대로 보내므로 ⟪앞의 K 개⟫ 라고 단정할 수 없다 —
 * ★몇 개분이 들어가는지★ 만 적는다.
 *
 * ★수수료를 셈에 넣지 않는다★ · ★막지 않는다★ — 까닭은 형제 한 벌
 * (`strategyDepositNote` 머리주석)과 같다. 예수금은 조회 ⟪시점⟫ 의 값이고 판정은
 * 증권사가 한다.
 */

import { CAPACITY_BUY_REJECT } from './orderConfirmCapacity'
import {
  comparableDeposit,
  depositWon,
  type StrategyDepositGateInput,
} from './strategyDepositNote'

/**
 * ★`amountKnown` 은 이 창에 없는 칸이다 — 그래서 받지 않는다★
 * 형제 한 벌은 「차수 금액을 아는 회인가」(`computeDcaPreview().amountKnown`)를 받는데
 * 이 창에는 차수 미리보기가 ⟪0개⟫ 다 — 1회 투입금이 ★언제나 읽히는 한 수★
 * (`batchEntrySize`)고, 계약 수로 세는 계좌(국내 선·옵)는 `sizeType`(`'shares'`)
 * 문턱이 이미 가른다. 모르는 칸을 호출부가 `true` 로 적게 두지 않는다.
 */
export interface BatchDepositInput extends Omit<StrategyDepositGateInput, 'amountKnown'> {
  /** 한 번에 등록되는 종목 수 — `items.length`. */
  count: number
  /** 모든 종목에 똑같이 실리는 1회 투입금(원) — `ImageProposeModal` 의 `batchEntrySize`. */
  perTierAmount?: number | null
}

export interface BatchDepositShortfall {
  /** 등록되는 종목 수. */
  count: number
  /** 예수금 안에 1차가 들어가는 종목 수(0 = 한 종목도 못 들어간다). */
  fitCount: number
  /** 종목 하나의 1차 매입금액(원). */
  perTierAmount: number
  /** N 개의 1차를 합한 매입금액(원). */
  total: number
  /** 견준 예수금(원). */
  deposit: number
}

/** 수로 읽히는 양수만 쓴다. 0·음수·NaN·문자열은 「모름」이다. */
function positiveOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value > 0 ? value : null
}

/**
 * 예수금으로 N 개 종목의 1차를 다 낼 수 있는가 — 못 내면 그 수, 낼 수 있으면 `null`.
 *
 * ★누계로 견준다★ 종목마다 따로 주문이 나가지만 ⟪쓴 돈은 돌아오지 않는다⟫ —
 * 첫 종목이 나간 뒤 예수금은 그만큼 줄어 있으므로 둘째는 남은 돈과 견뤄야 한다.
 * (라이선스 ⟪종목당⟫ 한도가 주문 단위로 다시 서는 것과 다른 자리다 — 이쪽은
 * ⟪같은 지갑⟫ 이다. 형제 `strategyDepositShortfall` 이 차수에 쓰는 그 셈이다.)
 */
export function batchDepositShortfall(input: BatchDepositInput): BatchDepositShortfall | null {
  const deposit = comparableDeposit({ ...input, amountKnown: true })
  if (deposit === null) return null

  const count = positiveOrNull(Math.round(Number(input.count)))
  const perTierAmount = positiveOrNull(Number(input.perTierAmount))
  if (count === null || perTierAmount === null) return null

  // 부동소수 오차로 ⟪딱 맞는⟫ 종목을 모자란다고 하지 않는다(형제 한 벌과 같은 여유).
  const fitCount = Math.floor((deposit * (1 + 1e-9)) / perTierAmount)
  if (fitCount >= count) return null

  return {
    count,
    fitCount,
    perTierAmount,
    total: perTierAmount * count,
    deposit,
  }
}

/** 모자라면 한 줄, 아니면 `null`. */
export function batchDepositNote(input: BatchDepositInput): string | null {
  const s = batchDepositShortfall(input)
  if (s === null) return null

  if (s.fitCount === 0) {
    return (
      `⚠️ 1회 투입 금액 ${depositWon(s.perTierAmount)}이 이 계좌에서 읽은 예수금 ` +
      `${depositWon(s.deposit)}을 넘습니다 — ${CAPACITY_BUY_REJECT} ` +
      `${s.count}개 종목이 전부 한 주도 들어가지 않습니다. ` +
      `예수금을 채우거나 1회 투입금을 줄여주세요.`
    )
  }
  return (
    `⚠️ 1회 투입 ${depositWon(s.perTierAmount)} × ${s.count}개 종목이면 ` +
    `${depositWon(s.total)}이 필요한데 이 계좌에서 읽은 예수금은 ${depositWon(s.deposit)}입니다 — ` +
    `그 사이 입금·매도가 없으면 ${s.fitCount}개 종목분까지만 들어가고 나머지 ` +
    `${s.count - s.fitCount}개는 ${CAPACITY_BUY_REJECT} ` +
    `예수금을 채우거나 1회 투입금·종목 수를 줄여주세요` +
    `(각 종목 1차 기준 · 2차 이후 물타기는 이 셈에 넣지 않았습니다).`
  )
}
