// 시각 표기는 새로 짓지 않는다 — 잔고 탭이 「09:05 기준」으로 쓰는 그 한 벌이다.
import { hhmm, freshnessState, type FreshnessState } from './dataFreshness'
import type { BridgeMarketSession } from './bridgeBalance'

// 잔고 탭 요약(총평가손익·수익률·보유종목) 을 낼지 말지의 판정 — 화면과 분리한 순수 함수.
//
// ★왜 필요한가★ `useAppStore.positions` 의 초기값은 `[]` 다. 키움 브리지
// (`useBridgePortfolio` → `bridgeFetch('/balance')`) 가 한 번도 응답하지 않아도 `[]` 고,
// 응답했는데 보유 종목이 정말 없어도 `[]` 다. 두 경우를 구분하지 않고 요약을 그리면
// 브리지가 꺼져 있는 고객에게 **총평가손익 `+0` · 수익률 `+0.00%`** 가 초록색으로 찍힌다.
// 계산이 끝난 화면인지 시작도 안 한 화면인지 구분되지 않고, 없는 값을 있는 것처럼
// 말하게 된다(§178).
//
// ★그래서 판정에 '읽었는가' 를 함께 넣는다★ `loaded` 는 브리지가 `ok` 로 잔고를
// 돌려준 적이 있는지다(`setPositions` 가 호출된 적이 있는지).
export type BalanceSummaryKind = 'unloaded' | 'empty' | 'ready'

// ★'못 읽었다' 안에도 서로 다른 사정이 셋 있다 — 고객이 해야 할 일이 저마다 다르다★
// `/balance` 는 이 셋을 **다른 응답으로** 이미 구분해 준다
// (`broker_bridge/bridge_server.py:896` · `:902`):
//   · 요청 자체가 실패(연결 거부·타임아웃)      → 브리지 프로그램이 안 떠 있다
//   · `{"ok":false,"error":"not connected"}`  → 브리지는 떴는데 키움에 로그인 전이다
//   · `{"ok":true, …}` 인데 보유목록 키가 없다 → 붙었고 잔고 조회 응답을 기다리는 중이다
// 그런데 화면은 셋 다 「키움 브리지 연결을 확인해주세요」 한 마디로 뭉갰다. 세 번째는
// **기다리면 되는 일**인데 고객은 이미 정상인 연결을 반복해서 확인했다.
// ★넷째 갈래 — 「잔고는 읽었는데 예수금 칸만 안 온 응답」(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗′)★
// 브리지는 `opw00001` 이 「주문가능금액」 칸을 못 읽으면 **키를 지운다**(0 으로 채우지
// 않는다 — `bridge_server.py:330~333`). 그 뒤 `opw00018` 이 보유목록을 얹어도
// `balance_cache.py:69` 가 되살리지 않으므로 `/balance` 는 `{ok:true, holdings:[…]}` 에
// `deposit` 키만 없는 응답을 낸다. 종전에는 그것이 사정 `null` 로 떨어져
// 「잔고를 아직 읽지 못했습니다 — 키움 브리지 연결을 확인해주세요」가 됐는데,
// **보유종목은 같은 화면에 떠 있다.** 우리가 아는 것은 「그 응답에 예수금 칸이
// 없었다」뿐이다(§178).
export type BalanceUnloadedReason = 'bridge_down' | 'not_connected' | 'no_data' | 'deposit_missing'

export interface BalanceSummaryState {
  kind: BalanceSummaryKind
  /** 요약 타일(총평가손익·수익률·보유종목)을 그릴지. 값이 없으면 그리지 않는다. */
  showStats: boolean
  /** 값이 없을 때 **무엇을 해야 값이 나오는지** 한 줄. 값이 있으면 null. */
  note: string | null
}

// 사정별 문구는 **앞뒤 두 토막**으로 나눠 둔다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗).
//   · 앞 — 지금 무슨 상태인지(진단)
//   · 뒤 — **무엇을 하면 값이 나오는지**(또는 기다리면 되는지)
// ★왜 나누나★ 같은 사정을 말하는 자리가 둘이다. 잔고 탭·주문패널의 **기준 상자**는
// 값 자리를 `— 원` 으로 비우고 진단부터 말해야 하지만, % 버튼을 **누른 직후**의 한 줄은
// 무엇을 못 읽었는지(예수금·보유 수량)를 이미 앞에서 말한 뒤라 진단을 되풀이하면
// 같은 말이 두 번 겹친다. 토막을 나눠 두면 **어휘는 한 벌**로 두고 자리에 맞게 고를 수 있다.
// ★붙인 문장은 종전과 한 글자도 다르지 않다★ 아래 `balanceUnloadedNote` 가 내는 값은
// 이 조각 전후로 완전히 같다(테스트가 못박는다).

// 뒤 토막 — 고객이 할 일. `null`(사정을 모름)일 때의 것도 여기 둔다.
const ACTION_UNKNOWN = '키움 브리지 연결을 확인해주세요.'
const ACTION_BY_REASON: Record<BalanceUnloadedReason, string> = {
  bridge_down: '키움 브리지 프로그램이 실행 중인지 확인해주세요.',
  not_connected: '브리지 창에서 로그인해주세요.',
  // ★여기서만 '기다리세요' 라고 말한다★ 연결은 이미 정상이라 다시 확인해도 바뀌는 것이 없다.
  no_data: '증권사의 잔고 조회 응답을 기다리는 중입니다.',
  // 같은 이유로 기다리면 되는 자리다 — 다음 회 조회에서 그 칸이 읽히면 값이 채워진다.
  // ★다시 두드리는 것은 브리지가 아니라 **이 화면**이다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″ 에서 실측)★
  // 종전 주석은 「브리지 배경 루프가 `get_full_balance()` 를 주기 실행한다」고 적었는데
  // 그것은 틀렸다. `bridge_server.py:1856~1857` 은 **자동 주기 refresh 를 꺼 두었고**
  // (「Kiwoom 핸들 손실 사례가 있어 비활성화」), `:574` 는 주기 루프가 아니라 **체결이
  // 났을 때만** 도는 일회성 스레드다. 실제로 opw00001 을 다시 부르는 것은
  // `useBridgePortfolio` 의 30초 `?refresh=1`(`REFRESH_INTERVAL_MS`) 뿐이다 —
  // 그래서 「기다리는 중」은 맞지만 **그 사이 30초는 같은 응답이 반복된다.**
  deposit_missing: '증권사의 예수금 조회 응답을 기다리는 중입니다.',
}

// 앞 토막 — 진단. `null` 이면 사정을 모르므로 아는 것만 말한다(§178).
const STATE_UNKNOWN = '잔고를 아직 읽지 못했습니다'
const STATE_BY_REASON: Record<BalanceUnloadedReason, string> = {
  bridge_down: '잔고를 아직 읽지 못했습니다',
  not_connected: '키움 브리지는 실행 중이지만 증권사에 로그인되어 있지 않습니다',
  no_data: '키움 브리지에 연결됐습니다',
  // ★「잔고를 못 읽었다」고 말하지 않는다★ 보유종목은 같은 화면에 떠 있다.
  // 아는 것만 말한다 — 그 응답에 예수금 칸이 없었다는 것뿐이다.
  deposit_missing: '증권사 잔고는 읽었지만 그 응답에 예수금(주문가능금액) 칸이 없었습니다',
}

// 원인이 같으면(브리지가 잔고를 못 줌) 어디서든 같은 말을 해야 한다 — 빠른실행
// (`quickActionNotice.ts`)도 이 문장을 그대로 쓴다. 두 곳이 다른 말을 하면 둘 중
// 하나는 고객에게 거짓이 된다.
export const BALANCE_UNLOADED_NOTE = `${STATE_UNKNOWN} — ${ACTION_UNKNOWN}`

const NOTE_UNLOADED = BALANCE_UNLOADED_NOTE
const NOTE_EMPTY = '연동된 계좌에 보유 종목이 없습니다.'

/**
 * 못 읽은 사정 한 줄. 사정을 모르면(`null`) 종전 문구 그대로다.
 * ★같은 원인이면 어디서나 같은 말을 한다★ 주문패널의 「매수가능/보유」 줄
 * (`stockOrderBasis`)도 이 함수를 그대로 부른다 — 두 곳이 다른 말을 하면 둘 중
 * 하나는 고객에게 거짓이 된다.
 */
export function balanceUnloadedNote(reason: BalanceUnloadedReason | null): string {
  return reason === null ? NOTE_UNLOADED : `${STATE_BY_REASON[reason]} — ${ACTION_BY_REASON[reason]}`
}

/**
 * 같은 사정의 **뒤 토막만** — 「무엇을 하면 되는지」(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗).
 *
 * 앞에서 이미 「무엇을」 못 읽었는지 말한 자리(주문패널 % 버튼의 한 줄)가 쓴다.
 * 거기서 `balanceUnloadedNote` 를 통째로 붙이면 「예수금을 아직 불러오지 못했습니다.
 * 잔고를 아직 읽지 못했습니다 — …」처럼 같은 말이 두 번 나온다.
 *
 * ★새 문장이 아니다★ 이 글자들은 `balanceUnloadedNote` 가 내는 문장의 뒤 토막
 * **그대로**다. 진단(앞 토막)은 바로 아래 기준 상자가 늘 띄우고 있다.
 */
export function balanceUnloadedActionNote(reason: BalanceUnloadedReason | null): string {
  return reason === null ? ACTION_UNKNOWN : ACTION_BY_REASON[reason]
}

/**
 * 예수금을 **한 번 읽어 둔 뒤** 그 칸만 빠진 회의 한 줄(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″).
 *
 * ★`balanceUnloadedNote` 와 다른 자리다★ 저쪽은 값이 **없는** 화면이 쓴다(`— 원`).
 * 여기는 화면에 **숫자가 떠 있는** 채로 최신 응답에만 그 칸이 빠진 회다 — 값을 지우면
 * 고객은 프로그램이 고장 난 줄 알고, 그대로 두면 **몇 분 전 예수금이 지금 값처럼**
 * 읽힌다(§178). 그래서 값은 그대로 두고 **언제 기준인지**를 함께 말한다.
 *
 * ★새 어휘를 짓지 않았다★ 앞 토막·뒤 토막은 `deposit_missing` 의 것 그대로고,
 * 시각 표기는 `dataFreshness.hhmm`(잔고 탭이 「09:05 기준」으로 쓰는 그 한 벌)이다.
 *
 * @param updatedAt 마지막으로 예수금을 **실제로 받은** 시각. 모르면 null —
 *                  그때는 시각을 지어내지 않고 종전 문장 그대로 낸다.
 */
export function depositCarriedOverNote(updatedAt: number | null, marketClosed = false): string {
  // ★마감이면 '기다리는 중' 이 틀린 말이 된다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴)★ 브리지가 TR 을
  // 아예 안 내보내므로 아무리 기다려도 그 회에는 오지 않는다 — 다음 장 시작이 되어야 온다.
  const action = marketClosed ? MARKET_CLOSED_ACTION : ACTION_BY_REASON.deposit_missing
  if (updatedAt === null) {
    return marketClosed ? `${STATE_BY_REASON.deposit_missing} — ${action}` : balanceUnloadedNote('deposit_missing')
  }
  return `${STATE_BY_REASON.deposit_missing} — 지금 보이는 값은 ${hhmm(updatedAt)} 기준입니다. ${action}`
}

/**
 * 장 마감 뒤에 할 일. ★「기다리세요」가 아니다★ 브리지가 마감 신호를 받으면
 * `opw00001` 을 **내보내지도 않으므로**(`bridge_server.py:615`) 그 회에는 영영 오지 않는다.
 */
export const MARKET_CLOSED_ACTION = '다음 장이 시작되면 갱신됩니다.'

/**
 * 잔고 탭의 「언제 기준인지」 줄 — 장 마감 뒤에는 **시각을 말하지 않는다**
 * (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁗).
 *
 * ★왜 종전 `freshnessState` 를 그대로 못 쓰는가★ 브리지는 마감 신호를 받으면
 * `opw00018`(계좌평가잔고내역)도 `opw00001` 과 **함께** 단락시키고
 * (`bridge_server.py:615` — `trcode not in ("opt10081",)`), `/balance` 는 캐시의
 * `holdings` 키를 지우지도 갱신하지도 않은 채 `ok: True` 로 그대로 돌려준다
 * (`get_full_balance` `:747`). 그래서 `parseBridgeBalance` 의 `positions` 는 계속
 * **null 이 아니고**, `setPositions` 가 1초 폴링마다 돌아 `positionsUpdatedAt` 이
 * **매초 지금으로 갱신된다**(`useAppStore.ts:201`). 값은 장중 마지막으로 읽은 것인데
 * 화면은 「17:42 기준」처럼 **방금 읽은 값**이라고 말하고 있었다(§178).
 * 예수금 쪽에서 시각을 안 찍기로 한 것과 **같은 이유·같은 규칙**이다
 * (`depositMarketClosedNote`).
 *
 * ★폴링까지 멈춘 회에는 이 말을 하지 않는다★ 마감 뒤에도 `/balance` 자체는 매초
 * 응답하므로 정상이면 기준시각은 매초 갱신된다. 60초 넘게 멈춰 있다면 그것은 마감이
 * 아니라 **연결**이 끊긴 것이고(마감 표식은 마지막으로 성공한 응답의 것이라 끊긴 뒤에도
 * true 로 남아 있다), 그때 고객이 할 일은 「다음 장을 기다리기」가 아니라 「연결 확인」이다.
 * 그 회는 종전 `stale` 문구를 **한 글자도 바꾸지 않고** 그대로 낸다.
 */
export const MARKET_CLOSED_LABEL = '장 마감 후 — 장중 마지막으로 읽은 값'

/**
 * 잔고 탭 이름의 별칭 — 체결/미체결/수익현황 탭도 **같은 한 벌**을 쓴다
 * (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁵). 같은 화면의 두 표가 같은 사정을 다른 말로 하면 안 된다.
 */
export const POSITIONS_MARKET_CLOSED_LABEL = MARKET_CLOSED_LABEL

/**
 * ★「입출금」을 함께 적는 이유★ 이 줄이 붙는 잔고 탭에는 보유종목·평가손익만이 아니라
 * 증권사가 준 계좌 합계도 함께 떠 있다. 마감 뒤 얼어붙는 것은 그 전부다.
 * 뒤 토막은 예수금 쪽과 **같은 한 벌**(`MARKET_CLOSED_ACTION`)이다 — 두 벌로 만들지 않는다.
 */
export const POSITIONS_MARKET_CLOSED_NOTE =
  `그 뒤의 체결·입출금은 반영되지 않았습니다. ${MARKET_CLOSED_ACTION}`

/**
 * 체결/미체결/수익현황 탭의 뒤 토막 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁵).
 *
 * ★잔고 쪽(`POSITIONS_MARKET_CLOSED_NOTE`)을 그대로 옮기지 않는다★ 저 말의
 * 「입출금」은 잔고 탭에 함께 떠 있는 계좌 합계 이야기다. 이 세 탭에는 입출금이
 * 그려지지 않으므로 그 자리에서는 **없는 것을 말하는 셈**이 된다.
 *
 * ★「체결은 반영되지 않았습니다」라고 단정하지 않는다★ 잔고(`positions`)와 달리
 * `orders` 에는 **원천이 둘**이다 — 폴링(`useBridgePortfolio` → `/executions` 캐시)과
 * 실시간 체잔(`useBridgeWS` → `mergeLiveOrders` → `setOrders`)이다. 브리지의
 * `_on_chejan_data` 는 `market_closed` 게이트 **밖**이라 마감 뒤 체결 통보가 오면
 * 그 줄은 실제로 들어온다. 그래서 우리가 확실히 아는 것 — 「증권사에 다시 묻지
 * 않았다」 — 만 말하고, 그 결과로 빠질 수 있는 것을 예로 든다.
 *
 * ★왜 이 말이 필요한가★ 다른 경로(HTS·MTS)에서 낸 주문이 이 목록에 없는 것을
 * 「안 들어갔구나」로 읽으면 고객이 한 번 더 낸다 — 실자금 이중주문이다.
 */
export const ORDERS_MARKET_CLOSED_NOTE =
  '그 뒤로 증권사에 다시 묻지 않았습니다 — 다른 경로(HTS·MTS)에서 낸 주문이나 ' +
  `정정·취소는 이 목록에 없을 수 있습니다. ${MARKET_CLOSED_ACTION}`

/**
 * 잔고 탭의 **개장 전** 한 줄 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ¹).
 *
 * ★마감 갈래와 다른 자리다★ 저쪽(`POSITIONS_MARKET_CLOSED_NOTE`)은 브리지가 TR 을
 * **단락시켜** 아무것도 다시 안 읽은 회다. 여기는 `market_closed` 가 `false` 라
 * `opw00018` 이 **그대로 나가고 증권사가 답한** 회다 — 그래서 「기준시각」을 지우지
 * 않는다. 정말로 방금 읽었다.
 *
 * ★그런데 그 응답의 절반은 지금 값이 아니다(§178)★ `bridge_server.py:372` 이 읽는
 * 칸 중 `보유수량`·`매입가` 는 시세와 무관하지만 `현재가`·`평가금액`·`평가손익`·
 * `수익률(%)` 과 계좌 합계(`총평가금액`·`총평가손익금액`·`총수익률(%)`)는 전부
 * **현재가에서 나온다.** 개장 전에는 그 현재가가 「직전 정규장이 남긴 마지막 시세」다
 * (`broker_bridge/market_session.py` 의 `PRE_OPEN` · `stockPriceLabel` 의 같은 갈래).
 * 화면은 그 숫자를 「08:50 기준」이라고만 말해, 고객이 **오늘 아침의 손익**으로 읽었다.
 *
 * ★새 어휘를 짓지 않았다★ 앞 문장과 「정규장 실시간 시세가 아니라 마지막으로 받은
 * 값」은 `PRICE_BAND_TITLE_PRE_OPEN` 그대로고, 뒤 토막은 `MARKET_CLOSED_ACTION` 그대로다.
 */
export const POSITIONS_PRE_OPEN_NOTE =
  '정규장이 아직 시작되지 않았습니다 — 보유수량·매입가는 지금 값이지만, ' +
  '평가금액·평가손익·수익률은 정규장 실시간 시세가 아니라 마지막으로 받은 값으로 ' +
  `계산된 것입니다. ${MARKET_CLOSED_ACTION}`

export function balanceFreshnessState(args: {
  /** 마지막으로 **성공해서 잔고를 받은** 시각. 한 번도 못 받았으면 null. */
  updatedAt: number | null
  now: number
  /**
   * 브리지가 밝힌 장 마감 여부. ★`false` 로 채워 넘기지 마라★ 표식을 안 싣는 옛 브리지는
   * `null` 이다 — `false` 로 바꾸면 「장중이다」라고 단정하는 것이 된다.
   */
  marketClosed?: boolean | null
  /**
   * 브리지가 밝힌 **장 구간**. 개장 전(`'pre_open'`)에만 새 주장이 하나 생긴다 —
   * ★`'open'`·`null` 로 넘기면 화면은 종전과 한 글자도 다르지 않다.★
   */
  marketSession?: BridgeMarketSession
}): FreshnessState {
  return marketClosedFreshness(args, POSITIONS_MARKET_CLOSED_NOTE, POSITIONS_PRE_OPEN_NOTE)
}

/**
 * 체결/미체결/수익현황 탭의 「언제 기준인지」 줄 — 잔고와 **같은 이유로** 장 마감
 * 뒤에는 시각을 말하지 않는다 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁵).
 *
 * ★재 본 것★ `bridge_server.py:615` 의 단락 조건은 `trcode not in ("opt10081",)` 이라
 * `opt10076`(당일 체결내역)도 `opw00018` 과 **함께** 막힌다. 그런데 `get_executions`
 * `:766` 은 `{"ok": True, "executions": _cache["executions"]}` 를 그대로 내고
 * `useBridgePortfolio` 는 `exec?.ok && Array.isArray(exec.executions)` 만 보므로
 * `setOrders` 가 **1초마다** 돌아 `ordersUpdatedAt` 이 매초 지금으로 갱신된다 —
 * 목록은 장중 마지막으로 조회한 것인데 화면만 「17:42 기준」이라고 말하고 있었다(§178).
 *
 * ★세 탭이 이 한 줄을 함께 쓴다★ `PortfolioPanel` 의 호출부는 네 곳이지만 탭은
 * 체결 · 미체결 · 수익현황 셋이고, 셋 다 재료가 같은 `orders` 다(미체결은 백엔드
 * `/api/account/pending` 이 아니라 `orders.filter(o => o.status === 'pending')` 이다 —
 * 붙이기 전에 셌다). 그래서 갈래를 나누지 않는다.
 */
export function ordersFreshnessState(args: {
  /** 마지막으로 **성공해서 체결내역을 받은** 시각. 한 번도 못 받았으면 null. */
  updatedAt: number | null
  now: number
  /** 브리지가 밝힌 장 마감 여부. ★`false` 로 채워 넘기지 마라★ 옛 브리지는 `null` 이다. */
  marketClosed?: boolean | null
  /**
   * 장 구간. ★이 세 탭은 개장 전에도 종전 그대로다★ `opt10076`(당일체결내역)에는
   * 현재가에서 나오는 칸이 없어 개장 전 응답도 그대로 참이다 — 받되 갈래를 만들지
   * 않는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ¹ 이 시킨 대로 재고 물러난 자리다).
   */
  marketSession?: BridgeMarketSession
}): FreshnessState {
  return marketClosedFreshness(args, ORDERS_MARKET_CLOSED_NOTE)
}

/**
 * 두 자리의 **판정**은 한 벌이다 — 뒤 토막만 다르다. 갈래를 두 벌로 두면 한쪽만
 * 고쳐져 같은 화면에서 잔고와 체결이 서로 다른 말을 하게 된다.
 */
function marketClosedFreshness(
  args: {
    updatedAt: number | null
    now: number
    marketClosed?: boolean | null
    marketSession?: BridgeMarketSession
  },
  closedNote: string,
  /**
   * 개장 전에 덧붙일 한 줄. ★없으면 그 갈래도 종전 그대로다★ — 체결·미체결·수익현황
   * 세 탭은 재 보니 개장 전에도 값이 옳아 이 인자를 넘기지 않는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ¹).
   */
  preOpenNote: string | null = null,
): FreshnessState {
  const { updatedAt, now, marketClosed = null, marketSession = null } = args
  const base = freshnessState({ updatedAt, now })
  // 표식이 없거나(옛 브리지) 장중이면 종전 그대로다.
  if (marketClosed !== true) {
    // ★기준시각을 지우지 않는다★ 개장 전에는 TR 이 단락되지 않아 정말로 방금 읽었다.
    // 값의 절반만(시세에서 나오는 칸) 직전 정규장 것이라 그 사실만 덧붙인다.
    // 한 번도 못 읽은 회(`unknown`)와 폴링이 멈춘 회(`stale`)는 이미 제 말을 하고
    // 있으므로 손대지 않는다 — 겹쳐 말하면 어느 쪽이 지금 사정인지 흐려진다.
    if (preOpenNote !== null && marketSession === 'pre_open' && base.kind === 'fresh') {
      return { ...base, note: preOpenNote }
    }
    return base
  }
  // 한 번도 못 읽은 화면은 `balanceSummaryState`·`orderListState` 가 이미 말하고 있다.
  if (base.kind === 'unknown') return base
  // 폴링까지 멈춘 회 — 위 주석의 이유로 종전 문구를 그대로 낸다.
  if (base.kind === 'stale') return base
  return { kind: 'stale', label: MARKET_CLOSED_LABEL, note: closedNote }
}

/**
 * 예수금 값은 떠 있는데 **장이 마감되어 그 값이 더는 갱신되지 않는** 회의 한 줄
 * (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴).
 *
 * ★`depositCarriedOverNote` 와 다른 자리다★ 저쪽은 응답에서 예수금 **칸이 빠진** 회다.
 * 여기는 칸이 **멀쩡히 들어 있는데** 그 숫자가 장 마감 시점 이후로 한 번도 다시 읽히지
 * 않은 회다 — 브리지가 마감 뒤 TR 을 단락시키고 캐시를 `ok: True` 로 그대로 돌려주기
 * 때문이다. 그래서 「칸이 없었습니다」라고 하면 거짓말이 된다.
 *
 * ★시각을 말하지 않는다(§178)★ 이 회에도 `deposit` 키는 매 응답에 실려 오므로
 * `setDeposit` 이 1초마다 돌고 `depositUpdatedAt` 은 **매초 지금으로 갱신된다** —
 * 그 시각을 찍으면 「방금 읽은 값」이라는 거짓이 된다. 우리가 아는 것은 「장이 마감됐고,
 * 그 뒤로는 증권사에 묻지 않았다」뿐이므로 딱 그만큼만 말한다.
 */
export function depositMarketClosedNote(): string {
  return (
    '장이 마감되어 지금 보이는 값은 장중 마지막으로 읽은 값입니다 — ' +
    `그 뒤의 입출금·체결은 반영되지 않았습니다. ${MARKET_CLOSED_ACTION}`
  )
}

/**
 * 같은 사정을 **% 버튼을 누른 직후**의 한 줄로. 바로 위 기준 상자가 진단을 이미
 * 띄우고 있으므로 되풀이하지 않고, **이 수량이 무엇으로 계산됐는지**만 말한다
 * (`depositCarriedOverQtyNote` 와 같은 이유).
 */
export function depositMarketClosedQtyNote(budgetWord: string): string {
  return `이 수량은 장중 마지막으로 읽은 ${budgetWord}으로 계산했습니다 — 장 마감 뒤에는 갱신되지 않습니다.`
}

/**
 * 같은 사정을 **% 버튼을 누른 직후**의 한 줄로(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″).
 *
 * 바로 위 기준 상자가 진단을 이미 띄우고 있으므로 여기서 그것을 되풀이하지 않는다
 * (`balanceUnloadedActionNote` 를 따로 둔 것과 같은 이유). 대신 **이 수량이 무엇으로
 * 계산됐는지**를 말한다 — 그것이 이 자리에서만 알 수 있는 사실이다.
 *
 * @param budgetWord 기준 값의 이름. 상자와 **같은 한 벌**(`depositBudgetWord`)이 부른 말을
 *                   그대로 받는다 — 여기서 「예수금」이라 단정하면 옛 브리지 계좌에서
 *                   위아래가 갈린다.
 */
export function depositCarriedOverQtyNote(budgetWord: string, updatedAt: number | null): string {
  const when = updatedAt === null ? '이전에 읽은' : `${hhmm(updatedAt)} 기준`
  return `이 수량은 ${when} ${budgetWord}으로 계산했습니다 — 그 뒤 응답에는 그 칸이 없었습니다.`
}

export function balanceSummaryState(args: {
  loaded: boolean
  positionCount: number
  /** 못 읽은 사정. 모르면 생략한다 — 그때는 종전 문구를 그대로 낸다. */
  unloadedReason?: BalanceUnloadedReason | null
}): BalanceSummaryState {
  const { loaded, positionCount, unloadedReason = null } = args
  // ★읽은 적이 없으면 종목 수가 0 이든 아니든 '못 읽었다' 다★
  // 다만 종목이 실제로 들어와 있으면 그건 읽은 것이다 — 플래그보다 데이터가 우선.
  if (positionCount > 0) return { kind: 'ready', showStats: true, note: null }
  if (!loaded) {
    return {
      kind: 'unloaded',
      showStats: false,
      note: balanceUnloadedNote(unloadedReason),
    }
  }
  return { kind: 'empty', showStats: false, note: NOTE_EMPTY }
}
