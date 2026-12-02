/**
 * orderSendReach — 확인창이 「이 주문이 **나가기는 하는가**」를 말할 한 줄 (순수)
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ‴). 추측 0건, 소스로 셌다★
 * PC 는 같은 병을 이미 닫았다(`58698b7cf` — 브리지에 못 닿는 동안 확인창이 계좌만
 * 말하고 「이 주문이 아예 안 나갈 수 있다」는 한 마디도 안 하던 것). 폰은 브리지가
 * 아니라 **백엔드로** 주문을 내므로 그 병이 있는지부터 세었다:
 *   · 폰 주문 전송은 `api.placeInstanceOrder`(`app/order.tsx:591`) →
 *     `POST /api/instances/{id}/order`. 매수 탭이 미리 두드리는
 *     `api.getInstanceStockBalance`(`:191`)·매도 탭의 `api.getHoldings`(`:151`)와
 *     **같은 `ApiClient`·같은 `API_BASE`** 다(`src/api/client.ts`).
 *     즉 그 조회를 실패하게 만든 사정이 주문 요청에도 그대로 걸린다.
 *   · 그런데 확인창(`src/ui/OrderConfirmModal.tsx`)이 적는 것은 계좌·종목·구분·
 *     수량·가격·금액뿐이다 — **요청이 서버까지 가기는 하는지**를 말하는 자리가
 *     확인창에도, 그 아래 고지 문구에도 **0곳**이었다.
 *   · 고객은 확인창을 「계좌·수량이 맞나」만 보는 자리로 읽는데, 실제로는
 *     [매수 주문 실행] 을 눌러도 아무 일이 일어나지 않을 수 있는 회다.
 *
 * ★서버가 **거절한** 것과 **못 닿은** 것을 섞지 않는다(§178)★
 * 조회가 실패했다고 다 이 말을 하지 않는다. `API Error: 400 — …` 처럼 서버가 답을
 * 준 회는 **서버가 살아 있다**는 뜻이라, 그 조회가 실패했다고 주문이 안 나간다고
 * 말하면 거짓이다(잔고 조회만 막히고 주문은 멀쩡히 나가는 계좌가 있다).
 * 여기서 말하는 갈래는 둘뿐이다 —
 *   ⓐ 요청이 서버까지 **가지도 못했다**(`Network request failed` 계열).
 *      판정은 `apiErrorText.isNetworkFailMessage` **한 벌**을 그대로 쓴다.
 *   ⓑ 서버가 **응답하지 않았다**(`timedFetch` 가 110초를 기다린 뒤 짓는 말,
 *      `src/api/client.ts:108`). 요청이 닿았는지조차 모르는 회다.
 *
 * ★단언하지 않는다★ 근거는 **마지막 조회 회**다. 그 사이 통신이 돌아왔을 수 있으므로
 * 「나가지 않습니다」가 아니라 「나가지 않을 수 있습니다」다. **주문을 막지도 않는다** —
 * 막는 것은 이 파일의 일이 아니고(여기는 «문구» 만 만든다), 실제로 붙어 있는 회에
 * 고객의 주문을 못 내게 하면 그것이 더 큰 손해다.
 *
 * ★다시 누르라고 하지 않는다★ ⓑ 는 주문이 접수됐는지조차 모르는 갈래다
 * (`app/order.tsx` 의 catch 도 같은 말을 한다 — 「접수됐는지조차 모른다」).
 * 그래서 뒤 토막은 체결·미체결을 먼저 보라고 하고, 다시 넣으면 이중 주문이 될 수
 * 있다는 것을 같이 적는다.
 */

import { isNetworkFailMessage } from './apiErrorText';

/**
 * 이 확인창이 «무엇을» 내보내려는 회인가.
 *
 * ★왜 갈래가 있나 — 2026-09-07 실측(BACKLOG ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁶). 추측 0건, 소스로 셌다★
 * 정정/취소 탭도 **같은 `ApiClient`·같은 `API_BASE`** 다 —
 * 표를 받는 `api.getPending()`(`app/order.tsx:126`)와 보내는
 * `api.modifyOrder`/`api.cancelOrder`(`src/api/client.ts:323,329`)가 한 클라이언트다.
 * 그리고 `cancelDecision`/`modifyDecision` 은 **표 조회가 실패한 회에도 `ready`** 를
 * 준다(`cancelPendingOrder.ts:95` — 재 보지 않은 것을 근거로 막지 않는다는 판단).
 * 즉 「서버에 못 닿는 동안 [취소하기] 를 누르는」 회가 실제로 열려 있다.
 *
 * ★그런데 뒤 토막은 주문과 «같은 말이면 거짓» 이다★ 못 닿았을 때 고객이 겪는 일이
 * 갈래마다 다르다 —
 *   · 주문: 접수됐는지 몰라 다시 넣으면 **이중 주문**이 된다.
 *   · 정정: 안 나갔으면 원래 주문이 **원래 가격·수량 그대로 살아 있다.**
 *   · 취소: 안 나갔으면 주문이 **그대로 살아 있어 체결된다.** ← 가장 위험하다.
 *     여기에 「이중 주문이 될 수 있습니다」라고 적으면 정반대의 거짓말이다.
 * 그래서 앞 토막(같은 서버로 나간다는 사실)은 한 벌로 두고, 뒤 토막만 갈래별로 짓는다.
 */
export type OrderSendKind = 'order' | 'modify' | 'cancel';

/** 「무엇이」 같은 서버로 나가는가. */
const SUBJECT: Record<OrderSendKind, string> = {
  order: '주문도',
  modify: '정정 요청도',
  cancel: '취소 요청도',
};

/** 「지금 누르면」 을 갈래의 말로. */
const PRESS: Record<OrderSendKind, string> = {
  order: '주문하면',
  modify: '정정해도',
  cancel: '취소해도',
};

/** 요청이 서버까지 가지도 못한 회. */
function unreachedNote(kind: OrderSendKind): string {
  return `⚠ ${SUBJECT[kind]} 같은 서버로 나갑니다 — 마지막 조회가 서버에 닿지 못했으니, 지금 ${PRESS[kind]} 나가지 않을 수 있습니다.`;
}

/** 서버가 응답하지 않은 회 — 닿았는지조차 모른다. */
function timeoutNote(kind: OrderSendKind): string {
  return `⚠ ${SUBJECT[kind]} 같은 서버로 나갑니다 — 마지막 조회에 서버가 응답하지 않았으니, 지금 ${PRESS[kind]} 나가지 않을 수 있습니다.`;
}

/**
 * 갈래마다 «그 다음에 무엇을 보라» 가 다르다. 두 갈래(못 닿음·무응답)는 공통이다 —
 * 같은 사정에 두 말이 생기면 둘 중 하나가 곧 거짓이 된다.
 *
 * ★셋 다 「다시 시도」라고 하지 않는다★ 접수됐는지 모르는 회라, 다시 누르라는 말이
 * 가장 위험하다. 대신 **무엇을 다시 봐야 하는지**를 적는다.
 */
const ACTION: Record<OrderSendKind, string> = {
  order:
    '실행한 뒤 결과 안내와 체결·미체결 내역을 꼭 확인해 주세요 — 같은 주문을 다시 넣으면 이중 주문이 될 수 있습니다.',
  modify:
    '실행한 뒤 [다시 조회] 로 미체결 목록을 받아 실제로 바뀌었는지 확인해 주세요 — 정정이 나가지 않았으면 원래 주문이 원래 가격·수량 그대로 살아 있습니다.',
  cancel:
    '실행한 뒤 [다시 조회] 로 미체결 목록을 받아 실제로 사라졌는지 확인해 주세요 — 취소가 나가지 않았으면 주문은 그대로 살아 있어 체결될 수 있습니다.',
};

/** 요청이 서버까지 가지도 못한 회(주문 갈래). */
export const ORDER_SEND_UNREACHED_NOTE = unreachedNote('order');

/** 서버가 응답하지 않은 회 — 닿았는지조차 모른다(주문 갈래). */
export const ORDER_SEND_TIMEOUT_NOTE = timeoutNote('order');

/** 주문 갈래가 그 다음에 볼 것. */
export const ORDER_SEND_UNREACHED_ACTION = ACTION.order;

/**
 * `timedFetch` 가 지은 타임아웃 문장인가.
 *
 * ★앞머리만 본다★ 괄호 안 초는 상수(`API_TIMEOUT_MS`+`COLD_START_TIMEOUT_MS`)로
 * 계산돼 값이 바뀔 수 있다. 숫자까지 못박으면 상수를 조정한 날 이 줄이 조용히
 * 사라진다.
 *
 * ★규칙을 두 벌로 두지 않으려고 내보낸다★ 주문 **결과** 알림
 * (`orderResultWarning.ts`)도 같은 갈래를 가려야 한다 — 정규식을 베껴 두면
 * 한쪽만 고쳐진 채 갈라진다. 판정은 여기 하나뿐이다.
 *
 * ★꼴이 **둘** 이다 — 하나만 보면 POST 갈래가 통째로 새어 나간다(2026-09-20)★
 * `timedFetch`(`src/api/client.ts`)가 짓는 타임아웃 문장은 두 가지다:
 *   ⓐ `서버가 응답하지 않습니다 (110초 대기) …` — **재전송해도 되는** 요청
 *      (GET/HEAD·로그인 계열)이 콜드스타트 재시도까지 실패한 회(`:150`).
 *   ⓑ `서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 …`
 *      — `isResendSafe` 가 **아니라고** 한 요청(주문 POST·되돌리기 POST 등)을
 *      다시 보내지 않고 끝내는 회(`requestResend.noResendTimeoutText`).
 * 여태 이 자는 ⓐ 만 봤다. 그런데 ⓑ 로 끝나는 요청은 **ⓐ 를 구조적으로 낼 수
 * 없다**(재전송 자체를 안 하므로 콜드스타트 갈래에 닿지 않는다). 즉 POST 를
 * 부르는 쪽에서는 이 자가 **한 번도 참이 되지 못했다** — 모의투자 되돌리기
 * (`mockResetThrown` ⑵)가 그 자리다. 둘 다 뜻은 하나다: **서버가 받았는지 모른다.**
 *
 * ★그래도 앞머리에 못 박는다★ `includes('응답하지 않았습니다')` 로 넓히면 백엔드가
 * 사유로 준 말(`거래소가 제한 시간 안에 응답하지 않았습니다` —
 * `app/api/routes/crypto.py:599`)까지 「서버가 무응답」으로 삼킨다. 그 회는 서버가
 * **답을 준** 회라 «모름» 이 아니다(§178). 그래서 우리 클라이언트가 짓는 두 꼴만
 * 문장 머리에서 가른다.
 */
const NO_RESEND_TIMEOUT = /^서버가 \d+(?:\.\d+)?초 안에 응답하지 않았습니다/;

export function isServerNoAnswerMessage(msg: string): boolean {
  const t = msg.trim();
  return t.startsWith('서버가 응답하지 않습니다') || NO_RESEND_TIMEOUT.test(t);
}

/** 던져진 값에서 사람이 읽을 문자열만 꺼낸다. 없으면 빈 문자열 — 지어내지 않는다. */
function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return '';
}

/**
 * 확인창에 붙일 한 줄. 서버에 닿아 있었으면 `null`(= 종전 그대로 아무 말도 안 한다).
 *
 * @param err  이 탭이 **마지막으로** 두드린 조회의 실패(성공했으면 `null`).
 * @param kind 무엇을 내보내려는 회인가. 기본은 주문 — 종전 부르는 곳은 그대로다.
 */
export function orderSendReachWarning(
  err: unknown,
  kind: OrderSendKind = 'order',
): string | null {
  const msg = messageOf(err);
  if (!msg) return null;

  const head = isNetworkFailMessage(msg)
    ? unreachedNote(kind)
    : isServerNoAnswerMessage(msg)
      ? timeoutNote(kind)
      : null;
  if (head === null) return null;

  return `${head} ${ACTION[kind]}`;
}

/**
 * 확인창 본문 + (있으면) 그 한 줄. 붙이는 규칙을 부르는 곳마다 짓지 않는다 —
 * 정정/취소는 `Alert.alert` 라 «본문 문자열 하나» 만 줄 수 있어, 둘을 잇는 자리가
 * 화면 코드에 흩어지면 한쪽만 고쳐지는 날이 온다.
 *
 * ★뒤에 붙인다★ 무엇을 취소/정정하는지가 먼저다 — 경고를 위에 올리면 정작 확인할
 * 주문번호·수량이 밀린다. 서버에 닿아 있었으면 **본문 그대로**(0글자 변화)다.
 */
export function confirmWithSendReach(
  confirm: string,
  err: unknown,
  kind: OrderSendKind,
): string {
  const warning = orderSendReachWarning(err, kind);
  return warning === null ? confirm : `${confirm}\n\n${warning}`;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 「보낸 **뒤**」 — 던져진 예외가 «실패» 인가 «접수됐는지 모름» 인가
 * (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵐᶜ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 위의 것들은 전부 **누르기 전**에 붙는 한
 * 줄이다. 그런데 정작 보낸 뒤에 던져진 회를 받는 자리
 * (`app/order.tsx` 의 `catch`)는 갈래를 하나도 안 가르고 이렇게 말했다 ::
 *     `Alert.alert('주문 취소 실패', cancelFailText(e))`
 *     `Alert.alert('주문 정정 실패', modifyFailText(e))`
 * `cancelFailText`/`modifyFailText` 는 `apiErrorText` 한 벌로 사유만 꺼내므로,
 * 서버가 **응답하지 않은** 회(`서버가 110초 안에 응답하지 않았습니다`)와 요청이
 * 서버까지 **가지도 못한** 회(`Network request failed`)에도 제목이 「실패」로 못
 * 박히고 본문이 그 원문 한 줄뿐이었다.
 *
 * ★그 둘은 실패가 아니다★ 취소·정정은 서버에 닿아 처리된 뒤 응답만 못 돌아올 수
 * 있다. 그때 화면이 「취소 실패」라고 말하면 고객이 읽는 것은 **정반대**다 —
 *   · 취소: 이미 취소됐는데 「살아 있다」로 읽고 반대매매를 낸다.
 *   · 정정: 이미 정정됐는데 다시 정정해 **두 번 정정**이 된다.
 * PC 는 같은 병을 이미 닫아 뒀다(`alpha-desktop/src/lib/manualOrderFailText.ts` 의
 * ⓓ·ⓕ 갈래 — 「취소가 접수됐는지 알 수 없습니다」). 폰만 안 갈랐다.
 *
 * ★새 판정을 짓지 않는다★ 가르는 자는 위에서 이미 쓰는 그 둘이다
 * (`isNetworkFailMessage` · `isServerNoAnswerMessage`). 서버가 **답을 준** 회
 * (`API Error: 400 — …`)는 종전 그대로 «실패» 다.
 *
 * ★주문 갈래는 여기 없다★ 주문(`order`)의 「보낸 뒤 모름」은 이미 한 벌이 맡는다
 * (`orderResultWarning.orderThrownText` · 2026-09-18). 두 벌로 두지 않는다.
 * ────────────────────────────────────────────────────────────────────────── */

/** 「보낸 뒤 모름」을 가리는 갈래. 주문은 제 한 벌이 따로 있어 여기 없다. */
export type OrderSentKind = 'modify' | 'cancel';

/** 요청이 서버까지 가지도 못한 회. */
const SENT_UNREACHED: Record<OrderSentKind, string> = {
  modify: '정정 요청을 보내다 서버에 닿지 못했습니다',
  cancel: '취소 요청을 보내다 서버에 닿지 못했습니다',
};

/** 보냈는데 서버가 응답하지 않은 회 — 닿았는지조차 모른다. */
const SENT_NO_ANSWER: Record<OrderSentKind, string> = {
  modify: '정정 요청을 보냈는데 서버가 응답하지 않았습니다',
  cancel: '취소 요청을 보냈는데 서버가 응답하지 않았습니다',
};

/**
 * ★PC 와 같은 낱말이다★ `manualOrderFailText.unknownOutcomeText` 가 쓰는
 * 「취소가 접수됐는지 알 수 없습니다」·「정정이 접수됐는지 알 수 없습니다」 그대로다.
 */
const SENT_UNKNOWN_WHAT: Record<OrderSentKind, string> = {
  modify: '정정이 접수됐는지 알 수 없습니다.',
  cancel: '취소가 접수됐는지 알 수 없습니다.',
};

/**
 * 그 다음에 무엇을 볼 것인가.
 *
 * ★다시 누르라고 하지 않는다★ 접수됐을 수 있는 회다 — 위 `ACTION` 과 같은 규칙이다.
 * 뒤 토막(「취소가 나가지 않았으면 …」)은 그 `ACTION` 의 글자를 그대로 쓴다.
 * ★있는 손잡이만 가리킨다★ [다시 조회] 는 이 탭에 실재하는 버튼이다
 * (`app/order.tsx` 의 미체결 표 위 — `CANCEL_NOT_IN_LIST` 도 같은 이름을 부른다).
 */
const SENT_UNKNOWN_ACTION: Record<OrderSentKind, string> = {
  modify:
    '[다시 조회] 로 미체결 목록을 받아 주문가·수량이 실제로 바뀌었는지 먼저 확인해 주세요 — 정정이 나가지 않았으면 원래 주문이 원래 가격·수량 그대로 살아 있습니다.',
  cancel:
    '[다시 조회] 로 미체결 목록을 받아 그 주문이 실제로 사라졌는지 먼저 확인해 주세요 — 취소가 나가지 않았으면 주문은 그대로 살아 있어 체결될 수 있습니다.',
};

/**
 * 「실패」라고 못 박지 않는 회의 알림 제목.
 * ★새 어휘가 아니다★ 폰이 이미 쓰는 꼴이다(`orderResultWarning.MOCK_ORDER_TITLE_UNKNOWN`
 * = 「모의주문 결과 확인 필요」).
 */
export const ORDER_SENT_UNKNOWN_TITLE: Record<OrderSentKind, string> = {
  modify: '주문 정정 결과 확인 필요',
  cancel: '주문 취소 결과 확인 필요',
};

/**
 * 보낸 뒤 던져진 것이 «접수됐는지 모름» 이면 그 문장, 아니면 `null`(= 종전 그대로 실패).
 *
 * @param err  요청이 던진 것.
 * @param kind 무엇을 보낸 회인가.
 */
export function orderSentUnknownText(err: unknown, kind: OrderSentKind): string | null {
  const msg = messageOf(err);
  if (!msg) return null;

  const head = isNetworkFailMessage(msg)
    ? SENT_UNREACHED[kind]
    : isServerNoAnswerMessage(msg)
      ? SENT_NO_ANSWER[kind]
      : null;
  if (head === null) return null;

  return `${head} — ${SENT_UNKNOWN_WHAT[kind]} ${SENT_UNKNOWN_ACTION[kind]}`;
}
