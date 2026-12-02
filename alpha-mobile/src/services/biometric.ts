/**
 * 생체인증 서비스 (expo-local-authentication + expo-secure-store)
 * - Face ID / 지문 인식 지원
 * - 첫 로그인 후 "생체인증 설정할까요?" 를 한 번만 묻기 위한 상태 저장
 * - SecureStore에 Refresh Token 암호화 저장
 */
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const BIOMETRIC_ENABLED_KEY = 'biometric_enabled';
const REFRESH_TOKEN_KEY = 'alpha_refresh_token';
const BIOMETRIC_PROMPT_SHOWN_KEY = 'biometric_prompt_shown';

// ──────────────────────────────────────────────────────────────────────────────
// 디바이스 지원 여부 확인
// ──────────────────────────────────────────────────────────────────────────────
export async function isBiometricAvailable(): Promise<boolean> {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  if (!hasHardware) return false;

  const isEnrolled = await LocalAuthentication.isEnrolledAsync();
  return isEnrolled;
}

export async function getBiometricType(): Promise<string> {
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
    return 'Face ID';
  }
  if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
    return '지문 인식';
  }
  return '생체인증';
}

// ──────────────────────────────────────────────────────────────────────────────
// 생체인증 ON/OFF 상태 관리
// ──────────────────────────────────────────────────────────────────────────────
export async function isBiometricEnabled(): Promise<boolean> {
  const val = await SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY);
  return val === 'true';
}

export async function setBiometricEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, enabled ? 'true' : 'false');
}

// ──────────────────────────────────────────────────────────────────────────────
// Refresh Token 암호화 저장/조회/삭제
// ──────────────────────────────────────────────────────────────────────────────
export async function saveRefreshToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function deleteRefreshToken(): Promise<void> {
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}

// ──────────────────────────────────────────────────────────────────────────────
// 생체인증 실행
// ──────────────────────────────────────────────────────────────────────────────
export async function authenticateWithBiometrics(): Promise<boolean> {
  const available = await isBiometricAvailable();
  if (!available) return false;

  const biometricType = await getBiometricType();

  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: `${biometricType}으로 로그인`,
    cancelLabel: '취소',
    disableDeviceFallback: false,
    fallbackLabel: 'PIN 입력',
  });

  return result.success;
}

// ──────────────────────────────────────────────────────────────────────────────
// 첫 로그인 후 「켜시겠어요?」를 이미 물었는가
// ──────────────────────────────────────────────────────────────────────────────
/**
 * ★여기 있던 `showBiometricSetupPromptIfNeeded()` 를 걷어냈다★ (2026-09-16)
 *   ⑴ **부르는 곳이 0곳**이었다 — 코드에만 있고 고객에게는 한 번도 안 떴다.
 *   ⑵ 그냥 부를 수도 없었다. 「설정」갈래가 `setBiometricEnabled(true)` 만 하고
 *      **refresh 토큰을 안 넣었다.** 켜지기만 하고 다음 로그인에서 되살릴 것이
 *      없어 반드시 멎는다 — 바로 앞 회차가 고친 「켜면 반드시 실패한다」가
 *      그대로 되돌아온다.
 *   ⑶ 「이미 켜 둔 사람인가」를 안 봐서, 설정에서 켠 고객에게도 또 물었다.
 *   ⑷ 답을 듣기 **전**에 「물어봤다」를 찍어, 답하지 않고 넘어간 회의 단 한 번뿐인
 *      기회가 그냥 탔다.
 *   물을지 말지의 판단과 문구는 `src/lib/biometricSetupOffer.ts`(순수·시험 있음)로
 *   옮겼고, 실제로 묻고 켜는 것은 `app/login.tsx` 가 한다. 여기 남는 것은
 *   「물었다」는 사실의 저장뿐이다.
 */
export async function hasAskedBiometricSetup(): Promise<boolean> {
  const shown = await SecureStore.getItemAsync(BIOMETRIC_PROMPT_SHOWN_KEY);
  return shown === 'true';
}

export async function markBiometricSetupAsked(): Promise<void> {
  await SecureStore.setItemAsync(BIOMETRIC_PROMPT_SHOWN_KEY, 'true');
}

export async function resetBiometricPrompt(): Promise<void> {
  await SecureStore.deleteItemAsync(BIOMETRIC_PROMPT_SHOWN_KEY);
}

// ──────────────────────────────────────────────────────────────────────────────
// 생체인증 로그인 (저장된 토큰 복원)
// ──────────────────────────────────────────────────────────────────────────────
export async function loginWithBiometrics(): Promise<string | null> {
  const enabled = await isBiometricEnabled();
  if (!enabled) return null;

  const authenticated = await authenticateWithBiometrics();
  if (!authenticated) return null;

  return getRefreshToken();
}

const biometricService = {
  isAvailable: isBiometricAvailable,
  getType: getBiometricType,
  isEnabled: isBiometricEnabled,
  setEnabled: setBiometricEnabled,
  saveRefreshToken,
  getRefreshToken,
  deleteRefreshToken,
  authenticate: authenticateWithBiometrics,
  loginWithBiometrics,
  hasAskedSetup: hasAskedBiometricSetup,
  markSetupAsked: markBiometricSetupAsked,
  resetPrompt: resetBiometricPrompt,
};

export default biometricService;
