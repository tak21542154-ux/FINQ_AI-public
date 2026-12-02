// 주식(KRX·미국) 호가창을 그릴지 말지의 판정 — 화면과 분리한 순수 함수.
//
// ★왜 필요한가 — 화면이 매도·매수 20단계를 통째로 지어내고 있었다★
// `OrderBook.tsx` 의 주식 갈래는 실시간 호가(브리지 WS)도 REST 스냅샷도 없고
// 현재가만 `price > 0` 이면 이렇게 만들어 그렸다:
//   · 가격 = `price ± getTick(price) * (i + 1)` (호가단위표로 계산한 값)
//   · 잔량 = `1000 + ((i + 1) * 137) % 4000` / `1000 + ((i + 1) * 251) % 4000`
// 시장에서 온 수는 **한 개도 없다.** 그런데 지어낸 줄은 실호가와 **같은 코드로**
// 그려졌다 — 잔량바(`maxVol` 비례)까지 붙고, 누르면 `pickPrice` → `setStrategyEntryPrice`
// 로 **전략매매 진입가에 그 값이 들어간다.** 고객이 구별할 단서는 헤더의
// `합성 (실시세 미수신)` 뱃지 하나뿐이었다.
//
// ★백엔드는 정반대로 정해 두었다★ `app/api/routes/market.py:176`
//   「실시간 10단계 호가는 bridge 가 떠 있을 때만 실데이터, 없으면 빈 배열(합성 금지 §178)」
// 서버가 §178 때문에 일부러 비워 보낸 자리를 프론트가 다시 채운 셈이다.
//
// ★코인은 이미 이렇게 하고 있다★ 같은 패널의 KRW·글로벌 갈래는 실패하면 합성하지
// 않고 사유를 낸다(`orderbookFailText`). 주식만 남아 있었다.

import type { StockOrderbookFailure } from '../api/backend'
// 장 마감 어휘는 새로 짓지 않는다 — 예수금·잔고·체결 탭이 쓰는 그 한 벌이다.
import { MARKET_CLOSED_ACTION, type BalanceUnloadedReason } from './balanceSummaryState'

/** 'stock' = 국내주식 · 'us_stock' = 미국주식 · 그 밖/미설정은 `null` 로 넘긴다. */
export type StockOrderbookAsset = 'stock' | 'us_stock' | null

export type StockOrderbookKind =
  | 'no_stock'      // 종목을 아직 고르지 않았다
  | 'fetch_failed'  // 호가 **조회 자체가 실패**했다 — 사유를 안다(로그인 만료·옛 서버·네트워크…)
  | 'no_quote'      // 종목은 골랐는데 현재가도 아직 없다
  | 'no_book'       // 현재가는 들어오는데 **호가 단계가 없다** — 예전에 지어내던 자리
  | 'ready'         // 실제 호가 단계가 있다

export interface StockOrderbookState {
  kind: StockOrderbookKind
  /** 호가 줄(가격·잔량·잔량바)을 그릴지. 실데이터가 없으면 그리지 않는다. */
  showRows: boolean
  /** 값이 없을 때 **무엇을 해야 값이 나오는지** 한 줄. 값이 있으면 null. */
  note: string | null
  /**
   * `kind: 'fetch_failed'` 일 때의 실패 사유. 화면은 이것을
   * `stockOrderbookFailCellText()` 에 넣어 문구를 얻는다 — 멀티호가 셀과 **같은 한 벌**이다.
   * 그 밖의 갈래에서는 null.
   */
  fail: StockOrderbookFailure | null
}

// ★국내는 원인을 안다★ 10단계 호가의 출처는 키움 브리지 하나다 — 백엔드
// `market.py:187` 이 `_bridge_get("/orderbook")` 으로만 채우고, 브리지가 없으면
// 빈 배열을 낸다. 현재가는 FDR 폴백이 있어 브리지 없이도 들어온다. 그래서
// '현재가는 있는데 호가만 없는' 상태가 곧 '브리지가 없다' 다.
// 어휘는 잔고 탭(`balanceSummaryState.BALANCE_UNLOADED_NOTE`)과 맞춘다 — 같은
// 원인에 두 화면이 다른 말을 하면 둘 중 하나는 고객에게 거짓이 된다.
export const NO_BOOK_NOTE_KR =
  '현재가만 들어오고 10단계 호가는 오지 않았습니다 — 키움 브리지 연결을 확인해주세요.'

// ★미국주식·미설정에는 원인을 말하지 않는다(§178)★ 미국주식 호가의 출처를 이
// 회차가 실측하지 않았다(어댑터는 `alpaca_broker.py:235` 에서 빈 호가를 낸다).
// 모르는 원인을 지어내느니 **아는 것만** 말한다 — 호가는 없고 현재가는 있다.
export const NO_BOOK_NOTE_PLAIN =
  '실시간 10단계 호가를 받지 못했습니다 — 현재가만 표시됩니다.'

/**
 * 국내주식 호가가 안 오는데 그 원인이 **장 마감**인 회 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶).
 *
 * ★왜 `NO_BOOK_NOTE_KR` 를 그대로 쓰면 안 되나★ 브리지는 증권사가 보낸 장운영구분
 * (FID 215)으로 마감을 알면 `opt10004`(주식호가)를 **아예 내보내지 않는다**
 * (`bridge_server.py:615` — 단락 조건이 `trcode not in ("opt10081",)` 이라 호가·현재가가
 * 잔고와 **함께** 막힌다). 그런데 화면은 그 회에도 「키움 브리지 연결을 확인해주세요」
 * 라고 말했다 — 브리지는 멀쩡히 응답하고 있는데 고객은 브리지를 껐다 켜고 재로그인하고
 * 방화벽을 뒤진다. **아무리 해도 안 풀리는 자리다.**
 *
 * ★「호가가 얼어붙었다」고 단정하지 않는다★ 호가에는 원천이 둘이다 — TR(`opt10004`,
 * 단락된다)과 실시간 등록(`_on_receive_real_data` 「주식호가잔량」 `:488`)이고 후자는
 * 게이트 **밖**이라 마감 뒤에도 올 수 있다. 그래서 이 문구는 **한 단계도 못 받은 회**
 * (`realLevelCount === 0`)에서만 나온다 — 실시간이 계속 오면 `ready` 라 아무 말도 안 한다.
 * 우리가 아는 것은 「장이 마감됐고 증권사가 호가를 더 주지 않는다」뿐이라 그만큼만 말한다.
 *
 * 뒤 토막은 예수금·잔고·체결과 **같은 한 벌**(`MARKET_CLOSED_ACTION`)이다.
 */
export const NO_BOOK_NOTE_KR_MARKET_CLOSED =
  `장 마감 후 — 증권사가 10단계 호가를 더 보내지 않습니다. 브리지는 응답하고 있으니 ` +
  `연결 문제가 아닙니다. ${MARKET_CLOSED_ACTION}`

const NOTE_NO_STOCK = '종목을 선택하면 호가가 표시됩니다.'

export function stockOrderbookState(args: {
  hasStock: boolean
  /** 현재가. 0 이하면 시세가 아직 없는 것이다. */
  price: number
  /** **실제로 받은** 호가 단계 수(매도 + 매수). 합성분은 여기 넣지 않는다. */
  realLevelCount: number
  assetClass?: StockOrderbookAsset
  /**
   * 호가 조회(`fetchStockOrderbookResult`)가 실패했다면 그 사유. 없으면 null.
   * ★이게 없던 동안 화면은 원인을 모른 채 `NO_BOOK_NOTE_KR` 를 냈다★ 세션이
   * 만료돼 401 이 온 고객에게도 '키움 브리지 연결을 확인해주세요' 라고 말했다 —
   * 브리지를 아무리 켜도 안 풀리는 자리다.
   */
  fail?: StockOrderbookFailure | null
  /**
   * 브리지가 밝힌 장 마감 여부(`useAppStore.bridgeMarketClosed`).
   * ★`false` 로 채워 넘기지 마라★ 표식을 안 싣는 옛 브리지는 `null` 이다 —
   * `false` 로 바꾸면 「장중이다」라고 단정하는 것이 된다(`balanceFreshnessState` 와 같은 규칙).
   */
  marketClosed?: boolean | null
  /**
   * 같은 폴링 회에서 잔고가 어떤 사정이었는지(`useAppStore.balanceUnloadedReason`).
   *
   * ★왜 이게 필요한가★ 마감 표식은 **마지막으로 성공한 `/balance` 응답**의 것이라
   * 브리지가 죽은 뒤에도 `true` 로 남는다(`useBridgePortfolio` 의 `catch` 는
   * `setBridgeMarketClosed` 를 부르지 않는다). 그때까지 마감 탓으로 돌리면 고객은
   * **정말로 끊긴 연결**을 영영 못 고친다 — 그 회에는 종전 문구가 맞는 말이다.
   */
  bridgeReason?: BalanceUnloadedReason | null
  /**
   * 서버가 응답에 실어 보낸 사유(`orderbook_notice`). **200 인데 단계가 0** 일 때만 온다.
   *
   * ★왜 이게 필요한가 — 이 화면은 여태 서버 말을 «안 듣고» 있었다★ 백엔드는
   * 2026-09-17 부터 호가가 비면 그 이유를 함께 보낸다(시세 키 미설정 · KIS 조회 거절 ·
   * 장 마감…). 그런데 PC 는 국내주식이면 무조건 「키움 브리지 연결을 확인해주세요」라고
   * 했다 — 브리지가 **애초에 없는** 클라우드 고객에게 있지도 않은 것을 확인하라고
   * 시키는 말이다. 브리지를 깔지 않은 고객은 아무리 해도 그 말을 풀 수 없다.
   *
   * ★해석하지 않는다(§178)★ 문자열을 보고 「기다리면 풀린다」 따위를 추측하지 않는다.
   * 빈 문자열·공백뿐이면 **없는 것으로 친다** — 종전 문구 그대로 간다.
   */
  serverNotice?: string | null
}): StockOrderbookState {
  const {
    hasStock, price, realLevelCount, assetClass = null, fail = null,
    marketClosed = null, bridgeReason = null, serverNotice = null,
  } = args
  const notice = (serverNotice ?? '').trim() || null
  // ★플래그보다 데이터가 우선★ 실호가가 한 단계라도 있으면 무조건 그린다 —
  // 다른 경로(브리지 WS)가 스토어를 채워도 **실제로 받은 호가를 숨기지 않는다**.
  // 실패 사유가 남아 있어도 마찬가지다(REST 는 보조 경로다).
  if (realLevelCount > 0) return { kind: 'ready', showRows: true, note: null, fail: null }
  if (!hasStock) return { kind: 'no_stock', showRows: false, note: NOTE_NO_STOCK, fail: null }
  // ★현재가 유무보다 먼저 본다★ 조회가 실패한 것을 알면서 '시세 수신 중...' 이라고
  // 말하면 그 자체가 거짓이다(§178). 아는 사유가 있으면 그것을 말한다.
  if (fail) return { kind: 'fetch_failed', showRows: false, note: null, fail }
  if (!(price > 0)) return { kind: 'no_quote', showRows: false, note: null, fail: null }
  return {
    kind: 'no_book',
    showRows: false,
    note: assetClass === 'stock'
      ? krNoBookNote(marketClosed, bridgeReason, notice)
      // ★미국주식·미설정도 서버가 말해 주면 그것을 쓴다★ `NO_BOOK_NOTE_PLAIN` 은
      //   「모르니 아는 것만 말한다」는 자리다 — 서버가 아는 것을 보냈으면 그쪽이 낫다.
      : (notice ?? NO_BOOK_NOTE_PLAIN),
    fail: null,
  }
}

/**
 * 국내주식 `no_book` 의 한 줄 — 마감이라 안 오는 회와 연결이 끊긴 회를 가른다.
 *
 * ★미국주식에는 쓰지 않는다★ 이 표식은 키움이 보낸 **KRX** 장운영구분(FID 215)이라
 * 미국장에 대해서는 아무 말도 하지 않는다. 갖다 붙이면 없는 사실을 만드는 것이다.
 */
function krNoBookNote(
  marketClosed: boolean | null,
  bridgeReason: BalanceUnloadedReason | null,
  serverNotice: string | null,
): string {
  // ★이 PC 가 **직접 잰** 사실이 가장 세다★ 마감 표식은 이 고객의 브리지가 증권사에게
  //   받은 KRX 장운영구분(FID 215)이다. 즉 브리지는 살아 있고 마감이라 안 주는 것이
  //   확인된 회다 — 그 회에 서버의 사유(제 KIS 키 사정)를 앞세우면, 기다리면 풀릴 일에
  //   고객이 엉뚱한 곳을 뒤진다.
  if (marketClosed === true
      && bridgeReason !== 'bridge_down' && bridgeReason !== 'not_connected') {
    return NO_BOOK_NOTE_KR_MARKET_CLOSED
  }
  // ★그 다음이 서버가 말한 사유다★ 종전에는 여기가 무조건 「키움 브리지 연결을
  //   확인해주세요」였다. 브리지를 깔지 않은 고객(=클라우드만 쓰는 고객)에게 그 말은
  //   **아무리 해도 안 풀리는 지시**다. 서버가 진짜 이유를 보냈으면 그것을 전한다.
  if (serverNotice) return serverNotice
  // 서버도 사유를 안 줬으면 종전 그대로다 — 우리가 지어내지 않는다.
  return NO_BOOK_NOTE_KR
}

// ─────────────────────────────────────────────────────────────────────────────
// 정지된(스냅샷) 호가창의 머리 한 줄
// ─────────────────────────────────────────────────────────────────────────────
//
// ★왜 생겼나 — 화면이 「장마감」이라고 **단정**하고 있었다(2026-09-17 소스로 셌다)★
// 실시간 호가가 없으면 `OrderBook.tsx` 는 REST 스냅샷(`stale: true`)을 대신 그리고,
// 머리에 `마지막 정규장 호가 (장마감)` 을 **조건 없이** 박았다. 그런데 서버가
// 스냅샷 갈래로 가는 이유는 장마감 하나가 아니다 — `market.py get_orderbook` 은
// **실호가가 한 단계도 없으면** 언제든 스냅샷을 낸다: KIS 시세 키 미설정 · KIS 조회
// 거절(요청 한도) · 브리지가 장중에 끊김 · 네트워크 오류. 전부 **장이 열려 있는 동안**
// 일어나는 일이다. 그 회에 고객은 며칠 전 호가를 「장마감이라 이게 마지막 값」으로
// 읽는다. 게다가 그 줄은 눌리고(`pickPrice`), 눌린 값이 **전략 진입가**로 들어간다.
//
// ★아는 만큼만 말한다(§178)★ 장마감이라고 말할 근거는 이 PC 가 **직접 잰** 것뿐이다 —
// 키움 브리지가 증권사에게 받은 KRX 장운영구분(FID 215). 위 `krNoBookNote` 가 쓰는
// 그 근거와 **같은 한 벌**이다(같은 화면에서 같은 원인에 두 말이 나오면 §178 위반).
// 표식이 없거나(`null` — 옛 브리지·브리지 미설치) 브리지가 죽은 회에는 단정하지 않고,
// 우리가 확실히 아는 것 하나만 말한다: **지금 값이 아니다.**

/** 마감을 **직접 잰** 회에만 쓴다. 문구는 종전 그대로다(그 회는 종전 판정이 맞았다). */
export const STALE_BOOK_LABEL_MARKET_CLOSED = '마지막 정규장 호가 (장마감)'

/**
 * 마감인지 모르는 회. 「장마감」도 「정규장」도 말하지 않는다 —
 * 스냅샷이 언제 것인지 서버가 알려 주지 않으므로 시각도 지어내지 않는다.
 */
export const STALE_BOOK_LABEL_UNKNOWN = '지난 호가 · 지금 값이 아닙니다'

// ─────────────────────────────────────────────────────────────────────────────
// 그 스냅샷이 «언제» 것인가
// ─────────────────────────────────────────────────────────────────────────────
//
// ★왜 생겼나 — 아무도 몰랐다(2026-09-17)★ 백엔드의 스냅샷 보관함(`market.py`
// `_last_orderbook`)에는 시각이 없었다. 프로세스가 안 죽는 한 그 딕셔너리는 계속
// 살아 있으므로, 1분 전 호가와 **며칠 전 호가**가 화면에서 **똑같은 얼굴**로 나왔다.
// 위 `STALE_BOOK_LABEL_UNKNOWN` 이 시각을 말하지 않은 것도 그 때문이다 — 몰라서
// 안 쓴 것이지 필요 없어서가 아니었다. 이제 서버가 `orderbook_saved_at` 을 싣는다.
//
// ★지어내지 않는다(§178)★ 칸이 비었거나(옛 서버) 읽을 수 없는 값이면 **한 글자도**
// 안 붙인다. 시계가 어긋나 **미래**로 오는 회도 마찬가지다 — 「9/18 기준」이라고
// 말하느니 아무 말도 안 하는 편이 정직하다.

/** 서버 시계가 앞서 있어도 이 정도까지는 «지금»으로 본다(초 단위 오차·왕복 지연). */
const STALE_AS_OF_FUTURE_TOLERANCE_MS = 5 * 60 * 1000

/**
 * 정지된 호가 머리에 덧붙일 「9/16 15:20 기준」 한 조각. 모르면 `null`.
 * 시각은 **고객 PC 의 지역 시간**으로 적는다(서버는 UTC 로 보낸다).
 */
export function stockStaleBookAsOf(savedAt?: string | null, now: number = Date.now()): string | null {
  if (!savedAt) return null
  const t = new Date(savedAt).getTime()
  if (!Number.isFinite(t)) return null
  if (t > now + STALE_AS_OF_FUTURE_TOLERANCE_MS) return null
  const d = new Date(t)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm} 기준`
}

export function stockStaleBookLabel(args: {
  /**
   * 브리지가 밝힌 장 마감 여부(`useAppStore.bridgeMarketClosed`).
   * ★`false` 로 채워 넘기지 마라★ 표식을 안 싣는 옛 브리지는 `null` 이다.
   */
  marketClosed?: boolean | null
  /**
   * 같은 폴링 회의 잔고 사정(`useAppStore.balanceUnloadedReason`).
   * 마감 표식은 **마지막으로 성공한 `/balance`** 의 것이라 브리지가 죽은 뒤에도
   * `true` 로 남는다 — 그 회에 마감 탓을 하면 거짓이 된다(`krNoBookNote` 와 같은 규칙).
   */
  bridgeReason?: BalanceUnloadedReason | null
}): string {
  const { marketClosed = null, bridgeReason = null } = args
  if (marketClosed === true
      && bridgeReason !== 'bridge_down' && bridgeReason !== 'not_connected') {
    return STALE_BOOK_LABEL_MARKET_CLOSED
  }
  return STALE_BOOK_LABEL_UNKNOWN
}

// ─────────────────────────────────────────────────────────────────────────────
// 「지난 호가」 머리글자 — 넓은 호가창과 멀티호가 셀이 **같은 한 벌**로 적는다
// ─────────────────────────────────────────────────────────────────────────────
//
// ★왜 생겼나 — 멀티호가 격자는 스냅샷 호가를 ⟪지금 호가와 똑같은 얼굴로⟫ 그렸다★
// 서버는 실호가가 한 단계도 없으면 마지막 정규장 호가를 `stale: true` ·
// `orderbook_source: 'snapshot'` · `orderbook_saved_at` 과 함께 내려준다
// (`routes/market.py get_orderbook`). 넓은 호가창(`OrderBook.tsx`)은 그 칸을 읽어
// 밴드 머리에 위 두 이름표를 갈아 끼우는데, `MultiOrderbook.tsx` 는 `stale` ·
// `orderbook_saved_at` 을 **한 번도 읽지 않았다** — 5단계가 그대로 그려지고
// 그 격자는 더블클릭으로 종목을 선택해 주문 폼의 지정가 첫 값까지 민다.
// 같은 화면의 두 패널이 같은 원인에 다른 말을 하면 둘 중 하나는 거짓이다(§178) —
// 이 파일 머리말이 `krNoBookNote`·`stockOrderbookState` 를 한 벌로 묶은 그 사유다.
//
// ★그래서 ⟪글자를 잇는 자리⟫ 도 한 벌로 옮겨 둔다★ 종전에는 「이름표 · 시각」을
// 잇는 식이 `OrderBook.tsx` 안에 있었다. 두 패널이 각자 이으면 한쪽이 바뀔 때
// 다른 쪽이 조용히 어긋난다 — 새 문구는 0글자고, 잇는 자리만 여기로 온다.

export interface StockStaleBookHead {
  /** 이름표만(색을 가르는 데 쓴다). `STALE_BOOK_LABEL_*` 중 하나다. */
  label: string
  /** 화면에 그대로 적는 한 줄 — 시각을 알면 「· 9/16 15:20 기준」까지 이어 붙인다. */
  text: string
  /** 마감을 **직접 잰** 회인가. 모르는 회만 경고색을 쓴다(종전 판정 그대로). */
  marketClosed: boolean
}

export function stockStaleBookHead(args: {
  marketClosed?: boolean | null
  bridgeReason?: BalanceUnloadedReason | null
  /** 서버가 준 `orderbook_saved_at`. 없으면 시각을 지어내지 않는다(§178). */
  savedAt?: string | null
  now?: number
}): StockStaleBookHead {
  const label = stockStaleBookLabel({
    marketClosed: args.marketClosed ?? null,
    bridgeReason: args.bridgeReason ?? null,
  })
  const asOf = stockStaleBookAsOf(args.savedAt, args.now ?? Date.now())
  return {
    label,
    text: asOf ? `${label} · ${asOf}` : label,
    marketClosed: label === STALE_BOOK_LABEL_MARKET_CLOSED,
  }
}
