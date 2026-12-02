/**
 * passwordResetEmailRule.ts — PC 「비밀번호 재설정」 › 이메일 탭의 주소 규칙 (순수)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-03 · 추측 0건)★
 * 이 창의 앞문은 제 정규식 한 줄이었다(`PasswordResetModal.tsx:144`) ::
 *     const emailLooksValid = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
 * 제품의 나머지 일곱 경로가 쓰는 한 벌(`emailRule.emailOk` → 백엔드
 * `lead_spam_guard.email_ok`)과 ★다른 잣대★ 이고, ★길이를 0번 본다★.
 * `passwordResetEmailRule` grep 전에 이 창에서 `emailRule` 은 ★0건★ 이었다.
 *
 * ★그래서 고객이 겪은 것 — 이 창은 「못 찾았다」를 말할 수 없는 창이다★
 * `POST /api/auth/password/reset-request` 는 user enumeration 방지로 ★찾든 못 찾든
 * 같은 응답★ 을 낸다(`password_reset.py:219`). 그래서 종전 잣대를 지나간 주소는
 *   ⑴ 「등록된 이메일이면 재설정 코드를 보냈습니다. 메일함을 확인해주세요.」 를 띄우고
 *   ⑵ 화면을 ★코드 입력 단계로 넘긴다★(`setEmailStage('confirm')`)
 * 즉 고객은 ★영영 오지 않는 메일★ 을 기다리며 코드 칸 앞에 앉는다. 제가 주소를
 * 잘못 쳤다는 것을 ★이 앱에서 알 길이 0곳★ 이다.
 *   · 넷은 종전 잣대를 지났고 한 벌은 거절한다(재어 적었다) ::
 *     `hong@gmail..com` · `hong@gmail.c` · `hong@gmail.c0m` · `hong@-gmail.com`
 *   · 101자 이상은 ★`users.email` 이 `String(100)`★ 이라(`models.py:23`) DB 에
 *     존재할 수 '없는' 주소다 — ★반드시 못 찾는다★. 종전 잣대는 그것도 통과시켰다.
 * 이 창은 비밀번호를 잊은 고객이 돌아올 수 있는 ★앱 안의 두 길 중 하나★ 다
 * (나머지 하나가 이 창의 「휴대폰」 탭이다).
 *
 * ★같은 상처를 한 번 꿰맨 자리가 있다★ `resolve_user_by_email` 머리말이 적어 둔
 * 그 까닭 그대로다 — 「못 찾은 회에도 「보냈습니다」가 떠서 고객은 메일함만 하염없이
 * 봤다」(대소문자 갈래 · 조각 ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ). ★꼴이 틀린 주소에는 아직 열려 있었다.★
 *
 * ★새 잣대를 짓지 않았다★ 판정·자릿수·첫 문장은 전부 `emailRule` 한 벌에서 온다.
 * 새 글자는 둘째 문장 하나뿐이고, 그것은 ★이 자리에서만 참인 말★ 이다 — 가입·변경의
 * `EMAIL_WHY_NOTICE`(「이 주소로 아이디 안내 메일이 가고 …」)를 여기 적으면 거짓이다.
 */

import {
  EMAIL_MAX_LEN,
  EMAIL_FORMAT_NOTICE,
  EMAIL_TOO_LONG_NOTICE,
  emailOk,
} from './emailRule'

/**
 * 둘째 문장 — ★이 창에서 그 주소가 쓰이는 데는 하나다★.
 * 「보냈습니다」라고 단정하지 않는다(§178) — 가는 것은 코드이고, 등록 여부는
 * 이 창이 알 수 없다.
 */
export const RESET_EMAIL_WHY_NOTICE = '이 주소로 재설정 코드가 갑니다.'

/**
 * 비워 둔 회의 문장 — ★종전 글자 그대로다★(`PasswordResetModal.tsx:250`).
 * 폰 `passwordResetForm.RESET_EMAIL_FAULT` 도 같은 글자다 — 한 글자도 안 바꿨다.
 */
export const RESET_EMAIL_BLANK_FAULT = '올바른 이메일 주소를 입력해주세요.'

/**
 * 이메일 칸 아래에 ★누르기 전에★ 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★비워 둔 회는 `null` 이다★ 창을 연 순간부터 빨간 줄이 서 있으면, 고객이 아직
 * 아무것도 안 했는데 틀렸다고 말하는 것이 된다. 그 회는 누른 뒤
 * `RESET_EMAIL_BLANK_FAULT`(종전 토스트) 의 몫이다 — 같은 말을 두 번 하지 않는다.
 *
 * ★자리채움 주소(`.local`)를 막지 않는다★ 형식은 맞다. 그 주소가 ★제 계정에 박혀
 * 있는★ 고객이 그것을 치는 길을 막으면 안 된다(`emailRule` 과 같은 규약).
 *
 * ★오타 도메인(`gmail.con`)은 통과한다★ 이 창은 그것을 알 수 없다 — 모르면
 * 지어내지 않는다(§178).
 */
export function passwordResetEmailFieldNotice(value: string): string | null {
  const v = value.trim()
  if (v.length === 0) return null // 비워 둔 회 — 종전 문장의 몫이다
  if (emailOk(v)) return null

  if (v.length > EMAIL_MAX_LEN) {
    return `${EMAIL_TOO_LONG_NOTICE} ${RESET_EMAIL_WHY_NOTICE}`
  }
  return `${EMAIL_FORMAT_NOTICE} ${RESET_EMAIL_WHY_NOTICE}`
}

/**
 * [재설정 코드 받기] 를 눌렀을 때 막을 것 — 막을 것이 없으면 `null`.
 *
 * ★단추를 잠그는 것만으로 두지 않는다★ 엔터·자동완성으로 잠금이 풀리는 길이
 * 늘어도 ★말없이 서버로 나가지 않는다★. 글자는 칸 아래 줄과 ★같은 하나★ 다.
 */
export function passwordResetEmailFault(value: string): string | null {
  if (value.trim().length === 0) return RESET_EMAIL_BLANK_FAULT
  return passwordResetEmailFieldNotice(value)
}
