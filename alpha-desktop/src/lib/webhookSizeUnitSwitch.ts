/**
 * webhookSizeUnitSwitch — PC 「새 웹훅 만들기」에서 고객이 ‹단위› 셀렉트를 **직접**
 * 바꿨을 때 ‹1회 투입 사이즈› 에 적어 둔 숫자를 어떻게 할 것인가 (순수 · PC).
 *
 * ★고객이 겪던 것 (2026-10-03 · 소스로 셌다 · 추측 0건)★
 *   ‹단위› 셀렉트의 배선은 ★한 줄★ 이었다 — `WebhookPanel.tsx:700` ::
 *     `onChange={(e) => setSizeType(e.target.value as …)}`
 *   ‹1회 투입 사이즈› 에 적어 둔 숫자는 ★한 글자도 손대지 않는다★. 그런데 한
 *   자산군이 고를 수 있는 단위는 늘 ★금액 ↔ 잔고 %★ 두 쪽이다
 *   (`webhookSizeOptions` — `stock`·`crypto` 는 `['krw','percent_balance']`,
 *    그 밖은 `['usdt','percent_balance']`) — 즉 이 셀렉트를 움직이는 회는
 *   ★언제나 숫자의 뜻이 바뀌는 회★ 다 ::
 *     · 「원 500000」 을 적어 둔 뒤 ‹잔고 %› 로 바꾸면 ★「잔고의 500,000%」★ 가 된다.
 *     · 「잔고 20%」 를 적어 둔 뒤 ‹원 (KRW)› 으로 바꾸면 ★「20원」★ 이 된다.
 *
 * ★막는 그물이 0개다 — 셌다★
 *   ⑴ 화면 `validate` 는 `Number(sizeValue) > 0` 하나만 본다(`WebhookPanel.tsx:313`).
 *   ⑵ placeholder(`webhookSizeHint`)는 ★칸이 빈 회에만★ 보이므로 이미 타자한 숫자
 *      위에서는 한 글자도 안 뜬다.
 *   ⑶ 서버도 안 본다 — `webhooks.py` 의 검사는 사이즈 > 0 · 진입가 > 0 ·
 *      자산군 정합 셋뿐이고 `entry_size_value` 의 ★상한은 0건★ 이다
 *      (`ScheduledStrategyCreate.entry_size_value: float` — `le=` 없음).
 *   ⑷ 그래서 발화 때 비로소 드러난다 — 엔진이
 *      `qty = (avail * (size_value / 100.0)) / price`
 *      (`scheduled_strategy_engine.py:1806`) 로 ★잔고의 5,000배★ 짜리 수량을 짓는다.
 *      거꾸로 「20원」 은 `20 / 70000` → 주식류는 `int()` 라 ★수량 0★ 이 되어
 *      영영 진입하지 않는다.
 *
 * ★형제 경로는 이미 말한다 — 이 셀렉트만 뒤에 남아 있었다★
 *   ‹연결 인스턴스› 를 바꾸는 길은 같은 칸을 비우고 ↺ 한 줄로 말한다
 *   (`webhookAssetSwitchPlan` · 조각 ᵈʳᵛ-ʷʰᵏᵃᶜˢʷ·ᵈʳᵛ-ʷʰᵏˢᶻᵏᵉᵖ). 고객이 ★같은 단위를
 *   같은 셀렉트에서 손으로 바꾸는 회★ 에는 그 한 벌이 불리지 않았다.
 *
 * ★새 표를 짓지 않았다★ 「뜻이 달라졌나」 는 단위 글자를 아는 한 벌
 *   (`webhookSizeUnitLabel`)에 되묻는다 — 자산군까지 보는 그 함수가 해외주식의
 *   금액을 `USD($)` 로, 국내주식을 `원 (KRW)` 로 돌려준다. 칸 이름도 형제 한 벌
 *   (`WEBHOOK_SWITCH_FIELD_LABEL.sizeValue`)을 그대로 쓴다 — 두 벌로 두면 같은
 *   칸을 두 이름으로 부르게 된다.
 *
 * ★없는 문제를 만들지 않는다(§178)★ ⑴ 같은 값을 다시 고른 회 ⑵ 칸이 빈 회
 *   ⑶ 두 단위의 글자가 같은 회 — 셋 다 ★아무것도 안 비우고 아무 말도 하지 않는다★.
 */
import { WEBHOOK_SWITCH_FIELD_LABEL } from './webhookAssetSwitch'
import { webhookSizeUnitLabel, type WebhookSizeType } from './webhookSizeUnit'

export interface WebhookSizeUnitSwitchPlan {
  /** ‹1회 투입 사이즈› 숫자를 비울 것인가. */
  clearSizeValue: boolean
  /** 왜 비웠는지 — ★비우지 않는 회는 `null`★ (아무 일도 안 했는데 말하지 않는다). */
  notice: string | null
}

/** ★아무것도 안 하는 회★ — 같은 객체를 돌려줘 상태가 헛되이 바뀌지 않는다(저사양 PC). */
const NOTHING: WebhookSizeUnitSwitchPlan = { clearSizeValue: false, notice: null }

/**
 * 「왜 비었나」 한 줄 — ↺ 줄에 그대로 선다.
 *
 * ★계좌를 바꾼 회의 문장과 갈라 쓴다★ 그쪽은 「계좌를 바꿨습니다 — 자산군 … → …」
 * 로 시작한다(`assetSwitchNotice`). 고객이 움직인 것이 ★단위 셀렉트★ 인 회에
 * 「계좌를 바꿨습니다」 라고 적으면 자기가 하지 않은 일을 읽는다.
 *
 * ★`fieldLabel` 은 **부르는 화면이 제 입으로 쓰는 칸 이름**이다★ 웹훅 폼의 그 칸은
 * 「1회 투입 사이즈」(기본값) 지만 PC 예약매매 폼은 같은 칸을 ★「사이즈」★ 라고
 * 부른다(`SCHEDULED_SWITCH_FIELD_LABEL.entrySize` — 그 폼의 거절 문구·placeholder
 * 글자다). 한 벌이 두 화면에 쓰이므로 ★문장은 하나로 두고 칸 이름만 받는다★ —
 * 문장을 두 벌로 두면 같은 사건을 두 가지 말로 설명하게 된다
 * (`assetSwitchNotice` 가 이미 같은 이유로 두 폼에 공유된다).
 */
export function sizeUnitSwitchNotice(
  fromLabel: string,
  toLabel: string,
  fieldLabel: string = WEBHOOK_SWITCH_FIELD_LABEL.sizeValue,
): string {
  return (
    `단위를 바꿨습니다 — ${fromLabel} → ${toLabel}. `
    + `같은 숫자가 서로 다른 것을 셉니다 — `
    + `${fieldLabel} 칸을 비웠습니다. 다시 입력해 주세요.`
  )
}

/**
 * ‹단위› 를 `from` → `to` 로 바꿀 때 무엇을 비우고 무엇을 말할 것인가.
 *
 * `assetClass` 는 ★단위 글자가 자산군을 타기 때문에★ 받는다 — 해외주식 계좌의
 * `usdt` 는 「USD($)」 이고 그 밖은 「USDT」 다(`webhookSizeUnitLabel`).
 */
export function webhookSizeUnitSwitchPlan(
  from: WebhookSizeType,
  to: WebhookSizeType,
  assetClass: string | null | undefined,
  sizeValue: string,
): WebhookSizeUnitSwitchPlan {
  if (from === to) return NOTHING
  // 빈 칸은 비울 것이 없다 — placeholder 가 새 단위의 예시를 이미 보여 준다.
  if ((sizeValue ?? '').trim() === '') return NOTHING
  const fromLabel = webhookSizeUnitLabel(from, assetClass)
  const toLabel = webhookSizeUnitLabel(to, assetClass)
  // 글자가 같으면 숫자의 뜻도 같다 — 고객이 적은 값을 «추측» 으로 지우지 않는다.
  if (fromLabel === toLabel) return NOTHING
  return { clearSizeValue: true, notice: sizeUnitSwitchNotice(fromLabel, toLabel) }
}
