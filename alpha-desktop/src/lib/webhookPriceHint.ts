/**
 * webhookPriceHint — PC 「새 웹훅 만들기」 ‹진입 가격 *› 칸의 **예시 글자**.
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   `WebhookPanel.tsx:414` 의 placeholder 는 자산군을 **0번** 보는 상수였다 ::
 *     `placeholder="예: 70000"`
 *   70000 이 맞는 자산군은 `stock` **하나**다. 나머지 여섯에서 그 숫자는 자릿수부터
 *   틀렸다 :: AAPL ≈ **$200** · KRW-BTC 는 **여덟 자릿수** · KOSPI200 선물은
 *   ≈ **332.5pt**(통화가 아니라 지수 포인트다 · `api/backend.ts:4354`).
 *
 * ★틀린 가격은 조용히 실패하지 않는다 — 즉시 **진입**한다★ 이 칸은 「지정가 이하
 *   도달 시」·「지정가 이상 도달 시」 의 임계값이다(`:408·409`). 해외주식 계좌에
 *   `70000` 을 적어 '지정가 이하' 웹훅을 만들면 AAPL($200)은 **언제나** 70000 이하라
 *   조건이 발화 즉시 참이 된다 — 고객이 기다리려던 가격은 한 번도 쓰이지 않고 바로
 *   진입한다. '지정가 이상' 이면 거꾸로 **영원히 진입하지 않는다**.
 *
 * ★독자는 가격 조건으로 웹훅을 만드는 고객 전원이다★ 이 칸은 `entryType !== 'market'`
 *   일 때 늘 서고(`:410`) 비면 등록이 막힌다(`lib/webhookEntryValue`).
 *
 * ★형제 경로는 이미 숫자를 안 쓴다 — 웹훅만 뒤에 남아 있었다★
 *   PC 예약매매 등록 폼의 같은 칸은 `lib/scheduledEntry.ts:44` 가 숫자 없이
 *   `valuePlaceholder: '진입 가격'` 이고, 그 폼의 1차매수가 칸은 단위를 **한 벌**
 *   (`dcaPriceUnit`)에서 받아 옆에 붙인다(`StrategyForm.tsx:188·1182`).
 *   ★`ᵈʳᵛ-ʷʰᵏˢʸᵐ`·`ᵈʳᵛ-ʷʰᵏˢᶻᵘⁿ`·`ᵈʳᵛ-ʷʰᵏᵉᵛᵃˡ` 과 같은 꼴이다★
 *
 * ★없는 가격을 지어내지 않았다(§178)★ 자산군별 «그럴듯한 시세» 를 적으면 그것은
 *   저장소에 근거가 0건인 숫자이고 시세가 움직이면 바로 거짓이 된다. 그래서 숫자가
 *   아니라 ★그 칸이 세는 단위★ 를 적는다 — 고객이 알아야 하는 것이 바로 그것이다.
 *   낱말은 전부 저장소가 이미 쓰는 말이다(새 낱말 0개) ::
 *   · 「진입 가격」 — 바로 위 라벨 그대로(`WebhookPanel.tsx:413`)이고 형제 폼의
 *     placeholder 글자 그대로다(`lib/scheduledEntry.ts:44`).
 *   · 「원」·「USDT」·「pt」 — `lib/dcaPreviewText.dcaPriceUnit` 이 그 자산군에
 *     돌려주는 단위 그대로다(`pt` 는 `api/backend.ts:4374` `scheduledPriceText` 도
 *     같은 글자를 찍는다).
 *   · 「USD $」 — PC 수동주문 패널의 가격 라벨 글자 그대로다(`OrderPanel.tsx:650`
 *     「가격 (USD $)」). `dcaPriceUnit` 의 `USD($)` 를 괄호 안에 또 넣으면
 *     `(USD($))` 가 되므로 **같은 뜻으로 저장소에 이미 있는 쪽**을 쓴다.
 *
 * ★판정·전송값 0줄★ 이것은 placeholder 글자 하나이고, 고객이 타자한 `entry_value`
 *   값 · `webhookEntryValueError` 의 빈칸 판정 · 서버로 가는 본문은 한 글자도
 *   바뀌지 않는다.
 */
import type { AssetClass } from '../types'

/**
 * 자산군별 ‹진입 가격› 예시. ★일곱 자산군을 다 적는다★ — 종전처럼 상수 하나로
 * 떨어지면 새 자산군이 늘 때 또 국내주식 원화 숫자를 받는다.
 *
 * 단위가 `dcaPriceUnit` 과 갈리지 않는지는 시험이 자산군마다 직접 견준다
 * (`webhookPriceHint.test.ts`) — 한쪽만 고치면 빨강이다.
 */
export const WEBHOOK_PRICE_HINT: Record<AssetClass, string> = {
  stock: '진입 가격 (원)',
  crypto: '진입 가격 (원)',
  us_stock: '진입 가격 (USD $)',
  spot: '진입 가격 (USDT)',
  futures: '진입 가격 (USDT)',
  kr_futures: '진입 가격 (pt)',
  kr_options: '진입 가격 (pt)',
}

/**
 * ‹진입 가격 *› 칸에 적을 예시.
 *
 * ★모르는 자산군은 지어내지 않는다(§178)★ 자산군을 못 읽은 회(`null`·빈 값·새 값)엔
 * 달러도 포인트도 단정하지 않고 원화 쪽을 돌려준다 — `WebhookPanel` 자신이
 * `activeAssetClassOf(inst) ?? 'stock'` 로 국내주식을 기본값에 두고,
 * `dcaPriceUnit(null)` 도 `'원'` 을 돌려주는 그 판정과 같은 쪽이다.
 */
export function webhookPriceHint(assetClass?: string | null): string {
  const ac = (assetClass || '').toLowerCase()
  return WEBHOOK_PRICE_HINT[ac as AssetClass] ?? WEBHOOK_PRICE_HINT.stock
}
