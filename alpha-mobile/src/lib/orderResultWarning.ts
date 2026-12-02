/**
 * orderResultWarning — 주문 결과 알림에서 **「다시 내기 전에 확인하라」를 따로 떼어 내는** 판정 (순수 · 폰)
 *
 * ★왜 있나 — 2026-09-09 실측(BACKLOG 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴)★ 추측 0건, 소스로 셌다.
 *
 * PC 는 같은 자리를 이미 갈라서 그린다(`alpha-desktop/src/lib/orderResultWarning.ts`,
 * 조각 …ᶜ⁵ᵉ″). 폰은 **그대로였다** — 같은 백엔드 문장을 받는데 가름이 없다:
 *
 *   · 백엔드 `services/order_error_text.py:53` `ORDER_ERROR_TAIL` —
 *     「… 같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.」
 *     가 head 문장·`(오류 종류: …)` 와 **한 문자열**로 이어져 HTTP 500 `detail` 로 온다.
 *   · `src/api/client.ts:176` 이 그것을 `API Error: 500 — <detail>` 로 던지고,
 *     `apiErrorText`(④ 갈래)가 사유 문장을 **그대로** 돌려준다.
 *   · `app/order.tsx` 의 catch 는 그 한 덩어리를 `Alert.alert('주문 오류', …)` 본문에
 *     **통짜로** 싣는다.
 *
 * 그래서 폰에서는 ⑴ 무슨 일이 있었는가(참고)와 ⑵ **다시 누르기 전에 무엇을 확인하라**
 * (행동)가 한 문단으로 붙어 있고, 제목은 「주문 오류」라 **실패로 단정**해 읽힌다.
 * ⑵ 를 안 읽고 버튼을 한 번 더 누르면 **실자금 이중주문**이다.
 *
 * ★문구를 새로 만들지 않는다★ 이 파일은 **이미 있는 문장을 자를 뿐**이다. 한 글자도
 * 더 쓰지 않고, 못 자르면 원문을 그대로 돌려준다(`warning: null`). 화면에서 사라지는
 * 글자도 없다 — 자른 조각을 둘로 나눠 그리는 것뿐이다.
 *
 * ★못 가르면 아무것도 강조하지 않는다(§178)★ 「모름 갈래인 것 같다」고 추측해서
 * 경고를 씌우면, 증권사가 분명히 거절한 회에도 「확인해 보라」고 말하게 된다.
 *
 * ★PC 와 같은 규칙 한 벌★ 같은 사실을 기기마다 다르게 말하지 않는다. 판정식은
 * PC 와 글자까지 같고, 테스트가 백엔드 원문을 그대로 물고 있어 백엔드가 문장을 바꾼 날
 * 양쪽이 조용히 강조를 잃지 않는다.
 */

import {
  apiErrorText,
  isNetworkFailMessage,
  NETWORK_FAIL_REASON,
} from './apiErrorText';
import {
  MOCK_ORDER_UNKNOWN_HEAD,
  ORDER_TITLE_UNKNOWN,
  ORDER_UNKNOWN_TAIL,
  orderCheckLedgerSaysWhere,
  orderCheckLedgerText,
  saysNoAppLedger,
  type OrderCheckAccount,
} from './orderPlaceResult';
import { isServerNoAnswerMessage } from './orderSendReach';

/**
 * ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹ (2026-09-09 실측)★ 추측 0건, 소스로 셌다.
 *
 * 위의 가름은 **백엔드가 꼬리를 붙여 준 회**만 다룬다. 그런데 주문 화면의 catch 로
 * 오는 문장에는 백엔드가 한 글자도 쓰지 않은 갈래가 하나 더 있다 —
 * `src/api/client.ts:107` 의 `timedFetch` 가 **스스로** 짓는 말이다:
 *
 *   「서버가 응답하지 않습니다 (110초 대기). 서버가 절전에서 깨어나는 중일 수
 *    있습니다 — 잠시 후 다시 시도해 주세요.」
 *
 * 이 갈래는 요청을 **보낸 뒤 답만 못 받은** 회다. 백엔드까지 갔다면 백엔드는 이미
 * 증권사·거래소로 주문을 냈을 수 있다 — 백엔드가 스스로 타임아웃을 잡았을 때
 * (`order_error_text` 의 `timeout` 갈래) 「나갔을 가능성이 가장 높은 갈래」라고
 * 적는 바로 그 상황이고, **답이 오는 길이 끊긴 회는 그보다 더 모른다.**
 *
 * 그런데 이 문장은 이중주문 경고를 한 마디도 안 하고, 그 대신 **「잠시 후 다시
 * 시도해 주세요」라고 권한다** — 백엔드 꼬리와 정반대 방향이다. 주문 화면에서
 * 그 권유를 그대로 따르면 실자금 이중주문이다.
 *
 * ★그래서 이 자리에서 하는 일은 둘뿐이다★
 *   ⑴ 주문에 한해 그 **권유 한 절만** 걷어낸다(다른 화면의 문장은 그대로다 —
 *      시세·잔고 조회는 다시 눌러도 되는 일이라 그 말이 옳다).
 *   ⑵ 그 자리에 **이미 있는 문장**(백엔드 `ORDER_ERROR_TAIL`)을 그대로 잇는다.
 * 새 문구는 0개다. 같은 사정에 두 가지 말이 생기면 둘 중 하나가 곧 거짓이 된다.
 */

/**
 * 백엔드 `ORDER_ERROR_TAIL` 을 베낀 꼬리 — **정의는 `orderPlaceResult` 에 있다.**
 *
 * ★옮긴 이유(2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ)★ `orderPlaceAlert` 도 이 문장을 봐야
 * 한다(서버가 `ok:false` 로 주는 사유에 이 꼬리가 실려 온다). 이 파일이 그 파일을
 * import 하므로 반대 방향은 순환이 된다 — 그래서 정의를 아래로 내리고 여기서
 * 다시 내보낸다. 문장도, 부르는 쪽도 0줄 바뀌지 않는다.
 */
export { ORDER_UNKNOWN_TAIL } from './orderPlaceResult';

/**
 * 「잠시 후 다시 시도해 주세요」 — 주문에서는 이 권유가 이중주문의 방아쇠다.
 * ★문장 끝의 이 한 절만 본다★ 앞의 관측 사실(몇 초를 기다렸는지 · 절전에서
 * 깨어나는 중일 수 있다)은 참이므로 한 글자도 건드리지 않는다.
 */
const RETRY_ADVICE = /\s*[—–-]?\s*잠시 후 다시 시도해\s?주세요\.?\s*$/;

/**
 * 결과 문장에서 떼어 낼 «행동» 절.
 *
 * · `다시 누르기/내기/시도하기 전에` … `확인해(  )주세요` 까지가 한 벌이다.
 * · 앞의 `같은 주문을` 은 백엔드 꼬리에만 있다 — 남겨 두면 본문 끝에 토막으로 남는다.
 * · 뒤 괄호는 **붙여 쓴 것만** 가져온다. `확인해 주세요. (오류 종류: ReadTimeout)` 은
 *   운영자용 참조라 경고가 아니다 — 실제 두 문자열이 그 자리에서 띄어쓰기로 갈린다.
 */
const ACTION_CLAUSE =
  /(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?확인해\s?주세요\.?(?:\([^)]*\))?/;

export interface OrderResultParts {
  /** 경고를 뺀 나머지. 못 갈랐으면 원문 그대로. */
  body: string;
  /** 눈에 띄게 그릴 «행동» 한 줄. 없으면 null — 그때는 아무것도 강조하지 않는다. */
  warning: string | null;
}

/** 본문을 다시 이을 때 생기는 토막(끊긴 줄표·겹친 공백)만 정리한다. 낱말은 안 건드린다. */
function joinBody(before: string, after: string): string {
  const head = before.replace(/[\s]*[—–-]\s*$/, ' ').trimEnd();
  const tail = after.trimStart();
  return [head, tail].filter(Boolean).join(' ').replace(/\s{2,}/g, ' ').trim();
}

/**
 * 주문 결과 문장을 «참고»와 «행동»으로 가른다.
 *
 * @param msg `apiErrorText(...)` 가 돌려준 문장 그대로.
 */
export function orderResultParts(msg: string | null | undefined): OrderResultParts {
  const text = (msg ?? '').trim();
  if (!text) return { body: msg ?? '', warning: null };

  const m = ACTION_CLAUSE.exec(text);
  if (!m || m.index < 0) return { body: text, warning: null };

  const warning = m[0].trim();
  const body = joinBody(text.slice(0, m.index), text.slice(m.index + m[0].length));
  // 본문이 통째로 경고였던 회 — 빈 상자를 그리지 않게 원문을 본문으로 남긴다.
  if (!body) return { body: warning, warning: null };
  return { body, warning };
}

/**
 * 폰이 **스스로** 지은 무응답 문장에, 백엔드가 붙여 줬을 꼬리를 잇는다.
 *
 * ★서버가 답한 회는 한 글자도 안 건드린다★ 백엔드가 이미 꼬리를 달아 보냈으면
 * (또는 그 밖의 어떤 문장이든) 그대로 돌려준다 — 같은 말을 두 번 적지 않는다.
 * ★가릴 수 있는 갈래에서만 한다(§178)★ 「서버가 응답하지 않습니다」로 시작하는
 * 회만이다. 서버가 분명히 거절한 회(400 사유)나 서버에 닿지도 못한 회에
 * 「나갔는지 모른다」를 씌우면 없는 불확실을 지어내는 것이다.
 */
function withUnknownTail(msg: string, tail: string = ORDER_UNKNOWN_TAIL): string {
  const text = (msg ?? '').trim();
  if (!text) return msg;
  if (!isServerNoAnswerMessage(text)) return msg;
  // 이미 그 말을 하고 있으면 두 번 적지 않는다.
  if (ACTION_CLAUSE.test(text)) return msg;
  const kept = text.replace(RETRY_ADVICE, '').trimEnd();
  const head = /[.!?。]$/.test(kept) ? kept : `${kept}.`;
  return `${head} ${tail}`;
}

/** 가르지 못한 회의 제목 — 화면이 여태 쓰던 그 말 그대로다. */
export const ORDER_TITLE_ERROR = '주문 오류';

export interface OrderErrorAlert {
  title: string;
  body: string;
}

/**
 * 예외로 끝난 주문 → 폰 `Alert.alert(title, body)` 에 실을 두 값.
 *
 * ★폰에는 «두 조각으로 나눠 그릴» 칸이 없다★ 네이티브 알림은 제목·본문 문자열
 * 둘뿐이라 PC 처럼 별도 블록(⚠️ 앰버 상자)을 만들 수 없다. 그래서 이 자리에서
 * 쓸 수 있는 수단은 **줄 가름과 제목** 둘이다:
 *   · 경고 절을 본문 끝에 **빈 줄로 떼어** `⚠️` 를 앞에 붙여 마지막 줄로 세운다.
 *   · 제목을 「주문 오류」에서 **「주문 결과 확인 필요」**(`ORDER_TITLE_UNKNOWN`)로
 *     바꾼다 — 이 갈래는 **실패가 아니라 «모름»** 이다. 백엔드가 그렇게 적어 보내고
 *     (`order_error_text` 의 「실패했다고 단정하지 않는다」), 200 응답의 같은 갈래에서
 *     화면이 이미 쓰는 제목이다. ★새 문구를 만든 것이 아니다★
 *
 * 못 가른 회에는 제목도 본문도 여태 그대로다 — 없는 불확실을 지어내지 않는다(§178).
 */
function errorAlert(
  msg: string,
  tail: string,
  errorTitle: string,
  unknownTitle: string,
  account?: OrderCheckAccount | null,
): OrderErrorAlert {
  const parts = orderResultParts(withUnknownTail(msg, tail));
  if (!parts.warning) return { title: errorTitle, body: parts.body };
  return { title: unknownTitle, body: `${withLedgerLine(parts.body, account)}\n\n⚠️ ${parts.warning}` };
}

/* ── 서버가 준 문장에도 «어디서 보나» 를 잇는다 (2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹) ──
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 이 자리의 «모름» 갈래로 오는 문장은 둘이다:
 *   ⑴ 폰이 스스로 짓는 회(`orderThrownFallback`·`orderNetworkFailText`) —
 *      그 둘은 이미 `orderCheckLedgerText` 한 줄을 넣어 **어느 칸인지** 말한다.
 *   ⑵ **서버가 사유를 준 회** — 백엔드 `ORDER_ERROR_TAIL` 이 실려 HTTP 500 `detail`
 *      로 온다. 그 꼬리는 「미체결 목록과 체결내역을 반드시 확인해 주세요」라고만 한다.
 *      ★그 「미체결 목록」은 「주문 → 정정/취소」 탭 맨 위의 표로 읽히는데, 그 표는
 *      DB `Order` 장부라 이 화면의 주문이 구조적으로 0건이다★(`pendingOrdersView`
 *      모듈 주석의 실측). 즉 접수됐는지 몰라 확인하러 간 고객이 「미체결 주문이
 *      없습니다」를 읽고 **한 번 더 낸다** — 실자금 이중주문이다.
 * 같은 계좌·같은 «모름» 인데 ⑴ 은 칸을 가리키고 ⑵ 는 안 가리켰다. 그 가름을 없앤다.
 *
 * ★서버 문장은 한 글자도 안 고친다★ 백엔드 꼬리(폰·PC·텔레그램이 같이 읽는 한 벌)를
 * 화면이 덧쓰기 시작하면 서버가 문장을 바꾼 날 조용히 어긋난다. 그래서 **줄을 더할
 * 뿐**이고, 낱말은 `orderCheckLedgerText` 에 이미 있는 것 그대로다(새 문구 0개).
 *
 * ★가리킬 수 있을 때만(§178)★ 판정은 `orderCheckLedgerSaysWhere` **한 벌**이다 —
 * 그 계좌에 대해 `orderCheckLedgerText` 가 **일반 문장이 아닌 말**을 할 수 있는 회에만
 * 붙는다(실계좌의 물어볼 수 있는 자산군 · 갈래가 확인된 모의 계좌 넷). ⑴ 의 문장은
 * 그 줄을 이미 갖고 있으므로 **같은 말을 두 번 적지 않게** 본문에 있는지 먼저 본다.
 * ★사유를 받은 회(`warning` 이 없는 회)에는 안 붙는다★ 거절 사유가 분명한 회에
 * 「확인해 보라」를 더하면 없는 불확실을 지어내는 것이다 — `orderPlaceAlert` 가
 * 200 응답에서 쓰는 규칙(`if (!reason || unknown)`)과 같은 가름이다.
 */
function withLedgerLine(body: string, account?: OrderCheckAccount | null): string {
  if (!orderCheckLedgerSaysWhere(account)) return body;
  const where = orderCheckLedgerText(account);
  if (!where || body.includes(where)) return body;
  // ★서버가 이미 그 말을 한 회에는 한 번 더 적지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵝ)★
  //   백엔드 `LIVE_NO_LEDGER_ORDER_ERROR_TAIL` 이 실려 온 회다 — 그 꼬리와 이 줄은
  //   **같은 사실**(이 앱에는 남지 않는다)을 말하므로 글자만 조금 다른 두 줄이 선다.
  //   `body.includes(where)` 는 문장이 통째로 같을 때만 참이라 이 회를 못 잡는다.
  if (saysNoAppLedger(where) && saysNoAppLedger(body)) return body;
  return `${body}\n${where}`;
}

/**
 * @param account 주문을 낸 계좌. 넘기면 «모름» 갈래에 «어디서 보나» 한 줄이 는다.
 *                안 넘기면 여태 그대로다(모의투자 화면이 그렇다).
 */
export function orderErrorAlert(msg: string, account?: OrderCheckAccount | null): OrderErrorAlert {
  return errorAlert(msg, ORDER_UNKNOWN_TAIL, ORDER_TITLE_ERROR, ORDER_TITLE_UNKNOWN, account);
}

/* ── 예외로 끝난 회의 **기본 문장** (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ) ──────────────
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 위의 가름은 **서버가 문장을 준 회**만 다룬다.
 * 그런데 `apiErrorText(e, fallback)` 가 그 문장을 못 찾는 회가 둘 있고, 주문 화면의
 * catch 는 그때 화면이 손으로 적어 둔 한 줄을 쓴다(`app/order.tsx`):
 *
 *   「주문 요청이 끝나지 않았습니다. 체결·미체결 내역을 확인한 뒤 **다시 시도해 주세요.**」
 *
 *   ⑴ 예외에 message 가 없는 회(`!msg` · `[object Object]`).
 *   ⑵ HTTP 오류인데 `detail` 이 빈 회 — `apiErrorText` 가 `${fallback} (500)` 를 만든다.
 *      **백엔드까지 갔다는 뜻**이라, 백엔드는 이미 증권사·거래소로 주문을 냈을 수 있다.
 *
 * 그 한 줄은 이 회차 이전까지 세 가지를 동시에 틀렸다:
 *   · 「다시 시도해 주세요」 — 접수됐는지 **가장 모르는** 자리에서 재주문을 권한다.
 *     실자금 이중주문의 방아쇠다(`RETRY_ADVICE` 가 다른 화면에서 걷어내는 바로 그 말).
 *   · 「미체결 내역」 — 고객이 보는 그 표는 DB `Order` 장부라 이 화면의 주문이 **한 건도
 *     없다**(`orderCheckLedgerText` 머리말의 실측). 확인하러 가서 「없습니다」를 읽는다.
 *   · `ACTION_CLAUSE` 에 안 걸려 `orderErrorAlert` 가 가르지 못한다 — 제목이 「주문 오류」로
 *     남아 **실패로 단정**되고, ⚠️ 줄도 안 선다.
 *
 * ★문구를 새로 짓지 않는다★ 여기서 쓰는 문장은 전부 이미 있는 것이다 —
 * 머리말 한 조각 · `orderCheckLedgerText`(어디서 보나) · `ORDER_UNKNOWN_TAIL`(백엔드
 * `ORDER_ERROR_TAIL` 을 베낀 꼬리). 꼬리가 `ACTION_CLAUSE` 를 물고 있으므로 이 문장은
 * 서버가 답한 회와 **같은 모양**으로 갈라진다(제목 「주문 결과 확인 필요」 + ⚠️ 한 줄).
 */

/** 예외로 끝났다는 사실만. ★「실패했다」고 단정하지 않는다(§178)★ */
export const ORDER_THROWN_HEAD = '주문 요청이 끝나지 않았습니다.';

/**
 * 서버가 사유 문장을 못 준 회에 `apiErrorText` 로 넘길 기본 문장.
 *
 * @param account 주문을 낸 계좌. 가리킬 수 있는 계좌일 때만 «어디서 보나» 한 줄이 는다 —
 *                판정은 `orderCheckLedgerSaysWhere` **한 벌**이다. 못 가리키는 회
 *                (모의인지 모르는 회·계좌를 안 넘긴 회·물어볼 수 없는 자산군)에 그 줄을
 *                더하면 꼬리와 같은 말을 두 번 하게 되고, 없는 칸을 가리키게 된다.
 */
export function orderThrownFallback(account?: OrderCheckAccount | null): string {
  const lines = [ORDER_THROWN_HEAD];
  if (orderCheckLedgerSaysWhere(account)) lines.push(orderCheckLedgerText(account));
  lines.push(ORDER_UNKNOWN_TAIL);
  return lines.join('\n');
}

/* ── 답을 못 받은 회 (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²) ──────────────────────────────
 *
 * ★앞 회차가 못 막은 갈래다★ 위 `orderThrownFallback` 은 `apiErrorText` 가 **기본
 * 문장을 쓰는 회**에만 실린다. `Network request failed` 갈래는 기본 문장을 **아예 안
 * 쓰고** `NETWORK_FAIL_TEXT` 를 돌려주는데, 그 문장 끝이 「잠시 후 다시 시도해
 * 주세요.」다 — 주문 화면에서 그것이 여태 그대로 떴다.
 *
 * ★그 판단을 실제로 재 봤다(2026-09-18 · 이 PC 의 `node_modules` 소스 · 추측 0건)★
 * 앞 회차는 이 갈래를 「요청이 기기를 못 떠났다 → 다시 눌러도 된다」로 두었다. 런타임
 * 소스가 그렇지 않다고 말한다 — RN `XMLHttpRequest.__didCompleteResponse` 는 **응답이
 * 끝날 때** `error` 를 들고 오고(`__didReceiveData` 로 `LOADING` 까지 간 뒤에도),
 * `whatwg-fetch` 의 `xhr.onerror` 가 그 모두를 `Network request failed` 한 문자열로
 * 뭉친다(자세한 줄 번호는 `apiErrorText.ts` 의 `NETWORK_FAIL` 주석).
 * 즉 **서버가 주문을 받은 뒤 답만 못 온 회**가 이 갈래로 온다 — 백엔드는 이미
 * 증권사·거래소로 주문을 냈을 수 있다. 「다시 시도해 주세요」는 그 회에 실자금
 * 이중주문의 방아쇠다(`timedFetch` 무응답 갈래와 **같은 사정**인데 말만 정반대였다).
 *
 * ★새 문구는 0개다★ 앞머리는 `NETWORK_FAIL_REASON`(공용 문장에서 권유 한 절만 떼어
 * 낸 앞 조각) · 가운데는 `orderCheckLedgerText`(어디서 보나) · 꼬리는
 * `ORDER_UNKNOWN_TAIL`(백엔드 `ORDER_ERROR_TAIL` 을 베낀 것). 꼬리가 `ACTION_CLAUSE` 를
 * 물고 있어 제목이 「주문 결과 확인 필요」로 갈리고 ⚠️ 한 줄이 선다.
 *
 * ★다른 화면은 0글자도 안 바뀐다★ `NETWORK_FAIL_TEXT` 자체는 그대로다 — 시세·잔고
 * 조회는 다시 눌러도 같은 일이 두 번 일어나지 않아 그 권유가 옳다.
 */
export function orderNetworkFailText(account?: OrderCheckAccount | null): string {
  const lines = [NETWORK_FAIL_REASON];
  if (orderCheckLedgerSaysWhere(account)) lines.push(orderCheckLedgerText(account));
  lines.push(ORDER_UNKNOWN_TAIL);
  return lines.join('\n');
}

/**
 * 예외로 끝난 주문 → 알림에 실을 **한 문장**. 화면이 갈래를 짓지 않게 여기서 가른다.
 *
 * ★두 자리로 흩어 두지 않는다★ 주문 화면이 `apiErrorText` 를 직접 부르면, 이 갈래를
 * 가르는 `if` 가 화면 코드에 남는다 — 모의투자 화면이 그랬듯 한쪽만 고쳐지는 날이 온다.
 */
export function orderThrownText(err: unknown, account?: OrderCheckAccount | null): string {
  if (isThrownNetworkFail(err)) return orderNetworkFailText(account);
  return apiErrorText(err, orderThrownFallback(account));
}

/**
 * 던져진 것이 «답을 못 받은» 갈래인가 — 실계좌·모의 두 자리가 **같은 한 벌**로 잰다.
 *
 * ★두 벌로 두지 않는다★ 모의 갈래가 이 판정을 베껴 두면, `Network request failed`
 * 말고 다른 문자열이 같은 뜻으로 오는 날 한쪽만 고쳐진다.
 */
function isThrownNetworkFail(err: unknown): boolean {
  const anyErr = err as { message?: unknown } | null | undefined;
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err;
  const msg = String(raw ?? '').trim();
  return !!msg && isNetworkFailMessage(msg);
}

/**
 * ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴² (2026-09-09 실측)★ 추측 0건, 소스로 셌다.
 *
 * 모의투자 화면(`app/mock-trading.tsx`)의 catch 는 **같은 라우트**의 실패를 받는데
 * 가름이 없었다:
 *   · 주문 전송은 `api.placeInstanceOrder`(`app/mock-trading.tsx:290`) →
 *     `POST /api/instances/{id}/order` — 실계좌 주문 화면(`app/order.tsx:622`)이
 *     쓰는 **바로 그 라우트**다. 그 라우트의 예외 갈래는 모의·실계좌를 가리지 않고
 *     `order_error_message(e)` 를 500 `detail` 로 낸다
 *     (`app/api/routes/instances.py:691`) — 즉 「다시 내기 전에 확인하라」는 꼬리가
 *     모의투자 화면에도 **이미 오고 있었다.**
 *   · 그런데 화면은 그 한 덩어리를 `Alert.alert('모의주문 실패', …)` 본문에 통짜로
 *     실었다. 제목이 **실패로 단정**이라, 접수됐을 수도 있는 회에 고객이 같은 주문을
 *     한 번 더 넣는다 — 모의 계좌에 **이중 주문**이 쌓이고, 그 잔고·체결내역으로
 *     전략을 판단한다.
 *   · 폰이 스스로 짓는 무응답 문장(`timedFetch`)도 그대로 와서 **「잠시 후 다시
 *     시도해 주세요」** 라고 권했다 — 여기서도 그것이 방아쇠다.
 *
 * ★실자금이 아니라고 없는 문제가 아니다★ 모의투자는 고객이 전략을 재는 자리다.
 * 이중 주문이 섞인 잔고로 낸 판단이 그대로 실계좌 설정이 된다.
 */

/**
 * 폰이 **스스로** 지은 무응답 문장에 이을 꼬리 — 모의투자 갈래.
 *
 * ★`ORDER_UNKNOWN_TAIL` 을 그대로 쓰지 않는다★ 그 문장은 「증권사·거래소로
 * 나갔는지」를 말한다. 모의투자 주문은 서버 안의 모의 broker 가 처리하고
 * 증권사·거래소로 **나가지 않는다** — 폰이 그 말을 지어 붙이면 §178 위반이다.
 * 모르는 것은 「모의투자 계좌에 접수됐는가」 하나뿐이라, 그것만 적는다.
 *
 * ★서버가 보낸 문장은 한 글자도 안 고친다★ 백엔드 꼬리(증권사·거래소)가 실린 회는
 * 자리만 가르고 낱말은 그대로 둔다 — 서버 문장을 화면이 고쳐 쓰기 시작하면 서버가
 * 문장을 바꾼 날 조용히 어긋난다.
 */
/*
 * ★첫 마디를 여기서 다시 적지 않는다(2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽³⁾)★ 서버가 보내는
 * 모의 꼬리 **넷**이 나눠 쓰는 그 마디는 `orderPlaceResult.MOCK_ORDER_UNKNOWN_HEAD`
 * 한 벌이고, 「서버가 준 사유가 «모른다» 고 말하는가」를 그 마디로 문다. 같은 글을
 * 두 벌로 두면 한쪽만 고쳐진 날 판정과 화면이 조용히 갈린다 — `ORDER_UNKNOWN_TAIL`
 * 이 같은 이유로 이미 아래 모듈에 내려가 있다. **문장은 한 글자도 안 바뀐다.**
 */
export const MOCK_ORDER_UNKNOWN_TAIL =
  `${MOCK_ORDER_UNKNOWN_HEAD}` +
  '같은 주문을 다시 내기 전에 체결·미체결 내역과 잔고를 반드시 확인해 주세요.';

/** 가르지 못한 회의 제목 — 화면이 여태 쓰던 그 말 그대로다. */
export const MOCK_ORDER_TITLE_ERROR = '모의주문 실패';

/**
 * 가른 회의 제목 — 실패가 아니라 «모름»이다.
 * `ORDER_TITLE_UNKNOWN`(「주문 결과 확인 필요」)에 화면이 이미 쓰는 낱말
 * 「모의주문」을 얹은 것뿐이다.
 */
export const MOCK_ORDER_TITLE_UNKNOWN = '모의주문 결과 확인 필요';

/**
 * 예외로 끝난 **모의투자** 주문 → `Alert.alert(title, body)` 에 실을 두 값.
 *
 * 규칙은 실계좌와 **한 벌**이다(`errorAlert`) — 갈라지는 것은 꼬리 문장과 제목의
 * 낱말 둘뿐이다. 못 가른 회에는 제목도 본문도 여태 그대로다(§178).
 *
 * @param account 주문을 낸 계좌. 넘기면 «모름» 갈래에 «어디서 보나» 한 줄이 는다 —
 *                판정도 붙이는 자리도 실계좌와 **같은 `withLedgerLine` 한 벌**이다.
 *                안 넘기면 여태 그대로다(§178).
 */
export function mockOrderErrorAlert(
  msg: string,
  account?: OrderCheckAccount | null,
): OrderErrorAlert {
  return errorAlert(
    msg,
    MOCK_ORDER_UNKNOWN_TAIL,
    MOCK_ORDER_TITLE_ERROR,
    MOCK_ORDER_TITLE_UNKNOWN,
    account,
  );
}


/* ── 모의투자 주문이 예외로 끝난 회 (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ) ──────────────
 *
 * ★실계좌 쪽만 고쳐 두면 한쪽만 고쳐진다 — 실제로 그랬다★ 앞 두 회차
 * (`ᶜᵖⁿ-b⁶ᵃ⁴ˣ` · `ᶜᵖⁿ-b⁶ᵃ⁴ˣ²`)가 실계좌 주문 화면의 기본 문장과 「답을 못 받은」
 * 갈래를 닫는 동안, 모의투자 화면(`app/mock-trading.tsx`)은 여전히
 * `apiErrorText(e, '모의투자 주문을 넣지 못했습니다.')` 였다. 그 한 줄이 두 가지를
 * 동시에 틀렸다:
 *
 *   ⑴ **실패로 단정한다(§178).** 이 화면은 실계좌 주문 화면과 **같은 라우트**를 쓰고
 *      (`POST /api/instances/{id}/order`), 예외로 끝난 회에 주문이 모의 broker 까지
 *      갔는지는 폰이 모른다. 서버가 사유를 한 글자도 못 준 회(예외에 message 가 없는
 *      회 · `detail` 이 빈 HTTP 오류)에 이 문장이 그대로 실린다.
 *   ⑵ **재주문을 권한다.** `Network request failed` 갈래는 기본 문장을 아예 안 쓰고
 *      공용 `NETWORK_FAIL_TEXT` 를 돌려주는데 그 끝이 「잠시 후 다시 시도해 주세요」다.
 *      그 갈래가 「요청이 기기를 못 떠났다」는 뜻이 **아니라는 것**은 앞 회차가 런타임
 *      소스로 쟀다(위 `orderNetworkFailText` 머리말). 모의 계좌에 같은 주문이 두 번
 *      쌓이면, 고객은 이중으로 채워진 잔고·체결내역으로 전략을 판단한다.
 *
 * ★새 문구는 0개다★ 머리말은 실계좌와 **같은** `ORDER_THROWN_HEAD`(「주문 요청이
 * 끝나지 않았습니다.」)·`NETWORK_FAIL_REASON` 이고, 꼬리만 `MOCK_ORDER_UNKNOWN_TAIL`
 * 로 갈린다 — 모의투자 주문은 증권사·거래소로 나가지 않으므로 실계좌 꼬리를 그대로
 * 쓰면 없는 말을 지어 붙이게 된다(그 꼬리는 이 파일이 이미 두고 있던 것이다).
 *
 * ★«어디서 보나» 한 줄이 이제 붙는다(2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹)★ 이 셋을
 * 처음 지을 때는 안 붙이는 것이 맞았다 — 그때의 게이트(`orderCheckLedgerPointsToPanel`)가
 * 모의 계좌를 **가리키지 못한다**고 판정했기 때문이다. 그 뒤 회차들이 모의 갈래 넷을
 * 지었고(`kisPaperOrderCheckText` · `paperEngineNoLedgerText` · `MOCK_ORDER_CHECK_LEDGER`
 * · `MOCK_STOPPED_ORDER_CHECK_LEDGER`) 「주문」 탭의 예외 갈래는 `ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″`(`668e12940`)
 * 에서 그 넷을 쓰게 됐는데, **이 화면만 계좌를 안 넘겨** 같은 모의 계좌·같은 «모름» 에
 * 한쪽은 말하고 한쪽은 입을 다물었다. 판정을 여기서 다시 나열하지 않고
 * `orderCheckLedgerSaysWhere` **한 벌**을 쓴다 — 갈래가 하나 더 늘어도 또 갈리지 않는다.
 *
 * ★꼬리와 같은 말을 두 번 하지 않는다★ `MOCK_ORDER_UNKNOWN_TAIL` 은 「체결·미체결
 * 내역과 잔고」라고 **일반으로** 말하고, 붙는 줄은 그 계좌에서 실제로 볼 수 있는
 * **한 칸**(또는 「이 앱에는 확인할 곳이 없다」)을 짚는다 — 겹치는 낱말이 아니라
 * 갈라지는 사실이다. 새 문구는 **0개**다(넷 다 이미 있던 것이다).
 */

/**
 * 서버가 사유 문장을 못 준 회에 `apiErrorText` 로 넘길 기본 문장 — 모의 갈래.
 *
 * @param account 주문을 낸 계좌. 가리킬 수 있는 계좌일 때만 «어디서 보나» 한 줄이
 *                는다 — 실계좌 `orderThrownFallback` 과 **같은 자리·같은 판정**이다.
 */
export function mockOrderThrownFallback(account?: OrderCheckAccount | null): string {
  const lines = [ORDER_THROWN_HEAD];
  if (orderCheckLedgerSaysWhere(account)) lines.push(orderCheckLedgerText(account));
  lines.push(MOCK_ORDER_UNKNOWN_TAIL);
  return lines.join('\n');
}

/**
 * 답을 못 받은 회 — 재주문 권유(`NETWORK_FAIL_RETRY_ADVICE`)를 떼고 말한다.
 *
 * @param account 위와 같다. 못 가리키는 회는 여태 **두 줄 그대로**다(§178).
 */
export function mockOrderNetworkFailText(account?: OrderCheckAccount | null): string {
  const lines = [NETWORK_FAIL_REASON];
  if (orderCheckLedgerSaysWhere(account)) lines.push(orderCheckLedgerText(account));
  lines.push(MOCK_ORDER_UNKNOWN_TAIL);
  return lines.join('\n');
}

/**
 * 예외로 끝난 **모의투자** 주문 → 알림에 실을 한 문장.
 *
 * 가름은 실계좌의 `orderThrownText` 와 **같은 모양**이다 — 화면에 `if` 를 두지 않는다.
 */
export function mockOrderThrownText(
  err: unknown,
  account?: OrderCheckAccount | null,
): string {
  if (isThrownNetworkFail(err)) return mockOrderNetworkFailText(account);
  return apiErrorText(err, mockOrderThrownFallback(account));
}
