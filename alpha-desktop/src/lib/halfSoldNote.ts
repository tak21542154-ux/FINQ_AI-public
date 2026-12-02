/**
 * PC 전략 ★상세★ — 「절반매도 N%」 칸이 ⟪이미 한 번 나갔다⟫ 를 말하는 한 벌.
 *
 * ★근거(2026-10-07 · 소스로 셌다 · 추측 0건)★
 *  ⑴ ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 절반익절은
 *    `if strategy.half_sell_pct and not strategy.half_sold` 일 때만 평가된다
 *    (`app/engine/scheduled_strategy_engine.py:4834`). 성공하면 그 자리에서
 *    `half_sold = True` 가 박히고(`:3372`·`:3377`) 그 뒤로는 ★같은 회차에 다시
 *    평가되지 않는다★. False 로 돌아오는 자리는 새 진입(`:2414`)·분할매수 1차
 *    (`:3742`)·반복매매 재무장(`:4948`) ★셋뿐★ 이다.
 *  ⑵ ★같은 함수가 「보유수량」 을 깎는다★ 절반이 팔리면
 *    `s.entry_fill_qty = (s.entry_fill_qty or 0) - sell_qty` 다(`engine:3371`) —
 *    이 상세의 「보유수량」 칸(`StrategyPanel.tsx:774` · `entry_fill_qty`)이 바로
 *    그 수다. 즉 화면의 수량이 절반으로 줄어드는 그 사건이다.
 *  ⑶ ★서버는 진작부터 싣고 있었다★ 조회마다 `half_sold` 가 함께 내려온다
 *    (`app/api/routes/scheduled_strategy.py:272`). 그런데 그 칸을 ⟪그리는 자리⟫ 를
 *    전수로 세니 ★0곳★ 이었다 — PC 는 타입 선언 한 줄(`api/backend.ts:1968`) ·
 *    폰은 주석 한 줄(`alpha-mobile/src/lib/halfSellEntry.ts:26`) 뿐이다.
 *  ⑷ ★그래서 이미 나간 전략과 아직 안 나간 전략이 한 픽셀도 다르지 않았다★
 *    돌고 있는 전략에 「절반매도」 를 그리는 자리는 이 상세 한 곳
 *    (`StrategyPanel.tsx:1263`)인데, 그 칸은 `half_sell_pct` ★하나만★ 읽어
 *    「2%」 를 적는다 — 절반이 이미 팔린 뒤에도 글자가 같다.
 *
 * ★고객이 겪던 일★ 보유수량이 절반으로 줄어 있는 것을 보고 ⟪증권사가 반만 사
 * 줬나⟫ 로 읽거나, 「절반매도 2%」 를 읽고 ⟪앞으로 한 번 더 절반이 나간다⟫ 고
 * 믿었다. 화면에 그 사실을 적는 자리가 0곳이었다.
 *
 * ★모르면 침묵한다(§178)★ `half_sold` 가 `true` ★그 값일 때만★ 센다 —
 * `1`·`'true'`·`{}` 는 켜진 것으로 세지 않는다. 구버전 서버가 칸을 안 주면 0픽셀
 * 이고, `false` 를 「아직 안 나갔습니다」 로 바꿔 적지도 않는다(그 말은 이미 위
 * 칸이 하고 있다).
 *
 * ★새 낱말 0글자★ 「절반매도」·「보유수량」·「목표선」 은 이 화면에 실제로 찍혀
 * 있는 글자고, 끄는 선의 이름은 부르는 쪽이 넘긴다(`sellAtCloseSaved` 와 같은 규약).
 *
 * ★조각 ᵈʳᵛ-ʰˢᵉˣⁱᵗᵃʰ(2026-10-14) — 이 줄의 세 번째 마디가 틀리는 갈래가 하나 있었다★
 *  「남은 보유는 앞으로 위 목표선·{끄는 선}으로만 청산됩니다」 는 «자동보유선»
 *  (`auto_hold_enabled`)이 켜진 전략에서 ★참이 아니다★ — 엔진이 그 분기에서 매
 *  폴링 `return` 하므로(`scheduled_strategy_engine.py:4820` 「자동보유선 관리 중 —
 *  정규 매도 로직 스킵」) 위 목표선(`take_profit`) 가지에 ★한 번도 닿지 않고★,
 *  남은 보유는 자동보유선 부분매도(`:4798`)·되밀림 전량청산선(`:4803`)·급락
 *  안전장치(`:4815`) 셋으로 나간다. 같은 화면 아래 `AutoHoldBadge` 는 「위
 *  목표선(익절)·절반매도·트레일링은 돌지 않습니다」 를 적고 있었으므로 ★한 화면이
 *  서로 어긋난 두 말을 했다★. ⟹ 그 회에는 ★그 한 마디만 빼고★ 나머지는 종전과
 *  한 글자도 같다(형제 `halfSellTriggerNote` 가 ᵈʳᵛ-ʰˢᵃᵘᵗᵒʰˡᵈ 에서 한 그 일이다 ·
 *  새 낱말 0글자 · 새 판정 0개).
 *  ★왜 0픽셀이 아닌가★ 앞의 두 마디(⟪이미 한 번 나갔다⟫·⟪그래서 보유수량이 줄어
 *  있다⟫)는 그 회에도 참이고, 그 말이 이 줄이 생긴 까닭이다 — 통째로 지우면
 *  「덜 사진 것이 아닙니다」 가 다시 0픽셀이 된다(⟪절반이 나간 뒤에 자동보유선을
 *  켠⟫ 회가 바로 이 갈래다).
 */

/** 끄는 선의 이름을 안 넘겼을 때 적을 글자 — 이 화면의 기본값과 같다. */
export const HALF_SOLD_DEFAULT_CUT_LABEL = '손절선'

export interface HalfSoldNoteInput {
  /** `s.half_sold`. 구버전 서버는 안 내려준다(`undefined`) — 그때는 침묵한다. */
  halfSold?: boolean | null
  /** `s.half_sell_pct`. 트리거로 저장된 수. 못 읽으면 숫자를 적지 않는다. */
  halfSellPct?: number | null
  /** `s.status`. 보유가 아직 남아 있는 갈래에만 할 이야기다. */
  status?: string | null
  /**
   * 이 화면에 실제로 찍혀 있는 끄는 선의 이름 — 「손절선」 또는 「보유선」.
   * 안 주면 「손절선」 으로 적는다.
   */
  cutLabel?: string | null
  /**
   * `s.auto_hold_enabled`. `true` 면 ⟪남은 보유가 앞으로 무엇으로 나가는가⟫ 를
   * ★단정하지 않는다★ — 엔진의 자동보유선 분기가 매 폴링 그 자리에서 `return`
   * 하므로(`scheduled_strategy_engine.py:4820` 「자동보유선 관리 중 — 정규 매도
   * 로직 스킵」) 남은 보유는 ★위 목표선으로 나가지 않는다★. 실제로 나가는 자리는
   * 자동보유선 부분매도(`:4798`)·되밀림 전량청산선(`:4803`)·급락 안전장치
   * (`:4815`) 셋이고, 그 셋을 글자로 적는 자리는 같은 화면의 `AutoHoldBadge`
   * 한 벌이다 — 여기서는 ★그 한 마디만 빼고★ 나머지는 종전과 같다
   * (형제 `halfSellTriggerNote` 와 같은 규약 · 두 벌이 되면 또 어긋난다).
   */
  autoHoldEnabled?: boolean | null
}

/**
 * 이 줄을 세우는 상태 — ★보유가 남아 있는 갈래만★ 이다.
 *
 * `entered`(보유 중)·`exiting`(분할매도 중)·`paused`(멈춰 둔 보유)에서는
 * 「보유수량이 줄어 있는 까닭」 이 지금도 참이다. 반대로 청산·만료·취소된 전략에
 * 이 말을 적으면 지난 이야기를 지금 일처럼 적는 꼴이고, `pending_entry`·
 * `entering` 은 엔진이 `half_sold` 를 False 로 되돌려 둔 자리라 애초에 안 걸린다.
 */
const LIVE_HOLD_STATUS = new Set(['entered', 'exiting', 'paused'])

/** 트리거로 저장된 수를 읽을 수 있는 회에만 괄호를 붙인다. */
function triggerRef(halfSellPct: number | null | undefined): string {
  const n = typeof halfSellPct === 'number' && Number.isFinite(halfSellPct) && halfSellPct > 0
    ? halfSellPct
    : null
  return n === null ? '위 「절반매도」' : `위 「절반매도 ${n}%」`
}

/**
 * 「절반매도」 칸 아래에 적을 한 문단.
 *
 * @returns 할 말이 없으면 `null`(0픽셀).
 */
export function halfSoldNote(input: HalfSoldNoteInput): string | null {
  // ★`true` 그 값만 센다★ 멀쩡히 남아 있는 절반익절을 「이미 나갔다」 로 적으면
  //   고객은 더 나올 익절을 기다리지 않는다 — 그쪽으로는 틀리지 않는다(§178).
  if (input.halfSold !== true) return null

  const status = typeof input.status === 'string' ? input.status.trim() : ''
  if (!LIVE_HOLD_STATUS.has(status)) return null

  const cut = (input.cutLabel ?? '').trim() || HALF_SOLD_DEFAULT_CUT_LABEL

  // ★⟪앞으로 무엇으로 나가는가⟫ 는 단정할 수 있는 회에만 적는다(§178)★
  //   자동보유선이 켜진 전략에서 그 한 마디는 ⟪일어나지 않는 일⟫ 이다 —
  //   그 사실은 같은 화면의 `AutoHoldBadge` 가 제 글자로 말한다. 앞의 두 마디
  //   (이미 한 번 나갔다 · 그래서 보유수량이 줄어 있다)는 그 회에도 참이므로
  //   ★지우지 않는다★(지우면 「덜 사진 것이 아닙니다」 가 다시 0픽셀이 된다).
  const exitClause =
    input.autoHoldEnabled === true
      ? ''
      : `남은 보유는 앞으로 위 목표선·${cut}으로만 청산됩니다 — `

  return (
    `절반매도는 이번 회차에 이미 한 번 나갔습니다(${triggerRef(input.halfSellPct)}) — ` +
    '그래서 「보유수량」 이 그만큼 줄어 있습니다(덜 사진 것이 아닙니다). ' +
    exitClause +
    '절반매도는 이 회차에 다시 평가되지 않습니다.'
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
 * 조각 ᵈʳᵛ-ʰᶠˢˡᵈᵏᵗʸ — ★「진입」 이라고 적힌 수가 ⟪지금 남은 보유⟫ 인 화면들★
 *
 * 위 `halfSoldNote` 는 「절반매도 N%」 칸이 **그려져 있는** 전략 상세용이다.
 * 그런데 같은 `entry_fill_qty` 를 ★「진입」 이라는 이름으로★ 찍는 화면이 더 있고,
 * 그 화면들은 「절반매도」 자체를 한 글자도 안 그린다 ::
 *   ⑴ PC 매매화면 「전략」 목록 — 「진입 현황」 아래 「50 주 @ 10,000」
 *      (`StrategyRunList.tsx:813`) · `half_sold` grep ★0건★
 *   ⑵ PC 예약매매 패널 — 「진입 50 @ 10,000」(`ScheduledStrategyPanel.tsx:1886`)
 *   ⑶ 폰 카드 — `alpha-mobile/app/(tabs)/scheduled.tsx:1628`
 *
 * ★거짓말의 꼴이 상세와 다르다★ 상세에서는 ⟪앞으로 한 번 더 절반이 나간다⟫ 로
 * 읽혔고, 여기서는 ⟪진입 때 50주를 샀다⟫ 로 읽힌다 — 산 것은 100주였다. 가격은
 * 진입가 그대로인데 수량만 깎여 있으므로, 고객은 **체결 기록 자체가 틀렸다**고
 * 읽거나 ⟪증권사가 반만 사 줬다⟫ 고 읽는다.
 *
 * ★모르면 침묵한다(§178)★ `half_sold === true` 그 값일 때만 · 보유가 남은
 * 갈래(`LIVE_HOLD_STATUS`)에서만 · 그리고 ★화면에 실제로 수가 찍혀 있을 때만★
 * (`qty > 0`) 적는다. 수가 0인 회에는 화면도 수를 안 찍으므로 바로잡을 거짓말이 없다.
 */

export interface HalfSoldEntryQtyNoteInput {
  /** `s.half_sold`. 구버전 서버는 안 내려준다(`undefined`) — 그때는 침묵한다. */
  halfSold?: boolean | null
  /** `s.half_sell_pct`. 못 읽으면 숫자를 적지 않는다. */
  halfSellPct?: number | null
  /** `s.status`. 보유가 아직 남아 있는 갈래에만 할 이야기다. */
  status?: string | null
  /** 화면이 지금 찍고 있는 수 — `s.entry_fill_qty`. 0·못 읽음이면 0픽셀이다. */
  qty?: number | null
  /**
   * 그 수에 붙어 있는 칸 이름 — 「진입 현황」(목록)·「진입」(패널·폰 카드).
   * 안 주면 「위 수」 로 적는다. ★화면에 실제로 찍힌 글자만 넘긴다★
   */
  qtyLabel?: string | null
}

/**
 * 「진입 N주」 아래에 적을 한 줄 — 그 N 이 ⟪지금 남은 보유⟫ 라는 사실.
 *
 * @returns 할 말이 없으면 `null`(0픽셀).
 */
export function halfSoldEntryQtyNote(input: HalfSoldEntryQtyNoteInput): string | null {
  // ★`true` 그 값만 센다★ 멀쩡한 체결 기록에 「줄어 있습니다」 를 적으면 고객은
  //   제가 산 수를 의심한다 — 그쪽으로는 틀리지 않는다(§178).
  if (input.halfSold !== true) return null

  const status = typeof input.status === 'string' ? input.status.trim() : ''
  if (!LIVE_HOLD_STATUS.has(status)) return null

  // ★화면이 수를 안 찍는 회에는 바로잡을 것이 없다★
  const qty = typeof input.qty === 'number' && Number.isFinite(input.qty) ? input.qty : null
  if (qty === null || qty <= 0) return null

  const label = (input.qtyLabel ?? '').trim()
  const ref = label ? `「${label}」 의 수` : '위 수'

  const pct =
    typeof input.halfSellPct === 'number' &&
    Number.isFinite(input.halfSellPct) &&
    input.halfSellPct > 0
      ? `(${input.halfSellPct}%)`
      : ''

  return (
    `${ref}는 ⟪지금 남은 보유⟫ 입니다 — 절반매도${pct}가 이번 회차에 이미 한 번 나가 ` +
    '진입 때 체결된 수보다 줄어 있습니다(덜 사진 것이 아닙니다). ' +
    '가격은 진입 때 그대로입니다.'
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
 * 조각 ᵈʳᵛ-ʰˢᵖᶜᵗᵏⁱⁿᵈ — ★「절반매도 2%」 의 2% 가 ⟪수량⟫ 으로 읽힌다★
 *
 * 위 두 벌은 ⟪절반이 이미 나간 뒤⟫ 를 말한다. 그런데 ★나가기 전에★ 그 칸을 읽는
 * 고객에게는 아무도 ⟪그 수가 무엇인가⟫ 를 말하지 않았다.
 *
 * ★그 수는 수량이 아니다 — 엔진이 그렇게 쓴다★
 *   `scheduled_strategy_engine.py:4823` `if strategy.half_sell_pct and not
 *   strategy.half_sold and (strategy.entry_fill_price or 0) > 0:` ·
 *   `:4824` `profit_pct = (current_price / strategy.entry_fill_price - 1) * 100` ·
 *   `:4825` `if profit_pct >= strategy.half_sell_pct:` ⟹ ★평단 대비 수익률의 문턱★ 이다.
 *   파는 수량은 그 문을 지난 뒤 `_execute_half_sell` 의 `int(total / 2)` — ★언제나 절반★
 *   이고 고객이 고를 수 없다(조각 `ᵈʳᵛ-ʰˢᶠʳᵃᶜ` 가 그 어긋남을 등록 폼에서 말한다).
 *
 * ★그런데 화면은 수만 찍는다★ `StrategyPanel.tsx:1292` ::
 *   `{ label: '절반매도', value: `${selected.half_sell_pct}%` }` — 「2%」 한 토막이다.
 *   같은 격자의 형제 칸들은 ★전부 수량·횟수⟫ 다(「회차 3회」·「분할매도 2회」·
 *   「배수 ×2」) ⟹ 「절반매도 2%」 는 ⟪보유의 2% 를 판다⟫ 로 읽힌다.
 *   ★같은 저장소가 다른 화면에서는 제대로 적는다★
 *   `TemplateDetailModal.tsx:87` :: 「+2% 도달 시 절반 익절」.
 *   그리고 `half_sell_pct` 에 실리는 값은 ★목표선 원값★ 이라
 *   (`StrategyForm.tsx:650` `holdQtyNum < 100 ? Number(target) : null`)
 *   같은 격자의 「목표선 +2%」 와 ★같은 수가 두 칸에 찍힌다★ — 고객이 둘을 구별할
 *   단서가 0글자였다.
 *
 * ★모르면 침묵한다(§178)★ 수를 못 읽으면 0픽셀 · `half_sold === true` 면 0픽셀
 * (그 회에는 위 `halfSoldNote` 가 말한다 — 두 줄이 같이 서지 않는다) ·
 * 청산·만료·취소된 전략에도 0픽셀이다(앞으로 나갈 일이 없는 문을 설명하지 않는다).
 */

/**
 * 절반매도가 ★아직 나가지 않은★ 갈래 — 이 문이 앞으로 평가될 상태만 담는다.
 *
 * 엔진의 `ACTIVE_STATUSES`(`scheduled_strategy_engine.py:72` ::
 * `pending_entry`·`entered`·`entering`·`exiting`)에 ⟪멈춰 둔 보유⟫(`paused`)를
 * 더한 것이다 — 멈춘 전략도 다시 켜면 같은 문을 지난다.
 */
const PRE_HALF_SELL_STATUS = new Set([
  'pending_entry',
  'entering',
  'entered',
  'exiting',
  'paused',
])

export interface HalfSellTriggerNoteInput {
  /** `s.half_sell_pct`. 못 읽으면 0픽셀 — 지어낸 수를 적지 않는다. */
  halfSellPct?: number | null
  /** `s.half_sold`. `true` 면 위 `halfSoldNote` 의 차례다 — 여기는 0픽셀. */
  halfSold?: boolean | null
  /** `s.status`. 이 문이 앞으로 평가될 갈래에만 할 이야기다. */
  status?: string | null
  /**
   * `s.auto_hold_enabled`. `true` 면 엔진이 절반매도를 ★평가조차 하지 않는다★ —
   * 자동보유선 분기가 매 폴링 그 자리에서 `return` 하므로(엔진
   * `scheduled_strategy_engine.py:4820` 「자동보유선 관리 중 — 정규 매도 로직 스킵」)
   * 아래 ⑵ 절반매도 가지(`:4823`)에 ★한 번도 닿지 않는다★. 그 회에 이 줄을 적으면
   * 같은 화면의 `AutoHoldBadge`(「위 목표선(익절)·절반매도·트레일링은 돌지
   * 않습니다」)와 ★정면으로 어긋난다★ — 그래서 0픽셀이고, 그 사실은 그 배지가
   * 말한다(폰 카드의 `halfSellArmedNote` 와 같은 규약).
   */
  autoHoldEnabled?: boolean | null
  /** 화면에 실제로 찍힌 끄는 선의 이름 — 안 주면 이 화면의 기본값. */
  cutLabel?: string | null
}

/**
 * 「절반매도 N%」 칸 아래에 적을 한 줄 — 그 N 이 ⟪수량⟫ 이 아니라 ⟪문턱⟫ 이라는 사실.
 *
 * @returns 할 말이 없으면 `null`(0픽셀).
 */
export function halfSellTriggerNote(input: HalfSellTriggerNoteInput): string | null {
  // ★화면이 수를 안 찍는 회에는 설명할 수도 없다★ 칸이 「—」 로 서 있다.
  const pct =
    typeof input.halfSellPct === 'number' &&
    Number.isFinite(input.halfSellPct) &&
    input.halfSellPct > 0
      ? input.halfSellPct
      : null
  if (pct === null) return null

  // ★이미 나간 회는 위 줄이 말한다★ 두 줄이 같은 칸 아래 같이 서면 서로 어긋난다.
  if (input.halfSold === true) return null

  // ★엔진이 이 문을 아예 안 지나는 전략★ — 자동보유선이 매도를 전담하므로
  //   「평단보다 N% 오르면 절반이 나갑니다」 는 ⟪일어나지 않는 일⟫ 이다(§178).
  if (input.autoHoldEnabled === true) return null

  const status = typeof input.status === 'string' ? input.status.trim() : ''
  if (!PRE_HALF_SELL_STATUS.has(status)) return null

  const cut = (input.cutLabel ?? '').trim() || HALF_SOLD_DEFAULT_CUT_LABEL

  return (
    `위 「절반매도 ${pct}%」 의 ${pct}% 는 ⟪파는 수량⟫ 이 아니라 ⟪나가는 자리⟫ 입니다 — ` +
    `평단보다 ${pct}% 오르면 그때 보유의 절반이 나갑니다(수량은 언제나 절반이고 고를 수 없습니다). ` +
    `한 회차에 한 번만 나가고, 남은 절반은 위 목표선·${cut}으로 청산됩니다.`
  )
}
