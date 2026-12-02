// 호가창 가운데 **현재가 밴드**가 무엇을 적을지 — 화면과 분리한 순수 판정.
//
// ★수정 전에 실제로 있었던 것(소스로 셌다 · §178)★
// `OrderBook.tsx:130` 은 밴드 숫자를 `selectedStock?.price ?? 0` 하나로만 잡았다.
// 주식은 그 칸이 채워진다(브리지 WS `useBridgeWS:109` · 백엔드 WS `useBackendWS:255` ·
// 호가 REST 되쓰기 `OrderBook:235`). 그런데 **코인은 그 칸을 채우는 자리가 0곳**이다 —
// `setSelectedStock` 호출부 여덟 곳 어디에도 코인 틱 경로가 없고, 그 사실은
// `lib/coinHeadQuote.ts`·`lib/coinHeadFallbackPrice.ts`·`StockInfoBar:153` 이
// 이미 「코인에서 그 칸은 구조적으로 언제나 `0`」 이라고 못박아 두었다.
//
// 그 결과 코인 호가창은 **진짜 호가 30줄을 그린 채** 그 한가운데에
// 파란 굵은 글씨로 「0  현재가」를 적었다(`formatCoinPrice(0)` → `'0'`).
// 고객은 그 값을 현재가로 읽고, 이 패널의 호가 줄을 클릭하면 전략매매 진입가가 된다.
// 받은 적 없는 값을 측정값처럼 적는 것은 §178 위반이다 — 웹에서 같은 병을 세 번
// 닫았다(멀티호가 `ᵈʳᵛ-ᵐᵘˡᵗⁱᵒᵇᶻᵉʳᵒ` · 주식 호가창 `ᵈʳᵛ-ᵒᵇᵏᵉˣ` · 코인 매매화면
// `ᵈʳᵛ-ᶜʰᵈᵏᶻᵉʳᵒ`). PC 호가창의 코인 갈래만 남아 있었다.
//
// ★새 요청을 0건 늘린다★ 같은 화면(`TradingScreen`)의 머리(`StockInfoBar`)가
// 이미 `/api/crypto/ticker/{market}` 을 5초마다 쳐서 받은 값을 스토어의 별도 칸
// (`coinHeadPrice`)에 둔다. 밴드는 그 칸을 읽을 뿐이다 — 한 화면이 두 답을 하지
// 않게 하는 것이 이 파일의 목적이고, 쓸 수 있는지의 판정은 이미 한 벌로 있는
// `coinHeadFallbackPrice`(종목 일치·통화 일치·양수)를 **그대로** 쓴다.
//
// ★`selectedStock.price` 는 여전히 안 채운다★ 그 칸을 채우면 `orderPriceSeed` 가
// 고객이 치지도 않은 숫자를 주문 지정가 칸에 박는다(`coinHeadQuote.ts` 의 결정).

import { coinHeadFallbackPrice, type CoinHeadPriceMemo } from './coinHeadFallbackPrice'
import { PRICE_BAND_LABEL } from './stockPriceLabel'

/** 호가창이 지금 그리는 시장. `OrderBook.tsx` 의 `mode` 와 같은 한 벌이다. */
export type OrderbookBandMode = 'stock' | 'coin_kr' | 'coin_global'

/** 값을 못 받은 회에 숫자 자리에 적는 글자. 「0」이라고 적지 않는다. */
export const PRICE_BAND_NO_PRICE_TEXT = '—'

/** 값을 못 받은 회의 이름표. 「현재가」라고 단정하지 않는다. */
export const PRICE_BAND_NO_PRICE_LABEL = '현재가 미수신'

/** 그 이름표에 마우스를 올렸을 때의 한 줄 — **왜** 비어 있는지만 말한다. */
export const PRICE_BAND_NO_PRICE_TITLE =
  '코인 현재가를 아직 받지 못했습니다 — 위 시세 바가 값을 받으면 여기에도 같은 값이 표시됩니다. 호가는 받은 그대로입니다.'

export interface OrderbookBandView {
  /** 밴드에 그릴 숫자. `null` 이면 숫자가 **없다** — 호출부가 `PRICE_BAND_NO_PRICE_TEXT` 를 그린다. */
  price: number | null
  /** 숫자 옆 이름표. */
  label: string
  /** 이름표 `title`. 없으면 `null`. */
  title: string | null
}

export interface OrderbookBandInput {
  mode: OrderbookBandMode
  /** 주식 갈래의 숫자 — `selectedStock.price`. 주식은 한 글자도 바뀌지 않는다. */
  stockPrice: number
  /** 주식 갈래의 이름표 — `stockPriceLabel()` 결과 그대로. */
  stockLabel: { text: string; title: string | null }
  /** 머리 시세가 스토어에 남긴 자취(`useAppStore.coinHeadPrice`). */
  coinMemo: CoinHeadPriceMemo | null | undefined
  /** 지금 고른 종목코드. 자취가 남의 종목 것이면 쓰지 않는다. */
  code?: string | null
}

/** 코인 갈래가 머리 시세를 쓸 때 맞춰야 하는 통화. 밴드 표기 자릿수와 같은 기준이다. */
export function orderbookBandCurrency(mode: OrderbookBandMode): 'KRW' | 'USDT' | null {
  if (mode === 'coin_kr') return 'KRW'
  if (mode === 'coin_global') return 'USDT'
  return null
}

export function orderbookPriceBand(input: OrderbookBandInput): OrderbookBandView {
  const currency = orderbookBandCurrency(input.mode)
  // 주식 갈래는 **종전 그대로** 다 — 출처 이름표까지 `stockPriceLabel` 이 정한 것을 쓴다.
  if (currency === null) {
    return { price: input.stockPrice, label: input.stockLabel.text, title: input.stockLabel.title }
  }
  const px = coinHeadFallbackPrice(input.coinMemo, { code: input.code, quote: currency })
  if (px > 0) return { price: px, label: PRICE_BAND_LABEL, title: null }
  return { price: null, label: PRICE_BAND_NO_PRICE_LABEL, title: PRICE_BAND_NO_PRICE_TITLE }
}
