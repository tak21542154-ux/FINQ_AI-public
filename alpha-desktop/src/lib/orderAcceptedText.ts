/**
 * orderAcceptedText — **주문이 접수됐다고 할 때** 화면이 무엇을 말할지 정한다.
 * (2026-09-07, 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵈ — 폰에서 닫은 자리의 PC 쪽.)
 *
 * ★지어낸 문제가 아니다 — 백엔드 소스로 셌다★
 *   `POST /api/instances/{id}/order`(`instances.py:643~`)는 성공/실패를 모두 **HTTP 200**
 *   으로 주고, 접수 여부는 본문 `ok`, 번호는 `order_id`, 서버가 할 말은 `message` 다.
 *
 *   ⓐ **나가지도 않은 주문이 「주문 접수」로 떴다.**
 *      `alpaca_broker._place`(`:158~163`)는 API 키가 없으면 밖으로 POST 를 **하지 않고**
 *      `OrderResult(success=True, order_no="mock-buy-AAPL", message="[mock] buy AAPL 10@mkt")`
 *      를 돌려준다. 라우트는 그대로 `ok:true` 로 내보낸다. 그 회가 흉내였다는 사실은
 *      **`message` 의 `[mock]` 한 자리에만** 있는데, 세 주문 패널의 접수 갈래
 *      (`OrderPanel:190`·`CoinOrderPanel:344`·`DerivativesOrderPanel:135`)는
 *      `message` 를 **하나도 읽지 않았다.** 고객은 증권사에 닿지도 않은 주문의
 *      체결을 기다린다(§178 성공 위장).
 *   ⓑ **접수됐다면서 번호 자리에 `-` 만 찍혔다.** 국내외 증권사 어댑터는
 *      `order_no=data.get("output", {}).get("ODNO", "")` 처럼 **빈 문자열**을 기본값으로
 *      쓴다(`kis_overseas_broker.py:181`, `hantu_broker.py:386`, `nh_broker.py:132` …).
 *      즉 `ok:true` + `order_id:""` 는 구조적으로 나올 수 있는 답이다. 그런데 화면은
 *      `` `주문 접수: ${resp.order_id ?? '-'}` `` 였다 — `??` 는 빈 문자열을 못 걸러
 *      「주문 접수: 」로 **아무것도 없이** 끝나고, 번호를 못 받았다는 사실도, 그러면
 *      정정·취소를 어떻게 해야 하는지도 한 글자도 없었다.
 *   ⓒ **서버가 접수와 함께 준 말이 전부 버려졌다.** 모의투자 어댑터
 *      (`mock_broker.py:244~247`)는 부분체결·지연시세 같은 사정을 `message`(=`reason`)로
 *      싣는데 화면이 안 읽었다.
 *
 * ★이 파일이 정하는 것은 문구뿐이다★ 주문 인자·전송·`if (resp.ok)` 분기는 호출부 그대로다.
 */

import type { OrderSendOutcome } from './filledQtyScope'
import {
  BACKEND_ORDER_LEDGER_SCOPE, normalizeOrderCheckPanel, paperNoOpenOrdersPanelText,
  type OrderCheckPanel,
} from './backendOrderFailText'
import {
  isPaperEngineAccount, isPaperEngineOnCcxt, isPaperBrokerWithoutOpenOrdersPanel,
} from './paperEngineAccount'
import { openOrdersTitle } from './coinOpenOrders'
import { fillQtyText } from './fillAmountText'

export type OrderAcceptedKind = 'buy' | 'sell'

/** 주문이 실제로 나가는 곳. 문구에서만 쓴다(코인 고객에게 「증권사」라고 하지 않는다). */
export type OrderAcceptedVenue = 'broker' | 'exchange'

const KIND_LABEL: Record<OrderAcceptedKind, string> = { buy: '매수', sell: '매도' }
const VENUE_LABEL: Record<OrderAcceptedVenue, string> = { broker: '증권사', exchange: '거래소' }

/**
 * 번호를 못 받은 회. 번호가 없으면 번호로 정정·취소를 걸 수 없다.
 *
 * ★종전 문구는 「정정·취소는 **미체결 목록에서** 이 주문을 찾아서 해주세요」였다 —
 *   그 목록에 이 주문은 영영 안 나타난다(조각 ᵒᵐᶜ-b¹ᵇ, 소스로 셌다).★
 *   이 함수를 부르는 자리는 셋뿐이고(`OrderPanel:236`은 `if (isUsStock)` 안 ·
 *   `CoinOrderPanel:373` · `DerivativesOrderPanel:169`) **셋 다**
 *   `POST /api/instances/{id}/order` 갈래다. 그런데 화면의 「미체결」 표를 채우는
 *   `setOrders` 는 키움 OCX 브리지 두 곳뿐이라(`orderListState.ts` 의
 *   `ORDER_LIST_SCOPE_NOTE` 가 같은 사실을 적는다), 그 표에는 **구조적으로** 안 뜬다.
 *   즉 화면이 시킨 곳을 아무리 뒤져도 없고, 안 보여서 한 번 더 내면 실자금 이중주문이다.
 */
export const ORDER_NO_NUMBER_TEXT =
  '주문번호를 받지 못했습니다 — 번호로 정정·취소를 걸 수 없습니다'

/**
 * 제품 안 가상엔진(모의 코인·현물·선물)이 받은 주문 — **걸려 있는 주문이 생기지 않는다.**
 *
 * ★새 사실을 짓지 않았다★ 서버가 그 계좌의 정정 요청에 이미 같은 말로 답한다
 * (`app/adapters/mock_broker.MockBroker.modify_order` — 「모의투자는 접수 즉시
 * 체결/미체결이 확정되어 정정할 주문이 없습니다.」). 여기서는 고객이 **정정을
 * 눌러 보기 전에** 같은 사실을 듣는다.
 */
export const PAPER_ENGINE_SETTLED_TEXT =
  '모의투자는 접수 즉시 체결/미체결이 확정되어 정정·취소할 주문이 없습니다'

/**
 * 모의 현물·선물(CCXT) — **위 문장을 여기서 쓰면 거짓이다**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²).
 *
 * ★먼저 세고 적는다 — 백엔드 소스로 셌다(2026-09-18). 추측 0건.★
 *   ⑴ 위 `PAPER_ENGINE_SETTLED_TEXT` 의 근거는 `MockBroker.modify_order` 의 답
 *      하나뿐이다. `spot`·`futures` 의 런타임은 `SpotCCXTAdapter`·
 *      `CCXTAdapter(is_mock=True)` 라 **`modify_order` 가 아예 없고**, 선물 모의의
 *      `create_order` 는 `status:"open"` 을 돌려준다(`ccxt_adapter.py:196~203`).
 *      「접수 즉시 확정되어 정정·취소할 주문이 없다」는 이 둘에서 **근거 0건**이다.
 *   ⑵ 「모의 계좌라 거래소 앱에도 없습니다」도 여기서는 말하지 않는다 — 키가 있고
 *      거래소가 sandbox 를 지원하면 이 둘은 **testnet 으로 실제 주문을 보낸다**
 *      (`ccxt_adapter.py:95`). 그 주문은 거래소(testnet) 쪽에 살아 있다.
 *   ⑶ 대신 **참인 것**만 적는다. 이 프로그램 「체결」·「미체결」 표는 키움 브리지
 *      국내주식만 보고(`BACKEND_ORDER_LEDGER_SCOPE`), 아래 「미체결 주문」 칸은
 *      `GET /api/instances/{id}/open-orders` 가 **sandbox 로 붙지 못한 회**에만
 *      `mock_adapter` 를 답한다(`routes/instances.py` — `adapter_is_sandbox`).
 *      그 회는 거래소에 **묻지 않은** 것이 참이다.
 *
 * ★이 문장은 «답을 못 받은 회» 의 것이다(2026-09-18 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ)★
 * 이 상수를 처음 쓸 때는 그 칸이 이 계좌에 **영영 목록을 못 받는다**고 적혀 있었다
 * (라우트가 모의를 한 덩어리로 갈랐다). 그 뒤 `edadc8918` 이 라우트를 고쳐,
 * testnet 에 붙은 모의 현물·선물은 그 칸이 **진짜 목록을 받는다** — 그 회에 이 말을
 * 하면 바로 아래 칸이 그 주문을 그리고 있는데도 「확인할 곳이 없다」고 말하는 꼴이다.
 * 그래서 `orderManageNotice` 는 칸이 답을 못 준 회에만 이 문장을 쓴다.
 *
 * ★«안 나갔다» 고는 하지 않는다(§178)★ 아는 사실은 «이 프로그램에 확인할 곳이
 * 없다» 하나뿐이라 그것만 적는다. 폰이 같은 자리에서 고른 말과 한 벌이다
 * (`alpha-mobile/src/lib/orderPlaceResult.paperEngineNoLedgerText`).
 */
export const PAPER_ENGINE_CCXT_NO_LEDGER_TEXT =
  '아래 「미체결 주문」 칸도 이 모의 계좌에는 거래소에 묻지 못했습니다 — ' +
  '접수됐는지 이 프로그램에서 확인할 곳이 없습니다(안 나갔다는 뜻이 아닙니다)'


/**
 * 제품 안 인메모리 엔진이 받은 주문 중 **이미 체결된** 회(2026-09-18 조각
 * ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹).
 *
 * ★먼저 세고 적는다 — 백엔드 어댑터 소스로 셌다. 추측 0건.★
 *   거래소 sandbox 에 닿지 못해 인메모리로 강등된 **모의 현물**은
 *   `status:"closed"` · `filled: amount` 를 돌려준다
 *   (`spot_ccxt_adapter.py:179~190`). 같은 자리의 **모의 선물**은 `status:"open"`
 *   이고 `filled` 키가 **아예 없다**(`ccxt_adapter.py:196~203`).
 *
 * ★그래서 위 문장이 이 회에서는 «덜 말한다»★ `PAPER_ENGINE_CCXT_NO_LEDGER_TEXT` 는
 *   「접수됐는지 확인할 곳이 없습니다」 로 끝난다 — 참이긴 하나, 이 회는 접수만 된
 *   것이 아니라 **이미 체결까지 끝났다.** 그 사실을 빼면 고객은 빈 「미체결 주문」
 *   칸을 보고 「안 나갔구나」로 읽고 한 번 더 낸다 — 고치려던 바로 그 실패다.
 *
 * ★자산군으로 넘겨짚지 않는다(§178)★ 가르는 값은 서버가 **재서 실어 보낸**
 *   `filled` 한 수다(`instances.py` 의 `"filled"` · `order_result_filled_qty`).
 *   그 값이 없는 회(`null`·선물)는 위 문장 **글자 그대로**다.
 * ★«전량» 이라고 하지 않는다★ 아는 것은 체결된 수량 하나뿐이라 그 수만 적는다.
 */
export function paperEngineCcxtFilledText(
  filled: number,
  /**
   * 그 체결이 **얼마에** 됐는가(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²ᵃ · 2026-09-18).
   *
   * 값은 우리가 짓지 않는다 — 주문 응답의 `filled_price` 한 값이다
   * (`instances.py` 의 `"filled_price"` · `broker_mock_result.order_result_fill_price`).
   * 백엔드가 이미 «0 은 잰 값이 아니다» 로 걸러 `null` 을 주므로(`104b13a70`)
   * 화면도 같은 기준으로 본다 — **양수만** 적고, 그 밖에는 종전 문장 글자 그대로다.
   *
   * `quote` 는 그 수의 **단위**다(`coinQuoteCurrency` — USDT·KRW). 못 받으면 단위를
   * 넘겨짚지 않고 수만 적는다(§178 — 「27,000」 을 임의로 「원」 으로 읽게 두지 않는다).
   */
  fill?: { price?: number | null; quote?: string | null } | null,
  /**
   * 그 수량의 **단위**를 정하는 자산군(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵇ¹ · 2026-09-18).
   *
   * 여태 이 자리는 「체결 수량 0.5」 로 끝나 국내주식 3주와 코인 3개가 **같은 글자**
   * 였다. 폰의 같은 자리는 `e16a3bd80` 이 단위를 붙였는데 PC 만 남아, 같은 체결을
   * 두 앱으로 본 고객이 다른 글자를 읽었다.
   *
   * 표기는 체결 카드가 이미 쓰는 **한 벌**이다(`fillQtyText` — 폰 사본과 글자가
   * 같은지 `scripts/check_qty_text_parity.py` 가 잰다). 새 표기는 0개다.
   * ★모르면 지어내지 않는다(§178)★ 자산군을 못 받은 회는 그 함수의 규약대로
   * **단위 없이 수만** 적는다 — 「개」 를 기본값으로 붙이지 않는다.
   */
  assetClass?: string | null,
): string {
  const qtyText = fillQtyText(filled, assetClass)
  const qty = measuredFillPrice(fill?.price) === null
    ? `체결 수량 ${qtyText}`
    : `체결 수량 ${qtyText} · 체결단가 ${fillPriceText(fill)}`
  return (
    '아래 「미체결 주문」 칸도 이 모의 계좌에는 거래소에 묻지 못했습니다 — ' +
    `다만 이 주문은 이 프로그램 안 가상엔진이 접수 즉시 체결했습니다(${qty}). ` +
    '걸려 있는 주문이 아니라 그 칸에 뜨지 않는 것이 맞습니다'
  )
}

/** 체결단가로 **읽을 수 있는 회**만 수로 돌려준다 — `0`·`NaN`·`null` 은 «모른다» 다. */
function measuredFillPrice(price?: number | null): number | null {
  return typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : null
}

/**
 * 잰 단가 한 토막. 소수 8자리까지 **버리지 않고** 적는다 — 코인 단가는 0.00001234 도
 * 있어 자리를 줄이면 「0」 으로 찍힌다. 단위는 받은 회에만 붙인다.
 */
function fillPriceText(fill?: { price?: number | null; quote?: string | null } | null): string {
  const px = measuredFillPrice(fill?.price)
  if (px === null) return ''
  const n = px.toLocaleString(undefined, { maximumFractionDigits: 8 })
  const unit = (fill?.quote ?? '').trim()
  return unit ? `${n} ${unit}` : n
}

/**
 * 모의 현물·선물 — 그 칸이 **지금 묻고 있는** 회(2026-09-18 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ).
 *
 * ★두 갈래가 아직 안 갈린 순간이다★ 이 계좌의 그 칸은 답이 와야 갈린다 —
 * testnet 에 붙었으면 **목록**이, 못 붙었으면 `mock_adapter` **사유 문장**이 선다.
 * 어느 쪽인지 모르는 순간에 「확인할 곳이 없다」고 단정하면, 곧 그 주문을 그릴 칸을
 * 두고 고객을 내보낸다(§178). 그렇다고 「볼 수 있다」고도 못 한다 — 그래서
 * **기다려 보라**고만 하고, 사유 문장이 설 수 있다는 것까지 미리 적는다.
 */
export function paperEngineCcxtAskingText(title: string): string {
  return (
    `아래 「${title}」 칸이 지금 거래소에 묻고 있습니다 — ` +
    `모의 계좌는 거래소에 닿지 못하는 회가 있어 그 칸이 사유 문장으로 답할 수 있습니다` +
    `(그래도 안 나갔다는 뜻이 아닙니다)`
  )
}

/**
 * ★접수된 주문을 **어디서 되돌리는가**★ — 조각 ᵒᵐᶜ-b¹ᵇ.
 *
 * ★같은 화면에서 성공 문구와 실패 문구가 다른 곳을 가리키고 있었다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²)★
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   ⑴ 실패 갈래(`orderCheckLedgerNote`)는 **아래 「…미체결 주문」 칸**까지 가리킨다
 *      (`backendOrderFailText:130~`). 그 칸은 `GET /api/instances/{id}/open-orders` 를
 *      물어 **이 주문 바로 그것**을 그린다(`OrderPanel:696` · `CoinOrderPanel:773`).
 *   ⑵ 그런데 접수 갈래는 그 칸을 **한 글자도 말하지 않았다** — 실계좌에는 「증권사
 *      앱에서 해주세요」로 프로그램 **밖으로만** 내보냈고, 모의 계좌에는
 *      `isMock !== false` 한 줄로 **아무 말도 하지 않았다.**
 *   ⑶ 모의 계좌에 침묵한 근거(「모의는 걸려 있는 주문 자체가 없다」)는 **한 자산군에서
 *      거짓**이다. 모의 해외주식·모의 국내주식(한투)은 **KIS 모의투자 실제 서버**라
 *      미체결이 실재하고 라우트가 진짜로 묻는다 — 백엔드가 그 사실을 이미 적어 두었다
 *      (`services/instance_open_orders.PAPER_ENGINE_ASSET_CLASSES` 에 `us_stock` 이
 *      없고 `stock` 은 `broker_type == "mock"` 일 때만 제품 안 엔진이다). 그 회에는
 *      아래 칸이 그 주문을 그리고 있는데 접수 문구만 침묵했다.
 *
 * ★그래도 «있다»고 짓지 않는다(§178)★ 가리키는 것은 **물어봐서 답이 오고 있는 칸**
 * 뿐이다 — 판정을 실패 갈래와 **같은 한 벌**(`normalizeOrderCheckPanel`)로 둔다.
 * 모의 코인·모의 선물처럼 제품 안 가상엔진이 오는 회는 그 칸이 `unknown`(사유 문장)
 * 이라 `orderCheckPanelFor` 가 `null` 을 주므로 **한 글자도 안 바뀐다.**
 *
 * ★모르면(`undefined`) 도 아무 말도 하지 않는다★ 실계좌인지 모의인지 못 셌으면
 * 둘 중 아무 쪽으로도 안내하지 않는다.
 *
 * @returns 실계좌(`isMock === false`)면 종전 한 줄(+칸을 물었으면 그 칸), 모의
 *          (`isMock === true`)면 ⑴ 칸을 물었으면 그 칸, ⑵ 못 물었어도 **KIS 모의투자**
 *          (자산군을 받은 회)면 그 칸을 잠시 뒤 다시 보라는 한 줄, ⑶ 제품 안 엔진이면
 *          「확인할 곳이 없다」, 그 밖에는 `null`.
 */
export function orderManageNotice(p: {
  venue?: OrderAcceptedVenue
  isMock?: boolean | null
  /**
   * 이 화면에 **물어봐서 답이 오고 있는** 미체결 칸이 서 있으면 그 상태
   * (`orderCheckPanelFor(openOrders, 제목)`). 안 넘기면 종전 문구 글자 그대로다.
   */
  openOrdersPanel?: string | OrderCheckPanel | null
  /**
   * 이 계좌가 **제품 안 가상엔진**인지 가리는 값(`isPaperEngineAccount`).
   * 둘 다 안 넘기면 «모른다» 라 종전처럼 침묵한다 — 기존 호출부 무변경.
   */
  assetClass?: string | null
  brokerType?: string | null
  /**
   * 이 주문을 **방금 받은 그 어댑터**가 거래소 testnet 에 붙어 있었는가
   * (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ · 2026-09-18).
   *
   * 값은 우리가 짓지 않는다 — 주문 응답의 `sandbox` 한 값을 그대로 옮긴다
   * (`instances.py` 의 `"sandbox"` · `instance_open_orders.adapter_sandbox_state`).
   * 폰이 같은 값을 같은 자리에 쓴다(`orderPlaceResult.orderResponseSandbox`).
   *
   * · `true`  — 모의투자여도 거래소 testnet 으로 **실제 주문이 나갔다.**
   * · `false` — 거래소에 닿지 못해 제품 안 인메모리 엔진이 받았다.
   * · `null`·생략 — **모른다.** 그 회는 종전 문장 글자 그대로다(§178).
   */
  sandbox?: boolean | null
  /**
   * 이 주문이 **벌써 체결된 수량**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ · 2026-09-18).
   *
   * 값은 우리가 짓지 않는다 — 주문 응답의 `filled` 한 값을 그대로 옮긴다
   * (`instances.py` 의 `"filled"` · `broker_mock_result.order_result_filled_qty`).
   *
   * · `> 0`  — 그만큼은 **이미 체결됐다.** 걸려 있는 주문이 아니다.
   * · `0`·`null`·생략 — **모른다/체결 보고 없음.** 종전 문장 글자 그대로다(§178).
   */
  filled?: number | null
  /**
   * 그 체결의 **단가**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²ᵃ · 2026-09-18).
   * 주문 응답의 `filled_price` 한 값을 그대로 옮긴다 — 안 넘기거나 «잰 값» 이
   * 아니면(`0`·`null`) 한 글자도 안 바뀐다.
   */
  filledPrice?: number | null
  /** 그 단가의 단위(`coinQuoteCurrency` — USDT·KRW). 못 받으면 수만 적는다. */
  quote?: string | null
}): string | null {
  const venue = VENUE_LABEL[p.venue ?? 'broker']
  // ★수로 읽히는 회만 «잰 값» 으로 본다★ `NaN`·문자열은 «모른다» 다.
  const filledQty =
    typeof p.filled === 'number' && Number.isFinite(p.filled) && p.filled > 0 ? p.filled : null
  const panel = normalizeOrderCheckPanel(p.openOrdersPanel)
  // ★체결된 주문은 그 칸에 없다는 것까지 적는다★ 안 적으면 「없네 = 안 나갔네」가 된다.
  const where = panel === null
    ? ''
    : panel.kind === 'asking'
      ? `걸려 있는지는 아래 「${panel.title}」 칸에서 지금 조회하고 있습니다`
      : `걸려 있는지는 아래 「${panel.title}」 칸에서 볼 수 있습니다(체결된 주문은 그 칸에 없습니다)`
  if (p.isMock === false) {
    const head = `정정·취소는 ${venue} 앱에서 해주세요 — 이 주문은 이 프로그램 「미체결」 표에 뜨지 않습니다`
    return where ? `${head}. 아직 ${where}` : head
  }
  // ★«모의 계좌» 를 한 덩어리로 보지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ² · 2026-09-18)★
  //   자산군을 **받은** 회에만 가른다 — 못 받으면 아래에서 종전대로 침묵한다.
  const knowsAccount = (p.assetClass ?? '').trim() !== ''
  const kisMock = p.isMock === true && knowsAccount && !isPaperEngineAccount(p)
  // ★모의 현물·선물은 이제 «칸 상태» 를 본다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ · 2026-09-18)★
  //   ★먼저 세고 적는다 — 백엔드 소스로 셌다. 추측 0건.★ 이 갈래를 처음 지을 때의
  //   근거는 「그 칸은 이 계좌에 **영영** 목록을 못 받는다(라우트가 모의를 한 덩어리로
  //   갈라 `mock_adapter` 를 답한다)」 였다. 그 근거가 **그 뒤 사라졌다** — `edadc8918`
  //   이 라우트를 고쳐, 키가 있고 거래소가 sandbox 를 지원하는 모의 현물·선물은
  //   `adapter_is_sandbox` 를 통과해 **testnet 에 진짜로 묻고 목록을 돌려준다.**
  //   그래서 지금은 세 회가 갈린다 —
  //     · `ready`(목록을 받았다) → **그 계좌는 testnet 에 붙은 것이 증명된 회**다.
  //       라우트가 sandbox 가 아닌 모의에는 목록을 내주지 않기 때문이다. 그 회에
  //       「확인할 곳이 없다」고 하면, 바로 아래 칸이 그 주문을 그리고 있는데도
  //       고객을 내보낸다(§178) — 실패 갈래는 같은 화면에서 이미 그 칸을 가리킨다.
  //     · `asking`(아직 답 전) → 어느 쪽인지 **모르는** 순간이라 단정하지 않는다.
  //     · 없음(`mock_adapter` 사유 문장·칸 없음) → 종전 문장 그대로가 참이다.
  // ★칸의 답을 기다리지 않아도 되는 회가 생겼다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ · 2026-09-18)★
  //   위 세 갈래는 **칸이 답한 뒤에야** 갈린다. 그래서 접수 직후(칸이 다시 묻는 중)에는
  //   testnet 에 붙은 고객도 「사유 문장으로 답할 수 있습니다」 라는 애매한 말을 들었다.
  //   이제 주문 응답이 그 값을 싣고 온다(`50a42c490` 이 폰을 고치며 백엔드에 얹었다) —
  //   **재서 보낸 값**이 있으면 그 자리에서 단정한다. 다시 묻는 배선은 0곳이다.
  if (isPaperEngineOnCcxt(p)) {
    if (panel?.kind === 'ready' || p.sandbox === true) {
      // ★지어낸 사실이 아니다★ 모의 계좌에 목록이 왔다는 것 자체가 sandbox 였다는
      //   뜻이고(라우트의 `is_paper and not adapter_is_sandbox(adapter)` 가 문이다),
      //   `sandbox === true` 는 어댑터가 **스스로 낸** 값이다.
      const head = `${BACKEND_ORDER_LEDGER_SCOPE} — 다만 이 계좌는 모의투자여도 ` +
        `${venue} testnet 으로 실제 주문이 나갑니다`
      // 가리킬 칸을 못 받은 회에는 **가리키지 않는다** — testnet 으로 나갔다는 사실
      // 하나만 적는다(§178). 있는 회는 종전 문장 글자 그대로다.
      return where ? `${head}. ${where}` : head
    }
    // ★못 붙었다고 **어댑터가 스스로 적은** 회★ 그 칸도 이 계좌엔 사유 문장만 답한다.
    //   칸이 아직 묻고 있어도 결과는 정해져 있으니 «둘 중 하나» 라고 하지 않는다.
    if (p.sandbox === false) {
      // ★그 회 중에서도 «이미 체결된» 회는 더 말할 수 있다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹)★
      //   인메모리 모의 «현물» 은 `filled: amount` 로 답한다 — 걸려 있는 주문이 아니다.
      //   자산군이 아니라 서버가 재서 실어 보낸 그 한 수가 가른다(선물은 `filled` 키가
      //   없어 `null` → 종전 문장 글자 그대로).
      if (filledQty !== null) {
        // ★단가는 «잰 회» 에만 붙는다★ 없으면 종전과 글자까지 같다(§178).
        const txt = paperEngineCcxtFilledText(filledQty, { price: p.filledPrice, quote: p.quote }, p.assetClass)
        return `${BACKEND_ORDER_LEDGER_SCOPE} — ${txt}`
      }
      return `${BACKEND_ORDER_LEDGER_SCOPE} — ${PAPER_ENGINE_CCXT_NO_LEDGER_TEXT}`
    }
    if (panel?.kind === 'asking') {
      return `${BACKEND_ORDER_LEDGER_SCOPE} — ${paperEngineCcxtAskingText(panel.title)}`
    }
    return `${BACKEND_ORDER_LEDGER_SCOPE} — ${PAPER_ENGINE_CCXT_NO_LEDGER_TEXT}`
  }
  if (p.isMock === true) {
    // ★칸이 «답하는» 회만 짚는다(2026-09-20 · 조각 ᵈʳᵛ-a¹ᶜ)★ Alpaca 모의 해외주식은
    //   실제 paper 서버로 나가지만 그 칸은 `adapter_no_open_orders` 로만 답한다 —
    //   아래 KIS 모의투자 갈래로 보내면 「잠시 뒤 다시 보세요」라고 하게 되고, 기다려도
    //   안 뜨는 빈 칸을 본 고객이 「안 나갔구나」로 읽고 한 번 더 낸다(고치려던 그 실패).
    //   폰은 2026-09-19 에 같은 자리를 이미 갈랐다(`kisPaperOrderCheckPointsToPanel`).
    if (isPaperBrokerWithoutOpenOrdersPanel(p)) {
      return (
        `${BACKEND_ORDER_LEDGER_SCOPE} — 다만 이 계좌는 모의투자여도 ${venue} 모의투자 ` +
        `서버로 실제 주문이 나갑니다. ${paperNoOpenOrdersPanelText(venue, p.assetClass)}`
      )
    }
    // ★머리말이 세 갈래에서 같은 사실을 말한다★ 실패 갈래(`orderCheckLedgerNote`)가
    //   이미 쓰는 그 머리말이다 — 답 받음·조회 중·못 물어봄이 번갈아 다른 말을 하면
    //   한 화면이 스스로 뒤집힌다.
    const head = kisMock
      ? `${BACKEND_ORDER_LEDGER_SCOPE} — 다만 이 계좌는 모의투자여도 ${venue} 모의투자 서버로 실제 주문이 나갑니다.`
      : `${BACKEND_ORDER_LEDGER_SCOPE} —`
    if (where) return `${head} ${where}`
    // ★못 물어본 회에도 침묵하지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²)★ KIS 모의투자
    //   (모의 해외주식 · 한투 모의 국내주식)는 **실제 서버**라 미체결이 실재하고,
    //   그 칸은 화면에 서서 15초마다 스스로 다시 묻는다(`OrderPanel:706` ·
    //   `stockOpenOrdersAskable` 이 늘 `true`). 여태 이 회는 **한 글자도** 안 적혀
    //   같은 화면의 실패 갈래(「아래 칸을 다시 보세요」)와 갈렸다.
    // ★접수된 회다 — 「지금은 확인하지 못했다」고 하지 않는다★ 나간 것은 아는 사실이고
    //   모르는 것은 «아직 걸려 있는가» 뿐이라, 그 하나만 말한다(§178).
    if (kisMock) {
      return (
        `${head} 걸려 있는지는 아래 「${openOrdersTitle(p.assetClass)}」 칸을 잠시 뒤 다시 보세요` +
        `(체결된 주문은 그 칸에 없습니다)`
      )
    }
  }
  // ★가리킬 칸이 «없는 것이 사실인» 회는 그 사실을 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²)★
  //   제품 안 가상엔진(모의 코인·현물·선물)은 거래소로 나가지 않아 걸려 있는 주문이
  //   생기지 않고, 이 프로그램에 그 체결이 뜨는 칸도 **0곳**이다(직전 회차가 셌다 —
  //   「체결」 탭은 브리지 국내주식 + 예약매매 체결뿐이고 `/api/account/executed` 를
  //   PC 는 한 번도 부르지 않는다). 그런데 접수 갈래는 **한 글자도 말하지 않아서**,
  //   고객이 두 표를 뒤지다 빈 목록을 보고 「안 나갔나」로 읽고 한 번 더 냈다 —
  //   실패 갈래(`orderCheckLedgerNote`)는 같은 자리에서 이미 그 사실을 말하고 있다.
  // ★자산군을 «모르는» 회는 종전처럼 침묵한다★ 모의 해외주식·한투 모의 국내주식은
  //   KIS 모의투자 **실제 서버**라 미체결이 실재한다 — 거기에 이 말을 하면 거짓이다.
  if (p.isMock === true && isPaperEngineAccount(p)) {
    const head = `${BACKEND_ORDER_LEDGER_SCOPE} — 모의 계좌라 ${venue} 앱에도 없습니다.`
    // ★«얼마나 체결됐는가» 를 여기서도 말한다(2026-09-20 · 조각 ᵈʳᵛ-e)★
    //   ★먼저 세고 적는다 — 소스로 셌다. 추측 0건.★
    //   이 갈래가 받는 어댑터는 `PaperCryptoBroker`(= `MockBroker` 상속 ·
    //   `mock_broker.py:365`)와 증권사가 `mock` 인 국내주식 두 갈래다. 그 `_order` 는
    //   **부분체결을 낸다**(`status: "부분체결"` · `mock_broker.py:239`) — 10개를 눌러
    //   3개만 체결된 회와 3개가 다 체결된 회가 이 문구에서 **똑같아 보였다.**
    //   그런데 값은 이미 와 있다: `OrderResult.filled_qty`·`filled_price` 를 라우트가
    //   `filled`·`filled_price` 로 실어 보내고(`broker_mock_result.order_result_filled_qty`
    //   의 `getattr(result, "filled_qty")` 갈래가 바로 이 객체다), 화면도 이미
    //   `orderAcceptedText` 로 넘긴다(`CoinOrderPanel:463~470`). **이 갈래만 버리고 있었다.**
    //   ★그리고 이 프로그램에는 그 체결이 뜨는 칸이 0곳이다★ 바로 아래 주석이 그 사실을
    //   적어 두었다 — 즉 여기서 안 말하면 고객은 **어디서도** 체결 수량을 볼 수 없다.
    // ★폰이 이미 하는 말이다(§178 — 새 어휘 0줄)★ 같은 자리의 폰 사본
    //   (`orderPlaceResult.paperEngineSettledText` · `e16a3bd80` · 2026-09-18)이
    //   쓰는 문장과 순서를 그대로 옮겼다 — 같은 주문을 두 앱으로 본 고객이 다른 글자를
    //   읽지 않게 한다. 표기도 체결 카드와 **같은 한 벌**이다(`fillQtyText`).
    // ★못 잰 회는 한 글자도 안 바뀐다★ `filled` 가 없으면(`null`·`0`·선물) 종전 문장
    //   그대로고, 단가만 못 잰 회는 수량만 적는다 — 「전량」 이라고도 하지 않는다.
    if (filledQty !== null) {
      const qtyText = fillQtyText(filledQty, p.assetClass)
      const priceText = fillPriceText({ price: p.filledPrice, quote: p.quote })
      const measured = priceText
        ? `체결 수량 ${qtyText} · 체결단가 ${priceText}`
        : `체결 수량 ${qtyText}`
      return `${head} 이 주문은 접수 즉시 체결됐습니다(${measured}). ${PAPER_ENGINE_SETTLED_TEXT}`
    }
    return `${head} ${PAPER_ENGINE_SETTLED_TEXT}`
  }
  return null
}

export interface OrderAcceptedResult {
  /** 피드백 색. ★나가지 않은 회는 성공(초록)이 아니다★ */
  kind: 'ok' | 'err'
  msg: string
  /** 주문이 실제로 밖으로 나갔는가. 알림·설명줄 정리 판단에 쓴다. */
  sent: boolean
  /** `filledQtyScopeSurvivesOrder`·`coinPctNoticeSurvivesOrder` 에 그대로 넘길 값. */
  outcome: OrderSendOutcome
}

/** 문자열이 될 수 있는 값만 문자열로. 그 밖에는 「없다」로 본다(빈 문자열 포함). */
function textOf(v: unknown): string {
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

/**
 * ⓐ **밖으로 나가지 않은 회인가.**
 * 어댑터가 연동 키 없이 흉내만 낸 결과에 붙이는 표식(`[mock]`)이 유일한 단서다.
 * ★서버가 준 문장에서만 찾는다★ — 우리가 모드를 넘겨짚지 않는다.
 */
export function isOrderMockFallbackMessage(message?: string | null): boolean {
  const m = textOf(message).toLowerCase()
  return m.includes('[mock]')
}

/**
 * 접수 갈래(`ok:true`)의 문구를 만든다.
 *
 * @param head 화면이 먼저 적고 싶은 한 줄(「매수 주문 접수 (AAPL, 10주)」). 없으면 안 붙인다.
 */
export function orderAcceptedText(p: {
  kind: OrderAcceptedKind
  /** 화면 버튼과 같은 방향 라벨(코인 선물의 「매수 · 롱」 등). 없으면 `'매수'`/`'매도'`. */
  label?: string | null
  /** 기본값 `'broker'` — 기존 호출부(해외주식)의 어휘를 바꾸지 않는다. */
  venue?: OrderAcceptedVenue
  head?: string | null
  message?: string | null
  orderId?: string | number | null
  /**
   * 이 주문을 낸 계좌가 모의투자인가. 되돌릴 곳을 말할지 정할 때만 쓴다
   * (`orderManageNotice`). 안 넘기면 **아무 말도 안 한다**.
   */
  isMock?: boolean | null
  /**
   * 이 화면에 **물어봐서 답이 오고 있는** 미체결 칸(`orderCheckPanelFor`). 실패 갈래가
   * 이미 받는 그 값을 그대로 넘기면 된다 — 안 넘기면 종전 문구 글자 그대로다.
   */
  openOrdersPanel?: string | OrderCheckPanel | null
  /**
   * 이 계좌가 **제품 안 가상엔진**인가를 가리는 값(`orderManageNotice` 로 그대로 간다).
   * 안 넘기면 모의 계좌에 종전처럼 아무 말도 안 한다.
   */
  assetClass?: string | null
  brokerType?: string | null
  /**
   * 주문 응답의 `sandbox` 한 값(`orderResponseSandbox`). `orderManageNotice` 로 그대로
   * 간다 — 안 넘기면 종전처럼 «모른다» 라 한 글자도 안 바뀐다.
   */
  sandbox?: boolean | null
  /**
   * 주문 응답의 `filled` 한 값(체결된 수량). `orderManageNotice` 로 그대로 간다 —
   * 안 넘기면 종전처럼 «모른다» 라 한 글자도 안 바뀐다.
   */
  filled?: number | null
  /**
   * 주문 응답의 `filled_price` 한 값(체결단가). `orderManageNotice` 로 그대로 간다 —
   * 안 넘기면 종전처럼 «모른다» 라 한 글자도 안 바뀐다.
   */
  filledPrice?: number | null
  /** 그 단가의 단위(`coinQuoteCurrency`). 안 넘기면 수만 적는다. */
  quote?: string | null
}): OrderAcceptedResult {
  const label = textOf(p.label) || KIND_LABEL[p.kind]
  const venue = VENUE_LABEL[p.venue ?? 'broker']
  const message = textOf(p.message)
  const orderNo = textOf(p.orderId)

  // ⓐ 나가지 않았다 — 접수라고 부르지 않는다. 번호(`mock-…`)도 쓸모가 없으니 안 적는다.
  if (isOrderMockFallbackMessage(message)) {
    return {
      kind: 'err',
      sent: false,
      outcome: 'not_sent',
      msg:
        `${label} 주문이 ${venue}로 나가지 않았습니다 — 연동 키가 없어 프로그램 안에서 ` +
        `흉내만 낸 결과입니다. 실제 주문이 아니니 ${venue} 체결내역에는 아무것도 남지 않습니다`,
    }
  }

  const parts: string[] = []
  const head = textOf(p.head)
  if (head) parts.push(head)
  // ⓒ 서버가 할 말이 있으면 버리지 않는다. 없으면 굳이 문장을 짓지 않는다.
  if (message) parts.push(message)
  // ⓑ 번호와 사유를 `||` 로 고르지 않는다 — 둘 다 고객에게 필요한 값이다.
  parts.push(orderNo ? `주문번호 ${orderNo}` : ORDER_NO_NUMBER_TEXT)
  // ★번호를 받았든 못 받았든 «어디서 되돌리는가»는 같은 사실이다★ 번호가 있는 회에만
  // 적으면, 번호를 못 받은 고객(= 더 막막한 쪽)이 오히려 아무 안내도 못 받는다.
  const manage = orderManageNotice({
    venue: p.venue, isMock: p.isMock, openOrdersPanel: p.openOrdersPanel,
    assetClass: p.assetClass, brokerType: p.brokerType, sandbox: p.sandbox,
    filled: p.filled, filledPrice: p.filledPrice, quote: p.quote,
  })
  if (manage) parts.push(manage)

  return { kind: 'ok', sent: true, outcome: 'accepted', msg: parts.join(' · ') }
}
