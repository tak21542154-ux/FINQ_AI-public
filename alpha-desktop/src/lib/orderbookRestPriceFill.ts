// ─────────────────────────────────────────────────────────────────────────────
// 넓은 호가창이 직접 친 REST 응답의 **현재가를 버릴 것인가** 판정 — 순수 함수.
// (백로그 조각 ᵒᵇᵏ-c¹ᶜ²ᵃ¹ˣ)
//
// ★무엇이 고장나 있었나 (2026-09-17 · 소스로 셌다 · 추측 0건)★
// `OrderBook.tsx` 의 주식 갈래는 `fetchStockOrderbookResult` 를 10초마다 치면서
// 응답의 `current_price`·`price_source` 를 **둘 다 버리고** 단계(asks/bids)만 썼다.
// 밴드(현재가 표시)와 주문 폼 씨앗(`orderPriceSeed`)은 store 의
// `selectedStock.price` 만 본다. 그런데 종목을 **검색으로** 고르는 길
// (`StockInfoBar.tsx:300` `pick()`)은 `price: 0` 을 넣는다 — 숫자는 WS 틱이
// 나중에 채워 주기로 되어 있다.
// 그래서 브리지가 없는 클라우드 고객이 검색으로 종목을 고르면:
//   · 밴드는 `price === 0` 이라 `no_quote` 로 **아예 안 뜨고**,
//   · 주문 폼 가격 칸은 씨앗을 못 받아 비어 있고,
//   · 그런데 같은 화면의 멀티호가 셀은 **자기 REST 응답의 숫자를 보여 준다**
//     (`MultiOrderbook.tsx:288` `ob.current_price`).
// 한 화면이 같은 종목에 두 답을 한다(§178).
//
// ★그래서 «숫자만» 넘기지 않는다★ 멀티호가 더블클릭이 이미 정해 둔 규약 그대로,
// 숫자와 **그 숫자에 대한 서버의 말**(`price_source`)을 짝으로 넣는다
// (`MultiOrderbook.tsx:404`). 그래야 밴드가 「마지막 시세 — 마지막 거래일의
// 일봉 종가입니다」라고 말할 수 있다(`stockPriceLabel.ts`).
//
// ★WS 체결가를 덮지 않는다 — 이것이 이 파일의 존재 이유다★
// 같은 자리를 브리지/백엔드 WS 의 `handleQuote` 도 덮는다
// (`useBridgeWS.ts:95`·`useBackendWS.ts:209`). 그쪽이 훨씬 새 값이다.
// 10초 폴링이 그 위에 옛 REST 값을 덧쓰면 고객의 밴드가 **뒤로 간다.**
// 그래서 «우리가 마지막으로 써 넣은 값이 아직 그대로 있을 때만» 다시 쓴다 —
// 그 사이 누가 덮었으면 그 값은 우리 것이 아니므로 **영영 손대지 않는다.**
// (판정 열쇠를 «출처 칸»으로 삼지 않은 이유: 옛 서버는 `price_source` 를 안 보내
//  우리가 써 넣어도 그 칸이 `null` 이라, 출처로 주인을 가리면 우리가 쓴 값을
//  WS 값으로 오인해 그 뒤로 한 번도 갱신하지 못한다.)
// ─────────────────────────────────────────────────────────────────────────────

/** 우리가 마지막으로 store 에 써 넣은 값. 아직 아무것도 안 썼으면 `null`. */
export type RestPriceOwn = { code: string; price: number } | null

export type RestPriceFillInput = {
  /** 이 응답이 답한 종목코드(= 우리가 요청한 코드). */
  code: string
  /** 응답의 `current_price`. 0·음수·없음이면 '못 받았다' 다. */
  currentPrice?: number | null
  /** 응답의 `price_source`. 칸이 없는 옛 서버면 `undefined` → `null` 로 전한다. */
  priceSource?: string | null
  /** 지금 store 가 들고 있는 선택 종목(없으면 `null`). */
  selected: { code: string; price: number } | null
  /** 지금 store 의 출처 칸(`selectedStockPriceSource`). */
  selectedSource: string | null
  /** 우리가 마지막으로 써 넣은 값. */
  own: RestPriceOwn
}

export type RestPriceFillResult = {
  /** store 에 써 넣을 것인가. */
  write: boolean
  /** 쓸 값(써 넣을 때만 의미 있다). */
  price: number
  /** 그 값에 대한 서버의 말. 모르면 `null` — 지어내지 않는다(§178). */
  source: string | null
  /** 다음 회에 넘길 소유 기록. */
  own: RestPriceOwn
}

/** 실시세인가 — 유한한 양수만. `orderPriceSeed.isRealQuote` 와 같은 잣대다. */
function isRealQuote(price?: number | null): price is number {
  return typeof price === 'number' && Number.isFinite(price) && price > 0
}

function normSource(source?: string | null): string | null {
  if (typeof source !== 'string') return null
  const s = source.trim()
  return s === '' ? null : s
}

export function nextRestPriceFill(input: RestPriceFillInput): RestPriceFillResult {
  const { code, selected, own } = input
  const source = normSource(input.priceSource)
  const keep: RestPriceFillResult = { write: false, price: 0, source, own }

  // ⑴ 그 사이 고객이 다른 종목을 골랐다 — 남의 종목에 우리 숫자를 쓰지 않는다.
  //    소유 기록도 버린다(다른 종목의 값이라 다음 판정에 쓰면 안 된다).
  if (!selected || selected.code !== code) return { ...keep, own: null }

  // ⑵ 서버가 현재가를 못 줬다 — 0 을 「현재가」라 부르지 않는다(§178).
  if (!isRealQuote(input.currentPrice)) return keep

  // ⑶ store 에 이미 실시세가 있는데 **우리가 쓴 값이 아니다** → WS 틱이 주인이다.
  //    옛 REST 값으로 덮지 않는다.
  const mine = !!own && own.code === code && own.price === selected.price
  if (isRealQuote(selected.price) && !mine) return keep

  const price = input.currentPrice

  // ⑷ 값도 출처도 그대로면 쓰지 않는다 — 같은 값을 다시 넣어 헛렌더를 만들지 않는다.
  if (selected.price === price && input.selectedSource === source) {
    return { write: false, price, source, own: { code, price } }
  }

  return { write: true, price, source, own: { code, price } }
}
