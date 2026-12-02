/**
 * ★「N개 전부 등록」이 ⟪한도 때문에 N개가 다 안 나간다⟫ 를 등록 전에 말한다 (2026-10-09)★
 *
 * ── 왜 생겼나 (BACKLOG `ᵈʳᵛ-ⁱᵐᵍᵇᵃᵗᶜʰˡⁱᵐ`) ──────────────────────────────────
 * PC 에서 예약전략을 만드는 화면은 ★넷★ 이다 ::
 *   `StrategyForm` · `RegisterConfirmModal` · `AIRecommendations` · `ImageProposeModal`.
 * 앞의 셋은 2026-10-08·10-09 에 ⟪이 전략은 한도에 걸려 주문이 안 나간다⟫ 를 등록
 * 전에 적게 되었는데(`strategyOrderLimitNote`·`strategyDailyOrderLimitNote`),
 * ★넷째(`ImageProposeModal`)만 0글자였다★ — `grep -n "per_stock|주문 한도"
 * components/modals/ImageProposeModal.tsx` → ★0건★.
 *
 * ★그런데 넷 중에 ⟪한도가 가장 잘 걸리는⟫ 것이 바로 그 화면이다★ 이 창만
 * **한 번에 N개 종목**을 등록한다(`handleRegisterBatch` 가 `createScheduled` 를
 * N 번 부른다). 그리고 N 개의 1회 투입금은 ★전부 같은 수★ 다 — 루프 밖에서 한 번
 * 셈한 `entrySize` 를 모든 종목에 그대로 싣는다(`ImageProposeModal.tsx:297`).
 *   `const entrySize = perStock > 0 ? perStock : (sizeType === 'krw' ? 500000 : …)`
 * ⟹ 체험판 기본값으로 셈하면 ::
 *   · 1회 투입 ★500,000원★ · 일일 매수 한도 ★1,000,000원★
 *     (`app/middleware/order_validator.DEFAULT_LIMITS["trial"]`)
 *   ⟹ 20개 종목을 인식시켜 「예 · 20개 전부 등록」을 눌러도 실계좌에서 매수가
 *     나가는 것은 ★2개★ 이고 나머지 ★18개★ 는 엔진이 「일일 매수 한도 초과」로
 *     ★보내지 않는다★(`engine/scheduled_strategy_engine._limit_blocks_buy`).
 *   고객이 그 사실을 읽는 자리는 종전에 ★막힌 뒤 카드의 점검 한 줄★ 뿐이었고,
 *   그마저 18장을 하나씩 열어야 보였다.
 *
 * ── 왜 형제 한 벌(`strategyOrderLimitNote`)을 그대로 못 쓰나 ────────────────
 * 그 한 벌은 ⟪한 종목의 차수들⟫ 을 센다(`tierAmounts`). 이 창이 걸리는 자리는
 * ⟪여러 종목의 1차들⟫ 이다 — 같은 한도(`daily`)를 다른 축으로 쓴다. 판정식·낱말은
 * 엔진과 형제 한 벌에서 그대로 가져오고(`DAILY_ORDER_LIMIT_BLOCK_REASON` 등),
 * ★새 어휘·새 정책은 0개★ 다.
 *
 * ── §178 — 모르면 침묵한다 ────────────────────────────────────────────────
 * 아래 중 하나라도 걸리면 ★0픽셀★ 이다. 「한도 안이라 안전하다」로 바꿔 적지 않는다.
 *   · 한도 칸이 없다(낡은 백엔드는 `limits.order_limits` 를 안 준다)·0 이하다
 *   · 1회 투입 단위가 **원**이 아니다 · 1회 투입금이 0 이하다 · 종목 수가 0 이다
 *   · 모의계좌다(엔진이 면제한다) · 모의인지 아닌지를 모른다
 *
 * ★막지 않는다★ 등록을 가로막지 않고 보내지는 값도 0글자 바뀌지 않는다 — 한도를
 * 거는 것은 엔진이고, 이 줄은 그 판정을 **등록 전에 보이게** 하는 것뿐이다.
 * 「올려·상향·즉시」는 0글자다(등급 상향은 사람이 정할 몫 · `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`).
 */

import {
  DAILY_ORDER_LIMIT_BLOCK_REASON,
  ORDER_LIMIT_BLOCK_REASON,
} from './strategyOrderLimitNote'

export interface BatchOrderLimitInput {
  /** 한 번에 등록되는 종목 수 — `items.length`. */
  count: number
  /** 모든 종목에 똑같이 실리는 1회 투입금 — `ImageProposeModal` 의 `entrySize`. */
  perTierAmount?: number | null
  /** 1회 투입 단위. 'krw' 가 아니면 원 한도와 견줄 수 없다. */
  sizeType: 'krw' | 'usdt' | 'shares'
  /** `GET /api/account/license` → `limits.order_limits.per_stock`. 없을 수 있다. */
  perStockLimit?: number | null
  /** `GET /api/account/license` → `limits.order_limits.daily`. 없을 수 있다. */
  dailyLimit?: number | null
  /**
   * `GET /api/account/license` → `limits.order_limits.used_today`.
   * ★`null`/`undefined` 는 «못 쟀다» 다★ 0 과 다르다 — 그때는 «오늘 다른 주문이
   * 0원이어도» 라는 바닥에서 말한다(형제 한 벌과 같은 규율).
   */
  usedTodayKrw?: number | null
  /** 이 배치가 들어가는 계좌가 모의인가. 모르면 `null`/`undefined`(그때는 침묵). */
  isMock?: boolean | null
}

/** 수로 읽히는 양수만 쓴다. 0·음수·NaN·문자열은 「모름」이다. */
function positiveOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value > 0 ? value : null
}

/** 누계는 0 이 ⟪뜻 있는 값⟫ 이다 — 거를 것은 «못 쟀다»(`null`)와 음수뿐이다. */
function usedOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value >= 0 ? value : null
}

/** 두 줄이 공통으로 요구하는 것 — 하나라도 없으면 ★0픽셀★. */
function common(input: BatchOrderLimitInput): { count: number; amount: number } | null {
  if (input.sizeType !== 'krw') return null
  if (typeof input.isMock !== 'boolean' || input.isMock) return null
  const count = positiveOrNull(Math.round(Number(input.count)))
  const amount = positiveOrNull(Number(input.perTierAmount))
  if (count === null || amount === null) return null
  return { count, amount }
}

/**
 * ★종목당 주문 한도★ — 1회 투입금이 한도를 넘으면 ⟪N개가 전부⟫ 막힌다.
 *
 * 이 창의 N 개는 금액이 ★같다★(`entrySize` 한 수를 돌려 쓴다) — 그래서 한 종목이
 * 넘으면 전부 넘고, 한 종목이 통과하면 전부 통과한다. 엔진이 견주는 식은
 * `amount = qty × price > limits["per_stock"]` 이고 모의계좌는 면제다
 * (`scheduled_strategy_engine._limit_blocks_buy`).
 */
export function batchOrderLimitNote(input: BatchOrderLimitInput): string | null {
  const base = common(input)
  if (base === null) return null
  const limit = positiveOrNull(input.perStockLimit)
  if (limit === null) return null
  if (base.amount <= limit) return null
  return (
    `⚠️ 1회 투입 금액 ${base.amount.toLocaleString()}원이 ` +
    `내 등급의 종목당 주문 한도(${limit.toLocaleString()}원)를 넘습니다 — ` +
    `실계좌에서는 ${base.count}개 종목이 모두 「${ORDER_LIMIT_BLOCK_REASON}」로 ` +
    `전송되지 않습니다. 한도는 「🔑 내 라이선스」에서 볼 수 있습니다.`
  )
}

/**
 * ★일일 매수 한도★ — N 개 중 ⟪몇 개분만⟫ 한도 안에 들어가는가.
 *
 * 엔진은 종목당을 통과한 매수를 한 번 더 센다 ::
 *   `used + amount > limits["daily"]` → 「일일 매수 한도 초과」로 그 주문을 ★안 보낸다★.
 * `used` 는 오늘(KST 거래일) 그 회원의 매수 합이고 ★전략을 가리지 않는다★
 * (`services/daily_buy_usage.daily_buy_used_krw`) — 그래서 같은 배치의 종목들이
 * 서로의 한도를 쓴다.
 *
 * ★어느 종목이 나가는지는 말하지 않는다 (§178)★ 엔진은 조건이 맞는 순서대로
 * 보내므로 ⟪앞의 K 개⟫ 라고 단정할 수 없다 — ★몇 개분이 들어가는지★ 만 적는다.
 * ★1차만 센다 — 그 사실을 문장에 적는다★ 2차 이후 물타기는 하락을 기다리므로
 * 같은 날 나갈지 알 수 없고, 다른 전략의 주문도 이 셈에 없다. 모르는 것을 셈에
 * 넣지 않되 ⟪안 넣었다⟫ 를 숨기지도 않는다.
 * ★종목당에서 막히는 배치는 침묵한다★ 보내지지 않은 돈은 누계를 쓸 수 없다 —
 * 두 줄이 같은 돈을 두 번 탓하지 않게 하는 자리다(형제 한 벌과 같은 규율).
 */
export function batchDailyOrderLimitNote(input: BatchOrderLimitInput): string | null {
  const base = common(input)
  if (base === null) return null
  // ★둘 다 알아야 한다★ 종목당을 모르면 ⟪어느 주문이 전송되는가⟫ 를 모른다.
  const perStock = positiveOrNull(input.perStockLimit)
  const daily = positiveOrNull(input.dailyLimit)
  if (perStock === null || daily === null) return null
  if (base.amount > perStock) return null  // 종목당에서 먼저 막힌다 — 위 줄이 말한다.

  const usedToday = usedOrNull(input.usedTodayKrw)
  const used = usedToday ?? 0
  const room = daily - used
  // 한도 안에 들어가는 종목 수 — 엔진의 `used + amount > daily` 와 같은 식이다.
  const fits = room <= 0 ? 0 : Math.floor(room / base.amount)
  if (fits >= base.count) return null

  const total = used + base.amount * base.count
  const lead = usedToday === null
    ? '오늘 다른 주문이 0원이어도'
    : usedToday === 0
      ? '오늘 아직 매수에 쓴 금액이 없지만'
      : `오늘 이미 매수에 ${usedToday.toLocaleString()}원을 썼으므로`
  const blocked = base.count - fits
  return (
    `⚠️ ${lead} 1회 투입 ${base.amount.toLocaleString()}원 × ${base.count}개 종목이면 ` +
    `매수 누계가 ${total.toLocaleString()}원이 되어 내 등급의 ` +
    `일일 매수 한도(${daily.toLocaleString()}원)를 넘습니다 — ` +
    `같은 날이면 ${fits}개 종목분만 전송되고 나머지 ${blocked}개는 ` +
    `「${DAILY_ORDER_LIMIT_BLOCK_REASON}」로 전송되지 않습니다. ` +
    `한도는 날마다 다시 셉니다(각 종목 1차 기준 · 2차 이후 물타기와 다른 전략의 ` +
    `주문은 이 셈에 넣지 않았습니다). 한도는 「🔑 내 라이선스」에서 볼 수 있습니다.`
  )
}
