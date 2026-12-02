/**
 * 폰 코인 홈의 「총 평가자산」에 **매수가로 계산된 금액이 섞여 있는지** 판정한다 (조각 ㋔¹³).
 *
 * ★왜 필요한가 — 서버가 조용히 폴백한다★
 * `GET /api/crypto/balance` 는 코인마다 `KRW-{심볼}` public 시세를 부르고,
 * 실패하면 **매수가**로 평가한다(`crypto.py` 의 `get_balance`).
 * 값을 지어내지 않으려는 선택이라 그 값 자체는 옳지만, 그렇게 계산된 금액이
 * `total_krw` 에 그대로 섞여 들어간다. 그런데 폰 화면(`crypto-home.tsx`)에는
 * 코인별 행이 없어서(조각 ㋔¹² 가 전수로 셌다) **합계 한 줄이 전부**다 —
 * 즉 폴백이 섞인 총액과 전부 현재가로 잰 총액이 글자 하나 다르지 않다.
 * 못 잰 것을 잰 것처럼 말하지 않는다(§178).
 *
 * ★PC 의 `coinEvalBasis.ts` 를 베낀 것이 아니다★ 그쪽 각주는 **표의 한 행**이
 * 무엇으로 잰 값인지 말하고, 여기는 **합계 한 줄**을 말한다. 판정 근거(`valued_at_cost`)
 * 자체는 서버가 한 벌로 내리므로 규칙이 두 벌로 갈릴 자리가 없다.
 *
 * ★값은 하나도 바꾸지 않는다★ 여기서 하는 일은 그 합계가 무엇인지 말하게 하는 것뿐이다.
 */

/** 판정에 필요한 최소 필드만 본다(`CryptoBalance['coins'][number]` 부분집합). */
export interface CostBasisInput {
  valuation: number
  /** 서버가 현재가를 못 얻어 매수가로 평가했는가. 예전 서버는 이 필드를 안 준다. */
  valued_at_cost?: boolean
}

/**
 * 합계에 **실제로 기여한** 폴백 건수를 센다.
 *
 * 평가금액이 0 인 건(시세도 매수가도 없는 에어드랍 토큰)은 총액을 한 푼도 움직이지
 * 않으므로 총액에 대한 사유가 될 수 없다 — 세지 않는다.
 */
export function costBasisCount(coins: readonly CostBasisInput[]): number {
  let n = 0
  for (const c of coins) {
    if (!(c.valuation > 0)) continue
    if (c.valued_at_cost) n += 1
  }
  return n
}

/**
 * 「총 평가자산」 아래에 한 번 적을 사유. 폴백이 0건이면 `null` —
 * **흔한 경우 화면은 종전 그대로**이고 없는 각주를 만들지 않는다.
 */
export function costBasisNote(coins: readonly CostBasisInput[]): string | null {
  const n = costBasisCount(coins)
  if (n === 0) return null
  return `이 중 ${n}종은 현재가를 가져오지 못해 매수가로 계산한 금액입니다(시세 평가 아님).`
}
