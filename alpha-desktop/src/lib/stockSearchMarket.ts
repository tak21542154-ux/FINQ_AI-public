// PC 상단 종목 검색이 **어느 시장에 물어볼지** 를 정하는 순수 함수 (2026-09-04 조각 ㋿¹⁴⁸)
//
// ★고객이 겪던 일★ 해외주식(kis_us·Alpaca) 인스턴스를 골라 놓고 상단 검색창에
// `AAPL` 이나 `애플` 을 쳐도 미국 종목이 한 줄도 안 떴다.
//  - 화면은 자산군을 **코인/주식 둘로만** 갈랐다. 주식 갈래는 곧 국내였다 —
//    `searchPaperStocks(q, 12)` 가 기본값 `market='kr_stock'` 을 그대로 썼고
//    (`api/backend.ts`), 번들 즉시검색(`data/stocks.ts`)은 KRX 95종목 한 벌이다.
//  - **서버는 이미 갈라 준다.** `/api/paper-trading/search` 는
//    `kr_stock|us_stock|crypto|spot|futures` 를 받고, `us_stock` 이면
//    `us_stock_search`(FinanceDataReader 상장목록, 약 7,000종목)로 간다.
//    즉 없던 기능이 아니라 **화면이 안 묻고 있었다.**
//  - 그래서 해외주식 고객이 고를 수 있는 종목은 백엔드 유니버스에 미리 담긴
//    대형주뿐이었고, 그 밖을 치면 KRX 종목이 대신 떴다(틀린 목록이다).
//
// ★번들은 미국주식에 섞지 않는다★ 번들은 KRX 전용이라, 섞으면 미국주식 고객의
// 드롭다운에 국내 종목이 뜬다 — 못 사는 종목을 살 수 있는 것처럼 보여 주는 것이다.
// (BACKLOG 조각 ㋿¹⁴⁷″ 가 «섞을지부터 정해라» 라고 못박은 그 갈림길이다.)
//
// ★국내선물옵션(`kr_futures`)은 종전 그대로 둔다★ 백엔드 쿼리 패턴이 그 값을
// 받지 않고(422), 그 자산군은 실주문 미검증 스캐폴딩이다. 여기서 새 갈래를
// 만들면 지금 되는 검색이 오히려 죽는다.

/** 백엔드 `/api/paper-trading/search` 의 `market` 중 이 검색창이 쓰는 두 갈래. */
export type StockSearchMarket = 'kr_stock' | 'us_stock'

export interface StockSearchSource {
  /** 백엔드에 넘길 시장. */
  market: StockSearchMarket
  /** 번들(KRX 95종목) 즉시검색을 섞을지. 미국주식은 섞지 않는다. */
  useBundle: boolean
  /**
   * 항목이 거래소를 안 알려줬을 때 붙일 말. ★모르면 지어내지 않는다(§178)★
   * 국내는 어느 갈래든 KRX 가 참이지만, 미국은 NAS/NYS/AMS 중 어디인지
   * 모르는 채로 이름을 붙이면 거짓이 된다 — 그때는 아무 말도 하지 않는다.
   */
  exchangeFallback: string
  /** 선택된 종목 아래 부제. 코인 갈래(`코인 · KRW/USDT 마켓`)와 같은 자리다. */
  venueLabel: string
  /**
   * 자동완성에 없어도 **6자리 숫자**를 KRX 코드로 보고 곧장 시도해도 되는가.
   * 미국 티커는 6자리 숫자가 아니다 — 거기서 시도하면 없는 종목을 고르게 된다.
   */
  allowsSixDigitCode: boolean
}

const KR: StockSearchSource = {
  market: 'kr_stock',
  useBundle: true,
  exchangeFallback: 'KRX',
  venueLabel: 'KRX · KOSPI',
  allowsSixDigitCode: true,
}

const US: StockSearchSource = {
  market: 'us_stock',
  useBundle: false,
  exchangeFallback: '',
  venueLabel: '해외주식 · 미국',
  allowsSixDigitCode: false,
}

/**
 * 활성 인스턴스의 자산군으로 주식 검색 소스를 고른다.
 *
 * ★코인 갈래는 이 함수에 오지 않는다★ 호출부가 `isCoin` 으로 이미 갈라 두고
 * 코인은 마켓 목록 검색(`coinSearchNotice` 쪽)을 쓴다. 여기서 코인을 받으면
 * 종전 그대로 국내를 돌려준다 — 이 함수 때문에 코인 화면이 바뀌지 않게.
 */
export function stockSearchSource(assetClass: string | undefined): StockSearchSource {
  return assetClass === 'us_stock' ? US : KR
}
