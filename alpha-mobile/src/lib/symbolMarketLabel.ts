/**
 * 코인 종목이 검색 목록에 **어느 시장으로 적히는지**(글로벌 USDT · 국내 원화).
 *
 * ★왜 필요한가 — 목록은 종목을 고르기 '전' 화면이다★
 * 시세를 받는 쪽(`hooks/useLivePrice.ts` + `lib/quoteExchange.ts`)은 후보 거래소를
 * 순서대로 두드리고(`binance` → `okx`), **응답이 스스로 밝힌 거래소**를 화면에 적는다.
 * 어느 거래소가 답할지는 그 순간에야 정해진다 — 2026-08-28 09:4x KST 운영 실측에서
 * 바이낸스 공개 호출은 셋 다 HTTP 500 이었고 OKX 가 값을 줬다(그 실측은
 * `lib/quoteExchange.ts` 머리에 그대로 적혀 있다).
 *
 * 그런데 검색 목록은 `src/data/symbols.ts` 의 `market: 'Binance'` ·
 * `'Binance Futures'` 를 그대로 찍고 있었다(`ui/StockSearchModal.tsx:199`).
 * 값은 OKX 에서 오는데 목록은 바이낸스라고 말한다 — 다른 거래소의 값을 그 거래소
 * 것이라고 말하는 것과 같은 종류의 거짓이다(§178).
 *
 * ★그래서 목록은 거래소를 적지 않는다 — '시장' 을 적는다★
 * 거래소는 모르지만 **시장은 안다**. `BTC/USDT` 는 USDT 로 값을 매기는 현물이고,
 * 같은 코드의 무기한 계약은 USDT 무기한이다. 이건 종목 코드와 자산군에서 곧바로
 * 나오는 사실이라 지어내는 것이 아니다. 거래소는 값이 붙은 뒤 시세 화면이
 * `exchangeDisplayName(응답의 exchange)` 로 밝힌다 — 그 자리는 이미 참이다.
 */

/** 코인 현물(USDT 마켓) 종목의 시장 라벨. */
export const GLOBAL_SPOT_MARKET = 'USDT 현물'

/** 코인 무기한 선물(USDT 마진) 종목의 시장 라벨. */
export const GLOBAL_PERP_MARKET = 'USDT 무기한'

/**
 * 국내 코인(원화 마켓) 종목의 시장 라벨. (2026-09-11, 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵇ)
 *
 * ★예전에는 여기도 거래소 이름(`'Upbit'`)이었다 — 그리고 그건 더 이상 참이 아니다★
 * 시세 탭의 국내 코인 갈래는 이제 고객이 코인 홈에서 고른 거래소를 두드린다
 * (`lib/cryptoKrVenue.ts` — 조각 ᵇ⁵). 즉 빗썸을 고른 고객은 「Upbit」 이라고
 * 적힌 줄을 눌러 **빗썸** 시세와 빗썸 호가를 본다. 목록이 거래소를 지목하는 순간
 * 글로벌 갈래가 겪었던 그 거짓(§178)이 국내 갈래에서 되풀이된다.
 *
 * ★2026-09-11 운영 실측 — 세 거래소가 모두 값을 준다★ `api.krai.co.kr` 에
 * `?exchange=` 를 붙여 재 보니 upbit·bithumb·coinone 이 시세 200, 호가 15단계를
 * 각각 돌려줬고 **호가 첫 줄 값이 셋 다 달랐다**(BTC 105,482,000 / 105,427,000 /
 * 105,400,000). 어느 거래소인지는 목록이 알 수 없고, 값도 실제로 갈린다.
 *
 * ★그래도 시장은 안다★ `KRW-BTC` 는 원화로 값을 매기는 국내 코인이다. 이건
 * 종목 코드에서 곧바로 나오는 사실이라 지어내는 것이 아니다. 거래소는 값이 붙은 뒤
 * 시세 화면이 「출처 빗썸」 배지로 밝힌다 — 그 자리는 이미 참이다.
 */
export const CRYPTO_KR_MARKET = '원화 마켓'

/**
 * 자산군 → **거래소를 지목하지 않는** 코인 시장 라벨. 코인이 아니면 `null`.
 *
 * ★모르면 말하지 않는다★ 국내주식·해외주식은 종목이 상장된 시장이 하나로 정해져
 * 있어(`KOSPI`·`NASDAQ`) 종목표가 적어 둔 값이 그대로 참이다. 그쪽은 여기서
 * 손대지 않는다.
 */
export function globalMarketLabel(assetClass: string): string | null {
  if (assetClass === 'spot') return GLOBAL_SPOT_MARKET
  if (assetClass === 'futures') return GLOBAL_PERP_MARKET
  if (assetClass === 'crypto') return CRYPTO_KR_MARKET
  return null
}
