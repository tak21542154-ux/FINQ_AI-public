/**
 * coinAvailableText — 코인 주문 패널 「매매가능 (예수금)」 칸의 **통화·표기** 한 벌.
 *
 * 왜 있나(2026-09-05 조각 ㋿¹⁹¹):
 *
 * `CoinOrderPanel` 은 `spot`·`futures`(바이낸스·바이비트·OKX·바이낸스현물·코인베이스·
 * 크라켄·쿠코인) 주문을 **이미 받는다**(`isGlobal`·`isFutures` 갈래가 그 파일에 있다).
 * 그런데 매매가능 잔고 줄만 `assetClass === 'crypto'` 로 잠겨 있어, 글로벌 거래소
 * 고객은 **주문을 넣기 직전에 쓸 수 있는 돈이 얼마인지 한 줄도 못 봤다.** 백엔드는
 * 이미 준다 — `GET /api/instances/{id}/crypto-balance` 가 조각 ㋿¹⁸⁸ 로 `spot`·
 * `futures` 까지 넓어졌고 글로벌 갈래는 정산 통화의 `free` 를 `available_krw` 에 싣는다.
 *
 * ★그 필드 이름은 KRW 지만 값은 KRW 가 아니다★ 글로벌 계좌의 정산 통화는 USDT·USDC·
 * USD 다(`instance_sync_engine` 의 `_settle_symbol`). 그래서 그 숫자에 `KRW` 를 붙이면
 * 고객이 **환율이 곱해진 원화**로 읽는다 — 1 USDT 를 1원으로 보이게 하는 거짓말이다(§178).
 * 통화 꼬리표는 자산군에서 나오고, 여기서 환율을 곱하지 않는다.
 *
 * ★새 판정을 만들지 않았다★ 소수 자리는 같은 패널이 주문 금액에 이미 쓰는 규칙
 * (글로벌 2자리 · 국내 0자리)과 같은 한 벌이다.
 */
import type { AssetClass } from '../types'

/** 이 자산군의 주문 통화(= 정산 통화). 글로벌 거래소는 USDT, 국내 코인은 KRW. */
export function coinQuoteCurrency(ac: AssetClass | undefined): 'USDT' | 'KRW' {
  return ac === 'spot' || ac === 'futures' ? 'USDT' : 'KRW'
}

/**
 * 매매가능 잔고 한 줄. `available` 이 `null` 이면 **값을 지어내지 않고** `— {통화}` 다
 * (미연결·조회 실패·사유 미상이 전부 이 자리로 온다 — 사유 문장은 `instanceAssetNote`).
 */
export function coinAvailableText(available: number | null, ac: AssetClass | undefined): string {
  const quote = coinQuoteCurrency(ac)
  if (available == null || !Number.isFinite(available)) return `— ${quote}`
  const digits = quote === 'USDT' ? 2 : 0
  return `${available.toLocaleString(undefined, { maximumFractionDigits: digits })} ${quote}`
}
