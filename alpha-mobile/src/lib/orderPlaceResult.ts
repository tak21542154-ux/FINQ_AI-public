// 주문을 보낸 뒤 **서버가 200 으로 돌려준 결과**를 고객이 읽을 말로 바꾼다
// (2026-09-07, 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ — 「주문이 실제로 실패했을 때의 문구」).
//
// ★지어낸 문제가 아니다 — 소스로 셌다★
//   `POST /api/instances/{id}/order`(`alpha-backend/app/api/routes/instances.py:643`)는
//   실패해도 **HTTP 200** 을 준다. 실패는 본문 `ok:false` 에만 있고, 사유는 `message` 다.
//   그 `message` 는 `getattr(result, "message", "")` 로 만들어진다(:653).
//   · 증권사·코인 어댑터는 `OrderResult`/`CryptoOrderResult` 객체라 사유가 실린다.
//     모의투자는 장 밖에서 「장 마감 — 정규장(…)에만 주문할 수 있습니다.」를 준다
//     (`mock_broker.py:215`). 잔고 부족·거절 사유도 여기로 온다.
//   · 그런데 CCXT 갈래(`spot`·`futures`)의 `result` 는 **dict** 다. dict 에는
//     `.message` 속성이 없어 `getattr` 이 **언제나 `""`** 를 준다. 즉 글로벌
//     현물·선물이 거절되면 사유가 **구조적으로 빈 문자열**이다.
//
// ★그때 화면이 하던 말★
//   · `app/order.tsx:614` — `res.data.message || '주문번호: ' + (order_id ?? '-')`.
//     사유가 비면 「주문 실패 / 주문번호: -」 한 줄이 전부였다. 왜 안 나갔는지도,
//     무엇을 확인해야 하는지도 한 글자도 없었다. 게다가 사유가 **있는** 회에는
//     `||` 때문에 주문번호가 사라져, 정정·취소에 쓸 번호를 못 받았다.
//   · `app/mock-trading.tsx:297` — 사유를 **아예 버리고**
//     `'매수 005930 10주 @70,000'` 만 적었다. 밤에 모의주문을 낸 고객은
//     「장 마감」이라는 서버의 답을 한 번도 보지 못했다.
//     또 `ok !== false` 라, `ok` 가 아예 없는 답까지 **성공으로 읽었다**(§178).
//
// ★이 파일이 정하는 것★ 무엇을 말할지뿐이다. 전송은 한 줄도 건드리지 않는다.

import type { OrderOutcome } from './afterOrderRefresh';
// ★칸 이름을 여기서 짓지 않는다★ 화면이 실제로 그리는 그 함수로 만든다 —
// 두 곳이 갈라지면 확인 문구가 앱에 없는 칸을 가리킨다(조각 ᶜᵖⁿ-b⁶ᵃ¹ 과 같은 규약).
import {
  coinOpenOrdersAskable,
  openOrdersReadonlyNote,
  openOrdersTitle,
  openOrdersVenueLabel,
} from './coinOpenOrders';
// ★「모의 계좌」는 한 덩어리가 아니다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²)★ 판정은 PC·백엔드와
// **같은 한 벌**이다(`paperEngineAccount` 머리말의 실측).
import {
  isKisPaperAccount,
  isPaperEngineAccount,
  isPaperEngineWithoutExecutedTab,
  isPaperBrokerWithoutOpenOrdersPanel,
} from './paperEngineAccount';
// ★단가의 «단위» 를 여기서 짓지 않는다★ 이 앱이 코인 가격에 이미 쓰는 한 벌이다
// (`coinPriceCurrency` — 코인KR 은 KRW, 글로벌 현물·선물은 USDT, 그 밖은 `null`).
import { coinPriceCurrency } from './coinPriceText';
// ★수량의 «단위» 도 여기서 짓지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵇ · 2026-09-18)★
// 체결 카드가 이미 쓰는 **대조 게이트에 걸린 한 벌**이다(`check_qty_text_parity.py` 의
// 「체결 수량 표기」 짝 — PC `alpha-desktop/src/lib/fillAmountText.ts` 와 글자가 같다).
// 자산군을 알면 예약매매·보유수량과 같은 표기(국내주식 「주」·코인 「개」·국내선물
// 「계약」)를 내고, **모르면 단위 없이 수만** 낸다 — 그 기본값이 「개」 를 지어내지
// 않는 것이 이 함수를 쓰는 이유다(§178).
import { fillQtyText } from './fillAmountText';
// ★«어디서 [시작] 을 누르나» 를 여기서 짓지 않는다(조각 ᵈʳᵛ-o¹ᵇ⁴ᵃ² · 2026-09-23)★
// 폰이 그 자리를 이미 한 벌로 들고 있다(`INSTANCE_START_WHERE` — 「시스템」 탭 ›
// 「인스턴스」 에서 [시작]). 아래 `MOCK_STOPPED_ORDER_CHECK_LEDGER` 는 그 이름 없이
// 「계좌를 [시작] 한 뒤」 라고만 적었는데, 이 문장이 뜨는 두 화면(`app/order.tsx` ·
// `app/mock-trading.tsx`) 에는 「시작」 이라는 글자가 **한 개도 없다**(소스로 셌다).
import { INSTANCE_START_WHERE } from './instanceStartGuide';
// ★「보낼 계좌가 없다」 는 말을 여기서 짓지 않는다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹³⁾)★ [매수]를
// 누르기 «전» 에 막는 자리(`phoneOrderTarget.orderBlockReason`)가 쓰는 그 한 벌이다 —
// 같은 고객이 같은 사정을 두 자리에서 다른 글자로 읽지 않게 한다.
import { ORDER_NO_ACCOUNT_REASON } from './phoneOrderAccount';

/** 서버가 `ok` 를 안 줬을 때. 성공으로도 실패로도 읽지 않는다(§178). */
export const ORDER_OUTCOME_UNKNOWN =
  '서버가 이 주문을 접수했는지 답하지 않았습니다.';

/** `ok:false` 인데 사유가 빈 회 — CCXT 갈래는 이것이 기본값이다. */
export const ORDER_REJECT_NO_REASON =
  '서버가 주문을 받아들이지 못했다고만 답하고 사유는 주지 않았습니다.';

/**
 * 백엔드 `app/services/order_error_text.py` 의 `ORDER_ERROR_TAIL` **그대로**.
 *
 * ★베낀 것이지 새로 지은 것이 아니다★ 폰이 서버에 닿지 못한 회에는 서버가 이
 * 문장을 보내 줄 수 없다. 그렇다고 폰이 다른 말을 지으면, 같은 사정을 서버가
 * 답한 회와 답 못 한 회에서 **다르게** 말하게 된다. 테스트가 이 상수를 백엔드
 * 원문과 글자까지 견주므로, 백엔드가 문장을 바꾼 날 여기가 먼저 깨진다.
 *
 * ★이 파일로 옮겼다(2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ)★ 종전에는 `orderResultWarning.ts`
 * 에 있었는데, 그 파일이 이 파일을 import 하므로 «서버가 준 사유가 이 꼬리를 달고
 * 있는가» 를 여기서 물으려면 순환 import 가 된다. 문장은 한 글자도 안 바뀌었고
 * `orderResultWarning` 이 그대로 다시 내보내므로 부르는 쪽도 0줄 바뀐다.
 */
export const ORDER_UNKNOWN_TAIL =
  '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
  '같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.';

/**
 * 백엔드 `order_error_text.py` 의 `LIVE_ORDER_UNKNOWN_HEAD` **그대로** —
 * 실계좌 «모른다» 꼬리 **두 벌이 나눠 쓰는 첫 마디**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹).
 *
 * ★왜 한 마디를 따로 드나 — 소스로 셌다(2026-09-19). 추측 0건.★
 *   백엔드는 실계좌 꼬리가 **두 벌**이다. 위 `ORDER_UNKNOWN_TAIL`(=`ORDER_ERROR_TAIL`)
 *   과, 「어디서 확인하나」를 실제 칸으로 짚는 `live_order_error_tail(asset_class)` 다
 *   (「… 「주문 → 정정/취소」 탭의 「거래소 미체결 주문」 칸에서 확인해 주세요 …」).
 *   뒤 마디만 다르고 **앞 마디는 글자까지 같다** — 그 앞 마디가 이 상수다.
 *
 * ★그러지 않으면 조용히 되돌아간다★ 서버가 코인 실계좌에 새 꼬리를 보내기 시작한
 *   날(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹), 종전 꼬리 **한 벌만** 보던 판정은 그 회를 못 물어
 *   제목이 다시 「주문 실패」로 **단정**되고 `outcome:'rejected'` 라 매수가능·보유도
 *   다시 재지 않는다 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ 가 고친 바로 그 실패다.
 */
export const LIVE_ORDER_UNKNOWN_HEAD =
  '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
  '같은 주문을 다시 내기 전에';

/**
 * 백엔드 `order_error_text.py` 의 `MOCK_ORDER_UNKNOWN_HEAD` **그대로** —
 * 모의 «모른다» 꼬리 **넷이 나눠 쓰는 첫 마디**(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽³⁾).
 *
 * ★왜 필요한가 — 소스로 셌다(2026-09-26). 추측 0건.★
 *   주문 라우트는 실계좌와 모의투자가 **같이** 지나고, `except` 갈래가
 *   `order_error_message(e, is_mock=inst.is_mock)` 를 부른다(`instances.py`).
 *   모의 인스턴스면 꼬리가 「증권사·거래소」가 아니라 이 마디로 갈린다. 백엔드의
 *   모의 꼬리는 **넷**이고(`MOCK_ORDER_ERROR_TAIL` · `MOCK_RUNNING_…` ·
 *   `MOCK_STOPPED_…` · `KIS_PAPER_ORDER_ERROR_TAIL`) 뒤 마디만 다르며 앞 마디는
 *   글자까지 이 문장이다.
 *
 * ★폰은 그 넷을 한 번도 못 물었다★ 아래 `orderReasonSaysUnknown` 이
 *   `LIVE_ORDER_UNKNOWN_HEAD` 하나만 보고 있어서, 모의투자 주문이 예외로 끝난 회를
 *   **「주문 실패」로 단정**했다 — 제목은 「실패」인데 본문은 「접수됐는지는 확인되지
 *   않았습니다」라, 한 알림 안에서 정반대를 말한다(§178). 고객은 제목을 읽고 같은
 *   주문을 한 번 더 낸다. 게다가 `outcome:'rejected'` 라 「나간 주문이 없다」며
 *   매수가능·보유를 다시 재지 않는다. 실자금이 아니라고 없는 문제가 아니다 —
 *   모의투자는 고객이 전략을 재는 자리라, 이중으로 들어간 주문이 섞인 잔고가
 *   그대로 실계좌 설정이 된다.
 *
 * ★베낀 것이지 새로 지은 것이 아니다★ PC 가 같은 이유로 같은 상수를 들고 있다
 * (`alpha-desktop/src/lib/backendOrderFailText.ts` `MOCK_ORDER_UNKNOWN_HEAD`).
 *
 * ★이 파일에 둔다★ `orderResultWarning.ts` 가 이 파일을 import 하므로 그쪽에 두면
 *   여기서 물을 때 순환 import 가 된다 — 위 `ORDER_UNKNOWN_TAIL` 이 같은 이유로
 *   이 파일에 내려와 있다. `orderResultWarning.MOCK_ORDER_UNKNOWN_TAIL` 은 이제
 *   이 마디로 시작하는 한 벌이라 리터럴이 두 벌로 갈리지 않는다.
 */
export const MOCK_ORDER_UNKNOWN_HEAD =
  '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ';

/**
 * 서버가 준 사유가 «접수됐는지 모른다» 고 말하고 있는가.
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   국내 코인 어댑터 셋(`upbit_adapter`·`bithumb_adapter`·`coinone_adapter`)은 주문
 *   POST 예외를 **삼키고** `CryptoOrderResult(success=False, message=…)` 를 돌려주고,
 *   그 message 는 `order_submit_failure_message()` 가 짓는다
 *   (`alpha-backend/app/services/order_error_text.py:227`). 그 함수의 5xx 갈래는
 *   `f"{ORDER_VENUE_ERROR_HEAD} {ORDER_ERROR_TAIL} (HTTP {status}, 오류 종류: {ref})"`
 *   — 즉 **`ok:false` 인데 본문은 「나갔는지는 확인되지 않았습니다」** 라고 말한다
 *   (타임아웃·연결 실패 갈래도 `order_error_message()` 를 그대로 써서 같은 꼬리를 단다).
 *
 * ★그때 화면이 하던 말★ `orderPlaceAlert` 는 `ok:false` 를 보고 제목을
 *   **「주문 실패」로 단정**했다. 한 알림 안에서 제목은 「실패」, 본문은 「나갔는지
 *   모른다」였다(§178). 고객은 제목을 읽고 같은 주문을 한 번 더 낸다 — 실자금
 *   이중주문이고, 이 갈래는 하필 **거래소에 이미 접수돼 있을 수 있는** 회다.
 *   게다가 `outcome:'rejected'` 라 `afterOrderRefresh` 가 「나간 주문이 없으니
 *   이 화면의 수가 새로 낡지 않았다」며 매수가능·보유를 **다시 재지 않았다.**
 *
 * ★거절이 «확실한» 회는 한 글자도 안 바뀐다★ 4xx 갈래(`ORDER_REJECTED_HEAD`)에는
 *   이 꼬리가 붙지 않는다 — 거래소가 분명히 거절했고 나간 주문이 없다. 그 회에
 *   「확인해 보라」를 붙이면 없는 불확실을 지어내는 것이다.
 */
export function orderReasonSaysUnknown(reason: string | null | undefined): boolean {
  const text = (reason ?? '').trim();
  if (!text) return false;
  // ★꼬리 «한 벌» 만 보지 않는다(2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹)★ 서버는 실계좌
  //   코인 회에 「… 「거래소 미체결 주문」 칸에서 확인해 주세요 …」 로 **뒤 마디가
  //   다른** 꼬리를 보낸다. 두 벌이 나눠 쓰는 앞 마디로 물어야 그 회도 «모름» 으로
  //   선다(`LIVE_ORDER_UNKNOWN_HEAD` 머리말). 위 꼬리는 이 마디로 시작하므로 종전
  //   회의 판정은 한 글자도 안 바뀐다.
  // ★모의 꼬리도 «한 벌» 이 아니다(2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽³⁾)★ 주문 라우트는
  //   실계좌와 모의투자가 같이 지나고, 모의 인스턴스면 서버가 「증권사·거래소로
  //   나갔는지」가 아니라 「모의투자 계좌에 접수됐는지」로 갈린 꼬리를 보낸다(넷이고
  //   뒤 마디만 다르다). 실계좌 마디 하나만 보던 종전 판정은 그 넷을 **한 번도 못
  //   물어** 모의 주문이 예외로 끝난 회를 「주문 실패」로 단정했다
  //   (`MOCK_ORDER_UNKNOWN_HEAD` 머리말의 실측). PC 는 같은 자리를 이미 두 마디로
  //   문다(`backendOrderFailText.orderReasonSaysUnknown`). 종전에 물던 회의 판정은
  //   실계좌 마디로 시작하므로 한 글자도 안 바뀐다.
  return text.includes(LIVE_ORDER_UNKNOWN_HEAD) || text.includes(MOCK_ORDER_UNKNOWN_HEAD);
}

/**
 * 사유를 모르는 회에만 붙인다. ★사유를 아는 회에는 붙이지 않는다★
 * 「장 마감」처럼 답이 이미 나온 자리에 확인을 권하면 고객이 없는 일을 찾는다.
 */
export const ORDER_CHECK_LEDGER =
  '이 주문이 실제로 접수됐는지는 미체결·체결 내역에서 확인해 주세요.';

/**
 * ★어느 계좌의 주문인가 — 「어디서 확인하나」가 계좌마다 다르다(조각 ᶜᵖⁿ-b⁶ᵃ⁴)★
 *
 * @param assetClass 그 계좌 자산군. 물어볼 수 있는지는 `coinOpenOrdersAskable` 한 벌이 정한다.
 * @param isMock     모의투자 계좌인가. **모르면 `null`** — 그때는 아무 곳도 가리키지 않는다.
 */
export interface OrderCheckAccount {
  assetClass?: string | null;
  isMock?: boolean | null;
  /**
   * 증권사 코드(`TradingInstance.broker_type`). ★모의 국내주식을 가르는 데만 쓴다★
   * `stock` 은 증권사가 `mock` 일 때만 제품 안 엔진이고, 한투 모의는 **실제 KIS
   * 모의투자 서버**다(`paperEngineAccount`). 안 넘기면 국내주식 모의 계좌가
   * 종전처럼 «제품 안 엔진» 으로 읽힌다 — 그 회는 이 값을 넘겨야 갈린다.
   */
  brokerType?: string | null;
  /**
   * 증권사에 «어떻게» 붙었는가(`TradingInstance.connection_type`) —
   * `'openapi'` 또는 `'ocx'`(고객 PC 의 키움 브리지). ★모르면 생략한다★
   * 안 넘기면 종전처럼 「증권사 미체결 주문」 칸을 가리킨다(아래
   * `openOrdersLookupMissing` 머리말의 실측).
   */
  connectionType?: string | null;
  /**
   * 그 인스턴스가 **지금 도는가**(`status === 'running'`). ★모르면 생략한다★
   *
   * 모의 갈래에서만 쓴다 — 아래 `MOCK_ORDER_CHECK_LEDGER` 머리말의 실측 참조.
   * 실계좌 갈래(`orderCheckLedgerPointsToPanel`)는 이 값을 **보지 않는다**:
   * 증권사·거래소 미체결은 인스턴스가 멎어 있어도 그쪽 장부에 그대로 있다.
   */
  running?: boolean | null;
  /**
   * 이 주문을 받은 어댑터가 **거래소 testnet 에 붙어 있었는가**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ).
   *
   * 값은 우리가 짓지 않는다 — 주문 응답의 `sandbox` 한 값을 그대로 옮긴다
   * (`orderResponseSandbox`). 백엔드는 **주문을 방금 받은 그 어댑터**에게 물어
   * 적어 보낸다(`instance_open_orders.adapter_sandbox_state`).
   *
   * · `true`  — 모의투자여도 거래소 testnet 으로 **실제 주문이 나갔다.**
   * · `false` — 거래소에 닿지 못해 제품 안 인메모리 엔진이 받았다.
   * · `null`·생략 — **모른다.** 그 회는 종전 문장 글자 그대로다(§178).
   */
  sandbox?: boolean | null;
  /**
   * 이 주문이 **벌써 체결된 수량**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ).
   *
   * 값은 우리가 짓지 않는다 — 주문 응답의 `filled` 한 값을 그대로 옮긴다
   * (`orderResponseFilled`). 백엔드는 **주문을 방금 받은 그 어댑터**가 낸 수를
   * 그대로 적어 보낸다(`broker_mock_result.order_result_filled_qty`).
   * PC 가 같은 값을 같은 자리에 쓴다(`orderAcceptedText.orderManageNotice`).
   *
   * · `> 0` — 그만큼은 **이미 체결됐다.** 걸려 있는 주문이 아니다.
   * · `0`·`null`·생략 — **모른다/체결 보고 없음.** 종전 문장 글자 그대로다(§178).
   */
  filled?: number | null;
  /**
   * 그 체결이 **얼마에** 됐는가(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²ᵃ¹).
   *
   * 값은 우리가 짓지 않는다 — 주문 응답의 `filled_price` 한 값을 그대로 옮긴다
   * (`orderResponseFilledPrice`). 백엔드가 어댑터에게 물어 적어 보낸 수다
   * (`instances.py` 의 `"filled_price"` · `broker_mock_result.order_result_fill_price`).
   * 요청한 `price` 가 아니다 — 시장가 회에 그 값은 0 이고 체결단가가 아니다.
   * PC 가 같은 값을 같은 자리에 쓴다(`orderAcceptedText.paperEngineCcxtFilledText`).
   *
   * · `> 0` — 그 단가에 체결됐다.
   * · `0`·`null`·생략 — **못 쟀다.** 종전 문장 글자 그대로다(§178).
   */
  filledPrice?: number | null;
}

/**
 * «잰 값» 으로 읽히는 체결 수량만 남긴다. 그 밖(`0`·`NaN`·문자열·`null`)은 **모른다**.
 *
 * ★0 을 «체결 0» 으로 읽지 않는다(§178)★ `filled` 키가 없는 어댑터(모의 선물·KIS·
 * 업비트·MockBroker)는 서버가 `null` 을 보내고, 그 회는 종전 문장 그대로여야 한다.
 * PC 와 **같은 규칙**이다(`orderAcceptedText.orderManageNotice` 의 `filledQty`).
 */
export function measuredFilledQty(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * «잰 값» 으로 읽히는 **체결단가**만 남긴다. 그 밖(`0`·`NaN`·문자열·`null`)은 **모른다**.
 *
 * ★0 을 «0원에 체결» 로 읽지 않는다(§178)★ 체결단가 0 은 잰 값이 아니라 «못 쟀다» 다 —
 * 백엔드가 이미 같은 기준으로 `null` 을 주고(`104b13a70`) PC 도 같게 본다
 * (`orderAcceptedText.measuredFillPrice`). 수량과 규칙은 같지만 «왜» 가 달라 따로 둔다.
 */
export function measuredFillPrice(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * 잰 단가 한 토막 — 「27,123.45 USDT」. 못 쟀으면 빈 문자열이다.
 *
 * ★PC 와 **같은 글자**로 적는다★ 소수 8자리까지 버리지 않는다(`orderAcceptedText.
 * fillPriceText` 와 같은 표) — 같은 주문을 PC 와 폰으로 본 고객이 다른 수를 읽으면
 * 어느 쪽이 맞는지 알 길이 없다. 이 앱의 시세 표(`formatCoinPriceIn` · 유효숫자
 * 6자리)를 쓰지 않는 이유가 그것이다: 그 표는 **잰 체결단가를 반올림해 지운다.**
 *
 * ★단위를 넘겨짚지 않는다(§178)★ `coinPriceCurrency` 도 `KRW_SETTLED_ASSET_CLASSES`
 * 도 모르는 자산군은 수만 적는다 — 「185.32」 를 임의로 「원」 으로 읽게 두지 않는다.
 */
function fillPriceText(assetClass: string | null | undefined, price: number): string {
  const ac = (assetClass ?? '').toString();
  const n = price.toLocaleString(undefined, { maximumFractionDigits: 8 });
  const unit = coinPriceCurrency(ac);
  if (unit) return `${n} ${unit}`;
  // ★국내주식 단가에 「원」 을 적는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᶜ · 2026-09-18)★
  //   여태 「체결단가 70,100」 으로만 끝났다 — `coinPriceCurrency` 는 이름 그대로
  //   **코인** 가격 표라 국내주식에 `null` 을 내고, 그 회는 단위가 통째로 없었다.
  //   「원」 은 이 앱이 원화 자산군에 이미 쓰는 글자다(`scheduledPriceText` 의
  //   `${body}원` · `paperMoney`) — 새 표기가 아니다.
  //   ★반올림하지 않는다★ 그 두 함수는 1,000원 이상을 `Math.round` 로 지우는데
  //   체결단가는 **잰 값**이라 자리를 버릴 수 없다. 그래서 여기서는 위의 8자리
  //   수에 단위만 붙인다.
  return KRW_SETTLED_ASSET_CLASSES.includes(ac) ? `${n}원` : n;
}

/**
 * 코인이 아니면서 **원화로 정산되는** 자산군 — 지금 이 문구에 닿는 것은 국내주식
 * 하나다(모의 코인은 위 `coinPriceCurrency` 가 `KRW` 로 먼저 받는다).
 *
 * ★닿지 않는 자산군을 미리 적지 않는다(§178)★ 해외주식은 달러고 국내선물은 `pt` 라
 * 원화가 아니며, 그 둘은 이 자리에 오지도 않는다(`paperEngineSettledText` 머리말 —
 * `MockBroker` 계열은 `crypto` 와 증권사 `mock` 인 `stock` 뿐이다).
 */
const KRW_SETTLED_ASSET_CLASSES = ['stock'];

/**
 * ★위 문장은 고객을 «그 주문이 없는 표» 로 보냈다(조각 ᶜᵖⁿ-b⁶ᵃ⁴)★
 *
 * 「미체결 내역」이라고만 하면 고객은 「주문 → 정정/취소」 탭 맨 위의 표를 본다. 그런데
 * 그 표는 DB `Order` 장부이고, 이 화면이 내는 주문(`POST /api/instances/{id}/order`)은
 * 거기에 **행을 한 건도 안 남긴다**(`pendingOrdersView` 모듈 주석의 실측). 즉 접수됐는지
 * 몰라 확인하러 간 고객이 「미체결 주문이 없습니다」를 읽고 **한 번 더 낸다** —
 * 이 문장이 가장 위험한 순간(서버가 답을 안 준 회)에만 뜨는 말이라 더 그렇다.
 * 이제 그 주문이 실제로 들어 있는 칸(`ᶜᵖⁿ-b⁶ᵃ` 가 단 「…미체결 주문」)을 가리킨다.
 *
 * ★가리킬 수 있을 때만 가리킨다(§178)★ 그 칸은 **실계좌**의 물어볼 수 있는 자산군에만
 * 선다 — 모의 계좌(`mock_adapter`)·다른 자산군에 서 있는 것은 «사유 문장» 이라
 * 거기로 보내면 고객은 빈손으로 보고 진짜로 확인할 수 있는 곳을 못 듣는다.
 * 그 회는 종전 문장 **글자 그대로**다.
 *
 * ★없다고 해서 «안 나갔다» 가 아니라는 것까지 말한다★ 그 칸은 **걸려 있는** 주문만
 * 보여 준다. 시장가처럼 바로 체결된 주문은 거기 없는 것이 정상인데, 그 사실을 안 적으면
 * 고객은 또 «안 나갔다» 로 읽고 한 번 더 낸다 — 고치려던 바로 그 실패다.
 */
/**
 * 그 칸을 **가리킬 수 있는** 계좌인가. ★판정을 한 벌로 둔다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ)★
 * 아래 `orderCheckLedgerText` 와 예외로 끝난 회의 기본 문장(`orderThrownFallback`)이
 * 같은 갈래를 봐야 한다 — 각자 «돌아온 문장이 종전 것과 같은가» 로 대조하면, 문구를
 * 한 글자 고친 날 둘이 조용히 갈라진다(`pendingQueriedEmpty` 가 겪은 그 실패다).
 */
export function orderCheckLedgerPointsToPanel(account?: OrderCheckAccount | null): boolean {
  if (!account) return false;
  // 모의투자이거나 **모의인지 모르면** 가리키지 않는다(그 칸은 사유 문장을 그린다).
  if (account.isMock !== false) return false;
  return coinOpenOrdersAskable(account.assetClass);
}

/**
 * ★「체결 내역」 은 이름만 있었고, 그 이름이 가리키는 앱 화면엔 이 주문이 없다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   폰에서 「체결 내역」 이라는 화면은 **「계좌 → 체결」 한 곳**이다
 *   (`app/(tabs)/account.tsx` 의 `TAB_LABEL.executed = '체결'` · 탭 제목은 「계좌」).
 *   알림함·포트폴리오에는 그 이름의 칸이 0개다.
 *   그 표가 읽는 `GET /api/account/executed` 는 둘을 합친다
 *   (`alpha-backend/app/api/routes/account.py:497`):
 *   ① DB `Order` 중 `EXECUTED`·`PARTIAL` — 그 행을 만드는 곳은
 *      `routes/order.py:65` **한 곳뿐**이고(오늘 다시 셌다: `Order(` 생성 1곳),
 *      그 라우트(`/api/order/buy`·`/sell`)를 폰은 한 번도 부르지 않는다.
 *   ② 가동 중 인스턴스의 `broker.orders` — 그 목록을 가진 어댑터는
 *      `mock_broker.py:73` **하나뿐**이다(오늘 다시 셌다: `self.orders` 1파일).
 *   즉 이 문장이 만들어지는 바로 그 회(=`isMock === false` 인 **실계좌**)에는
 *   「계좌 → 체결」 이 **구조적으로 0건**이다. 「체결 내역에 있습니다」 는
 *   거짓이었고(§178), 더 나쁜 것은 그 이름의 탭이 앱에 **실제로 있어**
 *   고객이 거기까지 찾아가 「체결 내역이 없습니다」 를 읽는다는 점이다 —
 *   접수됐는지 모르는 회에 그걸 읽으면 같은 주문을 한 번 더 낸다(실자금 이중주문).
 *
 * ★그래서 없는 곳으로 보내지 않고, 있는 곳을 말한다★ 그 체결이 실제로 남는
 * 곳은 증권사·거래소 쪽이다. 곳 이름은 칸 제목과 **같은 한 벌**
 * (`openOrdersVenueLabel`)로 짓는다 — 한 문장 안에서 「거래소 미체결 주문」 과
 * 「증권사 앱」 이 엇갈리면 고객은 두 앱을 찾는다.
 */
export function orderFilledCheckText(assetClass: string | null | undefined): string {
  return (
    // ★한 문장에 줄표를 두 번 쓰지 않는다★ 앞 문장이 이미 `—` 로 갈려 있다.
    `바로 체결된 주문은 그 칸에 없고 앱 「계좌 → 체결」 에도 남지 않습니다. ` +
    `체결은 ${openOrdersVenueLabel(assetClass)} 앱의 체결내역에서 확인해 주세요.`
  );
}

/**
 * ★모의투자 주문은 «죽은 미체결» 로 보내지 않는다 — 실제로 있는 곳을 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   위 `ORDER_CHECK_LEDGER` 는 「미체결·체결 내역에서 확인해 주세요」라고 한다.
 *   그 「미체결」 은 **모의 계좌에서도 언제나 0건**이다 — `Order(PENDING)` 행을 만드는
 *   곳은 `routes/order.py:65`(`/api/order/buy`·`/sell`) 한 곳뿐이고 폰은 그 둘을 한 번도
 *   부르지 않는다(`pendingOrdersView` 의 실측). 「체결」 쪽은 다르다:
 *   `GET /api/account/executed`(`routes/account.py:497`)가 **가동 중**(`status == "running"`)
 *   인스턴스의 `broker.orders` 를 합치고, 그 목록을 가진 어댑터는 `mock_broker.py:73`
 *   **하나뿐**이다. 즉 모의 체결은 앱 「계좌 → 체결」 에 **정말로 뜬다.**
 *
 * ★그래서 «도는 회»에만 가리킨다(§178)★ 주문 라우트는 인스턴스가 멎어 있으면
 *   **임시 broker** 를 그 자리에서 만들어 주문을 태운다(`instances.py:804` —
 *   「런타임 인스턴스 조회 — 없으면 임시 broker 생성」). 그 체결은 위 합산이
 *   `status == "running"` 만 훑으므로 「계좌 → 체결」 에 **안 뜬다.** 멎은 계좌에
 *   그 탭을 가리키면 고객은 빈 목록을 보고 「안 나갔구나」로 읽고 한 번 더 낸다 —
 *   고치려던 바로 그 실패다. 그 회는 종전 문장 **글자 그대로**다.
 *
 * ★«없다»가 «안 나갔다»가 아니라는 것까지 말한다★ 위 합산은 `EXECUTED`·`PARTIAL`
 *   만 싣는다(`executed_status_of`). 아직 안 채워진 모의 지정가는 그 목록에 없는 것이
 *   정상인데, 그 말을 안 하면 실계좌 갈래(`orderFilledCheckText`)가 고친 것과 **같은
 *   오해**가 모의 쪽에 그대로 남는다.
 */
export const MOCK_ORDER_CHECK_LEDGER =
  '이 주문이 실제로 접수됐는지는 앱 「계좌 → 체결」 에서 확인해 주세요 — ' +
  '아직 체결되지 않은 모의 주문은 그 목록에 없습니다(안 나갔다는 뜻이 아닙니다).';

/**
 * 모의 갈래로 말할 수 있는 회인가. ★판정을 한 벌로 둔다★
 *
 * ★«모의 계좌» 를 한 덩어리로 보지 않는다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²)★
 *   앞 회차까지 이 함수는 `isMock === true` 이기만 하면 참이었다. 그래서 **KIS
 *   모의투자**(모의 해외주식 · 한투 모의 국내주식) 고객도 「앱 「계좌 → 체결」 에서
 *   확인해 주세요」 를 읽었는데, 그 탭은 그 계좌에 **구조적으로 0건**이다 —
 *   `GET /api/account/executed` 는 `getattr(rt.broker, "orders")` 가 있는 어댑터만
 *   합치고(`routes/account.py:534`) 그 목록을 가진 어댑터는 `mock_broker.py:73`
 *   하나뿐인데, 그 계좌의 어댑터는 `KisOverseasBroker`·`HantuBroker` 다.
 *   고객은 그 탭까지 찾아가 빈 목록을 보고 「안 나갔구나」로 읽고 한 번 더 낸다.
 *   (`PaperCryptoBroker` 는 `MockBroker` 를 상속하므로 모의 코인은 종전 그대로
 *   그 탭에 **정말로 뜬다** — `mock_broker.py:365`.)
 */
export function mockOrderCheckLedgerPointsToExecuted(
  account?: OrderCheckAccount | null,
): boolean {
  if (!account) return false;
  // 모의라고 **확인된** 회에만. `null`(모름)은 가리키지 않는다.
  if (account.isMock !== true) return false;
  // KIS 모의투자는 이 탭이 아니다 — 아래 `kisPaperOrderCheckPointsToPanel` 이 받는다.
  // ★«확인된» 회만 뺀다★ 자산군을(국내주식이면 증권사까지) 못 받은 회는 종전 그대로다.
  if (isKisPaperAccount(account)) return false;
  // 도는 것이 **확인된** 회에만. `null`·생략은 가리키지 않는다.
  return account.running === true;
}

/**
 * ★KIS 모의투자 주문은 «걸려 있는 곳» 이 실재한다 — 그 칸을 가리킨다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   ⑴ 모의 해외주식·한투 모의 국내주식은 **KIS 모의투자 실제 서버**로 주문이 나간다
 *      (`instance_open_orders.PAPER_ENGINE_ASSET_CLASSES` 에 `stock`·`us_stock` 이
 *      **없다**). 그래서 `GET /api/instances/{id}/open-orders` 가 그 계좌에는
 *      `is_paper_instance` 로 빠지지 않고 **진짜로 증권사에 묻는다.**
 *   ⑵ 그 답을 그리는 칸이 폰에 **실제로 서 있다** — 「주문 → 정정/취소」 탭의
 *      「증권사 미체결 주문」(`app/order.tsx:1564` · `orderTabOpenOrdersTarget`).
 *      그 함수는 모의·실계좌를 가르지 않고 `coinOpenOrdersAskable(assetClass)` 만
 *      보므로 모의 계좌에서도 칸이 서고, 15초마다 스스로 다시 묻는다
 *      (`openOrdersAutoRefresh`).
 *   ⑶ 그런데 접수·불명 문구는 그 칸을 **한 글자도** 안 가리켰다 — 없는 탭
 *      (「계좌 → 체결」)만 가리켰다. PC 는 `7dbe46847` 로 이미 갈랐고, 폰만 남아
 *      같은 사정을 두 앱이 다르게 말했다.
 *
 * ★가리킬 수 있을 때만 가리킨다(§178)★ 물어볼 수 없는 자산군(파생 등)은
 *   `coinOpenOrdersAskable` 이 거른다 — 그 회는 종전 문장 글자 그대로다.
 */
export function kisPaperOrderCheckPointsToPanel(account?: OrderCheckAccount | null): boolean {
  if (!account) return false;
  if (!isKisPaperAccount(account)) return false;
  // ★칸이 «답하는» 연결만 짚는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ · 2026-09-19)★ Alpaca 모의는
  //   실제 paper 서버로 나가지만 그 칸은 `adapter_no_open_orders` 로만 답한다 —
  //   짚으면 고치려던 바로 그 실패(빈 칸 → 「안 나갔구나」 → 중복 주문)가 난다.
  //   아래 `paperNoOpenOrdersPanelOrderCheck` 가 그 회를 받는다.
  if (isPaperBrokerWithoutOpenOrdersPanel(account)) return false;
  return coinOpenOrdersAskable(account.assetClass);
}

/**
 * ★모의인데 실제로 나가고, 그런데도 이 앱에 볼 곳이 없는 회(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ)★
 *
 * `isPaperBrokerWithoutOpenOrdersPanel` 머리말이 실측을 적는다 — 세 사실이 다 참이다:
 * 주문은 Alpaca paper 서버로 **나가고**, 「증권사 미체결 주문」 칸은 **답하지 못하고**,
 * 앱 「계좌 → 체결」 에도 **안 남는다.**
 */
export function paperNoOpenOrdersPanelOrderCheck(account?: OrderCheckAccount | null): boolean {
  if (!account) return false;
  return isPaperBrokerWithoutOpenOrdersPanel(account);
}

/**
 * 그 회에 적는 한 벌.
 *
 * ★낱말을 새로 짓지 않는다★ 머리말(「모의투자여도 … 실제 주문이 나갑니다」)은
 *   `kisPaperOrderCheckText` 와 같은 뼈대이고, 사유절(「이 증권사 연결에는 미체결
 *   조회가 없어」)은 그 칸이 실제로 내는 말(`openOrdersReasonNote` 의
 *   `adapter_no_open_orders`)과 같은 말이며, 끝줄(「접수됐는지 이 앱에서 확인할 곳이
 *   없습니다(안 나갔다는 뜻이 아닙니다)」)은 `paperEngineNoLedgerText` 가 이미 쓴다.
 * ★«안 나갔다» 고는 하지 않는다(§178)★ 이 계좌의 주문은 정말로 나갔다.
 * ★「[시작] 하면 뜹니다」를 붙이지 않는다★ 이 계좌는 도는 회에도 안 뜬다.
 */
export function paperNoOpenOrdersPanelText(assetClass: string | null | undefined): string {
  return (
    `이 계좌는 모의투자여도 ${openOrdersVenueLabel(assetClass)} 모의투자 서버로 실제 주문이 나갑니다 — ` +
    `다만 이 ${openOrdersVenueLabel(assetClass)} 연결에는 미체결 조회가 없어 ` +
    `「주문 → 정정/취소」 탭의 「${openOrdersTitle(assetClass)}」 칸도 사유 문장으로 답합니다. ` +
    `앱 「계좌 → 체결」 에도 남지 않아 ` +
    `접수됐는지 이 앱에서 확인할 곳이 없습니다(안 나갔다는 뜻이 아닙니다).`
  );
}

/**
 * ★모의 현물·선물은 «도는 회» 에도 그 탭에 안 뜬다 — 가리킬 곳이 아예 없다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   ⑴ 앞 회차(`c9b46016f`)는 「모의 계좌」에서 **KIS 모의투자**만 갈라 냈다. 남은
 *      «제품 안 가상엔진» 은 여전히 한 덩어리였고, 그 중 `spot`·`futures` 는
 *      「계좌 → 체결」 에 **구조적으로 0건**이다 — 그 어댑터
 *      (`SpotCCXTAdapter`·`CCXTAdapter`)에는 `orders` 목록이 없다
 *      (`paperEngineAccount.NO_EXECUTED_TAB_ASSET_CLASSES` 머리말의 실측).
 *      그런데 도는 회엔 `MOCK_ORDER_CHECK_LEDGER`(「앱 「계좌 → 체결」 에서 확인해
 *      주세요」)가, 멎은 회엔 `MOCK_STOPPED_ORDER_CHECK_LEDGER`(「… [시작] 한 뒤 낸
 *      주문부터 「계좌 → 체결」 에 뜹니다」)가 섰다 — **둘 다 거짓이다.** 후자는 더
 *      나쁘다: 시작하면 보인다고 했는데 시작해도 안 보인다.
 *   ⑵ 「거래소 미체결 주문」 칸도 이 계좌엔 **묻지 않는다.**
 *      `GET /api/instances/{id}/open-orders` 는 키 검사보다 먼저
 *      `is_paper_instance` 로 빠져(`routes/instances.py:1368`) `mock_adapter` 사유를
 *      답하고, 화면은 「모의 계좌라 거래소에 걸린 주문이 없습니다」를 적는다
 *      (`coinOpenOrders.openOrdersReasonNote`).
 *   ⑶ 이 회는 실제로 열린다 — 주문 라우트의 `spot`/`futures` 갈래는
 *      `create_order` 를 부르고(`routes/instances.py:878`), 모의 CCXT 는 id 가 있는
 *      dict 를 돌려주므로 `ok` 가 선다. 서버가 사유 없이 `ok:false` 를 주거나 답을
 *      못 읽은 회에 이 문장이 뜬다.
 *
 * ★그래서 «도는가» 를 안 본다★ 도는 회·멎은 회·모르는 회가 **모두 같다** — 어느
 *   쪽이든 그 탭에 안 뜬다. `running` 을 보면 모르는 회가 종전 거짓 문장으로 샌다.
 *
 * ★«안 나갔다» 고는 하지 않는다(§178)★ 모의 인스턴스라도 키가 있고 거래소가
 *   sandbox 를 지원하면 어댑터는 **testnet 으로 실제 주문을 보낸다**
 *   (`ccxt_adapter.py:95` — 미지원이면 인메모리로 강등). 우리가 아는 사실은 «이 앱에
 *   확인할 곳이 없다» 하나뿐이라 그것만 적는다.
 */
export function paperEngineOrderHasNoLedger(account?: OrderCheckAccount | null): boolean {
  if (!account) return false;
  return isPaperEngineWithoutExecutedTab(account);
}

/**
 * 모의 현물·선물 — 「계좌 → 체결」 에는 없지만, **볼 곳이 하나 생겼다**.
 *
 * ★근거가 사라진 것을 세었다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ · 백엔드
 *   소스로 셌다 · 추측 0건)★
 *   이 문장이 「「…」 칸도 모의 계좌에는 거래소에 묻지 않습니다 — 확인할 곳이
 *   없습니다」 라고 단정한 근거는 **「그 칸은 이 계좌에 영영 사유 문장만 답한다」**
 *   하나였다(라우트가 `is_paper_instance` 로 모의를 한 덩어리로 갈랐다).
 *   그 근거가 **그 뒤 사라졌다** — `edadc8918` 이 라우트를 고쳐 이제는
 *   `is_paper and not adapter_is_sandbox(adapter)` 만 `mock_adapter` 로 막는다
 *   (`alpha-backend/app/api/routes/instances.py:1519`). 키가 있고 거래소가 sandbox 를
 *   지원하는 모의 현물·선물은 그 칸이 **testnet 에 진짜로 묻고 목록을 돌려준다.**
 *   PC 는 같은 자리를 이미 고쳤다(`orderAcceptedText.orderManageNotice` · `ef1e19293`).
 *
 * ★그렇다고 «볼 수 있다» 고 단정하지도 않는다(§178)★ 폰의 그 칸은 **「주문 →
 *   정정/취소」 탭에만** 선다(`pendingOrdersView.orderTabOpenOrdersTarget` — `tab !==
 *   'modify'` 면 `null`). 주문을 낸 매수·매도 탭에는 그 칸이 아예 없어, 이 문장을
 *   짓는 순간 이 계좌가 testnet 에 붙었는지 **답을 받은 적이 없다.** 그래서 PC 의
 *   «아직 답 전»(`paperEngineCcxtAskingText`)과 같은 말을 한다 — 어디를 보라고만
 *   하고, 사유 문장이 설 수 있다는 것까지 미리 적는다.
 *
 * ★칸 이름·탭 이름을 새로 짓지 않는다★ `openOrdersTitle` 한 벌 그대로이고, 탭 이름은
 *   실계좌 갈래(`orderCheckLedgerText` 끝줄)·KIS 모의 갈래(`kisPaperOrderCheckText`)가
 *   쓰는 「주문 → 정정/취소」 그대로다.
 * ★「[시작] 하면 뜹니다」를 붙이지 않는다★ 멎은 모의 문장(`MOCK_STOPPED_…`)의 그
 *   끝줄은 이 계좌에서 거짓이다 — 시작해도 그 탭에 안 뜬다.
 * ★«없다» 가 «안 나갔다» 가 아니라는 것까지 적는다★ 모의 현물은 인메모리에서 바로
 *   체결되는 회가 있고, 그 칸은 **걸려 있는** 주문만 그린다. 그 말을 빼면 고객은
 *   빈 칸을 보고 「안 나갔구나」로 읽고 한 번 더 낸다 — 고치려던 바로 그 실패다.
 */
export function paperEngineCcxtFilledText(
  assetClass: string | null | undefined,
  filled: number,
  /**
   * 그 체결이 **얼마에** 됐는가(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²ᵃ¹ · 2026-09-18).
   *
   * PC 는 `b38758d63` 부터 이 값을 적는데 폰만 「체결 수량 …」 에서 끝났다 — 같은
   * 계좌를 두 앱으로 보는 고객이 다른 말을 들었다. 값은 `OrderCheckAccount.filledPrice`
   * 한 값이고, 안 넘기거나 «잰 값» 이 아니면 **종전 문장 글자 그대로**다(§178).
   */
  fillPrice?: number | null,
): string {
  const px = measuredFillPrice(fillPrice);
  // ★수량에 단위를 붙인다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵇ¹ · 2026-09-18)★ 바로 옆
  //   `paperEngineSettledText` 는 앞 회차(`e16a3bd80`)가 붙였는데 **모의 현물·선물**이
  //   지나는 이 자리만 「체결 수량 0.5」 로 끝났다 — 한 앱 안에서 앞뒤가 달랐다.
  //   표기는 체결 카드와 같은 한 벌이고(`fillQtyText`), 자산군을 못 받은 회는
  //   종전처럼 수만 적는다(§178 — 「개」 를 지어내지 않는다).
  const qtyText = fillQtyText(filled, assetClass);
  const qty =
    px === null
      ? `체결 수량 ${qtyText}`
      : `체결 수량 ${qtyText} · 체결단가 ${fillPriceText(assetClass, px)}`;
  return (
    `이 주문은 앱 「계좌 → 체결」 에 뜨지 않습니다 — ` +
    `다만 제품 안 가상엔진이 접수 즉시 체결했습니다(${qty}). ` +
    `걸려 있는 주문이 아니라 「주문 → 정정/취소」 탭의 ` +
    `「${openOrdersTitle(assetClass)}」 칸에도 뜨지 않는 것이 맞습니다.`
  );
}

export function paperEngineNoLedgerText(
  assetClass: string | null | undefined,
  /**
   * 이 주문을 받은 어댑터가 testnet 에 붙어 있었는가(`OrderCheckAccount.sandbox`).
   * **안 넘기면 한 글자도 안 바뀐다** — 종전 «둘 중 하나일 수 있다» 문장 그대로다.
   */
  sandbox?: boolean | null,
  /**
   * 이 주문이 **벌써 체결된 수량**(`OrderCheckAccount.filled`). 안 넘기거나 «잰 값»
   * 이 아니면 한 글자도 안 바뀐다 — 종전 「확인할 곳이 없습니다」 그대로다.
   */
  filled?: number | null,
  /**
   * 그 체결의 **단가**(`OrderCheckAccount.filledPrice`). 안 넘기거나 «잰 값» 이 아니면
   * 한 글자도 안 바뀐다 — 체결 문장이 종전처럼 「체결 수량 …」 에서 끝난다.
   */
  fillPrice?: number | null,
): string {
  // ★서버가 재서 적어 보낸 회에는 «둘 중 하나» 라고 하지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ)★
  //   PC 는 칸이 답한 뒤라 이 사실을 단정할 수 있었고, 폰만 못 했다. 이제 주문 응답이
  //   그 값을 싣고 온다(`instances.py` 의 `"sandbox"` · `adapter_sandbox_state`).
  if (sandbox === true) {
    // ★말의 뼈대를 KIS 모의 갈래(`kisPaperOrderCheckText`)와 맞춘다★ 「모의투자여도
    //   실제 주문이 나간다」를 먼저 적지 않으면 고객은 「모의인데 왜 거래소 칸을
    //   보라는가」로 읽는다. 다른 것은 «어디로» 나갔는가 한 낱말뿐이다.
    return (
      `이 계좌는 모의투자여도 ${openOrdersVenueLabel(assetClass)} testnet 으로 실제 주문이 나갑니다 — ` +
      `걸려 있는지는 「주문 → 정정/취소」 탭의 「${openOrdersTitle(assetClass)}」 칸에서 확인해 주세요` +
      `(체결된 주문은 그 칸에 없습니다). ` +
      `앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다.`
    );
  }
  // ★못 붙었다고 **어댑터가 스스로 적은** 회★ 그 칸도 이 계좌엔 사유 문장만 답한다
  //   (라우트의 `is_paper and not adapter_is_sandbox(adapter)` 가 문이다). 가리킬
  //   곳이 없다는 것이 참이라 그렇게 적는다 — PC 와 같은 말이다
  //   (`orderAcceptedText.PAPER_ENGINE_CCXT_NO_LEDGER_TEXT`).
  // ★«안 나갔다» 고는 하지 않는다(§178)★ 제품 안 엔진이 그 주문을 받았다.
  if (sandbox === false) {
    // ★그 회 중에서도 «이미 체결된» 회는 더 말할 수 있다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ)★
    //   인메모리로 강등된 모의 «현물» 은 `status:"closed"` · `filled: amount` 로
    //   답한다(`spot_ccxt_adapter.py:179~190`) — 걸려 있는 주문이 아니다. 아래
    //   문장은 「접수됐는지 확인할 곳이 없습니다」 로 끝나 그 사실을 **덜 말한다**.
    //   그러면 고객은 빈 칸을 보고 「안 나갔구나」 로 읽고 한 번 더 낸다.
    // ★자산군으로 넘겨짚지 않는다★ 가르는 값은 서버가 **재서 실어 보낸** 그 한
    //   수다 — 모의 선물은 `filled` 키가 없어 `null` 이고 아래 문장 그대로다.
    const filledQty = measuredFilledQty(filled);
    if (filledQty !== null) return paperEngineCcxtFilledText(assetClass, filledQty, fillPrice);
    return (
      `이 주문은 앱 「계좌 → 체결」 에 뜨지 않습니다 — ` +
      `이 모의 계좌는 ${openOrdersVenueLabel(assetClass)}에 닿지 못해 ` +
      `「주문 → 정정/취소」 탭의 「${openOrdersTitle(assetClass)}」 칸도 사유 문장으로 답합니다. ` +
      `접수됐는지 이 앱에서 확인할 곳이 없습니다(안 나갔다는 뜻이 아닙니다).`
    );
  }
  return (
    `이 주문은 앱 「계좌 → 체결」 에 뜨지 않습니다 — ` +
    `걸려 있는지는 「주문 → 정정/취소」 탭의 「${openOrdersTitle(assetClass)}」 칸에서 보세요` +
    `(체결된 주문은 그 칸에 없습니다). ` +
    `모의 계좌는 거래소에 닿지 못하는 회가 있어 그 칸이 사유 문장으로 답할 수 있습니다 — ` +
    `그래도 안 나갔다는 뜻이 아닙니다.`
  );
}

/**
 * ★멎은 모의 계좌의 주문은 «가리킬 곳이 아예 없다» — 그러면 없다고 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   ⑴ **이 회는 실제로 열린다.** 모의투자 화면(`app/mock-trading.tsx`)은 주문 버튼을
 *      `disabled={busy}` 하나로만 막는다 — 고른 계좌가 [중지] 여도 누를 수 있고,
 *      라우트는 런타임이 없으면 **임시 broker** 를 그 자리에서 만들어 주문을 태운다
 *      (`routes/instances.py:804` 「런타임 인스턴스 조회 — 없으면 임시 broker 생성」).
 *   ⑵ **그 주문은 이 앱 어디에도 안 뜬다.** 「계좌 → 체결」(`GET /api/account/executed`)
 *      은 `TradingInstance.status == "running"` 인 인스턴스의 `_runtime` broker 만
 *      훑는다(`routes/account.py:526`) — 멎은 계좌는 두 조건 다 어긋난다. 「미체결」 은
 *      `Order(PENDING)` 장부인데 이 경로가 그 행을 한 건도 안 남긴다
 *      (위 `MOCK_ORDER_CHECK_LEDGER` 머리말의 실측).
 *   ⑶ 그런데 앞 회차까지 이 회에 선 문장은 `ORDER_CHECK_LEDGER`,
 *      즉 「미체결·체결 내역에서 확인해 주세요」 였다 — **둘 다 0건인 장부 둘**을
 *      가리켰다. 고객은 찾아가 빈 목록을 보고 「안 나갔구나」로 읽고 한 번 더 낸다.
 *      모의 계좌라 돈은 안 나가지만, 연습 잔고에 이중 주문이 쌓여 그 뒤의 수익률이
 *      실제로 낸 적 없는 주문 위에서 계산된다.
 *
 * ★없는 곳을 짓지 않는다(§178)★ 「안 나갔다」고도 하지 않는다 — 임시 broker 가
 *   받았을 수 있다. 말할 수 있는 사실은 «이 앱에는 확인할 곳이 없다» 하나이고,
 *   다음에 무엇을 하면 보이는지([시작] 뒤에 낸 주문)까지가 이 문장의 끝이다.
 *
 * ★모르면 말하지 않는다★ `running` 이 `null`·생략이면 종전 문장 그대로다 —
 *   멎었는지 모르는 회에 「멎어 있어서」라고 적으면 없는 사실을 주장하는 것이 된다.
 */
export function mockStoppedOrderHasNoLedger(account?: OrderCheckAccount | null): boolean {
  if (!account) return false;
  // 모의라고 **확인된** 회에만. 실계좌(`false`)·모름(`null`)은 이 갈래가 아니다.
  if (account.isMock !== true) return false;
  // ★KIS 모의투자는 이 갈래가 아니다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²)★ 이 문장의 끝은
  //   「… 에서 [시작] 을 누른 뒤 낸 주문부터 「계좌 → 체결」 에 뜹니다」 인데, 그 계좌는
  //   **시작해도** 그 탭에 안 뜬다(어댑터에 `orders` 목록이 없다). 게다가 미체결은
  //   실재하고 그 칸은 인스턴스가 멎어 있어도 답한다 — 라우트가 런타임이 없으면
  //   임시 어댑터를 만들어 증권사에 직접 묻는다(`routes/instances.py:1375`).
  if (isKisPaperAccount(account)) return false;
  // 멎은 것이 **확인된** 회에만. `null`·생략은 단정하지 않는다.
  return account.running === false;
}

/**
 * KIS 모의투자 — 「어디서 보나」 한 줄. ★실계좌 갈래와 «같은 칸» 을 가리킨다★
 *
 * ★머리말이 갈래마다 같은 사실을 말한다(PC `7dbe46847` 와 같은 규약)★ 「모의투자
 *   여도 증권사 모의투자 서버로 실제 주문이 나간다」를 먼저 적는다 — 이 말을 빼면
 *   고객은 「모의인데 왜 증권사 칸을 보라는가」로 읽는다.
 * ★«없다» 가 «안 나갔다» 가 아니라는 것까지 적는다★ 그 칸은 걸려 있는 주문만
 *   그린다. 시장가처럼 바로 체결된 주문이 없는 것이 정상인데, 그 말을 빼면 고객은
 *   또 «안 나갔다» 로 읽고 한 번 더 낸다 — 고치려던 바로 그 실패다.
 */
export function kisPaperOrderCheckText(assetClass: string | null | undefined): string {
  return (
    `이 계좌는 모의투자여도 ${openOrdersVenueLabel(assetClass)} 모의투자 서버로 실제 주문이 나갑니다 — ` +
    `걸려 있는지는 「주문 → 정정/취소」 탭의 「${openOrdersTitle(assetClass)}」 칸에서 확인해 주세요` +
    `(체결된 주문은 그 칸에 없습니다). ` +
    `앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다.`
  );
}

/**
 * 멎은 모의 계좌 — 가리킬 곳이 없다는 것과, 어떻게 하면 보이는지까지 말한다.
 * ★「미체결」 을 낱말로 한 번 짚는다★ 고객이 이 알림을 닫고 그 표로 가는 것을
 * 막으려면, 그 이름을 말하면서 «거기에도 없다» 고 해야 한다.
 *
 * ★끝줄이 «어디서» 를 안 적던 자리다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁴ᵃ² · 소스로 셌다)★
 * 종전 끝줄은 「계좌를 [시작] 한 뒤 낸 주문부터 …」 였다. 그런데 이 문장이 뜨는 화면은
 * 주문판 둘(`app/order.tsx` · `app/mock-trading.tsx`)이고, 그 둘의 소스에 「시작」 이라는
 * 글자는 **0건**이다 — 계좌를 켜는 버튼을 그리는 곳은 `app/(tabs)/instances.tsx` 하나뿐이고
 * 그 화면은 탭도 아니다(`_layout.tsx` 의 `href: null` — 「시스템」 탭 카드로 들어간다).
 * 즉 «다음에 무엇을 하면 보이는지» 를 말해 놓고 그 자리를 안 알려 줘서, 고객은 「계좌」 탭
 * (잔고 화면이라 [시작] 이 0개다)을 뒤지다 포기하고 같은 주문을 한 번 더 냈다.
 * 이제 `INSTANCE_START_WHERE` 한 벌로 맺는다 — `instanceResumeStrategies` ·
 * `singleResumeWhileStopped` 가 이미 쓰는 그 상수이고, 새 어휘를 짓지 않는다.
 *
 * ★백엔드 꼬리(`order_error_text.MOCK_STOPPED_ORDER_ERROR_TAIL`)와 여기가 갈리는 것은
 *   일부러다★ 그 꼬리는 PC·폰 **둘 다에게** 나가므로 한쪽 기기의 화면 이름을 박을 수
 *   없다(PC 의 그 자리는 「통합 대시보드」 탭 계좌 표다). 기기 이름을 아는 쪽이
 *   말한다 — `instanceStartGuide` 머리말이 정한 규약 그대로다.
 */
export const MOCK_STOPPED_ORDER_CHECK_LEDGER =
  '이 계좌가 멎어 있어 이 주문은 앱 「계좌 → 체결」 에도 「미체결」 목록에도 남지 않습니다 — ' +
  '접수됐는지 이 앱에서 확인할 곳이 없습니다(안 나갔다는 뜻이 아닙니다). ' +
  `${INSTANCE_START_WHERE} 을 누른 뒤 낸 주문부터 「계좌 → 체결」 에 뜹니다.`;

/**
 * 「증권사 미체결 주문」 칸이 **정말로 답하는** 실계좌 증권사 — 백엔드 표 그대로.
 *
 * ★백엔드 `instance_open_orders.KIS_PAPER_OPEN_ORDERS_BROKERS` 를 글자까지 베낀
 *   것이다★ 그 표가 센 것은 「그 증권사 어댑터에 `get_open_orders` 가 있다」는
 *   **어댑터의 사실**이라 모의·실계좌가 갈리지 않는다(같은 클래스를 돌려준다).
 *   아래 대조 시험이 백엔드 원문을 읽어 못질한다 — 표가 갈라지면 시험이 먼저 깨진다.
 */
export const LIVE_OPEN_ORDERS_PANEL_BROKERS: Record<string, readonly string[]> = {
  stock: ['hantu', 'kis', 'korea', 'koreainvestment'],
  us_stock: ['kis_us'],
};

/**
 * ★한 알림이 서로 다른 두 곳을 댔다 — 소스로 셌다(2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵝ)★
 *
 * 백엔드는 `a8d04884c` 부터 **그 칸이 답하지 못하는 실계좌**에 다른 꼬리를 보낸다
 * (`order_error_text.LIVE_NO_LEDGER_ORDER_ERROR_TAIL` — 「증권사·거래소에서 직접
 * 확인해 주세요. 이 앱의 「미체결」 목록과 「계좌 → 체결」 에는 이 주문이 남지
 * 않습니다」). 가름은 증권사별이다(`live_open_orders_panel_answers` — 위 표에 없는
 * id 는 거짓). **키움·대신·NH·이베스트**(국내주식)와 **Alpaca**(해외주식)가 전부 그쪽이다.
 *
 * 그런데 폰의 가름(`orderCheckLedgerPointsToPanel`)은 **자산군만** 봤다 — 증권사를
 * 한 글자도 안 봤다. 그래서 같은 키움 실계좌 한 건에서 서버 문장은 「이 앱에는 남지
 * 않는다」고 하고, 폰이 그 아래 이어 붙인 줄은 「「주문 → 정정/취소」 탭의 「증권사
 * 미체결 주문」 칸에서 확인해 주세요」라고 했다. 한 알림 안에서 **두 곳**을 댄 것이고,
 * 그중 폰이 가리킨 칸은 그 계좌에서 답하지 못한다(어댑터에 `get_open_orders` 가 0개라
 * 라우트가 `adapter_no_open_orders` 로 답한다). 접수됐는지 모르는 회에 답 없는 칸까지
 * 갔다 되돌아온 고객은 「안 나갔구나」로 읽고 한 번 더 낸다 — 실자금 이중 체결이다.
 *
 * ★센 자산군만 가른다(§178)★ 국내주식·해외주식 둘뿐이다. 코인·현물·선물은 백엔드도
 *   다른 판정(`live_ccxt_…`·`live_crypto_…`)으로 따로 세므로 **한 글자도 안 바꾼다.**
 * ★증권사를 못 받으면 단정하지 않는다(§178)★ 백엔드는 인스턴스를 읽어 언제나 알지만
 *   폰은 화면이 그 값을 안 넘길 수 있다. 모르는데 「이 앱에는 없다」고 적으면 한투
 *   실계좌에 거짓이 된다 — 그 회는 종전 문장 **글자 그대로**다.
 * ★키움 OCX 는 여기 안 온다★ `orderCheckLedgerText` 가 그 갈래를 **먼저** 받아
 *   PC 앱 표까지 짚는다(`bridgeOpenOrdersWhereText`) — 더 많이 말하는 쪽을 남긴다.
 */
export function liveOrderHasNoOpenOrdersPanel(account?: OrderCheckAccount | null): boolean {
  if (!account) return false;
  if (account.isMock !== false) return false;
  const ac = (account.assetClass ?? '').trim().toLowerCase();
  const brokers = LIVE_OPEN_ORDERS_PANEL_BROKERS[ac];
  if (!brokers) return false;
  const bt = (account.brokerType ?? '').trim().toLowerCase();
  if (!bt) return false;
  return !brokers.includes(bt);
}

/**
 * 백엔드 `LIVE_NO_LEDGER_ORDER_ERROR_TAIL` 의 **뒤 마디 그대로** — 「이 앱에는 없다」.
 * ★새 문구가 아니다★ 서버가 이미 고객에게 보내는 문장이고, 아래 대조 시험이 백엔드
 * 원문을 읽어 못질한다. 폰이 스스로 짓는 회에서도 **같은 말**을 해야 한 고객이 같은
 * 사정에 두 가지 말을 듣지 않는다.
 */
export const LIVE_NO_APP_LEDGER_MARK =
  '이 앱의 「미체결」 목록과 「계좌 → 체결」 에는 이 주문이 남지 않습니다';

/** 그 문장이 이미 서 있는가 — 서버가 보낸 회에 같은 말을 한 번 더 적지 않는다. */
export function saysNoAppLedger(text: string | null | undefined): boolean {
  return (text ?? '').includes(LIVE_NO_APP_LEDGER_MARK);
}

/**
 * 그 칸이 답하지 못하는 실계좌의 «어디서 보나» — 없는 칸으로 보내지 않고, 그 주문이
 * **정말로 있는** 곳만 짚는다. 곳 이름은 `openOrdersVenueLabel` 한 벌이다.
 */
export function liveNoOpenOrdersPanelText(assetClass: string | null | undefined): string {
  return (
    `이 주문이 실제로 접수됐는지는 ${openOrdersVenueLabel(assetClass)} 앱에서 직접 확인해 주세요 — ` +
    `${LIVE_NO_APP_LEDGER_MARK}(안 나갔다는 뜻이 아닙니다).`
  );
}

/**
 * 그 칸이 답하지 못하는 실계좌의 «접수된» 주문 — 번호를 받았든 못 받았든, 서버가
 * «접수됐다» 고 답한 회다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵝ¹ · 2026-09-19).
 *
 * ★`liveNoOpenOrdersPanelText` 를 그대로 쓰지 않는다(§178)★ 그쪽은 「이 주문이
 *   실제로 **접수됐는지**」 를 묻는 말이라 «모름» 회의 문장이다. 접수가 확인된 회에
 *   그 말을 붙이면 **아는 사실을 모르는 사실로 덮는다** — 같은 파일
 *   `orderAcceptedWhereText` 머리말이 다른 갈래를 `null` 로 둔 이유와 같다.
 *   그래서 묻는 말만 「걸려 있는지」 로 바꾼다. 실계좌 접수 갈래가 이미 쓰던 말이다
 *   (`realAccountOpenOrdersWhereText` — 「… 이 주문이 걸려 있는지 확인해 주세요」).
 * ★체결된 주문은 거기에도 없다는 말을 같이 한다★ 없는 것을 보고 「안 나갔구나」로
 *   읽는 것이 고치려던 바로 그 실패다(`kisPaperOrderCheckText` 와 같은 꼬리).
 * ★뒤 마디는 서버 원문 한 벌 그대로다★ `LIVE_NO_APP_LEDGER_MARK`.
 */
export function liveNoOpenOrdersPanelAcceptedText(assetClass: string | null | undefined): string {
  return (
    `이 주문이 걸려 있는지는 ${openOrdersVenueLabel(assetClass)} 앱에서 직접 확인해 주세요` +
    `(체결된 주문은 거기에 없습니다) — ${LIVE_NO_APP_LEDGER_MARK}.`
  );
}

export function orderCheckLedgerText(account?: OrderCheckAccount | null): string {
  // ★KIS 모의투자를 «모의 한 덩어리» 에서 먼저 뺀다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²)★
  //   도는지(`running`)를 보지 않는다 — 그 칸은 멎은 인스턴스에도 답한다.
  if (kisPaperOrderCheckPointsToPanel(account)) {
    return kisPaperOrderCheckText(account?.assetClass ?? null);
  }
  // ★그 칸이 답하지 못하는 모의(Alpaca)를 뺀다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ)★
  //   위 갈래 **바로 다음**이어야 한다 — 여기서 안 받으면 아래 모의 한 덩어리로
  //   떨어져 `MOCK_ORDER_CHECK_LEDGER`(「앱 「계좌 → 체결」 에서 확인해 주세요」)가
  //   서는데, 그 탭은 이 계좌에 0건이다(또 다른 거짓이 된다).
  if (paperNoOpenOrdersPanelOrderCheck(account)) {
    return paperNoOpenOrdersPanelText(account?.assetClass ?? null);
  }
  // ★모의 현물·선물을 «제품 안 엔진 한 덩어리» 에서 뺀다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ)★
  //   도는지(`running`)를 보지 않는다 — 도는 회·멎은 회 **둘 다** 그 탭에 안 뜬다.
  if (paperEngineOrderHasNoLedger(account)) {
    return paperEngineNoLedgerText(
      account?.assetClass ?? null, account?.sandbox ?? null, account?.filled ?? null,
      account?.filledPrice ?? null,
    );
  }
  if (mockOrderCheckLedgerPointsToExecuted(account)) return MOCK_ORDER_CHECK_LEDGER;
  // ★가리킬 곳이 없는 회는 «없다» 고 말한다★ 종전엔 0건인 장부 둘을 가리켰다.
  if (mockStoppedOrderHasNoLedger(account)) return MOCK_STOPPED_ORDER_CHECK_LEDGER;
  if (!orderCheckLedgerPointsToPanel(account)) return ORDER_CHECK_LEDGER;
  // ★그 칸이 답하지 못하는 연결은 한 걸음에 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ)★
  if (openOrdersLookupMissing(account)) {
    return `이 주문이 실제로 접수됐는지는 — ` + bridgeOpenOrdersWhereText(account?.assetClass ?? null);
  }
  // ★그 칸이 답하지 «못하는» 증권사는 칸을 안 짚는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵝ)★
  //   키움·대신·NH·이베스트(국내주식)·Alpaca(해외주식). 서버 꼬리와 **같은 말**이다.
  if (liveOrderHasNoOpenOrdersPanel(account)) {
    return liveNoOpenOrdersPanelText(account?.assetClass ?? null);
  }
  const assetClass = account?.assetClass ?? null;
  return (
    `이 주문이 실제로 접수됐는지는 「주문 → 정정/취소」 탭의 ` +
    `「${openOrdersTitle(assetClass)}」 칸에서 확인해 주세요 — ` +
    orderFilledCheckText(assetClass)
  );
}

/**
 * 이 계좌에 «어디서 확인하나» 를 **말할 수 있는가**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″ · 2026-09-19).
 *
 * ★게이트가 낡아 있었다 — 소스로 셌다. 추측 0건.★ 예외로 끝난 회의 세 자리
 * (`orderResultWarning.orderThrownFallback` · `orderNetworkFailText` ·
 * `withLedgerLine`)는 「가리킬 수 있을 때만」의 판정으로 `orderCheckLedgerPointsToPanel`
 * 을 썼다. 그 함수는 `isMock !== false` 를 **전부 버리므로**(실계좌만 참) 모의 계좌는
 * 예외 갈래에서 **한 줄도 못 듣는다.** 그 게이트를 고를 때는 그것이 맞았다 — 그때
 * 모의 계좌에는 가리킬 곳이 정말 없었다. 그 뒤 회차들이 모의 갈래 넷을 지었고
 * (`kisPaperOrderCheckText` · `paperEngineNoLedgerText` · `MOCK_ORDER_CHECK_LEDGER` ·
 * `MOCK_STOPPED_ORDER_CHECK_LEDGER`) 접수 갈래는 그 넷을 쓰는데, **예외 갈래만 옛
 * 게이트에 묶여 있었다.** 접수됐는지 가장 모르는 자리가 가장 말을 안 한 셈이다.
 *
 * ★두 벌로 두지 않는다★ 갈래를 여기서 다시 나열하면 다음에 갈래가 하나 늘 때 또
 * 한쪽만 고쳐진다 — 바로 위 문단이 그 병이다. 그래서 «문장이 실제로 무엇인가» 로
 * 잰다: `orderCheckLedgerText` 가 **일반 문장**(`ORDER_CHECK_LEDGER`)이 아닌 회가
 * 곧 «말할 수 있는» 회다.
 *
 * ★모르는 회는 여태 그대로다(§178)★ 계좌를 안 넘겼거나 `isMock` 이 `null` 이면
 * 그 함수가 `ORDER_CHECK_LEDGER` 를 돌려주므로 여기서도 `false` 다 — 그 회에
 * 「미체결·체결 내역에서 확인해 주세요」를 더하면 **0건인 장부**로 보내는 것이 된다.
 */
export function orderCheckLedgerSaysWhere(account?: OrderCheckAccount | null): boolean {
  return orderCheckLedgerText(account) !== ORDER_CHECK_LEDGER;
}

/** 접수는 됐다는데 번호가 없을 때. 번호가 없으면 정정·취소를 번호로 걸 수 없다. */
export const ORDER_NO_ORDER_NUMBER =
  '주문번호를 받지 못했습니다 — 정정·취소는 미체결 목록에서 이 주문을 찾아서 해 주세요.';

/**
 * ★번호 없는 «접수» 도 고객을 죽은 장부로 보내고 있었다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ 와 같은 뿌리)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   ⑴ **이 갈래는 실제로 열린다.** 주문 라우트는 객체 결과를
 *      `order_ok = getattr(result, "success", False)` 로 읽고 번호는
 *      `order_no or order_id` 로 따로 뽑는다(`routes/instances.py:906~909`).
 *      증권사 어댑터들은 번호를 **응답에서 꺼내되 없으면 빈 문자열**로 둔다 —
 *      예: `OrderResult(success=True, order_no=data.get("output", {}).get("ODNO", ""), …)`
 *      (`hantu_broker.py:386` · `kis_overseas_broker.py:181` · `db_broker.py:109` 등).
 *      즉 `ok:true` 인데 `order_id` 가 빈 회가 나온다(CCXT dict 갈래는 id 가 있어야
 *      `ok` 가 서므로 이쪽이 아니다).
 *   ⑵ 그때 위 문장이 가리키는 「미체결 목록」은 **폰 「주문 → 정정/취소」 탭 맨 위의
 *      표**다. 그 표는 DB `Order` 장부를 읽는데, 이 화면이 낸 주문
 *      (`POST /api/instances/{id}/order`)은 거기에 행을 **한 건도 안 남긴다**
 *      (`pendingOrdersView` 모듈 주석의 실측 — `Order(` 생성은 `routes/order.py:65`
 *      한 곳뿐이고 폰은 그 라우트를 안 부른다).
 *   즉 «증권사에는 실제로 걸려 있는데 번호만 못 받은» 주문을 두고, 고객을 그 주문이
 *   구조적으로 0건인 표로 보냈다. 거기서 「미체결 주문이 없습니다」를 읽으면
 *   «안 나갔구나» 로 읽고 한 번 더 낸다 — 실자금 이중주문이다.
 *
 * ★없는 곳 대신 있는 곳을 말한다★ `ᶜᵖⁿ-b⁶ᵃ` 가 단 「…미체결 주문」 칸은 그 주문을
 *   **증권사·거래소에 직접 물어** 그린다. 갈래 판정은 `orderCheckLedgerPointsToPanel`
 *   **한 벌** 그대로다(모의 계좌·모의인지 모르는 회·못 물어보는 자산군은 종전 문장
 *   글자 그대로 — 그 회에 이 칸을 가리키면 또 빈손으로 보낸다).
 * ★되돌리는 곳은 그 칸이 아니다★ 그 칸은 읽기 전용이라 취소·정정 버튼이 없다.
 *   그 말은 칸 자신이 이미 하고 있으므로(`openOrdersReadonlyNote`) 새 문장을 짓지
 *   않고 **같은 한 벌**을 그대로 붙인다 — 두 곳이 갈라지면 한 문장 안에서 앱과
 *   화면이 서로 다른 말을 한다.
 *
 * ★KIS 모의투자도 이 죽은 장부를 가리키고 있었다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ · 2026-09-18)★
 * ★먼저 세고 적는다 — 소스로 셌다. 추측 0건.★
 *   ⑴ 위 갈래 판정(`orderCheckLedgerPointsToPanel`)은 `isMock !== false` 를 전부 버린다
 *      — 그래서 모의 해외주식·한투 모의 국내주식은 종전 `ORDER_NO_ORDER_NUMBER`,
 *      즉 「정정·취소는 **미체결 목록**에서 이 주문을 찾아서 해 주세요」 로 떨어졌다.
 *      그 「미체결 목록」 이 위 ⑵ 의 DB `Order` 장부라 **이 경로가 행을 안 남긴다.**
 *   ⑵ 그런데 그 계좌의 번호 없는 접수는 **실제로 일어난다.** 그 런타임은
 *      `HantuBroker`·`KisOverseasBroker` 이고 둘 다 번호를 응답에서 꺼내되 없으면
 *      빈 문자열로 둔다(`hantu_broker.py:386` · `kis_overseas_broker.py:181` —
 *      오늘 다시 셌다). 즉 «KIS 모의투자 서버에는 걸려 있는데 번호만 못 받은» 회다.
 *   ⑶ 그 회에 가리킬 수 있는 칸은 **실재한다** — 앞 조각(`ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²`)이
 *      `orderCheckLedgerText` 에서 이미 그 칸을 가리키게 했다. 한 라우트의 한 응답을
 *      두고 「어디서 보나」(사유 없는 회)와 「번호가 없다」(접수된 회)가 **서로 다른
 *      곳**을 가리키고 있었던 셈이다.
 * ★새 문장을 짓지 않는다★ 그 칸을 말하는 문장은 `kisPaperOrderCheckText` **한 벌**을
 *   그대로 쓴다(머리말의 「모의투자여도 실제 주문이 나갑니다」 · 「체결된 주문은 그
 *   칸에 없습니다」 · 「「계좌 → 체결」 에는 남지 않습니다」 가 전부 그 한 벌에 있다).
 *   앞머리는 PC 와 **글자가 같다**(`orderAcceptedText.ORDER_NO_NUMBER_TEXT`).
 * ★모르는 회는 한 글자도 안 바뀐다(§178)★ 자산군을 못 받은 회 · 증권사를 못 받은
 *   모의 국내주식 · 제품 안 가상엔진(모의 코인 등)은 `isKisPaperAccount` 가 `false`
 *   라 종전 문장 글자 그대로다.
 */
export function kisPaperNoOrderNumberText(assetClass: string | null | undefined): string {
  return `${NO_ORDER_NUMBER_HEAD} ` + kisPaperOrderCheckText(assetClass);
}

/**
 * 번호를 못 받은 회의 앞머리 — 갈래마다 베끼지 않는다.
 *
 * ★PC 와 **글자가 같다**★ `orderAcceptedText.ORDER_NO_NUMBER_TEXT` 그대로다. 두 앱이
 * 같은 사실을 다른 말로 적으면 같은 계좌를 둘로 보는 고객이 어느 쪽이 맞는지 모른다.
 */
export const NO_ORDER_NUMBER_HEAD =
  '주문번호를 받지 못했습니다 — 번호로 정정·취소를 걸 수 없습니다.';

/**
 * 제품 안 가상엔진(`MockBroker` 계열)이 받은 주문 — **걸려 있는 주문이 생기지 않는다.**
 *
 * ★새 사실을 짓지 않았다★ 서버가 그 계좌의 정정 요청에 이미 같은 말로 답한다
 * (`app/adapters/mock_broker.MockBroker.modify_order` — 「모의투자는 접수 즉시
 * 체결/미체결이 확정되어 정정할 주문이 없습니다.」 · `cancel_order` 도 늘 실패다).
 * 여기서는 고객이 **정정을 눌러 보기 전에** 같은 사실을 듣는다.
 * ★PC 와 **글자가 같다**★ `orderAcceptedText.PAPER_ENGINE_SETTLED_TEXT` 그대로다.
 */
export const PAPER_ENGINE_SETTLED_TEXT =
  '모의투자는 접수 즉시 체결/미체결이 확정되어 정정·취소할 주문이 없습니다';

/**
 * 제품 안 가상엔진 중 **`MockBroker` 계열** 계좌인가 — 모의 코인 · 증권사가 `mock` 인
 * 모의 국내주식.
 *
 * ★먼저 세고 적는다 — 백엔드 소스로 셌다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹).
 *   추측 0건.★
 *   `crypto` 의 `PaperCryptoBroker` 는 `MockBroker` 를 상속하고(`mock_broker.py:365`),
 *   `stock` + 증권사 `mock` 은 `MockBroker` 그 자체다. 그 어댑터는 주문을 **접수 즉시
 *   체결/미체결까지 확정**하고(`mock_broker._order` 머리말 — 「어댑터 경로는 즉시
 *   체결/미체결이 확정되는 계약」), 그래서 정정·취소에 **늘 실패로 답한다**
 *   (`modify_order` → 「모의투자는 접수 즉시 체결/미체결이 확정되어 정정할 주문이
 *   없습니다.」 · `cancel_order` → 「이미 체결된 주문은 취소할 수 없습니다.」).
 *   `spot`·`futures` 는 이 갈래가 **아니다** — 그 런타임(`SpotCCXTAdapter` ·
 *   `CCXTAdapter(is_mock=True)`)에는 `modify_order` 가 아예 없고 선물 모의는
 *   `status:"open"` 을 돌려준다. 거기서 「정정·취소할 주문이 없다」고 하면 거짓이다
 *   (PC 가 같은 자리에 적어 둔 사정과 한 벌이다).
 *
 * ★모르면 «아니다» 다(§178)★ 자산군을 못 받은 회 · 증권사를 못 받은 모의 국내주식은
 *   `isPaperEngineAccount` 가 `false` 라 부르는 쪽이 종전 문장 글자 그대로 간다.
 */
export function paperEngineSettledOrder(account?: OrderCheckAccount | null): boolean {
  if (!account) return false;
  if (!isPaperEngineAccount(account)) return false;
  return !isPaperEngineWithoutExecutedTab(account);
}

/**
 * 모의 코인·모의 국내주식(증권사 `mock`) 접수 — **얼마에 몇 주가 체결됐는지**까지 적는다.
 *
 * ★근거(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵃ · 소스로 셌다)★
 *   ⑴ 이 계좌의 접수 알림은 여태 「주문번호: P1A2B3C4」 **한 줄로 끝났다** —
 *      `orderAcceptedWhereText` 의 갈래 셋(KIS 모의 · 모의 현물/선물 · 실계좌) 어디에도
 *      안 걸려 `null` 이 돌아왔다.
 *   ⑵ 그런데 서버는 그 회에 **체결 수량·체결단가를 이미 실어 보낸다.** `MockBroker` 의
 *      `OrderResult` 는 `filled_qty`·`filled_price` 를 채우고
 *      (`mock_broker.py:244~250`), 라우트가 그 둘을 `filled`·`filled_price` 로 적어
 *      보낸다(`broker_mock_result.order_result_filled_qty`·`order_result_fill_price` —
 *      객체 갈래가 바로 이 어댑터다). 즉 **재 놓고 안 말하던 값**이다.
 *   ⑶ 그 차이가 고객에게 닿는다. 모의투자 화면은 「매수 005930 10주 @70,000」 을
 *      **요청한 값**으로 적는데(`mock-trading.tsx`), 이 어댑터는 부분체결을 낸다
 *      (`status: "부분체결"` · `mock_broker.py:238`). 10주를 눌러 3주만 체결된 회와
 *      3주가 다 체결된 회가 고객 눈에 **똑같아 보였다** — 그 뒤의 연습 수익률은
 *      실제로 체결된 적 없는 수량 위에서 읽힌다.
 *
 * ★재지 못한 값은 한 글자도 적지 않는다(§178)★ 수량을 못 쟀으면 «확정된다» 는 사실만
 *   적고, 단가를 못 쟀으면 수량만 적는다 — `0`·`null`·문자열은 전부 «모른다» 다
 *   (`measuredFilledQty`·`measuredFillPrice` 한 벌, PC 와 같은 규칙).
 * ★새 사실을 짓지 않는다★ 뒷문장은 서버가 그 계좌의 정정 요청에 **이미 하고 있는 말**
 *   이고(`MockBroker.modify_order`), 글자는 PC 와 같다(`PAPER_ENGINE_SETTLED_TEXT`).
 * ★«어디서 보나» 를 여기서 말하지 않는다★ 「계좌 → 체결」 은 도는 인스턴스만 훑어
 *   (`routes/account.py:526`) 멎은 계좌에 가리키면 또 빈손으로 보낸다. 이 자리에서
 *   아는 사실은 «접수 즉시 확정됐다» 와 «얼마에 몇 개» 뿐이라 그 둘만 적는다.
 */
export function paperEngineSettledText(
  assetClass: string | null | undefined,
  filled?: number | null,
  fillPrice?: number | null,
): string {
  const qty = measuredFilledQty(filled);
  if (qty === null) return `${PAPER_ENGINE_SETTLED_TEXT}.`;
  const px = measuredFillPrice(fillPrice);
  // ★수량에 단위를 붙인다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵇ · 2026-09-18)★ 여태 「체결
  //   수량 3」 으로 끝나 국내주식 3주와 코인 3개가 같은 글자였다. 표기는 체결
  //   카드와 **같은 한 벌**이고(`fillQtyText`), 자산군을 못 받은 회는 종전처럼
  //   수만 적는다 — 그 회에 「개」 를 지어내지 않는 것이 그 함수의 규약이다.
  const qtyText = fillQtyText(qty, assetClass);
  const measured =
    px === null
      ? `체결 수량 ${qtyText}`
      : `체결 수량 ${qtyText} · 체결단가 ${fillPriceText(assetClass, px)}`;
  return `이 주문은 접수 즉시 체결됐습니다(${measured}). ${PAPER_ENGINE_SETTLED_TEXT}.`;
}

/**
 * ★그 칸이 **답하지 못하는** 연결이 하나 있다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-19). 추측 0건.★
 *   `GET /api/instances/{id}/open-orders` 는 **키 검사보다 먼저** 이 한 줄로 가른다
 *   (`app/api/routes/instances.py:1456`):
 *       `if ac == "stock" and connection_type == "ocx": return _empty("adapter_no_open_orders")`
 *   키움 OCX 브리지는 고객 PC 의 컨트롤이라 미체결 조회 메서드가 **0개**다.
 *   그래서 그 계좌의 「증권사 미체결 주문」 칸은 주문을 한 건도 못 그리고
 *   「이 증권사 연결에는 미체결 조회가 없어 확인하지 못했습니다」 로만 답한다
 *   (`coinOpenOrders.openOrdersReasonNote`).
 *   그런데 주문 결과 문구(`orderCheckLedgerText`·`orderNoOrderNumberText`·
 *   `orderAcceptedWhereText`)는 `asset_class === 'stock'` 이라는 이유만으로 그
 *   칸을 가리켰다 — **접수됐는지 가장 모르는 회**에 고객을 답 없는 칸으로 보내고,
 *   거기서 아무것도 못 보면 「안 나갔구나」로 읽어 한 번 더 낸다(실자금 이중주문).
 *
 * ★서버와 **같은 조건**으로 가른다★ 자산군 `stock` + 연결 `ocx`. 한쪽만 고치면
 *   칸과 문구가 서로 다른 말을 한다.
 * ★모르면 종전 그대로다(§178)★ 연결 방식을 안 받은 회(옛 응답·안 넘긴 화면)는
 *   `false` 라 한 글자도 안 바뀐다. 실계좌(`isMock === false`)만 본다 — 모의 계좌는
 *   애초에 이 칸을 가리키지 않는다(`orderCheckLedgerPointsToPanel`).
 */
export function openOrdersLookupMissing(account?: OrderCheckAccount | null): boolean {
  if (!account) return false;
  if (account.isMock !== false) return false;
  if ((account.assetClass ?? '').trim().toLowerCase() !== 'stock') return false;
  return (account.connectionType ?? '').trim().toLowerCase() === 'ocx';
}

/**
 * ★제품 **안에** 그 주문을 보여 주는 표가 하나 있다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵇ)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-19). 추측 0건.★
 *   ⑴ OCX 인스턴스의 주문은 **고객 PC 의 브리지를 거쳐야만** 나간다
 *      (`UnifiedRegistry`: `ct === 'ocx'` → `KiwoomBridgeBroker` = 「사용자 PC
 *      localhost Bridge」). 즉 폰이 접수 답을 받았다면 **그 PC 는 켜져 있었다.**
 *   ⑵ 같은 브리지를 먹는 PC 앱은 `/executions` 를 폴링해 그 장부를 두 표로 나눠
 *      그린다(`useBridgePortfolio` → `PortfolioPanel` 의 「체결」·「미체결」 탭 ·
 *      `orderListState.ORDER_LIST_TAB_LABEL`). 시장가라 바로 체결된 몫은 「체결」
 *      에, 아직 안 나간 몫만 「미체결」 에 선다 — PC 의 일괄매도 문구
 *      (`bridgeOrderAcceptedText.BRIDGE_MARKET_ORDER_WHERE_TEXT`)와 **같은 사실**이다.
 *
 * ★단정하지 않는 자리를 남긴다(§178)★ 폰은 「PC 앱이 **지금** 떠 있는가」를 모른다.
 *   그래서 「PC 앱에서 확인해 주세요」 가 아니라 「그 PC 의 PC 앱에 뜬다 · 닫아
 *   두었으면 켠 뒤에 보인다」 까지만 적는다. 증권사 앱 안내는 **그대로 남긴다** —
 *   PC 가 꺼져 있어도 갈 수 있는 곳은 그쪽뿐이다.
 */
const BRIDGE_PC_PENDING_TABLE_TAIL =
  '키움 브리지가 도는 그 PC 의 PC 앱에도 뜹니다 — ' +
  '아직 안 나간 몫은 「미체결」 표, 체결된 몫은 「체결」 표입니다' +
  '(PC 앱을 닫아 두었다면 켠 뒤에 보입니다).';

export const BRIDGE_PC_PENDING_TABLE_TEXT = `이 주문은 ${BRIDGE_PC_PENDING_TABLE_TAIL}`;

/**
 * 같은 사실을 «주문 하나» 가 아니라 «이 계좌» 를 두고 말하는 판
 * (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵇ³ · 2026-09-19).
 *
 * ★왜 주어만 다른 두 벌인가★ 주문 결과 알림은 방금 낸 **그 주문 한 건**을 두고
 *   말하지만, 「증권사 미체결 주문」 칸은 주문 하나를 가리키지 않는다 — 그 칸이
 *   답하지 못하는 것은 **이 계좌의 주문 전부**다. 거기에 「이 주문은」 이라고 적으면
 *   고객은 어느 주문을 말하는지 찾게 된다. 사실을 적는 꼬리
 *   (`BRIDGE_PC_PENDING_TABLE_TAIL`)는 **한 벌**이라 둘이 갈라지지 않는다.
 */
export const BRIDGE_PC_PENDING_TABLE_PANEL_TEXT =
  `이 계좌로 낸 주문은 ${BRIDGE_PC_PENDING_TABLE_TAIL}`;

/**
 * 「증권사 미체결 주문」 칸이 «못 물어본» 회에 적는 사유 문장 뒤에 이을 한 절
 * (없으면 `null` — 한 글자도 안 바뀐다).
 *
 * ★근거(2026-09-19 · 소스로 셌다)★ 앞 회차(`6c138488e`)가 고친 것은 **주문 결과
 *   알림** 한 자리다. 고객이 그 알림을 안 읽고 「주문 → 정정/취소」 탭을 직접 열면
 *   이 칸은 종전 그대로 「이 증권사 연결에는 미체결 조회가 없어 확인하지 못했습니다 —
 *   증권사 앱에서 보세요」(`coinOpenOrders.openOrdersReasonNote`)로만 답한다. 그
 *   주문이 **제품 안 PC 앱의 두 표**에 서 있는데 폰이 한마디도 안 하고 고객을
 *   제품 밖(영웅문)으로만 보낸다.
 *
 * ★줄을 새로 세우지 않는다★ 이 절은 그 사유 문장 **끝에** 붙는다. 따로 한 줄을
 *   세우면 같은 칸에 세 줄이 서는데, 그것은 화면 규약이라 이 자리에서 정할 일이
 *   아니다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ²).
 *
 * ★그 사유일 때만 붙인다(§178)★ `adapter_no_open_orders` 는 「브리지에 미체결
 *   조회 메서드가 없다」는 뜻이라 **주문은 그 브리지를 지나갔다.** 키가 없거나
 *   조회가 터진 회(`no_keys`·`error:…`)는 그 주문이 브리지에 닿았는지를 우리가
 *   모르므로 PC 표를 가리키지 않는다.
 * ★계좌 가름은 `openOrdersLookupMissing` 한 벌★ 주문 결과 알림과 **같은 조건**이다
 *   (실계좌 · 국내주식 · `ocx`). 두 벌로 두면 같은 계좌를 놓고 알림과 칸이 다른
 *   말을 한다.
 */
export function bridgePanelPendingTableNote(
  reason: string | null | undefined,
  account?: OrderCheckAccount | null,
): string | null {
  if ((reason ?? '').trim().toLowerCase() !== 'adapter_no_open_orders') return null;
  if (!openOrdersLookupMissing(account)) return null;
  return BRIDGE_PC_PENDING_TABLE_PANEL_TEXT;
}

/**
 * 그 연결의 «어디서 보나» — 칸을 가리키되 **그 칸이 답하지 못한다는 것까지** 한 번에
 * 말한다. ★새 낱말을 짓지 않는다★ 「이 증권사 연결에는 미체결 조회가 없어」 는 그 칸이
 * 스스로 쓰는 말 그대로이고(`openOrdersReasonNote('adapter_no_open_orders')`), 곳 이름은
 * `openOrdersVenueLabel` 한 벌이다.
 *
 * ★끝에 한 절을 더한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵇ · 2026-09-19)★ 여태 이 문장은 고객을
 *   **제품 밖**(영웅문)으로만 보냈다. 같은 브리지가 먹이는 PC 앱에 그 주문이 뜨는데
 *   폰이 한마디도 안 했다 — `BRIDGE_PC_PENDING_TABLE_TEXT` 참고.
 */
export function bridgeOpenOrdersWhereText(assetClass: string | null | undefined): string {
  const venue = openOrdersVenueLabel(assetClass);
  return (
    `이 ${venue} 연결(키움 브리지)에는 미체결 조회가 없어 ` +
    `「주문 → 정정/취소」 탭의 「${openOrdersTitle(assetClass)}」 칸도 이 주문을 보여 주지 못합니다 — ` +
    `${venue} 앱에서 이 주문이 걸려 있는지 확인해 주세요(없다고 안 나간 것은 아닙니다). ` +
    BRIDGE_PC_PENDING_TABLE_TEXT
  );
}

/**
 * 실계좌의 «어디서 보나» 한 조각 — 번호를 **못 받은** 회와 **받은** 회가 같은 칸을
 * 가리킨다. ★문장을 두 벌로 베끼지 않는다★ 베껴 두면 칸 이름을 한 번 고친 날 둘이
 * 조용히 갈라진다(같은 파일이 `orderCheckLedgerPointsToPanel` 을 한 벌로 둔 이유다).
 */
export function realAccountOpenOrdersWhereText(assetClass: string | null | undefined): string {
  return (
    `「주문 → 정정/취소」 탭의 ` +
    `「${openOrdersTitle(assetClass)}」 칸에서 이 주문이 걸려 있는지 확인해 주세요. ` +
    openOrdersReadonlyNote(assetClass)
  );
}

export function orderNoOrderNumberText(account?: OrderCheckAccount | null): string {
  // ★KIS 모의투자를 «모의 한 덩어리» 에서 먼저 뺀다 — `orderCheckLedgerText` 와 같은 순서★
  if (kisPaperOrderCheckPointsToPanel(account)) {
    return kisPaperNoOrderNumberText(account?.assetClass ?? null);
  }
  // ★그 칸이 답하지 못하는 모의(Alpaca) — `orderCheckLedgerText` 와 같은 순서★
  if (paperNoOpenOrdersPanelOrderCheck(account)) {
    return `${NO_ORDER_NUMBER_HEAD} ` + paperNoOpenOrdersPanelText(account?.assetClass ?? null);
  }
  // ★제품 안 가상엔진(MockBroker 계열)도 죽은 장부를 가리키고 있었다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹)★
  //   종전 `ORDER_NO_ORDER_NUMBER` 는 「정정·취소는 **미체결 목록**에서 찾아서 해 주세요」
  //   인데, 그 목록은 DB `Order` 장부라 이 경로가 행을 한 건도 안 남긴다 — 이 계좌에는
  //   **정정·취소할 주문 자체가 없다**(`MockBroker.modify_order`). 사실대로 말한다.
  if (paperEngineSettledOrder(account)) {
    return `${NO_ORDER_NUMBER_HEAD} ` + paperEngineSettledText(
      account?.assetClass ?? null, account?.filled ?? null, account?.filledPrice ?? null,
    );
  }
  if (!orderCheckLedgerPointsToPanel(account)) return ORDER_NO_ORDER_NUMBER;
  // ★`orderCheckLedgerText` 와 **같은 순서**로 가른다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ)★
  if (openOrdersLookupMissing(account)) {
    return `주문번호를 받지 못했습니다 — ` + bridgeOpenOrdersWhereText(account?.assetClass ?? null);
  }
  // ★그 칸이 답하지 «못하는» 증권사는 칸을 안 짚는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵝ¹)★
  //   `orderCheckLedgerText` 와 **같은 자리·같은 표**(`liveOrderHasNoOpenOrdersPanel`)다.
  if (liveOrderHasNoOpenOrdersPanel(account)) {
    return (
      `주문번호를 받지 못했습니다 — ` +
      liveNoOpenOrdersPanelAcceptedText(account?.assetClass ?? null)
    );
  }
  return (
    `주문번호를 받지 못했습니다 — ` + realAccountOpenOrdersWhereText(account?.assetClass ?? null)
  );
}

/**
 * ★번호를 **받은** 접수 회는 여태 «어디서 보나» 를 한 글자도 안 적었다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ¹)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   ⑴ `orderPlaceAlert` 의 접수 갈래는 `order_id` 가 있으면 「주문번호: X」 **한 줄로
 *      끝났다.** 「어디서 보나」(`orderCheckLedgerText`)·「번호가 없다」
 *      (`orderNoOrderNumberText`)는 거절·불명·**번호 없는** 접수에만 붙는다 — 즉
 *      **주문이 제대로 나간 회의 고객만** 그 칸을 못 들었다.
 *   ⑵ 그 회는 흔하다. 모의 현물·선물의 CCXT `create_order` 는 id 가 있는 dict 를
 *      돌려주고(`ccxt_adapter.py:196~`), 실계좌 어댑터들도 응답에서 번호를 꺼낸다.
 *      그래서 testnet 에 붙은 모의 선물 고객은 **성공한 회에만** 「이 계좌는
 *      모의투자여도 testnet 으로 실제 주문이 나갑니다」 를 못 들었다 — 실제로 거래소에
 *      주문이 걸린 회라 가장 들어야 할 회다.
 *   ⑶ PC 는 같은 자리를 이미 적는다(`orderAcceptedText.orderManageNotice` — 접수
 *      토스트가 「… 주문번호 A1 · <어디서 보나>」 로 나간다). 폰만 조용했다.
 *
 * ★새 문장은 0개다★ 세 갈래가 쓰는 말은 전부 같은 파일이 이미 쓰던 한 벌이다 —
 *   KIS 모의는 `kisPaperOrderCheckText`, 모의 현물·선물(testnet)은
 *   `paperEngineNoLedgerText(assetClass, true)`, 실계좌는 번호 없는 접수와 **같은**
 *   `realAccountOpenOrdersWhereText` 다.
 *
 * ★가리킬 곳이 없는 회에는 한 줄도 세우지 않는다(§178 · 폰 Alert 길이)★
 *   · 모의 현물·선물이 testnet 에 **못 붙은**(`sandbox === false`) 회 · 붙었는지
 *     **모르는**(`null`) 회 — 그 문장들은 「접수됐는지 이 앱에서 확인할 곳이
 *     없습니다」·「사유 문장으로 답할 수 있습니다」 다. 번호까지 와서 접수가 확인된
 *     회에 그 말을 붙이면 아는 사실을 모르는 사실로 덮는다.
 *   · 모의 코인(`MOCK_ORDER_CHECK_LEDGER`)·멎은 모의(`MOCK_STOPPED_…`)·모르는 계좌
 *     (`ORDER_CHECK_LEDGER`) — 그 세 문장은 모두 「이 주문이 실제로 **접수됐는지**」 를
 *     묻는 말이라, 번호가 온 회에 붙이면 틀린 말이 된다.
 *   그 회들은 종전 그대로 「주문번호: X」 한 줄이다 — **한 글자도 안 바뀐다.**
 */
export function orderAcceptedWhereText(account?: OrderCheckAccount | null): string | null {
  // ★`orderCheckLedgerText` 와 **같은 순서**로 가른다★ 순서가 갈리면 한 계좌가 두
  //   갈래에서 서로 다른 칸을 가리킨다.
  if (kisPaperOrderCheckPointsToPanel(account)) {
    return kisPaperOrderCheckText(account?.assetClass ?? null);
  }
  if (paperEngineOrderHasNoLedger(account)) {
    // 서버가 **재서 실어 보낸** 회에만 단정한다(`orderResponseSandbox`).
    if (account?.sandbox === true) {
      return paperEngineNoLedgerText(account?.assetClass ?? null, true);
    }
    // ★«이미 체결됐다» 는 모르는 사실이 아니다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ)★
    //   위 머리말이 이 갈래를 `null` 로 둔 이유는 그 문장들이 「접수됐는지 확인할
    //   곳이 없습니다」 라서다 — 번호까지 와서 접수가 확인된 회에 붙이면 아는
    //   사실을 모르는 사실로 덮는다. 체결 수량은 **그 반대**다. 서버가 재서 실어
    //   보낸 수라 아는 사실이 하나 늘고, 인메모리 모의 현물은 번호(`mock-spot-…`)가
    //   늘 오므로 **이 갈래가 그 고객이 실제로 지나는 자리**다.
    const filledQty = measuredFilledQty(account?.filled);
    if (account?.sandbox === false && filledQty !== null) {
      return paperEngineCcxtFilledText(
        account?.assetClass ?? null, filledQty, account?.filledPrice ?? null,
      );
    }
    return null;
  }
  // ★모의 코인·모의 국내주식(증권사 `mock`)은 여태 「주문번호: X」 한 줄로 끝났다★
  //   서버가 체결 수량·단가를 실어 보내는 회라, 그 둘과 «정정·취소할 주문이 없다» 는
  //   사실까지 적는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵃ · `paperEngineSettledText` 머리말).
  if (paperEngineSettledOrder(account)) {
    return paperEngineSettledText(
      account?.assetClass ?? null, account?.filled ?? null, account?.filledPrice ?? null,
    );
  }
  if (orderCheckLedgerPointsToPanel(account)) {
    // ★세 갈래가 **같은 순서**로 가른다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ)★
    if (openOrdersLookupMissing(account)) {
      return bridgeOpenOrdersWhereText(account?.assetClass ?? null);
    }
    // ★그 칸이 답하지 «못하는» 증권사는 칸을 안 짚는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵝ¹)★
    if (liveOrderHasNoOpenOrdersPanel(account)) {
      return liveNoOpenOrdersPanelAcceptedText(account?.assetClass ?? null);
    }
    return realAccountOpenOrdersWhereText(account?.assetClass ?? null);
  }
  return null;
}

export const ORDER_TITLE_ACCEPTED = '주문 접수';
export const ORDER_TITLE_REJECTED = '주문 실패';
export const ORDER_TITLE_UNKNOWN = '주문 결과 확인 필요';
/**
 * ★`ok:true` 인데 **밖으로 나가지 않은** 회(2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽⁸⁾)★
 *
 * 「주문 접수」라고 하면 §178 성공 위장이고, 「주문 실패」라고 하면 받는 쪽이 거절한
 * 것처럼 읽힌다 — 둘 다 아니다. 요청이 **애초에 나가지 않았다.** 그래서 제목도
 * 고객의 말로 그 사실만 적는다. PC 는 이 회를 제목 없는 빨간 줄로 내므로
 * (`orderAcceptedText` 의 `kind:'err'`) 옮길 제목이 없었다.
 */
export const ORDER_TITLE_NOT_SENT = '주문이 나가지 않았습니다';

/**
 * 「계좌를 먼저 선택하세요」 — 고를 계좌가 **있는** 회의 말. 폰이 이미 쓰던 글자다.
 */
export const ORDER_NO_ACTIVE_ACCOUNT_REASON = '계좌를 먼저 선택하세요.';

/**
 * ★확인창을 다 밟았는데 **보낼 계좌가 없어진** 회(2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹³⁾)★
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★ `app/order.tsx` 의 `submitOrder`
 *   마지막 문은 이랬다 :: `Alert.alert('인스턴스 없음', '계좌를 먼저 선택하세요.')`.
 *   여기까지 오는 회는 [매수]/[매도] 를 누르고 **확인창까지 [확인] 을 누른 뒤**다
 *   (`openConfirm` → `setShowConfirm(true)` → `submitOrder`). 버튼 자체는
 *   `canSubmit`(= `orderBlockReason === null`)이 막으므로, 이 문이 서는 회는 그
 *   **확인창이 열려 있는 동안** 계좌가 사라진 회다 — 계좌 목록은 폴링이고
 *   (`useInstances`) 그 사이 계좌가 지워지거나 활성이 바뀌면 `activeInstance` 가
 *   `null` 이 된다. 돈이 걸린 자리에서 나는 회다.
 *
 * 그 한 줄에 문제가 둘이었다 ::
 *   ⑴ **주문이 나갔는지 한 글자도 안 말했다.** 고객이 방금 밟은 것은 매수 확인창이다.
 *      「인스턴스 없음」 만 읽고 창이 닫히면 접수됐는지 아닌지 알 방법이 없다 —
 *      그대로 한 번 더 누르면 이중주문이다(§178: 나가지 않았으면 먼저 그것을 말한다).
 *   ⑵ **「인스턴스」는 고객의 말이 아니고, 「선택하세요」는 고를 것이 있을 때의 말이다.**
 *      계좌가 0개가 된 회에는 고를 것이 없는데 고르라고 했고, 어디로 가라는 말도
 *      0곳이었다. 같은 앱이 누르기 «전» 에는 이미 자리를 짚고 있었다
 *      (`orderBlockReason` → `ORDER_NO_ACCOUNT_REASON`).
 *
 * ★새 어휘를 0줄 지었다★ 제목은 위 `ORDER_TITLE_NOT_SENT`(폰이 이미 「밖으로 안 나간
 *   회」에 쓰는 제목), 본문은 `ORDER_NO_ACCOUNT_REASON`(누르기 전 자리가 쓰는 그 문장)
 *   과 `ORDER_NO_ACTIVE_ACCOUNT_REASON`(종전 글자 그대로)이다.
 *
 * @param hasAnyAccount 계좌가 **한 개라도** 남아 있는가(`instances.length > 0`).
 *                      남아 있으면 고를 것이 있으므로 「고르라」, 0개면 「만들러 가라」다.
 */
export function orderNotSentNoAccountAlert(hasAnyAccount: boolean): {
  title: string;
  body: string;
} {
  return {
    title: ORDER_TITLE_NOT_SENT,
    body: hasAnyAccount ? ORDER_NO_ACTIVE_ACCOUNT_REASON : ORDER_NO_ACCOUNT_REASON,
  };
}

/** 이 표식이 있으면 어댑터가 밖으로 **안 보내고** 흉내만 낸 회다. */
export const MOCK_FALLBACK_MARKER = '[mock]';

/**
 * ⓐ **밖으로 나가지 않은 회인가**(2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽⁸⁾).
 *
 * ★지어낸 문제가 아니다 — 백엔드 소스로 셌다. 추측 0건.★
 *   `alpaca_broker._place`(`alpha-backend/app/adapters/alpaca_broker.py:160~166`)는
 *   API 키가 없으면(또는 `httpx` 가 없으면) 밖으로 POST 를 **하지 않고**
 *   `OrderResult(success=True, order_no="mock-buy-AAPL", message="[mock] buy AAPL 10@mkt")`
 *   을 돌려준다. 라우트(`instances.py:1164`)는 그 `success` 를 그대로 `ok:true` 로,
 *   `message` 를 **원문 그대로** 실어 보낸다(`_live_crypto_order_message` 는 실계좌
 *   코인의 꼬리만 갈아 끼우므로 이 문장은 한 글자도 안 바뀐다). 즉 **HTTP 200 ·
 *   `ok:true` · `order_id:"mock-…"`** 이 앱까지 온다.
 *
 * ★폰이 하던 말 — 「주문 접수」였다(§178 성공 위장)★ `orderPlaceAlert` 의 접수
 *   갈래는 `reason` 을 그대로 한 줄 적고 `주문번호: mock-buy-AAPL` 을 붙였다.
 *   그 회가 흉내였다는 단서는 `message` 의 `[mock]` 한 자리뿐인데 **읽는 곳이
 *   0곳**이었다 — 고객은 증권사에 닿지도 않은 주문의 체결을 기다렸고, 이어서
 *   `runAfterOrderRefresh('accepted')` 가 「주문 접수 뒤 매수가능 금액을 다시
 *   쟀습니다」까지 화면에 남겼다.
 *
 * ★PC·백엔드는 이미 이 표식을 본다★ 데스크톱
 *   `orderAcceptedText.isOrderMockFallbackMessage`(2026-09-07) 와 백엔드
 *   `broker_mock_result.is_mock_fallback_message`(같은 날 · 텔레그램을 막았다) 가
 *   **같은 규칙**(대소문자 무시·부분 일치)이다. 세 쪽이 같은 회를 다르게 부르면 안 된다.
 *
 * ★서버가 준 문장에서만 찾는다★ — 우리가 모드를 넘겨짚지 않는다.
 */
export function isOrderMockFallbackMessage(message?: string | null): boolean {
  if (typeof message !== 'string') return false;
  return message.trim().toLowerCase().includes(MOCK_FALLBACK_MARKER);
}

/**
 * 나가지 않은 회에 무엇을 말하는가.
 *
 * ★문장은 PC 원문에서 옮겼다 — 새 어휘 0줄★
 *   (`orderAcceptedText.orderAcceptedText` 의 ⓐ 갈래). 같은 주문을 두 앱으로 본
 *   고객이 다른 글자를 읽지 않게 한다.
 * ★«어디» 는 자산군이 가른다★ 코인 고객에게 「증권사」라고 하지 않는다 — 판정은
 *   화면이 이미 쓰는 한 벌(`openOrdersVenueLabel`)이다. 자산군을 못 받은 회는 그
 *   함수의 규약대로 「거래소」다.
 * ★방향(매수·매도)은 여기서 짓지 않는다★ PC 는 그 라벨을 인자로 받지만 이 자리에
 *   오는 값은 응답 본문뿐이다. 화면이 넘긴 머리줄(`prefix`)에 이미 방향이 있고,
 *   없으면 없는 것을 지어내지 않는다.
 */
export function orderNotSentText(assetClass: string | null | undefined): string {
  const venue = openOrdersVenueLabel(assetClass);
  return (
    `주문이 ${venue}로 나가지 않았습니다 — 연동 키가 없어 프로그램 안에서 ` +
    `흉내만 낸 결과입니다. 실제 주문이 아니니 ${venue} 체결내역에는 아무것도 남지 않습니다`
  );
}

export interface OrderPlaceAlert {
  outcome: OrderOutcome;
  title: string;
  body: string;
}

/** 문자열이 될 수 있는 값만 문자열로. 그 밖에는 「없다」로 본다. */
function textOf(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

/**
 * 응답 본문 → 접수/거절/불명.
 *
 * ★`ok` 가 `true` 여야만 접수다★ 없거나 다른 값이면 `unknown` 이다.
 * 모의투자 화면이 쓰던 `ok !== false` 는 **없는 것을 성공으로** 읽었다.
 */
export function orderPlaceOutcome(data: unknown): OrderOutcome {
  const body = (data ?? null) as { ok?: unknown } | null;
  if (!body || typeof body !== 'object') return 'unknown';
  if (body.ok === true) return 'accepted';
  if (body.ok === false) return 'rejected';
  return 'unknown';
}

/**
 * 응답 본문 → 고객에게 띄울 제목·본문.
 *
 * @param prefix 화면이 먼저 적고 싶은 한 줄(모의투자의 「매수 005930 10주 @70,000」).
 *               없으면 안 붙인다.
 */
/**
 * 응답 본문의 `sandbox` 한 값 → «testnet 에 붙었는가»(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ).
 *
 * ★불리언이 아닌 것은 전부 «모른다» 다(§178)★ 옛 백엔드는 이 키를 아예 안 보내고,
 * 그 속성이 없는 어댑터(KIS·업비트·MockBroker)는 `null` 을 보낸다. 둘 다 `null` 로
 * 읽어야 문장이 종전 그대로 선다 — `Boolean(...)` 으로 뭉개면 **재 본 적도 없이**
 * 「거래소에 닿지 못했습니다」 를 단정하게 된다.
 */
export function orderResponseSandbox(data: unknown): boolean | null {
  const body = (data ?? null) as { sandbox?: unknown } | null;
  if (!body || typeof body !== 'object') return null;
  return typeof body.sandbox === 'boolean' ? body.sandbox : null;
}

/**
 * 응답 본문의 `filled` 한 값 → «벌써 체결된 수량»(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ).
 *
 * ★수로 읽히지 않는 것은 전부 «모른다» 다(§178)★ 옛 백엔드는 이 키를 아예 안
 * 보내고, `filled` 를 안 내는 어댑터(모의 선물·KIS·업비트·MockBroker)는 `null` 을
 * 보낸다. 0 도 «모른다» 로 읽는다 — 0 을 「체결 0」 으로 단정할 근거가 없다.
 */
export function orderResponseFilled(data: unknown): number | null {
  const body = (data ?? null) as { filled?: unknown } | null;
  if (!body || typeof body !== 'object') return null;
  return measuredFilledQty(body.filled);
}

/**
 * 응답 본문의 `filled_price` 한 값 → «얼마에 체결됐는가»(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²ᵃ¹).
 *
 * ★수로 읽히지 않는 것은 전부 «모른다» 다(§178)★ 옛 백엔드는 이 키를 아예 안 보내고,
 * 단가를 못 재는 어댑터는 `null` 을 보낸다. 0 도 «모른다» 로 읽는다 — 「0 에 체결」 은
 * 잰 값이 아니다. 키 이름은 서버가 싣는 그대로(`filled_price`)이고 여기서 고치지 않는다.
 */
export function orderResponseFilledPrice(data: unknown): number | null {
  const body = (data ?? null) as { filled_price?: unknown } | null;
  if (!body || typeof body !== 'object') return null;
  return measuredFillPrice(body.filled_price);
}

export function orderPlaceAlert(
  data: unknown,
  prefix?: string,
  /** 주문을 낸 계좌. 없으면 확인 문구는 종전 그대로다(모의투자 화면이 그렇다). */
  accountArg?: OrderCheckAccount | null,
): OrderPlaceAlert {
  // ★화면이 배선을 새로 낼 일이 아니다★ 이 값은 **방금 온 이 응답** 안에 있다 —
  //   주문 뒤 한 번 더 묻는 배선(저사양 기기 폴링 규약에 걸린다)을 내지 않고,
  //   서버가 실어 보낸 값을 계좌에 얹어 «어디서 보나» 한 벌에 그대로 넘긴다.
  //   화면이 직접 넘긴 값이 있으면 그것을 이긴다 — 재서 보낸 쪽이 응답이다.
  const responseSandbox = orderResponseSandbox(data);
  const responseFilled = orderResponseFilled(data);
  const responseFillPrice = orderResponseFilledPrice(data);
  const account: OrderCheckAccount | null | undefined = !accountArg
    ? accountArg
    : responseSandbox === null && responseFilled === null && responseFillPrice === null
      ? accountArg
      : {
          ...accountArg,
          ...(responseSandbox !== null ? { sandbox: responseSandbox } : {}),
          ...(responseFilled !== null ? { filled: responseFilled } : {}),
          ...(responseFillPrice !== null ? { filledPrice: responseFillPrice } : {}),
        };
  const outcome = orderPlaceOutcome(data);
  const body = (data ?? null) as { message?: unknown; order_id?: unknown } | null;
  const reason = body && typeof body === 'object' ? textOf(body.message) : '';
  const orderNo = body && typeof body === 'object' ? textOf(body.order_id) : '';

  const lines: string[] = [];
  const head = textOf(prefix);
  if (head) lines.push(head);

  if (outcome === 'accepted') {
    // ★접수라고 부르지 않는다 — 밖으로 나가지 않은 회다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽⁸⁾)★
    //   번호(`mock-buy-AAPL`)도 쓸모가 없으니 안 적는다 — 그 번호로는 정정·취소를
    //   걸 곳이 없고, 적으면 「어딘가에 걸려 있다」는 말이 된다. 서버 원문(`[mock] …`)
    //   도 싣지 않는다(영문 내부 표식이라 고객이 읽을 말이 아니다 — 로그에는 남는다).
    //   `outcome` 도 `accepted` 로 두지 않는다 — 그러면 화면이 「주문 접수 뒤 다시
    //   쟀습니다」를 남겨 나간 주문이 있다고 말하게 된다(`afterOrderRefresh`).
    if (isOrderMockFallbackMessage(reason)) {
      lines.push(orderNotSentText(account?.assetClass ?? null));
      return { outcome: 'not_sent', title: ORDER_TITLE_NOT_SENT, body: lines.join('\n') };
    }
    // 서버가 할 말이 있으면 그것부터. 없으면 굳이 문장을 짓지 않는다.
    if (reason) lines.push(reason);
    // ★번호와 사유를 `||` 로 고르지 않는다★ 둘 다 고객에게 필요한 값이다.
    // ★번호가 없는 회는 «어디서 보나» 가 계좌마다 다르다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ 와 같은 뿌리)★
    if (orderNo) {
      lines.push(`주문번호: ${orderNo}`);
      // ★번호를 받은 회에도 «어디서 보나» 를 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ¹)★
      //   가리킬 곳이 없는 계좌에는 `null` 이 와 종전 그대로 한 줄로 끝난다.
      const where = orderAcceptedWhereText(account);
      if (where) lines.push(where);
    } else {
      lines.push(orderNoOrderNumberText(account));
    }
    return { outcome, title: ORDER_TITLE_ACCEPTED, body: lines.join('\n') };
  }

  if (outcome === 'rejected') {
    lines.push(reason || ORDER_REJECT_NO_REASON);
    if (orderNo) lines.push(`주문번호: ${orderNo}`);
    // ★서버가 «모른다» 고 적어 보낸 회는 거절이 아니다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ · §178)★
    //   `ok:false` 는 「우리가 성공을 못 봤다」는 뜻이지 「나간 주문이 없다」는 뜻이
    //   아니다 — 어댑터가 타임아웃·5xx 를 삼킨 회가 그대로 이 자리로 온다
    //   (`orderReasonSaysUnknown` 머리말의 실측). 그 회에 제목을 「주문 실패」로
    //   세우면 본문과 정반대를 말하게 되고, 고객은 이미 걸렸을 수 있는 주문을
    //   한 번 더 낸다. 제목·`outcome` 을 «모름» 으로 돌리는 것이 이 자리에서
    //   아는 사실 전부다.
    const unknown = orderReasonSaysUnknown(reason);
    // 사유를 받은 회에는 확인을 권하지 않는다 — 답은 이미 위에 있다.
    // 다만 그 사유가 «모른다» 면 답이 위에 없다 — 어디서 보는지를 말해야 한다.
    if (!reason || unknown) lines.push(orderCheckLedgerText(account));
    return {
      outcome: unknown ? 'unknown' : outcome,
      title: unknown ? ORDER_TITLE_UNKNOWN : ORDER_TITLE_REJECTED,
      body: lines.join('\n'),
    };
  }

  lines.push(ORDER_OUTCOME_UNKNOWN);
  if (reason) lines.push(reason);
  if (orderNo) lines.push(`주문번호: ${orderNo}`);
  lines.push(orderCheckLedgerText(account));
  return { outcome, title: ORDER_TITLE_UNKNOWN, body: lines.join('\n') };
}
