/**
 * 모의투자 계좌 «되돌리기» 가 **예외로 끝난 회** — PC 토스트 한 벌
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ).
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ `components/trading/UnifiedDashboard.tsx`
 * 의 되돌리기 catch 는 여태 한 줄이었다:
 *
 *     toastError(`초기화 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
 *
 * 앞말도 아이콘(✕)도 **실패로 단정**한다. 그런데 이 자리에 오는 갈래 중 셋은
 * 되돌아갔는지 PC 가 **모르는** 회다:
 *   ⑴ `Failed to fetch` — 응답이 끝날 때 나는 오류라 **서버가 이미 되돌린 뒤 답만
 *      못 온 회**가 여기로 온다(`apiErrorText.ts` 의 `NETWORK_FAIL` 주석).
 *   ⑵ `서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 …` —
 *      `timedFetch` 가 비멱등 요청에 지어 주는 말이다(`backend.ts:215`). 되돌리기는
 *      `POST` 라 **정확히 이 갈래**로 온다. 그 문장이 「처리됐을 수도 있다」고 말하는데
 *      바로 앞에 「초기화 실패:」가 붙어 **한 줄 안에서 앞뒤가 어긋났다.**
 *   ⑶ 사유 없는 `/api/… → 500: ` · 메시지가 아예 없는 예외 — 백엔드까지 갔다는
 *      뜻이라 `reset_mock_state` 가 절반 지나갔는지 모른다.
 * 백엔드는 `balance`·`holdings`·`orders`·`config['mock_state']` 를 되돌리고 가동
 * 중이면 런타임까지 손댄다(`instances.py` 의 `reset-mock`). 되돌아간 계좌를 보고
 * 「실패했다」는 말을 들은 고객은 **되돌아간 잔고로 전략 성적을 읽는다.**
 *
 * ★폰의 `mockResetThrownAlert`(`alpha-mobile/src/lib/mockResetThrown.ts`)와 같은
 * 가름이다★ 다만 폰은 «제목+본문» 인 `Alert.alert` 고 PC 는 토스트 한 벌이라
 * 반환 꼴이 다르다 — 「모름」을 말하는 자리가 폰은 제목(「초기화 결과」)이고
 * PC 는 **아이콘·색(`kind`)과 갈라 그리는 행동 줄(`warning`)** 이다.
 *
 * ★서버가 사유를 **준** 회는 한 글자도 안 바뀐다(§178)★ 400 으로 분명히 거절한 회
 * (실계좌·없는 인스턴스 등)는 실패가 맞다 — 거기에 「모를 수도 있다」를 씌우면 없는
 * 불확실을 지어내는 것이다.
 */

import {
  apiErrorText,
  hasApiErrorReason,
  isNetworkFailMessage,
  isServerNoAnswerMessage,
  NETWORK_FAIL_REASON,
} from './apiErrorText'
import {
  MOCK_RESET_UNKNOWN_HEAD,
  mockResetUnknownAction,
  mockResetUnknownText,
} from './mockResetVerdict'

/** 서버가 분명히 거절한 회의 앞말 — 화면이 여태 쓰던 그 말 그대로다. */
export const MOCK_RESET_FAIL_PREFIX = '초기화 실패: '

/** 사유를 못 얻은 회에 `apiErrorText` 가 쓰던 자리표시자 — 종전 그대로. */
export const MOCK_RESET_FAIL_FALLBACK = '잠시 후 다시 시도해주세요'

/** 토스트를 얼마나 띄울까 — 실패 토스트(`toastError`)가 쓰던 6초 그대로. */
export const MOCK_RESET_TOAST_MS = 6000

export interface MockResetThrownToast {
  /** 토스트 본문. */
  body: string
  /** 본문과 **갈라** 그릴 «행동» 한 줄. 분명한 실패면 `null`(종전과 같다). */
  warning: string | null
  /** 아이콘·색. 모르는 회는 실패(✕)가 아니라 경고(⚠)다. */
  kind: 'error' | 'warn'
  /** 서버가 되돌렸는지 PC 가 아는가 — 모르면 `false`. */
  known: boolean
}

/** 던져진 값에서 사람이 읽을 문자열만 꺼낸다. 없으면 빈 문자열 — 지어내지 않는다. */
function messageOf(err: unknown): string {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  return String(raw ?? '').trim()
}

function unknownToast(body: string, warning: string): MockResetThrownToast {
  return { body, warning, kind: 'warn', known: false }
}

/**
 * 예외로 끝난 되돌리기 → 토스트에 실을 값 + 다시 재야 하는가.
 *
 * ★가름을 화면에 두지 않는다★ 폰의 같은 한 벌과 같은 이유다 — `if` 를 화면에
 * 흩어 두면 한쪽만 고쳐지는 날이 온다(그 날이 실제로 왔다: 폰의 두 화면이
 * 같은 끊김에 서로 다른 말을 했다).
 */
export function mockResetThrownToast(
  err: unknown,
  /**
   * 그 계좌가 지금 도는가 (2026-09-20, 조각 ᵈʳᵛ-a⁵). «어디를 보나» 한 줄이
   * 여기서 갈린다 — 멈춘 계좌의 「평가금액」 칸은 서버가 채우지 않는다.
   * ★안 넘기면 «모른다»★ 칸 이름만 적고 채워지는지는 말하지 않는다(§178).
   */
  isRunning?: boolean | null,
): MockResetThrownToast {
  const msg = messageOf(err)

  // ⑴ 답을 못 받은 회 — 뒤 권유(「잠시 후 다시 시도해 주세요」)는 떼고 **먼저 확인**
  //    하라고 한다. 되돌리기는 다시 눌러도 같은 처음 상태가 되는 일(멱등)이지만,
  //    이미 되돌아간 계좌를 한 번 더 되돌리는 것보다 잔고를 보는 것이 순서다.
  // ★닿지 못한 회라고 말해 준다 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★ 안 그러면 행동 줄이
  //    「가동 중이라 1~3초 뒤 서버가 잰 값으로 다시 채워집니다」라고 약속하는데, 바로
  //    윗줄 본문은 「서버에 연결하지 못했습니다」다 — 그 칸을 채우는 곳이 방금 못 닿은
  //    그 서버(`instance_sync_engine` 스냅샷)라 한 토스트 안에서 앞뒤가 어긋났다.
  if (msg && isNetworkFailMessage(msg)) {
    return unknownToast(NETWORK_FAIL_REASON, mockResetUnknownText(isRunning, 'unreachable'))
  }

  // ⑵ 타임아웃 — 문장은 `timedFetch` 가 지은 그대로 싣는다(몇 초 기다렸는지와
  //    「처리됐을 수도 있다」가 이미 들어 있다). 그 말 자체가 「모른다」는 뜻이라
  //    덧쓰지 않고, 무엇을 볼지만 행동 줄로 갈라 붙인다.
  //    ⑴ 과 같이 «닿지 못한 회»다 — 20초 안에 답이 없었으니 그 서버가 1~3초 뒤
  //    스냅샷을 보낸다고 약속할 수 없다.
  // ★⑷ 는 «닿은» 회다★ 사유 없는 `→ 500: ` 은 백엔드가 답을 준 것이라 스냅샷
  //    경로는 살아 있다 — 종전 문장이 그대로 맞다(§178 · 없는 불확실을 짓지 않는다).
  if (msg && isServerNoAnswerMessage(msg)) {
    return unknownToast(msg, mockResetUnknownAction(isRunning, 'unreachable'))
  }

  // ⑶ 서버가 사유를 준 회 — 분명한 실패다. 앞말도 문장도 **종전 그대로**다.
  if (hasApiErrorReason(err)) {
    return {
      body: `${MOCK_RESET_FAIL_PREFIX}${apiErrorText(err, MOCK_RESET_FAIL_FALLBACK)}`,
      warning: null,
      kind: 'error',
      known: true,
    }
  }

  // ⑷ 사유가 없는 회(메시지 없음 · 본문 빈 `→ 500: `) — 모른다.
  //    `apiErrorText` 가 상태코드를 괄호로 남겨 준다(문의할 때의 유일한 단서다).
  return unknownToast(apiErrorText(err, MOCK_RESET_UNKNOWN_HEAD), mockResetUnknownAction(isRunning))
}
