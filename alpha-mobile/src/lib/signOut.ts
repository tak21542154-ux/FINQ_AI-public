/**
 * signOut — 「나가는 길」 한 벌 · 폰 (2026-09-30, 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ¹)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★ `src/ui/TopHeader.tsx` 의 문밖
 * 아이콘은 `onPress={props.onLogout}` 이고, 그 칸을 넘기는 호출부는 **0곳**이다
 * (`app/(tabs)/_layout.tsx:57` 이 넘기는 것은 `notificationUnread` 한 칸뿐 —
 * `headerActionRoutes.test.ts` 의 census 가 못 박고 있다). 그래서 고객은 다섯 탭
 * (홈·시스템·계좌·정보·시세) **전부**에서 그 아이콘을 눌러도 로그아웃되지 않고,
 * 설정 화면까지 들어가 스스로 찾아야 했다.
 *
 * ★그런데 그 길을 헤더에 «베껴 쓰면 두 벌로 갈린다»★ 설정의 로그아웃은 한 줄이
 * 아니다 :: 확인 물음 → 서버 세션 끝내기(접속기록 「로그아웃」 한 줄이 여기 달려
 * 있다 · `store/auth.logout`) → 저장해 둔 로그인 정보 지우기 → 로그인 화면.
 * 베껴 쓰면 확인 문구도, 뒷정리 순서도, 멎었을 때 낼 말도 두 벌이 된다.
 * 그래서 **한 벌로 떼어** 양쪽이 같은 것을 부르게 한다.
 *
 * ★이 파일은 React·expo-router·AsyncStorage 를 모른다★ 걸음(`SignOutSteps`)과
 * 화면(`alert`·`goToLogin`)을 **받아서** 쓴다. 실제 배선은 `appSignOutSteps.ts`
 * 한 곳에만 있다 — 그래서 이 판정은 그대로 시험할 수 있다.
 */
import { signOutCleanupNote, type SignOutCleanup } from './biometricSettingsState';

/** 로그인 화면. ★글자로 두 번 적지 않는다★ 부르는 쪽은 이 상수를 가져다 쓴다. */
export const LOGIN_PATH = '/login';

/* ── 고객이 읽는 글자 — ★새 어휘 0글자★ 설정 화면이 쓰던 것 그대로다 ─────────── */
export const SIGN_OUT_TITLE = '로그아웃';
export const SIGN_OUT_CONFIRM_BODY = '로그아웃하시겠습니까?';
export const SIGN_OUT_CANCEL_LABEL = '취소';
export const SIGN_OUT_OK_LABEL = '로그아웃';
export const SIGN_OUT_NOTE_OK_LABEL = '확인';

/**
 * 나가는 길의 «뒷정리» 두 걸음 — 부르는 쪽이 넘긴다.
 *
 * ★왜 받아 쓰나★ 이 파일이 `store/auth` 를 직접 끌어오면 시험이 AsyncStorage·
 * SecureStore·소켓까지 세워야 한다. 배선은 `appSignOutSteps` 한 곳에만 둔다.
 */
export type SignOutSteps = {
  /** 서버 세션을 끝내고 이 기기의 로그인 기록을 지운다(`auth.logout`). */
  endSession: () => Promise<unknown>;
  /** 저장해 둔 로그인 정보를 지운다(`biometricService.deleteRefreshToken`). */
  clearStoredLogin: () => Promise<unknown>;
  /**
   * 생체인증이 켜져 있는가 — **멎었을 때 낼 말이 갈린다**(`signOutCleanupNote`).
   * 안 넘기면 안 읽는다(`null` = 못 읽었다 · §178 — 모르면 모른다고 적는다).
   */
  readBiometricEnabled?: () => Promise<boolean | null>;
};

/**
 * 두 걸음을 **각자** 받아 낸다 — 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ 가 세운 규칙 그대로다.
 * ★무슨 일이 있어도 던지지 않는다★ 부르는 쪽은 이 값을 보고 말만 고르고,
 * 화면 이동은 그대로 한다.
 * ★뒤 걸음을 «앞이 멎어도» 한다★ 서버 토큰 폐기가 실패해도 이 기기에 남은
 * 로그인 정보는 지우는 편이 안전하다(접근을 줄이는 쪽이다).
 */
export async function runSignOutCleanup(steps: SignOutSteps): Promise<SignOutCleanup> {
  const failed: SignOutCleanup = {};
  try { await steps.endSession(); } catch (e) { failed.session = e ?? new Error('알 수 없는 오류'); }
  try {
    await steps.clearStoredLogin();
  } catch (e) {
    failed.storedLogin = e ?? new Error('알 수 없는 오류');
  }
  return failed;
}

/**
 * 「생체인증을 켜 두었는가」를 정한다. 넘어온 값이 있으면 **그것이 이긴다**(설정
 * 화면은 이미 알고 있다). 없으면 읽어 보고, 읽지 못하면 `null` 이다.
 */
export async function resolveBiometricEnabled(
  deps: { biometricEnabled?: boolean | null } & SignOutSteps,
): Promise<boolean | null> {
  if (deps.biometricEnabled !== undefined) return deps.biometricEnabled;
  if (!deps.readBiometricEnabled) return null;
  try {
    return await deps.readBiometricEnabled();
  } catch {
    return null;   // ★모르면 모른다고 둔다 — 안내는 두루뭉술해지지만 거짓이 아니다(§178)
  }
}

/** 확인 물음에 띄울 버튼 한 줄 — 화면 라이브러리를 안 쓰고 값으로만 적는다. */
export type SignOutButton = {
  text: string;
  style?: 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
};

export type ConfirmSignOutDeps = SignOutSteps & {
  /** `Alert.alert` 꼴. */
  alert: (title: string, message?: string, buttons?: SignOutButton[]) => void;
  /** 로그인 화면으로. `router.replace(LOGIN_PATH)` 꼴. */
  goToLogin: () => void;
  /** 생체인증이 켜져 있는가를 **이미 알고 있으면** 넘긴다(설정 화면). */
  biometricEnabled?: boolean | null;
};

/**
 * 물어보고 → 뒷정리하고 → 무슨 일이 있어도 로그인 화면으로.
 *
 * ★뒷정리가 멎어도 나가는 길은 막지 않는다★ 종전 설정 화면의 동작 그대로다 —
 * 못 한 것만 사실대로 한 줄 띄우고(알림은 콜백 없이 뜬다), 이동은 그 뒤에 한다.
 */
export function confirmSignOut(deps: ConfirmSignOutDeps): void {
  deps.alert(SIGN_OUT_TITLE, SIGN_OUT_CONFIRM_BODY, [
    { text: SIGN_OUT_CANCEL_LABEL, style: 'cancel' },
    {
      text: SIGN_OUT_OK_LABEL,
      style: 'destructive',
      onPress: async () => {
        const failed = await runSignOutCleanup(deps);
        const note = signOutCleanupNote(failed, await resolveBiometricEnabled(deps));
        if (note) deps.alert(SIGN_OUT_TITLE, note, [{ text: SIGN_OUT_NOTE_OK_LABEL }]);
        deps.goToLogin();
      },
    },
  ]);
}
