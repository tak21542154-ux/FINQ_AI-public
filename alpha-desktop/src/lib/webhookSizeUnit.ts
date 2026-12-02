/**
 * webhookSizeUnit — PC 「웹훅 만들기」 ‹1회 투입› 옆 **「단위」 셀렉트**에 적히는 말.
 *
 * ★고객이 읽던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   `WebhookPanel.tsx:56` 의 표는 `entry_size_type` **하나만** 보고 단위를 적었다 ::
 *     `usdt: 'USDT'`
 *   그런데 그 타입이 «무엇을 세는지» 는 **자산군마다 다르다**. 해외주식 계좌에서
 *   `usdt` 가 세는 것은 USDT 가 아니라 **달러**다 — 저장소가 제 입으로 그렇게 적어
 *   두었다 :: `api/backend.ts:4313` 「미국주식·글로벌 현물/선물 → `usdt`(**달러 금액**)」.
 *   엔진도 그 값을 계좌 호가 통화로 그대로 쓴다(`scheduled_strategy_engine.py:1786`
 *   `qty = size_value / current_price` · AAPL 의 `current_price` 는 **USD** 다).
 *
 * ★독자는 해외주식 웹훅을 만드는 고객 **전원**이다★ `sizeOptionsFor`(`:51`)가
 *   `us_stock` 에 내주는 것은 `['usdt', 'percent_balance']` 뿐이다 — 즉 금액으로
 *   넣는 길은 **하나**이고 그 하나에 「USDT」가 적혀 있었다. 500 을 치면 $500(≈70만원)
 *   어치 AAPL 을 사는데 화면은 「500 USDT」라고 말한 것이다.
 *
 * ★형제 경로는 이미 갈라져 있었다 — 웹훅만 뒤에 남아 있었다★
 *   PC 예약매매 등록 폼의 `lib/dcaPreviewText.dcaSizeUnit('usdt', 'us_stock')` 은
 *   진작 `'USD($)'` 를 돌려주고, 그 머리주석이 적은 까닭이 **바로 이것**이다
 *   (「★해외주식은 USD 다★ 타입 이름을 그대로 대문자로 찍어 'USDT' 로 나왔다」).
 *   폰 `scheduled-new.tsx` 도 이미 구분한다. ⇒ 여기서 새 규칙을 짓지 않고 **그 한 벌을
 *   그대로 부른다** — 두 화면이 갈리면 같은 칸을 두 단위로 부르게 된다.
 *
 * ★새 낱말 0개★ 「USD($)」는 `dcaSizeUnit` 이 이미 쓰는 말이고(PC 수동주문 패널도
 *   「가격 (USD $)」 라고 적는다 · `OrderPanel.tsx:650`), 나머지 셋은 종전 글자 그대로다.
 * ★판정·전송값 0줄★ 셀렉트의 `value` 는 여전히 `entry_size_type` 원문이고 서버로
 *   가는 `entry_size_value`·`entry_size_type` 은 한 글자도 바뀌지 않는다.
 */
import { dcaSizeUnit } from './dcaPreviewText'

/** 웹훅 설정이 쓰는 1회 투입 타입(백엔드 `ScheduledStrategyCreate.entry_size_type`). */
export type WebhookSizeType = 'usdt' | 'krw' | 'shares' | 'percent_balance'

/**
 * 자산군을 **안 보는** 단위 글자 — 종전 표 그대로다.
 * `usdt` 만 자산군에 따라 갈리므로 아래 함수가 한 벌(`dcaSizeUnit`)에 넘긴다.
 */
export const WEBHOOK_SIZE_LABEL: Record<WebhookSizeType, string> = {
  krw: '원 (KRW)',
  usdt: 'USDT',
  shares: '주/계약',
  percent_balance: '잔고 %',
}

/**
 * 「단위」 셀렉트에 적을 말. 해외주식 계좌의 금액 단위만 `USD($)` 로 갈린다.
 *
 * ★모르는 자산군은 종전 그대로다(§178)★ 자산군을 못 읽은 회(`null`·빈 값)에
 * 달러라고 단정하지 않는다 — `dcaSizeUnit` 이 `us_stock` 일 때만 USD 를 돌려주고
 * 그 밖에는 `USDT` 를 돌려주는 그 판정 그대로다.
 */
export function webhookSizeUnitLabel(
  sizeType: WebhookSizeType,
  assetClass?: string | null,
): string {
  if (sizeType === 'usdt') return dcaSizeUnit('usdt', assetClass)
  return WEBHOOK_SIZE_LABEL[sizeType]
}

/**
 * 자산군이 **금액으로 넣게 해 주는 단위** 한 벌 (종전 `WebhookPanel.tsx:56 sizeOptionsFor`).
 *
 * ★왜 여기로 왔나★ 위 `webhookSizeUnitLabel` 머리주석이 이미 이 표를 근거로 쓰고
 * 있었고(「`sizeOptionsFor` 가 `us_stock` 에 내주는 것은 `['usdt','percent_balance']`
 * 뿐이다」), 계좌를 바꿀 때 ‹1회 투입 사이즈› 숫자의 뜻이 바뀌는지 판정하는
 * `webhookAssetSwitchPlan` 도 같은 표를 봐야 한다. 두 벌로 두면 갈린다.
 *
 * 백엔드 가드와 정합이다 — `us_stock`/`spot`/`futures` 는 KRW 금액을 거절한다.
 */
export function webhookSizeOptions(assetClass?: string | null): WebhookSizeType[] {
  const ac = (assetClass ?? '').trim().toLowerCase()
  if (ac === 'kr_futures' || ac === 'kr_options') return ['shares']
  if (ac === 'stock' || ac === 'crypto') return ['krw', 'percent_balance']
  return ['usdt', 'percent_balance']
}
