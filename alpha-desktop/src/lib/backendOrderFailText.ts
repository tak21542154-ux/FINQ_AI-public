/**
 * backendOrderFailText — **백엔드 인스턴스 주문**(`placeInstanceOrder`)이 실패했을 때의 사유 문구.
 *
 * ★왜 있나 — 지어낸 문제가 아니다★
 * `OrderPanel` 의 해외주식(us_stock) 갈래는 키움 OCX 브리지가 아니라 핀큐 백엔드
 * (`POST /api/instances/{id}/order`)로 주문을 보낸다. 그런데 실패하면 화면에 뜨는 말은
 * 둘뿐이었다 — 「주문 처리 중 오류가 발생했습니다」, 「증권사 연결을 확인해주세요」.
 * 코드를 쓰기 전에 **여기 도달하는 갈래를 세었다.**
 *
 * ⓐ 백엔드가 non-2xx 로 거절했다. `apiFetch`(`api/backend.ts:246`)는
 *    `Error("/api/instances/12/order → 400: {\"detail\":\"지정가는 price 필요\"}")` 를
 *    던진다 — ★상태코드도 `detail` 도 살아 있다★(브리지 `post()` 와 달리 버리지 않는다).
 *    실제 문구는 `instances.py:423~` 에 있다: 404 「인스턴스를 찾을 수 없습니다.」,
 *    400 「side/symbol/quantity/지정가는 price 필요」,
 *    500 「{broker} 어댑터 생성 실패 — API 키/Secret 확인 필요」.
 *    그런데 `catch` 가 이 문장을 통째로 지우고 「주문 처리 중 오류」로 덮었다.
 * ⓑ 응답이 시간 안에 오지 않았다. `timedFetch`(`api/backend.ts:189`)는 **POST 는
 *    재시도하지 않고** 「요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저
 *    확인해 주세요」라는 이미 정직한 문장을 던진다. ★이건 실패가 아니라 모름이다★
 *    그런데 화면은 「오류」라고 단정해 그 경고를 지웠다 — 믿고 다시 누르면 **이중 주문**이
 *    된다(§178 — 모르는 것을 안다고 말하지 않는다).
 * ⓒ 네트워크가 끊겼다(`TypeError: Failed to fetch`). 종전 문구는 「**증권사** 연결을
 *    확인해주세요」였는데, 해외주식에서 닿지 못한 곳은 증권사가 아니라 **핀큐 서버**다.
 *    고객이 엉뚱한 곳(HTS·키움 브리지)을 확인하게 된다.
 * ⓓ 백엔드가 200 으로 `{ok:false, message}` 를 줬다. `message` 가 비면 「주문 실패」
 *    넉 자뿐이었다 — 사유를 지어내지 않되, 어디를 볼지는 말해 준다.
 *
 * ★이 파일은 주문을 만들지 않는다★ 여기는 **문구만** 만든다.
 * `placeInstanceOrder` 인자와 `if (resp.ok)` 분기, 버튼을 거는 조건은 호출부 그대로다.
 */

import { isNetworkFailMessage, NETWORK_FAIL_CAUSE } from './apiErrorText'
import type { CoinOpenOrdersState } from './coinOpenOrders'
import { openOrdersTitle } from './coinOpenOrders'
import {
  isPaperEngineAccount, isPaperEngineOnCcxt, isPaperBrokerWithoutOpenOrdersPanel,
} from './paperEngineAccount'

export type BackendOrderKind = 'buy' | 'sell'

/**
 * ★모의인데 실제로 나가고, 그런데도 이 프로그램에 볼 곳이 없는 회(조각 ᵈʳᵛ-a¹ᶜ)★
 *
 * `paperEngineAccount.isPaperBrokerWithoutOpenOrdersPanel` 머리말이 실측을 적는다 —
 * 주문은 Alpaca paper 서버로 **나가고**, 「증권사 미체결 주문」 칸은 **답하지 못하고**
 * (`adapter_no_open_orders` · `items: null`), 이 프로그램 「체결」·「미체결」 표는
 * 키움 브리지 국내주식 장부라 **안 남는다.**
 *
 * ★낱말을 새로 짓지 않는다★ 머리말은 KIS 모의투자 갈래와 **같은 뼈대**이고,
 *   사유절(「이 증권사 연결에는 미체결 조회가 없어」)은 그 칸이 실제로 내는 말
 *   (`coinOpenOrders.openOrdersReasonNote` 의 `adapter_no_open_orders`)과 같은 말이며,
 *   끝줄은 `orderAcceptedText.PAPER_ENGINE_CCXT_NO_LEDGER_TEXT` 가 이미 쓰는 그 문장이다.
 *   폰이 2026-09-19 에 세운 한 벌(`orderPlaceResult.paperNoOpenOrdersPanelText`)과
 *   같은 사실을 PC 어휘로 적는다.
 * ★«안 나갔다» 고는 하지 않는다(§178)★ 이 계좌의 주문은 정말로 나갔다.
 * ★「잠시 뒤 다시 보세요」를 붙이지 않는다★ 이 계좌는 기다려도 그 칸에 안 뜬다.
 * ★여기(접수 갈래가 아니라 이 파일)에 두는 이유★ `orderAcceptedText` 가 이 파일을
 *   이미 한 방향으로 import 한다 — 반대로 두면 두 파일이 서로를 부른다.
 */
export function paperNoOpenOrdersPanelText(
  venue: string,
  assetClass: string | null | undefined,
): string {
  return (
    `이 ${venue} 연결에는 미체결 조회가 없어 아래 「${openOrdersTitle(assetClass)}」 칸도 ` +
    `사유 문장으로만 답합니다 — ` +
    `접수됐는지 이 프로그램에서 확인할 곳이 없습니다(안 나갔다는 뜻이 아닙니다)`
  )
}

/**
 * 주문이 실제로 나가는 곳. **문구 두 자리(ⓒ·ⓓ)에서만** 쓴다.
 * 해외주식은 증권사를 거치지만 코인은 거래소다 — 「증권사 연결을 확인해주세요」라고
 * 하면 코인 고객은 있지도 않은 증권사 연결을 찾게 된다(엉뚱한 곳을 보게 만든다).
 */
export type BackendOrderVenue = 'broker' | 'exchange'

const KIND_LABEL: Record<BackendOrderKind, string> = {
  buy: '매수',
  sell: '매도',
}

const VENUE_LABEL: Record<BackendOrderVenue, string> = {
  broker: '증권사',
  exchange: '거래소',
}

/**
 * ★「체결내역을 확인해주세요」가 가리키던 곳에 이 주문은 **한 건도 없다**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³)★
 *
 * ★지어낸 문제가 아니다 — 2026-09-18 에 소스로 셌다. 추측 0건.★
 *   ⑴ **이 파일을 부르는 자리는 전부 백엔드 인스턴스 주문이다.** `OrderPanel:316·360`
 *      (해외주식 — `if (isUsStock)` 안이고 브리지 갈래는 `manualOrderFailText` 로 따로 간다) ·
 *      `CoinOrderPanel:444·467`(코인) · `DerivativesOrderPanel:187·203`(파생). 셋 다
 *      `placeInstanceOrder` → `POST /api/instances/{id}/order` 다.
 *   ⑵ **이 프로그램의 「체결」·「미체결」 표는 그 주문을 구조적으로 못 본다.** 그 표를
 *      채우는 `setOrders` 호출부는 두 곳뿐이고 둘 다 키움 OCX 브리지 국내주식이다
 *      (`useBridgePortfolio.ts:120` · `useBridgeWS.ts:133` — 같은 사실을
 *      `orderListState.ORDER_LIST_SCOPE_NOTE` 가 이미 적어 두었다). 체결 토스트가 보는
 *      `GET /api/instances/fills/recent` 도 **`ScheduledStrategy` 의 entry/exit 체결만**
 *      읽으므로(`instances.py:423~`) 손으로 낸 이 주문은 거기에도 안 뜬다.
 *   ⑶ 그런데 종전 문구는 넷 다 「체결내역을 (먼저) 확인해주세요」로 끝났다. 특히 ⓑ
 *      타임아웃은 **이중 주문을 막으려고** 그 말을 하는 자리다 — 고객이 가리킨 표를
 *      열어 빈 목록을 보면 「안 나갔구나」로 읽고 한 번 더 누른다. 막으려던 바로 그
 *      실패다(폰에서 같은 뿌리를 닫은 조각 `ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ` 의 PC 쪽).
 *
 * ★모르면 말하지 않는다(§178)★ 모의인지 실계좌인지 **확인된** 회에만 갈라 적는다.
 *   `isMock` 이 `null`·생략이면 **종전 문구가 글자 그대로** 남는다(기존 호출부 무변경).
 */
export const BACKEND_ORDER_LEDGER_SCOPE =
  '이 주문은 이 프로그램 「체결」·「미체결」 표에 뜨지 않습니다(그 표는 키움 브리지 국내주식만 봅니다)'

/**
 * 아래 「…미체결 주문」 칸이 실패 문구에서 **가리킬 수 있는 상태**.
 *
 * ★제목 한 값으로 뭉치지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³⁴³)★ 종전에는 `string | null`
 * 하나였고, 그래서 「칸이 없다」와 「칸은 섰는데 아직 답이 안 왔다」가 **같은 null**
 * 이었다 — 둘은 고객에게 할 말이 다르다(전자는 바깥 앱, 후자는 기다리기).
 * 폰이 같은 자리에서 고른 이름과 같은 벌이다(`pendingOrdersView.PendingScopePanel`).
 */
export type OrderCheckPanel =
  | { kind: 'ready'; title: string }    // 물어봤고 목록을 받았다 — 그 칸을 가리킨다
  | { kind: 'asking'; title: string }   // 칸은 섰는데 답을 기다린다 — 기다리라고 말한다

/**
 * 아래 칸의 상태(`CoinOpenOrdersState` 한 벌)를 실패 문구가 쓸 값으로 옮긴다.
 *
 * ★제목을 여기서 짓지 않는다★ 화면이 실제로 그리는 제목을 **받아서** 쓴다
 * (주식은 `openOrdersTitle(assetClass)` · 코인은 `COIN_OPEN_ORDERS_TITLE`) —
 * 두 곳에서 따로 만들면 문구가 화면에 없는 칸 이름을 가리킨다.
 *
 * @returns `unknown`(모의 코인·키 없음·키움 OCX 브리지·조회 실패)과 `idle`(물어볼
 *          계좌가 아니다)은 `null` 이다 — 그 칸에 서 있는 것은 «사유 문장» 이거나
 *          아무것도 아니라, 가리키면 고객을 빈손으로 보낸다(§178).
 */
export function orderCheckPanelFor(
  state: CoinOpenOrdersState | null | undefined,
  title: string,
): OrderCheckPanel | null {
  if (!state) return null
  if (state.kind === 'list') return { kind: 'ready', title }
  if (state.kind === 'loading') return { kind: 'asking', title }
  return null
}

/**
 * 넘어온 값(종전 문자열 · 새 상태 객체)을 한 모양으로. 빈 제목은 «칸이 없다» 와 같다.
 *
 * ★접수 갈래도 같은 한 벌을 쓴다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²)★ `orderAcceptedText.
 * orderManageNotice` 가 이 함수를 그대로 부른다 — 「어느 칸을 가리켜도 되는가」의
 * 판정이 두 벌이 되면, 같은 화면에서 성공 문구와 실패 문구가 서로 다른 칸을 가리킨다.
 */
export function normalizeOrderCheckPanel(p: string | OrderCheckPanel | null | undefined): OrderCheckPanel | null {
  if (p == null) return null
  // ★종전 호출부는 문자열 한 값을 넘긴다★ 그 회는 «답을 받은 칸»(`ready`)이다 —
  //   글자가 한 자도 안 바뀐다.
  const panel: OrderCheckPanel = typeof p === 'string' ? { kind: 'ready', title: p } : p
  const title = (panel.title ?? '').trim()
  return title ? { kind: panel.kind, title } : null
}

/**
 * 「어디서 확인하나」를 계좌에 맞춰 한 줄로. ★모르는 회는 `null`★ — 그때는 부르는 쪽이
 * 종전 문장을 그대로 쓴다.
 *
 * ★모의 계좌는 밖에도 없다★ 모의투자 어댑터(`mock_broker.py`)는 증권사·거래소로
 * POST 를 하지 않으므로 「거래소 앱에서 보세요」가 곧 거짓이 된다. 이 프로그램의
 * 내장 모의투자판(`PaperTradingPanel` — `/api/paper/*`)은 **다른 장부**라 이 주문이
 * 거기에도 없다. 말할 수 있는 사실은 «확인할 곳이 없다» 하나다.
 */
export function orderCheckLedgerNote(p: {
  venue?: BackendOrderVenue
  /** 이 주문을 낸 계좌가 모의투자인가. **모르면 `null`** — 그때는 아무 말도 안 한다. */
  isMock?: boolean | null
  /**
   * 이 화면에 **물어봐서 답을 받은** 미체결 칸이 서 있으면 그 칸 제목
   * (`openOrdersTitle(assetClass)` · 코인은 `COIN_OPEN_ORDERS_TITLE`).
   *
   * ★칸이 «있다» 가 아니라 «물어봤다» 일 때만 넘긴다(§178)★ 못 물어본 회
   * (모의 코인·키 없음·조회 실패)에 그 칸에 서 있는 것은 **사유 문장**이라,
   * 거기로 보내면 고객은 빈손으로 보고 진짜로 확인할 수 있는 곳을 못 듣는다.
   * 폰이 같은 자리에서 고른 규칙과 같은 벌이다(조각 ᶜᵖⁿ-b⁶ᵃ¹ — `kind === 'list'`).
   *
   * 안 넘기거나 `null` 이면 **종전 문장 글자 그대로**다.
   */
  openOrdersPanel?: string | OrderCheckPanel | null
  /**
   * 이 계좌가 **제품 안 가상엔진**인지 가리는 값(`isPaperEngineAccount`).
   *
   * ★안 넘기면 «모른다» 라 종전 문구가 글자 그대로 남는다★ 기존 호출부 무변경이다.
   * 넘기면 모의 계좌가 둘로 갈린다 — 제품 안 엔진(모의 코인·현물·선물)과
   * **KIS 모의투자 실제 서버**(모의 해외주식 · 한투 모의 국내주식).
   */
  assetClass?: string | null
  brokerType?: string | null
  /**
   * 이 주문을 받은 어댑터가 **거래소 testnet 에 붙었다**고 스스로 낸 값
   * (`POST /api/instances/{id}/order` 의 `sandbox`). ★모르면 생략한다★ —
   * 안 넘기면 칸 상태(`ready`)로만 가르고, 그마저 없으면 종전 문구 그대로다.
   */
  sandbox?: boolean | null
}): string | null {
  const venue = VENUE_LABEL[p.venue ?? 'broker']
  const panel = normalizeOrderCheckPanel(p.openOrdersPanel)
  const asking = panel?.kind === 'asking'
  // ★«모의 계좌» 를 한 덩어리로 보지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ)★ 자산군을
  //   **받은** 회에만 가른다 — 못 받으면 아래에서 종전 문장 그대로 간다.
  const knowsAccount = (p.assetClass ?? '').trim() !== ''
  const kisMock = knowsAccount && !isPaperEngineAccount(p)
  // ★모의 현물·선물이 «testnet 에 붙은» 회는 「확인할 곳이 없다」가 거짓이다
  //   (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵞ · 2026-09-19)★ 같은 화면의 **접수 갈래**는 이미
  //   이 회를 가른다(`orderAcceptedText.isPaperEngineOnCcxt` — `panel.kind === 'ready'`
  //   또는 `sandbox === true`). 실패·모름 갈래만 그 값을 안 받아, 주문이 진짜로
  //   testnet 에 걸린 고객이 「접수됐는지 이 프로그램에서 확인할 곳이 없습니다」를
  //   읽고 같은 주문을 한 번 더 냈다.
  // ★지어낸 사실이 아니다★ 모의 계좌에 목록이 **왔다는 것 자체가** sandbox 였다는
  //   뜻이고(라우트의 `is_paper and not adapter_is_sandbox(adapter)` 가 문이다 —
  //   `routes/instances.py`), `sandbox === true` 는 어댑터가 **스스로 낸** 값이다.
  const paperTestnet = isPaperEngineOnCcxt(p) && (panel?.kind === 'ready' || p.sandbox === true)
  if (p.isMock === false) {
    const head = `확인은 ${venue} 앱의 체결내역에서 해주세요 — ${BACKEND_ORDER_LEDGER_SCOPE}`
    // ★앱 밖으로만 내보내지 않는다★ 같은 화면 아래 칸이 **걸려 있는지**는 답한다.
    //   체결 여부는 여전히 밖에서 봐야 하므로 그 한계를 같이 적는다(§178).
    if (!panel) return head
    return asking
      ? `${head}. 아직 걸려 있는지는 아래 「${panel.title}」 칸에서 지금 조회하고 있습니다`
      : `${head}. 아직 걸려 있는지는 아래 「${panel.title}」 칸에서 볼 수 있습니다(체결된 주문은 그 칸에 없습니다)`
  }
  if (p.isMock === true) {
    // ★칸이 «답하는» 회만 짚는다(2026-09-20 · 조각 ᵈʳᵛ-a¹ᶜ)★ Alpaca 모의 해외주식은
    //   실제 paper 서버로 나가지만 그 칸은 `adapter_no_open_orders` 로만 답한다
    //   (`paperEngineAccount.isPaperBrokerWithoutOpenOrdersPanel` 머리말의 실측).
    //   아래 KIS 모의투자 갈래로 보내면 「잠시 뒤 다시 보세요」·「확인해 주세요」라고
    //   하게 되는데, 기다려도 안 뜨는 빈 칸을 본 고객이 「안 나갔구나」로 읽고 한 번 더
    //   낸다. ★같은 화면의 접수 갈래가 이미 이 회를 가른다★ — 두 갈래가 다른 말을
    //   하면 한 화면이 스스로 뒤집힌다(`orderAcceptedText` 의 같은 자리).
    if (isPaperBrokerWithoutOpenOrdersPanel(p)) {
      return (
        `${BACKEND_ORDER_LEDGER_SCOPE} — 다만 이 계좌는 모의투자여도 ${venue} 모의투자 ` +
        `서버로 실제 주문이 나갑니다. ${paperNoOpenOrdersPanelText(venue, p.assetClass)}`
      )
    }
    // ★같은 「모의」인데 할 말이 정반대인 자리다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ · 2026-09-18)★
    //   모의 해외주식·한투 모의 국내주식은 **KIS 모의투자 실제 서버**로 주문이 나간다
    //   (`instance_open_orders.PAPER_ENGINE_ASSET_CLASSES` 에 `us_stock`·`stock`(비 mock)
    //   이 없어 서버가 진짜로 묻는다). 그 계좌에 「모의 계좌라 증권사 앱에도 없습니다」·
    //   「확인할 곳이 없습니다」는 **거짓**이다 — 조회가 실패한 회(키 오류·5xx)에 그 말을
    //   읽은 고객은 실재하는 미체결을 없는 것으로 알고 같은 주문을 한 번 더 낸다.
    // ★새 문구를 짓지 않는다★ testnet 절은 접수 갈래가 이미 쓰는 그 말이다
    //   (`orderAcceptedText` — 「모의투자여도 … testnet 으로 실제 주문이 나갑니다」).
    const head = paperTestnet
      ? `${BACKEND_ORDER_LEDGER_SCOPE} — 다만 이 계좌는 모의투자여도 ${venue} testnet 으로 실제 주문이 나갑니다.`
      : kisMock
      ? `${BACKEND_ORDER_LEDGER_SCOPE} — 다만 이 계좌는 모의투자여도 ${venue} 모의투자 서버로 실제 주문이 나갑니다.`
      : `${BACKEND_ORDER_LEDGER_SCOPE} — 모의 계좌라 ${venue} 앱에도 없습니다.`
    // ★「확인할 곳이 없습니다」가 거짓이 되는 자리다★ 주식 모의는 KIS 모의투자
    //   **실제 서버**라 미체결이 실재하고 서버가 진짜로 답한다
    //   (`services/instance_open_orders.PAPER_ENGINE_ASSET_CLASSES` 에 `stock`·
    //   `us_stock` 이 없다). 그 회에는 바로 아래 칸이 그 목록을 그리고 있었는데
    //   문구는 「확인할 곳이 없다」고 말해, 고객이 같은 주문을 한 번 더 냈다.
    // ★«아직 답이 안 온» 회를 «확인할 곳이 없는» 회와 뭉치지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³⁴³)★
    //   그 틈은 순간이 아니다 — 이 칸의 조회는 `timedFetch` 를 타므로 평시 최대 20초
    //   (`API_TIMEOUT_MS`), 서버가 자고 있으면 콜드스타트 재시도까지 **최대 140초**다
    //   (`COLD_START_TIMEOUT_MS=120_000` · 2026-08-23 실측 콜드스타트 64.6초).
    //   게다가 `loading` 은 **화면을 열거나 계좌·자산군을 바꾼 직후** 서는 상태라,
    //   막 열고 첫 주문을 내는 바로 그 순간이 이 틈이다. 그 회에 「확인할 곳이
    //   없습니다」는 거짓이고(아래 칸이 지금 그 답을 받아 오는 중이다), 읽은 고객은
    //   같은 주문을 한 번 더 낸다.
    // ★그래도 «있다»고는 안 한다(§178)★ 조회 중이라는 사실만 말한다.
    if (!panel) {
      // ★가리킬 칸을 못 받은 회에는 «가리키지» 않는다(§178)★ testnet 으로 나갔다는
      //   사실 하나만 적는다 — 접수 갈래가 같은 자리에서 고른 규칙과 같은 벌이다.
      if (paperTestnet) return head
      // ★「확인할 곳이 없다」가 참인 회는 제품 안 엔진뿐이다★ 그 회는 종전 글자 그대로.
      if (!kisMock) return `${head} 접수됐는지 이 프로그램에서 확인할 곳이 없습니다(안 나갔다는 뜻이 아닙니다)`
      // ★KIS 모의투자 회 — 답을 못 받았을 뿐이고, 그 칸은 화면에 서 있다★
      //   `us_stock` 은 `stockOpenOrdersAskable` 이 늘 `true` 라 칸이 `idle` 이 아니고
      //   (`OrderPanel:706` — `kind !== 'idle'` 이면 그린다), 15초마다 스스로 다시 묻는다.
      //   그러니 말할 수 있는 사실은 «지금 못 잰 것» 이지 «볼 곳이 없는 것» 이 아니다.
      return (
        `${head} 접수됐는지 지금은 확인하지 못했습니다(안 나갔다는 뜻이 아닙니다) — ` +
        `걸려 있는지는 아래 「${openOrdersTitle(p.assetClass)}」 칸을 잠시 뒤 다시 보세요` +
        `(체결된 주문은 그 칸에 없습니다)`
      )
    }
    return asking
      ? `${head} 걸려 있는지는 아래 「${panel.title}」 칸에서 지금 조회하고 있습니다(체결된 주문은 그 칸에 없습니다)`
      : `${head} 걸려 있는지는 아래 「${panel.title}」 칸에서 확인해 주세요(체결된 주문은 그 칸에 없습니다)`
  }
  return null
}

/** 호출부가 화면에 띄운 방향 라벨(코인 선물의 「매수 · 롱」 등)이 있으면 그것을 쓴다. */
function labelOf(kind: BackendOrderKind, label?: string | null): string {
  const l = (label ?? '').trim()
  return l || KIND_LABEL[kind]
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return ''
}

/**
 * ⓑ 모름 갈래인가.
 * `timedFetch` 는 POST 타임아웃에만 「응답하지 않았습니다」를 담아 던진다.
 * 콜드스타트 갈래(「서버가 응답하지 않습니다(90초 대기)」)는 GET 전용이라 여기 안 온다.
 */
function isTimeout(error: unknown): boolean {
  return messageOf(error).includes('응답하지 않았습니다')
}

/** `apiFetch` 가 던진 `"<path> → 400: <body>"` 에서 상태코드를 되찾는다. 없으면 `null`. */
function httpStatusOf(error: unknown): number | null {
  const m = /→\s*(\d{3})\s*:/.exec(messageOf(error))
  return m ? Number(m[1]) : null
}

/**
 * 같은 문장에서 백엔드가 준 사유를 되찾는다.
 * FastAPI 는 `{"detail":"..."}` 로 주지만, 문자열이 아닌 형태(422 의 배열 등)나
 * JSON 이 아닌 본문도 온다 — 그런 것은 **지어내지 않고** `null` 을 돌려준다.
 */
function detailOf(error: unknown): string | null {
  const m = /→\s*\d{3}\s*:\s*([\s\S]+)$/.exec(messageOf(error))
  const body = m?.[1]?.trim()
  if (!body) return null
  try {
    const parsed = JSON.parse(body)
    const d = parsed?.detail
    if (typeof d === 'string' && d.trim()) return d.trim()
    return null
  } catch {
    // JSON 이 아니면 본문을 그대로 쓴다 — 단 HTML 통짜 응답은 사유가 아니다.
    return body.startsWith('<') ? null : body
  }
}

/**
 * ⓒ 네트워크 자체가 끊긴 갈래인가(`TypeError: Failed to fetch`).
 *
 * ★판정을 두 벌로 두지 않는다 — `apiErrorText.isNetworkFailMessage` 한 벌을 쓴다
 *   (2026-09-20 · 조각 ᵈʳᵛ-a³)★ 종전에는 이 파일이 규칙을 **베껴** 두고
 *   `includes('networkerror')` 처럼 **부분 일치**로 봤다. 같은 저장소의
 *   `apiErrorText` 는 바로 그것을 하지 말라고 못 박아 두고 있다 —
 *   「서버가 준 사유 안에 이 말이 들어 있을 수 있다 … 그건 **서버에 닿은 것**이라
 *   「연결하지 못했습니다」라고 말하면 거짓이다」.
 *
 * ★그 거짓이 실제로 도착하는 자리를 소스로 셌다(추측 0건)★ 코인 주문이
 *   **보낸 뒤 연결이 끊긴** 회에 `ccxt/base/exchange.py:726` 이
 *   `ConnectionResetError` → `NetworkError`(`ccxt/base/errors.py:176`)를 던지고,
 *   주문 라우트(`instances.py:1267`)가 그것을 `order_error_message(e)` 로 감싸
 *   **HTTP 500 + `(오류 종류: NetworkError)`** 로 내보낸다. 그 `detail` 은
 *   「이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — 같은 주문을 다시
 *   내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.」 다.
 *   부분 일치는 그 회를 여기서 물어 **아래 상태코드 갈래에 닿기 전에**
 *   「핀큐 서버에 닿지 못했습니다. 인터넷 연결을 확인해주세요」로 덮었다 —
 *   서버는 답했고(500), 끊긴 곳은 거래소이며, 주문은 **나갔을 수 있다.**
 *   ⑴ 「실패」로 단정하고 ⑵ 이중주문을 막는 그 한 줄을 지우는 자리였다.
 */
function isNetworkDown(error: unknown): boolean {
  return isNetworkFailMessage(messageOf(error))
}

/**
 * «다시 누르기 전에 확인하라» 한 절 — **이중 주문을 막는 자리**.
 *
 * ★한 벌로 둔다★ 타임아웃(ⓑ)과 「핀큐 서버에 닿지 못했다」(ⓒ)는 사정이 같다 —
 * 둘 다 요청이 나갔는지·서버가 받았는지를 **모르는** 회다. 두 자리에 문장을 따로
 * 두면 한쪽만 고쳐지는 날이 온다(실제로 ⓒ 에는 이 한 줄이 아예 없었다).
 *
 * ★「확인하라」로 끝내지 않는다★ **어디를** 봐야 하는지까지 말해야 한다 —
 * 이 프로그램의 「체결」 표가 아니다. 가리킬 곳이 «확인된» 회에만 `where` 가 붙는다.
 *
 * 문장 모양은 `orderResultWarning.ACTION_CLAUSE` 가 물어 결과창에서 ⚠️ 한 줄로
 * 갈라 그려진다 — 글자를 바꾸면 그 강조가 조용히 사라진다.
 */
function orderRecheckClause(where: string | null): string {
  return where
    ? `다시 누르기 전에 결과를 먼저 확인해주세요(이중 주문이 될 수 있습니다). ${where}`
    : '다시 누르기 전에 체결내역을 먼저 확인해주세요(이중 주문이 될 수 있습니다)'
}

/**
 * 던져진 예외로 실패 토스트 문구를 만든다.
 *
 * @param error `placeInstanceOrder` 가 던진 것.
 */
export function backendOrderFailText(p: {
  kind: BackendOrderKind
  error: unknown
  /** 기본값 `'broker'` — 기존 호출부(해외주식)의 문구를 바꾸지 않는다. */
  venue?: BackendOrderVenue
  /** 화면 버튼과 같은 방향 라벨. 없으면 `'매수'`/`'매도'`. */
  label?: string | null
  /**
   * 이 주문을 낸 계좌가 모의투자인가. **「어디서 확인하나」를 가를 때만** 쓴다
   * (`orderCheckLedgerNote`). 안 넘기면 종전 문구 그대로다.
   */
  isMock?: boolean | null
  /**
   * 이 화면에 선 미체결 칸의 상태(`orderCheckPanelFor`). 문자열을 넘기면 종전처럼
   * «답을 받은 칸» 으로 읽는다. 없거나 `null` 이면 종전 문구 그대로.
   */
  openOrdersPanel?: string | OrderCheckPanel | null
  /**
   * 이 계좌가 **제품 안 가상엔진**인가를 가리는 값(`orderCheckLedgerNote` 로 그대로 간다).
   * 안 넘기면 모의 계좌에 종전 문구가 글자 그대로 남는다.
   */
  assetClass?: string | null
  brokerType?: string | null
  /**
   * 어댑터가 **testnet 에 붙었다**고 스스로 낸 값(`orderCheckLedgerNote` 로 그대로 간다).
   * 안 넘기면 칸 상태로만 가른다 — 기존 호출부는 한 글자도 안 바뀐다.
   */
  sandbox?: boolean | null
}): string {
  const label = labelOf(p.kind, p.label)
  const venue = VENUE_LABEL[p.venue ?? 'broker']
  // ★가리킬 곳이 «확인된» 회에만 갈라 적는다★ 모르면 `null` → 종전 문장 그대로.
  const where = orderCheckLedgerNote({
    venue: p.venue, isMock: p.isMock, openOrdersPanel: p.openOrdersPanel,
    assetClass: p.assetClass, brokerType: p.brokerType, sandbox: p.sandbox,
  })

  // ⓑ 모름 — 접수됐을 수 있다. 「실패」라고 단정하지 않는다.
  if (isTimeout(p.error)) {
    const head = `${label} 주문의 응답이 오지 않았습니다 — 실패인지 접수인지 알 수 없습니다.`
    return `${head} ${orderRecheckClause(where)}`
  }

  // ⓒ 핀큐 서버에 닿지 못했다. 증권사가 아니다.
  // ★고객 탓으로 단정하지 않는다(2026-09-20 · 조각 ᵈʳᵛ-g⁶ · §178)★ 종전 꼬리는
  //   「인터넷 연결을 확인해주세요」였다. 그런데 이 갈래(`isNetworkFailMessage` —
  //   완전 일치 `Failed to fetch`)가 아는 것은 「요청이 서버까지 가지 못했다」 하나뿐이고,
  //   고객 인터넷인지·DNS 인지·Render 가 내려간 것인지 브라우저는 구분해 주지 않는다.
  //   그래서 서버가 죽은 날 고객이 **멀쩡한 공유기를 껐다 켜며** 주문을 못 냈다.
  //   까닭은 제품이 이미 쓰는 한 벌(`apiErrorText.NETWORK_FAIL_CAUSE` — 49곳이 쓰는
  //   `NETWORK_FAIL_REASON` 의 까닭 절 그대로)을 가리킨다. 새 어휘는 0줄이다.
  // ★「잠시 후 다시 시도해 주세요」는 붙이지 않는다★ 이 자리는 **주문**이다.
  //   `Failed to fetch` 는 요청이 나가다 끊긴 회도 삼키므로 다시 누르라고 하면
  //   이중 주문이 될 수 있다 — 바로 위 타임아웃 갈래가 같은 이유로 확인부터 시킨다.
  // ★「실패」라고 단정하지 않는다(2026-09-20 · 조각 ᵈʳᵛ-j · §178)★ 바로 위 주석이
  //   이미 적어 둔 사실 — `Failed to fetch` 는 **요청이 나가다 끊긴 회도 삼킨다** —
  //   과, 첫머리 「매수 실패 —」가 서로를 뒤집고 있었다. 한 상자 안에서 앞머리는
  //   「실패했다」고 못 박고 본문은 「나갔는지 모른다」를 뜻하는 꼴이다. 게다가 이
  //   갈래에만 **이중 주문을 막는 그 한 줄이 없었다** — 바로 위 타임아웃 갈래와
  //   사정이 같은데(둘 다 「보냈는지·닿았는지 모른다」) 말만 정반대였다.
  //   폰은 같은 뿌리를 2026-09-18 에 이미 닫았다(`orderResultWarning.orderNetworkFailText`
  //   — 머리말이 RN 런타임 소스로 「서버가 받은 뒤 답만 못 온 회가 이 갈래로 온다」를
  //   세어 두었다). PC 만 남아 있었다.
  // ★새 어휘는 0줄이다★ 첫머리는 이 파일이 이미 쓰는 «모름» 제목
  //   (`${label} 주문 결과 확인 필요 —` · 아래 ⓐ·ⓓ 갈래와 같은 한 벌)이고,
  //   꼬리는 위 타임아웃 갈래와 **같은 한 벌**(`orderRecheckClause`)이다.
  if (isNetworkDown(p.error)) {
    const head = `${label} 주문 결과 확인 필요 — 핀큐 서버에 닿지 못했습니다. ${NETWORK_FAIL_CAUSE}(${venue} 문제가 아닙니다)`
    return `${head} ${orderRecheckClause(where)}`
  }

  // ⓐ 백엔드가 사유와 함께 거절했다.
  const status = httpStatusOf(p.error)
  if (status !== null) {
    const detail = detailOf(p.error)
    if (status === 401 || status === 403) {
      return `${label} 실패 — 로그인이 만료됐습니다. 다시 로그인한 뒤 주문해주세요`
    }
    if (detail) {
      // ★여기가 «모른다» 가 가장 많이 도착하는 자리다(2026-09-18 · 소스로 셌다)★
      //   주문 라우트(`instances.py:1008`)의 `except` 갈래는 **모든** 주문 예외를
      //   `HTTPException(500, order_error_message(e, is_mock=…))` 로 내보낸다. 그
      //   문장은 갈래를 가리지 않고 꼬리가 「이 주문이 … 나갔는지는 확인되지
      //   않았습니다」다 — 즉 이 `detail` 은 **접수됐을 수 있다**고 말하는데,
      //   종전에는 그 앞에 「매수 실패 —」를 붙여 한 상자 안에서 정반대를 말했다.
      //   `ok:false` 갈래는 앞 회차(`465e33c0c`)가 이미 고쳤는데, **예외로 끝난
      //   회는 그 함수를 지나지 않아** 그대로 남아 있었다.
      //   새 문구를 짓지 않고 `backendOrderRejectText` 가 쓰는 제목을 그대로 쓴다.
      if (orderReasonSaysUnknown(detail)) {
        // ★「연결 문제가 아닙니다」를 붙이지 않는다★ 이 갈래의 `detail` 은 하필
        //   「증권사·거래소에 연결하지 못했습니다」일 수 있어 바로 뒤에서 뒤집힌다.
        const head = `${label} 주문 결과 확인 필요 — ${detail} (HTTP ${status})`
        // 답이 위에 없는 회다 — 어디서 보는지가 «확인된» 때만 덧붙인다.
        return where ? `${head} ${where}` : head
      }
      const tail = status >= 500 ? '. 연결 문제가 아닙니다' : ''
      return `${label} 실패 — ${detail} (HTTP ${status})${tail}`
    }
    const what = status >= 500 ? '핀큐 서버 내부 오류' : '서버가 주문 요청을 거절했습니다'
    return where
      ? `${label} 실패 — ${what}(HTTP ${status}). ${where}`
      : `${label} 실패 — ${what}(HTTP ${status}). 체결내역을 확인해주세요`
  }

  // 상태코드도 타임아웃도 아니다 — 사유를 지어내지 않는다(§178).
  const raw = messageOf(p.error).trim()
  if (raw) return `${label} 실패 — ${raw}`
  return where
    ? `${label} 실패 — 사유를 알 수 없습니다. ${where}`
    : `${label} 실패 — 사유를 알 수 없습니다. 체결내역을 먼저 확인해주세요`
}

/**
 * 백엔드 `app/services/order_error_text.py` 의 `ORDER_ERROR_TAIL` **그대로**.
 *
 * ★베낀 것이지 새로 지은 것이 아니다★ 폰이 이미 같은 이유로 같은 상수를 들고 있다
 * (`alpha-mobile/src/lib/orderPlaceResult.ts` `ORDER_UNKNOWN_TAIL`). 시험이 이 상수를
 * 백엔드 원문과 글자까지 견주므로, 백엔드가 문장을 바꾼 날 여기가 먼저 깨진다.
 */
export const ORDER_UNKNOWN_TAIL =
  '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
  '같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.'

/**
 * 백엔드 `order_error_text.py` 의 `LIVE_ORDER_UNKNOWN_HEAD` **그대로** —
 * 실계좌 «모른다» 꼬리 **두 벌이 나눠 쓰는 첫 마디**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹).
 *
 * ★왜 한 마디를 따로 드나 — 소스로 셌다(2026-09-19). 추측 0건.★
 * 백엔드의 실계좌 꼬리는 **두 벌**이다. 위 `ORDER_UNKNOWN_TAIL`(=`ORDER_ERROR_TAIL`)
 * 과, 「어디서 확인하나」를 실제 칸으로 짚는 `live_order_error_tail(asset_class)` 다
 * (「… 「주문 → 정정/취소」 탭의 「거래소 미체결 주문」 칸에서 확인해 주세요 …」).
 * 뒤 마디만 다르고 **앞 마디는 글자까지 같다** — 그 앞 마디가 이 상수다.
 *
 * ★그러지 않으면 조용히 되돌아간다★ 서버가 코인 실계좌에 새 꼬리를 보내기 시작한
 * 날, 종전 꼬리 한 벌만 보던 판정은 그 회를 못 물어 `CoinOrderPanel` 이 다시
 * 「매수 실패」로 **단정**하고 `outcome:'rejected'` 로 돈다 — 폰과 같은 한 벌이다
 * (`alpha-mobile/src/lib/orderPlaceResult.ts` `LIVE_ORDER_UNKNOWN_HEAD`).
 */
export const LIVE_ORDER_UNKNOWN_HEAD =
  '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
  '같은 주문을 다시 내기 전에'

/**
 * 백엔드 `order_error_text.py` 의 `MOCK_ORDER_ERROR_TAIL` **그대로**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ¹ᵅ).
 *
 * ★지어낸 갈래가 아니다 — 소스로 셌다(2026-09-18)★ 주문 라우트는 실계좌와 모의투자가
 * **같이** 지나고, `except` 갈래가 `order_error_message(e, is_mock=inst.is_mock)` 를
 * 부른다(`instances.py:1008`). 모의 인스턴스면 꼬리가 이 문장으로 갈린다 — 「증권사·
 * 거래소」가 아니라 「모의투자 계좌에 접수됐는지」를 말한다.
 *
 * 그래서 `ORDER_UNKNOWN_TAIL` 하나만 보던 `orderReasonSaysUnknown` 은 **모의 계좌의
 * «모른다» 를 한 번도 물지 못했다.** 실자금이 아니라고 없는 문제가 아니다 — 모의투자는
 * 고객이 전략을 재는 자리라, 이중으로 들어간 주문이 섞인 잔고가 그대로 실계좌 설정이 된다.
 *
 * ★베낀 것이지 새로 지은 것이 아니다★ 폰도 같은 문장을 들고 있다
 * (`alpha-mobile/src/lib/orderResultWarning.ts` `MOCK_ORDER_UNKNOWN_TAIL`).
 * 시험이 세 곳을 글자까지 견주므로, 백엔드가 문장을 바꾼 날 여기가 먼저 깨진다.
 */
export const MOCK_ORDER_UNKNOWN_TAIL =
  '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ' +
  '같은 주문을 다시 내기 전에 체결·미체결 내역과 잔고를 반드시 확인해 주세요.'

/**
 * 백엔드 `order_error_text.py` 의 `MOCK_ORDER_UNKNOWN_HEAD` **그대로** —
 * 모의 «모른다» 꼬리 **넷이 나눠 쓰는 첫 마디**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²‴).
 *
 * ★왜 꼬리 한 벌로는 모자라나 — 소스로 셌다(2026-09-19). 추측 0건.★
 * 백엔드의 모의 꼬리는 위 `MOCK_ORDER_UNKNOWN_TAIL` 하나가 아니라 **넷**이다. 그 뒤
 * 회차들이 «어디서 확인하나» 를 계좌마다 갈라 적으면서 셋이 더 생겼다 —
 *   · `MOCK_RUNNING_ORDER_ERROR_TAIL`  (도는 제품 안 가상엔진 → 「계좌 → 체결」)
 *   · `MOCK_STOPPED_ORDER_ERROR_TAIL`  (멎은 가상엔진 → 가리킬 곳이 «없다»)
 *   · `KIS_PAPER_ORDER_ERROR_TAIL`     (KIS 모의투자 → 「증권사 미체결 주문」 칸)
 * 셋 다 뒤 마디만 다르고 첫 마디는 이 문장이다. 그런데 `orderReasonSaysUnknown` 은
 * **꼬리 한 벌을 통째로** 물고 있어 그 셋을 한 번도 못 잡았다 — 그 회의 고객은
 * 「매도 실패 — 이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 …」 라는,
 * 한 상자 안에서 정반대를 말하는 문장을 읽고 같은 주문을 한 번 더 냈다(§178).
 * 백엔드 `LIVE_ORDER_UNKNOWN_HEAD` 머리말이 「꼬리를 하나 더 만든 날 그 판정이 조용히
 * 거짓이 된다」 고 적어 둔 그 일이 모의 쪽에서 그대로 일어난 것이다.
 *
 * ★베낀 것이지 새로 지은 것이 아니다★ 시험이 백엔드 원문과 글자까지 견주므로,
 * 백엔드가 문장을 바꾼 날 여기가 먼저 깨진다.
 */
export const MOCK_ORDER_UNKNOWN_HEAD =
  '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — '

/**
 * 서버가 준 사유가 «접수됐는지 모른다» 고 말하고 있는가.
 *
 * ★지어낸 문제가 아니다 — 2026-09-18 에 소스로 셌다. 추측 0건.★
 *   국내 코인 어댑터 셋(`upbit_adapter`·`bithumb_adapter`·`coinone_adapter`)은 주문
 *   POST 예외를 **삼키고** `CryptoOrderResult(success=False, message=…)` 를 돌려주며,
 *   그 message 를 `order_submit_failure_message()` 가 짓는다
 *   (`alpha-backend/app/services/order_error_text.py:227`). 5xx 갈래는
 *   `f"{ORDER_VENUE_ERROR_HEAD} {ORDER_ERROR_TAIL} (HTTP …)"` 이고 타임아웃·연결 실패
 *   갈래도 `order_error_message()` 를 그대로 써서 같은 꼬리를 단다 — 즉 **`ok:false`
 *   인데 본문은 「나갔는지는 확인되지 않았습니다」** 라고 말한다. 그 회는 하필
 *   **거래소에 이미 접수돼 있을 수 있는** 회다.
 *
 * ★거절이 «확실한» 회는 한 글자도 안 바뀐다★ 4xx 갈래(`ORDER_REJECTED_HEAD`)에는
 *   이 꼬리가 붙지 않는다 — 거래소가 분명히 거절했고 나간 주문이 없다. 폰이 같은
 *   자리에서 고른 규칙과 **같은 벌**이다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ · `orderReasonSaysUnknown`).
 */
export function orderReasonSaysUnknown(reason?: string | null): boolean {
  const text = (reason ?? '').trim()
  if (!text) return false
  // 모의 갈래도 같은 사정이다 — 꼬리만 다르다(`MOCK_ORDER_UNKNOWN_TAIL` 머리말).
  // ★실계좌 꼬리는 «한 벌» 이 아니다(2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹)★ 서버는
  //   실계좌 코인 회에 「… 「거래소 미체결 주문」 칸에서 확인해 주세요 …」 로 **뒤
  //   마디가 다른** 꼬리를 보낸다. 두 벌이 나눠 쓰는 앞 마디로 물어야 그 회도 «모름»
  //   으로 선다(`LIVE_ORDER_UNKNOWN_HEAD` 머리말). 종전 꼬리는 이 마디로 시작하므로
  //   여태 물던 회의 판정은 한 글자도 안 바뀐다.
  // ★모의 꼬리도 «한 벌» 이 아니다(2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²‴)★ 서버의 모의
  //   꼬리는 넷이고(도는 가상엔진 · 멎은 가상엔진 · KIS 모의투자 · 그 밖) 뒤 마디만
  //   다르다. 꼬리 한 벌(`MOCK_ORDER_UNKNOWN_TAIL`)을 통째로 물던 종전 판정은 그중
  //   **셋을 한 번도 못 잡아** 모의 주문이 예외로 끝난 회를 「실패」로 단정했다.
  //   넷이 나눠 쓰는 앞 마디로 물어야 그 셋도 «모름» 으로 선다. 종전에 물던 꼬리는
  //   이 마디로 시작하므로 여태 물던 회의 판정은 한 글자도 안 바뀐다.
  return text.includes(LIVE_ORDER_UNKNOWN_HEAD) || text.includes(MOCK_ORDER_UNKNOWN_HEAD)
}

/**
 * ⓓ 백엔드가 200 으로 `{ok:false}` 를 준 경우의 문구.
 * `message` 가 있으면 그대로 쓰고, 없으면 **지어내지 않되** 어디를 볼지는 말해 준다.
 *
 * ★단, 그 `message` 가 «나갔는지 모른다» 고 말하는 회는 「실패」가 아니다(§178)★
 * `ok:false` 는 「우리가 성공을 못 봤다」는 뜻이지 「나간 주문이 없다」는 뜻이 아니다.
 */
export function backendOrderRejectText(p: {
  kind: BackendOrderKind
  message?: string | null
  venue?: BackendOrderVenue
  label?: string | null
  /** 이 주문을 낸 계좌가 모의투자인가. 모르면 종전 문구 그대로다. */
  isMock?: boolean | null
  /**
   * 이 화면에 선 미체결 칸의 상태(`orderCheckPanelFor`). 문자열을 넘기면 종전처럼
   * «답을 받은 칸» 으로 읽는다. 없거나 `null` 이면 종전 문구 그대로.
   */
  openOrdersPanel?: string | OrderCheckPanel | null
  /**
   * 이 계좌가 **제품 안 가상엔진**인가를 가리는 값(`orderCheckLedgerNote` 로 그대로 간다).
   * 안 넘기면 모의 계좌에 종전 문구가 글자 그대로 남는다.
   */
  assetClass?: string | null
  brokerType?: string | null
  /**
   * 어댑터가 **testnet 에 붙었다**고 스스로 낸 값(`orderCheckLedgerNote` 로 그대로 간다).
   * 안 넘기면 칸 상태로만 가른다 — 기존 호출부는 한 글자도 안 바뀐다.
   */
  sandbox?: boolean | null
}): string {
  const label = labelOf(p.kind, p.label)
  const venue = VENUE_LABEL[p.venue ?? 'broker']
  const msg = (p.message ?? '').trim()
  const where = orderCheckLedgerNote({
    venue: p.venue, isMock: p.isMock, openOrdersPanel: p.openOrdersPanel,
    assetClass: p.assetClass, brokerType: p.brokerType, sandbox: p.sandbox,
  })
  // ★서버가 «모른다» 고 적어 보낸 회는 거절이 아니다★ 종전에는 사유가 있으면
  //   무조건 「매수 실패 — …」 로 단정해, 한 상자 안에서 첫머리는 「실패」·본문은
  //   「나갔는지 확인되지 않았습니다」로 정반대를 말했다. 그 말을 읽고 같은 주문을
  //   한 번 더 누르면 실자금 이중주문이다. 새 문구를 짓지 않고 폰이 쓰는 제목
  //   (`ORDER_TITLE_UNKNOWN` = 「주문 결과 확인 필요」)을 그대로 쓴다.
  if (msg && orderReasonSaysUnknown(msg)) {
    const head = `${label} 주문 결과 확인 필요 — ${msg}`
    // 사유가 «모른다» 면 답이 위에 없다 — 어디서 보는지를 말해야 한다.
    // 가리킬 곳이 «확인된» 회에만 붙인다(모르면 `null` → 서버 문장 그대로다).
    return where ? `${head} ${where}` : head
  }
  // ★사유를 아는 회에는 아무것도 덧붙이지 않는다★ 답이 이미 나온 자리에 확인을
  //   권하면 고객이 없는 일을 찾는다(폰 `orderPlaceResult` 와 같은 규약).
  if (msg) return `${label} 실패 — ${msg}`
  if (where === null) {
    return `${label} 실패 — 서버가 사유를 주지 않았습니다. 체결내역과 ${venue} 연결 상태를 확인해주세요`
  }
  // ★모의 계좌에는 «연결 상태» 라는 것이 없다★ 모의투자 어댑터는 밖으로 POST 를
  //   하지 않으므로 「거래소 연결 상태를 확인하라」가 엉뚱한 곳을 보게 만든다.
  if (p.isMock === true) {
    return `${label} 실패 — 서버가 사유를 주지 않았습니다. ${where}`
  }
  return `${label} 실패 — 서버가 사유를 주지 않았습니다. ${venue} 연결 상태를 확인해주세요 — ${where}`
}

/**
 * ⓔ **주문이 나가지 않았다** — 국내 선물옵션 실주문 게이트.
 *
 * ★지어낸 갈래가 아니다★ 백엔드 어댑터(`kis_derivatives_broker.py:272~278`)는
 * `_LIVE_ORDER_ENABLED=False` 인 동안 KIS 로 POST 를 **하지 않고**
 * 「선물옵션 실주문 미검증 — 실키(선물옵션 계좌)·장중 검증 후 _LIVE_ORDER_ENABLED
 * 활성화 필요. (주문 미전송)」을 돌려준다. 라우트(`instances.py`)는 이것을
 * **HTTP 200 + `ok:false`** 로 내보낸다 — 즉 거절이 아니라 **미전송**이다.
 *
 * 그래서 `backendOrderRejectText` 를 그대로 쓸 수 없다. 그 문구는
 * 「체결내역과 증권사 연결 상태를 확인해주세요」로 끝나는데, 주문이 아예 안 나갔으니
 * 체결내역에는 아무것도 없고 증권사 연결도 원인이 아니다 — 엉뚱한 곳을 보게 만든다.
 * 게다가 원문에는 **소스코드 변수명**(`_LIVE_ORDER_ENABLED`)이 들어 있다.
 */
export function isOrderNotSentMessage(message?: string | null): boolean {
  const m = (message ?? '').trim()
  if (!m) return false
  return m.includes('주문 미전송') || m.includes('_LIVE_ORDER_ENABLED') || m.includes('실주문 경로 비활성')
}

/**
 * ⓔ 의 문구. **주문이 나가지 않았다는 사실을 먼저** 말하고, 확인할 필요가 없는 곳
 * (체결내역·증권사 연결)으로 보내지 않는다. 내부 변수명은 화면에 내지 않는다.
 *
 * ★「(실계좌 검증 단계)」를 뺐다 — 고객이 할 수 있는 일처럼 읽혔다★
 *   (2026-09-20 실측 · 소스로 셌다 · 추측 0건) 이 문구가 서는 자리는 고객이
 *   **[매수]·[매도] 를 방금 누른** 순간이다. 「실계좌 검증 단계」는 「내 실계좌가
 *   아직 안 붙어서 그렇구나」로 읽힌다. 그런데 막는 것은
 *   `kis_derivatives_broker.py:42` 의 **모듈 상수** `_LIVE_ORDER_ENABLED = False`
 *   이고 `_place()` 는 고객의 키를 **한 번도 보지 않는다** — 실계좌 앱키·시크릿을
 *   넣어도 달라지는 것이 한 건도 없다(§178).
 *   어휘는 같은 패널 위쪽 배너(`liveOrderBlockedNotice.manualOrderLiveOrderBlockedNotice`)
 *   와 같은 한 벌이다 — 한 화면이 위아래로 다른 말을 하면 안 된다.
 */
export function orderNotSentText(p: {
  kind: BackendOrderKind
  /** 화면 버튼과 같은 방향 라벨. 없으면 `'매수'`/`'매도'`. */
  label?: string | null
}): string {
  const label = labelOf(p.kind, p.label)
  return `${label} 주문이 전송되지 않았습니다 — 선물옵션 실주문은 아직 열려 있지 않습니다. 증권사 앱키를 연동하셔도 지금은 같습니다. 주문이 나간 것이 아니니 체결내역에는 아무것도 남지 않습니다`
}
