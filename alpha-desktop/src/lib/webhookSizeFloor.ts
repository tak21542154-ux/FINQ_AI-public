/**
 * webhookSizeFloor — PC 「웹훅 만들기」 ‹1회 투입 사이즈› 가 **서버가 거절할 값**인지
 * 누르기 전에 센다 (순수)
 *
 * ★고객이 겪던 것(2026-10-13 · 소스로 셌다 · 추측 0건)★
 *   이 폼의 사이즈 문은 `WebhookPanel.validate()` 의 ★한 줄★ 이었다 ::
 *     `if (!(Number(sizeValue) > 0)) return '1회 투입(진입 사이즈)은 0보다 커야 합니다.'`
 *   그 뒤로 ★그물이 0개★ 다. 그런데 서버는 같은 등록을 ★422 로 거절★ 한다
 *   (`api/routes/webhooks.py:_check_config_semantics`) ::
 *     ⑴ `scheduled_shares_below_one_reason` — 주식류·국내 파생의 ‹수량› 1 미만
 *     ⑵ `scheduled_amount_zero_qty_reason` — ‹가격이상› × 금액 사이즈 < 진입 가격
 *   ⑴ 은 국내 선물·옵션 웹훅에서 바로 닿는다 — 그 계좌가 고를 수 있는 단위는
 *   `['shares']` ★하나★ 이고(`webhookSizeOptions`) 칸의 예시는 「예: 1」 이다.
 *   ⑵ 는 국내주식·해외주식 웹훅에서 닿는다(금액으로 넣는 길이 그 하나다).
 *   ⟹ 고객은 ‹종목·진입·사이즈·익절·손절·동의› 를 다 적고 [웹훅 생성] 을 누른 뒤에야
 *   「등록 실패: …」 를 읽었다. ★형제 폼들은 이미 누르기 전에 말한다★
 *   (`ScheduledStrategyPanel.onSubmit`·`StrategyForm` — 조각 `ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ`).
 *
 * ★판정도 문장도 새로 짜지 않는다★ 둘 다 PC 에 이미 있는 한 벌
 * (`scheduledEntry.scheduledEntrySizeError`·`scheduledEntryAmountZeroQtyError`)에
 * 되묻는다 — `scripts/check_qty_text_parity.py` 가 서버 짝과 같은 글자로 묶어 둔
 * 그 함수들이다. 단위 글자도 예약매매 등록 폼이 넘기는 그 한 벌
 * (`scheduledSizeUnitLabel`)을 그대로 쓴다 ⇒ 두 화면이 같은 값을 같은 말로 막는다.
 *
 * ★같은 회에 두 마디를 하지 않는다★ 빈칸·글자·0 이하는 폼의 형제 줄이 이미 제
 * 문장으로 막으므로 여기서는 ★침묵★ 한다(아직 타이핑 중인 칸에 상자를 세우지 않는다).
 *
 * ★분할매수는 이 폼에 칸이 0개다★ `WebhookStrategyConfig` 에 `split_buy_count` 가
 * 없고 폼도 안 보낸다 — 그래서 횟수를 ★넘기지 않는다★(두 함수가 1 회로 본다).
 */
import {
  scheduledEntryAmountZeroQtyError,
  scheduledEntrySizeError,
} from './scheduledEntry'
import { scheduledSizeUnitLabel, type ScheduledSizeType } from './scheduledSizeUnitSwitch'

export interface WebhookSizeFloorInput {
  /** `usdt|krw|shares|percent_balance` — 폼의 ‹단위› 셀렉트 값 그대로. */
  sizeType: string
  /** ‹1회 투입 사이즈› 칸에 적힌 글자 그대로. */
  sizeValue: string
  /** `market|price_below|price_above` — 폼의 ‹진입 조건› 셀렉트 값 그대로. */
  entryType: string
  /** ‹진입 가격› 칸에 적힌 글자 그대로(`market` 이면 안 쓰인다). */
  entryValue: string
  /** 이 웹훅을 걸 계좌의 자산군. */
  assetClass?: string | null
}

/**
 * 서버가 422 로 거절할 사이즈인가 — 막아야 하면 고객이 읽을 한 줄, 괜찮으면 `null`.
 *
 * 순서는 서버와 같다(`_check_config_semantics`) :: ‹수량› 1 미만 → ‹가격이상› × 금액.
 */
export function webhookSizeFloorNote(input: WebhookSizeFloorInput): string | null {
  const raw = String(input.sizeValue ?? '').trim()
  const v = Number(raw)
  // 빈칸·글자·0 이하 — 형제 줄(「1회 투입(진입 사이즈)은 0보다 커야 합니다.」)의 몫이다.
  if (!raw || !Number.isFinite(v) || v <= 0) return null

  const sharesNote = scheduledEntrySizeError(input.sizeType, raw, input.assetClass)
  if (sharesNote) return sharesNote

  return scheduledEntryAmountZeroQtyError(
    input.sizeType,
    raw,
    input.entryType,
    String(input.entryValue ?? ''),
    input.assetClass,
    scheduledSizeUnitLabel(input.sizeType as ScheduledSizeType, input.assetClass),
  )
}
