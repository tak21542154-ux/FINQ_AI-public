/**
 * 세션 refresh 토큰의 OS 키링(Keychain/Keystore) 사본 — 추가 방어선 하나.
 *
 * ★보안감사 발견(2026-11-02)★ `src/store/auth.ts`의 주 저장처는 여전히
 * `AsyncStorage`(암호화 안 됨)다. 이 파일을 추가한다고 그 저장처가 없어지지는
 * 않는다 — 루팅된 기기·ADB 백업으로 AsyncStorage를 읽으면 여전히 평문 토큰이
 * 나온다. 전면 이전(주 저장처를 SecureStore로 바꾸는 일)은 `auth.session.test.ts`의
 * "바꾸지 «않은» 것 — 되돌림 방지" 가드(저장 키를 바꾸면 기존 고객이 통째로
 * 로그아웃된다)와 정면으로 부딪혀 별도 결정이 필요하다고 토니에게 보류했다.
 *
 * 여기는 그 전면 이전 없이 더할 수 있는 조각만 담는다 — OS 키링에 사본을 하나
 * **항상** 남겨서, 나중에 "AsyncStorage 평문 자취를 지운다"는 결정이 내려지면
 * 그때는 이미 모든 세션이 이 금고에도 들어있는 상태에서 시작하게 한다.
 *
 * ★생체인증의 SecureStore 슬롯(`src/services/biometric.ts`)과 **다른 키**를
 * 쓴다★ 그 슬롯은 "토큰이 있으면 생체인증을 켠 적이 있다"는 가정 위에 설정화면의
 * "꺼져 있는데 로그인 정보가 남았다" 경고(`biometricSettingsState.ts`의
 * `leftover`)가 서 있다. 여기서 같은 키에 생체 토글과 무관하게 항상 쓰면 그
 * 경고가 생체인증을 한 번도 안 켠 고객 전부에게 설정 화면을 열 때마다 뜬다 —
 * 그래서 같은 슬롯을 건드리지 않고 새 키를 둔다. 지금은 아무도 이 키를 읽지
 * 않는다(쓰기만 하는 추가 방어선) — 읽는 쪽을 붙이는 일은 위 전면 이전 결정과
 * 함께 다시 본다.
 */
import * as SecureStore from 'expo-secure-store';

const SESSION_VAULT_KEY = 'alpha_session_refresh_vault';

export async function saveSessionVaultToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(SESSION_VAULT_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearSessionVaultToken(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_VAULT_KEY);
}

const secureSessionVault = { saveSessionVaultToken, clearSessionVaultToken };
export default secureSessionVault;
