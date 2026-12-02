// 폰 가입 화면의 휴대폰 본인인증 — 「무엇을 누를 수 있고 무엇이 열리는가」
//   (2026-10-01, 조각 `ᵈʳᵛ-ᵖʰᵛᵒᵈᵈ`)
//
// ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
// 백엔드 `_trial_signup_core`(`alpha-backend/app/api/routes/auth.py:147`)는
// **실 SMS provider 키가 설정된 배포에서만** 이 문을 닫는다 ::
//
//     if sms_service.is_configured() and not _is_phone_verified(db, phone_norm):
//         raise HTTPException(403, "휴대폰 본인인증을 먼저 완료해주세요.")
//
// 그 문을 지나는 길은 `POST /api/auth/phone-verify/request` → `/confirm` 뿐이고,
// PC 가입 창은 그 둘을 부른다(`alpha-desktop/src/api/backend.ts:444·447` ·
// `components/login/TrialSignupModal.tsx:64·75`).
// ★폰에는 그 호출이 0곳이었다★ — `git grep phone-verify alpha-mobile` = **0건**.
// 그래서 회장님이 `.env` 에 SMS 키를 넣는 순간 **폰 가입은 전원 403** 이 되고,
// 고객은 이름·아이디·휴대폰·비밀번호·약관을 다 채운 뒤에 **앱 어디에도 없는**
// 인증을 하라는 말을 읽는다. 한쪽(PC)이 이미 고친 자국이라 정책이 아니라 누락이다.
//
// ★새 정책·새 한도를 만들지 않는다★ 최소 자릿수(10)·버튼 이름 세 개·인증완료 줄은
// PC 가입 창이 **이미 쓰는 그것 그대로** 옮긴 것이다(`TrialSignupModal.tsx:206~235`).
// 두 기기가 같은 문을 다르게 설명하면 고객이 기기를 의심한다.
//
// ★화면을 막지 않는다(§178)★ 인증을 안 해도 [가입하기] 는 그대로 산다. mock 배포
// (키 미설정)에서는 위 게이트가 **적용되지 않으므로** 인증 없이도 가입이 되고,
// 그때 인증을 강제하면 들어갈 수 있는 고객을 우리가 막는 것이 된다. 어느 쪽인지는
// 서버만 알고, 서버는 그것을 **응답으로 말해 준다** — 우리는 그 말을 옮길 뿐이다.

import { signupResendLabel, signupResendReady } from './signupPhoneResend';

/** 인증이 어디까지 갔는가. 화면 상태는 이 셋뿐이다. */
export type PhoneVerifyStage = 'idle' | 'sent' | 'verified';

/** PC 가입 창과 같은 값 — 이 자릿수 미만이면 [인증번호 받기] 를 못 누른다. */
export const PHONE_VERIFY_MIN_DIGITS = 10;

export interface PhoneVerifyView {
  /** [인증번호 받기] / [재발송] / [재발송 (N초 후 가능)] / [인증완료] */
  buttonLabel: string;
  /** 버튼을 누를 수 있는가. 번호가 짧거나·진행 중이거나·이미 끝났거나·쿨다운이면 못 누른다. */
  buttonEnabled: boolean;
  /** 인증번호 입력칸과 [확인] 을 여는가. */
  codeOpen: boolean;
  /** 인증이 끝났음을 알리는 줄. 끝나지 않았으면 `null` — 위장하지 않는다. */
  doneText: string | null;
}

/** 인증번호 입력칸 옆 버튼 이름. */
export const PHONE_VERIFY_CONFIRM_LABEL = '확인';

/**
 * 가입 화면이 그릴 것 한 벌.
 *
 * @param stage 지금까지 간 데까지.
 * @param phone 고객이 적은 그대로(하이픈·공백 포함). 여기서 숫자만 센다.
 * @param busy 발송/확인 요청이 날아가 있는 중인가.
 * @param resendLeft [재발송] 쿨다운이 끝나기까지 남은 초(서버가 말해 준 수 ·
 *   `signupPhoneResend.signupResendCooldownSec`). 0 이면 종전과 ★한 글자도 같다★ —
 *   이 칸을 안 주는 부르는 자리는 손댈 것이 0줄이다.
 */
export function phoneVerifyView(
  stage: PhoneVerifyStage,
  phone: string,
  busy: boolean,
  resendLeft: number = 0,
): PhoneVerifyView {
  const digits = (phone ?? '').replace(/\D/g, '');
  const verified = stage === 'verified';
  const longEnough = digits.length >= PHONE_VERIFY_MIN_DIGITS;
  // ★쿨다운은 ⟪보낸 뒤⟫ 에만 있는 일이다★ 아직 한 통도 안 보낸 `idle` 에서 남은 초를
  //   들고 와 [인증번호 받기] 를 잠그면, 종전에 열려 있던 앞문을 우리가 닫는 것이 된다.
  const cooling = stage === 'sent' && !signupResendReady(resendLeft, busy);

  return {
    buttonLabel: verified
      ? '인증완료'
      : stage === 'sent'
        ? signupResendLabel(resendLeft)
        : '인증번호 받기',
    buttonEnabled: !busy && !verified && longEnough && !cooling,
    codeOpen: stage === 'sent',
    doneText: verified ? '✓ 휴대폰 본인인증 완료' : null,
  };
}

/**
 * 백엔드가 「인증을 먼저 하라」고 막은 회인가 — `auth.py:147` 의 403 이다.
 *
 * ★이 판정이 필요한 까닭★ 인증을 건너뛰고 [가입하기] 를 누른 고객은 그 403 을
 * 만난다. 그 말(「휴대폰 본인인증을 먼저 완료해주세요.」)은 **어디서 하는지**를
 * 말하지 않아서, 폰에 인증 버튼이 생긴 뒤에도 고객은 그것을 못 찾을 수 있다.
 * 이 회에만 **같은 화면 안의 그 버튼**을 가리킨다.
 *
 * ★상태코드만으로 갈라도 안 되고 문장만으로 갈라도 안 된다★ 같은 가입 요청이 내는
 * 403 이 이것뿐이라고 우리가 못 박을 수 없고(백엔드가 나중에 늘릴 수 있다),
 * 문장은 백엔드가 고칠 수 있다. 그래서 **둘 중 하나라도 맞으면** 이 안내를 붙이고,
 * 원래 서버 문장은 지우지 않는다(§178 — 서버가 한 말을 우리가 가리지 않는다).
 */
export function isPhoneVerifyRequiredFailure(
  detail: string | null | undefined,
  status?: number | null,
): boolean {
  const msg = (detail ?? '').replace(/\s+/g, '');
  if (msg.includes('휴대폰본인인증') && msg.includes('먼저')) return true;
  return status === 403 && msg.includes('본인인증');
}

/** 위 회에 덧붙이는 한 줄 — 있는 버튼만 가리킨다. */
export const PHONE_VERIFY_REQUIRED_ACTION_TEXT =
  '휴대폰 번호 칸 옆 [인증번호 받기] 를 눌러 인증을 먼저 끝내 주세요.';

/*
 * ★`verified` 뒤 403 을 또 만나면 이 화면은 되돌아갈 길이 0곳이었다★
 * (2026-10-24, 조각 `ᵈʳᵛ-ˢᵘᵖᵛʳᶠᵉˣᵖ` ㊁ — PC `signupPhoneVerifyExpiry.ts` 가 같은
 * 403 에 이미 쓰는 길을 폰에도 연다)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★ 서버는 본인인증을 30분만
 * 인정한다(`alpha-backend/app/api/routes/auth.py:703` `within_min=30`). 그 창을
 * 넘기고 [가입하기] 를 누르면 서버는 403 「휴대폰 본인인증을 먼저 완료해주세요.」를
 * 또 낸다. 그런데 화면의 `verifyStage` 는 여전히 `'verified'` 라 ::
 *   · 연락처 칸이 `editable={verifyStage !== 'verified'}` 로 잠겨 있고
 *   · [인증번호 받기] 도 `buttonEnabled`(`!verified` 를 본다) 로 잠겨 있다
 * — 안내가 가리키는 바로 그 버튼을 고객이 누를 수 없다. `signup.tsx` 의 catch
 * 분기가 `onChangePhone` 과 같은 네 칸(`setVerifyStage('idle')`·`setCode('')`·
 * `setVerifyErr('')`·`setResendLeft(0)`)을 되돌려 다시 연다 — 아래 시험은 그
 * 되돌린 상태(`'idle'`)가 실제로 버튼을 다시 여는지를 `phoneVerifyView` 로 센다.
 */
