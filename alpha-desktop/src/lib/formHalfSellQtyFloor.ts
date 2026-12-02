/**
 * PC 「➕ 새 전략 등록」 — **절반익절을 켠 채 ‹1회 투입금› 1계약으로 등록하면 절반매도는
 * 영영 나가지 않는다**. 그 한 가지를 [등록] 누르기 전에 같은 화면에서 말한다 (2026-10-09)
 *
 * ★★§178 — 아래는 전부 소스다(추측 0건 · 이 회차가 세었다)★★
 *  ⑴ ★이 폼의 ‹1회 투입금› 이 ⟪계약 수⟫ 가 되는 계좌가 있다★
 *    `entry_size_type: sizeTypeFor(assetClass)`(`StrategyForm.tsx:985`)
 *    → `sizeTypeForAsset`(`marketplaceSizePrefill.ts:31`) 이 `kr_futures`·`kr_options`
 *    에 **`'shares'`** 를 준다 · 칸 옆 단위는 `dcaSizeUnit('shares', …)` → **「계약」**.
 *  ⑵ ★그 칸은 ⟪고객이 한 글자도 안 쳐도⟫ `1` 이다★
 *    `strategyFormSizeValue`(`marketplaceSizePrefill.ts:66`) `case 'shares': return '1'`
 *    ⟹ 국내 선물·옵션 계좌로 폼을 열면 **1계약**이 미리 차 있다.
 *  ⑶ ★‹수량› 단위의 주문 수량은 칸의 값 그대로다★ `qty = size_value`
 *    (`app/engine/scheduled_strategy_engine.py:1805`) · 주식류·국내 파생은 그 뒤
 *    `int(qty)` 로 내려간다(`_STOCK_LIKE` · `:1828`) ⟹ 진입 수량은 **정확히 1**이다
 *    (1 미만은 앞문 `scheduledEntrySizeError` 가 이미 막는다 — 두 말을 겹치지 않는다).
 *  ⑷ ★절반매도가 파는 수량은 언제나 보유의 절반이고 주식류는 정수로 내려간다★
 *    `sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2`(`:3244`)
 *    ⟹ 보유 1계약이면 `int(0.5) === 0` 이다.
 *  ⑸ ★수량이 0 이면 엔진은 주문을 한 건도 내지 않고 점검 문장만 남긴다★ (`:3246`~)
 *    `half_sold` 는 False 로 남아 **다음 사이클에 똑같이 조용히 멈춘다**(`:3252` 주석).
 *  ⑹ ★그래도 익절·손절은 돈다★ 호출부가 이 갈래 하나만 아래로 통과시킨다
 *    (`_half_sell_qty_zero`) ⟹ 「등록이 깨진다」고 적으면 거짓이다.
 *
 * ★폰에 먼저 선 글자다 — 꼴을 그대로 옮긴다★ `alpha-mobile/src/lib/halfSellQtyFloor.ts`
 *   (조각 `ᵈʳᵛ-ʰˢᵖʰⁿᑫᵗʏᶠˡʳ` · `f79722bd0`) 가 폰 등록폼에 같은 말을 세워 두었다. 그 조각이
 *   ⟪PC 에 같은 결함이 있는가⟫ 를 ★세기 전엔 건드리지 말 것★ 으로 남겼고, 이 회차가
 *   위 ⑴~⑹ 으로 세어 **있다**를 확인했다. ★글자는 공유할 수 없다★ — 폰은 토글 하나로
 *   절반익절을 켜고(`halfSellEnabled`) PC 는 「보유수량 < 100」 으로 켜며 단위도
 *   폰은 넷(주·계약·개)인데 PC 의 `'shares'` 는 국내 파생뿐이라 **계약 하나**다.
 *   그래서 `scripts/check_qty_text_parity.py` 의 쌍에 넣지 않는다(넣으면 거짓 대조다).
 *
 * ★막지 않는다★ 서버가 거절하는 값이 아니다 — 1계약 전략은 정상 등록되고 돈다 ·
 *   값을 몰래 고쳐 보내지도 않는다(§178). ⟪적어 둔 대로 돌지 않는 한 칸⟫ 만 말한다.
 *
 * ★보유가 늘 수 있는 회는 침묵한다★ 엔진이 ⑸ 에서 「수량이 늘기 전까지」 라고 적은
 *   그대로다 — 차수 물타기는 보유를 **늘린다**(`:3185` `prev_qty + qty`). 그 회에는
 *   2계약이 되어 절반매도가 나갈 수 있으므로 「영영 안 나간다」고 적을 수 없다.
 *   판정은 이 폼이 ⟪실리는 차수⟫ 를 세는 식 그대로 받는다(`StrategyForm.tsx:830`
 *   `effectiveTiers > 1 && (Number(dgap) || 0) > 0`) — 하락폭이 0 이면 엔진이 2차를
 *   평가조차 하지 않으므로(`:2097`) 회차만 보고 침묵하면 할 말을 놓친다.
 *   분할매수도 같이 침묵한다(폰 짝과 같은 규율 — 지어내지 않는다).
 *
 * ★절반익절이 실리지 않는 회는 애초에 할 말이 0줄이다★ 보유수량 100%·자동보유선·
 *   목표선이 비었거나 서버 범위(0.1~100) 밖 ⟹ 판정을 다시 적지 않고 형제 한 벌
 *   `envSentHalfSellPct` 에 묻는다(그 한 벌이 폼의 `half_sell_pct` 와 같은 셈이다).
 */
import { dcaSizeUnit } from './dcaPreviewText'
import type { DcaSizeType } from './dcaPreviewText'
import { envSentHalfSellPct } from './envHalfSellEntry'

/** 엔진이 수량을 정수로 내리는 자산군 — 백엔드 `_STOCK_LIKE` 와 ★같은 넷★ 이다. */
const STOCK_LIKE_ASSET_CLASSES = new Set(['stock', 'us_stock', 'kr_futures', 'kr_options'])

/** 절반매도가 1{단위} 이상을 팔 수 있는 최소 보유 — `int(total / 2) >= 1` 의 경계다. */
export const FORM_HALF_SELL_MIN_HOLD_QTY = 2

export interface FormHalfSellQtyFloorInput {
  /** 「목표선 › 보유수량」 셀렉트(`'100'|'75'|'50'|'25'`). 100 이면 절반익절이 안 실린다. */
  holdQty?: number | string | null | undefined
  /** 「보유선」 — `'자동보유선'` 이면 백엔드 자동보유선이 절반매도를 대신한다. */
  holdLineMode?: string | null | undefined
  /** 이 등록이 **실제로 싣는** 목표선 %(`Number(target)`) — 절반매도 트리거다. */
  takeProfitPctSent: number
  /** 계좌가 정하는 투입 단위(`sizeTypeFor(assetClass)`). ‹수량›(`shares`) 일 때만 센다. */
  sizeType: DcaSizeType | string | null | undefined
  /** ‹1회 투입금› 칸에 적힌 글자 그대로(`pdAmt`). */
  sizeValue: number | string | null | undefined
  /** 인스턴스 자산군 — 정수 내림 여부와 단위 글자(「계약」)를 고른다. */
  assetClass?: string | null
  /** 차수 물타기가 **실제로 도는가**(`effectiveTiers > 1 && dcaDropPct > 0`). */
  dcaAdds?: boolean
  /** 분할매수가 켜져 있는가(`formSentSplitCount(bcnt) > 1`). */
  splitAdds?: boolean
}

/** 폼 문자열 → 숫자. 앞문(`scheduledEntrySizeError`)이 이미 막는 값은 여기서 침묵한다. */
function asNumber(v: number | string | null | undefined): number {
  if (typeof v === 'number') return v
  if (v === null || v === undefined) return NaN
  const t = String(v).trim()
  if (t === '') return NaN
  return Number(t)
}

/** 「0계약으로」·「0주로」 — 받침을 보고 조사를 고른다(서버·앞문 짝과 같은 셈이다). */
function josa(unit: string): string {
  const code = unit.charCodeAt(unit.length - 1)
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 ? '으로' : '로'
}

/**
 * 절반익절을 켠 채 ★절반매도가 영영 0{단위} 가 되는 투입금★ 으로 등록하려는가.
 *
 * @returns 그 한 가지일 때만 한 줄, 그 밖에는 **빈 배열**(0픽셀 — 어제와 같은 화면)
 */
export function formHalfSellQtyFloorNotes(input: FormHalfSellQtyFloorInput): string[] {
  // 절반익절이 실리지 않으면 「절반매도가 안 나간다」가 애초에 할 말이 아니다.
  if (envSentHalfSellPct({ holdQty: input.holdQty, holdLineMode: input.holdLineMode }, input.takeProfitPctSent) == null) return []
  // 보유가 늘 수 있는 회 — 「영영」 이라고 적을 수 없다(§178).
  if (input.dcaAdds || input.splitAdds) return []
  // ‹수량› 단위가 아니면 진입 수량은 체결가에 달려 있어 등록 자리에서 셀 수 없다.
  if (input.sizeType !== 'shares') return []
  const ac = String(input.assetClass ?? '').toLowerCase()
  if (!STOCK_LIKE_ASSET_CLASSES.has(ac)) return []

  const v = asNumber(input.sizeValue)
  if (!Number.isFinite(v)) return []      // 앞문이 막는 값 — 두 말을 겹치지 않는다
  const qty = Math.floor(v)
  if (qty < 1) return []                  // 앞문이 막는다(진입 자체가 0{단위})
  if (qty >= FORM_HALF_SELL_MIN_HOLD_QTY) return []

  const unit = dcaSizeUnit('shares', input.assetClass)
  const min = FORM_HALF_SELL_MIN_HOLD_QTY
  return [
    `**1회 투입금 ${qty}${unit}**으로 진입하면 **절반매도는 한 번도 나가지 않습니다** — ` +
      `${qty}${unit}의 절반은 0${unit}${josa(unit)} 내려갑니다. ` +
      `등록은 되고 익절·손절은 계속 감시하지만, 절반매도는 보유가 ${min}${unit} 이상으로 ` +
      `늘기 전까지 보류됩니다. 투입금을 **${min}${unit} 이상**으로 올리거나 ` +
      `**보유수량을 100%** 로 두세요.`,
  ]
}
