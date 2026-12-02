/**
 * webhookSizeHint — PC 「웹훅 만들기」 ‹1회 투입 사이즈 *› 칸의 **placeholder**.
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   `WebhookPanel.tsx:423` 의 예시는 갈래가 ★둘뿐★ 이었다 ::
 *     `sizeType === 'percent_balance' ? '예: 10 (%)' : '예: 500000'`
 *   즉 **금액·수량으로 넣는 모든 자산군이 같은 숫자 `500000` 을 받았다.** 그런데 그
 *   칸이 세는 단위는 자산군마다 다르다(`lib/webhookSizeUnit.webhookSizeUnitLabel`) —
 *   `sizeOptionsFor`(`WebhookPanel.tsx:54`)가 내주는 것은 ::
 *     · 국내주식·코인 → `krw` 「원 (KRW)」  ⇒ 500,000원 — 맞는 예시다
 *     · 해외주식 → `usdt` 「USD($)」       ⇒ ★$500,000 (≈7억원)★
 *     · 글로벌 현물·선물 → `usdt` 「USDT」  ⇒ ★500,000 USDT★
 *     · 국내 선물·옵션 → `shares` 「주/계약」 ⇒ ★500,000계약★
 *   ‹단위› 셀렉트는 바로 옆칸(`:429`)에서 이미 「USD($)」·「주/계약」 이라고 적는다 —
 *   ★한 줄 안에서 예시와 단위가 서로 어긋났다★
 *
 * ★독자는 웹훅을 만드는 고객 전원이다★ 이 칸은 **필수칸**이고 조건부로 숨지 않는다
 *   (`validate()` — 비면 등록이 막힌다).
 *
 * ★형제 경로는 이미 숫자를 안 쓴다 — 웹훅만 뒤에 남아 있었다★
 *   PC 예약매매 등록 폼의 같은 칸은 `ScheduledStrategyPanel.tsx:1143` 에서
 *   `placeholder={`사이즈 (${sizeUnit})`}` 다 — 숫자가 아니라 **단위**를 적는다.
 *   ★`ᵈʳᵛ-ʷʰᵏᵖʳᶜ`·`ᵈʳᵛ-ʷʰᵏˢʸᵐ`·`ᵈʳᵛ-ʷʰᵏˢᶻᵘⁿ` 과 같은 꼴이다★
 *
 * ★없는 금액을 지어내지 않았다(§178)★ 자산군별 «그럴듯한 투입액» 을 적으면 그것은
 *   저장소에 근거가 0건인 숫자다(고객의 잔고도 이 폼은 모른다). 그래서 숫자가 아니라
 *   ★그 칸이 세는 단위★ 를 적는다. 낱말은 전부 저장소가 이미 쓰는 말이다(새 낱말 0개) ::
 *   · 「사이즈 (…)」 — 형제 폼 placeholder 의 꼴 그대로(`ScheduledStrategyPanel.tsx:1143`).
 *     ★라벨 글자 「1회 투입 사이즈」 를 그대로 echo 하지 않은 까닭★ 이 칸은 520px 모달의
 *     2열 그리드 절반이다 — 가장 긴 조합이 「1회 투입 사이즈 (USD $)」 가 되면 옆칸
 *     ‹진입 가격 (USD $)› 보다 한글 세 자가 더 길어 잘릴 쪽에 가깝다. 짧고 ★이미
 *     저장소에 있는★ 쪽을 쓴다.
 *   · 「원」 — `lib/dcaPreviewText.dcaSizeUnit('krw')` 그대로. 셀렉트 글자
 *     「원 (KRW)」 를 통째로 넣으면 `사이즈 (원 (KRW))` 로 괄호가 겹친다.
 *   · 「USD $」 — PC 수동주문 패널의 가격 라벨 글자 그대로(`OrderPanel.tsx:650`
 *     「가격 (USD $)」)이고 ‹진입 가격› placeholder 가 이미 쓰는 글자다
 *     (`lib/webhookPriceHint`). `dcaSizeUnit` 의 `USD($)` 를 괄호 안에 또 넣으면
 *     `(USD($))` 가 되므로 **같은 뜻으로 저장소에 이미 있는 쪽**을 쓴다.
 *   · 「USDT」·「주/계약」 — `WEBHOOK_SIZE_LABEL` 글자 그대로다.
 *
 * ★`percent_balance` 는 한 글자도 안 건드린다★ 「예: 10 (%)」 는 **맞는 예시**다 —
 *   그 칸은 정말 10(%)을 친다. 잔고 비율은 자산군을 봐도 달라지지 않는다.
 *
 * ★판정·전송값 0줄★ 이것은 placeholder 글자 하나이고, 고객이 타자한
 *   `entry_size_value` 값 · `validate()` 의 빈칸 판정 · 서버로 가는 본문은 한 글자도
 *   바뀌지 않는다.
 */
import { WEBHOOK_SIZE_LABEL, type WebhookSizeType } from './webhookSizeUnit'

/** 잔고 비율 칸의 예시 — ★종전 글자 그대로★ (자산군을 보지 않는다). */
export const WEBHOOK_SIZE_HINT_PERCENT = '예: 10 (%)'

/**
 * placeholder 괄호 안에 들어갈 단위 글자.
 *
 * 셀렉트 글자(`webhookSizeUnitLabel`)와 **뜻은 같고 괄호만 없다** — 괄호 안에 또
 * 괄호가 겹치는 것을 피하기 위함이고, 두 쪽이 갈리지 않는지는 시험이 직접 견준다
 * (`webhookSizeHint.test.ts`).
 */
function sizeHintUnit(sizeType: WebhookSizeType, assetClass?: string | null): string {
  if (sizeType === 'krw') return '원'
  if (sizeType === 'shares') return WEBHOOK_SIZE_LABEL.shares
  // `usdt` — 해외주식 계좌에서 세는 것은 USDT 가 아니라 달러다
  // (`api/backend.ts:4313` 「미국주식·글로벌 현물/선물 → usdt(달러 금액)」).
  // ★모르는 자산군은 지어내지 않는다(§178)★ 자산군을 못 읽은 회(`null`·빈 값·새 값)엔
  // 달러라고 단정하지 않고 종전 글자 `USDT` 쪽으로 남는다 — `dcaSizeUnit` 과 같은 쪽이다.
  return (assetClass || '').toLowerCase() === 'us_stock' ? 'USD $' : WEBHOOK_SIZE_LABEL.usdt
}

/**
 * ‹1회 투입 사이즈 *› 칸에 적을 placeholder.
 *
 * `percent_balance` 만 종전 예시(`예: 10 (%)`)를 그대로 돌려주고, 금액·수량 칸은
 * ★숫자 대신 단위★ 를 돌려준다.
 */
export function webhookSizeHint(
  sizeType: WebhookSizeType,
  assetClass?: string | null,
): string {
  if (sizeType === 'percent_balance') return WEBHOOK_SIZE_HINT_PERCENT
  return `사이즈 (${sizeHintUnit(sizeType, assetClass)})`
}
