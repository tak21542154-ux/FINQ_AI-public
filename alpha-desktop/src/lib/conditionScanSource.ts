// PC — 조건검색 결과가 **어느 거래소 일봉으로** 돌았는지 (2026-09-11, 조각 ᶜ⁴ᵃ¹ᵃ)
//
// ★무엇이 빠져 있었나(소스로 셌다 — 추측 0건)★
// 조건검색 결과 머리줄은 `스캔 N종목 · 충족 M · 데이터 부족 제외 K` 까지만 적는다
// (`ConditionSearchPanel.tsx:1088`, 미충족 화면은 `:1214`). 그 숫자들이 **어느
// 거래소 캔들**을 훑어 나온 것인지는 응답에도 화면에도 0곳이었다.
//
// ★그런데 그 답은 하나로 고정돼 있다★ 조건검색의 코인 일봉 입구는
// `condition_engine._fetch_coin_candles` **한 벌**이고 그 안이
// `signal_scanner.UPBIT_BASE` 로 못박혀 있다(유니버스 스캔 · 배경 예열 ·
// 지정 종목 스캔 셋 다 그 함수를 부른다). 백테스트(`/api/backtest/simulate`)와
// 달리 요청에 거래소 칸이 **없다** — 즉 **빗썸·코인원 계좌 고객의 조건검색도
// 언제나 업비트 일봉으로 돈다.** 유니버스(거래대금 상위 200)도 업비트 KRW 마켓이라
// 빗썸에만 있는 코인은 애초에 후보에 들지 않는다.
//
// ★그래서 고객이 겪던 일★ 빗썸 계좌로 조건검색을 돌리면 제 거래소에 있는 종목이
// 결과에 한 건도 안 나오고, 나온 종목의 `스캔 시세` 도 제 거래소 값이 아니다.
// 화면이 그 말을 안 하면 고객은 조건식을 탓하며 값을 계속 고친다(§178).
//
// ★상수를 화면에 베끼지 않는다★ 값은 **백엔드가 에코한 것만** 쓴다
// (`condition_engine.COIN_CANDLE_EXCHANGE` → 응답 `coin_exchange`). 구버전 서버는
// 그 칸을 주지 않으므로 그때는 `null` 을 돌려 **줄을 안 그린다** — 지어내지 않는다.
// 이름표도 새로 만들지 않는다 — 호가창·백테스트가 쓰는 `KR_EXCHANGE_LABEL` 한 벌을
// 그대로 물어본다.

import { KR_EXCHANGE_LABEL } from '../api/coinmarket'

/**
 * 조건검색 결과 머리줄에 붙일 «어느 거래소 일봉인지» 한 조각. 모르면 `null`.
 *
 * @param coinExchange 백엔드가 에코한 `result.coin_exchange` 그대로.
 *
 * ★「캔들」이 아니라 「일봉」이다★ 백테스트는 주기를 요청이 정하지만
 * (`interval`), 조건검색은 `/candles/days` 고정이다 — 아는 만큼 더 적는다.
 *
 * ★모르는 id 는 지어내지 않는다★ 표에 없으면 서버가 준 글자를 그대로 적는다
 * (`brokerLabel` 과 같은 규칙 — 없는 한글 이름을 만들어 내지 않는다).
 */
export function conditionScanSourceNote(coinExchange?: string | null): string | null {
  const e = (coinExchange ?? '').toLowerCase().trim()
  if (!e) return null
  return `${KR_EXCHANGE_LABEL[e] ?? e} 일봉`
}

/**
 * 코인이 섞인 스캔에서, 결과가 비었을 때 덧붙이는 한 줄. 모르면 `null`.
 *
 * ★원인을 단정하지 않는다(§178)★ 「거래소 때문에 못 찾았다」고 하지 않는다 —
 * 조건이 정말 까다로워서 0건일 수도 있다. **훑은 범위가 무엇이었는지**만 적는다.
 */
export function conditionScanScopeNote(coinExchange?: string | null): string | null {
  const note = conditionScanSourceNote(coinExchange)
  if (!note) return null
  return `코인은 ${note}으로 훑었습니다 — 다른 거래소에만 있는 코인은 후보에 들지 않습니다.`
}
