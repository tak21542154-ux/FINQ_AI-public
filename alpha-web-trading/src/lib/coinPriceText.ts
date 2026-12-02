/**
 * coinPriceText.ts — 웹 트레이딩 ⟪코인 가격⟫ 글자. 폰·PC 의
 * `src/lib/coinPriceText.ts` 와 ★같은 잣대의 세 번째 사본★ 이다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 ⟪업비트 실시세⟫ 로 쟀다 · 추측 0건)★
 *  ⑴ 웹 `CryptoTrading.tsx` 의 `fmtPrice` 는 1 미만 가격을 ★언제나 `toFixed(6)`★
 *     으로 적었다 — 그래서 같은 호가를 ⟪웹은 `0.144000` · 폰·PC 는 `0.144`⟫ 로
 *     적었다. 업비트 KRW 295종목 실시세로 세니 ★10종목★ 이 갈렸고(1원 미만 전부),
 *     그 10종목의 ★실제 호가 600칸 중 522칸★ 이 두 가지 글자였다.
 *  ⑵ 호가 한 줄은 ⟪누르면 지정가 칸에 그 가격이 꽂히는 줄⟫ 이다
 *     (`onOrderbookClick` → `quoteClickLimitPrice`). 고객은 웹과 폰을 번갈아 보며
 *     ⟪어느 쪽이 맞는 가격인가⟫ 를 고를 수 없었다. 바로 앞 회차가 같은 호가창의
 *     ⟪잔량⟫ 칸에서 같은 병을 닫았다(`3b4a0bbb3` — `orderbookDepth.ts`).
 *  ⑶ ★오늘 ⟪0 이라고 적는⟫ 칸은 0개였다★ 그리고 서로 다른 두 칸이 같은 글자가
 *     되는 회도 0개, 웹이 받은 값을 반올림해 버리는 회도 0개였다(600칸 전부 셌다).
 *     즉 지금 사라지는 것은 ⟪거짓⟫ 이 아니라 ⟪두 가지 글자⟫ 다 — 그 이상으로
 *     적지 않는다.
 *
 * ★왜 import 하지 않고 사본인가★ 웹은 별도 저장소(Vite)라 폰(Metro)·PC 소스를
 * import 할 수 없다. 합치려 들지 말고 두 겹의 검사로 갈라지는 것을 막는다 —
 *  · `scripts/check_qty_text_parity.py` 의 「코인 가격 자릿수(웹↔폰)」·
 *    「코인 가격 표기(웹↔폰)」 쌍이 ★본문 글자★ 를 견준다.
 *  · `__tests__/coinPriceText.contract.test.mjs` 가 ★답까지★ 맞댄다.
 * 고칠 때는 세 파일을 같이 고쳐라.
 *
 * ★아래 두 함수의 본문은 폰 사본과 ⟪글자까지⟫ 같아야 한다★ 주석까지 그렇다 —
 * 위 검사가 선언 줄부터 첫 빈 줄까지를 견준다. 로케일 인자(`undefined`)도
 * 일부러 그대로다(`"ko-KR"` 로 바꾸면 폰·PC 와 갈린다).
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

/** 코인 가격 표기. 0·비수치는 호출부가 판단하도록 그대로 넘기지 않고 '-' 로 낸다. */
export function formatCoinPrice(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-'
  return value.toLocaleString(undefined, {
    maximumFractionDigits: coinPriceFractionDigits(value),
  })
}
