// 체결 카드(계좌 「체결」 탭)가 쓰는 **수량·가격 표기** 한 벌.
//
// ★무엇이 거짓이었나★ PC·폰의 체결 카드는 최근 체결(`/api/instances/fills/recent`)을
//   `scheduledQtyText(row.qty, ac)` · `scheduledPriceText(row.price, ac)` 로 찍는데,
//   `ac` 는 `fillAssetClass` 가 **모르면 `null`** 을 내는 값이다. 두 함수는 예약매매용
//   이라 자산군이 늘 함께 온다고 보고 **기본값을 갖는다** — `null` 이 들어가면 수량에
//   「개」, 가격에 「원」이 붙는다. 즉 모르는 줄에 **코인 단위와 원화**를 지어냈다.
//   해외주식 체결 $185.32 가 「185.32원」 으로, 미국 주식 3주가 「3개」 로 찍힌다.
//
// ★왜 `scheduledQtyText` 를 고치지 않는가★ 그 함수는 PC·폰 사본이 쌍으로 묶여 있고
//   (`scripts/check_qty_text_parity.py`) 예약매매 등록폼·보유수량·진입 체결 등 여러
//   화면이 쓴다. 그 화면들은 자산군이 **항상** 있으므로 고칠 이유가 없는 자리고,
//   기본값을 건드리면 그 전부가 같이 흔들린다. 모르는 값이 들어오는 자리는 체결
//   카드뿐이므로, 가르는 일을 **부르는 쪽 한 벌**로 둔다.
//
// ★같은 앱이 이미 그렇게 한다★ PC 체결 토스트(`FillToast.tsx`)는 `ac ? … : formatQty`
//   로 이미 가르고 있고, 폰 계좌 체결 표는 `executedQtyUnit` 이 모르는 줄에 빈 단위를
//   낸다. 새 규약이 아니라 **그 규칙을 체결 카드에도 적용**하는 것이다(§178).
//
// 데스크톱·모바일 두 벌이다(RN 이 데스크톱 소스를 import 할 수 없다).
// 갈라지면 같은 체결을 PC 와 폰이 다른 단위·통화로 적는다 — `check_qty_text_parity.py`.
import { scheduledQtyText, scheduledPriceText } from '../api/backend'

/**
 * 체결 수량 — 자산군을 알면 예약매매와 같은 표기, 모르면 **단위 없이 수만** 적는다.
 *
 * 값이 없으면 `—`(§178). 「0개」 처럼 단위만 남기지 않는다.
 */
export function fillQtyText(qty: number | null | undefined, assetClass: string | null | undefined): string {
  if (qty === null || qty === undefined || !Number.isFinite(qty) || qty === 0) return '—'
  const ac = (assetClass || '').trim()
  if (ac) return scheduledQtyText(qty, ac)
  return qty.toLocaleString('ko-KR', { maximumFractionDigits: 8 })
}

/**
 * 체결 가격 — 자산군을 알면 예약매매와 같은 통화·자릿수, 모르면 **통화 없이 수만** 적는다.
 *
 * 값이 없으면 `—`(§178). 달러 체결에 「원」을 붙이는 것이 이 함수가 없애는 거짓이다.
 */
export function fillPriceText(price: number | null | undefined, assetClass: string | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price) || price <= 0) return '—'
  const ac = (assetClass || '').trim()
  if (ac) return scheduledPriceText(price, ac)
  return price.toLocaleString('ko-KR', { maximumFractionDigits: 8 })
}
