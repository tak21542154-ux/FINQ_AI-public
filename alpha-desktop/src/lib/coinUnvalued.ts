/**
 * 보유 코인 상세 표에서 **평가금액이 0 인 보유**를 어떻게 말할지 정한다 (조각 ㋔⁹).
 *
 * ★무엇이 어긋나 있었나 — 같은 행에서 분자와 분모의 모집단이 다르다★
 * 도넛 합산은 `if (h.eval_krw <= 0) continue` 로 **거르는데**, 같은 행의
 * `보유 수량` 은 `agg.reduce((a, h) => a + h.balance, 0)` 라 **안 거른다**.
 * 단가 두 열(㋔⁸ `coinAggPrice`)도 `price > 0` 인 건만 가중한다. 그래서
 * 평가 0 인 보유가 섞이면 수량만 늘고 금액은 안 늘어,
 * ㋔⁸ 이 맞춰 놓은 **`평가금액 ÷ 보유 수량 = 현재가`** 가 그 행에서만 다시 어긋난다.
 * 한 심볼이 **전부** 평가 0 이면 슬라이스 자체가 안 생겨 **그 코인이 표에서 사라진다** —
 * 고객이 실제로 들고 있는 수량이 화면에서 통째로 지워지는 쪽이 더 나쁘다.
 *
 * ★그런 보유를 백엔드가 실제로 내보내는가 — 먼저 셌고, 답은 「내보낸다」★
 * `instances.py` 의 `crypto-balance` 는 `qty <= 0` 만 거르고 평가를 이렇게 한다:
 *
 *   price      = await _coin_price(cur)          # `KRW-{코인}` 실패 시 0.0
 *   eval_price = price if price > 0 else avg     # 매수가 폴백
 *   eval_krw   = qty * eval_price
 *
 * 즉 **시세도 실패하고 매수가도 0** 이면 `balance > 0` 인데 `eval_krw == 0` 이다.
 * 매수가 0 은 어댑터 넷 다 실재한다 — 업비트는 에어드랍 코인의 `avg_buy_price` 로
 * `"0"` 을 주고(`upbit_adapter.py:158`), 빗썸은 `xcoin_last_{coin}` 키가 없으면
 * 0 이며(`bithumb_adapter.py:168`·`:177`), 코인원도 `average_price` 에 `or 0` 이다
 * (`coinone_adapter.py:225`). 그리고 KRW 마켓에 없는 코인(에어드랍·BTC 마켓 전용·
 * 상장폐지)은 시세 조회가 **항상** 실패한다.
 *
 * ★고치는 방향 — 수량을 줄이지 않는다★
 * 고객이 가진 수량을 화면에서 지우면 §178 위반이다. 여기서 하는 일은
 * **그 수량이 금액에 안 들어갔다는 것을 말하게 하는 것**뿐이고, 값은 하나도 안 바꾼다.
 */

/** 판정에 필요한 최소 필드만 본다(`CryptoHolding` 부분집합). */
export interface UnvaluedInput {
  balance: number
  eval_krw: number
}

/**
 * 이 행에서 **평가금액에 한 푼도 못 들어간 수량**의 합.
 * 없으면 `0` — 흔한 경우(전부 평가됨)에는 화면이 한 글자도 안 바뀐다.
 */
export function unvaluedQty(holdings: readonly UnvaluedInput[]): number {
  let qty = 0
  for (const h of holdings) {
    if (!(h.balance > 0)) continue
    if (h.eval_krw > 0) continue
    qty += h.balance
  }
  return qty
}

/** 이 행의 보유가 **전부** 평가 0 인가 — 그러면 도넛 슬라이스가 없어 표에서 사라진다. */
export function isAllUnvalued(holdings: readonly UnvaluedInput[]): boolean {
  const held = holdings.filter((h) => h.balance > 0)
  return held.length > 0 && held.every((h) => !(h.eval_krw > 0))
}

/** 수량 칸에 붙일 표식. 평가 못한 수량이 없으면 아무것도 붙이지 않는다. */
export function unvaluedMark(holdings: readonly UnvaluedInput[]): string | null {
  return unvaluedQty(holdings) > 0 ? '‡' : null
}

/** 표 아래에 한 번 적을 사유. 표식이 하나도 없으면 `null` — 없는 각주를 만들지 않는다. */
export function unvaluedNote(anyUnvalued: boolean): string | null {
  if (!anyUnvalued) return null
  return '‡ 시세와 매수가를 둘 다 가져오지 못해 평가하지 못한 수량이 포함된 행입니다. 그 수량은 평가금액·평가손익·단가에 들어가지 않습니다.'
}

/**
 * 평가 0 뿐이라 도넛 슬라이스가 안 생긴 심볼 — 표에 **수량만이라도** 그릴 행 (조각 ㋔⁹·㋔¹⁰).
 *
 * `drawn` 은 이미 도넛(=표 본문)에 그려지는 심볼이다. 그 밖에서 전부 평가 0 인 심볼만
 * 골라 심볼 오름차순으로 돌려준다. 금액은 지어내지 않는다 — 이 함수는 수량만 말한다(§178).
 */
export function unvaluedOnlyRows<T extends UnvaluedInput & { currency: string }>(
  holdings: readonly T[],
  drawn: ReadonlySet<string>,
): { currency: string; qty: number }[] {
  const bySym = new Map<string, T[]>()
  for (const h of holdings) {
    if (drawn.has(h.currency)) continue
    bySym.set(h.currency, [...(bySym.get(h.currency) ?? []), h])
  }
  return Array.from(bySym.entries())
    .filter(([, hs]) => isAllUnvalued(hs))
    .map(([currency, hs]) => ({ currency, qty: unvaluedQty(hs) }))
    .sort((a, b) => a.currency.localeCompare(b.currency))
}

/**
 * '보유 코인 상세' 표를 그릴지 (조각 ㋔¹⁰).
 *
 * ★도넛 게이트와 갈라야 한다★ 표는 종전에 도넛과 같은 `hasCoinHoldings` 하나로 켜졌다.
 * 그런데 도넛은 `eval_krw <= 0` 을 거르므로 **평가된 코인이 하나도 없으면 슬라이스가 0** 이고,
 * 그러면 표 블록 전체가 안 그려져 위 `unvaluedOnlyRows` 가 되살린 행이 화면에 못 닿는다.
 * 즉 에어드랍 토큰만 든 고객에게는 **가진 코인이 대시보드에서 통째로 사라진다.**
 * 도넛은 값이 0 이라 그릴 수 없으니 종전대로 자산군 폴백을 두고, **표만 따로 켠다.**
 */
export function showCoinTable(drawnSliceCount: number, unvaluedRowCount: number): boolean {
  return drawnSliceCount > 0 || unvaluedRowCount > 0
}

/**
 * '자산 배분' 도넛이 **코인별이 아니라 자산군(또는 빈 상태)으로 폴백했을 때** 그 사유 (조각 ㋔¹¹).
 *
 * ★무엇이 어긋나 있었나 — 표와 도넛이 서로 다른 말을 하는데 아무도 설명하지 않는다★
 * ㋔¹⁰(`48046d5f0`)이 표 게이트를 도넛 게이트에서 갈라낸 뒤, 평가된 코인이 하나도 없는
 * 고객은 이런 화면을 본다:
 *   · '보유 코인 상세' 표 — 코인이 **있다**(수량만, 금액은 `—`).
 *   · 바로 위 '자산 배분' 도넛 — 코인 슬라이스가 **없다**(자산군 폴백 또는 '보유 자산이 없습니다').
 * 도넛을 억지로 그리는 것은 ㋔¹⁰ 이 금지했고 값이 0 이라 옳지도 않다. 남은 것은
 * **없는 이유를 말해 주는 것**이다(§178 — 없는 것을 없다고 말한다).
 *
 * ★표 아래 `‡` 각주와 같은 말을 두 번 하지 않는다★
 * `unvaluedNote` 는 **왜 평가를 못 했는지**(시세·매수가를 둘 다 못 가져왔다)를 말한다.
 * 여기서 말하는 것은 **그래서 이 도넛에 안 들어갔다는 것과, 수량은 어디 있는지**뿐이다.
 * 사유 문장을 새로 만들지 않고 표를 가리킨다.
 *
 * @param unvaluedRowCount `unvaluedOnlyRows()` 가 되살린 코인 종수.
 *        0 이면 `null` — 코인을 안 가진 고객의 화면은 한 글자도 안 바뀐다.
 */
export function coinDonutFallbackNote(unvaluedRowCount: number): string | null {
  if (!(unvaluedRowCount > 0)) return null
  return `평가하지 못한 코인 ${unvaluedRowCount}종은 이 비중에 들어가지 않았습니다 — 수량은 아래 '보유 코인 상세' 표에 있습니다.`
}

/**
 * 보유가 **전부** 평가 0 이라 도넛을 아예 못 그릴 때의 머리말 (조각 ㋔¹¹).
 * 종전에는 이 갈래가 무조건 '보유 자산이 없습니다.' 였는데, 그 고객은 코인을 **가지고 있다** —
 * 아래 표가 바로 그 수량을 찍고 있으므로 화면 두 곳이 서로 모순됐다(§178).
 */
export function emptyDonutHeadline(unvaluedRowCount: number): string {
  return unvaluedRowCount > 0 ? '코인별 비중을 낼 수 없습니다.' : '보유 자산이 없습니다.'
}

/**
 * 평가 0 뿐인 심볼을 **계좌 정산 통화별로** 고른다 (조각 ㋿¹¹² — BACKLOG 의 ㋿¹¹¹″).
 *
 * ★왜 통화를 봐야 하나 — 위 `unvaluedOnlyRows` 를 전건에 한 번 돌리면 수량이 사라진다★
 * 조각 ㋿¹¹¹ 이 '보유 코인 상세' 표 본문을 통화별로 가른 뒤, 한 행의 수량 칸은
 * **그 통화의 보유만** 합산한다. 그런데 `drawn`(=이미 그려지는 심볼) 을 통화를 안 보는
 * 합집합으로 넘기면, 업비트에서 평가된 심볼이 바이낸스에서는 전부 평가 0 인 고객의
 * **바이낸스 수량이 어느 행에도 안 잡힌다** — 원화 행은 원화 보유만 세고, 이 함수는
 * `drawn.has(심볼)` 이라 건너뛴다. 이 파일 머리 주석이 못박은 「고객이 가진 수량을
 * 화면에서 지우지 않는다(§178)」 가 바로 그 자리에서 깨진다.
 *
 * ★같은 원인이 화면에서 둘로 보인다★ 통화를 안 보고 고른 행은 그릴 자리도 없다 —
 * 통화 묶음 바깥, 표 맨 아래에 머리 행 없이 붙어 **마지막 묶음(달러 계좌)에 딸린 것처럼**
 * 읽혔다. 통화별로 고르면 그 행이 제 묶음 안으로 들어가 자리 문제도 함께 없어진다.
 *
 * ★통화가 하나인 고객은 결과가 종전과 같다★ 그때 `drawn` 합집합과 그 통화의 `drawn` 이
 * 같은 집합이고 보유도 전건이라, 이 함수는 `unvaluedOnlyRows` 한 번과 같은 배열을 낸다.
 *
 * @param byCurrency 통화별 보유(`UnifiedDashboard.coinHoldingsByCurrency` — 판정은 `scheduledCurrency`).
 * @param drawn      통화별로 **그 묶음에 실제로 그려지는** 심볼 집합.
 * @returns 행이 있는 통화만, 원화 먼저. 각 `rows` 는 `unvaluedOnlyRows` 와 같은 모양이다.
 */
export function unvaluedOnlyRowsByCurrency<T extends UnvaluedInput & { currency: string }>(
  byCurrency: Readonly<Record<'KRW' | 'USD', readonly T[]>>,
  drawn: Readonly<Record<'KRW' | 'USD', ReadonlySet<string>>>,
): { settle: 'KRW' | 'USD'; rows: { currency: string; qty: number }[] }[] {
  const out: { settle: 'KRW' | 'USD'; rows: { currency: string; qty: number }[] }[] = []
  // 통화 순서는 도넛·「총 평가금액」 타일과 같다 — 원화 먼저.
  for (const settle of ['KRW', 'USD'] as const) {
    const rows = unvaluedOnlyRows<T>(byCurrency[settle] ?? [], drawn[settle] ?? new Set())
    if (rows.length > 0) out.push({ settle, rows })
  }
  return out
}

/**
 * 표 아래 각주·도넛 폴백 사유가 말하는 **「평가하지 못한 코인 N종」의 N** (조각 ㋿¹¹²).
 *
 * ★행 수가 아니라 종수다★ 같은 에어드랍 토큰을 업비트·바이낸스 양쪽에 들면 행은 둘인데
 * 코인은 한 종이다. 행 수를 그대로 적으면 없는 코인을 있다고 말한다(§178).
 */
export function unvaluedSymbolCount(
  groups: readonly { rows: readonly { currency: string }[] }[],
): number {
  const syms = new Set<string>()
  for (const g of groups) for (const r of g.rows) syms.add(r.currency)
  return syms.size
}
