/**
 * 보유 코인 '평가금액' 이 **무엇으로 잰 값인지** 판정한다 (조각 ㋔⁵).
 *
 * ★왜 필요한가 — 백엔드가 조용히 폴백한다★
 * `instances.py` 의 `crypto-balance` 는 코인마다 public 시세를 부르고,
 * **실패하면 현재가 0 을 그대로 두되 평가금액은 매수가로 계산한다**:
 *
 *   price = await _coin_price(cur)          # 실패 시 0.0
 *   eval_price = price if price > 0 else avg
 *   eval_krw   = qty * eval_price
 *
 * 어댑터가 두드리는 것은 `KRW-{코인}` 하나뿐이라, KRW 마켓에 없는 코인
 * (에어드랍 토큰·BTC 마켓 전용·상장폐지)은 **항상** 이 폴백에 걸린다.
 *
 * 그런데 화면(`UnifiedDashboard` 보유 코인 상세)은 그 두 가지를 **똑같이 찍었다**:
 *   · `현재가` 는 0 이라 `—` 로 비는데,
 *   · `평가금액` 은 시세로 잰 값과 **글자 하나 다르지 않은** 숫자가 서 있고,
 *   · `평가손익` 은 `holdingPnl` 이 0 을 주므로 `—` 다.
 * 즉 고객이 보는 것은 "현재가는 모르는데 평가금액은 안다" 는 화면이고,
 * 그 평가금액이 **시세 평가가 아니라 매수원가**라는 단서가 화면 안에 없다.
 * 못 잰 값을 잰 것처럼 말하지 않는다(§178) — 그래서 근거를 같이 찍는다.
 *
 * ★값을 바꾸지는 않는다★ 폴백 평가는 백엔드가 "가짜 금지, 최선 근사" 로 택한 것이고
 * 지우면 정보가 준다. 여기서 하는 일은 **그 값이 무엇인지 말하게 하는 것**뿐이다.
 */

/** 한 심볼의 평가금액이 무엇으로 계산됐는지. */
export type EvalBasis =
  | 'market' // 전부 시세(현재가)로 평가 — 종전과 같음, 표시할 사유 없음
  | 'cost'   // 전부 매수가 폴백 — 시세를 하나도 못 가져왔다
  | 'mixed'  // 거래소별로 갈렸다(한쪽은 시세, 한쪽은 폴백)

/** 판정에 필요한 최소 필드만 본다(`CryptoHolding` 부분집합). */
export interface EvalBasisInput {
  current_price: number
  eval_krw: number
}

/**
 * 평가금액에 실제로 기여한 보유 건(`eval_krw > 0`)만 세서 판정한다.
 * 평가금액이 0 인 건은 화면 숫자에 영향을 주지 않으므로 사유가 될 수 없다.
 */
export function coinEvalBasis(holdings: readonly EvalBasisInput[]): EvalBasis {
  let cost = 0
  let market = 0
  for (const h of holdings) {
    if (!(h.eval_krw > 0)) continue
    if (h.current_price > 0) market += 1
    else cost += 1
  }
  if (cost === 0) return 'market'
  return market === 0 ? 'cost' : 'mixed'
}

/** 행에 붙일 표식. 시세로 잰 값에는 아무것도 붙이지 않는다. */
export function evalBasisMark(basis: EvalBasis): string | null {
  return basis === 'market' ? null : '*'
}

/** 표 아래에 한 번 적을 사유. 표식이 하나도 없으면 `null` — 없는 각주를 만들지 않는다. */
export function evalBasisNote(basis: EvalBasis): string | null {
  if (basis === 'market') return null
  return '* 현재가를 가져오지 못해 매수가로 평가한 금액입니다(시세 평가 아님).'
}
