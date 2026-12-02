/**
 * passwordChangeForm — 폰 「비밀번호 변경」(로그인 사용자)의 판정과 문구 한 벌 (순수)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-09-26 · 추측 0건)★
 *   · 폰 `app/access-logs.tsx:232` 는 고객에게 **「모르는 기기나 「로그인 실패」가
 *     이어진다면 비밀번호를 바꾸세요」** 라고 적는다. 그런데 폰 앱 안에 비밀번호를
 *     바꿀 자리가 **0곳**이었다(`git grep '비밀번호 변경' alpha-mobile` 0건 ·
 *     `git grep 'password/change' alpha-mobile` 0건).
 *   · 길은 **있었다** — 백엔드 `app/api/routes/password_reset.py:493`
 *     (`POST /api/auth/password/change`)이고, PC 는 이미 쓴다
 *     (`alpha-desktop/src/components/modals/ChangePasswordModal.tsx`).
 *   · 「비밀번호 찾기」(`passwordResetForm`)로는 못 메운다 — 그쪽은 이메일이나
 *     SMS 코드를 **다시 받아야** 하고, 이메일 없이 가입한 고객이 기기를 잃어버린
 *     번호로는 코드도 못 받는다. 지금 로그인해 있는 고객이 **아는 비밀번호로**
 *     바꾸는 길은 이 라우트 하나뿐이다.
 *
 * ★새 어휘를 0줄 지었다★ 아래 문장·판정은 전부 PC 가 같은 자리에서 이미 고객에게
 *   보내는 그대로다(`lib/passwordChangeState.ts` · `ChangePasswordModal:39~49`).
 *   같은 사정을 기기마다 다르게 말하면 둘 중 하나가 곧 거짓이 된다 — 시험이 PC
 *   원문을 그대로 물고 있다.
 *
 * ★막는 잣대도 두 벌로 두지 않는다★ 새 비밀번호 두 칸(4자 이상·서로 일치)은
 *   「비밀번호 찾기」가 쓰는 `passwordResetForm.newPasswordFault` 를 그대로 부른다.
 */

import { newPasswordFault } from './passwordResetForm';

/** 현재 비밀번호 칸이 비었을 때(PC `ChangePasswordModal:39` 그대로). */
export const CHANGE_CURRENT_FAULT = '현재 비밀번호를 입력해주세요.';

/**
 * 보내기 전에 막을 것 — 막을 것이 없으면 `null`.
 * 순서도 PC 와 같다(현재 → 길이 → 일치). 두 잘못이 겹친 회에 다른 말을 하지 않는다.
 *
 * ★「현재와 같은 비밀번호」를 여기서 막지 않는다★ 그 판정은 백엔드가 해시로 한다
 * (`password_reset.py:515`). 화면이 평문끼리 견주면 **대소문자·공백 규칙이 두 벌**이
 * 되고, 서버가 안 막는 회를 화면이 막으면 그것이 거짓이 된다(§178).
 */
export function passwordChangeFault(
  currentPw: string,
  newPassword: string,
  confirmPw: string,
): string | null {
  if (!currentPw) return CHANGE_CURRENT_FAULT;
  return newPasswordFault(newPassword, confirmPw);
}

/** `changePassword` 가 돌려주는 것. `unconfirmed` 는 2xx 인데 본문을 못 읽은 갈래. */
export interface PasswordChangeResult {
  ok: boolean;
  message?: string;
  /** true = 서버가 2xx 를 줬지만 본문을 읽지 못해 **바뀌었는지 모른다**. */
  unconfirmed?: boolean;
}

/**
 * · `changed`     — 서버가 바꿨다고 말했다(본문으로 확인).
 * · `unconfirmed` — 바뀌었는지 **모른다**(본문을 못 읽었다). 성공도 실패도 아니다.
 * · `rejected`    — 서버가 거절했다(본문의 `ok` 가 명시적으로 false).
 */
export type PasswordChangeOutcome = 'changed' | 'unconfirmed' | 'rejected';

/**
 * 본문을 못 읽었을 때 화면이 하는 말(PC `PASSWORD_UNCONFIRMED_NOTE` 와 한 글자도 같다).
 *
 * ★왜 「모른다」가 따로 있어야 하나★ 백엔드는 비밀번호를 바꾸면서 `token_version` 을
 * 올려 **기존 토큰을 전부 폐기**하고, 현재 세션용 새 토큰쌍을 응답 본문에 담아 준다
 * (`password_reset.py:524~530`). 본문을 못 읽었다는 것은 그 새 토큰쌍도 저장하지
 * 못했다는 뜻이다 — 손에 든 토큰은 이미 죽어 있을 수 있다. 「바뀌었다」고 말하고
 * 창을 닫으면 고객은 **다음 요청부터 401 로 튕기면서** 무슨 일인지 모른다.
 *
 * ★'다시 시도해주세요' 라고 하지 않는다★ 이미 바뀌었다면 지금 입력한 '현재 비밀번호'
 * 로는 다시 안 되고, 고객은 왜 안 되는지 모른 채 두 번 실패한다.
 */
export const PASSWORD_UNCONFIRMED_NOTE =
  '비밀번호가 바뀌었는지 확인하지 못했습니다 — 서버 응답을 읽지 못했습니다. ' +
  '로그아웃 후 새 비밀번호로 로그인해보세요. 로그인되지 않으면 기존 비밀번호가 그대로입니다.';

/** 서버가 사유를 안 준 거절. 사유를 지어내지 않고 입력 확인만 권한다(PC 그대로). */
export const PASSWORD_REJECTED_NOTE = '변경에 실패했습니다. 입력 정보를 다시 확인해주세요.';

/** 바꿨을 때 고객에게 할 말(PC `ChangePasswordModal:61` 토스트 그대로). */
export const PASSWORD_CHANGED_TEXT = '비밀번호가 변경되었습니다';

/** 판정. ★모름이 성공보다 먼저다★ — `unconfirmed` 갈래도 `ok` 를 들고 올 수 있다. */
export function passwordChangeOutcome(
  res: PasswordChangeResult | null | undefined,
): PasswordChangeOutcome {
  if (!res) return 'unconfirmed'; // 아무것도 못 받았다 = 모른다
  if (res.unconfirmed === true) return 'unconfirmed';
  return res.ok === true ? 'changed' : 'rejected';
}

/**
 * 성공이 아닐 때 화면에 띄울 한 줄.
 * 거절은 **서버가 준 말 그대로** 전한다(있으면). 없을 때만 기본 문구다.
 */
export function passwordChangeNote(res: PasswordChangeResult | null | undefined): string {
  if (passwordChangeOutcome(res) === 'unconfirmed') return PASSWORD_UNCONFIRMED_NOTE;
  const msg = typeof res?.message === 'string' ? res.message.trim() : '';
  return msg || PASSWORD_REJECTED_NOTE;
}
