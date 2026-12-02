/**
 * orderAccountLine(PC) — 「이 주문이 **어느 계좌**로 나가는가」를 확인창에 적는다 (순수)
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓘ). 추측 0건, 소스로 셌다★
 * 폰은 직전 회차(`1d5d9f50d`, 조각 44)가 확인창 맨 위에 계좌 칸을 넣었다. **PC 는
 * 아직 한 마디도 하지 않는다** — 주문을 보내는 세 패널 중 둘이 그렇다:
 *   · `OrderPanel.tsx:133`(국내·미국주식) 확인창 = `매수 주문을 10주 (시장가) 실행할까요?`
 *     — 계좌를 적는 낱말이 **0개**다.
 *   · `CoinOrderPanel.tsx:316` 확인창 = `비트코인 매수 · 롱 0.01 @ … ?` — 역시 **0개**.
 *   · `StrategyPanel` 의 수동 매수·분할매도만 `manualOrderConfirm` 으로 「모의계좌 /
 *     실계좌」를 말한다. 즉 **같은 앱에서 옆 패널은 말하고 주문 패널은 침묵한다.**
 * 활성 인스턴스는 탭줄에 떠 있지만, 확인창은 그 위를 덮는 모달이고 실계좌·모의계좌를
 * 나란히 둔 고객(흔한 구성이다)은 탭 이름이 서로 비슷하다.
 *
 * ★★위 「세 패널」은 **덜 센 것이었다** — 다섯이다(2026-09-25 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵒᵃ·ᵒᵃ¹)★★
 * `git grep 'orderBuy|orderSell|placeInstanceOrder' src` 로 **주문을 실제로 보내는**
 * 자리를 다시 세면 위 셋 밖에 둘이 더 있고, 둘 다 `confirm()` 을 띄우면서 계좌를
 * 한 마디도 안 했다:
 *   · `QuickActions`(빠른실행 [동시매입]·[잔고일괄매도] · 브리지) → `lib/quickActionConfirm`
 *     한 벌로 닫았다(`5f1e88915`).
 *   · `DerivativesOrderPanel`(국내 선물·옵션 · 백엔드) → 이 파일의 `withOrderAccount` 를
 *     `orderBlocked: true` 로 부른다(아래 그 칸의 머리말).
 * 「부르는 자리까지 세라」가 이 파일에서 두 번 값을 냈다 — 다음에 주문 자리를 늘리는
 * 사람은 **이 목록에 줄을 더하라.**
 *
 * ★PC 에는 폰에 없는 함정이 하나 더 있다 — 국내주식은 인스턴스로 안 나간다★
 * `api/bridge.ts` 의 `orderBuy`/`orderSell` 이 `/order/buy` 에 싣는 것은
 * `code`·`qty`·`price`·`order_type` **넷뿐**이다 — 계좌번호를 **한 번도 안 보낸다.**
 * 즉 그 주문이 어느 계좌로 나가는지는 **PC 의 키움 브리지가 로그인해 둔 계좌**가
 * 정한다. 활성 탭이 정하는 것이 아니다. 그래서 이 파일은 갈래를 나눈다.
 *   · `route: 'backend'` — 백엔드 인스턴스 주문(`placeInstanceOrder`: 미국주식·코인).
 *     그 계좌가 곧 주문이 나가는 계좌다. 폰과 같은 규칙을 쓴다.
 *   · `route: 'bridge'`  — 키움 OCX 브리지(국내주식). **브리지가 밝힌 계좌번호**
 *     (`store.bridgeAccountNo`, `/balance` 응답의 `account_no`)가 진짜 값이다.
 *
 * ★모의라고 안심시키는 말은 «탭의 표시»만 보고 하지 않는다(§178)★ 방향이 대칭이 아니다.
 * 「실계좌입니다」가 틀리면 고객이 한 번 더 확인하고 만다. 「모의라 돈이 안 나갑니다」가
 * 틀리면 **진짜 돈이 나간다.** 인스턴스의 `isMock` 은 고객이 계좌를 만들 때 고른
 * «표시» 이고, 계좌번호는 `bridgeAccountStamp` 가 **브리지 값을 그대로 찍어 준** 것일
 * 수 있어 번호가 같다고 모의 여부까지 확인된 것이 아니다. 그래서 `isMock` 만 있을 때는
 *   · `isMock === false`(실계좌라고 적힌 계좌) → 실계좌 경고는 그대로 낸다.
 *   · `isMock === true` → **「안 나갑니다」라고 하지 않고** 브리지 로그인이 정한다고 적는다.
 *
 * ★2026-09-07(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ) — 이제 브리지에 «직접 물은» 값이 있다★ 이 파일은 종전에
 * 「브리지 로그인이 모의투자 서버인지 실서버인지는 앱이 읽을 수 있는 값이 아니다」라고
 * 적어 뒀었다. 그 전제가 조각 ⓐ-3ᵖ³⁸ᵈ 로 **바뀌었다** — 브리지가 로그인 직후 키움에서
 * 읽은 `GetLoginInfo("GetServerGubun")` 을 `/balance` 응답에 실어 주고, 데스크톱이 그것을
 * `store.bridgeServerKind` 로 들고 있다(1초 폴링 그 응답이라 새 요청 0건). 주문을 실제로
 * 받는 것은 **그 서버**이므로 `bridgeServerKind` 가 있으면 탭의 `isMock` 보다 앞선다.
 * 다만 그 값이 `null` 인 경우가 둘 다 실재한다 — ① 이 키를 안 싣는 옛 브리지(고객 PC 의
 * exe 는 자동 업데이트가 없다) ② 키움 원문이 빈 문자열(= `dynamicCall` 실패와 구분 불가).
 * 그때는 **위 규칙 그대로**이고 화면도 종전과 한 글자도 다르지 않다.
 *
 * ★어휘를 새로 만들지 않는다★ 증권사 이름은 `lib/brokerBrand` 의 `brokerLabel` 한 벌,
 * 실계좌/모의 문장은 폰(`alpha-mobile/src/lib/orderAccountLine.ts`)과 같은 말이다 —
 * 같은 계좌를 두 화면이 다르게 부르면 고객은 둘이 다른 것인 줄 안다.
 *
 * ★주문 인자는 이 파일이 만들지 않는다★ 여기는 **문구만** 만든다. `code`·`qty`·
 * `price`·`order_type` 과 `orderBuy`/`placeInstanceOrder` 호출은 호출부 그대로다.
 */

import { brokerLabel } from './brokerBrand'
import { normalizeAccountNo, type BridgeServerKind } from './bridgeBalance'
import { bridgeLinkLost } from './bridgeServerKindNote'
import { balanceUnloadedActionNote, type BalanceUnloadedReason } from './balanceSummaryState'
import { ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE } from './liveOrderBlockedNotice'

/** 이 줄에 필요한 활성 인스턴스의 칸들만. */
export interface OrderAccountInfo {
  name?: string | null
  brokerType?: string | null
  accountNo?: string | null
  /** 모르면 `null`/`undefined` — 그때는 실계좌라고도 모의라고도 하지 않는다. */
  isMock?: boolean | null
}

/** 이 주문이 실제로 나가는 길. */
export type OrderRoute = 'bridge' | 'backend'

export interface OrderAccountAsk {
  account?: OrderAccountInfo | null
  route: OrderRoute
  /**
   * 브리지가 **지금 로그인해 있는** 계좌번호(`store.bridgeAccountNo`).
   * `route: 'bridge'` 에서만 본다. 못 읽었으면 `null`.
   */
  bridgeAccountNo?: string | null
  /**
   * 브리지가 **지금 로그인해 있는 서버**(`store.bridgeServerKind`) — 모의투자인지 실서버인지.
   * `route: 'bridge'` 에서만 본다. 모르면 `null`(옛 브리지·원문이 빈 값) — 그때는
   * 종전 문구(`ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE`) 그대로다.
   */
  bridgeServerKind?: BridgeServerKind
  /**
   * 같은 폴링 회의 잔고 사정(`store.balanceUnloadedReason`) — 위 `bridgeServerKind` 가
   * **지금 것인지 마지막으로 본 것인지**를 가른다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ).
   * `route: 'bridge'` 에서만 본다. 생략하면 **종전과 한 글자도 다르지 않다**(현재형).
   */
  balanceUnloadedReason?: BalanceUnloadedReason | null
  /**
   * 이 자산군은 **모의든 실전이든 주문이 한 건도 전송되지 않는가**(국내 선물·옵션 ·
   * `isLiveOrderBlockedAssetClass` 한 벌이 판정한다). 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵒᵃ¹`(2026-09-25).
   *
   * ★켜면 «실제 자금» 두 문장을 대신한다★ 그 자리의
   * `ORDER_ACCOUNT_LIVE_NOTE`(「실제 자금으로 주문이 나갑니다」)는 나가지 않는 돈이
   * 나간다고 말하고, `ORDER_ACCOUNT_MOCK_NOTE`(「실제 자금은 나가지 않습니다」)는
   * 가상체결이 되는 줄로 읽힌다 — 이 자산군은 **그것도 안 된다**(§178).
   * 계좌 줄(`계좌: …`)은 그대로다 — 어느 계좌를 겨누고 있는지는 참이다.
   * ★생략하면 종전과 한 글자도 다르지 않다★(기존 호출부 셋은 안 넘긴다).
   */
  orderBlocked?: boolean
}

/** 폰 확인창과 같은 말이다(`alpha-mobile/src/lib/orderAccountLine.ts`). */
export const ORDER_ACCOUNT_MOCK_NOTE = '모의투자 계좌입니다 — 실제 자금은 나가지 않습니다.'
export const ORDER_ACCOUNT_LIVE_NOTE = '실계좌입니다 — 실제 자금으로 주문이 나갑니다.'
/** 브리지 갈래에서 모의 여부를 확인할 수 없을 때. 안심시키지 않는다. */
export const ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE =
  '모의투자인지 실계좌인지는 이 화면이 알 수 없습니다 — 키움 브리지에 로그인한 계좌가 정합니다.'

// ★브리지가 «스스로 밝힌» 서버 종류 — 탭의 `isMock` 과 근거가 다르다★
// `isMock` 은 고객이 계좌를 만들 때 고른 «표시» 이고, 아래 둘은 키움이
// `GetLoginInfo("GetServerGubun")` 로 알려 준 «지금 로그인해 있는 서버» 다
// (`broker_bridge/server_kind.py` — 아는 값만 판정하고 나머지는 `null`).
// 이 주문을 실제로 받는 곳이 바로 그 서버다.
/** 브리지가 모의투자 서버에 로그인해 있다고 밝혔다. */
export const ORDER_ACCOUNT_BRIDGE_MOCK_NOTE =
  '지금 키움 브리지는 모의투자 서버에 로그인해 있습니다 — 이 주문은 그 모의투자 서버로 나갑니다(실제 자금은 나가지 않습니다).'
/** 브리지가 실서버에 로그인해 있다고 밝혔다. */
export const ORDER_ACCOUNT_BRIDGE_REAL_NOTE =
  '지금 키움 브리지는 실서버에 로그인해 있습니다 — 이 주문은 실제 자금으로 나갑니다.'
/** 탭에는 모의라고 적혀 있는데 브리지는 실서버다 — ★돈이 실제로 나가는 쪽★ */
export const ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_NOTE =
  '⚠ 지금 고른 탭은 모의투자로 적혀 있지만, 주문을 받는 것은 브리지가 로그인해 있는 실서버입니다.'
/** 탭에는 실계좌라고 적혀 있는데 브리지는 모의투자 서버다. */
export const ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_NOTE =
  '⚠ 지금 고른 탭은 실계좌로 적혀 있지만, 주문을 받는 것은 브리지가 로그인해 있는 모의투자 서버입니다.'

// ★브리지에 닿지 못하는 동안 이 값은 «지금» 이 아니다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ, 2026-09-07)★
// `useBridgePortfolio` 는 `/balance` 가 `ok` 일 때만 `setBridgeServerKind` 를 부른다.
// 브리지 프로세스가 내려갔거나(`bridge_down`) 키움 로그인이 풀린 동안(`not_connected`)
// 스토어에는 **마지막으로 본 값**이 그대로 남는다. 표 셋(잔고·체결·미체결)은 조각
// ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᵗ 에서 이미 과거형으로 고쳤는데, **확인창 넷은 여전히 「지금 … 로그인해
// 있습니다」라고 단언**했다. 여기가 표보다 위험하다 — 표는 읽고 마는 자리지만
// 확인창은 그 다음 줄이 `orderBuy`/`orderSell` 이다. 키움에서 로그아웃한 고객이
// **다른 서버**(모의↔실)로 다시 로그인해 둔 채 [확인] 을 누를 수 있다.
// 판정은 새로 만들지 않고 표와 **같은 한 벌**(`bridgeLinkLost`)을 쓴다.
/** 브리지에 닿지 못하는 동안 — 마지막으로 본 것은 모의투자 서버였다. */
export const ORDER_ACCOUNT_BRIDGE_MOCK_STALE_NOTE =
  '마지막으로 확인했을 때 키움 브리지는 모의투자 서버에 로그인해 있었습니다 — 지금은 브리지에 닿지 못해 서버가 바뀌었는지 알 수 없습니다.'
/** 브리지에 닿지 못하는 동안 — 마지막으로 본 것은 실서버였다. */
export const ORDER_ACCOUNT_BRIDGE_REAL_STALE_NOTE =
  '마지막으로 확인했을 때 키움 브리지는 실서버에 로그인해 있었습니다 — 지금은 브리지에 닿지 못해 서버가 바뀌었는지 알 수 없습니다.'
/** 탭은 모의인데 마지막으로 본 브리지는 실서버였다 — ★돈이 실제로 나갈 수 있는 쪽★ */
export const ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_STALE_NOTE =
  '⚠ 지금 고른 탭은 모의투자로 적혀 있지만, 마지막으로 확인했을 때 브리지는 실서버에 로그인해 있었습니다 — 그대로라면 실제 자금으로 나갑니다.'
/** 탭은 실계좌인데 마지막으로 본 브리지는 모의투자 서버였다. */
export const ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_STALE_NOTE =
  '⚠ 지금 고른 탭은 실계좌로 적혀 있지만, 마지막으로 확인했을 때 브리지는 모의투자 서버에 로그인해 있었습니다 — 그대로라면 그 모의투자 서버로 나갑니다.'

// ★브리지에 못 닿는 동안은 «주문 자체가 안 나갈» 수 있다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ″, 2026-09-07)★
// 앞의 두 조각(ᶜ·ᶜ′)은 서버 종류·계좌번호를 과거형으로 바꿨다 — 「지금 그 계좌·그 서버가
// 맞는지 모른다」까지는 말하게 됐다. 그런데 **더 앞선 사실**을 아직 안 적었다:
// 국내주식 주문은 `api/bridge.ts` 의 `orderBuy`/`orderSell` 이 **같은 `BRIDGE_BASE`** 로
// 보낸다. 즉 잔고를 못 읽게 만든 그 사정이 주문 요청에도 그대로 걸린다.
//   · `bridge_down`   — `/balance` 요청 자체가 실패했다(연결 거부·타임아웃).
//                       `/order/buy` 도 같은 주소라 같은 곳에서 막힌다.
//   · `not_connected` — 브리지는 살아 있고 키움 로그인이 없다(`bridge_server.py`).
//                       주문 TR 도 로그인이 있어야 나간다.
// 고객은 확인창을 「계좌가 맞나」만 보는 자리로 읽는데, 실제로는 [확인] 을 눌러도
// 아무 일이 일어나지 않을 수 있는 회다. 그 사실을 누르기 **전에** 말한다.
//
// ★단언하지 않는다(§178)★ 이 판정의 근거는 **마지막 폴링 회**다(1초 주기). 그 사이
// 브리지가 다시 떴을 수 있으므로 「나가지 않습니다」가 아니라 「나가지 않을 수
// 있습니다」다. 주문을 막지도 않는다 — 막는 것은 이 파일의 일이 아니고(여기는 문구만
// 만든다), 실제로 붙어 있는 회에 고객의 주문을 못 내게 하면 그것이 더 큰 손해다.
//
// ★사정마다 고객이 할 일이 다르다★ 뒤 토막은 새 문장을 만들지 않고
// `balanceUnloadedActionNote` 한 벌을 그대로 쓴다(브리지 프로그램 실행 확인 ↔
// 브리지 창에서 로그인). 같은 원인에 두 화면이 다른 말을 하면 둘 중 하나는 거짓이 된다.
/**
 * ★★같은 병이 **정정·취소** 확인창에는 아직 그대로였다(2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⑷ᶜᵏ)★★
 * ★근거 — 소스로 셌다. 추측 0건★ 위 `bridgeOrderSendWarning` 을 부르는 곳은
 * `orderAccountLines` **한 곳**이고, 그것을 타는 확인창은 매수·매도·빠른실행·선물옵션
 * 넷이다. 그런데 브리지로 **주문을 되돌리는** 자리가 둘 더 있다 —
 * `PortfolioPanel` 미체결 표의 [정정]·[취소](`api/bridge.ts` `orderModify`·`orderCancel`,
 * **같은 `BRIDGE_BASE`**). 그 확인창 둘은 `pendingCancelConfirmText`·
 * `pendingModifyConfirmText` 가 짓는데 둘 다 이 파일을 안 부른다 — 즉 브리지가 죽어
 * 있는 동안에도 「이 취소가 나가기는 하는지」를 **한 마디도 안 했다.**
 * 미체결 표는 브리지에 못 닿아도 **마지막으로 본 줄을 그대로 띄운다**(일부러다 —
 * `bridgeLinkLost` 가 표 위에 사정을 적는다). 그래서 고객은 살아 있는 줄로 읽고
 * [취소] 를 누른다.
 * ★취소가 가장 위험하다★ 정정이 안 나가면 원래 주문이 원래 값으로 살아 있을 뿐이지만,
 * **취소가 안 나가면 그 주문은 그대로 체결된다.** 폰은 이 갈래를 이미 닫아 뒀다
 * (`src/lib/orderSendReach.ts` 의 `OrderSendKind` — 앞 토막은 한 벌, 뒤 토막만 갈래별).
 * PC 도 같은 규칙을 쓴다.
 *
 * ★뒤 토막을 갈래마다 다르게 두는 이유★ 못 닿은 회에 고객이 겪는 일이 갈래마다 다르다.
 * 취소 칸에 「이중 주문이 될 수 있습니다」를 적으면 정반대의 거짓말이 된다(§178).
 * ★「다시 시도」라고 하지 않는다★ 접수됐는지 모르는 회다 — 무엇을 다시 보라고만 한다.
 * ★폰과 달리 「[다시 조회]」를 가리키지 않는다★ PC 미체결 표는 1초 폴링이라 그 버튼이
 * 없다(`PortfolioPanel` 의 `useBridgePortfolio`). 없는 버튼을 가리키면 고객이 갇힌다.
 */
export type BridgeSendKind = 'order' | 'modify' | 'cancel'

/** 「무엇이」 같은 브리지로 나가는가. */
const BRIDGE_SEND_SUBJECT: Record<BridgeSendKind, string> = {
  order: '주문도',
  modify: '정정 요청도',
  cancel: '취소 요청도',
}

/** 「지금 누르면」 을 갈래의 말로. */
const BRIDGE_SEND_PRESS: Record<BridgeSendKind, string> = {
  order: '주문하면',
  modify: '정정해도',
  cancel: '취소해도',
}

/**
 * 보낸 **뒤** 무엇을 봐야 하는가 · 안 나갔으면 무엇이 남는가.
 * 주문 갈래는 `null` 이다 — 종전 문구(계좌 칸 + 사정 뒤토막)를 0글자도 안 바꾼다.
 */
const BRIDGE_SEND_AFTER: Record<BridgeSendKind, string | null> = {
  order: null,
  modify:
    '보낸 뒤 미체결 표에서 그 주문이 실제로 바뀌었는지 확인해 주세요 — 정정이 나가지 않았으면 원래 주문이 원래 가격·수량 그대로 살아 있습니다.',
  cancel:
    '보낸 뒤 미체결 표에서 그 주문이 실제로 사라졌는지 확인해 주세요 — 취소가 나가지 않았으면 주문은 그대로 살아 있어 체결될 수 있습니다.',
}

/** 앞 토막 한 벌 — 사정 둘 × 갈래 셋. 문장을 두 벌로 두지 않는다. */
function bridgeSendHead(reason: 'bridge_down' | 'not_connected', kind: BridgeSendKind): string {
  const why = reason === 'not_connected'
    ? '브리지는 실행 중이지만 증권사에 로그인되어 있지 않아'
    : '마지막 조회에서 브리지에 닿지 못했으니'
  return `⚠ ${BRIDGE_SEND_SUBJECT[kind]} 같은 키움 브리지로 나갑니다 — ${why}, 지금 ${BRIDGE_SEND_PRESS[kind]} 나가지 않을 수 있습니다.`
}

/** 브리지 프로세스에 못 닿은 회 — 주문 요청도 같은 주소로 간다. */
export const ORDER_ACCOUNT_BRIDGE_DOWN_SEND_NOTE = bridgeSendHead('bridge_down', 'order')
/** 브리지는 살아 있고 키움 로그인이 없는 회 — 주문 TR 도 로그인이 있어야 나간다. */
export const ORDER_ACCOUNT_BRIDGE_NOT_CONNECTED_SEND_NOTE = bridgeSendHead('not_connected', 'order')

/**
 * 브리지에 못 닿는 회에 확인창 맨 아래 붙일 한 줄. 닿아 있으면 `null`(= 종전 그대로).
 *
 * ★서버 종류를 아는지와 **무관하다**★ 옛 브리지(`bridgeServerKind === null`)도
 * 주문은 같은 주소로 나간다 — 이 줄은 그 값을 보지 않는다.
 *
 * @param kind 무엇을 내보내려는 회인가. 기본은 주문 — 종전 부르는 곳은 0글자 그대로다.
 */
export function bridgeOrderSendWarning(
  reason: BalanceUnloadedReason | null | undefined,
  kind: BridgeSendKind = 'order',
): string | null {
  if (!bridgeLinkLost(reason)) return null
  const head = bridgeSendHead(reason === 'not_connected' ? 'not_connected' : 'bridge_down', kind)
  const tail = BRIDGE_SEND_AFTER[kind]
  const action = balanceUnloadedActionNote(reason ?? null)
  return tail === null ? `${head} ${action}` : `${head} ${action} ${tail}`
}

function norm(v?: string | null): string {
  return typeof v === 'string' ? v.trim() : ''
}

/**
 * 인스턴스를 사람이 읽는 한 줄로. 적을 것이 없으면 `null`.
 *
 * `full` 은 가운뎃점으로 잇는다 — 증권사 이름 자체가 괄호를 품은 것이 있어
 * (`업비트 (Upbit)`) 괄호로 감싸면 「업비트 본계좌 (업비트 (Upbit) · 80…)」가 된다.
 */
function instanceTitle(account: OrderAccountInfo): { title: string; full: string } | null {
  const name = norm(account.name)
  const broker = norm(account.brokerType) ? brokerLabel(norm(account.brokerType)) : ''
  const accountNo = norm(account.accountNo)

  const title = name || broker || accountNo
  if (!title) return null

  // 이름이 이미 증권사를 품고 있으면(「키움증권 실전」 같은 기본 이름) 두 번 적지 않는다.
  const parts: string[] = []
  if (broker && broker !== title && !name.includes(broker)) parts.push(broker)
  if (accountNo && accountNo !== title) parts.push(accountNo)

  return { title, full: [title, ...parts].join(' · ') }
}

/**
 * 확인창 맨 위에 올릴 줄들. 적을 것이 하나도 없으면 `[]`
 * (계좌가 없다는 말은 이미 사유 줄이 한다 — 한 화면이 두 번 말하지 않는다).
 */
export function orderAccountLines(ask: OrderAccountAsk): string[] {
  const account = ask.account ?? null

  if (ask.route === 'backend') {
    // 적을 계좌가 없어도, 주문이 전송되지 않는 자산군이면 그 사실만이라도 말한다 —
    // 그것은 계좌를 몰라도 참이다.
    if (!account) return ask.orderBlocked ? [ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE] : []
    const t = instanceTitle(account)
    if (!t) return ask.orderBlocked ? [ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE] : []
    const lines = [`계좌: ${t.full}`]
    if (ask.orderBlocked) lines.push(ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE)
    else if (account.isMock === true) lines.push(ORDER_ACCOUNT_MOCK_NOTE)
    else if (account.isMock === false) lines.push(ORDER_ACCOUNT_LIVE_NOTE)
    return lines
  }

  // ── 브리지 갈래(국내주식) — 계좌를 정하는 것은 탭이 아니라 브리지 로그인이다.
  const bridgeNo = normalizeAccountNo(ask.bridgeAccountNo)
  const instNo = normalizeAccountNo(account?.accountNo)
  const t = account ? instanceTitle(account) : null
  const lines: string[] = []

  // ★계좌번호도 «마지막으로 본 것» 이다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ′, 2026-09-07)★
  // `useBridgePortfolio` 는 `/balance` 가 `ok` 인 회에만 `setBridgeAccountNo` 를 부른다 —
  // `setBridgeServerKind` 와 **같은 갈래**다. 그래서 브리지에 못 닿는 동안에는
  // 서버 종류뿐 아니라 **계좌번호도** 그때 값이 아니다. 직전 조각(ᶜ)은 서버 종류 줄만
  // 과거형으로 바꾸고 이 줄은 그대로 두어, 확인창이 한 화면에서 「마지막으로 확인했을
  // 때 … 서버였습니다」와 「계좌: 키움 브리지가 로그인해 있는 계좌 8012345611」을
  // 나란히 말했다. 고객이 로그아웃했다가 **다른 계좌**로 다시 로그인해 둘 수 있다.
  // 판정은 새로 만들지 않고 표 셋·서버 종류 줄과 **같은 한 벌**(`bridgeLinkLost`)이다.
  const bridgeStale = bridgeLinkLost(ask.balanceUnloadedReason)

  if (bridgeNo === null) {
    // 못 읽은 값을 짐작으로 채우지 않는다 — 대신 **무엇이 계좌를 정하는지**를 적는다.
    // 못 닿는 중이면 「아직」이 아니다(기다리면 온다는 말로 읽힌다).
    lines.push(bridgeStale
      ? '계좌: PC 의 키움 브리지가 로그인해 있는 계좌 (지금은 브리지에 닿지 못해 계좌번호를 읽지 못했습니다)'
      : '계좌: PC 의 키움 브리지가 로그인해 있는 계좌 (계좌번호를 아직 읽지 못했습니다)')
    if (t) lines.push(`지금 고른 탭: ${t.full}`)
  } else if (instNo !== null && instNo === bridgeNo) {
    // 브리지가 밝힌 번호와 탭의 번호가 같다 — 같은 계좌라고 말할 근거가 있다.
    // (못 닿는 중이면 그 근거는 «마지막으로 확인했을 때» 의 것이다.)
    lines.push(`계좌: ${t ? t.full : bridgeNo}`)
    lines.push(bridgeStale
      ? `마지막으로 확인했을 때 키움 브리지는 그 계좌(${bridgeNo})에 로그인해 있었습니다 —`
        + ' 지금은 브리지에 닿지 못해 계좌가 바뀌었는지 알 수 없습니다.'
      : `키움 브리지가 로그인해 있는 그 계좌(${bridgeNo})로 나갑니다.`)
  } else {
    lines.push(bridgeStale
      ? `계좌: 마지막으로 확인했을 때 키움 브리지가 로그인해 있던 계좌 ${bridgeNo}`
      : `계좌: 키움 브리지가 로그인해 있는 계좌 ${bridgeNo}`)
    if (t && instNo !== null) {
      lines.push(
        // ★확인창은 `confirm()` 이라 서식이 없다★ `**…**` 를 쓰면 별표가 그대로 보인다.
        // ★어긋남 경고는 못 닿는 중에도 지우지 않는다★ 브리지가 그대로 붙어 있으면
        // 주문은 여전히 탭이 아닌 그 계좌로 나간다 — 지울 자리가 아니다.
        bridgeStale
          ? `⚠ 지금 고른 탭 «${t.title}» 의 계좌번호(${instNo}) 와 다른 계좌였습니다 —`
            + ` 주문은 탭이 아니라 브리지가 로그인해 있는 계좌로 나가는데,`
            + ` 지금은 브리지에 닿지 못해 그 계좌가 바뀌었는지 알 수 없습니다.`
          : `⚠ 지금 고른 탭 «${t.title}» 의 계좌번호(${instNo}) 와 다른 계좌입니다 —`
            + ` 주문은 브리지가 로그인해 있는 ${bridgeNo} 로 나갑니다.`,
      )
    } else if (t) {
      lines.push(
        `지금 고른 탭 «${t.title}» 에는 계좌번호가 적혀 있지 않아 같은 계좌인지 확인할 수 없습니다.`,
      )
    }
  }

  // ── 모의 여부.
  // ★브리지가 밝혔으면 그 값이 이긴다(2026-09-07 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ)★ 위 주석이
  // 「앱이 읽을 수 있는 값이 아니다」라고 적어 둔 전제가 조각 ⓐ-3ᵖ³⁸ᵈ 로 바뀌었다 —
  // 브리지가 로그인 직후 읽은 `GetServerGubun` 을 `/balance` 에 실어 주고
  // (`bridge_server.py`), 그 값이 `store.bridgeServerKind` 로 들어온다. 주문을 실제로
  // 받는 것은 **그 서버**이므로, 탭의 `isMock` 보다 이 값이 앞선다.
  //   · 둘이 어긋나면 어긋났다고 적는다 — 특히 「탭은 모의 · 브리지는 실서버」는
  //     고객이 «안 나가는 줄 알고» 누르는 자리다.
  //   · `null`(옛 브리지·원문이 빈 값)이면 **종전 문구 그대로** — 모르는 것을
  //     모의라고도 실계좌라고도 부르지 않는다(§178).
  //   · 그 값이 **지금 것이 아닐 때**(브리지에 못 닿는 회)는 과거형으로 말한다
  //     (조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ) — 어긋남 경고는 그대로 낸다. 「마지막으로 본 것이
  //     실서버」는 브리지가 다시 붙었을 때 돈이 나가는 쪽이라 지울 자리가 아니다.
  const serverStale = bridgeStale
  if (ask.bridgeServerKind === 'real') {
    lines.push(serverStale ? ORDER_ACCOUNT_BRIDGE_REAL_STALE_NOTE : ORDER_ACCOUNT_BRIDGE_REAL_NOTE)
    if (account?.isMock === true) {
      lines.push(serverStale
        ? ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_STALE_NOTE
        : ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_NOTE)
    }
  } else if (ask.bridgeServerKind === 'mock') {
    lines.push(serverStale ? ORDER_ACCOUNT_BRIDGE_MOCK_STALE_NOTE : ORDER_ACCOUNT_BRIDGE_MOCK_NOTE)
    if (account?.isMock === false) {
      lines.push(serverStale
        ? ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_STALE_NOTE
        : ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_NOTE)
    }
  } else if (account?.isMock === false) {
    lines.push(ORDER_ACCOUNT_LIVE_NOTE)
  } else {
    lines.push(ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE)
  }

  // ── 그리고 «이 주문이 나가기는 하는가»(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ″).
  // 맨 아래에 둔다 — 바로 다음 줄이 「… 실행할까요?」다(`withOrderAccount`).
  const sendWarning = bridgeOrderSendWarning(ask.balanceUnloadedReason)
  if (sendWarning) lines.push(sendWarning)

  return lines
}

/**
 * 확인창 문구 맨 위에 계좌 칸을 붙인다. 적을 것이 없으면 종전 문구 그대로.
 *
 * ★계좌가 **먼저** 온다★ 계좌를 잘못 고른 것은 수량·가격을 아무리 확인해도
 * 여기서만 잡힌다(폰 확인창도 같은 순서다).
 */
export function withOrderAccount(text: string, ask: OrderAccountAsk): string {
  const lines = orderAccountLines(ask)
  if (lines.length === 0) return text
  return [...lines, '', text].join('\n')
}
