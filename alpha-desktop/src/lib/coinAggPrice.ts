/**
 * 보유 코인 상세 표의 **단가 두 열**(`매수가`·`현재가`)을 한 행이 합친 보유 전체로
 * 잰다 (조각 ㋔⁸).
 *
 * ★무엇이 어긋나 있었나★
 * `UnifiedDashboard` 의 보유 코인 상세는 심볼 하나를 한 행으로 그리는데,
 * 그 행의 재료가 열마다 달랐다:
 *   · `보유 수량`   = 모든 인스턴스 holdings 의 **합**(`agg.reduce(+h.balance)`)
 *   · `평가금액`·`평가손익` = 도넛과 같은 심볼별 **합**(`s.value`·`s.pnl`)
 *   · `매수가`·`현재가` = 평가금액이 가장 큰 **한 건**(`agg.sort(...)[0]`)
 * 그래서 같은 코인을 업비트와 빗썸에 나눠 들고 있으면
 * **`평가금액 ÷ 보유 수량 ≠ 현재가`** 가 된다 — 고객이 화면에서 검산하면 안 맞는다.
 * 조각 ㋔⁶ 이 네 열에 `원` 을 붙인 뒤로는 셋 다 원이라 더 대놓고 안 맞아 보인다.
 *
 * ★그 조합이 실제로 만들어지는가 — 먼저 셌고, 답은 「만들어진다」★
 *   · 인스턴스 추가 화면은 이미 등록한 거래소를 걸러내지 않는다(`InstanceAddModal`).
 *   · `BROKERS` 의 원화 거래소는 셋이다 — 업비트·빗썸·코인원(`types/index.ts:143~145`).
 *   · 백엔드의 중복 검사는 **같은 broker_type + 같은 account_no** 만 막는다
 *     (`instance_manager.py:643~649`) — 거래소가 다르면 통과한다.
 *   · 대시보드는 코인 인스턴스 **전부**에 crypto-balance 를 부르고 심볼로 합친다.
 * 즉 업비트와 빗썸에 BTC 를 나눠 둔 고객에게 지금 그 행이 그대로 난다.
 *
 * ★고치는 방향 — 수량가중 평균★
 * 합계 옆에는 그 합계에 대응하는 단가가 서야 한다. 보유 건이 하나뿐이면
 * 가중평균은 그 값 자체라 **종전 화면과 한 글자도 다르지 않다**(흔한 경우는 변화 0).
 * 전부 시세로 평가된 행이면 `Σeval ÷ Σqty` 가 정확히 이 가중 현재가라
 * 고객의 검산이 맞아떨어진다.
 * 값이 바뀌는 행(두 곳 이상)에는 **무엇을 말하는 값인지 각주로 밝힌다**(§178).
 */

/** 판정에 필요한 최소 필드만 본다(`CryptoHolding` 부분집합). */
export interface AggPriceInput {
  balance: number
  avg_buy_price: number
  current_price: number
}

/** 이 행이 **두 곳 이상**의 보유를 합친 것인가 — 단가가 평균값임을 밝혀야 하는가. */
export function isAggregated(holdings: readonly AggPriceInput[]): boolean {
  return holdings.filter((h) => h.balance > 0).length >= 2
}

/**
 * 수량가중 평균 단가.
 * 값이 **있는 건만**(단가 > 0, 수량 > 0) 가중한다 — 0 은 '싸게 샀다' 가 아니라
 * 대개 '못 가져왔다' 이고(현재가 0 = 시세 조회 실패), 그것을 섞으면 평균이 내려가
 * 없는 값이 값에 스민다(§178). 가중할 건이 하나도 없으면 `null` — 화면은 `—`.
 */
function weighted(
  holdings: readonly AggPriceInput[],
  pick: (h: AggPriceInput) => number,
): number | null {
  let qty = 0
  let sum = 0
  for (const h of holdings) {
    const price = pick(h)
    if (!(h.balance > 0) || !(price > 0)) continue
    qty += h.balance
    sum += price * h.balance
  }
  return qty > 0 ? sum / qty : null
}

/** 수량가중 평균 매수가. 보유 건이 하나면 그 건의 매수가와 같다. */
export function aggBuyPrice(holdings: readonly AggPriceInput[]): number | null {
  return weighted(holdings, (h) => h.avg_buy_price)
}

/** 수량가중 평균 현재가. 전부 시세 평가면 `Σeval ÷ Σqty` 와 같은 값이다. */
export function aggCurrentPrice(holdings: readonly AggPriceInput[]): number | null {
  return weighted(holdings, (h) => h.current_price)
}

/** 행에 붙일 표식. 한 곳만 들고 있는 행에는 아무것도 붙이지 않는다. */
export function aggMark(holdings: readonly AggPriceInput[]): string | null {
  return isAggregated(holdings) ? '†' : null
}

/** 표 아래에 한 번 적을 사유. 표식이 하나도 없으면 `null` — 없는 각주를 만들지 않는다. */
export function aggNote(anyAggregated: boolean): string | null {
  if (!anyAggregated) return null
  return '† 두 곳 이상의 거래소 보유를 합친 행입니다. 보유 수량·평가금액·평가손익은 합계이고, 매수가·현재가는 수량가중 평균입니다.'
}
