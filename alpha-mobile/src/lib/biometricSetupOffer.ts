/**
 * 첫 로그인 뒤 «지문/Face ID 로 들어오시겠어요?» 를 물을지, 그리고 뭐라고 물을지.
 *
 * ── 왜 이 파일이 생겼나 ────────────────────────────────────────────────────
 * 2026-09-16 실측(grep). `showBiometricSetupPromptIfNeeded()` 를 **부르는 곳이
 * 0곳**이었다. 즉 이 팝업은 코드에만 있고 고객에게는 **한 번도 뜬 적이 없다.**
 * 생체 로그인을 켜는 길은 설정 화면 깊숙한 토글 하나뿐이어서, 고객은 이 기능이
 * 있는 줄도 모른 채 매번 아이디와 비밀번호를 넣고 있었다.
 *
 * ★그냥 부르기만 하면 안 됐다★ 종전 함수는 켠 뒤 `setBiometricEnabled(true)` 만
 * 하고 **refresh 토큰을 넣지 않았다.** 그러면 켜지기만 하고 다음 로그인 화면에서
 * 되살릴 것이 없어 `no-token` 으로 멎는다 — 방금 고친 「켜면 반드시 실패한다」가
 * 그대로 되돌아온다. 그래서 «물어도 되는 조건»에 **지금 손에 refresh 토큰이
 * 있는가** 를 넣었다(아래 `no-token`).
 *
 * 여기 두는 것은 **판단과 문구**뿐이다(import 0개). 인증창·SecureStore 는 부르는
 * 쪽(`app/login.tsx` · `src/services/biometric.ts`)이 한다.
 */

/** 왜 물었는가 / 왜 안 물었는가. */
export type BiometricOfferDecision =
  /** 물어도 된다. */
  | 'offer'
  /** 기기가 지원하지 않거나 등록된 지문/얼굴이 없다. */
  | 'unavailable'
  /** 이미 켜 둔 사람이다 — 두 번 묻지 않는다. */
  | 'already-on'
  /**
   * 지금 넣어 줄 refresh 토큰이 없다(서버가 안 줬거나 「자동 로그인」이 꺼진 회).
   * ★이 회에 물으면 안 된다★ 켜 봐야 되살릴 것이 없어 다음 로그인 화면에서
   * 반드시 멎는다. 설정 화면의 토글은 그대로 남아 있으니 길이 막히는 것도 아니다.
   */
  | 'no-token'
  /** 이미 한 번 물었고 고객이 「나중에」를 골랐다 — 매번 묻는 팝업은 잔소리다. */
  | 'already-asked';

export function biometricSetupOffer(input: {
  available: boolean;
  enabled: boolean;
  alreadyAsked: boolean;
  hasRefreshToken: boolean;
}): BiometricOfferDecision {
  if (!input.available) return 'unavailable';
  if (input.enabled) return 'already-on';
  // ★`alreadyAsked` 보다 먼저 본다★ 토큰이 없어 못 묻는 회를 「물어봤다」로
  //   적어 버리면 단 한 번뿐인 기회를 묻지도 않고 태운다.
  if (!input.hasRefreshToken) return 'no-token';
  if (input.alreadyAsked) return 'already-asked';
  return 'offer';
}

export function shouldOfferBiometricSetup(input: {
  available: boolean;
  enabled: boolean;
  alreadyAsked: boolean;
  hasRefreshToken: boolean;
}): boolean {
  return biometricSetupOffer(input) === 'offer';
}

/**
 * 묻는 말. ★무엇이 좋아지는지를 적는다★ 「설정하시겠습니까?」만으로는 고객이
 * 무엇을 켜는지 몰라 그냥 닫는다. 그리고 **나중에도 켤 수 있다**고 반드시 적는다 —
 * 지금이 마지막 기회처럼 보이면 잘 모르는 채로 켜게 된다.
 */
export function biometricSetupOfferText(
  biometricType = '생체인증',
  opts?: {
    /**
     * 「물어봤다」를 이 기기에 **못 찍었다**(SecureStore 쓰기 실패).
     * ★그러면 다음 로그인에 같은 팝업이 또 뜬다★ 잔소리로 보이지 않게 그 사실을
     * 한 줄 적는다(§178). 안 주면 종전과 **한 글자도 다르지 않다**.
     */
    askedMarkFailed?: boolean;
  },
): {
  title: string;
  message: string;
  enable: string;
  later: string;
} {
  return {
    title: `${biometricType}으로 로그인`,
    message:
      `다음부터는 아이디와 비밀번호 대신 ${biometricType}으로 바로 들어올 수 있습니다.\n` +
      '이 기기에만 저장되며, 설정 화면에서 언제든 켜고 끌 수 있습니다.' +
      (opts?.askedMarkFailed
        ? '\n이 기기에 「물어봤다」를 남기지 못했습니다 — 다음에 로그인할 때 또 여쭐 수 있습니다.'
        : ''),
    enable: '켜기',
    later: '나중에',
  };
}

/** 켜기를 누른 뒤 실제로 어떻게 끝났는가. */
export type BiometricSetupOutcome =
  /** 켜졌고 되살릴 토큰까지 넣었다 — 다음 로그인부터 실제로 된다. */
  | 'saved'
  /** 확인용 인증창에서 지문이 맞지 않았거나 취소했다. */
  | 'auth-failed'
  /** 누르는 사이에 토큰이 사라졌다(로그아웃 등). */
  | 'no-token'
  /**
   * 들고 있던 토큰을 **이 기기 저장처에 넣지 못했다**(SecureStore 쓰기 실패 등).
   * ★`no-token` 과 갈라 둔다(§178)★ 「다시 로그인하라」고 말하면 고객은 멀쩡한
   * 세션을 끊고 다시 들어와도 같은 곳에서 또 멎는다 — 다시 로그인해서 될 일이
   * 아니다. 우리가 아는 것은 «저장에 실패했다» 하나뿐이다.
   */
  | 'store-failed';

/**
 * ★「켜졌습니다」로 뭉뚱그리지 않는다(§178)★ 켜지기만 하고 안 되는 상태를
 * 「켜졌다」고 적은 것이 바로 앞 회차가 고친 결함이었다.
 */
export function biometricSetupResultNote(
  outcome: BiometricSetupOutcome,
  biometricType = '생체인증',
  reason?: string | null,
): string {
  switch (outcome) {
    case 'saved':
      return `켰습니다. 다음에 로그인할 때부터 ${biometricType}으로 들어올 수 있습니다.`;
    case 'auth-failed':
      return `${biometricType} 확인이 되지 않아 켜지 않았습니다${why(reason)}. 설정 화면에서 다시 켤 수 있습니다.`;
    case 'no-token':
      return `지금은 켤 수 없습니다. 다시 로그인한 뒤 설정 화면에서 켜 주세요.`;
    case 'store-failed':
      return `이 기기에 안전하게 저장하지 못해 켜지 않았습니다${why(reason)}. 잠시 뒤 다시 시도해 주세요.`;
  }
}

/**
 * 사유 조각. ★안 준 회에는 한 글자도 안 붙는다(§178)★
 *
 * ★왜 `store-failed`·`auth-failed` 에만 자리를 뒀나★ 남은 둘은 사유가 이미 «값»
 * 이다 — 밀 토큰이 없었다(`no-token`) · 됐다(`saved`). 저장 실패와 확인 실패만은
 * 밑에서 올라온 예외가 사유를 들고 있는데(SecureStore 쓰기 실패 · 키스토어 잠김 ·
 * 네이티브 모듈 없음) 여태 그것을 **버렸다.** 고객이 문의할 때 그 한 줄이 유일한
 * 단서다 — 조회 쪽(`biometricSettingsState.failNote`)은 이미 같은 규칙으로 적고
 * 있고, 쓰기 쪽만 안 적고 있었다.
 *
 * ★`auth-failed` 에 자리를 «나중에» 준 이유(2026-09-19, 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ¹ᵇ)★
 * 「지문이 안 맞았다」와 「지문을 물어보다 멎었다」는 **같은 말을 들을 자리가
 * 아니다.** 앞쪽은 고객이 다시 대면 되고, 뒤쪽은 기기·모듈 문제라 다시 대도
 * 같은 곳에서 멎는다. 사유를 안 주면 종전과 한 글자도 다르지 않다(§178).
 */
function why(reason?: string | null): string {
  const r = (reason ?? '').trim();
  return r ? ` — ${r}` : '';
}

/* ── 저장처에 «밀어 넣은 결과» ─────────────────────────────────────────────
   ★왜 참/거짓이 모자랐나(2026-09-16, 조각 ᵇⁱᵒ-c²)★
   `auth.pushSecureRefreshNow()` 는 여태 `false` 하나만 돌려줬다. 그래서
   `app/login.tsx` 는 「밀 토큰이 아예 없다」와 「들고는 있는데 못 넣었다」를
   못 갈라, 둘 다 `no-token` 문구로 적었다 —
   「다시 로그인한 뒤 설정 화면에서 켜 주세요」.
   ★그 말이 틀린 회가 있다★ 키체인이 잠겨 못 넣은 회에는, 고객이 시키는 대로
   로그아웃하고 다시 들어와도 **같은 자리에서 또 멎는다.** 멀쩡한 세션만 버린다.
   설정 화면은 앞에 `hasStoredRefreshToken()` 을 한 번 더 물어 갈랐는데, 그러면
   같은 것을 두 번 읽는 «길 두 벌» 이 된다(조각 ᵇⁱᵒ-c 가 한 벌로 모은 그 길이다).
   그래서 통로 자체가 사유를 돌려주게 하고, 두 화면이 그 하나만 본다. */

/** `pushSecureRefreshNow()` 가 돌려주는 사유. */
export type SecureRefreshPushResult =
  /** 들고 있던 refresh 토큰을 저장처에 넣었다. */
  | 'stored'
  /** 밀 토큰이 아예 없다 — 저장처를 부르지도 않았다. */
  | 'no-token'
  /**
   * 토큰은 있는데 저장처가 받지 못했다(SecureStore 쓰기 실패·키체인 잠김),
   * 또는 저장처가 아직 안 꽂혔다.
   * ★둘을 더 안 가르는 이유★ 고객이 할 일이 같다(잠시 뒤 다시). 안 꽂힌 쪽은
   *   고객이 손쓸 수 있는 것이 아니라 우리 배선 결함이다 — 갈라 적어도 고객의
   *   다음 동작이 달라지지 않는다.
   */
  | 'store-failed';

/**
 * 민 결과를 고객에게 적을 말로 옮긴다.
 * ★`'stored'` 를 `'saved'` 로 «갈아 주는» 자리다★ 두 이름이 같았으면 이 함수도
 *   필요 없다. 저장처의 말(`stored`)과 고객에게 적는 말(`saved`)은 다른 어휘다.
 */
export function secureRefreshPushOutcome(
  result: SecureRefreshPushResult,
): BiometricSetupOutcome {
  switch (result) {
    case 'stored':
      return 'saved';
    case 'no-token':
      return 'no-token';
    case 'store-failed':
      return 'store-failed';
  }
}
