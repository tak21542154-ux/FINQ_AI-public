/**
 * coinRowVenue — '보유 코인 상세' 표의 한 행이 **어느 거래소**의 보유인지.
 *
 * ★고치기 전에 있던 것(2026-09-10 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵃ¹ 이 실측)★
 *   PC 통합 대시보드의 이 표는 코인 인스턴스 전부의 `holdings` 를 **심볼별로 합쳐**
 *   한 행으로 그린다(`UnifiedDashboard` 의 `coinDonut`). 갈라 놓는 기준은 통화
 *   (KRW/USD — 조각 ㋿¹¹¹)뿐이라, 업비트와 빗썸에 코인을 나눠 든 고객의 화면은
 *   **어느 거래소 것인지 한 글자도 말하지 않았다.**
 *   ★반쯤은 이미 말하고 있었다★ 합쳐진 행에는 `†` 표식이 붙고 각주가
 *   「두 곳 이상의 거래소 보유를 합친 행입니다」라고 적는다(`coinAggPrice.aggNote`).
 *   즉 화면은 **합쳤다는 사실은 말하면서 어디를 합쳤는지는 안 말했다.**
 *   합치지 않은 행(업비트에 BTC, 빗썸에 ETH)은 표식조차 없어 더 알 수 없었다.
 *   같은 결함을 폰에서 먼저 고쳤다(조각 `cf828933a` — 「총 평가자산 · 빗썸」).
 *
 * ★거래소가 한 곳뿐인 고객은 한 픽셀도 바뀌지 않는다★ 그 화면에는 갈릴 것이
 *   없어 적어 봐야 모든 행에 같은 말이 반복될 뿐이다. `allVenues` 가 2 미만이면
 *   이 함수는 `null` 을 돌려주고 표의 DOM 이 종전 그대로다.
 *
 * ★이름을 지어내지 않는다(§178)★ 코드→이름은 PC 가 이미 쓰는 `brokerLabel` 한 벌을
 *   호출부에서 넘겨 받는다. 모르는 코드는 그 함수가 코드를 그대로 돌려준다.
 */

/** 이 판정이 실제로 읽는 칸만 요구한다 — 보유 행에 얹은 거래소 코드 하나. */
export type VenueHolding = { venue?: string | null }

/**
 * 보유 목록에 실제로 등장하는 거래소 코드 — 중복 없이, **처음 나온 순서**로.
 * 빈 값·공백뿐인 값은 「모른다」이므로 세지 않는다(빈 이름을 화면에 적지 않기 위해서).
 */
export function venueCodes(holdings: readonly VenueHolding[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const h of holdings) {
    const code = (h?.venue ?? '').trim()
    if (!code || seen.has(code)) continue
    seen.add(code)
    out.push(code)
  }
  return out
}

/**
 * 행 아래에 붙일 한 줄. 적을 것이 없으면 `null`(없는 줄을 만들지 않는다).
 *
 * @param rowHoldings 이 행이 합친 보유들(호출부가 이미 통화·심볼로 거른 그 배열).
 * @param allVenues   표 전체가 그리는 거래소 코드 — 2 미만이면 갈릴 것이 없어 `null`.
 * @param label       코드→사람이 읽는 이름. PC 의 `brokerLabel` 한 벌을 그대로 넘긴다.
 */
export function coinRowVenueText(
  rowHoldings: readonly VenueHolding[],
  allVenues: readonly string[],
  label: (code: string) => string,
): string | null {
  if (allVenues.length < 2) return null
  const codes = venueCodes(rowHoldings)
  if (codes.length === 0) return null
  return codes.map((c) => label(c)).join(' · ')
}

/**
 * 코인 도넛 한 개(= 한 통화)가 **어느 거래소의 보유를 그린 것인지** 적는 각주.
 *
 * ★고치기 전에 있던 것(2026-09-10 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵃ¹ᵇ 가 실측)★
 *   `UnifiedDashboard` 의 코인 도넛은 코인 인스턴스 **전부**의 보유를 심볼별로 합쳐
 *   링·범례·중앙 금액을 그린다. 갈라 놓는 기준은 통화(KRW/USD — 조각 ㋿¹¹⁰)뿐이라,
 *   업비트와 빗썸에 코인을 나눠 든 고객은 「BTC 62%」가 **두 거래소를 합친 비중**인지
 *   한 거래소 것인지 알 길이 없었다. 바로 아래 표는 같은 회차(`e295b4596`)에서
 *   행마다 거래소를 적게 됐는데, 그 위 도넛만 침묵해 한 화면이 서로 다른 말을 했다.
 *
 * ★머리줄이 아니라 각주에 적는다★ 머리말(`title`)은 한 줄 폭이 정해져 있어 거래소가
 *   늘면 잘린다. `AssetAllocationChart` 의 `note` 자리는 이미 줄바꿈하는 문단이고
 *   (통화 사유 `DONUT_SPLIT_NOTE`·코인 폴백 사유가 쓰던 그 자리다), 도넛 기하·중앙
 *   글자·최소폭(26rem)에 영향을 주지 않는다.
 *
 * ★거래소가 한 곳뿐인 고객은 한 픽셀도 바뀌지 않는다★ `allVenues` 가 2 미만이면
 *   `coinRowVenueText` 와 **같은 게이트**로 `null` 을 돌려준다 — 표가 침묵하는 화면에서
 *   도넛만 떠들지 않는다(둘의 규약이 갈리면 고객은 그 차이를 뜻으로 읽는다).
 *
 * ★「합쳤다」를 함부로 말하지 않는다(§178)★ 이 도넛에 실제로 들어간 거래소가 하나면
 *   합친 것이 아니므로 「…만 그립니다」라고 적는다. 화면에 거래소가 둘 이상이어도
 *   원화 도넛에는 업비트뿐일 수 있다 — 그때 「합쳤다」는 거짓이다.
 *
 * @param drawnHoldings 이 도넛이 **실제로 그린** 보유들. 호출부가 통화로 거르고
 *                      평가액 0(조각이 안 생기는 건)을 뺀 뒤 넘긴다.
 * @param allVenues     화면 전체가 아는 거래소 코드 — 2 미만이면 `null`.
 * @param label         코드→사람이 읽는 이름. PC 의 `brokerLabel` 한 벌 그대로다.
 */
export function coinDonutVenueNote(
  drawnHoldings: readonly VenueHolding[],
  allVenues: readonly string[],
  label: (code: string) => string,
): string | null {
  const text = coinRowVenueText(drawnHoldings, allVenues, label)
  if (text === null) return null
  return venueCodes(drawnHoldings).length > 1
    ? `이 비중은 ${text} 보유를 합친 값입니다.`
    : `이 비중은 ${text} 보유만 그립니다.`
}
