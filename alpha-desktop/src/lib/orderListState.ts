// 체결 탭·미체결 탭의 **빈 표**를 낼 때 무슨 말을 할지의 판정 — 화면과 분리한 순수 함수.
//
// ★잔고·수익현황과 같은 결함, 세 번째 자리★
// `PortfolioPanel` 의 체결 탭은 `orders.length === 0` 이면 무조건 "체결 내역이
// 없습니다." 를, 미체결 탭은 `pending.length === 0` 이면 "미체결 주문이 없습니다."
// 를 찍었다. 그런데 `useAppStore.orders` 의 초기값은 `[]` 이고, 체결내역 폴링
// (`useBridgePortfolio.ts:73` → `bridgeFetch('/executions')`)은 실패를 `catch {}` 로
// 삼켜 `setOrders` 를 **한 번도 부르지 않는다.** 그래서
//   (A) 체결내역을 못 읽은 화면 과 (B) 읽었고 당일 거래가 0건인 화면
// 이 바이트 단위로 같았다 — 브리지가 꺼진 고객은 연결을 의심하지 않고
// '오늘 거래가 없구나' 로 읽고 넘어갔다(§178 — 없는 값을 있는 것처럼 말한 것).
//
// ★미체결 탭은 판정 기준이 다르다★ 미체결이 0건인 것과 체결내역을 못 읽은 것은
// 별개다. 전량 체결된 날은 `orders` 가 가득 차 있어도 `pending` 이 0 이다.
// 그래서 '읽었는가' 는 **탭에 보이는 줄 수가 아니라 `orders` 전체**로 판정한다.
// ★체결내역을 못 읽었을 때의 문구는 수익현황 타일과 원인이 같으므로 말도 같아야 한다★
// 같은 고객이 탭을 옮겨 다니며 서로 다른 원인을 짚는 두 문장을 읽으면 둘 중 하나가
// 거짓이 된다. 그래서 복제하지 않고 한 곳(`profitSummaryState`)에서 가져다 쓴다.
// ★사정을 아는 회에는 그 사정을 말한다(조각 `ᵈʳᵛ-ᵉˣᵉᶜʳˢⁿ`)★ 판정·문장 모두 그쪽
//   한 벌이다 — 이 탭이 제 글자를 짓지 않는다.
import {
  executionsUnloadedNote,
  type ExecutionsUnloadedReason,
} from './profitSummaryState'
// 아래 범위 고지의 뒷문장이 쓴다 — 칸 제목은 화면과 **같은 함수**로 짓는다.
import { openOrdersTitle, type CoinOpenOrdersState } from './coinOpenOrders'

export type OrderListTab = 'filled' | 'pending'

export type OrderListKind = 'unloaded' | 'empty' | 'ready'

export interface OrderListState {
  kind: OrderListKind
  /** 빈 줄에 넣을 한 줄. 보여줄 줄이 있으면 null. */
  note: string | null
  /**
   * `note` 밑에 덧붙일 **재 본 범위** 한 줄. 조회해서 0건일 때만(`kind === 'empty'`)
   * 붙는다 — 못 읽은 화면(`unloaded`)은 잰 것이 없으니 범위를 말할 것도 없다.
   * 줄이 있으면(`ready`) null 이다.
   */
  scopeNote: string | null
}

/**
 * ★이 표가 **어느 장부를 봤는지**★ — 조각 ㋿¹⁹⁵ᵈ² 가 소스로 세고 붙인 줄이다.
 *
 * 이 표를 채우는 `setOrders` 호출부는 **두 곳뿐이고 둘 다 키움 OCX 브리지**다 —
 * `useBridgePortfolio.ts:120`(`/executions` → `bridge_server.py:694` `opt10076`,
 * 계좌번호 하나짜리 **국내주식** TR) · `useBridgeWS.ts:133`(체잔 실시간).
 *
 * 그런데 고객이 이 프로그램에서 낼 수 있는 주문은 그 하나가 아니다 —
 * **해외주식**(`OrderPanel.tsx:100`) · **코인**(`CoinOrderPanel.tsx:238`) ·
 * **파생**(`DerivativesOrderPanel.tsx:104`)은 `placeInstanceOrder` →
 * `/api/instances/{id}/order` 로 가고, **브리지 장부에 들어가지 않는다.**
 * 그래서 「연동된 계좌에 … 없습니다」는 그 세 자산군에 대해 **거짓**이다(§178).
 * 방금 낸 코인 주문이 안 보여 한 번 더 내면 실자금 이중주문이 된다.
 *
 * ★장부 설계는 한 줄도 안 정했다★ 어댑터 주문을 브리지 장부로도 적을 것인지,
 * 표가 어댑터 미체결을 따로 물을 것인지는 백엔드 설계 판단이다(㋿¹⁹⁵ᵈ³).
 * 여기서 하는 것은 **잰 범위를 정직하게 말하는 것** 하나뿐이다.
 *
 * ★새 어휘를 만들지 않았다★ '키움 브리지' 는 이 화면이 이미 쓰는 말이다
 * (`EXECUTIONS_UNLOADED_NOTE` · `freshnessState` 의 stale 문구).
 */
export const ORDER_LIST_SCOPE_NOTE =
  '이 표는 키움 브리지가 준 국내주식 내역만 봅니다 — ' +
  '해외주식·코인·파생 주문은 여기에 표시되지 않습니다.'

// ★잔고 문구를 베끼지 않는다★ 잔고는 `/balance`, 여기는 `/executions` 다.
const NOTE_EMPTY: Record<OrderListTab, string> = {
  filled: '연동된 계좌에 당일 체결내역이 없습니다.',
  pending: '연동된 계좌에 미체결 주문이 없습니다.',
}

export function orderListState(args: {
  tab: OrderListTab
  loaded: boolean
  /** 체결내역 전체 건수. '읽었는가' 는 이걸로 판정한다. */
  orderCount: number
  /** 이 탭에 실제로 그려질 줄 수(미체결 탭이면 대기 건수). */
  visibleCount: number
  /** 못 읽은 회의 사정. 모르면 생략(종전과 같은 문장이 나온다). */
  unloadedReason?: ExecutionsUnloadedReason | null
}): OrderListState {
  const { tab, loaded, orderCount, visibleCount } = args
  // 그릴 줄이 있으면 빈 상태가 아니다.
  //
  // ★줄이 있을 때는 범위를 말하지 않는다 — 폰 ㋿¹⁹⁵ᵈ 와 같은 판단이다★
  // 표가 이미 무엇을 쟀는지 보여 주고 있고, 채워진 표 밑에 안내줄을 더하는 것은
  // 실기기 화면을 눈으로 못 보는 회차가 만들 픽셀 위험이다(㋿¹⁹⁵ᵈ¹ 로 남겨 뒀다).
  if (visibleCount > 0) return { kind: 'ready', note: null, scopeNote: null }
  // ★플래그보다 데이터가 우선★ 체결이 실제로 들어와 있으면 그건 읽은 것이다.
  // 미체결 탭에서 이 갈래가 곧 '전량 체결된 날' 이다 — 못 읽었다고 말하면 거짓이 된다.
  if (orderCount > 0) return { kind: 'empty', note: NOTE_EMPTY[tab], scopeNote: ORDER_LIST_SCOPE_NOTE }
  // ★못 읽은 화면에는 범위를 안 붙인다★ 잰 것이 없으면 범위를 말할 것도 없고,
  // '국내주식은 봤다' 로 읽히면 그것 자체가 거짓이 된다(§178).
  if (!loaded) return {
    kind: 'unloaded', note: executionsUnloadedNote(args.unloadedReason ?? null), scopeNote: null,
  }
  return { kind: 'empty', note: NOTE_EMPTY[tab], scopeNote: ORDER_LIST_SCOPE_NOTE }
}

/**
 * ★줄이 **있을** 때 표 꼬리에 붙일 범위 한 줄★ — 조각 ㋿¹⁹⁵ᵈ²ᵃ.
 *
 * 앞 회차(㋿¹⁹⁵ᵈ²)는 `scopeNote` 를 **0건 갈래에만** 달았다. 그런데 국내주식
 * 미체결 3건이 떠 있는 화면은 오히려 '다 보고 있다' 로 읽힌다 — 방금 낸 코인·
 * 해외주식·파생 주문은 그중에 없는데도. 빈 표는 의심이라도 하지만 채워진 표는
 * 믿는다. 안 보여서 한 번 더 내면 실자금 이중주문이다.
 *
 * ★`orderListState()` 의 갈래·`note`·`scopeNote` 를 한 글자도 안 늘렸다★
 * ㋿¹⁹⁵ᵈ 가 `note` 를 늘렸다가 문구 대조로 갈래를 판정하던 자리를 동시에
 * 뒤집은 사고가 있었다. 그래서 이쪽은 **따로 뺀 함수**다 — 0건 갈래(`empty`)의
 * `scopeNote` 와 이 함수가 서로를 모른다.
 *
 * ★문구는 0건일 때와 **글자 그대로 같다**★ 같은 사실이 0건일 때와 3건일 때
 * 다른 말로 나오면 둘 중 하나가 거짓이 된다.
 *
 * @returns 줄이 있는 표(`ready`)면 `ORDER_LIST_SCOPE_NOTE`, 아니면 `null`.
 *   못 읽은 화면(`unloaded`)·0건(`empty`)에는 `null` 이다 — 0건은 이미
 *   `state.scopeNote` 가 같은 말을 하고 있고, 여기서 또 내면 두 번 뜬다.
 */
export function orderListRowsScopeNote(state: OrderListState): string | null {
  return state.kind === 'ready' ? ORDER_LIST_SCOPE_NOTE : null
}

/**
 * 두 탭이 화면에서 **실제로 불리는 이름**(`PortfolioPanel` 의 `tabs`).
 *
 * ★왜 상수로 뽑았나(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹)★ 주문 결과 문구가 이 표를
 * 가리키게 되면서, 「미체결」 이라는 글자를 **두 곳**(탭을 그리는 곳 · 문구를 짓는 곳)
 * 이 따로 갖게 됐다. 그러면 탭 이름을 고친 날 문구만 옛 이름을 가리킨다 — 고객은
 * 화면에 없는 표를 찾는다. 폰이 같은 규약을 쓴다(`coinOpenOrders.openOrdersTitle` —
 * 「칸 이름을 문구가 짓지 않는다」).
 */
export const ORDER_LIST_TAB_LABEL: Record<OrderListTab, string> = {
  filled: '체결',
  pending: '미체결',
}

// ── 「여기엔 안 나옵니다」 뒤에 **어디서 보라**를 붙인다 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁰⁾) ──
//
// ★막다른 골목이 아직 남아 있었다(2026-09-26 · 폰과 맞춰 소스로 셌다 · 추측 0건)★
// 위 `ORDER_LIST_SCOPE_NOTE` 는 「해외주식·코인·파생 주문은 여기에 표시되지 않습니다」
// 까지만 말하고 끝난다. 앞 회차(ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³)가 표 아래에 「증권사·거래소 미체결
// 주문」 칸을 세웠지만 **그 칸을 가리키는 말은 안 달았고**, 그 칸이 아예 안 서는 회
// (물어볼 계좌가 아니다 · 로그인 전 · 조회 실패)에는 고객이 갈 곳이 한 곳도 없다.
// 방금 낸 코인·해외주식 주문이 안 보이면 '안 들어갔구나' 로 읽고 한 번 더 낸다 —
// 실자금 이중주문이다.
//
// ★폰은 이 세 뒷문장을 이미 갖고 있다★ `alpha-mobile/src/lib/pendingOrdersView.ts`
// 의 `PENDING_SCOPE_TAIL_OFFSITE` · `pendingScopeOnsiteTail` · `pendingScopeAskingTail`
// (조각 ㋿¹⁹⁵ᵈ · ᶜᵖⁿ-b⁶ᵃ¹ · ᶜᵖⁿ-b⁶ᵃ¹ˣ). **새 문장을 짓지 않고 글자 그대로 옮긴다** —
// 같은 고객이 두 기기에서 같은 사실을 다른 말로 읽으면 둘 중 하나가 거짓이 된다.
//
// ★`orderListState()` 의 갈래·`note`·`scopeNote` 는 한 글자도 안 바뀐다★ 바뀌는 것은
// 화면이 그리는 **범위 고지 문장 한 줄**뿐이다. 위 두 함수는 이 값을 모른다.

/**
 * 표 아래 「…미체결 주문」 칸이 범위 고지에서 **가리킬 수 있는 상태**.
 * ★제목 한 값으로 뭉치지 않는다(폰과 같은 규약)★ 「칸이 없다」와 「칸은 섰는데 아직
 * 답이 없다」는 고객에게 할 말이 다르다 — 전자는 바깥 앱, 후자는 기다리기다.
 */
export type OrderListScopePanel =
  | { kind: 'ready'; title: string }   // 받은 목록이 서 있다 — 그 칸을 가리킨다
  | { kind: 'asking'; title: string }  // 칸은 섰는데 답을 기다린다 — 기다리라고 말한다

/** 못 본 주문을 «이 프로그램 안에서» 볼 곳이 없을 때의 뒷문장. 폰 문장 글자 그대로다. */
export const ORDER_LIST_SCOPE_TAIL_OFFSITE = '증권사·거래소 앱에서 확인해 주세요.'

/** 아래 칸이 그 주문을 이미 보여 주는 때의 뒷문장. 제목은 **화면이 쓰는 함수**로 짓는다. */
export function orderListScopeOnsiteTail(panelTitle: string): string {
  return `아래 「${panelTitle}」 칸에서 확인하세요.`
}

/** 칸은 섰는데 아직 답이 안 왔을 때의 뒷문장. 「있다」고는 하지 않는다(§178). */
export function orderListScopeAskingTail(panelTitle: string): string {
  return `아래 「${panelTitle}」 칸에서 지금 조회하고 있습니다.`
}

/**
 * 아래 칸의 상태(`coinOpenOrdersState` 한 벌)를 범위 고지가 쓸 값으로 옮긴다.
 *
 * ★제목을 여기서 짓지 않는다★ 화면이 실제로 그리는 제목과 **같은 함수**
 * (`openOrdersTitle`)로 만든다 — 두 곳이 갈라지면 고지가 화면에 없는 칸을 가리킨다.
 *
 * @returns `idle`(물어볼 계좌가 아니다 · 로그인 전)과 `unknown`(모의 계좌·키 없음·
 *   키움 OCX 브리지·조회 실패)은 `null` 이다 — `idle` 은 칸 자체가 0픽셀이고,
 *   `unknown` 에 서 있는 것은 «사유 문장» 이라 가리키면 고객을 빈손으로 보낸다.
 */
export function orderListScopePanelFor(
  panel: CoinOpenOrdersState | null | undefined,
  assetClass: string | null | undefined,
): OrderListScopePanel | null {
  if (!panel) return null
  if (panel.kind === 'list') return { kind: 'ready', title: openOrdersTitle(assetClass) }
  if (panel.kind === 'loading') return { kind: 'asking', title: openOrdersTitle(assetClass) }
  return null
}

/**
 * 범위 고지 한 벌. 앞부분(`ORDER_LIST_SCOPE_NOTE`)은 늘 같고 **뒷문장만** 갈린다.
 *
 * ★칸이 서 있다고 무조건 «있다»고 하지 않는다(§178)★ 못 물어본 회에도 칸 자체는
 * 서지만 거기 있는 것은 사유 문장이다. 그때 「아래 칸에서 확인하세요」라고 하면
 * 고객을 빈손으로 보내고, 진짜로 확인할 수 있는 곳을 가리키지 못한다.
 */
export function orderListScopeText(panel: OrderListScopePanel | null | undefined): string {
  const title = typeof panel?.title === 'string' ? panel.title.trim() : ''
  const tail =
    title === ''
      ? ORDER_LIST_SCOPE_TAIL_OFFSITE
      : panel?.kind === 'asking'
        ? orderListScopeAskingTail(title)
        : orderListScopeOnsiteTail(title)
  return `${ORDER_LIST_SCOPE_NOTE} ${tail}`
}

/**
 * 「체결」 탭의 범위 고지 한 벌 — 뒷문장은 **언제나 바깥 앱**이다
 * (2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹¹⁾).
 *
 * ★형제 탭과 달리 «아래 칸» 을 가리킬 수 없다 — 소스로 셌다(추측 0건)★
 * 「체결」 표 아래에도 칸이 하나 서지만(`renderInstanceFills` →
 * `GET /api/instances/fills/recent`) 그 칸은 `ScheduledStrategy` 의 진입·청산과
 * 코인 봇 청산만 읽는다. 칸 스스로도 그렇게 적어 둔다 —
 * `instanceFills` 의 꼬리말이 「손으로 낸 주문은 이 칸에 없습니다」 다.
 * 그러니 **손으로 낸** 해외주식·코인·파생 체결을 찾는 고객에게 「아래 칸에서
 * 확인하세요」라고 하면 빈손으로 보낸다(§178). 그래서 이 탭은 칸 상태를 보지
 * 않고 `ORDER_LIST_SCOPE_TAIL_OFFSITE` 한 벌만 쓴다.
 *
 * ★그래도 «끝내지» 않는다★ 여태 이 탭의 고지는 「…여기에 표시되지 않습니다.」
 * 에서 끝나 갈 곳이 한 곳도 없었다. 방금 낸 주문이 체결됐는지 여기서 못 보고
 * 갈 곳도 없으면 '안 들어갔구나' 로 읽고 한 번 더 낸다 — 실자금 이중주문이다.
 *
 * ★새 문장을 짓지 않았다★ 뒷문장은 미체결 탭이 이미 쓰는 그 상수
 * (= 폰 `pendingOrdersView.PENDING_SCOPE_TAIL_OFFSITE`) **글자 그대로**다.
 */
export function orderListFilledScopeText(): string {
  return `${ORDER_LIST_SCOPE_NOTE} ${ORDER_LIST_SCOPE_TAIL_OFFSITE}`
}
