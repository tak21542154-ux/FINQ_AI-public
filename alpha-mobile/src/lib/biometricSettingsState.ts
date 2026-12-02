// 설정 화면의 **생체인증 세 조회**를 판정한다 (§178)
//
// ── 왜 있나(2026-09-19 · 소스로 셌다 · 추측 0건) ──────────────────────────
// `app/settings.tsx` 의 `loadSettings()` 는 이랬다:
//
//     async function loadSettings() {
//       setLoading(true);
//       const [available, enabled, type] = await Promise.all([
//         biometricService.isAvailable(),   // LocalAuthentication.hasHardwareAsync
//         biometricService.isEnabled(),     // SecureStore.getItemAsync
//         biometricService.getType(),       // LocalAuthentication.supported…Async
//       ]);
//       …
//       setLoading(false);
//     }
//
// `try` 가 **0개**다. 셋 중 하나만 던져도 ⑴ `Promise.all` 이 통째로 거절되고
// ⑵ 그 아래 `loadPushBlock()`·`loadBlocks()` 가 **아예 안 돌고** ⑶ `setLoading(false)`
// 까지 못 간다. 화면은 `if (loading) return <스켈레톤>`(`settings.tsx:790`) 이라
// **영영 스켈레톤에 남는다** — 알림·테마·인스턴스·접속기록·로그아웃·탈퇴까지
// 설정 화면 전부가 닫힌다. 되읽는 길도 없다(`loadSettings` 를 부르는 곳은 마운트
// `useEffect` 한 곳뿐이고, 나갔다 와도 같은 조회가 또 던진다).
//
// ★셋이 실제로 던지는가 — 세었다★ 세 함수 모두 네이티브 모듈을 그대로 await 하고
// 자기 안에 `try` 가 없다(`src/services/biometric.ts:17~34, 39~42`):
//   · `isEnabled` → `SecureStore.getItemAsync`. 안드로이드 키스토어 항목을 못 풀면
//     (기기 복원·백업 복구·키 무효화) **거절**한다 — 값이 없을 때의 `null` 과 다르다.
//   · `isAvailable`·`getType` → `expo-local-authentication`. 네이티브 모듈이 안 붙은
//     빌드에서 `Cannot find native module …` 로 거절한다.
// 어느 쪽이든 고객에게는 **설정 화면이 안 열리는 일** 하나로 보인다.
//
// ── 무엇을 말할 것인가 ────────────────────────────────────────────────────
// 종전 화면은 못 읽은 회에도 `useState(false)` 기본값을 그대로 그려
// 「이 기기는 생체인증을 지원하지 않습니다」 라고 **단정**했다(§178 — 그 회에는
// 모르는 것이다). 지원 여부를 못 읽었으면 못 읽었다고 적고, 켜져 있는지 못 읽었으면
// 토글을 잠근다 — 토글 위치가 곧 「꺼져 있다」는 주장이고, 그 위에서 누른 저장은
// **못 읽은 저장소에 되쓰는 일**이다(푸시 카테고리와 같은 갈래, `pushPrefsState.ts`).
//
// 형제들과 같은 꼴이다 — `pushPrefsState.ts` · `pushReload.ts`(`fab7c9b85`) ·
// `communityBlockCountState`(`a97a18f22`).

import { apiErrorText } from './apiErrorText';
import { biometricSetupResultNote } from './biometricSetupOffer';
import type { Settled } from './communityLoadState';

/** 버튼에 적히는 이름. ★고지와 버튼이 어긋나지 않게 한 벌을 쓴다★ */
export const BIOMETRIC_RELOAD_LABEL = '생체인증 설정 다시 읽기';

/** 이름을 못 읽은 회에 토글에 적는 말. `biometric.ts` 의 기본값과 같은 낱말이다. */
export const BIOMETRIC_FALLBACK_LABEL = '생체인증';

/**
 * 남은 로그인 정보를 «그 자리에서» 지우는 버튼 이름.
 * ★고지·실패 문구·버튼이 어긋나지 않게 한 벌을 쓴다★ 종전에는 끄기가 멎은 회에
 * 「잠시 뒤 다시 한 번 켰다 꺼 주시면 지웁니다」 라고만 적었는데, 그대로 하려면
 * **켜기부터** 인증창을 다시 거쳐야 했다(`biometricService.authenticate()`).
 * 남은 것만 지우는 길이 화면에 0곳이었다.
 */
export const BIOMETRIC_CLEAR_LABEL = '이 기기에 저장된 로그인 정보 지우기';

/**
 * 사유를 **고객이 읽을 말**로. 형제(`communityBlockState.reason`)와 같은 규칙이다.
 * ★사유를 지어내지 않는다(§178)★ Error 도 문자열도 아니면 자리표시자다.
 */
export function biometricFailReason(err: unknown): string {
  if (err instanceof Error && err.message) return apiErrorText(err, '알 수 없는 오류');
  if (typeof err === 'string' && err !== '') return apiErrorText(err, '알 수 없는 오류');
  return '알 수 없는 오류';
}

export type BiometricSettingsInput = {
  /** `biometricService.isAvailable()` — 이 기기가 생체인증을 쓸 수 있는가. */
  available: Settled<boolean> | null;
  /** `biometricService.isEnabled()` — 고객이 켜 두었는가. */
  enabled: Settled<boolean> | null;
  /** `biometricService.getType()` — 「Face ID」·「지문 인식」. */
  type: Settled<string> | null;
  /** 이 블록만 다시 읽는 중인가(재탭 가드). */
  reloading: boolean;
  /**
   * `biometricService.getRefreshToken()` 이 **값을 돌려주었는가**.
   * ★토큰 자체는 받지 않는다★ 판정에 필요한 것은 있고 없음뿐이다.
   * 안 주면(`undefined`·`null`) 종전과 한 글자도 다르지 않다 — 모르는 것은 말하지 않는다(§178).
   */
  leftover?: Settled<boolean> | null;
  /** 남은 것을 지우는 중인가(재탭 가드). */
  clearing?: boolean;
};

export type BiometricSettingsState = {
  /** 토글에 적는 이름. 못 읽었으면 `생체인증`. */
  label: string;
  /** 토글 위치. ★못 읽은 회는 false 지만 그때는 `disabled` 라 «꺼짐» 을 주장하지 않는다★ */
  value: boolean;
  /** 토글을 누를 수 있는가. */
  disabled: boolean;
  /** 셋 중 하나라도 못 읽었는가. */
  failed: boolean;
  /** 토글 아래 서는 줄. 다 읽었고 지원하는 기기면 `null`(= 한 글자도 안 남는다). */
  note: string | null;
  /** 다시 읽기 버튼을 내놓을 것인가. ★평소에는 한 줄도 늘지 않는다★ */
  offerReload: boolean;
  /** 버튼에 붙는 값 칸. 요청 중에는 재탭을 막고 있음을 알린다. */
  reloadValue: string | undefined;
  /** 꺼져 있는데 로그인 정보가 남은 회에 서는 줄. 평소에는 `null`(= 한 글자도 안 남는다). */
  leftoverNote: string | null;
  /** 남은 것을 지우는 버튼을 내놓을 것인가. ★평소에는 한 줄도 늘지 않는다★ */
  offerClear: boolean;
  /** 그 버튼에 붙는 값 칸. */
  clearValue: string | undefined;
};

const RELOAD_ADVICE = `아래 「${BIOMETRIC_RELOAD_LABEL}」를 누르면 다시 읽습니다.`;

/** 못 읽은 것이 무엇인지 — 사유를 **모아서 한 번만** 적는다(같은 사유가 셋이면 한 줄). */
function failNote(parts: string[], reasons: string[]): string {
  const what = parts.join(' · ');
  const why = [...new Set(reasons)].join(' / ');
  return `생체인증 설정을 읽지 못했습니다 — ${what}(${why}). ${RELOAD_ADVICE}`;
}

export function biometricSettingsState(input: BiometricSettingsInput): BiometricSettingsState {
  const { available, enabled, type, reloading } = input;
  const leftover = input.leftover ?? null;
  const clearing = input.clearing === true;

  // 이름은 못 읽어도 화면이 설 수 있다 — 기본 낱말로 적고 «실패» 로 세지 않는다.
  // (`getType()` 은 값이 라벨 하나뿐이라, 틀려도 고객이 잃는 것이 없다.)
  const label = type && type.err === null && type.data ? type.data : BIOMETRIC_FALLBACK_LABEL;

  const parts: string[] = [];
  const reasons: string[] = [];
  if (available && available.err !== null) {
    parts.push('이 기기가 생체인증을 지원하는지 확인하지 못했습니다');
    reasons.push(biometricFailReason(available.err));
  }
  if (enabled && enabled.err !== null) {
    parts.push('켜 두셨는지 확인하지 못했습니다');
    reasons.push(biometricFailReason(enabled.err));
  }

  const failed = parts.length > 0;
  const knownAvailable = available !== null && available.err === null && available.data === true;
  const knownEnabled = enabled !== null && enabled.err === null && enabled.data === true;

  // ★다시 읽는 중에도 앞서 읽은 사실은 지우지 않는다★ 줄에만 한 줄 덧붙이고
  //   토글만 잠근다 — `loading` 으로 되돌리면 실패 고지가 사라져 화면이 잠깐
  //   아무 말도 안 하게 된다(`pushReload.ts` 와 같은 판단).
  const note = reloading
    ? '생체인증 설정을 다시 읽는 중입니다 — 답이 올 때까지 토글을 잠시 잠가 두었습니다.'
    : failed
      ? failNote(parts, reasons)
      : knownAvailable
        ? null
        : '이 기기는 생체인증을 지원하지 않습니다.';

  // ── 꺼져 있는데 «남은» 로그인 정보 ────────────────────────────────────────
  // ★둘 다 «알고» 있을 때만 말한다(§178)★ 켜 둔 사람의 기기에 토큰이 있는 것은
  //   정상이고(저장처가 켜 둔 사람에게만 넣는다 — `app/_layout.tsx:97`),
  //   켜짐을 못 읽은 회에는 남은 것인지 아닌지를 우리가 모른다.
  const knownDisabled = enabled !== null && enabled.err === null && enabled.data === false;
  const tokenFound = leftover !== null && leftover.err === null && leftover.data === true;
  const offerClear = knownDisabled && tokenFound;

  const leftoverNote = !offerClear
    ? null
    : clearing
      ? '이 기기에 저장해 둔 로그인 정보를 지우는 중입니다.'
      : `${label} 로그인은 꺼져 있는데, 이 기기에 저장해 둔 로그인 정보가 남아 있습니다. ` +
        `아래 「${BIOMETRIC_CLEAR_LABEL}」를 누르면 지웁니다.`;

  return {
    label,
    value: knownEnabled,
    disabled: !knownAvailable || failed || reloading,
    failed,
    note,
    offerReload: failed,
    reloadValue: reloading ? '다시 읽는 중…' : undefined,
    leftoverNote,
    offerClear,
    clearValue: clearing ? '지우는 중…' : undefined,
  };
}

/** 그 버튼을 눌렀는데 또 멎은 회. 조회 쪽과 **같은** 사유 어휘를 쓴다. */
export function biometricClearFailNote(err: unknown): string {
  return (
    `이 기기에 저장해 둔 로그인 정보를 지우지 못했습니다 — ${biometricFailReason(err)}. ` +
    '잠시 뒤 다시 시도해 주세요.'
  );
}

/** 지워진 회에 적는 말. */
export const BIOMETRIC_CLEAR_DONE_NOTE = '이 기기에 저장해 둔 로그인 정보를 지웠습니다.';


/* ── 나가는 길의 «뒷정리» 가 멎은 회 ───────────────────────────────────────
   ★왜 생겼나(2026-09-19 · 소스로 셌다 · 추측 0건)★ `app/settings.tsx` 의
   `handleLogout` 은 `auth.logout()` 과 `deleteRefreshToken()` 을 **`try` 없이**
   부르고 그 뒤에야 `router.replace('/login')` 이 있었다. 둘 중 하나가 멎으면 —
   키스토어가 무효화된 기기에서 실제로 난다 — ⑴ 서버 토큰은 이미 폐기됐는데
   ⑵ 로그인 화면으로 **안 넘어가고** ⑶ 고객은 한 글자도 못 듣는다. 설정 화면에
   그대로 남아 누르는 것마다 401 이 난다.
   `confirmDeleteAccount` 는 더 나쁘다 — 그 줄이 바깥 `try` 안이라, 계정이 실제로
   지워진 뒤에 「계정을 삭제하지 못했습니다. 비밀번호를 확인한 뒤 다시 시도해
   주세요」 라는 **거짓말**이 뜬다(§178).
   그래서 두 걸음을 각자 받아, 못 한 것만 사실대로 적는다. 화면 이동은 무슨 일이
   있어도 한다. */
/** 어느 길에서 나가는 중인가 — 안내 문장이 달라진다(탈퇴는 「다시 로그인」 이 없다). */
export type SignOutContext = 'logout' | 'delete-account';

export type SignOutCleanup = {
  /** `auth.logout()` 이 멎었나(멎지 않았으면 `null`). */
  session?: unknown;
  /** `biometricService.deleteRefreshToken()` 이 멎었나(멎지 않았으면 `null`). */
  storedLogin?: unknown;
};

/**
 * 뒷정리가 멎은 회에 덧붙이는 줄. **다 됐으면 `null`** — 평소에는 한 글자도 늘지 않는다.
 *
 * @param biometricEnabled 고객이 생체인증을 켜 두었는가(`null` = 못 읽었다).
 *   ★닿는 길만 안내한다★ 켜 둔 사람의 화면에는 [이 기기에 저장된 로그인 정보
 *   지우기] 줄이 서지 않는다(꺼짐 + 남음 인 회에만 선다). 그러니 켜 둔 사람에게
 *   그 버튼을 가리키면 없는 곳을 가리키는 셈이다.
 */
export function signOutCleanupNote(
  failed: SignOutCleanup,
  biometricEnabled: boolean | null = null,
  context: SignOutContext = 'logout',
): string | null {
  const session = failed.session ?? null;
  const storedLogin = failed.storedLogin ?? null;
  if (session === null && storedLogin === null) return null;

  const what =
    session !== null && storedLogin !== null
      ? '이 기기에 저장된 로그인 기록과 저장해 둔 로그인 정보를 지우지 못했습니다'
      : session !== null
        ? '이 기기에 저장된 로그인 기록을 지우지 못했습니다'
        : '이 기기에 저장해 둔 로그인 정보를 지우지 못했습니다';

  // 사유는 **먼저 멎은 걸음** 것을 적는다(둘 다 멎으면 앞 걸음이 원인일 때가 많다).
  const reason = biometricFailReason(session !== null ? session : storedLogin);

  // ★서버 쪽은 이미 끝났다는 사실을 같이 적는다★ 고객이 「로그아웃이 안 됐나」 하고
  //   같은 버튼을 다시 누르지 않게 한다.
  // ★탈퇴는 «다시 로그인» 이 없는 길이다★ 계정이 이미 지워져 그 안내는 닿지 않는다 —
  //   남은 것으로 로그인도 되지 않으니 사실만 적는다.
  const done =
    context === 'delete-account'
      ? '계정 삭제는 끝났습니다'
      : '서버 쪽 로그아웃은 끝났습니다';
  const where =
    context === 'delete-account'
      ? '남은 정보로는 로그인할 수 없으며, 앱을 지우면 함께 사라집니다.'
      : biometricEnabled === true
        ? '다시 로그인한 뒤 설정 > 보안에서 생체인증을 끄면 이 정보도 같이 지웁니다.'
        : biometricEnabled === false
          ? `다시 로그인한 뒤 설정 > 보안의 「${BIOMETRIC_CLEAR_LABEL}」를 눌러 주세요.`
          : '다시 로그인한 뒤 설정 > 보안에서 확인해 주세요.';

  return `${what} — ${reason}. 이 기기에만 남은 것이며, ${done}. ${where}`;
}



/* ── 토글을 «쓰다가» 멎은 회 ───────────────────────────────────────────────
   ★왜 생겼나(2026-09-19 · 소스로 셌다 · 추측 0건)★ 위 조회 셋은 이제 사유를
   적는데(`failNote`), **쓰기 쪽만 안 적었다.** `app/settings.tsx` 의
   `handleBiometricToggle` 은 끄기 갈래를

       catch { Alert.alert(title, '끄지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); }

   로 받아 **사유를 인자로 받지도 않았고**, 켜기 갈래의 `catch` 도
   `biometricSetupResultNote('store-failed', …)` 한 문장으로 뭉갰다.

   ★그리고 끄기 갈래는 «두 걸음» 이다★ `setEnabled(false)` 와
   `deleteRefreshToken()` 을 한 `try` 로 묶어 두어, 결과가 다른 두 회가 같은 말을
   들었다:
     · 앞 걸음이 멎으면 — **아직 켜져 있다.** 다음 로그인에서 여전히 인증창이 뜬다.
     · 뒤 걸음만 멎으면 — **꺼지기는 했다.** 다만 이 기기 저장처에 로그인 정보가
       남는다. 고객이 할 일도, 우리가 아는 사실도 다르다(§178).
   그래서 걸음을 값으로 갈라 받는다. */

/** 토글을 쓰다가 멎은 자리. */
export type BiometricWriteStep =
  /** `setEnabled(false)` 가 멎었다 — 아무것도 안 바뀌었다(아직 켜져 있다). */
  | 'disable'
  /** `setEnabled(false)` 는 됐고 `deleteRefreshToken()` 이 멎었다(꺼졌지만 남았다). */
  | 'clear-token'
  /** 켜는 도중 멎었다 — 켠 것을 도로 껐다. */
  | 'enable';

/**
 * 쓰다가 멎은 회에 고객에게 적는 말.
 * ★사유를 지어내지 않는다(§178)★ 사유를 못 뽑으면 조회 쪽과 **같은 자리표시자**
 * (`알 수 없는 오류`)를 쓴다 — 한 화면 안에서 같은 실패를 두 어휘로 적지 않는다.
 */
export function biometricWriteFailNote(
  step: BiometricWriteStep,
  err: unknown,
  biometricType = BIOMETRIC_FALLBACK_LABEL,
): string {
  const why = biometricFailReason(err);
  switch (step) {
    case 'disable':
      return (
        `끄지 못했습니다 — ${why}. ` +
        `${biometricType} 로그인은 아직 켜져 있습니다. 잠시 뒤 다시 시도해 주세요.`
      );
    case 'clear-token':
      return (
        `${biometricType} 로그인은 껐습니다. ` +
        `다만 이 기기에 저장해 둔 로그인 정보를 지우지 못했습니다 — ${why}. ` +
        `아래 「${BIOMETRIC_CLEAR_LABEL}」를 누르면 지웁니다.`
      );
    case 'enable':
      // 켜기 쪽 문장은 로그인 화면과 **한 벌**이다 — 여기서 따로 짓지 않는다.
      return biometricSetupResultNote('store-failed', biometricType, why);
  }
}
