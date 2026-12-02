/**
 * 코인 가격을 **읽을 수 있는 숫자**로 만든다 — 데스크톱 `src/lib/coinPriceText.ts` 의 사본.
 *
 * ★왜 사본인가★ RN(Metro) 은 데스크톱(Vite) 소스를 import 할 수 없다. 합치려 들지
 * 말고 `scripts/check_qty_text_parity.py` 의 대조 게이트로 갈라지는 것을 막는다.
 * 고칠 때는 두 파일을 같이 고쳐라.
 *
 * ★수정 전에 폰에서 실제로 있었던 것(2026-08-28)★
 * 종목 헤더 현재가·전일대비가 `stock.price.toLocaleString()` 맨몸이었다
 * (`app/(tabs)/market.tsx`). 기본값은 소수 3자리에서 자르므로 —
 *  - `PEPE/USDT` 0.00000393 → **`0`**
 *  - `SHIB/USDT` 0.0000075  → **`0`**
 * 값이 있는데 없다고 말한 것이다(§178). 고객은 그 값으로 지정가를 정한다.
 *
 * 아래 여섯 함수는 데스크톱과 **글자까지 같아야 한다**(대조 게이트가 본다).
 * 폰에만 있는 것은 맨 아래 `coinPriceCurrency` 하나다 — 자산군 이름이 두 앱에서
 * 다르기 때문이다(폰 `SelectedAssetClass` vs PC `mode`).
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

/**
 * 폰 전용 — 자산군이 코인이면 그 정산 통화를, 아니면 `null` 을 낸다.
 *
 * ★`null` 이면 호출부는 표기를 바꾸지 않는다★ 국내주식(원 단위 정수)·해외주식은
 * 이 회차가 손댈 근거가 없다. 근거 없이 다른 화면의 표기를 바꾸지 않는다.
 * 'crypto'(코인 KR)는 업비트 KRW 마켓, 'spot'·'futures'는 USDT 마켓이다
 * (`src/data/symbols.ts` 의 심볼이 각각 `KRW-…`·`…/USDT` 다).
 */
export function coinPriceCurrency(assetClass: string): 'KRW' | 'USDT' | null {
  if (assetClass === 'crypto') return 'KRW';
  if (assetClass === 'spot' || assetClass === 'futures') return 'USDT';
  return null;
}
