// 매매화면 맨 위 종목 바(`StockInfoBar`)가 시세 숫자를 낼지 말지의 판정 —
// 화면과 분리한 순수 함수.
//
// ★왜 필요한가(2026-08-28 실측)★ 종목을 고르는 네 경로가 모두 시세 자리를
// **`0` 으로 채워 넣고** 시작한다:
//   `StockInfoBar.pick()` · `PortfolioPanel` 관심종목 클릭 ·
//   `AIRecommendations` · `WChartPanel` — 넷 다
//   `setSelectedStock({ ..., price: 0, change: 0, changeRate: 0, volume: 0 })`.
// 그 `0` 은 '아직 안 받았다' 는 뜻인데 바는 그것을 **측정값처럼** 그렸다:
//   가격 `0` (KRW) · `▼ 0` · `0.00%` · 거래량 `0`,
//   그리고 그 옆에 `calcSignal()` 이 `changeRate=0` 을 먹고 만든
//   **「등락률 신호 · 관망 · 등락률 -2% ~ +2%」 배지**까지 떴다.
//   등락률을 한 번도 받은 적이 없는데 구간을 판정한 것처럼 말한 것이다(§178).
// 틱이 오면 덮이지만, 오지 않으면 그 화면이 그대로 남는다 —
//   · 주식: 브리지·백엔드 WS 가 꺼져 있으면 영영 안 온다.
//   · 코인: 이 바에 코인 시세를 써 넣는 코드가 **아예 없다**(`setSelectedStock` 8개
//     호출부 중 코인 틱 경로가 없고, `pick()` 도 코인일 때는 구독 요청조차 안 보낸다).
//     그래서 코인은 바로 옆 호가창이 110,997,000 을 그리는 동안 머리에는 `0` 이 박혀 있었다.
//
// ★해외주식은 국내 문구가 거짓말이 된다(2026-09-04 조각 ㋿¹⁴⁸′ 실측)★
// 직전 조각 ㋿¹⁴⁸ 이 상단 검색을 `us_stock` 으로 배선한 뒤로 해외주식 인스턴스에서도
// 미국 종목을 **고를 수 있게 됐다.** 그런데 고르자마자 `price:0` 이라 이 바가 국내
// 문구 —「키움 브리지 연결을 확인해주세요」— 를 냈다. 소스로 재 보면 그 조치는
// 이 고객에게 **해도 안 풀린다**:
//   · `alpha:request-subscribe` 를 받는 곳은 `hooks/useBackendWS.ts` 와
//     `hooks/useBridgeWS.ts` 둘뿐이고, 둘 다 `{action:'subscribe', code}` 를
//     키움 브리지 경로로 보낸다(`alpha-backend/app/ws/broker_hub.py` — `code` 한 값만
//     받고, 그 캐시를 채우는 것은 국내 브리지다).
//   · 그래서 티커에 거래소(NAS/NYS/AMS)를 실어 봐야 소용이 없다 — 그 파이프에
//     미국 시세가 애초에 없다. **`SearchItem` 을 늘리는 것은 답이 아니다**
//     (BACKLOG 조각 ㋿¹⁴⁸′ 가 물은 갈림길에 대한 답이다).
// 없는 조치를 시키느니 아는 것만 말한다 — 코인 갈래가 이미 쓰는 방식과 같다.
//
// ★판정은 '데이터 우선'★ 플래그를 새로 만들지 않고 **가격 자체**로 가른다.
// 상장 종목·코인의 실제 체결가는 0 이 될 수 없고(가장 싼 코인도 0.0004),
// 값이 들어와 있으면 어떤 경우에도 숨기지 않는다 — 막는 쪽으로 틀리면
// 고객이 자기 종목의 진짜 시세를 못 본다.
import type { Stock } from '../types'

export type SelectedQuoteKind = 'none' | 'no_quote' | 'ready'

export interface SelectedQuoteState {
  kind: SelectedQuoteKind
  /** 시세 숫자(가격·등락·등락률·거래량)와 등락률 신호 배지를 그릴지. */
  showQuote: boolean
  /** 값이 없을 때 **무엇을 해야 값이 나오는지** 한 줄. 값이 있으면 null. */
  note: string | null
}

/** 종목을 아직 안 골랐을 때 — 기존 문구를 그대로 옮겨 온 것이다(문구 변경 아님). */
export const NO_STOCK_NOTE = '종목을 검색해 선택하면 시세가 표시됩니다.'

// 주식은 브리지/백엔드 WS 틱이 이 바를 채운다 — 안 오면 연결이 원인이다.
// (같은 원인에 같은 말: `balanceSummaryState.BALANCE_UNLOADED_NOTE` 와 같은 어휘)
export const NO_QUOTE_NOTE_STOCK =
  '시세를 아직 받지 못했습니다 — 키움 브리지 연결을 확인해주세요.'
// 코인은 이 바를 채우는 경로가 없다. 있지도 않은 연결을 확인하라고 하지 않고,
// 실제로 값이 있는 곳을 가리킨다.
export const NO_QUOTE_NOTE_COIN =
  '시세를 아직 받지 못했습니다 — 아래 호가창에서 현재가를 확인하세요.'
// 해외주식(us_stock)은 위 국내 문구가 **해도 안 풀리는 일**을 시킨다 — 키움 브리지는
// 국내(KRX) 경로다(위 실측 참고). 아는 것만 말하고, 없는 조치를 시키지 않는다.
export const NO_QUOTE_NOTE_US_STOCK =
  '시세를 아직 받지 못했습니다 — 이 화면의 실시간 시세는 국내(키움 브리지) 경로뿐이라 해외주식 시세는 아직 들어오지 않습니다.'

export function selectedQuoteState(
  stock: Pick<Stock, 'price'> | null | undefined,
  opts: { isCoin: boolean; isUsStock?: boolean },
): SelectedQuoteState {
  if (!stock) return { kind: 'none', showQuote: false, note: NO_STOCK_NOTE }
  // ★값이 있으면 무조건 낸다★ 음수 체결가는 존재하지 않으므로 `> 0` 하나로 충분하다.
  if (Number.isFinite(stock.price) && stock.price > 0) {
    return { kind: 'ready', showQuote: true, note: null }
  }
  // ★코인이 먼저다★ 코인 인스턴스에 `isUsStock` 이 함께 켜지는 경로는 없지만,
  // 켜지더라도 종전 코인 화면이 안 바뀌는 쪽으로 판정한다.
  const note = opts.isCoin
    ? NO_QUOTE_NOTE_COIN
    : opts.isUsStock
      ? NO_QUOTE_NOTE_US_STOCK
      : NO_QUOTE_NOTE_STOCK
  return { kind: 'no_quote', showQuote: false, note }
}
