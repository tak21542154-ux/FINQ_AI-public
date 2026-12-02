/**
 * 모의투자 계좌 «되돌리기» 가 **예외로 끝난 회** — 제목과 본문 한 벌
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹).
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ `app/mock-trading.tsx` 의 되돌리기 catch 는
 * 여태 한 줄이었다:
 *
 *     Alert.alert('초기화 실패', apiErrorText(e, '모의투자 계좌를 초기화하지 못했습니다.'))
 *
 * 제목도 기본 문장도 **실패로 단정**한다. 그런데 이 자리에 오는 갈래 중 셋은
 * 되돌아갔는지 폰이 **모르는** 회다:
 *   ⑴ `Network request failed` — 응답이 끝날 때 나는 오류라 **서버가 이미 되돌린 뒤
 *      답만 못 온 회**가 여기로 온다(`apiErrorText.ts` 의 `NETWORK_FAIL` 주석 ·
 *      2026-09-18 런타임 소스 실측).
 *   ⑵ `서버가 응답하지 않습니다 (…초 대기)` — `timedFetch` 의 타임아웃. 서버는
 *      계속 일하고 있을 수 있다.
 *   ⑶ `API Error: 500`(사유 없음) · 메시지가 아예 없는 예외 — 백엔드까지 갔다는
 *      뜻이라 `reset_mock_state` 가 절반 지나갔는지 모른다.
 * 백엔드는 `balance`·`holdings`·`orders`·`config['mock_state']` 를 되돌리고 가동
 * 중이면 런타임까지 손댄다(`instances.py` `reset-mock`). 되돌아간 계좌를 보고
 * 「실패했다」는 말을 들은 고객은 **되돌아간 잔고로 전략 성적을 읽는다.**
 *
 * ★재주문 권유가 방아쇠인 주문 갈래와는 사정이 다르다★ 되돌리기는 두 번 눌러도 같은
 * 처음 상태가 되는 일(멱등)이라 「다시 시도해 주세요」 자체는 위험하지 않다. 틀린 것은
 * **단정 하나**다 — 그래서 여기서는 «모름» 갈래의 제목과 기본 문장만 바꾼다.
 *
 * ★서버가 사유를 **준** 회는 한 글자도 안 바뀐다(§178)★ 400 으로 분명히 거절한 회
 * (실계좌·없는 인스턴스 등)는 실패가 맞다 — 거기에 「모를 수도 있다」를 씌우면 없는
 * 불확실을 지어내는 것이다.
 */

import {
  apiErrorText,
  hasApiErrorReason,
  isNetworkFailMessage,
  NETWORK_FAIL_REASON,
} from './apiErrorText';
import { isServerNoAnswerMessage } from './orderSendReach';
import {
  mockResetUnknownText,
  type MockResetReread,
  type MockResetWhere,
} from './mockResetVerdict';

/** 서버가 분명히 거절한 회의 제목 — 화면이 여태 쓰던 그 말 그대로다. */
export const MOCK_RESET_TITLE_ERROR = '초기화 실패';

/**
 * 모르는 회의 제목 — 실패가 아니라 «모름»이다.
 * ★새 문구가 아니다★ 같은 화면이 `{ok:false}` 본문을 받은 회에 이미 쓰는 제목이다
 * (`app/mock-trading.tsx` 의 `v.reset ? '초기화 완료' : '초기화 결과'`).
 */
export const MOCK_RESET_TITLE_UNKNOWN = '초기화 결과';

export interface MockResetThrownAlert {
  title: string;
  body: string;
  /** 서버가 되돌렸는지 폰이 아는가 — 모르면 `false`. 화면이 다시 재야 할 회다. */
  known: boolean;
}

/** 던져진 값에서 사람이 읽을 문자열만 꺼낸다. 없으면 빈 문자열 — 지어내지 않는다. */
function messageOf(err: unknown): string {
  const anyErr = err as { message?: unknown } | null | undefined;
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err;
  return String(raw ?? '').trim();
}

function unknownAlert(
  head: string,
  where: MockResetWhere,
  reread: MockResetReread,
  isRunning?: boolean | null,
): MockResetThrownAlert {
  return {
    title: MOCK_RESET_TITLE_UNKNOWN,
    body: [head, mockResetUnknownText(where, reread, isRunning)].filter(Boolean).join('\n'),
    known: false,
  };
}

/**
 * 예외로 끝난 되돌리기 → `Alert.alert(title, body)` 에 실을 값 + 다시 재야 하는가.
 *
 * ★가름을 화면에 두지 않는다★ 주문 갈래(`orderThrownText`·`mockOrderThrownText`)와
 * 같은 모양이다 — `if` 를 화면에 흩어 두면 한쪽만 고쳐지는 날이 온다.
 */
export function mockResetThrownAlert(
  err: unknown,
  where: MockResetWhere,
  reread: MockResetReread = 'unknown',
  /** 그 계좌가 지금 도는가 — 짚는 칸이 채워지는지 가른다. 안 넘기면 «모른다». */
  isRunning?: boolean | null,
): MockResetThrownAlert {
  const msg = messageOf(err);

  // ⑴ 답을 못 받은 회 — 뒤 권유(「잠시 후 다시 시도해 주세요」)는 떼고 **먼저 확인**
  //    하라고 한다. 되돌리기는 다시 눌러도 되는 일이지만, 이미 되돌아간 계좌를
  //    한 번 더 되돌리는 것보다 잔고를 보는 것이 순서다(두 권유를 한 알림에 나란히
  //    적으면 고객은 무엇을 먼저 할지 모른다).
  if (msg && isNetworkFailMessage(msg)) return unknownAlert(NETWORK_FAIL_REASON, where, reread, isRunning);

  // ⑵ 타임아웃 — 문장은 `timedFetch` 가 지은 그대로 싣는다(몇 초 기다렸는지가 들어
  //    있다). 그 말 자체가 「모른다」는 뜻이라 덧쓰지 않는다.
  if (msg && isServerNoAnswerMessage(msg)) return unknownAlert(msg, where, reread, isRunning);

  // ⑶ 서버가 사유를 준 회 — 분명한 실패다. 제목도 문장도 종전 그대로.
  if (hasApiErrorReason(err)) {
    return {
      title: MOCK_RESET_TITLE_ERROR,
      body: apiErrorText(err, mockResetUnknownText(where, 'unknown', isRunning)),
      known: true,
    };
  }

  // ⑷ 사유가 없는 회(메시지 없음 · `API Error: 500`) — 모른다.
  //    `apiErrorText` 가 상태코드를 괄호로 남겨 준다(문의할 때의 유일한 단서다).
  return {
    title: MOCK_RESET_TITLE_UNKNOWN,
    body: apiErrorText(err, mockResetUnknownText(where, reread, isRunning)),
    known: false,
  };
}
