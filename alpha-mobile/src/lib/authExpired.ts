/**
 * 「세션이 끊겼다」를 **문장을 읽지 않고** 가르는 표식 (2026-09-14 · BACKLOG ᵇ¹²ᵃ¹).
 *
 * ★왜 필요한가★ 조회가 실패한 자리에서 고객에게 「아래로 당겨 다시 시도해 주세요」를
 * 말해도 되는지는 **갈래에 따라 정반대**다:
 *   · 절전에서 깨어나는 중 · 백엔드 5xx · 요청이 서버까지 못 감 → **당기면 풀린다.**
 *   · 401 로 refresh 까지 실패한 뒤(`api/client.ts`) → **영영 안 풀린다.** 여기에
 *     당기라고 하면 고객은 풀리지 않을 것을 몇 번이고 당긴다.
 * 그런데 그 갈래를 구별할 수 있는 것은 `err.message` 가 마침 `인증 만료` 라는
 * 사실뿐이었다. 사유 문자열을 읽어 뜻을 추측하는 것은 `quoteFailNote` 가 **일부러
 * 안 하는 일**이라(「사유를 해석하지 않는다」), 화면마다 제각기 문자열을 비교하기
 * 시작하면 그 규칙이 조용히 무너진다.
 *
 * ★그래서 던지는 쪽에 표식을 단다★ `client.ts` 가 401 갈래에서 던지는 값에
 * `authExpired` 한 칸을 실어 두면, 읽는 쪽은 **문장을 안 읽고** 갈린다.
 *
 * ★문구는 한 글자도 안 바꾼다★ 이미 `인증 만료` 라는 **글자 그대로**를 보고 갈리는
 * 자리가 있다(`conditionScanErrorText.ts`). 메시지를 바꾸면 그쪽이 조용히 깨지므로
 * 같은 문장을 그대로 쓰고, 판정만 표식 → 글자 순으로 본다.
 */

import { rawErrorText } from './quoteFailNote';

/** `client.ts` 가 401 에 던져 온 문장. 이 글자로 갈리는 자리가 이미 있어 안 바꾼다. */
export const AUTH_EXPIRED_TEXT = '인증 만료';

/**
 * 세션이 끊긴 갈래임을 **자기 자신이 말하는** 오류.
 *
 * ★`instanceof` 로 재지 않는다★ RN 번들·테스트 환경에 따라 Error 상속의
 * `instanceof` 가 어긋날 수 있어, 판정은 언제나 일반 속성 한 칸으로 한다.
 */
export class AuthExpiredError extends Error {
  readonly authExpired = true;

  constructor(message: string = AUTH_EXPIRED_TEXT) {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

/**
 * 던져진 값이 「세션이 끊겼다」인가.
 *
 * ① 표식이 있으면 그것으로 갈린다(문장을 안 읽는다).
 * ② 표식이 없어도 `인증 만료` **그 글자 그대로**면 같은 갈래다 — 예전에 만들어진
 *    값(저장된 오류·직접 `new Error('인증 만료')`)도 놓치지 않기 위해서다.
 *    ★이것은 «해석» 이 아니다★ 뜻을 추측하는 게 아니라 우리가 지은 상수와
 *    똑같은지만 본다. 부분 일치(`includes`)로 넓히지 않는다 — 백엔드 `detail`
 *    안에 그 낱말이 섞여 온 회차까지 삼키면 그때부터는 추측이다.
 */
export function isAuthExpiredError(err: unknown): boolean {
  if (err !== null && typeof err === 'object' && (err as { authExpired?: unknown }).authExpired === true) {
    return true;
  }
  return rawErrorText(err) === AUTH_EXPIRED_TEXT;
}
