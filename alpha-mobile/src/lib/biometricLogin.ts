/**
 * 생체인증(지문 / Face ID) 로그인의 판단부.
 *
 * ── 왜 이 파일이 생겼나 ────────────────────────────────────────────────────
 * 2026-09-16 실측(grep). 생체인증은 **켜면 반드시 실패하는** 자리였다.
 *
 *   · `biometricService.saveRefreshToken()` 을 부르는 곳이 **0곳**이었다.
 *     → SecureStore 의 `alpha_refresh_token` 은 언제나 비어 있었다.
 *   · `loginWithBiometrics()` 는 그 빈 값을 읽어 `null` 을 돌려주고,
 *     `app/login.tsx` 는 그것을 「인증 실패」로 적었다. 지문은 멀쩡했는데
 *     고객은 **자기 지문이 안 먹는 줄 알았다.**
 *   · 게다가 토큰을 받아 낸다 해도 성공 갈래가 `api.setToken`·`auth.saveSession`
 *     중 아무것도 하지 않고 화면만 바꿨다 — 홈은 또 「로그인하시면 볼 수
 *     있습니다」가 됐다. 「토큰을 받았다」와 「로그인됐다」는 다른 말이다.
 *
 * 여기 두는 것은 **판단과 문구**뿐이다. 저장·인증·통신은 부르는
 * 쪽(`app/login.tsx`·`src/store/auth.ts`)이 한다.
 *
 * ★import 는 순수 형제 하나뿐이다(`apiErrorText`)★ 사유 문장을 짓는 규칙을
 * 여기 베껴 두면 한쪽만 고쳐진 채 갈라진다 — 규칙은 그 파일 하나뿐이다.
 */
import {
  apiErrorText,
  hasApiErrorReason,
  isNetworkFailMessage,
  NETWORK_FAIL_TEXT,
} from './apiErrorText';

/** 지금 이 폰에서 생체 로그인을 «시도할 수 있는가». */
export type BiometricReadiness =
  /** 켜져 있고, 기기도 되고, 되살릴 토큰도 있다 — 시도해도 된다. */
  | 'ready'
  /** 기기가 지원하지 않거나 등록된 지문/얼굴이 없다. */
  | 'unavailable'
  /** 고객이 꺼 뒀다. */
  | 'off'
  /** 켜 뒀는데 되살릴 토큰이 없다 — 아이디/비밀번호 로그인을 한 번 거쳐야 한다. */
  | 'no-token'
  /**
   * 기기·저장처에 **물어보다** 멎었다 — 될지 안 될지조차 모른다.
   *
   * ★근거(2026-09-19 · 소스로 셌다)★ `app/login.tsx` 의 준비 `useEffect` 는
   * `biometricService.isAvailable()` 과 `getType`·`isEnabled`·`getRefreshToken`
   * 을 **맨몸으로** 불렀다. 그 셋은 native(`expo-local-authentication`·
   * `expo-secure-store`)를 그대로 올리므로 하나만 던지면 `setBiometricAvailable`·
   * `setReadiness` 가 **한 번도 안 불려** 초깃값 `'unavailable'` 에 멈췄다 —
   * 생체인증을 켜 둔 고객에게 **지문 버튼이 아예 안 보이고**, 왜 안 보이는지도
   * 한 줄 안 적혔다.
   *
   * 이 상태는 `biometricReadiness()` 가 만들지 않는다 — **물어본 쪽**이
   * 멎었을 때만 화면이 직접 넣는다.
   */
  | 'broken';

export function biometricReadiness(input: {
  available: boolean;
  enabled: boolean;
  hasStoredToken: boolean;
}): BiometricReadiness {
  if (!input.available) return 'unavailable';
  if (!input.enabled) return 'off';
  if (!input.hasStoredToken) return 'no-token';
  return 'ready';
}

/**
 * 로그인 화면이 열리자마자 **저절로** 생체 인증창을 띄워도 되는가.
 *
 * ★`ready` 일 때만이다★ 종전에는 「켜져 있다」만 보고 띄웠고, 저장된 토큰이
 * 없으니 그 창은 **반드시** 실패로 끝났다. 뜨자마자 실패하는 창은 안 뜨는
 * 것만 못하다.
 */
export function shouldAutoPromptBiometric(readiness: BiometricReadiness): boolean {
  return readiness === 'ready';
}

/**
 * 생체 로그인이 어디서 멎었는가.
 *
 * ★`broken` 은 `BiometricReadiness` 쪽에 있다★ 「물어보다 멎었다」는 **누르기
 * 전**에도(준비 걸음) **누른 뒤**에도(인증 걸음) 나는 같은 일이라, 두 벌로
 * 갈라 두면 한쪽만 고쳐진 채 어긋난다.
 */
export type BiometricFailure =
  | Exclude<BiometricReadiness, 'ready'>
  /** 고객이 인증창을 취소했거나 지문이 맞지 않았다. */
  | 'cancelled'
  /** 저장해 둔 토큰이 서버에서 거절당했다(만료·폐기). */
  | 'expired'
  /** 서버에 닿지 못했다. */
  | 'network';

/**
 * 멎은 자리마다 **다른 말**을 한다.
 *
 * ★종전에는 네 갈래가 전부 「생체인증에 실패했습니다」 하나였다★ 그래서
 * 「토큰이 없어서 못 한다」와 「지문이 안 맞았다」가 구분되지 않았고, 고객은
 * 될 때까지 지문만 다시 댔다.
 */
/**
 * 던져진 값에서 사람이 읽을 문자열만 꺼낸다 — 없으면 빈 문자열.
 *
 * ★한 벌로 둔다★ 아래 `classifyRefreshFailure` 가 «어느 갈래인가» 를 이 문자열로
 * 가르고, `biometricFailNote` 가 «뭐라고 말할까» 를 같은 문자열로 가른다. 두 벌로
 * 베껴 두면 한쪽만 고쳐진 채 «갈래는 network 인데 문장은 다른 말» 이 된다.
 */
function errorMessageOf(err: unknown): string {
  return String((err as { message?: unknown } | null)?.message ?? err ?? '').trim();
}

export function biometricFailNote(
  failure: BiometricFailure,
  biometricType = '생체인증',
  /**
   * `broken`·`network` 갈래가 본다 — 멎힌 사유를 **아는 만큼만** 덧붙인다(§178).
   * ★`network` 는 사유를 «덧붙이는» 데 그치지 않고 **문장 자체를 가른다**★
   *   서버에 닿지도 못한 회에만 「인터넷 연결이 끊겼거나…」라고 말할 수 있다.
   */
  err?: unknown,
): string {
  switch (failure) {
    case 'unavailable':
      return `이 기기에서는 ${biometricType}을 쓸 수 없습니다. 아이디와 비밀번호로 로그인해 주세요.`;
    case 'off':
      return `${biometricType} 로그인이 꺼져 있습니다. 로그인한 뒤 설정에서 켤 수 있습니다.`;
    case 'no-token':
      return `${biometricType}으로 들어올 준비가 아직 안 됐습니다. 아이디와 비밀번호로 한 번 로그인하면 다음부터 ${biometricType}으로 들어올 수 있습니다.`;
    case 'cancelled':
      return `${biometricType} 인증이 취소되었습니다.`;
    case 'expired':
      return '로그인이 만료되었습니다. 아이디와 비밀번호로 다시 로그인해 주세요.';
    case 'network': {
      // ★이 갈래에 «서버에 닿지 못한 회» 만 오는 것이 아니다★ 아래
      //   `classifyRefreshFailure` 는 5xx 와 «모르는 사유» 까지 이쪽으로
      //   떨어뜨린다. 그러니 원인을 둘로 대는 한 벌(`NETWORK_FAIL_TEXT` =
      //   「인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다」)을 통째로 쓰면
      //   서버가 502 로 **답한** 회에 거짓말이 된다 — 그 말을 읽은 고객은
      //   멀쩡한 제 와이파이를 껐다 켜고 모바일 데이터를 뒤진다.
      //   종전 문구(「네트워크 상태를 확인한 뒤」)는 그보다 더 단정적이라,
      //   서버가 내려간 날에도 **고객 탓**으로 못 박았다.
      // ★가름은 «문장 대조» 가 아니라 «값» 으로 한다★ 판정은 제품에 한 벌뿐인
      //   `isNetworkFailMessage` 다(문구를 한 글자 고친 날 조용히 갈라지지 않는다).
      const msg = errorMessageOf(err);
      if (isNetworkFailMessage(msg)) return NETWORK_FAIL_TEXT;

      // 여기부터는 서버에 **닿았는지조차 모르는** 자리다. 아는 것 하나
      // (로그인을 마치지 못했다)만 말하고 원인은 고르지 않는다(§178).
      // 사유는 위 `broken` 갈래와 **같은 꼴**로 아는 만큼만 덧붙인다 —
      // 서버가 말을 준 회인지도 값으로 가른다(`hasApiErrorReason`).
      const head = `${biometricType} 로그인을 마치지 못했습니다. 잠시 후 다시 시도하거나, 아이디와 비밀번호로 로그인해 주세요.`;
      const reason = hasApiErrorReason(err) ? apiErrorText(err, '').trim() : '';
      return reason ? head + '\n\n사유: ' + reason : head;
    }
    case 'broken': {
      // ★「실패했다」고 단정하지 않는다★ 여기서 아는 것은 「물어보지도 못했다」
      //   하나다. 사유를 모르면 지어내지 않고 그 자리를 비운 채로 길만 알려 준다.
      const head = `${biometricType}을 확인하지 못했습니다 — 이 기기에서 잠시 쓸 수 없는 상태입니다. 아이디와 비밀번호로 로그인해 주세요.`;
      const reason = err === undefined ? '' : apiErrorText(err, '').trim();
      return reason ? head + '\n\n사유: ' + reason : head;
    }
  }
}

/**
 * 그 버튼을 **화면에 내놓을 것인가**.
 *
 * ★멎은 회에도 내놓는다★ 종전에는 `biometricAvailable` 하나로 갈랐는데, 준비
 * 걸음이 던진 회에는 그 값이 `false` 에 멈춰 **버튼이 통째로 사라졌다.**
 * 생체인증을 켜 둔 고객은 어제까지 있던 버튼이 오늘 없어진 것만 봤고, 앱은
 * 그 자리에 아무 말도 적지 않았다. 내놓고 **사유를 말하는 쪽**이 낫다 —
 * 없어진 버튼은 물어볼 데가 없다.
 */
export function shouldShowBiometricButton(input: {
  available: boolean;
  readiness: BiometricReadiness;
}): boolean {
  return input.available || input.readiness === 'broken';
}

/**
 * 그 버튼에 **뭐라고 적을 것인가**.
 *
 * ★멎은 회에는 「…으로 로그인」 이라고 적지 않는다★ 준비 걸음이 던진 회에는
 * `getType()` 에 닿지도 못해 `biometricType` 이 초깃값 `'생체인증'` 에 멈춘다.
 * 그래서 Face ID 폰의 고객도 **👆 지문 그림에 「생체인증으로 로그인」** 이라고
 * 적힌 버튼을 봤다 — 제 폰에 없는 수단을 가리키는 데다, 그 버튼이 그 회에
 * 하는 일은 로그인이 아니라 **다시 물어보기**다(`shouldRetryBiometricProbe`).
 * 눌러 봐야 무슨 일이 난 건지 알 수 있었다.
 *
 * ★모르면 «모르는 대로» 적는다(§178)★ 어느 수단인지 못 물어봤으니 그림도
 * 고르지 않는다 — 되묻는 그림(🔄)을 쓰고, 하는 일을 그대로 적는다.
 */
export function biometricButtonLabel(input: {
  readiness: BiometricReadiness;
  /** 준비 걸음이 알아낸 수단. 못 물어봤으면 초깃값 그대로 들어온다. */
  biometricType?: string;
}): string {
  const type = input.biometricType || '생체인증';
  if (input.readiness === 'broken') return `🔄 ${type} 다시 확인하기`;
  return `${type === 'Face ID' ? '🔑' : '👆'} ${type}으로 로그인`;
}

/**
 * 그 버튼을 누른 회에 **다시 물어볼 것인가**.
 *
 * `broken` 은 「안 된다」가 아니라 「못 물어봤다」다(예: 부팅 직후 잠긴 키저장소).
 * 그러니 누른 회에는 한 번 더 물어보고, 그래도 멎으면 그때 사유를 적는다.
 * 나머지 상태는 이미 답을 아는 자리라 다시 묻지 않는다.
 */
export function shouldRetryBiometricProbe(readiness: BiometricReadiness): boolean {
  return readiness === 'broken';
}

/**
 * 저장된 토큰을 access 로 바꾸다 실패했을 때, 그것이 «만료»인지 «불통»인지.
 *
 * 만료면 고객이 다시 로그인해야 하고, 불통이면 **다시 시도하면 된다** — 이
 * 둘을 같은 말로 적으면 고객은 멀쩡한 계정을 지우려 든다.
 */
export function classifyRefreshFailure(error: unknown): 'expired' | 'network' {
  const msg = errorMessageOf(error);
  if (/Network request failed|시간이 초과|timeout|연결할 수 없|Failed to fetch/i.test(msg)) return 'network';
  if (/API Error: (401|403)/.test(msg)) return 'expired';
  // 사유를 모르면 «다시 시도하면 되는 쪽»으로 적는다 — 멀쩡한 세션을 버리게
  // 만드는 쪽보다 한 번 더 눌러 보게 하는 쪽이 덜 해롭다.
  return /API Error: 4\d\d/.test(msg) ? 'expired' : 'network';
}
