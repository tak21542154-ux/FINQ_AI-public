// PC 「코인 주문」 패널 — % 버튼이 남긴 사유줄이 **주문을 낸 뒤에도 참인가**
// (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ)
//
// ★고치기 전에 무엇이 틀렸나(실측 — 추측 0건)★
//   `CoinOrderPanel.handleSubmit`(`:220`) 안에 `setPctNotice` 가 **0곳**이다. 그래서
//   「주문 접수: {order_id}」가 뜬 화면에도 % 버튼이 남긴 amber 줄이 그대로 선다.
//   그 줄이 무엇을 말하는지가 문제다 — 사유 문장 대부분이 **그때의 잔고 값을 그대로
//   싣는다**:
//     · 「매매가능 잔고가 0 KRW 라 주문 수량을 계산할 수 없습니다. **입금하거나 미체결
//       주문을 취소하면** 주문에 쓸 수 있습니다.」(`coinPctBudget`)
//     · 「BTC 보유 0.5 중 지금 매도할 수 있는 수량이 0 입니다 … 걸어 둔 매도 주문을
//       취소한 뒤 다시 눌러 주세요.」(`coinPctBudget`)
//     · 「잔고 1,200 USDT 의 10% 로는 수량이 0.00000001 미만이라 …」(`coinPctQty`)
//   그런데 그 값을 담은 상자는 **살아 있다** — 이 패널의 잔고 조회는
//   `setVisibleInterval(load, 15_000)`(`CoinOrderPanel.tsx:162`)이라 창이 보이는 동안
//   **15초마다** 다시 읽힌다. 매도 주문이 접수되면 KRW 가 들어오고, 매수가 접수되면
//   묶인 돈이 늘어난다. 즉 접수 뒤 최대 15초 안에 상자 값이 바뀌는데, 아래 amber 줄은
//   여전히 옛 값을 근거로 「입금하라」·「걸어 둔 주문을 취소하라」고 시킨다(§178) —
//   이미 한 일을 또 하라는, 끝내 안 풀리는 안내다.
//
// ★주식 패널 것을 그대로 옮기지 않았다 — 항목이 시킨 대로 세고 나서 갈랐다★
//   · 주식 쪽 줄은 「이 수량은 위 「…」 값을 기준으로 계산했습니다」 하나뿐이라
//     접수된 회에는 **통째로** 거두는 것이 맞았다(`filledQtyScopeSurvivesOrder`).
//   · 코인 쪽 `pctNotice` 는 성공하면 비워지고(`setPctNotice('')`) **실패 사유일 때만**
//     선다. 그리고 그 사유가 전부 잔고 이야기는 아니다 —
//     `COIN_PCT_NO_PRICE_NOTE`(현재가를 못 받았다)는 시장가 주문이 접수돼도 **여전히
//     참**이고, 고객이 지금 할 수 있는 일(지정가 칸에 가격을 넣어라)을 말한다.
//     통째로 거두면 참인 안내를 지운다 — 그래서 잔고를 근거로 센 사유만 거둔다.
//   · 자리(`scope`) 객체를 새로 두지 않았다. 코인 패널은 종목·시세·가격칸·수량칸이
//     바뀔 때 이미 이 줄을 거두고 있어(`:78`·`:367`·`:403`) 주식 패널이 겪던
//     「거두는 자리가 0곳」 문제가 여기엔 없다. 없는 문제에 구조를 만들지 않는다.
//
// ★접수가 확인된 회에만 거둔다★ 거부된 회는 잔고가 그대로라 사유가 아직 참이고,
//   타임아웃(`unknown`)은 접수됐는지 **우리가 모른다** — 모르는 것을 근거로 참일 수도
//   있는 문장을 지우면 아는 척하는 것이다. 보내지도 못한 회는 말할 것도 없다.
//   판정 갈래는 주식 패널과 **같은 한 벌**(`OrderSendOutcome`)을 쓴다.

import type { OrderSendOutcome } from './filledQtyScope'
import { COIN_PCT_NO_PRICE_NOTE, COIN_PCT_NO_STOCK_NOTE } from './coinPctQty'
import { NO_STOCK_NOTE } from './coinPctBudget'
import type { CoinAvailState } from './coinPctBudget'
import type { HeldRow } from './coinHeldQty'

/**
 * 잔고와 무관한 사유들 — **문장을 여기 적지 않고 상수를 그대로 견준다.**
 * 한 벌 더 적어 두면 문구를 고칠 때 갈라져, 참인 안내가 조용히 거둬진다.
 */
const NOT_ABOUT_BALANCE: readonly string[] = [
  COIN_PCT_NO_PRICE_NOTE,
  COIN_PCT_NO_STOCK_NOTE,
  NO_STOCK_NOTE,
]

/**
 * 이 사유가 **그때의 잔고 값을 근거로** 한 말인가.
 * 모르면 `true` — 잔고 이야기로 보고 거두는 쪽이 안전하다(옛 숫자를 남겨 두면
 * 고객이 이미 한 일을 또 한다). 위 목록에 있는 것만 잔고와 무관하다고 단정한다.
 */
export function coinPctNoticeAboutBalance(note: string): boolean {
  if (typeof note !== 'string' || note === '') return false
  return !NOT_ABOUT_BALANCE.includes(note)
}

/**
 * 주문 한 회 뒤에도 이 사유줄을 계속 세울 것인가.
 * 접수가 **확인된** 회에, **잔고를 근거로 센** 사유만 거둔다.
 */
export function coinPctNoticeSurvivesOrder(note: string, outcome: OrderSendOutcome): boolean {
  if (outcome !== 'accepted') return true
  return !coinPctNoticeAboutBalance(note)
}

// ── 주문을 안 내도 같은 병이 있다 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹) ──────────
//
// ★고치기 전에 무엇이 틀렸나(실측 — 추측 0건)★
//   위 `coinPctNoticeSurvivesOrder` 는 **주문을 낸 회**만 본다. 그런데 이 패널의 잔고
//   상자는 주문과 **무관하게** 15초마다 다시 읽힌다(`CoinOrderPanel.tsx:164`
//   `setVisibleInterval(load, 15_000)`). 다른 창에서 입금하거나 걸어 둔 미체결을
//   취소하면, 폴링이 새 값을 싣고 상자는 「매매가능 1,200,000 KRW」로 바뀌는데
//   그 **바로 아래** amber 줄은 여전히 「매매가능 잔고가 0 KRW 라 … 입금하거나 미체결
//   주문을 취소하면 주문에 쓸 수 있습니다」라고 서 있다. 같은 화면의 두 줄이 서로
//   다른 잔고를 말한다 — 고객은 이미 한 일을 또 한다(§178).
//
// ★단순히 폴링마다 지우지 않는다★ 값이 **그대로면 사유도 아직 참**이다. 15초마다
//   참인 안내를 지웠다 다시 세우면 읽는 중에 글자가 깜빡인다. 그래서 「폴링이 돌았나」가
//   아니라 「**사유의 근거가 실제로 달라졌나**」를 센다 — 그 근거를 한 문자열로 굳힌
//   것이 `coinBalanceBasisKey` 다.
//
// ★무엇이 근거인가★ 이 줄의 문장은 `coinPctBudget`·`coinPctQty` 가 만드는데, 그 둘이
//   잔고 쪽에서 읽는 값은 `availState`·`avail`·`holdings` 셋이고, 실패 갈래는 거기에
//   화면 아랫줄과 **같은** `availNote` 를 이어 붙인다. 그래서 넷을 함께 굳힌다 —
//   사유 문장이 401 을 말하는 사이 타임아웃으로 바뀌었다면 그 문장도 이미 옛말이다.
//   (종목·시세·가격칸·수량칸이 바뀔 때 거두는 자리는 이미 있다 — 여기서 늘리지 않는다.)


/** 사유줄이 근거로 삼은 잔고 한 벌 — 화면이 이미 들고 있는 값만 받는다. */
export interface CoinBalanceBasis {
  availState: CoinAvailState
  /** 조회된 매매가능 잔고(정산 통화 그대로). 못 받았으면 `null`. */
  avail: number | null
  /** 같은 응답의 보유 목록. `null` = 못 받았다 · `[]` = 받았는데 보유가 없다. */
  holdings: readonly HeldRow[] | null
  /** 실패 사유 한 줄(`instanceAssetNote`). 실패가 아니면 `null`. */
  availNote?: string | null
}

/**
 * 잔고 근거를 한 문자열로 굳힌다. **같은 문자열 = 사유가 아직 참**이다.
 * ★순서만 바뀐 응답을 '달라졌다' 로 보지 않는다★ 거래소가 보유 목록을 매번 같은
 * 순서로 준다는 보장이 없다 — 정렬해서 견주지 않으면 참인 안내가 깜빡인다.
 * ★`null`(못 받았다)과 `0`(받아 보니 0)을 같은 글자로 만들지 않는다★ 둘은 다른
 * 사실이고 사유 문장도 다르다.
 */
export function coinBalanceBasisKey(basis: CoinBalanceBasis): string {
  const avail =
    basis.avail == null || !Number.isFinite(basis.avail) ? 'null' : String(basis.avail)
  const held =
    basis.holdings == null
      ? 'null'
      : basis.holdings
          .map((h) => `${h.currency}=${h.balance}/${h.available ?? 'null'}`)
          .sort()
          .join(',')
  return `${basis.availState}|${avail}|[${held}]|${basis.availNote ?? 'null'}`
}

/** % 버튼이 사유줄을 세울 때 **그때의 근거를 함께** 쥔다(주식 `FilledQtyNote` 와 같은 꼴). */
export type CoinPctNotice = { note: string; basis: string } | null

/**
 * 지금 잔고(`basisNow`)에 대해 그 사유가 아직 참인지 — 참일 때만 문장을 낸다.
 * 잔고와 무관한 사유(현재가를 못 받았다 · 종목을 안 골랐다)는 잔고가 바뀌어도 그대로다.
 */
export function coinPctNoticeText(raised: CoinPctNotice, basisNow: string): string {
  if (raised === null || raised.note === '') return ''
  if (!coinPctNoticeAboutBalance(raised.note)) return raised.note
  return raised.basis === basisNow ? raised.note : ''
}
