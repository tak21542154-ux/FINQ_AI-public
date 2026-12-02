/**
 * loginRecoveryGuide — PC 웹 트레이딩 로그인 화면에서 **아이디·비밀번호를 잊은 고객에게
 * 남는 것이 0곳**이던 자리 (2026-10-01, 조각 `ᵈʳᵛ-ʷᵉᵇˡᵍʳᶜᵛ`)
 *
 * ★왜 필요했나(실측 — 소스로 셌다 · 추측 0건)★
 *   · `LoginScreen.tsx:308`·`:312` 의 「아이디 찾기」·「비밀번호 찾기」는 **둘 다**
 *     `href="#"` 였다. `onClick` 이 0곳이라 눌러도 아무 말이 없고, 오히려 `#` 이
 *     화면을 맨 위로 튕긴다 — 고객은 «내가 잘못 눌렀나» 를 의심한다.
 *   · 이 앱에 비밀번호 재설정 화면은 **0곳**이다
 *     (`grep -rn 'password-reset|passwordReset|reset-password|비밀번호 재설정' src/` → 0건).
 *   · 소셜 로그인 단추도 **0곳**이다(`grep -rni 'kakao|naver|google|소셜' src/` 에서
 *     로그인 갈래는 0건 — 나오는 것은 종목명·뉴스 링크뿐이다). 그래서 폰·PC 앱이
 *     쓰는 «소셜로 가입했으면 아이디가 필요 없다» 줄을 **여기에 베끼지 않는다**
 *     (`ᵈʳᵛ-n` 규약 — 그 화면에 실재하는 손잡이만 가리킨다).
 *   · (2026-09-25 당시) 로그인은 아이디 한 벌만 봤다 — 이메일로는 못 들어왔다.
 *   즉 이 앱의 고객은 아이디나 비밀번호를 잊는 순간 **되돌아올 문이 0개**였고,
 *   화면은 문이 둘 있는 것처럼 글자를 그려 두었다. 「길이 없다」와 「없는 길을
 *   가리킨다」는 다른 일이다(§178).
 *
 * ★없는 길을 짓지 않는다★ 백엔드에 아이디 찾기 라우트는 여전히 **0곳**이고
 * (`ᵈʳᵛ-ᵗʳˡⁱᵈ¹` ㈐ — 「계정 존재를 노출하지 않는다」와 부딪혀 ★회장님 판단★이다)
 * 이 파일은 서버를 한 번도 안 부른다. 폰·PC 앱이 같은 날 같은 이유로 같은 모양을
 * 먼저 했다(`alpha-mobile/src/lib/findIdGuide.ts` `5be097e75` ·
 * `alpha-desktop/src/lib/findIdGuide.ts` `21f991472`).
 *
 * ★새 주소·새 번호를 0개 지었다 — 전부 제품에 이미 있는 값이다★
 *   · 고객센터 번호는 백엔드 상수와 같은 한 벌이다
 *     (`alpha-backend/app/services/instance_manager.py:77 SUPPORT_PHONE = "1533-3151"` ·
 *     폰·PC 앱 `accountDeleteNotice.SUPPORT_PHONE` · 그리고 **실제로 고객에게 나가는**
 *     만료 안내 문자 `_homepage_cafe24/adm/alpha_expiry_manager.php:110`).
 *     ★이 앱만 `1588-0000` 이라는 **없는 번호**를 그리고 있었다★
 *     (`StatusBar.tsx:211` — 저장소 전체에서 그 번호가 나오는 자리가 **거기 한 곳뿐**이다.
 *     `-0000` 은 자리표시자다.) 같은 조각이 그 자리도 이 상수로 맞춘다 — 한 앱이
 *     번호를 두 개 말하게 두지 않는다.
 *   · 1:1 상담 주소는 폰·PC 앱이 쓰는 그 `consult.php` 한 벌이다(`cat=other` —
 *     「기타」 칩이 `_homepage_cafe24/consult.php:234` 에 `data-value="other"` 로 실재하고
 *     `?cat=` 프리필도 그 파일 `:371` 이 실재한다).
 *   · 네이버 톡톡은 **이 앱이 이미 쓰는 주소**다(`App.tsx:334`). 다만 그 단추는
 *     로그인한 뒤에만 뜨므로, 로그인을 못 하는 고객에게는 여기서 처음 보인다.
 *
 * ★단정하지 않는다(§178)★
 *   · 「아이디는 이러이러하게 만들어져 있습니다」라고 말하지 않는다.
 *   · 환영 안내에 아이디가 적혀 있다고 **약속하지 않는다** — 그 줄은 직전 조각
 *     (`d013421dd`)이 넣었지만 **운영에서 본 적이 0회**이고(`ᵈʳᵛ-ᵗʳˡⁱᵈ¹` ⓐ ·
 *     SendGrid 키가 운영에 있는지도 미확인), 그 조각 이전에 가입한 고객의 메일에는
 *     아예 없다. 그래서 「적혀 있습니다」가 아니라 **「확인해 보세요」**로 적는다.
 *
 * ★2026-10-01 — 이 파일이 «거짓말»이 되어 있었다(조각 `ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`)★
 * 그 뒤 세 조각이 서버와 화면을 고쳤다 ::
 *   · `eff8c4297` — `auth_service.resolve_login_user` 로 **로그인 칸이 이메일도 받는다**.
 *   · `da233ea78` — `reset-by-phone` 두 라우트도 **같은 눈**이 되었다.
 *   · `25a875046` — 이 앱의 로그인 칸 이름표가 **「아이디 또는 이메일」**이 되었다
 *     (`lib/loginIdInput.LOGIN_ID_LABEL` · `LoginScreen.tsx:164`).
 * 그런데 이 안내는 **그대로 「로그인은 이메일이 아니라 아이디로만 됩니다 — 이메일
 * 주소로는 들어오실 수 없습니다.」** 라고 적고 있었다. 즉 **같은 화면**에서 칸은
 * 「아이디 또는 이메일」이라 하고, 그 옆 안내는 「이메일로는 안 된다」고 했다 —
 * 아이디를 잊은 고객이 **되던 일을 안 된다고 믿고 상담으로 밀려났다**(§178).
 * 이 조각은 그 줄을 **반대로** 적는다. 새 라우트 0개 · 새 주소 0개 · 새 정책 0벌.
 */

// ★확장자를 적는다★ 이 파일은 `node --test` 가 **타입만 걷어내고 그대로** 부르므로
// (`__tests__/loginRecoveryGuide.contract.test.mjs`) 확장자 없는 상대경로는 못 찾는다.
// tsconfig 가 `allowImportingTsExtensions` 라 타입검사·vite 빌드는 둘 다 그대로다.
import { LOGIN_ID_LABEL } from "./loginIdInput.ts";

/**
 * 고객센터 번호 — 제품 한 벌(`instance_manager.SUPPORT_PHONE`)과 글자까지 같다.
 * 이 앱에서 번호를 말하는 자리는 이 상수만 쓴다(시험이 못 박는다).
 *
 * ★옛 대표번호(1533-3151)를 치웠다(2026-10-18 · 토니 지시)★ 제품 전역의
 * 대표번호를 전부 없애면서, 백엔드 `instance_manager.SUPPORT_PHONE` 이 먼저
 * 바뀐 그 번호로 맞춘다 — 여기는 로그인을 못 하는 고객이 갈 수 있는 길
 * 가운데 하나라 «꼭 번호가 있어야 하는» 자리다.
 */
export const SUPPORT_PHONE = '010-4694-5203'

/** 홈페이지 1:1 상담 — 계정 문의는 「기타」 칩이다(요금·결제는 `cat=pricing`). */
export const RECOVERY_CONSULT_URL =
  'https://alphakai.cafe24.com/consult.php?cat=other'

/** 네이버 톡톡 — 이 앱이 이미 쓰는 주소(`App.tsx:334`). 로그인 없이 닿는다. */
export const RECOVERY_TALK_URL = 'https://talk.naver.com/ct/w4p219'

/** 폰 앱 로그인 화면에 실재하는 재설정 손잡이의 이름(`alpha-mobile/app/login.tsx`). */
export const MOBILE_RESET_SCREEN_NAME = '비밀번호 찾기'

/** 그 화면의 휴대폰 갈래 탭 이름(`alpha-mobile/src/lib/passwordResetForm.RESET_PHONE_TAB_NAME`). */
export const MOBILE_RESET_PHONE_TAB_NAME = '휴대폰 본인확인'

/** 무엇을 잊었는가. 화면의 두 손잡이가 각각 하나씩 집는다. */
export type RecoveryKind = 'id' | 'password'

export interface LoginRecoveryGuide {
  /** 어느 손잡이에서 열렸는가. */
  kind: RecoveryKind
  /** 창 제목 — 화면의 손잡이 글자와 같은 이름으로 적는다. */
  heading: string
  /** 앱이 못 하는 일을 있는 그대로. 원인을 짓지 않는다. */
  title: string
  /** 무엇을 하면 되는지. 한 줄씩. 위가 값이 크다. */
  lines: string[]
  /** 홈페이지 1:1 상담. 항상 있다(주소가 상수라서). */
  cta: { label: string; url: string }
  /** 네이버 톡톡 상담. 항상 있다. */
  talk: { label: string; url: string }
  /** 고객센터 번호 한 줄. */
  phoneText: string
  /** 전화 손잡이. */
  telHref: string
}

/** 두 갈래가 함께 쓰는 마지막 줄 — 사람에게 넘기는 자리. */
const HUMAN_LINE =
  '그래도 안 되시면 본인확인이 필요한 일이라 이 화면에서는 처리할 수 없습니다 — 아래 창구로 문의해 주세요.'

/**
 * 「아이디 찾기」·「비밀번호 찾기」를 눌렀을 때 고객이 읽는 것 한 벌.
 *
 * 화면은 이 함수 하나만 부른다 — `if` 를 화면에 흩어 두지 않는다.
 */
export function loginRecoveryGuide(kind: RecoveryKind): LoginRecoveryGuide {
  const forId = kind === 'id'
  return {
    kind,
    heading: forId ? '아이디 찾기' : '비밀번호 찾기',
    title: forId
      ? '이 화면에서 아이디를 찾아 드리는 길은 아직 없습니다.'
      : '이 화면에서 비밀번호를 다시 정하는 자리는 아직 없습니다.',
    lines: forId
      ? [
          `아이디를 잊으셨어도 가입하실 때 적으신 이메일 주소로 로그인하실 수 있습니다 — 위 「${LOGIN_ID_LABEL}」 칸에 이메일을 그대로 넣어 보세요.`,
          '가입하실 때 받으신 안내(환영 메일·앱 알림)에 「아이디」가 적혀 있는지 먼저 확인해 주세요.',
          HUMAN_LINE,
        ]
      : [
          `알파시스템 휴대폰 앱에는 이 길이 있습니다 — 로그인 화면의 「${MOBILE_RESET_SCREEN_NAME}」에서 「${MOBILE_RESET_PHONE_TAB_NAME}」으로 비밀번호를 직접 정하실 수 있습니다(「${LOGIN_ID_LABEL}」과 휴대폰 번호가 필요합니다).`,
          '아이디를 모르셔도 됩니다 — 그 칸에는 가입하실 때 적으신 이메일 주소도 넣으실 수 있습니다.',
          HUMAN_LINE,
        ],
    cta: { label: '1:1 상담으로 문의하기', url: RECOVERY_CONSULT_URL },
    talk: { label: '네이버 톡톡 상담', url: RECOVERY_TALK_URL },
    phoneText: `고객센터 ${SUPPORT_PHONE}`,
    telHref: `tel:${SUPPORT_PHONE}`,
  }
}
