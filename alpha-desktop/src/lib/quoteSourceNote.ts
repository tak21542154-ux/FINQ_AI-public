// ─────────────────────────────────────────────────────────────────────────────
// 「이 값을 준 거래소」 표기 판단 — 코인 차트 헤더 (백로그 조각 ㊸ · 2026-08-28)
//
// 글로벌 코인 화면은 한 패널 안에서 **두 라우트**를 쓴다.
//   · 캔들  `/api/futures/candles` — 아직 인스턴스 거래소 하나만 두드린다
//   · 시세  `/api/futures/ticker`  — 후보 거래소를 순서대로 두드린다(`fetchGlobalTickerAcross`)
// 그래서 값이 캔들과 **다른 거래소**에서 올 수 있다. 실제로 지금 운영이 그렇다
// (2026-08-28 실측: 바이낸스 티커 HTTP 500 / OKX 200).
//
// ★그때 아무 말도 안 하면 §178 위반이다★ 헤더는 `BTC (USDT) · binance` 라고 적혀
// 있는데 그 옆 가격이 OKX 값이면, 고객은 바이낸스 값을 보고 지정가를 정한다.
// 반대로 **같은 거래소면 적지 않는다** — 바로 옆에 이미 적혀 있어 같은 말을 두 번
// 하는 것이고, 좁은 패널에서 칸만 밀어낸다.
// ─────────────────────────────────────────────────────────────────────────────

import { exchangeDisplayName } from './quoteExchange'

/**
 * 헤더에 덧붙일 출처 이름. 덧붙일 것이 없으면 `null`(화면은 칸을 안 그린다).
 *
 * ★비교는 id 가 아니라 표시명으로 한다★ 백엔드는 무기한 선물에서 `binanceusdm`
 * 처럼 요청과 다른 id 를 밝힐 수 있는데, 화면에서 둘 다 `Binance` 로 보인다.
 * id 로 비교하면 `· binance` 옆에 `출처 Binance` 를 또 적게 된다 — 같은 말이다.
 */
export function quoteSourceNote(
  source: string | null | undefined,
  candleExchange: string | null | undefined,
): string | null {
  const shown = exchangeDisplayName(source)
  if (!shown) return null
  return shown === exchangeDisplayName(candleExchange) ? null : shown
}
