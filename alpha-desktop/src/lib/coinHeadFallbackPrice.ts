// 코인 주문패널이 «지정가 칸이 비었을 때» 기준으로 삼을 현재가 — 한 벌.
//
// ★왜 이 파일이 있는가(근거: 소스로 셌다)★
// `CoinOrderPanel` 의 [10/25/50/100%] 와 [▲]/[▼] 는 지정가 칸이 비면
// `selectedStock?.price` 로 떨어진다(`:125`·`:625`). 그런데 **코인에서 그 칸은
// 구조적으로 언제나 `0`** 이다 — `setSelectedStock` 8개 호출부 어디에도 코인 틱
// 경로가 없다는 사실을 `lib/coinHeadQuote.ts` 주석이 이미 못박아 두었다.
// 그 결과 고객 화면은 스스로 모순된 말을 했다: 같은 화면 **머리**(`StockInfoBar`)가
// 「110,997,000 KRW」를 또렷이 그리는 동안, 바로 아래 % 버튼은
// 「현재가를 아직 받지 못했습니다」(`COIN_PCT_NO_PRICE_NOTE`) 라고 답했다.
// 위쪽이 이미 받은 값을 아래쪽이 «못 받았다» 고 말하는 것은 §178 위반이다.
//
// ★스토어의 `selectedStock.price` 를 채우지 **않는** 이유★
// `coinHeadQuote.ts` 가 적어 둔 결정을 그대로 지킨다 — 그 칸을 채우면
// `orderPriceSeed`(`CoinOrderPanel:91`)가 지정가 칸을 **자동으로** 채운다.
// 표시를 고치자고 고객이 치지도 않은 숫자를 주문 폼에 미리 박아 넣지 않는다.
// 그래서 값은 **별도 칸**(`useAppStore.coinHeadPrice`)에 두고, 고객이 **직접 누른**
// 두 컨트롤(% · ▲▼)만 이 문을 통해 읽는다.
//
// ★통화가 다르면 쓰지 않는다★ 머리 시세는 글로벌 인스턴스에서 **USDT** 다
// (`CoinHeadQuoteView.currency`). % 버튼의 예산(`budget`)은 계좌 통화이므로,
// 통화가 다른 두 수를 나누면 수량이 통째로 틀린다(원화 잔고 ÷ USDT 가격).
// 그래서 통화가 일치하는 회에만 값을 낸다 — 아니면 예전 그대로 「못 받았다」다.

/** 머리 시세가 스토어에 남긴 자취. 어느 종목·어느 통화의 값인지를 값과 **함께** 든다. */
export interface CoinHeadPriceMemo {
  /** 이 값이 속한 종목코드. 종목이 바뀌면 남의 값이 된다. */
  code: string
  /** 현재가. `0`·비수치는 애초에 담기지 않는다(`coinHeadQuote` 가 이미 걸렀다). */
  price: number
  /** 값의 통화. 계좌 통화와 다르면 쓰지 않는다. */
  currency: 'KRW' | 'USDT'
}

/**
 * 지정가 칸이 비었을 때 쓸 현재가. **쓸 수 없으면 `0`** 이다 —
 * 호출부의 종전 판정(`price <= 0` → 사유)을 그대로 통과시키기 위해서다(§178).
 */
export function coinHeadFallbackPrice(
  memo: CoinHeadPriceMemo | null | undefined,
  at: { code?: string | null; quote?: string | null },
): number {
  if (!memo) return 0
  const code = at.code?.trim()
  // 종목을 안 골랐거나 자취가 **다른 종목** 것이면 쓰지 않는다.
  if (!code || memo.code !== code) return 0
  // 통화가 다르면 쓰지 않는다 — 위 주석의 이유다.
  if (!at.quote || memo.currency !== at.quote) return 0
  if (typeof memo.price !== 'number' || !Number.isFinite(memo.price) || memo.price <= 0) return 0
  return memo.price
}
