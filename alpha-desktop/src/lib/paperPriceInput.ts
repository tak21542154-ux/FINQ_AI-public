import type { PaperMarket } from '../api/backend'
import { coinPriceFractionDigits, usdtPriceFractionDigits } from './coinPriceText'

/**
 * 모의투자 주문가 자동채움 — 현재가를 **입력칸에 넣을 수 있는 숫자 문자열**로.
 *
 * ★수정 전에 실제로 있었던 것★
 * `PaperTradingPanel.tsx:267` 이 종목을 고를 때마다
 * `setPrice(String(Math.round(q.price)))` 로 채웠다 — **자산군을 가리지 않고 정수**다.
 * 같은 파일 `:293` 주석은 「가격은 자산군을 가리지 않고 소수를 허용한다 —
 * 해외주식 309.35 처럼 소수점이 있는 가격이 정상이고, `parseInt` 로 받으면 309 로
 * 잘린다」 며 **제출 경로는 이미 고쳐 두었는데 채우는 쪽만 남아 있었다.**
 *  - 글로벌 현물/선물(USDT) DOGE 0.15 · 업비트 KRW 의 BTT 0.000401
 *    → 주문가가 **`"0"`** 으로 채워지고, 그대로 누르면 `:296`
 *      「지정가 주문에는 주문 가격이 필요합니다.」 로 막힌다.
 *  - 해외주식 AAPL 310.73 → **`"311"`** (0.73달러 위에 지정가가 걸린다).
 *
 * ★표기표를 새로 만들지 않는다★ 자릿수는 이미 있는 두 벌을 그대로 쓴다 —
 * 업비트 KRW 호가단위표(`coinPriceFractionDigits`)와 USDT 유효숫자 6자리표
 * (`usdtPriceFractionDigits`). 국내주식만 0 자리다(KRX 호가단위는 1원 이상이라
 * 소수 호가가 없다).
 *
 * ★표기 함수가 아니다★ `<input type="number">` 의 `value` 라서 천단위 쉼표를
 * 넣으면 안 된다(`formatCoinPrice` 를 쓸 수 없는 이유). 그래서 `toLocaleString`
 * 이 아니라 `toFixed` → `Number` 로 꼬리 0 만 떨어뜨린 **맨 숫자**를 낸다.
 */

/** 자산군별 주문가 소수 자릿수. */
export function paperPriceFractionDigits(price: number, market: PaperMarket): number {
  if (market === 'kr_stock') return 0
  if (market === 'crypto') return coinPriceFractionDigits(price)
  return usdtPriceFractionDigits(price)
}

/**
 * 주문가 입력칸에 채울 문자열. 채울 값이 없으면 빈 문자열이다.
 *
 * ★있는 가격을 0 으로 만들지 않는다(§178)★ 자릿수 상한(8) 아래로 내려가는
 * 극소가는 반올림하면 0 이 된다 — 그럴 때는 **받은 값을 그대로** 낸다.
 * 없는 값을 지어내지도, 있는 값을 지우지도 않는다.
 */
export function paperPriceInputValue(
  price: number | null | undefined,
  market: PaperMarket,
): string {
  if (price == null || !Number.isFinite(price) || price <= 0) return ''
  const rounded = Number(price.toFixed(paperPriceFractionDigits(price, market)))
  if (!Number.isFinite(rounded) || rounded <= 0) return String(price)
  return String(rounded)
}

/**
 * 주문가 입력칸의 `step`.
 *
 * ★수량칸은 같은 이유로 이미 고쳐진 자리다★ `'crypto'` 하드코딩 때문에 글로벌
 * 현물·선물에서 `step=1` 이 걸려 0.001 을 입력할 수 없던 그 결함(`:671` 주석).
 * 가격칸에는 `step` 이 아예 없어 기본 1 이었다 — 화살표가 310.73 에서 311 로 뛴다.
 */
export function paperPriceInputStep(market: PaperMarket): number | 'any' {
  return market === 'kr_stock' ? 1 : 'any'
}

/** 모의투자 주문 유형 — `PaperTradingPanel` 의 `orderType` 과 같은 두 값이다. */
export type PaperOrderTypeName = '지정가' | '시장가'

/**
 * 호가창 행을 눌렀을 때 주문판이 되어야 할 상태. 쓸 수 없는 값이면 `null`(아무 일도 안 한다).
 *
 * ★국내 호가창에 이미 있던 상호작용을 옮긴 것이다★ `OrderBook.tsx:93` 의 `pickPrice` 는
 * (1) 값이 0 보다 클 때만 반영하고 (2) **그 값을 쓰는 곳으로 데려간다**(`setOrderTab('strategy')`).
 * 모의투자에서 (2) 에 해당하는 것이 `시장가`→`지정가` 전환이다 — 가격칸은 시장가일 때
 * `disabled` 라, 안 바꾸면 클릭이 아무 일도 안 한 것처럼 보인다. 시장가 주문은 가격을
 * 보내지 않으므로(`:306`) 누른 호가가 조용히 무시되기도 한다.
 *
 * ★장 마감 때도 안전하다★ 마감이면 시장가는 이미 막히고 `지정가` 로 되돌려지는 자리라
 * (`:180`) 이 함수가 고르는 `지정가` 는 언제나 누를 수 있는 유형이다.
 */
export function paperBookPick(
  price: number | null | undefined,
  market: PaperMarket,
): { price: string; orderType: PaperOrderTypeName } | null {
  const value = paperPriceInputValue(price, market)
  if (!value) return null
  return { price: value, orderType: '지정가' }
}

/**
 * **좌측 호가창**(`OrderBook.tsx`)이 올린 진입가를 모의투자 주문가로 받을지.
 *
 * ★고객이 겪던 일★ 모의투자를 켜면 `TradingScreen.tsx:275` 가 주문 열을 통째로
 * `PaperTradingPanel` 로 갈아끼워 `StrategyForm` 이 렌더되지 않는다. 그런데 좌측 호가창의
 * `pickPrice`(`OrderBook.tsx:93`)가 값을 넣는 곳은 `strategyEntryPrice` 하나이고 그걸 읽는
 * 곳은 `StrategyForm.tsx:297` 하나뿐이다 — 즉 모의투자 중에는 호가 행을 눌러도(마우스로도,
 * 조각 ㋿¹³³ 이 열어 준 Tab·Enter 로도) **아무 일도 일어나지 않았다.**
 *
 * ★자산군이 어긋나면 받지 않는다★ 좌측 호가창은 언제나 `selectedStock` 의 호가를 그리는데,
 * 모의투자 주문판은 `kr_stock` 이 아닐 때 자기 종목 선택기를 쓴다(`PaperTradingPanel:149·161`
 * `usesOwnPicker`). 그때 주문판이 보고 있는 종목은 호가창의 종목이 아니므로 그 가격을 넣으면
 * **다른 종목의 값이 주문가로 들어간다.** 받는 것은 두 화면이 같은 종목을 보는 `kr_stock`
 * 한 갈래뿐이다 — 나머지는 `null`(아무 일도 안 한다).
 *
 * 값·자릿수·유형 판정은 새로 만들지 않고 `paperBookPick`(조각 ㋿¹³²) 그대로다.
 */
export function paperMainBookPick(
  price: number | null | undefined,
  market: PaperMarket,
): { price: string; orderType: PaperOrderTypeName } | null {
  if (market !== 'kr_stock') return null
  return paperBookPick(price, market)
}
