// 폰 예약매매 **카드** — 「하락폭 N%」 를 ⟪무엇에서 재는가⟫ 라고 말하는 한 벌 (2026-10-07)
//
// ★PC 한 벌의 사본이다 — 식·판정·문장을 두 벌로 짓지 않았다★
// 원본은 `alpha-desktop/src/lib/dcaNextTriggerNote.ts` 다 — 전략 상세(`1e54a7ca3`) ·
// 매매화면 「전략」 목록(`fed02d2b6`) · 예약매매 패널(`d7363fa56`) 셋이 그 한 벌을
// 쓴다. 본문은 ★한 글자도 안 바꿨다★ (`import` 경로만 폰의 `../api/client` 로 바꿨다 —
// `scheduledPriceText` 는 `check_qty_text_parity.py` 가 두 벌을 견주는 그 표기다).
// 형제 사본 `halfSoldNote.ts`·`creditStrategyNote.ts` 와 같은 꼴이다.
//
// ★폰에서 무엇이 없었나(2026-10-07 · 소스로 셌다 · 추측 0건)★
//  ⑴ ★선언조차 0줄이었다★ `alpha-mobile/` 전체에서 `dca_last_fill_price` grep
//    ★0건★ — `ScheduledStrategyDto` 에 그 칸이 ★0개★ 라 서버가 조회마다 실어 보내는
//    값(`routes/scheduled_strategy.py:271`)을 폰이 통째로 버리고 있었다.
//  ⑵ ★폰에는 전략 상세 화면이 없다★ 이 카드가 그 사실을 볼 수 있는 폰의 유일한
//    자리다 — PC 고객은 같은 전략에서 ➕ 줄을 세 화면에서 읽는데 폰만 0곳이었다.
//  ⑶ ★이 카드에도 「평단」 이라는 글자가 0개다★ (`app/(tabs)/scheduled.tsx` grep
//    ★0건★) — 같은 수(`entry_fill_price`)를 이 카드는 「체결 N @ 가격」 또는
//    「접수 N @ 약 가격」 으로 찍는다(`:1619`~`:1637`). 그래서 꼬리말이 가리킬 칸
//    이름은 ★부르는 쪽이 넘긴다★(`avgLabel`) — PC 예약매매 패널이 만나 답을 만들어
//    둔 그 함정이고, 그 답을 폰이 그대로 쓴다.
//
// ── 아래는 PC 원본 머리말 그대로다(§178 근거·침묵 규칙) ──
//
/**
 * 「하락폭 N%」 가 ⟪그 N% 를 무엇에서 재는가⟫ 를 말하는 한 벌 — PC 세 화면이 같은 몸을
 * 쓴다(전략 상세 `1e54a7ca3` · 매매화면 「전략」 목록 `fed02d2b6` · 예약매매 패널).
 * ★꼬리말이 가리키는 칸 이름은 부르는 쪽이 넘긴다★ 그 글자가 화면마다 다르다 —
 * 상세·목록은 「평단」(기본값)이고 예약매매 패널엔 그 글자가 ★0개★ 다(`avgLabel`).
 *
 * ★근거(2026-10-07 · 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 다음 차수 물타기는
 *    `_dca_should_add`(`app/engine/scheduled_strategy_engine.py:3119`) 가 참일 때만
 *    나간다. 그 함수가 재는 기준은 ★「직전 차수 체결가」★ 다 ::
 *      `base = strategy.dca_last_fill_price or strategy.entry_fill_price`  (`:3125`)
 *      `trigger = base * (1 - strategy.dca_drop_pct / 100.0)`              (`:3127`)
 *      `return current_price <= trigger`                                   (`:3128`)
 *  ⑵ ★그 기준은 「평단」 과 ⟪다른 수⟫ 다★ 2차가 체결되는 그 자리에서 엔진은 둘을
 *    ★서로 다른 값으로★ 적는다(`:3193`~`:3198`) ::
 *      `s.entry_fill_price = _weighted_avg(...)`  ← 가중평균(=화면의 「평단」)
 *      `s.dca_last_fill_price = fill_px`          ← ★그 차수의 체결가★
 *    그래서 2차가 들어간 뒤로 둘은 갈라지고, 3차의 트리거는 ★평단보다 더 아래★ 다.
 *  ⑶ ★서버는 진작부터 싣고 있었고 그리는 자리는 0곳이었다★ 조회마다
 *    `dca_last_fill_price` 가 함께 내려오는데(`app/api/routes/scheduled_strategy.py`
 *    `_to_dict` — `"dca_last_fill_price"`), 그 칸을 ⟪그리는 자리⟫ 를 전수로 세니
 *    ★PC·폰·웹 합쳐서 0곳★ 이었다 — PC 타입 선언 한 줄(`api/backend.ts:1967`)뿐이고
 *    `alpha-mobile/`·`alpha-web-trading/` 은 ★grep 0파일★ 이다(선언조차 없다).
 *  ⑷ ★그래서 이 상세는 「하락폭 5%」 다섯 글자만 적고 끝냈다★
 *    (`StrategyPanel.tsx:1266` — `dca_drop_pct` 하나만 읽는다). 바로 위 상자에는
 *    「평단」 이 큰 숫자로 찍혀 있으므로(`:783`) 고객이 둘을 곱해 ⟪다음 물타기는
 *    평단에서 5% 아래⟫ 로 읽는 것이 자연스럽다 — 엔진이 보는 자리가 아니다.
 *
 * ★고객이 겪던 일★ 2차까지 들어간 전략의 상세를 열어 「평단 68,500 · 하락폭 5%」 를
 * 읽고 ⟪65,075 에서 3차가 들어간다⟫ 고 계산해 두었다. 엔진이 보는 자리는
 * 「직전 차수 체결가 67,000 × 0.95 = 63,650」 이라 ★그 사이 구간에서는 아무 일도
 * 일어나지 않는다★ — 고객은 들어올 줄 알았던 돈을 기다리다 전략을 껐다 켰다 했다.
 *
 * ★모르면 침묵한다(§178)★ 엔진이 그 문을 ⟪지금⟫ 평가하는 갈래에서만 적는다 ::
 *  · `status !== 'entered'` → 0픽셀. 그 문은 `status == "entered"` 갈래
 *    (`engine:4739`) ★안에만★ 있다 — `entering` 은 조각만 굴리고(`:4657`),
 *    `exiting` 은 분할매도만 굴리며(`:4710`) 둘 다 되돌아오지 않는다.
 *  · `buy_halted === true` → 0픽셀. 엔진이 그 회에 이 문을 ★건너뛴다★
 *    (`:4794` — `if not buy_halted and _dca_should_add(...)`). 그 사실은 같은
 *    화면의 매수정지 줄(`strategyRunPausedSummary.buyHaltedLineText`)이 이미 적는다.
 *  · 회차 1 이하 · 하락 트리거 0 이하 → 0픽셀(엔진도 `False` 다 · `:3121`).
 *    트리거 0 의 사유는 같은 상자의 `dcaDropGateListNote` 줄이 이미 말한다 —
 *    같은 자리에서 두 줄이 서로 다른 말을 하지 않는다.
 *  · 남은 차수 0(`current >= tiers`) → 0픽셀(엔진도 `False` 다 · `:3123`).
 *    ★「남은 차수가 없습니다」 로 바꿔 적지 않는다★ 그것은 이 줄이 아니라 차수
 *    진행을 말하는 다른 줄의 사실이다(폰 `dcaPlan.dcaTierProgressNote` 가 쓰는 말).
 *  · 기준가를 못 읽으면(둘 다 0) → 0픽셀(엔진도 `base <= 0` 에 `False` 다 · `:3126`).
 *
 * ★새 낱말 0글자★ 「물타기」·「차수」 는 엔진이 고객 알림에 쓰는 그 글자
 * (`engine:3147` — `tier_label = f"물타기 {tier + 1}차"`) · 「평단」·「하락폭」 은
 * 이 화면에 실제로 찍혀 있는 글자(`StrategyPanel.tsx:783`·`:1266`).
 * ★표기를 새로 만들지 않는다★ 가격은 `scheduledPriceText` 한 벌이다 — 자산군을 보고
 * 자릿수를 정하므로 1원 미만 코인도 0 으로 사라지지 않는다.
 */
import { scheduledPriceText } from '../api/client'

export interface DcaNextTriggerNoteInput {
  /** `s.status`. 엔진이 이 문을 평가하는 갈래는 `entered` ★하나★ 다. */
  status?: string | null
  /** `s.buy_halted`. 켜져 있으면 엔진이 이 문을 건너뛴다 — 0픽셀. */
  buyHalted?: boolean | null
  /** `s.dca_max_tiers`. 1 이하면 물타기가 아니다. */
  tiers?: number | null
  /** `s.dca_current_tier`. 지금까지 체결된 차수 수. */
  currentTier?: number | null
  /** `s.dca_drop_pct`. 0 이하면 엔진이 2차 이후를 평가조차 안 한다. */
  dropPct?: number | null
  /** `s.dca_last_fill_price` — 엔진이 보는 기준가. 0 이면 평단으로 떨어진다. */
  lastFillPrice?: number | null
  /** `s.entry_fill_price` — 화면의 「평단」. 기준가의 갈음값이기도 하다. */
  entryFillPrice?: number | null
  /** `s.asset_class`. 가격 표기의 자릿수·단위를 정한다. */
  assetClass?: string | null
  /**
   * 「평단」 에 붙어 있는 ★화면에 실제로 찍힌 칸 이름★ — 꼬리말의 「위 「…」」 가
   * 가리킬 글자다. 전략 상세·매매화면 「전략」 목록은 그 글자가 「평단」 이라
   * 안 넘겨도 되지만(기본값), 예약매매 패널은 그 글자가 ★0개★ 이고 같은 수를
   * 「진입 N @ 가격」 으로 찍는다(`ScheduledStrategyPanel.tsx:1887`).
   * ★화면에 없는 칸 이름을 가리키지 않는다(§178)★ 그런 회엔 `null` 을 넘기면
   * 이름 대신 ⟪위에 찍힌 그 가격⟫ 으로 적는다 — 형제 `halfSoldNote` 의
   * `qtyLabel`·`cutLabel` 과 같은 길이다.
   */
  avgLabel?: string | null
}

/** 안 넘기면 쓰는 칸 이름 — 전략 상세·「전략」 목록에 실제로 찍힌 글자. */
export const DCA_NEXT_TRIGGER_DEFAULT_AVG_LABEL = '평단'

/** 엔진이 이 문을 ⟪지금⟫ 평가하는 상태 — `engine:4739` 갈래 하나뿐이다. */
const DCA_GATE_STATUS = 'entered'

/** 유한한 양수만 수로 센다. 못 읽으면 `null` — 0 으로 바꿔 적지 않는다(§178). */
function positive(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null
}

/** 회차는 엔진이 보는 범위로 가둔다(등록 폼 상한과 같은 1~10). */
function tierCount(v: number | null | undefined): number {
  return Math.max(1, Math.min(10, Math.round(Number(v) || 1)))
}

/**
 * 엔진이 다음 차수를 매수하는 가격 — `base * (1 - drop/100)`.
 *
 * 부르는 쪽이 따로 셈하지 않도록 ★엔진과 같은 식 한 벌★ 로 내준다.
 * 적을 것이 없으면 `null`.
 */
export function dcaNextTriggerPrice(input: DcaNextTriggerNoteInput): number | null {
  if (String(input.status ?? '').trim() !== DCA_GATE_STATUS) return null
  if (input.buyHalted === true) return null

  const tiers = tierCount(input.tiers)
  if (tiers <= 1) return null

  const drop = positive(input.dropPct)
  if (drop === null) return null

  // ★남은 차수가 없으면 엔진도 `False` 다★ 못 읽는 회(`undefined`)는 0 으로 보는
  //   엔진과 같다(`strategy.dca_current_tier or 0`).
  const current = Math.max(0, Math.round(Number(input.currentTier) || 0))
  if (current >= tiers) return null

  // ★`or` 의 순서까지 엔진과 같다★ `dca_last_fill_price or entry_fill_price`.
  const base = positive(input.lastFillPrice) ?? positive(input.entryFillPrice)
  if (base === null) return null

  const trigger = base * (1 - drop / 100)
  return trigger > 0 ? trigger : null
}

/** 이 줄을 세우는 회인가 — 부르는 쪽이 자리만 비울 수 있게 따로 둔다. */
export function dcaNextTriggerApplies(input: DcaNextTriggerNoteInput): boolean {
  return dcaNextTriggerNote(input) !== null
}

/**
 * 「하락폭」 칸 아래에 적을 한 문단.
 *
 * @returns 할 말이 없으면 `null`(0픽셀).
 */
export function dcaNextTriggerNote(input: DcaNextTriggerNoteInput): string | null {
  const trigger = dcaNextTriggerPrice(input)
  if (trigger === null) return null

  const tiers = tierCount(input.tiers)
  const current = Math.max(0, Math.round(Number(input.currentTier) || 0))
  const drop = positive(input.dropPct) as number
  const base = (positive(input.lastFillPrice) ?? positive(input.entryFillPrice)) as number
  const ac = input.assetClass

  const triggerText = scheduledPriceText(trigger, ac)
  const baseText = scheduledPriceText(base, ac)
  // ★값을 못 찍는 회에는 문장을 세우지 않는다★ `scheduledPriceText` 는 읽을 수
  //   없는 가격을 「—」 로 찍는다 — 「— 이하가 되면」 은 아무 말도 아니다(§178).
  if (triggerText === '—' || baseText === '—') return null

  const head =
    `다음 ${current + 1}차 물타기는 ${triggerText} 이하가 되면 매수됩니다 ` +
    `(직전 차수 체결가 ${baseText} 에서 ${drop}% 하락).`

  // ★「평단」 과 기준이 갈라진 회에만 그 사실을 덧붙인다★ 1차까지는 엔진이 두 칸에
  //   같은 수를 적어 두므로(`engine:2413`·`:2421`) 갈라졌다고 적으면 거짓이다.
  //   ★수로 센다★ 차수로 셈하지 않는다 — 평단을 못 잰 회(`entry_fill_price = 0`)도
  //   있어(`_weighted_avg` 가 0 을 유지한다) 차수만으로는 갈라졌는지 알 수 없다.
  const avg = positive(input.entryFillPrice)
  const avgText = avg === null ? '—' : scheduledPriceText(avg, ac)
  if (avg === null || avgText === '—' || avg === base) return head

  // ★방향을 단정하지 않는다(§178)★ 물타기는 내려갈 때 사지만 시장가 체결은
  //   트리거보다 위에서 날 수 있어(`_execute_dca_add` 는 체결가를 그대로 적는다)
  //   ⟪평단이 늘 기준보다 위⟫ 라고 말할 수 없다. 두 수를 ★나란히 적어★ 고객이
  //   보게 하고, 어느 쪽이 위인지는 ⟪잰 회에만⟫ 말한다.
  const where = avg > base ? '위에' : '아래에'

  // ★가리킬 글자가 화면에 서는 회에만 칸 이름을 부른다★ 부르는 쪽이 `avgLabel: null`
  //   을 넘기면 이름 없이 ⟪위에 찍힌 그 가격⟫ 으로 적는다 — 「위 「평단」」 을
  //   「평단」 이 0개인 화면에 그대로 걸면 가리킬 것이 없는 「위」 가 된다(§178).
  const label = input.avgLabel === undefined ? DCA_NEXT_TRIGGER_DEFAULT_AVG_LABEL : (input.avgLabel ?? '').trim()
  const ref = label ? `위 「${label}」 ${avgText}` : `위에 찍힌 ${avgText}`

  return (
    `${head} ` +
    `★${ref} 기준이 아닙니다★ — 차수가 체결될 때마다 기준은 ` +
    `그 차수의 체결가로 바뀌어서, 지금은 ${avgText} 이 기준보다 ${where} 있습니다.`
  )
}
