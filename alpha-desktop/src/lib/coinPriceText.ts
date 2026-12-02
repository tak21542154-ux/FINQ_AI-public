/**
 * 코인 가격·잔량을 **읽을 수 있는 숫자**로 만든다.
 *
 * ★수정 전에 실제로 있었던 것(2026-08-28 업비트 실측)★
 * 호가창·멀티호가·시세정보가 코인 숫자를 전부 고정 자릿수로 찍었다
 * (호가창 `maximumFractionDigits: 4`, 시세정보 KRW `: 0`).
 *  - KRW-BTT 는 현재가가 0.000401 원이다 → 시세정보 '현재가' 가 **`0`** 이었다.
 *  - 그 호가창은 매도 0.000401~0.000415 · 매수 0.000399~0.000385 인데
 *    **30줄이 전부 `0.0004`** 로 찍혔다. 매도 1호가와 매수 1호가가 같은 값으로
 *    보여서 어느 가격에 걸어야 하는지 읽을 수 없었다.
 *  - KRW-BTC 호가창 15단계 안에 잔량 0.00004509(약 5,000원어치)가 있는데
 *    **`0`** 으로 찍혔다 — 실제로 걸려 있는 주문을 없다고 말한 것이다(§178).
 *
 * 그래서 자릿수를 **값의 크기에 맞춰** 정한다.
 * 가격은 그 가격대의 호가단위(tick)를 표현할 수 있는 만큼,
 * 잔량은 유효숫자 4자리(최대 8자리 — 업비트 수량 정밀도)까지.
 */

/** 가격 소수 자릿수 — 그 가격대의 호가단위를 덮는 최소 자리. */
export function coinPriceFractionDigits(value: number): number {
  const a = Math.abs(value)
  if (!Number.isFinite(a) || a === 0) return 0
  if (a >= 1000) return 0      // 110,997,000 · 4,120,000 (tick 1,000/1,000)
  if (a >= 100) return 1       // tick 0.1
  if (a >= 10) return 2        // tick 0.01
  if (a >= 1) return 3         // tick 0.001
  if (a >= 0.1) return 4       // tick 0.0001
  if (a >= 0.01) return 5      // tick 0.00001
  if (a >= 0.001) return 6     // SHIB 0.0075 · BONK 0.00437
  if (a >= 0.0001) return 7    // BTT 0.000401 ← tick 0.000001
  return 8
}

/**
 * 잔량 소수 자릿수 — 유효숫자 4자리.
 * BTT 잔량 7,057,949,713.19 에 소수 4자리는 폭만 먹고,
 * BTC 잔량 0.00004509 에 소수 4자리는 값을 0 으로 만든다. 둘 다 크기로 정한다.
 */
export function coinQtyFractionDigits(value: number): number {
  const a = Math.abs(value)
  if (!Number.isFinite(a) || a === 0) return 0
  return Math.min(8, Math.max(0, 3 - Math.floor(Math.log10(a))))
}

/** 코인 가격 표기. 0·비수치는 호출부가 판단하도록 그대로 넘기지 않고 '-' 로 낸다. */
export function formatCoinPrice(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-'
  return value.toLocaleString(undefined, {
    maximumFractionDigits: coinPriceFractionDigits(value),
  })
}

/**
 * USDT(글로벌 마켓) 가격 소수 자릿수 — 유효숫자 6자리, 최소 2 · 최대 8.
 *
 * ★KRW 표를 USDT 에 그대로 걸면 있는 자릿수를 버린다(2026-08-28 실측, `node`)★
 * `coinPriceFractionDigits` 는 **업비트 KRW 호가단위**에 맞춘 표다
 * (110,997,000 원의 tick 은 1,000 원이라 소수부가 없다). USDT 는 tick 이 0.01 이라
 * 같은 표를 걸면:
 *   · `82150.5`  → `82,151`  (`a >= 1000 → 0자리` — 소수점이 반올림돼 없어진다)
 *   · `109.18`   → `109.2`   (`a >= 100 → 1자리`)
 * 고객은 그 값으로 지정가를 정한다 — 없는 값을 만든 것은 아니지만
 * **받은 값을 지워서 다른 가격으로 읽히게** 했다.
 *
 * ★없는 자리를 채우지는 않는다★ `maximumFractionDigits` 로만 쓴다.
 * `80,250` 은 `80,250.00` 이 되지 않고, `109.18` 은 `109.18` 그대로다.
 * 8자리 상한은 잔량 쪽(`coinQtyFractionDigits`)과 같은 상한이다.
 */
export function usdtPriceFractionDigits(value: number): number {
  const a = Math.abs(value)
  if (!Number.isFinite(a) || a === 0) return 2
  const intDigits = Math.floor(Math.log10(a)) + 1   // 80250.5→5 · 109.18→3 · 0.0004→-3
  return Math.min(8, Math.max(2, 6 - intDigits))    // 유효숫자 6자리를 남긴다
}

/**
 * 통화를 아는 코인 가격 표기.
 *
 * ★KRW 경로는 한 글자도 바꾸지 않는다★ `formatCoinPrice` 그대로다 —
 * BTT 0.000401 이 `0` 으로 찍히던 결함을 잡은 그 표다(`24c0afcb`).
 * 비-KRW(글로벌 USDT) 만 갈라서 `usdtPriceFractionDigits` 를 쓴다.
 */
export function formatCoinPriceIn(
  value: number | null | undefined,
  currency: 'KRW' | 'USDT',
): string {
  if (currency === 'KRW') return formatCoinPrice(value)
  if (value == null || !Number.isFinite(value)) return '-'
  return value.toLocaleString(undefined, {
    maximumFractionDigits: usdtPriceFractionDigits(value),
  })
}

/**
 * 코인 잔량 표기.
 * ★0 이 아닌 잔량을 `0` 이라고 쓰지 않는다★ — 8자리로도 0 이 되는 미세 잔량은
 * 값을 지어내지 않고 `<0.00000001` 로 '있긴 하다' 를 말한다.
 */
export function formatCoinQty(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-'
  if (value === 0) return '0'
  const digits = coinQtyFractionDigits(value)
  const text = value.toLocaleString(undefined, { maximumFractionDigits: digits })
  if (Number(text.replace(/,/g, '')) === 0) {
    return value > 0 ? '<0.00000001' : '>-0.00000001'
  }
  return text
}
