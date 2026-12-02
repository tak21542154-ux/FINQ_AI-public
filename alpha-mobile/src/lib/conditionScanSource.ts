// 폰 — 조건검색 결과가 **어느 거래소 일봉으로** 돌았는지
//
// (2026-09-11, 조각 ᶜ⁴ᵃ¹ᵃ¹ — PC 회차 `432cd0ef3` 의 폰 짝)
//
// ★무엇이 빠져 있었나(소스로 셌다 — 추측 0건)★ 폰 조건검색 결과 머리줄은
// `<유니버스> N종목 중 M종목 충족 · 데이터 부족 K종목 제외` 까지만 적는다
// (`app/condition-search.tsx:918`). 0건 화면도 「N종목을 확인했지만 모든 조건(AND)을
// 함께 만족한 종목이 없습니다.」뿐이다. 그 숫자들이 **어느 거래소 캔들**을 훑어
// 나온 것인지는 폰 전체에 0곳이었다(`alpha-mobile` 에 `coin_exchange` 0건).
//
// ★그런데 그 답은 하나로 고정돼 있다★ 조건검색의 코인 일봉 입구는 백엔드
// `condition_engine._fetch_coin_candles` **한 벌**이고 그 안이
// `signal_scanner.UPBIT_BASE` 로 못박혀 있다. 백테스트(`/api/backtest/simulate`)와
// 달리 요청에 거래소 칸이 **없다** — 즉 **빗썸·코인원 계좌 고객의 조건검색도 언제나
// 업비트 일봉으로 돈다.** 유니버스(거래대금 상위 200)도 업비트 KRW 마켓이라
// 빗썸에만 있는 197종(조각 ᶜ 실측)은 애초에 후보에 들지 않는다.
//
// ★그래서 고객이 겪던 일★ 빗썸 계좌로 조건검색을 돌리면 제 거래소에 있는 종목이
// 결과에 한 건도 안 나오고, 나온 종목의 `스캔 시세` 도 제 거래소 값이 아니다.
// 화면이 그 말을 안 하면 고객은 조건식을 탓하며 값을 계속 고친다(§178).
//
// ★상수를 화면에 베끼지 않는다★ 값은 **백엔드가 에코한 것만** 쓴다
// (`condition_engine.COIN_CANDLE_EXCHANGE` → 응답 `coin_exchange`). 구버전 서버는
// 그 칸을 주지 않으므로 그때는 `null` 을 돌려 **줄을 안 그린다** — 지어내지 않는다.
//
// ★이름표를 폰에 새로 적지 않는다★ PC 는 `api/coinmarket.KR_EXCHANGE_LABEL` 을
// 물어보는데 폰에는 그 표 사본이 **0건**이고 `brokerLabel()` 한 벌이 같은 사실을
// 이미 들고 있다(`BROKERS` 가 업비트·빗썸·코인원을 그 이름으로 들고 있고, 모르는
// id 는 지어내지 않고 그대로 적는다). 표를 한 벌 더 적으면 백로그 ㋐ 가 센 자리
// (사본이 조용히 어긋나는 자리)를 폰에 또 만드는 것이 된다 — `backtestExchange.ts`
// 가 이미 같은 이유로 `brokerLabel` 을 물었고, 이 파일도 그 한 벌을 그대로 쓴다.

import { brokerLabel } from './brokerLabel';

/**
 * 조건검색 결과 머리줄에 붙일 «어느 거래소 일봉인지» 한 조각. 모르면 `null`.
 *
 * @param coinExchange 백엔드가 에코한 `result.coin_exchange` 그대로.
 *
 * ★「캔들」이 아니라 「일봉」이다★ 백테스트는 주기를 요청이 정하지만(`interval`),
 * 조건검색은 `/candles/days` 고정이다 — 아는 만큼 더 적는다. PC 와 같은 말이다.
 *
 * ★모르는 id 는 지어내지 않는다★ 이름표에 없으면 서버가 준 글자를 그대로 적는다.
 */
export function conditionScanSourceNote(coinExchange?: string | null): string | null {
  const e = (coinExchange ?? '').toLowerCase().trim();
  if (!e) return null;
  return `${brokerLabel(e)} 일봉`;
}

/**
 * 코인이 섞인 스캔에서, 결과가 비었을 때 덧붙이는 한 줄. 모르면 `null`.
 *
 * ★원인을 단정하지 않는다(§178)★ 「거래소 때문에 못 찾았다」고 하지 않는다 —
 * 조건이 정말 까다로워서 0건일 수도 있다. **훑은 범위가 무엇이었는지**만 적는다.
 *
 * ★PC 와 문구가 한 벌이다★ `alpha-desktop/src/lib/conditionScanSource.ts` 와
 * 같은 문장이어야 한다 — 갈리면 같은 화면이 앱마다 다른 말을 한다(테스트가 못박는다).
 */
export function conditionScanScopeNote(coinExchange?: string | null): string | null {
  const note = conditionScanSourceNote(coinExchange);
  if (!note) return null;
  return `코인은 ${note}으로 훑었습니다 — 다른 거래소에만 있는 코인은 후보에 들지 않습니다.`;
}
