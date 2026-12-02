/**
 * findIdGuide — 폰 로그인 화면의 「아이디 찾기」가 **눌러도 아무 일이 없던** 자리
 * (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺¹` ⑵)
 *
 * ★왜 필요했나(실측 — 추측 0건, 소스로 셌다)★
 * `app/login.tsx:475` 의 그 손잡이에는 `onPress` 가 **0곳**이었다. 옆의
 * 「비밀번호 찾기」는 직전 회차(`ab42791bd`)가 이었지만, 이쪽은 **백엔드에 아이디
 * 찾기 라우트가 0곳**이라(`git grep 'find-id|find_id' alpha-backend` 0건) 「없는 길을
 * 가리키지 않는다」는 이유로 그대로 두었다. 그 판단은 옳았지만 **고객에게 남은 것은
 * 침묵**이었다 — 아이디를 잊은 고객이 그 글자를 보고 누르면 화면이 한 글자도
 * 대답하지 않았다. 「길이 없다」와 「아무 말도 안 한다」는 다른 일이다(§178).
 *
 * ★그래서 이 파일은 «없는 길» 을 짓지 않는다★ 라우트를 새로 만들지 않고,
 * **지금 실제로 되는 것만** 고객에게 말한다. 셋이다 ::
 *   ⑴ 소셜로 가입한 고객은 **아이디가 애초에 필요 없다** — 같은 화면 아래 카카오·
 *      네이버·Google 단추로 바로 들어온다(`app/login.tsx:513~530`, 실재).
 *      가장 값이 큰 갈래다: 누를 손잡이가 **이 화면 안에** 있다.
 *   ⑵ 아이디를 아는데 비밀번호만 잊은 고객은 옆 칸이다 — 「비밀번호 찾기」
 *      (`app/password-reset.tsx`, 실재 · `ab42791bd`). 그쪽은 아이디를 **입력해야**
 *      하므로 이 안내가 그 사실을 먼저 적는다(눌러 보고 알게 하지 않는다).
 *   ⑶ 그래도 아이디를 모르면 **사람**이다. 본인확인이 필요한 일이라 앱이 대신
 *      못 한다 — 홈페이지 1:1 상담과 고객센터 번호를 준다.
 *
 * ★새 주소를 지어내지 않았다★ 상담 창구는 제품이 이미 쓰는 그 페이지다
 * (`licensePurchaseGuide.PURCHASE_CONSULT_URL` 와 같은 `consult.php`, `cat` 만 다르다).
 * 「기타」 칩은 `_homepage_cafe24/consult.php:234` 에 `data-value="other"` 로 실재하고,
 * `?cat=` 프리필도 그 파일 `:371` 의 `prefillFromQuery()` 가 실재한다.
 * 운영 실측(읽기 전용 GET · 2026-09-25):
 * `alphakai.cafe24.com/consult.php?cat=other` → **200**.
 * 번호도 제품의 한 벌(`accountDeleteNotice.SUPPORT_PHONE`)을 그대로 쓴다 —
 * 이 파일이 값을 하나도 만들지 않는다.
 *
 * ★단정하지 않는다(§178)★ 「아이디는 이러이러하게 만들어져 있습니다」라고 말하지
 * 않는다. 이 자리에서 아는 것은 「앱이 아이디를 찾아 줄 수 없다」 하나뿐이다.
 *
 * ★2026-10-01 — 이 안내가 «지금 되는 길» 하나를 빠뜨리고 있었다(조각 `ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`)★
 * 위를 적은 뒤 세 조각이 서버와 칸을 고쳤다 ::
 *   · `eff8c4297` — `auth_service.resolve_login_user` 로 **로그인 칸이 이메일도 받는다**.
 *   · `da233ea78` — `reset-by-phone` 두 라우트도 **같은 눈**이 되었다.
 *   · `25a875046`·`c64b6b93e` — 로그인 칸의 흐린 글씨(`loginIdInput.LOGIN_ID_PLACEHOLDER`)와
 *     재설정 칸의 이름표(`passwordResetForm.RESET_ID_LABEL`)가 둘 다
 *     **「아이디 또는 이메일」**이 되었다.
 * 그런데 **아이디를 잊은 고객이 읽는 이 안내**는 그 사실을 한 글자도 말하지 않았고,
 * ⑵ 줄은 「(아이디 입력이 필요합니다)」라고 **이제는 틀린 말**을 적고 있었다 — 고객은
 * 제 이메일로 들어올 수 있는데 「길이 없으니 상담하세요」를 읽고 나갔다(§178).
 * PC 가 같은 날 같은 모양으로 고쳤다(`alpha-desktop/src/lib/findIdGuide.ts`).
 */

import { SUPPORT_PHONE } from './accountDeleteNotice';
import { RESET_ID_LABEL, RESET_PHONE_TAB_NAME } from './passwordResetForm';
import { LOGIN_ID_PLACEHOLDER } from './loginIdInput';

/**
 * 홈페이지 1:1 상담 — 계정 문의는 「기타」 칩이다.
 * (요금·결제는 `licensePurchaseGuide.PURCHASE_CONSULT_URL` 의 `cat=pricing` 이고,
 *  그쪽 글자를 한 글자도 안 바꾼다.)
 */
export const FIND_ID_CONSULT_URL =
  'https://alphakai.cafe24.com/consult.php?cat=other';

/** 앱이 못 하는 일을 있는 그대로 적는다. 원인을 짓지 않는다. */
export const FIND_ID_HEADLINE =
  '앱 안에서 아이디를 찾아 드리는 길은 아직 없습니다.';

/** 폰에 실재하는 비밀번호 재설정 화면의 이름(`app/password-reset.tsx`). */
export const FIND_ID_RESET_SCREEN_NAME = '비밀번호 찾기';

/**
 * 이 안내를 **어디서 읽는가**. 문구가 가리키는 손잡이가 자리마다 다르기 때문이다
 * (`ᵈʳᵛ-n` 규약 — 그 기기·그 화면에 실재하는 이름으로 적는다).
 *
 * · `'login'` — 로그인 화면(`app/login.tsx`). 소셜 단추가 **같은 화면 아래에** 있고,
 *   「비밀번호 찾기」는 **옆 칸**이다(`:523`).
 * · `'passwordReset'` — 「비밀번호 재설정」 화면 **안**(`app/password-reset.tsx`).
 *   폰에서 이 화면은 오버레이가 아니라 **밀려 올라온 라우트**라(`router.push`)
 *   소셜 단추가 아예 **다른 화면**에 있고, 「비밀번호 찾기」를 «이용하라» 고 적으면
 *   **지금 보고 있는 그 화면을 가리키는 꼴**이 된다 — 고객을 제자리에 세운다.
 */
export type FindIdPlace = 'login' | 'passwordReset';

export interface FindIdGuide {
  /** 안내 제목. */
  title: string;
  /** 무엇을 하면 되는지. 한 줄씩. 위가 값이 크다. */
  lines: string[];
  /** 홈페이지 문의 창구. 항상 있다(주소가 상수라서). */
  cta: { label: string; url: string };
  /** 고객센터 번호 한 줄. */
  phoneText: string;
  /** 전화 손잡이. */
  telHref: string;
}

/**
 * 「아이디 찾기」를 눌렀을 때 고객이 읽는 것 한 벌.
 *
 * 화면은 이 함수 하나만 부른다 — `if` 를 화면에 흩어 두지 않는다.
 *
 * ★자리에 따라 **가리키는 손잡이만** 갈린다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³` 의 폰 몫)★
 * PC 가 같은 날 같은 모양으로 먼저 했다(`alpha-desktop/src/lib/findIdGuide.ts` ·
 * `21f991472`). 셋을 말하는 것도, 제목도, 창구도 자리와 무관하게 같다. 갈리는 것은
 * ⑴·⑵ 가 가리키는 손잡이가 **지금 보이는 자리에 있는가**뿐이다 — 「비밀번호 재설정」
 * 화면 안에서 「비밀번호 찾기」를 이용하라고 적으면 고객이 제자리를 맴돈다.
 *
 * ★인자를 안 주면 종전과 한 글자도 같다★ 로그인 화면은 0줄 변경이다(시험이 못 박는다).
 */
export function findIdGuide(place: FindIdPlace = 'login'): FindIdGuide {
  const inReset = place === 'passwordReset';
  return {
    title: FIND_ID_HEADLINE,
    lines: [
      inReset
        ? '카카오·네이버·Google 로 가입하셨다면 아이디가 필요하지 않습니다 — 왼쪽 위 뒤로가기로 로그인 화면으로 돌아가시면 화면 아래에 소셜 로그인 버튼이 있습니다.'
        : '카카오·네이버·Google 로 가입하셨다면 아이디가 필요하지 않습니다 — 이 화면 아래의 소셜 로그인 버튼으로 바로 들어오실 수 있습니다.',
      inReset
        ? `가입하실 때 이메일 주소를 적으셨다면 아이디를 몰라도 들어오실 수 있습니다 — 왼쪽 위 뒤로가기로 로그인 화면으로 돌아가 「${LOGIN_ID_PLACEHOLDER}」 칸에 그 이메일을 그대로 넣어 보세요.`
        : `가입하실 때 이메일 주소를 적으셨다면 아이디를 몰라도 들어오실 수 있습니다 — 위 「${LOGIN_ID_PLACEHOLDER}」 칸에 그 이메일을 그대로 넣어 보세요.`,
      inReset
        ? `아이디는 알지만 비밀번호만 잊으셨다면 지금 보고 계신 이 화면이 그 「${FIND_ID_RESET_SCREEN_NAME}」입니다 — 위 「${RESET_PHONE_TAB_NAME}」 탭에 아이디와 휴대폰 번호를 넣으시면 됩니다(그 칸도 이메일을 받습니다).`
        : `아이디는 알지만 비밀번호만 잊으셨다면 「${FIND_ID_RESET_SCREEN_NAME}」를 이용해 주세요(「${RESET_ID_LABEL}」 입력이 필요합니다).`,
      '아이디를 확인해 드리려면 본인확인이 필요해 앱에서는 처리할 수 없습니다 — 홈페이지 1:1 상담(기타) 또는 고객센터로 문의해 주세요.',
    ],
    cta: { label: '1:1 상담으로 문의하기', url: FIND_ID_CONSULT_URL },
    phoneText: `고객센터 ${SUPPORT_PHONE}`,
    telHref: `tel:${SUPPORT_PHONE}`,
  };
}
