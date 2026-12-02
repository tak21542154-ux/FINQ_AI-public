// ─────────────────────────────────────────────────────────────────────────────
// 호가창 현재가 밴드의 **이름표** 판정 — 화면과 분리한 순수 함수.
// (백로그 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ — 「현재가」는 아직 마감을 말하지 않는다)
//
// ★같은 패널이 두 말을 하고 있었다★ 직전 조각들이 호가 안내는 갈랐다 —
// 장 마감 회에는 「장 마감 후 — 증권사가 10단계 호가를 더 보내지 않습니다」
// (`stockOrderbookState.NO_BOOK_NOTE_KR_MARKET_CLOSED`). 그런데 그 바로 위
// 파란 밴드는 여전히 「현재가」라고 적혀 있었다(`OrderBook.tsx:542`).
// 고객은 한 화면에서 「장이 끝났다」와 「이게 현재가다」를 동시에 읽는다.
//
// ★왜 이 자리가 돈이 되나★ 이 숫자는 보기만 하는 값이 아니다 —
// `orderPriceSeed` 가 이 값을 주문 가격 칸의 첫 값으로 넣는다. 멈춘 값을
// 「현재가」로 읽은 고객은 그 값으로 지정가를 잡는다.
//
// ★그런데 「종가」라고 단정하지 않는다(§178 — 이 회차가 실제로 센 것)★
// 마감 뒤 이 숫자의 출처가 **하나가 아니다.**
//   · 백엔드 `market.py:199` — 브리지 값이 없으면 FDR 폴백
//     `DataReader(code).tail(1)["Close"]` = 일봉 **종가**(30초 캐시 `_TTL`).
//   · 그런데 store 의 `selectedStock.price` 는 REST 만의 것이 아니다 —
//     브리지 WS 실시간(`useBridgeWS.ts:95` `handleQuote`)도 같은 자리를 덮는다.
//     그 실시간(주식체결)은 마감 게이트(`bridge_server.py:615`) **밖**이라
//     시간외 단일가 체결이 계속 들어올 수 있다.
// 즉 마감 뒤 이 값은 「정규장 종가」일 수도 「시간외 체결가」일 수도 있다.
// 우리가 두 경우 모두에 대해 **참으로 아는 것**은 「정규장 실시간 시세가
// 아니라 마지막으로 받은 값」뿐이라, 딱 그만큼만 말한다.
// ─────────────────────────────────────────────────────────────────────────────

import { MARKET_CLOSED_ACTION, type BalanceUnloadedReason } from './balanceSummaryState'
import type { BridgeMarketSession } from './bridgeBalance'
import type { StockOrderbookAsset } from './stockOrderbookState'

/** 종전 그대로의 이름표. 장중·미국주식·코인·표식 없음이 전부 이것이다. */
export const PRICE_BAND_LABEL = '현재가'

/** 정규장이 끝난 국내주식 회에만 나오는 이름표. */
export const PRICE_BAND_LABEL_MARKET_CLOSED = '마지막 시세'

/**
 * 위 이름표에 마우스를 올렸을 때의 한 줄. 뒤 토막은 예수금·잔고·체결·호가가
 * 쓰는 `MARKET_CLOSED_ACTION` **그대로**다 — 어휘를 두 벌로 만들지 않는다.
 */
export const PRICE_BAND_TITLE_MARKET_CLOSED =
  `정규장이 끝났습니다 — 정규장 실시간 시세가 아니라 마지막으로 받은 값입니다. ${MARKET_CLOSED_ACTION}`

/**
 * 개장 **전** 회에만 나오는 한 줄.
 *
 * ★이 갈래가 없어서 개장 전에는 「현재가」라 적혀 있었다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ)★
 * 브리지는 FID 215 의 `4`/`8`/`9`(장종료·장마감)만 `market_closed=True` 로 접고
 * `0`(장시작전)은 아무 데도 싣지 않았다. 개장 전에는 TR 이 그대로 나가 키움이
 * **직전 정규장이 남긴 값**을 돌려주는데, 화면은 그것을 「현재가」라 불렀다.
 *
 * ★「어제 종가」라고 단정하지 않는다(§178)★ 직전 정규장이 어제라는 보장이 없다
 * (연휴·임시휴장 뒤 개장 전이면 며칠 전 값이다). 두 경우 모두에 대해 참으로 아는 것은
 * 「정규장 실시간 시세가 아니라 마지막으로 받은 값」뿐이라 딱 그만큼만 말한다 —
 * 마감 갈래와 **같은 문장**이고, 앞 토막만 「아직 시작되지 않았다」로 바뀐다.
 *
 * ★뒤 토막은 예수금·잔고·체결·호가가 쓰는 `MARKET_CLOSED_ACTION` 그대로다★
 * 개장 전에도 참이다 — 다음 장이 시작되면 갱신된다.
 */
export const PRICE_BAND_TITLE_PRE_OPEN =
  `정규장이 아직 시작되지 않았습니다 — 정규장 실시간 시세가 아니라 마지막으로 받은 값입니다. ${MARKET_CLOSED_ACTION}`

/**
 * 백엔드가 「이 현재가는 FinanceDataReader 일봉 종가다」라고 말할 때 싣는 값
 * (`schemas.OrderbookResponse.price_source`, `45ea0cc96`). 폰은 같은 칸을
 * `alpha-mobile/src/lib/stockPriceSource.ts` 가 읽는다 — 값은 **한 벌**이다.
 */
export const PRICE_SOURCE_FDR_DAILY = 'fdr_daily'

/**
 * 서버가 「이 값은 일봉 종가다」라고 말해 준 회의 한 줄.
 *
 * ★여기서는 「종가」라고 말해도 된다 — 위 두 갈래와 다른 점이다★ 마감·개장전 갈래는
 * 그 숫자의 출처를 **우리가 모른다**(시간외 체결일 수도 있다). 이 갈래는 서버가
 * 자기가 무엇을 넣었는지 직접 말해 준 회다 — `market.py` 의 FDR 폴백
 * (`DataReader(code).tail(1)["Close"]`)이고, 그것은 마지막 거래일의 일봉 종가다.
 *
 * ★「장이 끝났다」고 하지 않는다(§178)★ 서버가 이 갈래로 가는 조건은 마감이 아니라
 * 「브리지 체결가를 받지 못했다」 하나다 — 장중에도 일어난다. 실제로 클라우드
 * (AWS) 백엔드는 윈도우 전용 브리지에 영영 닿지 못해 **장중에도** 이 갈래다.
 *
 * ★「브리지를 확인하라」고도 하지 않는다★ 브리지를 깐 적 없는 클라우드 고객에게는
 * 아무리 해도 안 풀리는 지시다(ᵒᵇᵏ-b 가 호가 문구에서 이미 걷어낸 그 덫).
 */
export const PRICE_BAND_TITLE_DAILY_CLOSE =
  '이 값은 정규장 실시간 체결가가 아니라 마지막 거래일의 일봉 종가입니다 — '
  + '서버가 실시간 체결가를 받지 못해 그 값으로 채웠습니다. '
  + '지정가를 넣기 전에 실제 체결가를 확인해 주세요.'

export type StockPriceLabelKind = 'live' | 'market_closed' | 'pre_open' | 'daily_close'

export interface StockPriceLabelResult {
  /** 밴드에 그대로 그릴 이름표. */
  text: string
  /** `title` 속성에 넣을 설명. 종전 갈래에서는 `null` — 칸이 종전과 한 글자도 다르지 않다. */
  title: string | null
  kind: StockPriceLabelKind
}

const LIVE: StockPriceLabelResult = { text: PRICE_BAND_LABEL, title: null, kind: 'live' }

/**
 * 현재가 밴드의 이름표.
 *
 * ★국내주식에만 말한다★ 마감 표식은 키움이 보낸 **KRX** 장운영구분(FID 215)이라
 * (`bridge_server.py:504`) 미국장·코인에 대해서는 아무 말도 하지 않는다.
 * 코인은 24시간 장이라 마감 자체가 없다.
 */
export function stockPriceLabel(args: {
  /** `'stock'`(국내주식)일 때만 갈래가 생긴다. 그 밖·미설정은 종전 그대로. */
  assetClass?: StockOrderbookAsset
  /**
   * 브리지가 밝힌 장 마감 여부(`useAppStore.bridgeMarketClosed`).
   * ★`false` 로 채워 넘기지 마라★ 표식을 안 싣는 옛 브리지는 `null` 이다 —
   * `false` 로 바꾸면 「장중이다」라고 단정하는 것이 된다.
   */
  marketClosed?: boolean | null
  /**
   * 같은 폴링 회의 잔고 사정(`useAppStore.balanceUnloadedReason`).
   *
   * ★모순되는 지시를 하지 않는다★ 마감 표식은 **마지막으로 성공한 `/balance`
   * 응답**의 것이라 브리지가 죽은 뒤에도 `true` 로 남는다. 그 회에 「정규장이
   * 끝났다」고만 말하면, 고객은 **정말로 끊긴 연결** 때문에 얼어붙은 숫자를
   * 마감 탓으로 넘긴다 — 호가 안내(`krNoBookNote`)와 **같은 규칙**으로 가른다.
   */
  bridgeReason?: BalanceUnloadedReason | null
  /**
   * 브리지가 밝힌 장 구간(`useAppStore.bridgeMarketSession`).
   *
   * ★`marketClosed` 로는 개장 전을 가릴 수 없다★ 그 값은 브리지가 실시간성 TR 을
   * **단락했는지**의 스위치라 개장 전에는 `false` 다 — TR 은 그대로 나가고, 다만
   * 돌아오는 값이 직전 정규장의 것이다. `'pre_open'` 만이 그 회를 가른다.
   * ★`'open'` 으로 채워 넘겨도 화면은 종전 그대로다★ 새로 만드는 주장은
   * `'pre_open'` 하나뿐이다.
   */
  marketSession?: BridgeMarketSession
  /**
   * 서버가 **이 응답의 현재가에 대해** 말해 준 출처(`StockOrderbook.price_source`).
   *
   * ★위 두 인자와 성격이 다르다 — 그래서 판정 순서도 다르다★ `marketClosed` 는
   * **마지막으로 성공한 `/balance`** 의 것이라 낡을 수 있어 브리지가 죽으면 침묵한다.
   * 이 칸은 **지금 그린 그 숫자와 같은 응답**에서 온, 그 숫자에 대한 서술이다 —
   * 낡을 수가 없다. 그래서 브리지 가드보다 **앞에서** 본다.
   * ★넘기는 쪽이 지켜야 할 것★ 화면에 그리는 숫자가 **그 응답의 `current_price`**
   * 일 때만 넘겨라. 다른 데서 온 숫자(예: 브리지 WS 체결가)에 이 서술을 붙이면
   * 사실이 아니다(§178).
   */
  priceSource?: string | null
}): StockPriceLabelResult {
  const {
    assetClass = null, marketClosed = null, marketSession = null, bridgeReason = null,
    priceSource = null,
  } = args
  if (assetClass !== 'stock') return LIVE
  // ★가장 센 사실이 먼저다★ 서버가 자기가 무엇을 넣었는지 말해 준 회다 — 추측도,
  // 지난 회의 잔재도 아니다. 아래 브리지 가드는 «낡을 수 있는» 표식을 위한 것이라
  // 이 갈래까지 삼키면, 정작 브리지가 없어 **항상** 일봉 종가를 받는 클라우드
  // 고객만 아무 말도 못 듣는다.
  if (typeof priceSource === 'string' && priceSource.trim() === PRICE_SOURCE_FDR_DAILY) {
    return {
      // ★새 이름표를 만들지 않는다★ 값의 정체는 「마지막 시세」로 같다 — 갈리는 것은
      // **왜 그런가**뿐이라 `title` 한 줄만 다르다(개장 전 갈래와 같은 수법).
      text: PRICE_BAND_LABEL_MARKET_CLOSED,
      title: PRICE_BAND_TITLE_DAILY_CLOSE,
      kind: 'daily_close',
    }
  }
  // ★브리지가 죽은 회에는 두 갈래 모두 말하지 않는다★ 표식은 **마지막으로 성공한
  // `/balance` 응답**의 것이라 브리지가 끊긴 뒤에도 그대로 남는다. 그때 「장 때문」이라
  // 하면 고객은 정말로 끊긴 연결을 영영 못 고친다 — `krNoBookNote` 와 같은 규칙이다.
  if (bridgeReason === 'bridge_down' || bridgeReason === 'not_connected') return LIVE
  if (marketClosed === true) {
    return {
      text: PRICE_BAND_LABEL_MARKET_CLOSED,
      title: PRICE_BAND_TITLE_MARKET_CLOSED,
      kind: 'market_closed',
    }
  }
  // ★마감 갈래를 먼저 본다★ 두 표식은 같은 응답에서 오지만 갱신 시점이 어긋날 수 있고
  // (구간은 신호가 와야 바뀐다), 「끝났다」는 「아직 안 시작했다」보다 강한 사실이다.
  if (marketSession === 'pre_open') {
    return {
      // ★새 이름표를 만들지 않는다★ 두 회 모두 값의 정체는 「마지막 시세」로 같다 —
      // 갈리는 것은 **왜 그런가**뿐이라 `title` 한 줄만 다르다.
      text: PRICE_BAND_LABEL_MARKET_CLOSED,
      title: PRICE_BAND_TITLE_PRE_OPEN,
      kind: 'pre_open',
    }
  }
  return LIVE
}
