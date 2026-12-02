/**
 * webhookAssetSwitch — PC 「새 웹훅 만들기」에서 **연결 계좌를 바꿨을 때** 이미 타자해 둔
 * 값 중 «뜻이 달라진 칸» 을 가려내고, 왜 비웠는지 한 줄로 말한다 (순수 · PC).
 *
 * ★고객이 겪던 것 (2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   `WebhookPanel.tsx:132 changeInstance` 는 계좌를 바꿀 때 ‹단위› 셀렉트만 되돌렸다 ::
 *     `setInstId(id); setSizeType(sizeOptionsFor(nextAc)[0])`
 *   ‹종목 코드›·‹종목명›·‹진입 가격›·‹1회 투입 사이즈› **네 칸의 숫자·글자는 그대로
 *   남았다.** 그래서 국내주식 계좌로 「005930 / 70000 / 500000」 을 적어 둔 뒤 계좌를
 *   해외주식으로 바꾸면, 화면의 라벨만 「진입 가격 (USD $)」·「사이즈 (USD $)」 로
 *   바뀌고 ★값은 원화 숫자 그대로★ 남아 그대로 등록됐다.
 *
 * ★placeholder 네 벌로는 못 막는다★ 앞 네 회차가 자산군별 예시를 세웠지만
 *   (`webhookSymbolHint` `2024432bb` · `webhookPriceHint` `779fb0330` ·
 *    `webhookSizeHint` `7e6853c3e` · `webhookSymbolNameHint` `eaa6642ce`)
 *   placeholder 는 **칸이 비었을 때만 보인다**. 고객이 이미 타자한 값 위에서는
 *   한 글자도 안 뜬다 — 바로 이 경로가 그 그물을 통째로 지나간다.
 *
 * ★서버도 안 막는다 — 세었다★ `app/api/routes/webhooks.py` 의 검사는 셋뿐이다 ::
 *   `:138` 사이즈 > 0 · `:140` 진입 가격 > 0 · `:169` 전략 자산군 == 인스턴스 자산군.
 *   그런데 이 화면은 `asset_class` 를 **고른 계좌에서 그대로 뽑아** 보내므로(`:152`)
 *   셋째 가드는 이 경로에서 ★영원히 안 터진다★. 종목 코드의 형식·가격의 통화·사이즈의
 *   단위를 자산군과 맞춰 보는 검사는 **0건**이다. 즉 「005930 / $70000 / $500000 짜리
 *   해외주식 웹훅」이 조용히 등록되고, 틀렸다는 것은 ★발화 때★ 비로소 드러난다 ::
 *   「지정가 이하 도달」 + 70000 은 AAPL($200)이 언제나 그 아래라 **발화 즉시 진입**하고,
 *   사이즈 500000 은 $500,000(≈7억원) 어치를 집으려 든다.
 *
 * ★형제 경로에 같은 꼴의 답이 이미 있다★ 예약매매의 `scheduledVenueFormValue` 가
 *   그 머리주석에 적어 둔 까닭이 바로 이것이다 — 「계좌를 바꾸면 그 칸은 사라지는데
 *   state 는 남는다 — 그대로 보내면 화면에 없는 값이 등록된다」. 그 한 벌이 셀렉트
 *   한 칸에 한 일을, 이 한 벌이 네 칸에 한다.
 *
 * ★새 표를 짓지 않았다 — 앞 네 회차의 한 벌에 되묻는다★ 어느 칸이 «뜻이 달라졌나» 는
 *   그 칸의 단위·형식을 아는 네 함수가 이미 안다. 그래서 자산군 쌍마다 뭘 비울지
 *   적은 표를 새로 만들지 않고, ★같은 함수가 두 자산군에 서로 다른 글자를 돌려주는지★
 *   를 본다. 그 덕에 뜻이 같은 쌍은 **아무것도 안 비운다** — 예: `spot` ↔ `futures` 는
 *   네 칸의 단위·형식이 전부 같아(둘 다 `BTC/USDT`·USDT) 고객이 적어 둔 값이 남는다.
 *
 * ★모르는 자산군에서는 아무것도 안 비운다(§178)★ 고객이 타자한 값을 «추측» 으로
 *   지우지 않는다. 자산군을 못 읽은 회(`null`·빈 값)·표에 없는 새 값은 네 함수가
 *   국내주식 쪽으로 떨어지므로 글자가 같아져 비울 것이 0개가 된다.
 *
 * ★★«단위» 셀렉트를 말없이 되돌리지 않는다 (조각 ᵈʳᵛ-ʷʰᵏˢᶻᵏᵉᵖ)★★
 *   `changeInstance` 는 계좌를 바꿀 때마다 ★무조건★ `setSizeType(sizeOptionsFor(nextAc)[0])`
 *   를 불렀다 — 새 자산군이 ★고객이 고른 그 단위를 그대로 고를 수 있는 회에도★ 다.
 *   `percent_balance`(잔고 %)는 ★국내 선물·옵션을 뺀 자산군 전부★ 가 고를 수 있으므로
 *   (`webhookSizeOptions`) 그 회가 평범하게 난다 ::
 *     · ★같은 자산군 계좌끼리 바꾸는 회★ — 이 함수는 `a === b` 에서 ★아무 말도 하지
 *       않는다★. 그런데 셀렉트는 `krw`(원) 로 돌아가고 ★적어 둔 숫자는 그대로 남았다★.
 *       「잔고의 20%」 로 적은 20 이 ★「20원」★ 이 되고, 그 값이 그대로
 *       `entry_size_type: sizeType` 으로 서버에 간다(`WebhookPanel:342`) —
 *       `validate` 는 `Number(sizeValue) > 0` 하나만 보므로 ★막히지 않는다★.
 *     · ★뜻이 안 바뀐 쌍을 «바뀌었다»고 말하던 회★ — 아래 `sizeUnitOf` 가 단위를
 *       ★기본값(`options[0]`) 으로만★ 재서, 잔고 % 로 적어 둔 20 을 국내주식 →
 *       해외주식 회에 「금액 단위가 다릅니다」 라며 ★비웠다★. 20% 는 두 자산군에서
 *       ★같은 20%★ 다.
 *   ⇒ 그래서 ⑴ ★새 자산군이 그 단위를 고를 수 있으면 고객이 고른 것을 그대로 둔다★
 *      ⑵ 사이즈 숫자를 비울지는 ★기본 단위★ 가 아니라 ★실제로 설 단위★ 로 잰다.
 *   ★단위를 못 들고 가는 회는 종전 그대로다★ 국내주식(원) → 해외주식 처럼 그 단위가
 *   새 자산군에 없으면 기본값으로 돌아가고, 적어 둔 숫자가 있으면 비우며 ★말한다★.
 */
import { assetClassLabelOrNull } from './assetClassLabel'
import { webhookPriceHint } from './webhookPriceHint'
import { webhookSizeOptions, webhookSizeUnitLabel, type WebhookSizeType } from './webhookSizeUnit'
import { webhookSymbolHint } from './webhookSymbolHint'
import { webhookSymbolNameHint } from './webhookSymbolNameHint'

/** 계좌를 바꾸는 순간 고객이 이미 타자해 둔 네 칸의 값. */
export interface WebhookTypedValues {
  symbol: string
  symbolName: string
  entryValue: string
  sizeValue: string
  /**
   * 고객이 ★골라 둔★ ‹단위› 셀렉트 값 (조각 ᵈʳᵛ-ʷʰᵏˢᶻᵏᵉᵖ · 머리주석).
   * ★안 넘기는 회는 종전 그대로다★ — 기본 단위(`webhookSizeOptions(to)[0]`)로 떨어지고
   * 사이즈 판정도 기본 단위끼리 비교한다(예약매매 폼은 사이즈를 따로 보므로 안 넘긴다).
   */
  sizeType?: WebhookSizeType
}

export interface WebhookAssetSwitchPlan {
  clearSymbol: boolean
  clearSymbolName: boolean
  clearEntryValue: boolean
  clearSizeValue: boolean
  /**
   * 계좌를 바꾼 뒤 ‹단위› 셀렉트가 서야 할 값 (조각 ᵈʳᵛ-ʷʰᵏˢᶻᵏᵉᵖ).
   * ★새 자산군이 고객이 고른 단위를 그대로 고를 수 있으면 그 값이다★ — 아니면 기본값.
   */
  sizeType: WebhookSizeType
  /** 왜 비웠는지 — ★비운 칸이 0개면 `null`★ (아무 일도 안 했는데 말하지 않는다). */
  notice: string | null
}

/** 안내문에 적을 칸 이름 — 화면 라벨 그대로다(`WebhookPanel.tsx:393·398·418·427`). */
export const WEBHOOK_SWITCH_FIELD_LABEL = {
  symbol: '종목 코드',
  symbolName: '종목명',
  entryValue: '진입 가격',
  sizeValue: '1회 투입 사이즈',
} as const

/** ★한 칸도 안 비우는 회★ — 그래도 ‹단위› 는 돌려줘야 한다(셀렉트가 그 값으로 선다). */
const nothingBut = (sizeType: WebhookSizeType): WebhookAssetSwitchPlan => ({
  clearSymbol: false,
  clearSymbolName: false,
  clearEntryValue: false,
  clearSizeValue: false,
  sizeType,
  notice: null,
})

/**
 * 계좌를 바꾼 뒤 ‹단위› 셀렉트가 설 값 (조각 ᵈʳᵛ-ʷʰᵏˢᶻᵏᵉᵖ · 머리주석).
 * ★새 자산군이 그 단위를 고를 수 있으면 고객이 고른 것을 그대로 둔다★ — 없으면 기본값.
 */
export function webhookAssetSwitchSizeType(
  current: WebhookSizeType | undefined,
  to: string | null | undefined,
): WebhookSizeType {
  const opts = webhookSizeOptions(to)
  return current && opts.includes(current) ? current : opts[0]
}

/** ‹1회 투입 사이즈› 숫자가 그 자산군에서 **무엇을 세는지** — ★실제로 설 단위★ 로 잰다. */
function sizeUnitOf(sizeType: WebhookSizeType, assetClass: string): string {
  return webhookSizeUnitLabel(sizeType, assetClass)
}

/**
 * 계좌(자산군)를 `from` → `to` 로 바꿀 때 무엇을 비우고 무엇을 말할 것인가.
 *
 * 같은 자산군 계좌끼리 바꾸는 회(국내주식 → 다른 국내주식 계좌)에는 ★한 칸도
 * 비우지 않는다★ — 고객이 적어 둔 종목·가격·사이즈가 그대로 유효하다.
 */
export function webhookAssetSwitchPlan(
  from: string | null | undefined,
  to: string | null | undefined,
  typed: WebhookTypedValues,
): WebhookAssetSwitchPlan {
  const a = (from ?? '').trim().toLowerCase()
  const b = (to ?? '').trim().toLowerCase()
  /* ★셀렉트 값은 «아무것도 안 비우는 회» 에도 정해야 한다★ 종전엔 패널이 이 함수와
     무관하게 `sizeOptionsFor(nextAc)[0]` 로 되돌렸고, 그래서 ★같은 자산군 계좌끼리
     바꾸는 회★ 에 잔고 % 가 말없이 원(KRW) 이 됐다(머리주석 · ᵈʳᵛ-ʷʰᵏˢᶻᵏᵉᵖ). */
  const nextSizeType = webhookAssetSwitchSizeType(typed.sizeType, to)
  if (!a || !b || a === b) return nothingBut(nextSizeType)

  // ★이름을 아는 자산군끼리만 비운다(§178)★ 표에 없는 값에서는 고객이 타자한 것을
  //   «추측» 으로 날리지 않는다. 형제 셋(`webhookSymbolHint`·`…NameHint`·`…PriceHint`)은
  //   모르는 값을 국내주식 쪽으로 떨어뜨리는데 `webhookSizeOptions` 는 `usdt` 쪽으로
  //   떨어뜨린다(백엔드 가드와 맞춘 종전 동작이다) — 그 어긋남만으로 사이즈 칸이
  //   비워지는 일이 없게 여기서 먼저 막는다.
  const fromName = assetClassLabelOrNull(a)
  const toName = assetClassLabelOrNull(b)
  if (!fromName || !toName) return nothingBut(nextSizeType)

  const filled = (v: string) => (v ?? '').trim() !== ''
  const plan = {
    clearSymbol: filled(typed.symbol) && webhookSymbolHint(a) !== webhookSymbolHint(b),
    clearSymbolName: filled(typed.symbolName) && webhookSymbolNameHint(a) !== webhookSymbolNameHint(b),
    clearEntryValue: filled(typed.entryValue) && webhookPriceHint(a) !== webhookPriceHint(b),
    /* ★기본 단위가 아니라 «실제로 설 단위» 로 잰다★ 잔고 % 로 적어 둔 20 은
       국내주식·해외주식 양쪽에서 ★같은 20%★ 다 — 종전엔 기본값끼리(원 vs USD($))
       비교해 그 20 을 「금액 단위가 다릅니다」 라며 비웠다(ᵈʳᵛ-ʷʰᵏˢᶻᵏᵉᵖ). */
    clearSizeValue: filled(typed.sizeValue)
      && sizeUnitOf(typed.sizeType ?? webhookSizeOptions(a)[0], a) !== sizeUnitOf(nextSizeType, b),
  }

  // 화면에 선 순서 그대로 적는다.
  const fields: string[] = []
  if (plan.clearSymbol) fields.push(WEBHOOK_SWITCH_FIELD_LABEL.symbol)
  if (plan.clearSymbolName) fields.push(WEBHOOK_SWITCH_FIELD_LABEL.symbolName)
  if (plan.clearEntryValue) fields.push(WEBHOOK_SWITCH_FIELD_LABEL.entryValue)
  if (plan.clearSizeValue) fields.push(WEBHOOK_SWITCH_FIELD_LABEL.sizeValue)
  if (fields.length === 0) return nothingBut(nextSizeType)

  return { ...plan, sizeType: nextSizeType, notice: assetSwitchNotice(fromName, toName, fields) }
}

/**
 * 「왜 비었나」 한 줄 — ★웹훅 폼과 예약매매 폼이 **같은 문장**으로 말한다★
 * (`lib/scheduledAssetSwitch` 가 같은 함수를 부른다). 두 벌로 두면 같은 사건을
 * 두 가지 말로 설명하게 된다.
 *
 * ★사유 구절에 칸 이름을 넣지 않는다★ 「종목 코드 형식」 이라고 적으면 ‹종목 코드›
 * 를 비우지 않은 회에도 그 글자가 서서, 고객이 «그 칸도 비워졌나» 로 읽는다.
 * 비운 칸 이름이 적히는 자리는 `fields` **한 곳뿐**이다.
 */
export function assetSwitchNotice(fromName: string, toName: string, fields: string[]): string {
  return (
    `계좌를 바꿨습니다 — 자산군 ${fromName} → ${toName}. `
    + `자산군마다 코드 형식과 금액 단위가 다릅니다 — `
    + `${fields.join('·')} 칸을 비웠습니다. 다시 입력해 주세요.`
  )
}
