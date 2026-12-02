/**
 * 로그인이 실패한 회에 폰이 띄울 **제목과 본문** (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁴).
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 * `app/login.tsx` 의 갈래가 이랬다 ::
 *
 *     } else if (/401|인증/i.test(msg) || /API Error: 40[013]/.test(msg)) {
 *       Alert.alert('로그인 실패', '아이디 또는 비밀번호가 올바르지 않습니다.');
 *
 * 즉 **403 과 400 까지** 「비밀번호가 틀렸다」로 뭉개진다. 그런데 백엔드가 그 회에
 * 적어 보내는 말은 다른 것이다 — `auth_service.login_user:172` 는 비밀번호를
 * **맞게 친 고객**에게도 `403 「비활성화된 계정입니다.」` 를 돌려준다.
 * 그 403 이 서는 자리가 실제로 둘이다(`git grep 'is_active = False'`) ::
 *   · `license_service.lock_expired_accounts:466` — **이용권이 만료된 고객**
 *     (자동 갱신이 아닌 라이센스는 만료 시각에 `User.is_active=False` 가 된다)
 *   · `admin_members.py:182` — 운영자가 막은 회원
 * 둘 다 **비밀번호가 멀쩡한** 고객이라, 폰이 「비밀번호가 올바르지 않습니다」라고
 * 말하면 고객은 맞는 비밀번호를 몇 번이고 다시 치고 재설정까지 누른다(§178 —
 * 우리가 모르는 것도 아니고, 서버가 말해 준 것을 덮어쓴 것이다).
 *
 * ★PC 는 이미 옳았다★ `alpha-desktop/src/components/login/Step1Login.tsx:57` 은
 * `msg.includes('401')` 만 보고 나머지는 서버 문장을 그대로 싣는다. 폰 사본만
 * 남아 있었다 — 「한쪽이 이미 고친 자국」 부류다.
 *
 * ★새 어휘를 0줄 짓지 않는다★ 세 갈래의 문장은 전부 제품에 이미 있는 말이다
 * (`NETWORK_FAIL_TEXT` · 종전 401 문구 · 서버가 적어 보낸 `detail`).
 */
import { apiErrorStatus, apiErrorText, NETWORK_FAIL_TEXT } from './apiErrorText';
import { isAuthExpiredError } from './authExpired';

/** 서버가 401 로 거절한 회에만 쓰는 말. 종전 문구를 한 글자도 안 바꿨다. */
export const LOGIN_BAD_CREDENTIALS_TEXT = '아이디 또는 비밀번호가 올바르지 않습니다.';

/** 사유를 끝내 못 찾은 회에 쓸 말. 종전 `apiErrorText` 의 fallback 그대로다. */
export const LOGIN_UNKNOWN_FALLBACK = '로그인 중 오류가 발생했습니다.';

export const LOGIN_NETWORK_TITLE = '서버 연결 실패';
export const LOGIN_FAIL_TITLE = '로그인 실패';

/**
 * ★닿지 못한 회의 판정은 종전 그대로 둔다★ `/Network request failed|fetch|연결|network/i`
 * 는 **부분 일치**라 서버가 준 사유에 그 낱말이 섞이면 삼킬 수 있다. 다만 로그인
 * 라우트가 그런 사유를 내는지를 이 조각이 **안 쟀다** — 없는 문제를 적지 않는다(§178).
 * (재려면 `BACKLOG.md` 의 `ᵈʳᵛ-h⁴ᵐ⁴¹` 을 보라.)
 */
const REACH_FAIL = /Network request failed|fetch|연결|network/i;

/**
 * 로그인 실패 → 고객이 읽을 `{ title, body }`.
 *
 * ① 서버에 닿지도 못한 회 — 제품 한 벌(`NETWORK_FAIL_TEXT`).
 * ② 서버가 **401 로 거절한** 회 — 종전 문구 그대로.
 *    판정은 ⒜ `client.ts` 가 다는 표식(`AuthExpiredError` — 로그인 401 은 이 꼴로
 *    올라온다) ⒝ 상태코드가 **정확히** 401 인 회, 둘뿐이다. 「`40[013]` 이 섞여
 *    있는가」로 넓히지 않는다.
 * ③ 그 밖 — **서버가 적어 보낸 한국어를 그대로** 싣는다(403 「비활성화된 계정입니다.」·
 *    429 「로그인 시도가 너무 많습니다. N분 후 …」· 503 DB 장애 문장).
 */
export function loginFailNote(err: unknown): { title: string; body: string } {
  const anyErr = err as { message?: unknown } | null | undefined;
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err;
  const msg = String(raw ?? '').trim();

  // ★표식이 먼저다★ 세션이 끊긴 갈래(`인증 만료`)는 문장에 「연결」이 없지만,
  //   순서를 바꾸면 사유에 그 낱말이 섞인 날 갈래가 뒤집힌다.
  if (isAuthExpiredError(err)) {
    return { title: LOGIN_FAIL_TITLE, body: LOGIN_BAD_CREDENTIALS_TEXT };
  }
  if (REACH_FAIL.test(msg)) {
    return { title: LOGIN_NETWORK_TITLE, body: NETWORK_FAIL_TEXT };
  }
  if (apiErrorStatus(err) === 401) {
    return { title: LOGIN_FAIL_TITLE, body: LOGIN_BAD_CREDENTIALS_TEXT };
  }
  return { title: LOGIN_FAIL_TITLE, body: apiErrorText(err, LOGIN_UNKNOWN_FALLBACK) };
}
