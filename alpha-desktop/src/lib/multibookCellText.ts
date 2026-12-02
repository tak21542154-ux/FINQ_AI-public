// 멀티호가 셀의 가격·잔량 표기 — 자산군마다 표가 다르다.
//
// ★글로벌(USDT)에 KRW 호가단위 표를 걸면 안 된다★
// `coinPriceFractionDigits` 는 업비트 KRW 마켓의 호가단위 표라 `a >= 1000 → 0자리` 다.
// 그 표를 USDT 값에 걸면 BTC/USDT 무기한 호가 80,250.5 / 80,250.6 / 80,250.7 이
// 전부 `80,251` 로 찍혀 매도 5단계·매수 5단계가 **같은 값**이 된다 — 어느 가격에
// 걸어야 하는지 읽을 수 없다(§178). PEPE 0.00000389 는 `0` 이 된다.
// USDT 는 `usdtPriceFractionDigits`(유효숫자 6자리)를 쓰는 `formatCoinPriceIn` 이다.
// 짝인 `OrderBook.tsx` 는 이미 이 규칙을 쓴다 — 멀티호가만 KRW 표 한 벌이었다.
//
// 잔량은 반대로 KRW·USDT 가 같다 — 코인 수량은 시장이 아니라 **크기**로 자릿수가
// 갈린다(BTC 0.00004509 를 고정 4자리로 찍으면 `0` 이 된다. `coinPriceText.ts` 참고).
import { formatCoinPrice, formatCoinPriceIn, formatCoinQty } from './coinPriceText'
import { stockQtyExact, stockQtyShort } from './orderQtyText'

export type CellMode = 'stock' | 'coin_kr' | 'coin_global'

/** 셀 가격 표기. 값이 없으면(0·NaN) 지어내지 않고 `-`. */
export function cellPriceText(v: number, mode: CellMode): string {
  if (!v || !Number.isFinite(v)) return '-'
  if (mode === 'coin_kr') return formatCoinPrice(v)
  if (mode === 'coin_global') return formatCoinPriceIn(v, 'USDT')
  return v.toLocaleString()
}

/**
 * 셀 잔량 표기. KRX 는 **축약한** 주식수(`123만`), 코인은 크기에 맞춘 소수 수량.
 *
 * ★주식만 줄인다★ 이 셀은 121px 다(파일 위 `MultiOrderbook` 주석의 실측). 주식 잔량은
 * `1,234,567`(9자)이 그대로 와서 잘렸다 — 실측 근거는 `orderQtyText.ts`.
 * 코인 잔량(`0.00004509`)은 줄이면 값 자체가 사라지므로 종전 그대로다(§178).
 */
export function cellQtyText(v: number, mode: CellMode): string {
  return mode === 'stock' ? stockQtyShort(v) : formatCoinQty(v)
}

/**
 * 같은 셀의 hover 원값(`title`). **표시값과 갈라야 한다** — 축약은 자릿수를 버리므로
 * 원값을 읽을 자리가 화면에 남아 있어야 한다(종전에는 `title={vol}` 로 축약 전
 * 표시값과 같은 문자열이었다). 코인은 축약이 없어 표시값과 같다.
 */
export function cellQtyTitle(v: number, mode: CellMode): string {
  return mode === 'stock' ? stockQtyExact(v) : formatCoinQty(v)
}
