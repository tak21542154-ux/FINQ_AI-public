// PC 「주문」 패널 — % 버튼이 남긴 설명줄이 **어느 종목·어느 가격**에 대한 말인지
// (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ)
//
// ★고치기 전에 무엇이 틀렸나(실측 — 추측 0건)★
//   직전 조각(`e07b62a65`)은 이 줄을 **수량 칸**에 매어, 고객이 수량을 고치면 거두게
//   했다. 그런데 거두는 조건이 수량 하나뿐이라 나머지 둘은 그대로 남았다:
//     · `qty` 는 종목이 바뀌어도 안 비워진다(`OrderPanel.tsx` 의 `setQty` 는 두 곳뿐 —
//       % 버튼과 수량 칸 `onChange`). 그래서 A종목에서 [100%] 로 9,970주를 채운 뒤
//       B종목을 고르면 수량도 설명줄도 **그대로 선다** — 9,970주는 B종목 잔고로
//       센 수가 아닌데 「이 수량은 위 「…」 값을 기준으로 계산했습니다」라고 말한다.
//     · 가격 칸을 고쳐도(손입력 `onChange` · 호가단위 ▲▼) 남는다. 그 주수는 **고치기
//       전 가격**으로 센 것이라, 가격이 달라진 순간 예수금 × % 의 결과가 아니다.
//   두 경우 모두 채운 수와 설명이 어긋난 순간 틀린 말이 된다(§178).
//
// ★같은 제품 안에 옳게 하는 짝이 이미 있었다★ 코인 패널은 종목·시세가 바뀌는 자리
//   (`CoinOrderPanel.tsx:78`)와 가격 칸(`:367`)에서 이 줄을 거둔다. 주식 패널만 안 했다.
//
// ★그런데 코인 패널의 방식을 그대로 베끼지 않았다 — 그 자리는 실시세마다 돈다★
//   `CoinOrderPanel.tsx:78` 의 `setPctNotice('')` 는 `[code, price]` effect 안에 있어
//   **실시세 틱이 들어올 때마다** 줄을 지운다. 주식은 장중 틱이 초 단위로 들어오므로
//   그대로 옮기면 [100%] 를 누른 다음 순간 설명이 사라진다 — **참인 말을 지우는 것**이라
//   그쪽이 더 나쁘다. 그래서 여기서는 지우지 않고 **무엇에 대한 말이었는지 함께 쥔다**:
//     · 종목코드 — 바뀌면 그 주수는 이 종목 이야기가 아니다.
//     · **가격 칸 문자열** — 고객이 고친 회에만 바뀐다. 실시세 틱은 이 칸을 안 건드린다
//       (`lib/orderPriceSeed` 규칙 3: 첫 시세 한 번만 채우고 그 뒤 틱은 손대지 않는다).
//   즉 실시세로는 줄이 사라지지 않고, 고객이 종목이나 가격을 바꾼 회에만 사라진다.
//
// ★수량·가격 값은 건드리지 않는다★ 고객이 채운 수와 고친 가격은 고객 것이다 —
//   **설명만 거둔다.**
//
// ★되돌리면 문장도 돌아온다★ 수량 판정(`filledQtyNoteText`)과 같은 규칙이다 — 문장이
//   말하는 것은 '이 주수를 무엇으로 셌는가' 이므로, 종목·가격·수량이 그때와 같으면
//   그 말은 다시 참이다. 손댄 이력을 따로 기억해 참인 문장을 숨기지 않는다.

import type { BalanceUnloadedReason } from './balanceSummaryState'
import {
  NO_STOCK_NOTE,
  STOCK_PCT_NO_PRICE_NOTE,
  US_STOCK_BUY_NOTE,
  US_STOCK_SELL_NOTE,
} from './stockPctQty'

/** 채우기 버튼을 누른 순간의 자리 — 어느 종목의, 가격 칸이 무엇일 때였나. 안 눌렀으면 `null`. */
export type FilledQtyScope = { code: string | null; price: string } | null

function normCode(code?: string | null): string | null {
  if (typeof code !== 'string') return null
  const c = code.trim()
  return c === '' ? null : c
}

/**
 * 그때의 자리가 지금 화면과 같은가 — 같을 때만 설명줄을 그린다.
 * 담아 둔 것이 없으면(`null`) 서 있을 줄도 없다 → `false`.
 */
export function filledQtyScopeAlive(
  filled: FilledQtyScope,
  cur: { code?: string | null; price: string },
): boolean {
  if (filled === null) return false
  // 담아 둘 때와 견줄 때 **같은 잣대**로 코드를 다듬는다 — 한쪽만 다듬으면 같은 종목이
  // 다른 종목으로 보여 참인 문장이 사라진다.
  return normCode(filled.code) === normCode(cur.code) && filled.price === cur.price
}

// ─────────────────────────────────────────────────────────────────────────────
// 주문을 낸 뒤 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹)
//
// ★고치기 전에 무엇이 틀렸나(실측 — 추측 0건)★
//   `OrderPanel.tsx` 의 `handleSubmit` 은 성공 갈래에서 `qty` 도 `pctNotice` 도
//   비우지 않는다(그 함수 안에 `markPctNotice`·`setQty` 가 **0곳**이다). 그래서
//   「매수 주문 전송됨 (코드 005930, 9,970주)」이 뜬 화면에도 그 아래에
//   「이 수량은 위 「…」 값을 기준으로 계산했습니다」가 그대로 선다. 그런데 그 「위
//   「…」」는 **살아 있는 상자**다 — 잔고는 1초마다 다시 읽히고(`useBridgePortfolio`
//   의 `POLL_MS = 1_000`), 방금 낸 주문만큼 줄어든 값이 그 자리에 들어온다.
//   즉 문장이 가리키는 값이 계산에 쓴 값과 달라진 뒤에도 「그 값을 기준으로 셌다」고
//   말한다(§178).
//
// ★코인 패널에는 베낄 짝이 없었다 — 세어 보고 적는다★ `CoinOrderPanel.tsx` 의
//   `handleSubmit` 에도 `setPctNotice` 가 **0곳**이다. 같은 자리가 같은 방식으로
//   서 있다. 이 조각은 항목이 못박은 주식 패널만 고치고, 코인 쪽은 근거와 함께
//   장부에 남긴다(없는 문제를 만들지 않되, 본 것을 안 본 척하지도 않는다).
//
// ★접수가 확인된 회에만 거둔다★ 주문이 **되돌아온**(거부) 회에는 잔고가 그대로라
//   그 문장은 여전히 참이다 — 참인 말을 지우지 않는다. 타임아웃처럼 **접수됐는지
//   우리가 모르는** 회에도 그대로 둔다: 그 회의 안내문이 이미 「접수됐을 수 있으니
//   체결·미체결을 확인하라」고 말하고 있고, 모르는 것을 근거로 문장을 지우면 그건
//   우리가 아는 척하는 것이다(§178). 보내지도 않은 회(로그인·계좌 없음)는 말할 것도 없다.
//
// ★수량 값은 건드리지 않는다★ 고객이 채운 수는 고객 것이다 — **설명만 거둔다.**
//   (수량 칸을 비울지는 별개 판단이라 이 조각에서 다루지 않는다.)

/** 주문 한 회가 우리 손을 떠난 결과. `not_sent` 는 아예 보내지 못한 회다. */
export type OrderSendOutcome = 'not_sent' | 'accepted' | 'rejected' | 'unknown'

/**
 * 그 회 뒤에도 채우기 설명줄을 계속 세울 것인가.
 * 접수가 **확인된** 회에만 거둔다 — 나머지는 잔고가 그대로거나, 우리가 모른다.
 */
export function filledQtyScopeSurvivesOrder(outcome: OrderSendOutcome): boolean {
  return outcome !== 'accepted'
}


// ── 주문을 안 내도 같은 병이 있다 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹ᵢ) ────────────
//
// ★항목이 시킨 대로 **먼저 쟀다** — 세고 나서 적는다(추측 0건)★
//   장부의 이 조각은 「주식 패널의 잔고 재조회 주기와 그 값을 싣는 사유 문장이 실제로
//   있는지부터 세라 — 없으면 없다고 적고 끝내라」였다. 세어 보니 **둘 다 있다.**
//   · 재조회 주기 — `useBridgePortfolio.ts:12` `const POLL_MS = 1_000`, `:152`
//     `setVisibleInterval(tick, POLL_MS)`. 코인 패널의 15초가 아니라 **1초**다.
//   · 잔고 값을 싣는 사유 문장 — `stockPctQty` 의 사유 여덟 갈래 중 다섯이 그때의
//     잔고를 **문장 안에 그대로 적는다**:
//       「예수금을 아직 불러오지 못했습니다. {할 일}」(`unloadedReason` 을 싣는다)
//       「보유 수량을 아직 불러오지 못했습니다. {할 일}」(같다)
//       「증권사가 알려준 {이름표} 값이 {예수금}원이라 매수 수량을 계산할 수 없습니다.」
//       「보유 {N}주 중 지금 매도할 수 있는 수량이 0주입니다(…매매가능수량).」
//       「{이름표}의 {%} 로는 수수료(…)까지 내면 1주가 모자랍니다.」 외 1
//     채운 회의 `basisNote`(「이 수량은 장중 마지막으로 읽은 …으로 계산했습니다」 등)도
//     전부 잔고 이야기다.
//   · 그 줄을 거두는 자리 — `filledQtyNoteText`(수량 칸) · `filledQtyScopeAlive`
//     (종목·가격 칸) · `filledQtyScopeSurvivesOrder`(주문을 낸 회) 셋뿐이고,
//     **잔고를 보는 자리는 0곳**이었다.
//
// ★그래서 무엇이 고객에게 보였나★ 브리지가 아직 잔고 TR 을 못 받은 회에 [100%] 를
//   누르면 「예수금을 아직 불러오지 못했습니다. 증권사 연결 상태를 확인해 주세요」가
//   선다. 그리고 **1초 뒤** 응답이 들어와 바로 위 기준 상자는 「매수가능 (예수금)
//   3,120,000 원」으로 바뀌는데, 그 아래 amber 줄은 여전히 못 불러왔다며 **멀쩡한
//   연결을 확인하러 보낸다.** 고칠 것이 없으니 끝내 안 풀린다(§178).
//   코인 패널이 15초였던 그 병이, 여기서는 1초마다 일어난다.
//
// ★단순히 폴링마다 지우지 않는다★ 값이 **그대로면 사유도 아직 참**이다. 1초마다
//   지웠다 세우면 읽는 중에 글자가 깜빡인다 — 코인 조각과 같은 이유로, 「폴링이
//   돌았나」가 아니라 「**사유의 근거가 실제로 달라졌나**」를 센다.
//
// ★코인 것을 그대로 베끼지 않았다 — 근거로 삼는 값이 다르다★ 코인은
//   `availState`·`avail`·`holdings`·`availNote` 넷이지만, 주식 사유가 읽는 것은
//   `depositLoaded`·`deposit`·`depositField`·`unloadedReason`·`marketClosed` 와
//   **고른 종목의** `heldQty`·`sellableQty` 다. 보유 목록 전체를 굳히지 않는 이유는
//   ★내가 안 고른 종목이 바뀌었다고 이 줄을 거두면 참인 안내가 사라지기 때문★이다.
//
// ★`depositUpdatedAt` 은 조건부로만 굳힌다 — 안 그러면 매초 깜빡인다★
//   `useAppStore.ts:251` 의 `setDeposit` 은 `depositUpdatedAt: Date.now()` 를 함께
//   넣고, 그 `setDeposit` 은 **1초마다** 돈다(값이 그대로여도). 그러니 이 시각을
//   그냥 넣으면 근거가 매초 달라져 참인 안내가 1초 만에 사라진다 — 이 조각이
//   막으려던 바로 그 병을 반대 방향으로 만드는 것이다. 이 시각이 문장에 들어가는
//   갈래는 `unloadedReason === 'deposit_missing'`(응답에 예수금 칸이 아예 빠진 회)
//   **하나뿐**이고, 그 회에는 `setDeposit` 이 안 불려(`useBridgePortfolio.ts:93`
//   `if (parsed.deposit !== null)`) 시각이 얼어 있다. 그래서 **그 갈래에서만** 굳힌다.
//
// ★잔고와 무관한 사유는 잔고가 바뀌어도 그대로 둔다★ 종목을 안 골랐다 · 현재가를
//   못 받았다 · 해외주식이라 이 화면에서 못 센다 — 잔고가 바뀌어도 여전히 참이고,
//   고객이 지금 할 수 있는 일을 말한다. 통째로 거두면 참인 안내를 지운다.

/** 사유줄이 근거로 삼은 잔고 한 벌 — 화면이 이미 들고 있는 값만 받는다(새 요청 0건). */
export interface StockBalanceBasis {
  /** 잔고 응답을 한 번이라도 받았는가. `false` 면 아래 `deposit` 은 「모른다」이다. */
  depositLoaded: boolean
  /** 그때의 예수금(주문가능금액). 못 받았으면 `null` — `0`(받아 보니 0원)과 다른 사실이다. */
  deposit: number | null
  /** 브리지가 밝힌 칸 이름 — 사유 문장이 이 이름으로 값을 부른다. 없으면 `null`. */
  depositField?: string | null
  /** 잔고를 왜 못 읽었는가 — 사유 문장의 **할 일** 토막이 이 값으로 갈린다. */
  unloadedReason?: BalanceUnloadedReason | null
  /** 브리지가 밝힌 장 마감 단락 여부 — 「장중 마지막으로 읽은 값」 문장이 여기서 나온다. */
  marketClosed?: boolean | null
  /** 예수금을 마지막으로 **실제로 받은** 시각. 아래 규칙대로 조건부로만 굳힌다. */
  depositUpdatedAt?: number | null
  /** **고른 종목의** 보유 주수. `null` = 못 읽었다 · `0` = 읽었는데 안 들고 있다. */
  heldQty: number | null
  /** 같은 종목의 매매가능수량. 브리지가 실어 보낼 때만 있다 — 없으면 `null`. */
  sellableQty: number | null
}

function numKey(n: number | null | undefined): string {
  return n == null || !Number.isFinite(n) ? 'null' : String(n)
}

/**
 * 잔고 근거를 한 문자열로 굳힌다. **같은 문자열 = 사유가 아직 참**이다.
 * ★`null`(못 받았다)과 `0`(받아 보니 0)을 같은 글자로 만들지 않는다★ 둘은 다른
 * 사실이고 사유 문장도 다르다.
 * ★매초 갱신되는 시각은 그 시각이 문장에 들어가는 회에만 굳힌다★ (위 주석 참고)
 */
export function stockBalanceBasisKey(basis: StockBalanceBasis): string {
  const stamp =
    basis.unloadedReason === 'deposit_missing' ? numKey(basis.depositUpdatedAt) : 'n/a'
  return [
    basis.depositLoaded ? 'loaded' : 'unloaded',
    numKey(basis.deposit),
    basis.depositField ?? 'null',
    basis.unloadedReason ?? 'null',
    basis.marketClosed == null ? 'null' : String(basis.marketClosed),
    stamp,
    numKey(basis.heldQty),
    numKey(basis.sellableQty),
  ].join('|')
}

/**
 * 잔고와 무관한 사유들 — **문장을 여기 적지 않고 상수를 그대로 견준다.**
 * 한 벌 더 적어 두면 문구를 고칠 때 갈라져, 참인 안내가 조용히 거둬진다
 * (코인 쪽 `NOT_ABOUT_BALANCE` 와 같은 규칙).
 */
const NOT_ABOUT_BALANCE: readonly string[] = [
  NO_STOCK_NOTE,
  STOCK_PCT_NO_PRICE_NOTE,
  US_STOCK_BUY_NOTE,
  US_STOCK_SELL_NOTE,
]

/**
 * 이 사유가 **그때의 잔고 값을 근거로** 한 말인가.
 * 모르면 `true` — 잔고 이야기로 보고 거두는 쪽이 안전하다(옛 숫자를 남겨 두면 고객이
 * 이미 한 일을 또 하거나, 멀쩡한 연결을 고치러 간다). 위 목록에 있는 것만 무관하다고
 * 단정한다.
 */
export function stockPctNoteAboutBalance(note: string): boolean {
  if (typeof note !== 'string' || note === '') return false
  return !NOT_ABOUT_BALANCE.includes(note)
}

/**
 * 지금 잔고(`basisNow`)에 대해 그 사유가 아직 참인지 — 참일 때만 화면이 줄을 그린다.
 * `raisedBasis` 는 % 버튼을 누른 그 순간의 `stockBalanceBasisKey` 다.
 * ★되돌리면 문장도 돌아온다★ 근거가 그때와 같아지면 그 말은 다시 참이다 — 손댄
 * 이력을 따로 기억해 참인 문장을 숨기지 않는다(이 파일의 다른 판정과 같은 규칙).
 */
export function stockPctNoteAliveOnBalance(
  note: string | null,
  raisedBasis: string | null,
  basisNow: string,
): boolean {
  if (note === null || note === '') return false
  if (!stockPctNoteAboutBalance(note)) return true
  // 근거를 안 쥔 채 선 줄은 지금 잔고의 설명이라 말할 수 없다.
  return raisedBasis !== null && raisedBasis === basisNow
}
