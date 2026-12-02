// URL 은 중앙 config 모듈에서만 정의 (src/lib/config.ts) — INTEGRATION_CONFIG.md 기준.
import { API_BASE } from '../lib/config';
import type { SniperLastHaltRecord } from '../lib/sniperLastHalt';
import type { SniperStopResultLike } from '../lib/sniperStopResult';
import type { AccountDeleteResponse } from '../lib/accountDeleteNotice';
import type { PlansResponse } from '../lib/planCompare';
import type { LicenseOrderLimitsDto } from '../lib/myLicenseOrderLimits';
import { isResendSafe, noResendTimeoutText } from '../lib/requestResend';
import { newIdempotencyKey } from '../lib/idempotencyKey';
// 401 갈래는 «당기면 풀리는» 다른 실패들과 할 일이 정반대라, 던지는 쪽에서 표식을
// 달아 둔다 — 읽는 화면이 문장을 해석해 갈리지 않게 한다(BACKLOG ᵇ¹²ᵃ¹).
// 문구(`인증 만료`)는 한 글자도 안 바뀐다.
import { AuthExpiredError } from '../lib/authExpired';
import { backendReadyVerdict, type BackendReadyVerdict } from '../lib/backendReadyNote';
import { KIS_GATE_ROUTE } from '../lib/kisGateFailNote';
import type { PasswordResetReply } from '../lib/passwordResetForm';
import type { PasswordChangeResult } from '../lib/passwordChangeForm';

interface ApiResponse<T> {
  data: T;
  status: number;
  /**
   * 응답 헤더. 본문 모양을 못 바꾸는 라우트가 사유를 실어 보낼 때 쓴다
   * (`/api/account/holdings` 의 `X-Holdings-Unreachable`). 못 받은 회에는
   * `undefined` 이고, 그때 화면은 아무 말도 안 한다(§178).
   */
  headers?: Headers;
}

// 로그인/refresh 응답 계약 (INTEGRATION_CONFIG.md §2)
export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user_id: number;
  username: string;
  user?: { id: number; username: string; email?: string; is_admin?: boolean; [k: string]: unknown };
}

export interface RefreshResponse {
  access_token: string;
  refresh_token?: string;
  token_type: string;
}

// 회원가입 요청 계약 (백엔드 /api/auth/trial-signup — 데스크톱 가입과 동일 흐름)
export interface TrialSignupBody {
  full_name: string;         // 이름 (필수)
  phone: string;             // 연락처 (필수)
  username: string;          // 로그인 아이디 (필수, 4자 이상)
  password: string;          // 비밀번호 (필수)
  email?: string;            // 선택 — 미입력 시 서버가 자동 생성
  consent: boolean;          // 약관/개인정보 동의 (필수 true)
  /**
   * 재전송 멱등 키(선택). 안 주면 `trialSignup` 이 시도마다 하나 만든다.
   * 서버가 이 키로 1차 결과를 붙잡아 뒀다가 재전송된 2차에 같은 토큰을 준다
   * (`app/services/signup_idempotency.py`). 구버전 서버는 이 칸을 무시한다.
   */
  idempotency_key?: string;
}

/** `GET /api/account/profit/lifetime` — 전 기간 누적 실현손익(원화 환산). */
export interface LifetimeRealized {
  /** 원화 환산 합계. `exit_count === 0` 이면 '0원을 벌었다'가 아니라 빈 상태다. */
  realized: number;
  exit_count: number;
  /**
   * 위 합계 중 **모의투자 계좌**에서 난 몫. ★합계에서 빠져 있지 않다 — 그 안에
   * 들어 있다★ 모의투자도 고객이 한 일이라 빼면 화면에서 사라진다.
   * ★`null` 은 0건이 아니다★ 서버가 계좌를 **가르지 못한** 경우라, 그때 화면은
   * 종전과 같이 아무 말도 하지 않는다(§178).
   */
  paper_realized?: number | null;
  paper_exit_count?: number | null;
  /** 청산 시각이 기록된 건들의 처음/마지막 날(KST). 그런 건이 없으면 null. */
  first_exit_date?: string | null;
  last_exit_date?: string | null;
  /** 청산 시각이 없어 위 구간 밖에 있는 건수. 합계에는 **포함**돼 있다. */
  undated_count?: number;
  /**
   * 위 합계에 섞인 ★증권사가 체결을 아직 확인해 주지 않은 청산★ 건수.
   *
   * ★합계에서 빠져 있지 않다 — 그 안에 들어 있다★(`paper_realized` 와 같은 규약)
   * 확정되면 `realized` 가 바뀔 수 있다.
   *
   * ★문장은 서버가 짓는다★ 같은 사실을 「통합 포트폴리오」 총평가 카드·텔레그램
   * `/잔고`·`/수익`·AI 코파일럿이 서버 문장으로 적는다(`summary.today_pnl_notice`) —
   * 화면이 건수를 보고 글자를 지으면 또 갈린다.
   *
   * ★구버전 백엔드는 이 셋을 안 준다★ 그때는 종전대로 한 글자도 안 그린다(§178).
   */
  unconfirmed_exits?: number;
  realized_confirmed?: boolean;
  realized_notice?: string;
  /** 외화 청산을 실제로 환산했을 때의 적용 환율. 환산이 없으면 null. */
  fx_usd_krw?: number | null;
  /**
   * 위 환율을 **어디서 얻었는지**. `'env'|'live'|'cache'|'fallback'`.
   * `'fallback'` 은 원/달러를 아무 데서도 못 구해 하드코딩 상수를 쓴 것이라
   * **시세가 아니다** — 그 값을 「적용 환율」이라 부르면 검산이 어긋난다(§178).
   *
   * ★구버전 백엔드는 이 필드를 안 준다 — 그때는 종전대로 환율을 그대로 낸다★
   * 없는 근거로 이미 보여 주던 것을 지우지 않는다.
   */
  fx_source?: string | null;
}


/**
 * 요청 응답 대기 상한(ms).
 *
 * ★2026-08-15 실장애 사후조치★ `fetch` 는 기본 타임아웃이 없다. 서버가 TCP 는
 * 받아주면서 응답을 한 바이트도 보내지 않으면 이 프로미스는 **영원히 끝나지
 * 않는다**(실제로 Render 백엔드가 그 상태였고, 데스크톱 앱 화면이 통째로 멈췄다).
 * 모바일은 더 나쁘다 — 로딩 스피너가 영원히 돌고 사용자는 원인을 알 수 없다.
 */
export const API_TIMEOUT_MS = 20_000

/**
 * ★주문 경로만 더 기다린다(Q-176, 2026-10-28)★ 증권사 첫 연결(토큰 발급)이 느리면 주문은
 * 실제로 나갔는데 20초에 끊겨 앱은 「결과 모름」이었다. 주문·취소·정정만 45초. **재전송은
 * 여전히 0회**(`isResendSafe` — 주문 POST 는 재전송 대상이 아니다).
 */
export const ORDER_TIMEOUT_MS = 45_000
const ORDER_PATH_RE = /\/api\/(instances\/\d+\/(order|cancel|modify)|crypto\/order|paper-trading\/order)(\?|$)/

export function requestTimeoutMs(url: string): number {
  return ORDER_PATH_RE.test(url) ? ORDER_TIMEOUT_MS : API_TIMEOUT_MS
}

/**
 * 콜드스타트 재시도 대기(ms).
 *
 * ★2026-08-17 실측★ Render 무료 웹서비스는 15분간 요청이 없으면 잠든다.
 * 그다음 첫 요청은 깨어날 때까지 응답이 없다 — 최대 120초(0바이트).
 *   시도1: 000(120초) → 시도2: 200(0.29초)
 * 20초 타임아웃만 두면 **첫 고객은 항상 실패**한다. 한 번은 더 기다린다.
 * (근본 해결은 유료 인스턴스 또는 keepalive 크론)
 */
export const COLD_START_TIMEOUT_MS = 90_000;

async function fetchWithDeadline(
  url: string, init: RequestInit | undefined, ms: number,
): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** `timedFetch` 부가 정보. */
export interface TimedFetchOptions {
  /** 콜드스타트 재전송이 **실제로 나가기 직전에** 한 번 불린다.
   *  타임아웃은 「서버가 못 받았다」가 아니라 「받았는지 모른다」이므로, 이 요청이
   *  두 번 나갔다는 사실은 **응답을 읽는 쪽이 알아야** 한다(가입 중복 판정 등 —
   *  `src/lib/signupResultNotice.ts`). */
  onResend?: () => void;
}

export async function timedFetch(
  url: string, init?: RequestInit, opts?: TimedFetchOptions,
): Promise<Response> {
  if (init?.signal) return fetch(url, init);
  const deadlineMs = requestTimeoutMs(url);
  try {
    return await fetchWithDeadline(url, init, deadlineMs);
  } catch (e: any) {
    if (e?.name !== 'AbortError') throw e;

    // ★다시 보내면 같은 일이 두 번 일어나는 요청은 여기서 끝낸다★
    // 타임아웃은 '서버가 못 받았다'가 아니라 '받았는지 모른다'는 뜻이다. 주문 POST 를
    // 재전송하면 같은 주문이 증권사로 두 번 나갈 수 있다 — PC 는 이 게이트를 이미
    // 갖고 있다(`alpha-desktop/src/api/backend.ts:212`). 판정과 문장은 한 벌로
    // `src/lib/requestResend.ts` 에 있다(조회의 콜드스타트 재시도는 그대로다).
    if (!isResendSafe(url, init?.method)) {
      throw new Error(noResendTimeoutText(deadlineMs));
    }

    // 절전에서 깨어나는 중일 수 있다 — **한 번만** 더 기다린다.
    // 무한 재시도는 화면이 영영 안 끝나는 원래 문제로 되돌아간다.
    opts?.onResend?.();
    try {
      return await fetchWithDeadline(url, init, COLD_START_TIMEOUT_MS);
    } catch (e2: any) {
      if (e2?.name === 'AbortError') {
        throw new Error(
          `서버가 응답하지 않습니다 (${(API_TIMEOUT_MS + COLD_START_TIMEOUT_MS) / 1000}초 대기). ` +
          `서버가 절전에서 깨어나는 중일 수 있습니다 — 잠시 후 다시 시도해 주세요.`,
        );
      }
      throw e2;
    }
  }
}

/**
 * 서버가 **지금** 로그인을 처리할 수 있는가 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁵¹⑴).
 *
 * ★로그인 전에 부른다 — 토큰이 필요 없고, `ApiClient` 밖에 둔다★ 이 걸음이
 *   `request()` 를 타면 401 → refresh → 세션 만료 갈래까지 깨우게 된다. 로그인
 *   화면은 아직 세션이 없는 자리라 그 길을 밟을 까닭이 없다.
 * ★판정은 한 벌이다★ 상태코드·본문을 읽는 규칙은 `lib/backendReadyNote` 하나뿐이고
 *   (PC `alpha-desktop/src/api/backend.ts:584` 와 같은 짜임), 이 함수는 부르기만 한다.
 * ★닿지 못한 회에는 아무 말도 안 한다★ 그 말은 이 자리의 것이 아니다 — 누른 뒤
 *   `loginFailNote` 의 `NETWORK_FAIL_TEXT` 가 종전 그대로 말한다(§178).
 */
export async function checkBackendReady(): Promise<BackendReadyVerdict> {
  try {
    const res = await timedFetch(`${API_BASE}/api/health/ready`, { cache: 'no-store' });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* 본문을 못 읽었다 — 아래 판정이 `unknown` 으로 끝낸다. 지어내지 않는다. */
    }
    return backendReadyVerdict(res.status, body);
  } catch {
    // 닿지도 못했다. 그 말은 이 자리의 것이 아니다.
    return 'unknown';
  }
}

/**
 * 비밀번호 재설정 — 코드 요청 / 확정 (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` PC↔폰 대조)
 *
 * ★`ApiClient` 밖에 둔다 — `checkBackendReady` 와 같은 까닭★ 아직 세션이 없는
 *   자리라 `request()` 의 401 → refresh → 세션 만료 갈래를 깨울 까닭이 0이다.
 * ★PC 와 같은 라우트·같은 본문 키다★ `alpha-desktop/src/api/backend.ts:412`·`:441`
 *   (`/api/auth/password/reset-request` · `/reset-confirm` · `new_password`).
 *   백엔드는 `app/api/routes/password_reset.py:186`·`:216`.
 * ★존재 여부를 노출하지 않는다★ 요청 걸음은 성공/실패를 가르지 않고 서버가 준
 *   `message` 만 옮긴다 — 가르면 그 자체가 답이 된다.
 * ★모르는 본문을 성공으로 읽지 않는다★ 본문을 못 읽은 회만 `ok:true` 로 보는 것은
 *   PC 와 같은 방어적 파싱이고, `ok:false` 는 `passwordResetVerdict` 가 잡는다.
 */
async function postPasswordReset(
  path: string,
  body: Record<string, string>,
  failLead: string,
): Promise<PasswordResetReply> {
  const res = await timedFetch(`${API_BASE}/api/auth/password/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = '';
    try {
      const err = await res.json();
      detail = typeof err?.detail === 'string' ? err.detail : '';
    } catch {
      /* 본문을 못 읽었다 — 상태코드만 남긴다. 사유를 지어내지 않는다(§178). */
    }
    throw new Error(detail || `${failLead} (${res.status})`);
  }
  try {
    const parsed = await res.json();
    return {
      ok: parsed?.ok !== false,
      message: typeof parsed?.message === 'string' ? parsed.message : undefined,
    };
  } catch {
    return { ok: true };
  }
}

export function requestPasswordReset(email: string): Promise<PasswordResetReply> {
  return postPasswordReset('reset-request', { email }, '요청 실패');
}

export function confirmPasswordReset(
  email: string,
  code: string,
  newPassword: string,
): Promise<PasswordResetReply> {
  return postPasswordReset(
    'reset-confirm',
    { email, code, new_password: newPassword },
    '재설정 실패',
  );
}

/**
 * 비밀번호 재설정 — **휴대폰(SMS) 갈래** (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺¹` ⑴)
 *
 * ★왜 필요한가 — 이메일 갈래가 닿지 못하는 고객이 있다★ 무료체험 가입은 이메일이
 *   **선택 항목**이라(`TrialSignupPayload.email?`), 이메일 없이 가입한 고객에게는
 *   코드를 보낼 곳이 없다. PC 는 그래서 이 갈래를 **기본값**으로 쓴다.
 * ★PC 와 같은 라우트·같은 본문 키다★ `PasswordResetModal:165`·`:211`
 *   (`/reset-by-phone/request` · `/reset-by-phone/confirm` · `new_password`).
 *   백엔드는 `app/api/routes/password_reset.py:356`·`:402`.
 * ★`ApiClient` 밖이다★ 위 두 함수와 같은 까닭 — 세션이 없는 자리다.
 * ★번호를 여기서 다듬지 않는다★ 백엔드가 `_digits` 로 숫자만 뽑아 대조한다 —
 *   두 벌이 되면 한쪽만 고쳐지는 날이 온다(막는 잣대는 `passwordResetForm`).
 */
export function requestPasswordResetByPhone(
  username: string,
  phone: string,
): Promise<PasswordResetReply> {
  return postPasswordReset('reset-by-phone/request', { username, phone }, '요청 실패');
}

export function confirmPasswordResetByPhone(
  username: string,
  phone: string,
  code: string,
  newPassword: string,
): Promise<PasswordResetReply> {
  return postPasswordReset(
    'reset-by-phone/confirm',
    { username, phone, code, new_password: newPassword },
    '재설정 실패',
  );
}

class ApiClient {
  private token: string | null = null;
  private refreshToken: string | null = null;
  // 401 → refresh 동시 다발 요청 시 refresh 를 1회로 합류시키기 위한 in-flight promise
  private refreshInFlight: Promise<string | null> | null = null;
  // refresh 성공 시 새 토큰을 외부(auth 스토어)에 영속화하도록 위임
  private onTokensRefreshed: ((access: string, refresh: string | null) => void) | null = null;
  /**
   * 세션이 **정말로 끝났을 때** 한 번 알리는 자리 (2026-09-16).
   * ★「토큰이 없다」와 「토큰이 끝났다」는 다른 말이다★ 처음 켠 사람(토큰 없음)까지
   * 로그인 화면으로 밀면 둘러보지도 못한다. 그래서 **들고 있던 세션이 있었던 회**
   * 에만 부른다. 듣는 쪽은 `src/store/auth.ts`(저장분 정리) → `app/_layout.tsx`(이동).
   */
  private onSessionExpired: (() => void) | null = null;

  /** 외부에서 읽는 base URL (예: OAuth 시작 URL 조합) */
  readonly BASE_URL = API_BASE;

  setToken(token: string) { this.token = token; }
  /**
   * 지금 로그인 상태인가 — 화면이 **서버를 부르기 전에** 로그인을 물어볼 자리.
   * ★토큰 값은 내주지 않는다★ 있는지 없는지만 답한다(시크릿을 화면 코드로 넘기지 않는다).
   * 401 을 받으면 `request` 가 `clearToken()` 을 부르므로 만료된 뒤엔 자동으로 `false` 다.
   */
  hasToken(): boolean { return !!this.token; }
  setRefreshToken(token: string | null) { this.refreshToken = token; }
  clearToken() { this.token = null; this.refreshToken = null; }

  /** refresh 성공 후 새 토큰을 영속 저장할 콜백 등록 (auth 스토어가 등록) */
  setOnTokensRefreshed(cb: (access: string, refresh: string | null) => void) {
    this.onTokensRefreshed = cb;
  }

  /** 세션 만료를 알릴 콜백 등록 (auth 스토어가 등록). 안 꽂혀 있으면 종전 그대로. */
  setOnSessionExpired(cb: (() => void) | null) {
    this.onSessionExpired = cb;
  }

  /**
   * 들고 있던 세션을 버리고 «끝났다»고 알린다.
   * ★두 번 알리지 않는다★ 동시에 나간 요청 여럿이 같이 401 을 받아도, 먼저 온 하나가
   * 토큰을 비우므로 뒤따라온 것들은 `had` 가 false 라 조용히 지나간다.
   */
  private expireSession() {
    const had = !!(this.token || this.refreshToken);
    this.clearToken();
    if (had) { try { this.onSessionExpired?.(); } catch { /* 듣는 쪽 오류가 요청을 뒤집지 않는다 */ } }
  }

  private async request<T>(method: string, path: string, body?: any, _isRetry = false): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

    const res = await timedFetch(`${API_BASE}${path}`, {
      method, headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    // 401 → refresh 토큰으로 access 재발급 후 원요청 1회 재시도.
    // (로그인/refresh 엔드포인트 자체는 재시도 대상 아님)
    if (res.status === 401 && !_isRetry && this.refreshToken && !path.startsWith('/api/auth/')) {
      const newAccess = await this.performRefresh();
      if (newAccess) {
        return this.request<T>(method, path, body, true);
      }
      // ★서버가 «거절»한 회만 세션을 끝낸다(Q-175, 2026-10-28)★ 종전에는 refresh 가
      //   네트워크 오류·5xx(DB 장애 503 포함)로 실패해도 로그아웃시켜, 지하철에서 한 번
      //   끊기면 고객이 다시 로그인해야 했다. 닿지 않았으면 세션은 그대로 두고 오류만 낸다.
      if (!this.lastRefreshRejected) {
        throw new Error('서버에 연결하지 못해 로그인 상태를 확인하지 못했습니다 — 잠시 뒤 다시 시도해 주세요.');
      }
      // 갱신 거절 → 로그아웃 상태로 전환하고, **로그인 화면으로 보내라고 알린다**
      this.expireSession();
      throw new AuthExpiredError();
    }

    if (res.status === 401) { this.expireSession(); throw new AuthExpiredError(); }
    if (!res.ok) {
      // ★사유를 버리지 않는다(§178)★ 여태 상태코드만 던져서, 서버가 왜 막았는지를
      // (예: "조건검색식 '○○' 에 규칙이 없습니다") 고객이 볼 자리가 폰에 없었다.
      // 기존 화면들이 `API Error: 400` 문자열로 분기하고 있으므로(`app/login.tsx`,
      // `app/condition-search.tsx`) **접두사는 그대로 두고** 뒤에 사유만 잇는다.
      const detail = await res.text().catch(() => '');
      let reason = '';
      // ★422 의 `detail` 은 문자열이 아니라 **배열**이다 — 여태 통째로 버렸다
      //   (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ · 소스로 셌다 · 추측 0건)★
      //   FastAPI 의 검증 거절은 `detail` 이 `[{type,loc,ctx,…}]` 라 위 `typeof === 'string'`
      //   에 걸리지 않는다. 그래서 `reason` 이 빈 채 `API Error: 422` 만 던져졌고,
      //   `lib/strategySubmitFail.ts` 가 **어느 칸이 왜 틀렸는지**를 한국어로 짓는 표
      //   (`SUBMIT_FIELD_LABEL`·`validationSentence`)를 다 갖고도 **한 번도 닿지 못했다.**
      //   폰 예약매매 등록 폼은 값을 상한까지 다듬지 않고 보내므로(`scheduled-new.tsx` —
      //   칸을 비우면 `0`, 백엔드는 `ge=0.1`) 이 422 는 실제로 떨어지는 갈래다.
      //   ★`message` 는 한 글자도 안 바꾼다★ 화면 여럿이 그 문자열로 분기한다
      //   (`app/login.tsx`·`app/condition-search.tsx`). 배열은 **칸에 따로 실어** 보내고,
      //   읽을 줄 아는 판정만 꺼내 쓴다 — 모르는 화면은 종전과 한 글자도 같다.
      let rawDetail: unknown = null;
      try {
        const j = JSON.parse(detail);
        if (typeof j?.detail === 'string') reason = j.detail.trim();
        else if (j?.detail !== undefined) rawDetail = j.detail;
      } catch { /* JSON 이 아니면 사유가 없는 것으로 본다 — 본문을 지어내지 않는다 */ }
      const err = new Error(reason ? `API Error: ${res.status} — ${reason}` : `API Error: ${res.status}`);
      if (rawDetail !== null) (err as Error & { detail?: unknown }).detail = rawDetail;
      throw err;
    }

    const data = await res.json();
    return { data, status: res.status, headers: res.headers };
  }

  /**
   * HTTP 밖에서 액세스 토큰을 한 번 재발급한다. 성공하면 **새 액세스 토큰**, 실패하면 null.
   *
   * ★왜 값을 내주는가★ 부르는 자리는 실시간 연결(`hooks/useCommunityRealtime`)인데,
   * WS 에는 헤더가 없어 토큰을 **URL 에 실어야** 한다(`?token=`). 그 자리는 이미
   * AsyncStorage 의 같은 토큰을 읽어 쓰고 있으므로 새로 드러나는 것이 없다 —
   * 화면 코드에 시크릿을 넘기지 말라는 `hasToken()` 의 규칙은 그대로다.
   * ★방금 받은 값을 그대로 돌려주는 까닭★ 영속 저장(`onTokensRefreshed` → AsyncStorage)
   * 은 기다리지 않는 쓰기라, 저장이 끝나길 기다렸다 읽으면 낡은 토큰을 집을 수 있다.
   * ★여기서 세션을 끝내지 않는다(§178)★ `performRefresh` 는 **서버가 거절한 회**와
   * **네트워크가 안 닿은 회**를 못 가른다. 지하철에서 한 번 끊긴 것으로 로그아웃시키지
   * 않는다 — 서버가 정말로 거절했다면 다음 API 호출의 401 갈래가 세션을 끝낸다.
   */
  refreshAccessToken(): Promise<string | null> {
    return this.performRefresh();
  }

  /** 직전 refresh 실패가 «서버 거절»(4xx)이었나 — 네트워크·5xx 면 false(Q-175). */
  private lastRefreshRejected = false;

  /** refresh 토큰으로 access 재발급. 동시 401 은 하나의 refresh 로 합류. 실패 시 null. */
  private performRefresh(): Promise<string | null> {
    if (this.refreshInFlight) return this.refreshInFlight;
    const refresh = this.refreshToken;
    if (!refresh) return Promise.resolve(null);

    this.lastRefreshRejected = false;
    this.refreshInFlight = (async () => {
      try {
        const res = await timedFetch(`${API_BASE}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refresh }),
        });
        if (!res.ok) {
          // 4xx(401·403·422 등) = 서버가 refresh 토큰을 받지 않았다. 5xx 는 서버 사정.
          this.lastRefreshRejected = res.status >= 400 && res.status < 500;
          return null;
        }
        const data: RefreshResponse = await res.json();
        if (!data?.access_token) { this.lastRefreshRejected = true; return null; }
        this.token = data.access_token;
        if (data.refresh_token) this.refreshToken = data.refresh_token;
        this.onTokensRefreshed?.(this.token, this.refreshToken);
        return this.token;
      } catch {
        return null;
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }

  get<T>(path: string) { return this.request<T>('GET', path); }
  post<T>(path: string, body?: any) { return this.request<T>('POST', path, body); }
  put<T>(path: string, body?: any) { return this.request<T>('PUT', path, body); }
  patch<T>(path: string, body?: any) { return this.request<T>('PATCH', path, body); }
  delete<T>(path: string) { return this.request<T>('DELETE', path); }

  // === Auth ===
  login(username: string, password: string) {
    return this.post<LoginResponse>('/api/auth/login', { username, password });
  }
  register(username: string, email: string, password: string) {
    return this.post('/api/auth/register', { username, email, password });
  }

  /**
   * 로그아웃을 **서버 접속 기록**(「내 기록 › 접속」)에 한 줄 남긴다.
   *
   * ★이 호출이 하는 일은 «기록» 하나뿐이다(§178)★ 토큰·refresh 를 버리는 일은
   * `store/auth.logout()` 이 이미 하고 있고 여기서는 한 글자도 안 건드린다.
   * 액세스 토큰은 JWT 라 서버가 폐기할 자리도 0곳이다 — 그래서 이 줄의 뜻은
   * 「이 기기에서 로그아웃을 눌렀다」이지 「그 토큰이 더는 안 먹는다」가 아니다.
   *
   * ★왜 `this.post` 를 안 쓰는가★ `request()` 는 401 을 받으면 `expireSession()` 을
   * 불러 `onSessionExpired` 를 때린다 — 그 콜백이 하는 일이 **바로 `auth.logout()`**
   * 이라(`store/auth.ts`) 여기서 쓰면 로그아웃이 스스로를 다시 부른다. 게다가
   * `AuthExpiredError` 를 던져 「세션 만료」 화면으로 밀어 버린다. 로그아웃은 그
   * 기계를 탈 이유가 0건이라 `timedFetch` 로 곧장 나간다(`changePassword` 와 같은 꼴).
   *
   * ★절대 던지지 않는다★ 기록이 실패해도 로그아웃은 그대로 끝나야 한다. 서버가
   * 이 길을 모르는 구버전(404)이어도 마찬가지다.
   *
   * @returns 서버가 줄을 받았는가. 부르는 쪽은 이 값을 기다리지 않아도 된다.
   */
  async recordLogout(): Promise<boolean> {
    // ★들고 있는 세션이 없으면 남길 주인이 없다★ 서버는 토큰으로만 누구인지 안다.
    const token = this.token;
    if (!token) return false;
    try {
      const res = await timedFetch(`${API_BASE}/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      });
      return res.ok;
    } catch {
      /* 네트워크가 끊겨도 로그아웃은 끝난다 — 사유를 지어내지 않고 false 만 낸다. */
      return false;
    }
  }

  /** 회원가입 (데스크톱과 동일한 백엔드 /api/auth/trial-signup — 7일 무료체험 포함).
   *  실패 시 서버 detail 메시지를 그대로 throw 하여 화면에서 정직하게 표시한다. */
  async trialSignup(body: TrialSignupBody): Promise<LoginResponse> {
    // ★이 요청이 두 번 나갔는지를 화면이 알아야 한다★ 가입 POST 는 콜드스타트
    //   재전송 허용 목록에 남아 있다(`src/lib/requestResend.ts`). 서버가 1차를
    //   받아 계정을 만든 뒤 답만 못 준 회에는 2차가 「이미 사용 중인 아이디」로
    //   거절되는데, 그것은 **가입 실패가 아니라 «모름»** 이다.
    //
    // ★그런데 «모름» 으로 끝나는 것보다 나은 길이 있다★ 이 시도를 가리키는 키를
    //   몸통에 실으면, 재전송된 2차는 서버가 1차의 결과(토큰)를 그대로 돌려준다
    //   — 고객은 아무것도 하지 않고 그대로 들어간다. 재전송은 **같은 몸통**을
    //   다시 보내므로 키는 시도당 한 번만 만들면 된다.
    //   구버전 서버는 이 칸을 무시하므로(무시가 기본) 아래 «가름» 은 그대로 남긴다.
    let resent = false;
    const payload = {
      ...body,
      idempotency_key: body.idempotency_key ?? newIdempotencyKey(),
    };
    const res = await timedFetch(`${API_BASE}/api/auth/trial-signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, { onResend: () => { resent = true; } });
    let data: any = null;
    try { data = await res.json(); } catch { /* 비 JSON 응답 */ }
    if (!res.ok) {
      const detail = data?.detail ?? data?.message;
      const err: any = new Error(
        typeof detail === 'string' ? detail : `가입 실패 (HTTP ${res.status})`,
      );
      err.httpStatus = res.status;
      err.resent = resent;
      throw err;
    }
    return data as LoginResponse;
  }

  /**
   * 휴대폰 본인인증 — 가입 **전**에 부른다(토큰 불필요).
   *
   * ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-01, 조각 `ᵈʳᵛ-ᵖʰᵛᵒᵈᵈ`)★
   * 백엔드 `_trial_signup_core`(`auth.py:147`)는 **실 SMS 키가 설정된 배포에서**
   * `sms_service.is_configured() and not _is_phone_verified(...)` 면 가입을
   * 403 「휴대폰 본인인증을 먼저 완료해주세요.」로 막는다. PC 는 그 문을 지나려고
   * 가입 창에서 `phone-verify/request`·`/confirm` 을 부른다
   * (`alpha-desktop/src/api/backend.ts:444·447`). ★폰에는 그 호출이 0곳이었다★
   * (`git grep phone-verify alpha-mobile` = 0건) — 그래서 회장님이 SMS 키를 넣는
   * 순간 **폰 가입은 전원 403** 이고, 고객은 앱 어디에도 없는 인증을 하라는 말을
   * 읽는다. 한쪽이 이미 고친 자국 부류라 정책이 아니라 누락이다.
   *
   * ★`request()` 를 안 쓰는 까닭★ 이 두 요청은 **토큰이 없는** 상태에서 나가고,
   * 실패 사유(`detail`)를 화면이 그대로 읽어야 한다(발송 실패·한도 초과·잘못된
   * 인증번호는 고객이 할 일이 다르다). 그래서 PC 의 `_postDetail` 과 같은 모양으로
   * 둔다 — 서버가 준 `detail` 을 그대로 throw 하고, 없으면 상태코드를 남긴다.
   *
   * ★성공 위장 금지(§178)★ 서버는 문자가 **한 통도 안 나간 회**를 200 이 아니라
   * 503 + 사유로 말한다(`auth.py` 조각 `ᵈʳᵛ-ᵖʰᵛˢⁿᵈᵒᵏ` · `1c55f0ec1`). 여기서
   * `res.ok` 만 보고 성공으로 넘기면 그 정직함이 화면 앞에서 지워진다.
   */
  private async postAuthDetail(path: string, body: unknown): Promise<Record<string, unknown>> {
    const res = await timedFetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    let data: any = null;
    try { data = await res.json(); } catch { /* 비 JSON 응답 */ }
    if (!res.ok) {
      const detail = data?.detail ?? data?.message;
      const err: any = new Error(
        typeof detail === 'string' && detail.trim() ? detail : `요청 실패 (HTTP ${res.status})`,
      );
      err.httpStatus = res.status;
      throw err;
    }
    return (data ?? {}) as Record<string, unknown>;
  }

  /** 인증번호 발송 — `POST /api/auth/phone-verify/request`. 숫자만 보낸다. */
  async phoneVerifyRequest(phone: string): Promise<Record<string, unknown>> {
    return this.postAuthDetail('/api/auth/phone-verify/request', {
      phone: phone.replace(/\D/g, ''),
    });
  }

  /** 인증번호 확인 — `POST /api/auth/phone-verify/confirm`. */
  async phoneVerifyConfirm(phone: string, code: string): Promise<Record<string, unknown>> {
    return this.postAuthDetail('/api/auth/phone-verify/confirm', {
      phone: phone.replace(/\D/g, ''),
      code: code.trim(),
    });
  }

  /** 계정 삭제 (회원 탈퇴) — DELETE /api/auth/me, body { password }.
   *  성공: { deleted: true }. 실패(비밀번호 오류 등)는 서버 detail 을 그대로 throw.
   *  ★`trading_halted:false` 는 매매 엔진을 못 끊었다는 뜻이다★ 그 계정의 주문이
   *  증권사·거래소로 계속 나갈 수 있다 — 화면이 반드시 읽어야 한다
   *  (`src/lib/accountDeleteNotice.ts`). 구버전 백엔드는 이 필드가 없다(=모름). */
  async deleteAccount(password: string): Promise<AccountDeleteResponse> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    const res = await timedFetch(`${API_BASE}/api/auth/me`, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ password }),
    });
    let data: any = null;
    try { data = await res.json(); } catch { /* 비 JSON 응답 */ }
    if (!res.ok) {
      const detail = data?.detail ?? data?.message;
      throw new Error(typeof detail === 'string' ? detail : `계정 삭제 실패 (HTTP ${res.status})`);
    }
    // 성공 위장 금지 — deleted 가 명시적으로 true 일 때만 성공이고, 매매 중단 여부는
    // 백엔드가 boolean 으로 말해 준 경우에만 옮긴다(없으면 '모름').
    const out: AccountDeleteResponse = { deleted: data?.deleted === true };
    if (typeof data?.trading_halted === 'boolean') out.trading_halted = data.trading_halted;
    if (typeof data?.warning === 'string' && data.warning.trim()) out.warning = data.warning;
    return out;
  }

  /**
   * 비밀번호 변경(로그인 사용자) — `POST /api/auth/password/change`
   * (2026-09-26 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ᵖʷᶜ⁾` · PC↔폰 대조에서 났다)
   *
   * ★`request()` 를 안 쓰는 까닭은 둘이다★
   *   ⑴ **새 토큰쌍을 받아 저장해야 한다.** 백엔드가 `token_version` 을 올려 기존
   *      토큰을 폐기하므로(`password_reset.py:524`), 본문의 `access_token`·
   *      `refresh_token` 을 여기서 갈아 끼우지 않으면 고객은 바꾸자마자 401 로 튕긴다.
   *      영속 저장은 refresh 가 쓰는 그 콜백 한 벌(`onTokensRefreshed`)에 맡긴다.
   *   ⑵ **본문을 못 읽은 회를 「성공」으로 읽으면 안 된다.** 2xx 인데 파싱이 깨지면
   *      바뀌었는지 **모르는** 것이고, 그 갈래를 화면이 따로 말한다
   *      (`lib/passwordChangeForm.passwordChangeOutcome`). PC 가 같은 규칙이다.
   *
   * ★401 은 한 번만 되물어 본다(PC `backend.ts:531` 과 같은 꼴)★ `request()` 는
   *   `/api/auth/` 로 시작하는 길을 재시도에서 빼 두는데(로그인·refresh 자신),
   *   이 길은 **세션이 있어야** 부르는 길이라 그 규칙에 걸리면 안 된다.
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<PasswordChangeResult> {
    const body = JSON.stringify({ current_password: currentPassword, new_password: newPassword });
    const send = () => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
      return timedFetch(`${API_BASE}/api/auth/password/change`, { method: 'POST', headers, body });
    };
    let res = await send();
    if (res.status === 401 && this.refreshToken) {
      const refreshed = await this.performRefresh();
      if (refreshed) res = await send();
    }
    if (!res.ok) {
      // ★사유를 버리지 않는다(§178)★ 서버는 「현재 비밀번호가 일치하지 않습니다」·
      //   「새 비밀번호가 현재 비밀번호와 같습니다」를 `detail` 로 말해 준다.
      let detail = '';
      try {
        const err = await res.json();
        detail = typeof err?.detail === 'string' ? err.detail : '';
      } catch {
        /* 본문을 못 읽었다 — 상태코드만 남긴다. 사유를 지어내지 않는다. */
      }
      throw new Error(detail || `변경 실패 (${res.status})`);
    }
    try {
      const parsed = await res.json();
      const access = typeof parsed?.access_token === 'string' ? parsed.access_token : '';
      if (access) {
        this.token = access;
        if (typeof parsed?.refresh_token === 'string' && parsed.refresh_token) {
          this.refreshToken = parsed.refresh_token;
        }
        this.onTokensRefreshed?.(access, this.refreshToken);
      }
      return {
        ok: parsed?.ok === true,
        message: typeof parsed?.message === 'string' ? parsed.message : undefined,
      };
    } catch {
      // 2xx 는 받았는데 본문을 못 읽었다 = **바뀌었는지 모르고**, 새 토큰쌍도 못 받았다.
      return { ok: false, unconfirmed: true };
    }
  }

  // === Account ===
  getAccountSummary() { return this.get<any>('/api/account/summary'); }
  getHoldings() { return this.get<any[]>('/api/account/holdings'); }
  getExecuted() { return this.get<any[]>('/api/account/executed'); }
  getPending() { return this.get<any[]>('/api/account/pending'); }
  // `days` 는 집계 창 길이(오늘 포함, 1~366). 생략하면 서버 기본 30 — 종전과 같은 요청이다.
  // ★구버전 백엔드는 이 질의를 무시하고 30 일을 준다★ 그래도 안전하다 — 호출부는
  // 요청한 길이를 믿지 않고 **받은 레코드의 날짜**로 무엇을 덮었는지 판정한다
  // (`src/lib/realizedScope.ts` 의 `monthToDateRealized`). 짧게 왔으면 화면이 그 사실을 말한다.
  //
  // ★종전의 `year`·`month` 는 지웠다★ 라우트(`app/api/routes/account.py:284`)가 그 두
  // 질의를 받은 적이 없어 서버에서 그냥 버려졌다 — 붙여 보내면 '월별 조회가 된다' 고
  // 잘못 읽게 된다. 넘기던 곳은 없었다(`useProfit` 뿐이고 그 훅을 쓰는 화면이 0곳).
  getProfit(days?: number) {
    const params = new URLSearchParams();
    if (days && Number.isFinite(days)) params.set('days', String(Math.round(days)));
    return this.get<any[]>(`/api/account/profit?${params}`);
  }

  // 전 기간 누적 실현손익 — `/profit` 의 `cumulative` 는 **받은 창 안의 누계**라
  // 창 밖의 과거가 빠져 있다. 이 경로는 기간 제한 없이 청산분을 합친 값을 준다.
  // ★구버전 백엔드에는 이 경로가 없다(404 → throw)★ 호출부는 실패를 `null` 로
  // 받아 카드를 아예 안 그린다 — 없는 값을 0 으로 말하지 않는다(§178).
  getLifetimeRealized() { return this.get<LifetimeRealized>('/api/account/profit/lifetime'); }

  // === Market ===
  getIndices() { return this.get<any>('/api/market/indices'); }
  getOrderbook(code: string) { return this.get<any>(`/api/market/orderbook/${code}`); }
  getChart(code: string, period?: string) {
    return this.get<any[]>(`/api/market/chart/${code}${period ? `?period=${period}` : ''}`);
  }

  // === Strategy ===
  getStrategies() { return this.get<any[]>('/api/strategy'); }
  createStrategy(data: any) { return this.post('/api/strategy', data); }
  updateStrategy(id: number, data: any) { return this.put(`/api/strategy/${id}`, data); }
  // ★`saveSettings` 는 안 건드린다★ `/api/strategy/settings` 라는, 백엔드에
  //   실제로는 없는 경로를 부른다 — 부르는 화면이 0곳이라(실측) 죽은 채 두고,
  //   PC·폰 공통값 동기화는 바로 아래 둘이 쓰는 **실재하는** `/api/settings`
  //   (`GET/PATCH`, `UserSettings` 테이블)를 쓴다.

  /** 사용자 환경설정 전체 조회. 미인증/네트워크 오류면 `null`(지어내지 않는다 — §178). */
  async getUserSettings(): Promise<Record<string, unknown> | null> {
    try {
      const res = await this.get<Record<string, unknown>>('/api/settings');
      return res.data ?? null;
    } catch {
      return null;
    }
  }

  /** 환경설정 일부만 서버에 반영(PATCH — 보낸 칸만 바뀌고 나머지는 그대로). */
  async patchUserSettings(partial: Record<string, unknown>): Promise<boolean> {
    try {
      await this.patch('/api/settings', partial);
      return true;
    } catch {
      return false;
    }
  }

  // === Stocks ===
  searchStocks(filter?: string) { return this.get<any[]>(`/api/stocks/search${filter ? `?filter=${filter}` : ''}`); }
  getWatchlist() { return this.get<any[]>('/api/stocks/watchlist'); }

  // === Order ===
  buyOrder(data: { code: string; qty: number; price: number; type?: string }) {
    return this.post('/api/order/buy', data);
  }
  sellOrder(data: { code: string; qty: number; price: number; type?: string }) {
    return this.post('/api/order/sell', data);
  }
  // 필드 이름은 백엔드 스키마를 따른다 — `app/schemas/schemas.py:392`
  // `class OrderModify: order_number: str · new_price: float · new_quantity: int`
  // (셋 다 필수). 여기가 `order_no`/`qty`/`price` 로 적혀 있어 부르는 순간 422 가 났다
  // (부르는 곳이 0곳이라 여태 안 밟혔다, 조각 ㋿¹⁹⁵′ᶜ).
  modifyOrder(data: { order_number: string; new_price: number; new_quantity: number }) {
    return this.post('/api/order/modify', data);
  }
  // 필드 이름은 백엔드 스키마를 따른다 — `app/schemas/schemas.py:398`
  // `class OrderCancel: order_number: str`. 여기가 `order_no` 로 적혀 있어
  // 부르는 순간 422 가 났다(부르는 곳이 0곳이라 여태 안 밟혔다, 조각 ㋿¹⁹⁵′ᵇ).
  cancelOrder(data: { order_number: string }) {
    return this.post('/api/order/cancel', data);
  }

  // === Info ===
  getNews() { return this.get<any[]>('/api/info/news'); }
  getDisclosure() { return this.get<any[]>('/api/info/disclosure'); }

  // === Messages ===
  getMessages() { return this.get<any[]>('/api/messages'); }

  // === v9 멀티 인스턴스 (2026-05-10~) ===
  // 자산군 분리: stock(키움/한투/이베스트...) / crypto(업비트/빗썸/코인원) / futures(바이낸스/바이비트/OKX)
  listInstances() {
    return this.get<InstanceDto[]>('/api/instances');
  }
  createInstance(body: InstanceCreateBody) {
    return this.post<InstanceDto>('/api/instances', body);
  }
  deleteInstance(id: number) {
    return this.delete<void>(`/api/instances/${id}`);
  }
  startInstance(id: number) {
    return this.post<any>(`/api/instances/${id}/start`);
  }
  stopInstance(id: number) {
    return this.post<any>(`/api/instances/${id}/stop`);
  }
  pauseInstance(id: number) {
    return this.post<any>(`/api/instances/${id}/pause`);
  }
  placeInstanceOrder(id: number, body: InstanceOrderBody) {
    return this.post<InstanceOrderResp>(`/api/instances/${id}/order`, body);
  }
  // ★WO-B5 (2026-10-28)★ 인스턴스 주문 취소·정정 — `Order` 표를 보는 `/api/order/cancel|modify`
  //   는 이 경로로 낸 주문을 못 찾는다. 서버가 인스턴스 어댑터를 직접 부른다. 501 = 이 연결은 미지원.
  cancelInstanceOrder(id: number, body: { order_no: string; symbol?: string; side?: 'buy' | 'sell'; qty?: number }) {
    return this.post<InstanceManageResp>(`/api/instances/${id}/cancel`, body);
  }
  modifyInstanceOrder(id: number, body: { order_no: string; symbol: string; side?: 'buy' | 'sell'; qty: number; price: number }) {
    return this.post<InstanceManageResp>(`/api/instances/${id}/modify`, body);
  }
  // ★2026-09-05 조각 ㋿¹⁹⁵ᶠ′★ 이 인스턴스 broker 가 말하는 매수가능 현금 (READ-ONLY).
  //   `Account.cash_balance`(`/api/account/summary`)를 「매수가능」이라 적으면 안 된다 —
  //   인스턴스 주문(`placeInstanceOrder`)은 그 게이트를 타지 않고 broker 에 직행한다.
  //   중지된 계좌는 금액이 `null` 이고 `reason` 이 사유를 말한다(0 을 만들지 않는다).
  getInstanceStockBalance(id: number) {
    return this.get<InstanceStockBalance>(`/api/instances/${id}/stock-balance`);
  }
  // ★2026-09-06 조각 ⓒ-3′★ 코인 계좌의 **읽기전용** 연결 확인 (주문·체결 0건).
  //   등록 직후 이걸 한 번 부르면 「거래소가 이 키를 받아 줬는가」를 정직하게
  //   말할 수 있다. 못 읽으면 금액이 `null` 이고 `reason` 이 사유를 말한다.
  //   PC 는 이미 같은 라우트를 쓴다(`getCryptoBalance` · 조각 3 `7e967cf74`).
  getInstanceCryptoBalance(id: number) {
    return this.get<InstanceCryptoBalance>(`/api/instances/${id}/crypto-balance`);
  }
  // v10.8.6 — 모의투자 state 리셋 (mock only)
  resetMockState(id: number) {
    return this.post<{ ok: boolean; message: string }>(`/api/instances/${id}/reset-mock`);
  }
  // v10.9 — 모의투자 시계열 스냅샷
  getMockSnapshots(id: number) {
    return this.get<{ instance_id: number; count: number; snapshots: MockSnapshot[] }>(
      `/api/instances/${id}/mock-snapshots`,
    );
  }
  getInstancesDashboard() {
    return this.get<InstanceDashboard>('/api/instances/dashboard');
  }

  // === 내장 모의투자 (/api/paper-trading/*) ===
  // 증권사 계정·API 키 없이 실시세로 체결한다. 기존 /api/instances/* 모의 인스턴스
  // 경로를 대체하지 않는다 — 둘 다 유지된다.
  // ★§178★ 실시세가 없으면 백엔드가 체결을 만들지 않고 사유를 돌려준다.
  //   화면은 그 사유를 그대로 보여줘야 한다.
  /**
   * 전 종목 검색 — **5자산군 전부**.
   *
   * ★왜 필요한가★ 드롭다운 목록은 자산군마다 앞에서 잘린다. 잘린 뒤쪽 종목을
   * 아는 고객은 그 자산군에서 자기 종목을 고를 방법이 아예 없었다.
   * 자기가 아는 종목이 없으면 '실제 체험' 이 되지 않는다.
   */
  searchMyPaperStocks(
    q: string,
    limit = 20,
    market: PaperMarket = 'kr_stock',
  ) {
    return this.get<{
      /**
       * market: 국내는 'KOSPI'/'KOSDAQ', 해외는 KIS 거래소코드 'NAS'/'NYS'/'AMS'.
       *   ★코인·글로벌에는 없다★ 거래소 목록이 주지 않는 값이라 비워 둔다 —
       *   자리를 채우려고 지어내지 않는다(§178). 화면은 있을 때만 표시한다.
       * caution: 거래소가 지정한 사실만 — '관리종목'/'스팩'/''(해외는 항상 '').
       */
      items: { code: string; name: string; market?: string; caution?: string }[];
      available: boolean;
      /** 목록을 못 받았거나 결과가 없으면 그 사유가 온다. */
      reason: string;
    }>(
      `/api/paper-trading/search?q=${encodeURIComponent(q)}&limit=${limit}&market=${market}`,
    );
  }
  /**
   * 모의투자가 실전과 어디서 다른지. 무엇이 다른지 모르면 체험이 아니라 오해다.
   */
  getMyPaperDisclosures(market: PaperMarket = 'kr_stock') {
    return this.get<{
      market: string;
      items: { title: string; detail: string }[];
      notice: string;
    }>(`/api/paper-trading/disclosures?market=${market}`);
  }
  getMyPaperQuote(code: string, market: PaperMarket = 'kr_stock') {
    return this.get<MyPaperQuote>(
      `/api/paper-trading/quote?code=${encodeURIComponent(code)}&market=${market}`,
    );
  }
  /**
   * 일봉 차트.
   *
   * ★심볼은 쿼리로 보낸다★ 경로형(`/chart/{code}`)은 슬래시 심볼(BTC/USDT)이
   * 인코딩해도 라우팅 전에 풀려 404 가 된다 — 글로벌 현물·선물을 담지 못한다.
   * ★자산군을 함께 보낸다★ 없으면 무엇을 물어도 주식 소스로 가서, 코인 심볼은
   * 사유 없이 빈 결과가 온다.
   */
  getMyPaperChart(code: string, days = 180, market: PaperMarket = 'kr_stock') {
    return this.get<MyPaperChart>(
      `/api/paper-trading/chart?code=${encodeURIComponent(code)}&days=${days}&market=${market}`,
    );
  }
  /**
   * 실전 전환 준비 상태 — 자산군별로 **무엇이 남았는지**.
   *
   * ★읽기 전용이다★ 이 호출로 실자금 주문 권한이 열리지 않는다. 준비물
   * (라이선스·실거래 연결·연습 기록)을 사실대로 보고할 뿐이다.
   *
   * ★화면은 이 응답에 해석을 덧붙이면 안 된다★ "지금 실전 가세요" 류를 붙이면
   * 투자자문이 된다. `ready` 는 준비물이 갖춰졌다는 뜻일 뿐이다.
   */
  getGoLiveReadiness() {
    return this.get<GoLiveReadiness>('/api/paper-trading/go-live/readiness');
  }
  /**
   * "이 자산군은 실전으로 넘어갔다" 고 남긴다 — **기록이지 주문이 아니다**.
   *
   * ★여기서 실자금 주문 권한이 하나도 열리지 않는다★ 실주문 가능 여부는
   * 지금처럼 라이선스·증권사 실전 키가 정한다. 준비물이 안 갖춰졌으면
   * 서버가 `ok:false` 와 사유를 준다 — 화면은 그 사유를 **그대로** 띄운다.
   */
  markGoLive(market: PaperMarket) {
    return this.post<GoLiveMarkResult>('/api/paper-trading/go-live/mark', { market });
  }
  /** 잘못 표시했을 때 되돌린다 — 해제하면 남은 준비물 안내가 다시 보인다. */
  unmarkGoLive(market: PaperMarket) {
    return this.post<GoLiveMarkResult>('/api/paper-trading/go-live/unmark', { market });
  }
  /**
   * 지금 들고 있는 종목코드만 — 조건검색이 스캔 대상으로 쓴다.
   *
   * ★`getMyPaperPortfolio` 를 대신 부르면 안 된다★ 그 경로(`/portfolio`)는
   * 조회하면서 만료 주문을 정리하고 대기 주문을 **체결시킨 뒤** `newly_filled`
   * 를 돌려주는데, 그것을 화면에 띄우는 곳은 모의투자 화면 하나뿐이다.
   * 조건검색이 부르면 **체결 알림을 삼켜** 고객이 자기 지정가 주문 체결을
   * 영영 모르게 된다. 아래 경로는 읽기만 한다(계좌를 만들지도 않는다).
   */
  getMyPaperHoldingsSymbols() {
    return this.get<PaperHoldingsSymbolsResp>('/api/paper-trading/holdings-symbols');
  }
  getMyPaperPortfolio(market: PaperMarket = 'kr_stock') {
    return this.get<MyPaperPortfolio>(`/api/paper-trading/portfolio?market=${market}`);
  }
  getMyPaperTrades(limit = 50, market: PaperMarket = 'kr_stock') {
    return this.get<{ trades: MyPaperTrade[] }>(
      `/api/paper-trading/trades?limit=${limit}&market=${market}`,
    );
  }
  /** 자산군별 거래 가능 종목. 코인은 업비트 원화마켓(공개 API) — 실패 시 빈 목록. */
  getMyPaperMarkets(market: PaperMarket = 'kr_stock') {
    return this.get<{ market: string; available: boolean; items: { code: string; name: string }[] }>(
      `/api/paper-trading/markets?market=${market}`,
    );
  }
  placeMyPaperOrder(body: {
    code: string; side: 'buy' | 'sell'; qty: number;
    order_type: '지정가' | '시장가'; price?: number; market?: PaperMarket;
  }) {
    return this.post<MyPaperOrderResult>('/api/paper-trading/order', {
      market: 'kr_stock', ...body,
    });
  }
  /**
   * 대기(예약) 지정가 주문 취소 — 잡아둔 예수금이 풀린다.
   *
   * ★왜 모바일에도 필요한가★ 거래시간 게이트가 생기면서 장외 지정가는 전부
   * 예약주문이 된다. 취소 수단이 없으면 고객은 예수금이 묶인 채 풀 방법이 없다.
   */
  cancelMyPaperOrder(orderNo: string, market: PaperMarket = 'kr_stock') {
    return this.delete<{ ok: boolean; reason: string; refunded?: number }>(
      `/api/paper-trading/order/${encodeURIComponent(orderNo)}?market=${market}`,
    );
  }
  /**
   * 모의투자 계좌 초기화.
   *
   * ★시드를 기본으로 넘기지 않는다★ 예전에는 10,000,000 을 하드코딩해 두어
   * 달러 계좌(해외주식·글로벌 현물/선물)에 원화 기준값이 들어갈 수 있었다.
   * 생략하면 백엔드가 자산군 시드(원화 1천만 / 달러 7천)를 쓴다 — 기준이
   * 한 곳에만 있어야 어긋나지 않는다.
   */
  resetMyPaperAccount(market: PaperMarket = 'kr_stock', seed_cash?: number) {
    return this.post<{ ok: boolean; cash: number; seed_cash: number }>(
      '/api/paper-trading/reset',
      seed_cash === undefined ? { market } : { seed_cash, market },
    );
  }
  /** 간편 모의투자 실현 성과. 승률은 청산 매도만 — 표본이 적으면 reliable=false. */
  /**
   * 5자산군 계좌를 한 번에 비교 — 어디서 잘하고 있는지 보기 위한 것.
   *
   * ★사실 보고이지 투자 판단 제안이 아니다★ 어느 자산군을 하라거나 실전으로
   * 가라는 해석을 화면에 붙이면 투자자문이 된다 — 숫자만 보여준다.
   */
  getMyPaperAllMarkets() {
    return this.get<MyPaperAllMarkets>('/api/paper-trading/summary');
  }

  getMyPaperPerformance(market: PaperMarket = 'kr_stock') {
    return this.get<MyPaperPerformance>(
      `/api/paper-trading/performance?market=${market}`,
    );
  }
  // v9: instance_sync_engine 캐시 — broker API 미호출, 즉시 응답
  getInstanceSyncCache() {
    return this.get<InstanceSyncCacheResp>('/api/instances/sync-cache');
  }

  // === v9 LEGAL — 예약 매매 (한국 시스템트레이딩 표준, 사용자 사전 동의) ===
  getScheduledConsentText() {
    return this.get<{ text: string }>('/api/strategies/scheduled/consent-text');
  }

  // v10.5 — 등록 전 사전 시뮬레이션 (consent 없이 호출 가능)
  previewScheduled(body: ScheduledPreviewBody) {
    return this.post<ScheduledPreviewResult>('/api/strategies/scheduled/preview', body);
  }

  // 등록 전 종목 대조 — 등록이 거는 두 대조(자산군 모양 · 코인 상장목록)만 떼어 본다.
  // 시뮬레이션이 없으므로 진입조건을 가리지 않는다(조건검색 계열은 `/preview` 가 아직 못 받는다).
  // 400 이 아니라 { ok, symbol, reason } 으로 오므로 종목칸 아래에 사유를 그대로 띄운다.
  // ★ok=true 가 '반드시 등록된다'는 뜻은 아니다★ 사이즈·통화·인스턴스는 등록 시점에 본다.
  checkScheduledSymbol(assetClass: string, symbol: string) {
    return this.post<ScheduledSymbolCheckDto>('/api/strategies/scheduled/check-symbol', {
      asset_class: assetClass,
      symbol,
    });
  }

  // v10.5 — AI 코파일럿
  askCopilot(body: CopilotAskBody) {
    return this.post<CopilotReply>('/api/ai/copilot/ask', body);
  }

  createScheduled(body: ScheduledStrategyCreateBody) {
    return this.post<ScheduledStrategyDto>('/api/strategies/scheduled', body);
  }
  listScheduled(status?: string) {
    const q = status ? `?status=${status}` : '';
    return this.get<ScheduledStrategyDto[]>(`/api/strategies/scheduled${q}`);
  }
  getScheduledPerformance() {
    return this.get<ScheduledPerformance>('/api/strategies/scheduled/performance');
  }
  getScheduled(id: number) {
    return this.get<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}`);
  }
  cancelScheduled(id: number) {
    return this.delete<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}`);
  }

  /**
   * 일시정지(`paused`)된 전략을 다시 켠다 — `[paused_from=X]` 마커로 원래 상태
   * (감시중/보유중)로 되돌아간다. 마커가 없으면 서버가 보유 수량으로 판단한다.
   *
   * ★취소와 다르다★ 취소(`cancelScheduled`)는 되돌릴 수 없고, 재개는 멈추기 전
   * 상태 그대로 이어 간다. 폰에는 이 경로가 0곳이라 인스턴스 일시정지·긴급정지로
   * 멈춘 전략을 다시 켤 길이 없었다(PC 는 `StrategyRunList` 에 이미 있다).
   * 실패는 서버가 400 으로 사유를 준다 — 문장을 그대로 화면에 올린다(§178).
   */
  resumeScheduled(id: number) {
    return this.post<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/resume`, {});
  }

  /**
   * 매수정지 — **신규매수만** 막고 매도(청산)는 계속 감시한다.
   *
   * ★왜 폰에 필요한가(2026-09-27 · BACKLOG ᵈʳᵛ-ᵇʰᵃˡᵗ²⑴ · 소스로 셌다)★ 라우트는
   * 진작부터 둘 다 있고(`routes/scheduled_strategy.py:1536` `/halt-buy` · `:1557`
   * `/resume-buy`) 목록 응답도 `buy_halted` 를 싣는데, 그것을 «부르는» 자리는
   * **PC 매매화면 '전략' 탭 하나**뿐이었다(`alpha-desktop/src/api/backend.ts:2015`).
   * 폰에는 이 함수조차 0곳이라, 직전 조각이 폰 카드에 「⏸ 매수정지」 한 줄을 세운
   * 뒤에도 고객은 폰만 들고 있으면 **그것을 끌 수 없었다** — PC 를 켜야 했다.
   *
   * ★일시정지(`pauseScheduled`)와 다르다★ 일시정지는 매도 감시까지 멈춘다. 이쪽은
   * 진입(`engine:4282`)·남은 분할매수 조각(`:4474`)·물타기(`:4589`)만 건너뛰고
   * 청산은 어느 갈래에서도 막지 않는다.
   * 응답은 목록·상세와 같은 한 벌이라 `buy_halted` 가 바뀐 값으로 온다.
   */
  haltBuyScheduled(id: number) {
    return this.post<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/halt-buy`, {});
  }

  /** 매수정지 해제 — 신규매수·물타기·남은 분할 조각을 다시 내보낸다. */
  resumeBuyScheduled(id: number) {
    return this.post<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/resume-buy`, {});
  }

  /**
   * 계좌(인스턴스)를 [중지]/[일시정지] 하며 **함께 멈춘** 전략을 한 번에 다시 켠다.
   *
   * ★왜 필요한가★ 계좌를 멈추면 그 계좌 전략이 한꺼번에 `paused` 가 되는데
   * (`pause_strategies_for_instance`), 되살리는 길은 `resumeScheduled` 한 건씩뿐이라
   * 열 개를 걸어 둔 고객은 열 번을 눌러야 했다.
   * ★200 이 성공이 아니다(§178)★ 계좌가 running 이 아니면 아무것도 켜지 않고
   * `{ok:false, reason:'instance_not_running'}` 을 **200 으로** 준다. 던지지 않으므로
   * 본문을 반드시 봐야 한다 — 판정은 `lib/instanceResumeStrategies` 한 곳에서만.
   * ★아무거나 켜지지 않는다★ 서킷브레이커·긴급정지·직접 멈춘 전략은 서버가 건너뛰고
   * 건수(`skipped`)만 돌려준다.
   */
  resumeInstanceStrategies(id: number) {
    return this.post<InstanceResumeStrategiesResp>(`/api/instances/${id}/resume-strategies`, {});
  }

  /**
   * 조건검색식이 지워진 전략에 **내 다른 조건식**을 다시 지정한다.
   *
   * ★고객이 잃는 것이 없어야 한다★ 종목·수량·익절·손절·만기는 그대로 두고 진입
   * 조건식 한 칸(`entry_value`)만 바뀐다 — 그래서 '전략을 새로 등록' 하지 않아도 된다.
   * ★서버가 받는 것만 보낸다★ 조건검색식 진입 + `pending_entry` 만 통과한다
   * (`finqConditionRetargetApplies` 가 같은 잣대로 버튼을 가린다). 그 밖은 400 이고,
   * 사유는 서버 문장 그대로 화면에 올린다(§178).
   */
  retargetEntryCondition(id: number, conditionId: number) {
    return this.post<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/entry-condition`, {
      condition_id: conditionId,
    });
  }

  /**
   * 이미 등록된 국내주식 예약 전략의 **주문 접수 시간대**를 바꾼다 — `venue` 재지정.
   *
   * ★왜 폰에 생겼나★ 백엔드는 `POST /api/strategies/scheduled/{id}/venue` 를 이미
   * 열어 두었고 PC 는 쓰고 있는데(`retargetScheduledVenue`), 폰은 이 경로가 **0건**
   * 이라 값을 **읽기만** 했다. 폰만 쓰는 고객은 15:30 뒤에도 20:00 까지 주문이
   * 나가는 것(`auto` 기본값)을 막으려면 **살아 있는 전략을 취소하고 처음부터 다시
   * 등록**하는 수밖에 없었다(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²ᵃ).
   *
   * ★바뀌는 것은 접수 시간대 하나뿐이다★ 종목·수량·진입·익절·손절·만기는 그대로다.
   * 실주문 경로도 아니다 — 어댑터는 `venue` 를 받지도 않는다. 체결 거래소 지정이
   * **아니며**, 실제 체결 장소는 증권사가 정한다.
   * ★서버가 막는 갈래가 있다★ 국내주식 아님·이미 종료된 전략 400 · 표 밖의 값 422 ·
   * 남의 전략 404. 실패는 삼키지 않고 서버 문장을 그대로 화면에 올린다(§178).
   * 응답은 목록과 같은 한 벌이라 `venue` 가 바뀐 값으로 온다.
   */
  retargetScheduledVenue(id: number, venue: 'krx' | 'nxt' | 'auto') {
    return this.post<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/venue`, { venue });
  }

  // === 커뮤니티 (익명 + AI 애널리스트) — 2026-07 ===
  listCommunityPosts(params?: { category?: string; symbol?: string; page?: number }) {
    const q = new URLSearchParams();
    if (params?.category && params.category !== '전체') q.set('category', params.category);
    if (params?.symbol) q.set('symbol', params.symbol);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return this.get<CommunityListResp>(`/api/community/posts${qs ? `?${qs}` : ''}`);
  }
  getCommunityPost(id: number) {
    return this.get<CommunityPostDetail>(`/api/community/posts/${id}`);
  }
  createCommunityPost(body: { category: string; symbol?: string; title: string; content: string }) {
    return this.post<CommunityPostDetail>('/api/community/posts', body);
  }
  addCommunityComment(postId: number, content: string) {
    return this.post<CommunityPostDetail>(`/api/community/posts/${postId}/comments`, { content });
  }
  likeCommunityPost(postId: number) {
    return this.post<{ ok: boolean; like_count: number }>(`/api/community/posts/${postId}/like`);
  }
  reportCommunityPost(postId: number) {
    return this.post<{ ok: boolean; hidden: boolean; reports: number }>(`/api/community/posts/${postId}/report`);
  }
  // 본인 글 삭제 (백엔드 `community.py:328` — 본인/어드민만, 소프트 삭제 뒤 `{"ok": true}`)
  deleteCommunityPost(postId: number) {
    return this.delete<{ ok: boolean }>(`/api/community/posts/${postId}`);
  }
  // 작성자 차단/해제 (Apple 1.2 UGC — 차단 작성자의 글은 서버가 목록에서 필터)
  blockCommunityAuthor(postId: number) {
    return this.post<{ blocked: boolean }>(`/api/community/posts/${postId}/block-author`);
  }
  unblockCommunityAuthor(postId: number) {
    return this.delete<{ blocked: boolean }>(`/api/community/posts/${postId}/block-author`);
  }
  getCommunityBlocks() {
    return this.get<{ count: number }>('/api/community/blocks');
  }
  // 차단 전부 해제 (`community.py:392` — 목록 없이 되돌리는 유일한 길, 멱등 `{"removed":n,"count":0}`)
  unblockAllCommunityAuthors() {
    return this.delete<{ removed: number; count: number }>('/api/community/blocks');
  }
  // === 고객 게시판(오류신고·건의) — 백엔드 `app/api/routes/support.py` (2026-09-06) ===
  //   ★한 방향 접수(`/api/v1/consult/submit`)와 다르다★ 그쪽은 보내면 끝이라 고객이
  //   자기가 무엇을 보냈는지도, 답이 왔는지도 다시 볼 수 없었다. 이쪽은 왕복이다.
  //   조회는 **본인 글만**이다(서버가 남의 글을 404 로 감춘다) — 전체는 운영자만.
  listSupportPosts(params?: { page?: number; size?: number }) {
    const q = new URLSearchParams();
    if (params?.page) q.set('page', String(params.page));
    if (params?.size) q.set('size', String(params.size));
    const qs = q.toString();
    return this.get<SupportListResp>(`/api/support/posts${qs ? `?${qs}` : ''}`);
  }
  getSupportPost(id: number) {
    return this.get<SupportPostDetail>(`/api/support/posts/${id}`);
  }
  /**
   * 글 작성. `app_version`·`platform` 은 **클라이언트가 아는 사실**이라 실어 보낸다
   * (서버는 추정하지 않는다). ★버전을 못 읽었으면 빈 값으로 보낸다★ — 틀린 버전을
   * 적으면 CS 가 엉뚱한 빌드를 확인한다(§178, PC 와 같은 원칙).
   */
  createSupportPost(body: {
    kind: string; title: string; content: string; app_version?: string; platform?: string;
  }) {
    return this.post<SupportPostDetail>('/api/support/posts', {
      kind: body.kind,
      title: body.title,
      content: body.content,
      app_version: body.app_version || '',
      platform: body.platform || '',
    });
  }
  /** 고객이 덧붙이는 추가 설명(운영자 답변과 같은 표에 쌓인다). */
  addSupportReply(postId: number, content: string) {
    return this.post<SupportReply>(`/api/support/posts/${postId}/replies`, { content });
  }

  // AI 시황 코멘트 (무료 AI, 공개)
  getAiCommentary() {
    return this.get<AiCommentary>('/api/ai/commentary');
  }

  // === v9 WILD_SNIPER 시그널 스캐너 (실주문 ✗, 추천만) ===
  getSniperConfig(instanceId: number) {
    return this.get<SniperConfigDto>(`/api/sniper/${instanceId}/config`);
  }
  putSniperConfig(instanceId: number, body: Partial<SniperConfigDto>) {
    return this.put<SniperConfigDto>(`/api/sniper/${instanceId}/config`, body);
  }
  startSniper(instanceId: number) {
    return this.post<SniperStartResp>(`/api/sniper/${instanceId}/start`);
  }
  /**
   * ★본문을 버리지 않는다 (2026-10-16 · 조각 `ᵈʳᵛ-ˢⁿᵖʳˢᵗᵖ ㊀`)★ 종전 타입은 `any`
   * 여서 서버가 싣는 `already_stopped`(이미 멈춰 있었다)·`open_positions`(거래소에
   * 남은 포지션)를 읽는 자리가 **0곳**이었다. 판정·문구는 `lib/sniperStopResult`
   * 한 벌이 한다 — 여기서는 모양만 받는다.
   */
  stopSniper(instanceId: number, liquidate: boolean = true) {
    return this.post<{ ok: boolean } & SniperStopResultLike>(
      `/api/sniper/${instanceId}/stop?liquidate=${liquidate}`,
    );
  }
  getSniperStatus(instanceId: number) {
    return this.get<SniperStatusResp>(`/api/sniper/${instanceId}/status`);
  }
  getSniperTrades(instanceId: number, limit = 100, offset = 0) {
    return this.get<SniperTradesResp>(`/api/sniper/${instanceId}/trades?limit=${limit}&offset=${offset}`);
  }

  // === v9.1 시장 브리핑 (AI Scan Lab 스타일 06:00 / 18:00 KST) ===
  getLatestBriefing() {
    return this.get<BriefingResp>('/api/briefing/latest');
  }
  getTodayBriefings() {
    return this.get<{ date: string; morning: BriefingResp | null; evening: BriefingResp | null }>(
      '/api/briefing/today',
    );
  }

  // === v9.2 AI 자동연구 (Nunchi autoresearch 패턴) ===
  getAutoresearchBest() {
    return this.get<AutoresearchBestResp>('/api/ai/autoresearch/best');
  }
  getAutoresearchExperiments(limit = 100) {
    return this.get<{ count: number; items: AutoresearchExperiment[] }>(
      `/api/ai/autoresearch/experiments?limit=${limit}`,
    );
  }
  getAutoresearchSignals() {
    return this.get<AutoresearchSignalsResp>('/api/ai/autoresearch/signals');
  }

  // === v9.2 AI 워크플로우 (clawflows 패턴) ===
  listWorkflows() {
    return this.get<{ items: WorkflowDto[] }>('/api/ai/workflows');
  }
  listEnabledWorkflows() {
    return this.get<{ enabled: string[] }>('/api/ai/workflows/enabled');
  }
  enableWorkflow(name: string) {
    return this.post<{ enabled: string[] }>(`/api/ai/workflows/${encodeURIComponent(name)}/enable`);
  }
  disableWorkflow(name: string) {
    return this.post<{ enabled: string[] }>(`/api/ai/workflows/${encodeURIComponent(name)}/disable`);
  }
  runWorkflow(name: string) {
    return this.post<WorkflowRunResp>(`/api/ai/workflows/${encodeURIComponent(name)}/run`);
  }
  getWorkflowLogs(name: string, limit = 20) {
    return this.get<{ runs: WorkflowRunResp[] }>(
      `/api/ai/workflows/${encodeURIComponent(name)}/logs?limit=${limit}`,
    );
  }

  // === v9.2 실전 모의투자 ===
  getPaperSummary(assetClass: 'kospi' | 'crypto' = 'kospi') {
    return this.get<PaperSummary>(`/api/ai/paper/summary?asset_class=${assetClass}`);
  }
  getPaperTrades(assetClass: 'kospi' | 'crypto' = 'kospi', limit = 100) {
    return this.get<{ trades: PaperTrade[] }>(
      `/api/ai/paper/trades?asset_class=${assetClass}&limit=${limit}`,
    );
  }
  getPaperEquityHistory(assetClass: 'kospi' | 'crypto' = 'kospi', limit = 200) {
    return this.get<{ series: PaperEquitySnapshot[] }>(
      `/api/ai/paper/equity-history?asset_class=${assetClass}&limit=${limit}`,
    );
  }
  getPaperStats(assetClass: 'kospi' | 'crypto' = 'kospi', days = 30) {
    return this.get<PaperStatsResp>(
      `/api/ai/paper/stats?asset_class=${assetClass}&days=${days}`,
    );
  }
  getPaperAccuracy(assetClass: 'kospi' | 'crypto' = 'kospi') {
    return this.get<PaperAccuracyResp>(
      `/api/ai/paper/accuracy?asset_class=${assetClass}`,
    );
  }

  // === v9.3 거래소 (KRX/NXT) ===
  getVenues() {
    return this.get<{ venues: VenueDto[]; nxt_member_brokers: string[] }>('/api/venues');
  }
  getVenueStatus(venueId: 'krx' | 'nxt' | 'auto') {
    return this.get<VenueDto>(`/api/venues/${venueId}/status`);
  }

  // === v9.4 KIS 게이트 (공개 상태) ===
  // ★경로를 두 곳에 적지 않는다★ 실패 안내(「요청: KIS 실거래 게이트 <경로>」)가
  //   같은 값을 적는데, 여태 그쪽은 손으로 베낀 `/api/kis/gate` — **없는 경로**를
  //   고객에게 보여 주고 있었다(§178 · `lib/kisGateFailNote` 머리말). 요청과 안내가
  //   같은 상수를 쓰면 다시 갈라질 수 없다.
  getKisGateStatus() {
    return this.get<{ configured: boolean; mode: 'mock' | 'live'; note: string }>(
      KIS_GATE_ROUTE.path,
    );
  }

  // === v10.4 포트폴리오 종합 ===
  getPortfolioSummary() {
    return this.get<PortfolioSummary>('/api/portfolio/summary');
  }

  getFxRate() {
    return this.get<{ usd_krw: number }>('/api/fx');
  }

  // === v9.4 감사 로그 (본인) ===
  getMyAuditLog(days = 7, action?: 'BUY' | 'SELL' | 'CANCEL', limit = 200) {
    const params = new URLSearchParams({ days: String(days), limit: String(limit) });
    if (action) params.set('action', action);
    return this.get<MyAuditResp>(`/api/audit/my-orders?${params}`);
  }

  // === 매매일지 (본인) ===
  // 상한은 라우트가 받는 범위 안에서만 쓴다(`trade_logs.py:56` — limit 1~1000, days 1~365).
  // `offset` 은 [더 보기] 가 쓴다 — 라우트가 이미 받고 `total` 도 돌려준다(`trade_logs.py:57`).
  // ★`search` 는 종목코드·종목명 «부분일치»다★ 라우트의 `symbol` 은 코드 **완전일치**라
  // 「삼성전자」로는 한 건도 안 걸린다. 고객이 아는 건 코드가 아니므로 이쪽을 쓴다
  // (`trade_logs.py` `_search_clause`). 서버가 40자까지만 받으므로 여기서 자른다.
  // ★`assetClass` 는 화면이 이미 거른 값만 받는다★ 라우트는 코드 일곱만 받고
  // (`trade_logs.py:TRADE_LOG_ASSET_CLASSES`) 표 밖의 값에는 422 를 준다 — 그 회는
  // 「기록이 없습니다」가 아니라 조회 «실패» 인데 고객은 0건으로 읽는다(§178).
  // 그래서 부르는 쪽이 `tradeAssetParam` 으로 먼저 걸러 넘긴다.
  getMyTradeLogs(days = 7, event?: string, limit = 100, offset = 0, search?: string, assetClass?: string) {
    const params = new URLSearchParams({ days: String(days), limit: String(limit) });
    if (event) params.set('event', event);
    if (offset > 0) params.set('offset', String(offset));
    const s = (search ?? '').trim().slice(0, 40);
    if (s) params.set('search', s);
    const ac = (assetClass ?? '').trim();
    if (ac) params.set('asset_class', ac);
    return this.get<MyTradeLogsResp>(`/api/trade-logs?${params}`);
  }

  // === 접속 기록 (본인) ===
  // ★폰에는 이 라우트를 두드리는 자리가 없었다★ PC 는 「내 기록 › 접속」이 이미 쓴다.
  // 상한은 라우트가 받는 범위 안에서만 쓴다(`access_logs.py` — days 1~365, limit 1~1000).
  // `device_type` 은 서버가 내려준 `device_types` 중에서만 보낸다 — 화면이 갈래를 짓지
  // 않는다(§178 — 고를 수 있는데 반드시 0건인 값을 만들지 않는다).
  // ★`clientApp` 은 맨 뒤에 붙였다★ 종전 자리를 한 칸도 밀지 않는다 — 이 메서드를
  //  부르는 자리가 위치 인자로만 넘긴다(`app/access-logs.tsx`). `client_apps` 중에서만
  //  보낸다(화면이 갈래를 짓지 않는다 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂-ⓑ). 안 넘기면 쿼리가
  //  종전과 한 글자도 같다 — 옛 백엔드에 붙어도 같은 질의다.
  getMyAccessLogs(
    days = 30,
    event?: string,
    deviceType?: string,
    limit = 100,
    offset = 0,
    clientApp?: string,
  ) {
    const params = new URLSearchParams({ days: String(days), limit: String(limit) });
    if (event) params.set('event', event);
    if (deviceType) params.set('device_type', deviceType);
    if (clientApp) params.set('client_app', clientApp);
    if (offset > 0) params.set('offset', String(offset));
    return this.get<MyAccessLogsResp>(`/api/access-logs?${params}`);
  }

  // === v9.4 사용자 알림 통합 (감사 로그 기반) ===
  getNotifications(days = 30, limit = 100) {
    return this.get<{
      count: number;
      days: number;
      /** 서버가 들고 있는 「이 시각 이전은 읽음」 기준. 없으면 읽은 것이 없다. */
      read_at?: string | null;
      items: NotificationItem[];
      /**
       * ★서버가 「저장된 알림을 못 읽어 목록에서 빠졌다」고 하는 칸(§178)★
       * 라우트는 `Message` 조회가 터진 회에 감사 로그만 담아 **200 으로** 준다
       * (`app/api/routes/notifications.py:275`). 이 둘을 버리면 짧아진 목록이
       * 온전한 목록처럼 보이고, 하나도 없는 회에는 「알림이 없습니다」가 뜬다.
       * 사유 문구의 주인은 서버다 — 화면이 지어내지 않는다.
       */
      partial?: boolean;
      missing?: string;
    }>(`/api/notifications?days=${days}&limit=${limit}`);
  }

  /**
   * 「모두 읽음」 기준을 **서버에** 남긴다(조각 ⓜ-1). 기기가 바뀌어도 같은 기준을 쓴다.
   * ★실패는 본문 `ok:false` 에만 있다★ 이 라우트는 저장에 실패해도 HTTP 200 이다.
   */
  markAllNotificationsRead(until?: string | null) {
    return this.post<NotificationReadSync>(
      '/api/notifications/read-all',
      until ? { until } : {},
    );
  }

  /** 서버의 읽음 기준을 지운다(다시 안 읽음). 실패는 본문 `ok:false`. */
  resetNotificationsRead() {
    return this.post<NotificationReadSync>('/api/notifications/read-reset', {});
  }

  // === v9.4 푸시 카테고리 토글 ===
  getPushPreferences() {
    return this.get<{ categories: PushCategories; available: string[] }>('/api/push/preferences');
  }
  setPushPreferences(categories: PushCategories) {
    return this.put<{ saved: boolean; categories: PushCategories }>(
      '/api/push/preferences',
      { categories },
    );
  }
  getMyPushTokens() {
    return this.get<{ count: number; tokens: PushTokenInfo[] }>('/api/push/my-tokens');
  }

  // === v11 온보딩 진행률 ===
  getOnboardingProgress() {
    return this.get<OnboardingProgress>('/api/onboarding/progress');
  }
  markOnboardingStep(step: OnboardingStep, feature?: string) {
    return this.post<{ ok: boolean; newly_recorded: boolean; progress: OnboardingProgress }>(
      '/api/onboarding/mark',
      { step, feature: feature ?? '' },
    );
  }

  // === v15 — 인스턴스 생성 시 connection_type 전달 (OCX / OpenAPI) ===
  // createInstance 는 기존 메서드. body 에 connection_type 추가만 하면 됨.

  // === v17 — 내 라이선스 + 한도/사용량 (유저 플로우 갭) ===
  getMyLicense() {
    return this.get<MyLicense>('/api/account/license');
  }

  // === v14 명세서 3.3.1 — 본인 전략/체결 타임라인 (cursor pagination) ===
  getMyTimeline(params: {
    days?: number;
    /**
     * 자산군 좁히기 — 라우트 pattern 의 **일곱** 중 하나. 전체라면 싣지 않는다.
     *
     * ★다섯이 아니라 일곱이다 — 쟀다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷)★ 이 자리가
     * 다섯이던 동안 `kr_futures`·`kr_options` 는 **타입에서 막혀** 화면이 보낼 수조차
     * 없었다. 그런데 그 두 값은 타임라인에 실제로 쌓인다(`scheduled_register` 의
     * `metadata.asset_class` · `record_audit` 여섯 호출부의 `s.asset_class`) —
     * 국내 선물·옵션을 돌리는 고객은 제 기록을 좁힐 길이 0곳이었다.
     * 부르는 곳이 `lib/timelineListState.timelineAssetParam` 으로 먼저 걸러 보낸다
     * (표 밖의 값은 라우트가 422 로 막고, 그 회는 빈 목록이 아니라 **실패**다).
     */
    asset_class?:
      | 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'
      | 'kr_futures' | 'kr_options';
    instance_id?: number;
    event_types?: string;
    limit?: number;
    before?: string; // cursor (ISO timestamp)
  } = {}) {
    const qs = new URLSearchParams();
    if (params.days) qs.set('days', String(params.days));
    if (params.asset_class) qs.set('asset_class', params.asset_class);
    if (params.instance_id) qs.set('instance_id', String(params.instance_id));
    if (params.event_types) qs.set('event_types', params.event_types);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.before) qs.set('before', params.before);
    return this.get<TimelineResponse>(`/api/audit/my-timeline?${qs.toString()}`);
  }

  // === v12 알림 멀티 채널 ===
  getAlertChannels() {
    return this.get<AlertChannels>('/api/user/alert-channels');
  }
  updateAlertChannels(body: AlertChannelsUpdate) {
    return this.put<{ ok: boolean; channels: AlertChannels }>('/api/user/alert-channels', body);
  }
  testAlertChannels() {
    return this.post<{ ok: boolean; result: AlertTestResult }>('/api/user/alert-channels/test');
  }

  // === D12 — 텔레그램 계정 연동 (6자리 1회성 코드, 봇 인증) ===
  // POST 로 코드 발급 → 사용자가 봇에 코드 전송 → link-status 폴링으로 연동 확인.
  createTelegramLinkCode() {
    return this.post<TelegramLinkCode>('/api/user/telegram/link-code');
  }
  getTelegramLinkStatus() {
    return this.get<TelegramLinkStatus>('/api/user/telegram/link-status');
  }

  // === D12 — AI 포착 종목 스캐너 (실데이터 기술적 신호 · READ-ONLY · 자문 아님) ===
  getAiScan(force = false) {
    return this.get<AiScanResp>(`/api/ai/scan${force ? '?force=true' : ''}`);
  }

  // === D13 — 내 인스턴스 최근 체결 (READ-ONLY, 서버 엔진 실체결만) ===
  // since(ISO8601) 이후의 실제 매수/매도 체결만 반환. 주문/체결 생성 없음.
  // 체결 토스트(FillToast)와 계좌 「전략·봇 체결」 칸이 함께 쓴다.
  //
  // ★`includeBot` 은 **부르는 쪽이 달라고 한 회에만** 붙는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴)★
  //   서버 기본값이 `false` 라 이 인자를 안 넘기는 곳(체결 토스트)은 종전과 **같은
  //   목록**을 받는다 — 봇이 청산할 때마다 배너가 뜨게 만들지 않는다. PC 의 같은
  //   자리(`fetchRecentFills`)와 같은 규약이다.
  getRecentFills(since?: string, limit = 50, opts?: { includeBot?: boolean }) {
    const q = new URLSearchParams({ limit: String(limit) });
    if (since) q.set('since', since);
    if (opts?.includeBot) q.set('include_bot', 'true');
    return this.get<RecentFillsResp>(`/api/instances/fills/recent?${q.toString()}`);
  }

  // === 전략마켓 (C1/C2 — 데스크톱 기능 모바일 이식, 2026-07) ===
  // ★ 컴플라이언스: 회원 간 '설정 공유'이며 투자자문·추천·리딩 아님. 서버 notice 상시 노출.
  listMarketplaceTemplates(params: {
    type?: MarketplaceTemplateType;
    asset_class?: string;
    q?: string;
    sort?: 'recent' | 'popular' | 'rating';
    page?: number;
    page_size?: number;
  } = {}) {
    const qs = new URLSearchParams();
    if (params.type) qs.set('type', params.type);
    if (params.asset_class) qs.set('asset_class', params.asset_class);
    if (params.q) qs.set('q', params.q);
    if (params.sort) qs.set('sort', params.sort);
    if (params.page) qs.set('page', String(params.page));
    if (params.page_size) qs.set('page_size', String(params.page_size));
    const s = qs.toString();
    return this.get<MarketplaceListResp>(`/api/marketplace/templates${s ? `?${s}` : ''}`);
  }
  getMarketplaceTemplate(id: number) {
    return this.get<MarketplaceTemplateDetail>(`/api/marketplace/templates/${id}`);
  }
  // 복제 — condition: 서버가 내 조건식으로 복사 / strategy: 폼 프리필용 payload 반환만.
  // ★ 주문/전략 실행을 절대 생성하지 않는다 (서버 계약 동일).
  cloneMarketplaceTemplate(id: number) {
    return this.post<MarketplaceCloneResp>(`/api/marketplace/templates/${id}/clone`);
  }
  rateMarketplaceTemplate(id: number, stars: number) {
    return this.post<MarketplaceRateResp>(`/api/marketplace/templates/${id}/rate`, { stars });
  }

  // === 백테스트 미리보기 — POST /api/backtest/simulate ===
  // 데스크톱 runBacktestSimulate(alpha-desktop/src/api/backend.ts)와 동일 계약.
  // §178: 과거 실캔들로만 계산. 캔들 부족 시 status='insufficient_data' 정직 반환(가짜 수치 ✗).
  runBacktestSimulate(req: BacktestSimRequest) {
    return this.post<BacktestSimResult>('/api/backtest/simulate', req);
  }
}

// ── 전략마켓 타입 (백엔드 marketplace.py 응답과 1:1) ───────────────
export type MarketplaceTemplateType = 'condition' | 'strategy';

export interface MarketplaceTemplateSummary {
  id: number;
  title: string;
  description: string | null;
  template_type: MarketplaceTemplateType;
  asset_class: string;           // 'stock' | 'coin' | 'futures' | 'all' 등
  owner_name: string;            // 서버 마스킹 표시명 (예: '유경***')
  clone_count: number;
  created_at: string | null;
  is_mine: boolean;
  // C2 별점 — 서버 실집계 값만 (§178)
  avg_rating: number | null;
  rating_count: number;
  my_stars: number | null;
}

export interface MarketplaceListResp {
  items: MarketplaceTemplateSummary[];
  total: number;
  page: number;
  page_size: number;
  notice: string;                // 자문·추천 아님 고지 — 화면에 상시 노출
}

export interface MarketplaceConditionRule {
  indicator: string;             // rsi | macd_hist | ma_cross | bb_pos | volume_surge | momentum | price | change_rate
  op: string;                    // < | > | <= | >= | cross_up | cross_down
  value: number;
  params?: Record<string, number>;
}

export interface MarketplaceConditionPayload {
  rules: MarketplaceConditionRule[];
  universe?: string;             // 'stock' | 'coin' | 'all'
}

// 서버 STRATEGY_SETTING_FIELDS 화이트리스트와 동일 — 설정값만, 런타임/식별 필드 없음
export interface MarketplaceStrategyPayload {
  entry_condition_type?: string;
  entry_value?: number;
  entry_size_type?: string;
  entry_size_value?: number;
  take_profit_pct?: number;
  stop_loss_pct?: number;
  trailing_arm_pct?: number | null;
  trailing_distance_pct?: number | null;
  use_market_exit?: boolean;
  dca_max_tiers?: number;
  dca_drop_pct?: number;
  dca_multiplier?: number;
  half_sell_pct?: number | null;
  recursive?: boolean;
  /* 반복매매를 **몇 바퀴까지** 돌리는가(0 = 청산 후 만료까지 무제한).
     ★`| null` 이다★ 와이어는 JSON 이라 이 칸이 `null` 로 온다 — 데스크톱 짝
     (`backend.ts` 의 `recursive_max_cycles?: number | null`)과 같은 꼴로 받는다. */
  recursive_max_cycles?: number | null;
  hold_line_pct?: number | null;
  // #8 자동보유선 — 켜져 있으면 엔진이 매도를 전담한다(정규 TP/절반매도는 평가조차 안 함).
  // 2026-09-03 이전에 공유된 템플릿에는 이 네 칸이 **없다**(백엔드 화이트리스트에 없었다) —
  // `undefined` 면 모르는 것이니 말하지도 적용하지도 않는다(§178). 데스크톱 `backend.ts` 의 짝이다.
  auto_hold_enabled?: boolean;
  auto_hold_first_pct?: number | null;
  auto_hold_step_pct?: number | null;
  auto_hold_scale_pct?: number | null;
  // 분할매수·분할매도·종가 청산 — 2026-09-26 에 백엔드 화이트리스트
  // (`marketplace.py` `STRATEGY_SETTING_FIELDS`)에 들어간 일곱 칸이다. 그전에 공유된
  // 템플릿에는 **없다**(`undefined`) — 모르는 것을 「1회」·「안 씀」이라고 말하지도
  // 적용하지도 않는다(§178). 데스크톱 `backend.ts:1903~1910` 의 짝이다.
  split_buy_count?: number;
  split_buy_interval_sec?: number;
  split_sell_count?: number;
  split_sell_interval_sec?: number;
  sell_at_close?: boolean;
  buy_at_close?: boolean;
  close_time_kst?: string;
  asset_class?: string;
  symbol?: string;
  symbol_name?: string;
}

export type MarketplacePayload = MarketplaceConditionPayload | MarketplaceStrategyPayload;

export interface MarketplaceTemplateDetail extends MarketplaceTemplateSummary {
  payload: MarketplacePayload | null;
  is_public: boolean;
  notice: string;
}

export interface MarketplaceCloneResp {
  cloned: boolean;
  kind: MarketplaceTemplateType;
  condition_id?: number;                  // kind='condition' — 새로 복사된 내 조건식 id
  payload?: MarketplaceStrategyPayload;   // kind='strategy' — 폼 입력용 설정값 (자동 등록 ✗)
  notice: string;
}

export interface MarketplaceRateResp {
  ok: boolean;
  avg_rating: number;
  rating_count: number;
  my_stars: number;
}

// ── 백테스트 미리보기 타입 — 데스크톱 backend.ts 의 BacktestSim* 과 동일 ─────
// 백엔드 backtest_engine.py(BacktestRunRequest) 요청/응답과 1:1.
export type BacktestSimAssetClass = 'stock' | 'crypto' | 'futures';
export type BacktestSimEntryType =
  | 'market' | 'price_below' | 'price_above' | 'rsi_below' | 'rsi_above';

export interface BacktestSimConditionRule {
  indicator: string;
  op: string;
  value: number;
  params?: Record<string, number>;
}

export interface BacktestSimRule {
  type: 'condition' | 'strategy';
  // type='condition' — 조건검색식 규칙(AND)
  rules?: BacktestSimConditionRule[];
  // type='strategy' — 진입 조건
  entry?: { type: BacktestSimEntryType; value?: number; params?: Record<string, number> };
  // 공통 청산 / 차수 물타기(DCA)
  target_profit_pct?: number;
  stop_loss_pct?: number;
  // 보유선(목표가보유선) — 있으면 엔진이 **손절선 대신** 이 선으로 끊는다(배타).
  // 실엔진 `_check_exit_condition` 과 같은 규칙이고 범위도 등록과 같은 0.1~90 이다.
  hold_line_pct?: number;
  dca?: { max_tiers: number; drop_pct: number; multiplier: number };
}

export interface BacktestSimRequest {
  symbol: string;
  asset_class: BacktestSimAssetClass;
  interval?: string;                   // 기본 '1d'
  start?: string;                      // 'YYYY-MM-DD' (선택)
  end?: string;                        // 'YYYY-MM-DD' (선택)
  exchange?: string;                   // 코인/선물 거래소(선택)
  lookback_days?: number;              // start/end 미지정 시 조회 기간(선택)
  rule: BacktestSimRule;
}

export interface BacktestSimTrade {
  entry_date: string;
  entry_price: number;
  avg_entry_price?: number;
  exit_date: string;
  exit_price: number;
  pnl_pct: number;
  holding_days: number;
  exit_reason: string;                 // take_profit | stop_loss | period_end
  tiers?: number;
}

export interface BacktestSimResult {
  status: 'ok' | 'insufficient_data';
  reason?: string;                     // insufficient_data 사유(캔들 부족 등)
  period?: { start: string | null; end: string | null; bars: number; interval: string };
  trade_count: number;
  win_count: number;
  loss_count: number;
  win_rate: number;                    // %
  total_return_pct: number;            // %
  avg_return_pct: number;              // %
  mdd_pct: number;                     // % (양수)
  sharpe: number | null;               // 연율화 불가 주기면 null
  trades: BacktestSimTrade[];
  // ★앞/뒤 구간의 MDD·샤프 — 백엔드만 잴 수 있다★ 승률·평균·누적은 `backtestHoldout`
  //   가 거래 목록으로 가르지만, 이 둘은 **봉 단위 자산곡선**에서 나오고 그 곡선은
  //   응답에 실리지 않는다(`engine.holdout_curve_stats` 가 거기서 재서 내려준다).
  //   못 가른 회에는 **칸이 아예 없다** — 「낙폭 0%」 로 읽힐 빈 값을 안 보낸다(§178).
  holdout_curve?: {
    split_date: string;
    front: { mdd_pct: number; sharpe: number | null };
    back: { mdd_pct: number; sharpe: number | null };
  };
  notice: string;                      // 백엔드 고지 문구
  symbol?: string;                     // 라우트가 에코
  asset_class?: string;
  /**
   * **실제로 어느 거래소 캔들로 돌았는가** — 라우트가 에코한다
   * (`backtest_engine._resolved_exchange` 한 벌). 요청을 비운 회차는 백엔드
   * 기본값(코인=upbit·선물=binance)이 여기 담기고, 주식 갈래는 이 경로에 거래소
   * 개념이 없어 **칸이 아예 없다**. 구버전 백엔드도 안 준다 — 없으면 화면은
   * 지어내지 않고 줄을 안 그린다(§178). `src/lib/backtestExchange.backtestSourceNote`.
   */
  exchange?: string;
}

// ── D13 — 최근 체결 타입 (READ-ONLY) ────────────────────────────
// §178: 서버 엔진(ScheduledStrategy)이 실제 체결한 진입/청산만. 가짜/랜덤 없음.
export interface RecentFill {
  fill_id: string;        // 중복 방지 고유키 ('entry-123' | 'exit-123')
  ts: string;             // 체결 시각 ISO8601
  symbol: string;
  symbol_name: string;
  qty: number;
  price: number;
  side: 'buy' | 'sell';   // buy=매수(빨강) | sell=매도(파랑)
  instance_id: number;
  instance_name: string;
  /**
   * 그 계좌가 모의투자인가. **모르면 없거나 null** — 계좌를 못 찾았을 때
   * 백엔드가 그렇게 준다(`instances.py` `mock_by_id`). false(=실계좌)로 읽으면
   * «실제로 돈이 나갔다» 는 말이 된다(§178). 구 백엔드는 아예 안 준다.
   */
  is_mock?: boolean | null;
  /**
   * 그 체결의 **자산군** — 수량 단위(주·개·계약)와 가격 통화(원·$·pt)가 여기서
   * 갈린다(`scheduledQtyText`·`scheduledPriceText`). 라우트가 실어 준다
   * (`instances.py` `/fills/recent`). ★구 백엔드면 없거나 빈 문자열★ — 그때는
   * `fillAssetClass` 가 심볼 모양으로 가르고, 그래도 모르면 단위를 안 붙인다(§178).
   */
  asset_class?: string | null;
}

export interface RecentFillsResp {
  fills: RecentFill[];
  count: number;
  server_time: string;
}

// ── D12 — 텔레그램 연동 타입 ────────────────────────────────────
export interface TelegramLinkCode {
  code: string;          // 봇에게 보낼 6자리 링크 코드
  ttl_sec: number;       // 코드 유효시간(초)
  bot_username: string | null; // 코드를 보낼 봇 사용자명(@...)
  instructions: string;  // 사용자 안내 문구
}

export interface TelegramLinkStatus {
  linked: boolean;                    // chat_id 연결 여부
  telegram_chat_id: string | null;    // 연결된 chat_id (연결 시)
}

// ── D12 — AI 포착 종목(스캐너) 타입 ─────────────────────────────
// §178: 실데이터(업비트 REST · FinanceDataReader) 기반 '기술적 신호 참고 후보'.
//       투자자문·수익보장·일임 아님. 주문/체결 코드 없음(READ-ONLY).
export interface AiScanSuggested {
  drop_pct: number;
  tiers: number;
  multiplier: number;
  take_profit_pct: number;
  stop_loss_pct: number;
}

export interface AiScanItem {
  code: string;                 // 'KRW-BTC' | '005930'
  name: string;
  asset: 'coin' | 'stock';
  action: 'BUY' | 'WATCH';
  score: number;                // 0~1
  reason: string;
  suggested?: AiScanSuggested;  // 실지표 파생 전략매매 제안 파라미터
}

export interface AiScanResp {
  generated_at: string;
  universe: { coin: number; stock: number };
  total: number;
  buy_count: number;
  watch_count: number;
  items: AiScanItem[];
}

// ── v11 온보딩 타입 ─────────────────────────────────────────────────────────
export type OnboardingStep = 'signup' | 'broker_added' | 'paper_run' | 'ai_used' | 'real_run';

export interface OnboardingProgress {
  user_id: number;
  completed: OnboardingStep[];
  next_step: OnboardingStep | null;
  percent: number;
  total_steps: number;
  steps: Array<{ key: OnboardingStep; label: string; done: boolean; at: string | null }>;
}

// ── v17 — 내 라이선스 + 한도/사용량 ────────────────────────────
export interface MyLicense {
  ok: boolean;
  has_license: boolean;
  license_key: string | null;
  license_type: string;
  license_label: string;
  start_date: string | null;
  end_date: string | null;
  status: string;
  days_left: number | null;
  /**
   * ★만료 안내 «메일» 이 이 회원에게 닿을 수 있는가★ (2026-10-03 · ᵈʳᵛ-ᵉˣᵖᶜʰᵃⁿ ㉢)
   *
   * `false` = 가입 경로가 지어 넣은 자리채움 주소(`.local`)라 ★메일은 0통★ 이고
   * 안내는 앱 「알림」·푸시로만 온다. 그 경로는 여섯이다(백엔드
   * `services/placeholder_email.PLACEHOLDER_EMAIL_DOMAINS`) — 홈페이지(카페24)
   * SSO·이관 회원·어드민이 만든 ★유료★ 회원까지 거기 걸린다.
   *
   * ★`true` 는 «도착한다» 가 아니다★ 오타·수신거부·스팸함은 서버가 모른다 — 그래서
   * `true` 인 회의 화면 글자는 종전과 한 글자도 다르지 않다.
   * ★낡은 백엔드는 주지 않는다 = «모름»★ 그때도 종전 글자 그대로다(§178).
   */
  expiry_mail_reachable?: boolean;
  limits: {
    max_instances: number | null;
    asset_classes: string[];
    /**
     * 모의투자에서 허용되는 자산군. ★낡은 백엔드는 주지 않는다★ 그래서 선택 칸이다 —
     * 없으면 종전 그대로 `asset_classes` 만으로 가른다(`src/lib/licenseAssetAccess.ts`).
     */
    asset_classes_mock?: string[];
    mock_only: boolean;
    ai_monthly_limit: number | null;
    backtest_monthly_limit: number | null;
    /**
     * ★주문 검증 5단계가 **실제로** 쓰는 금액·리스크 한도★ (2026-10-01 에 생긴 칸)
     * 판정·문장은 `src/lib/myLicenseOrderLimits.ts` 한 벌이 쥔다. ★낡은 백엔드는
     * 주지 않는다 = «모름»★ 그때는 화면에 줄이 0개가 되고 종전과 똑같다.
     */
    order_limits?: LicenseOrderLimitsDto | null;
    /**
     * ★그 등급이 **권한표**(`LICENSE_TIERS`)에 없어 `mock_only`·`max_instances`·
     * `asset_classes` 가 체험 기준으로 떨어졌다★ (2026-10-01 에 생긴 칸)
     * 판정·문장은 `src/lib/myLicenseUnknownTier.ts` 한 벌이 쥔다. ★위
     * `order_limits.unknown_grade*` 와 **다른 표**다★ 그쪽은 주문 **금액** 한도표
     * (`DEFAULT_LIMITS`)다. ★낡은 백엔드는 주지 않는다 = «모름»★ 그때는 화면이
     * 종전 갈래 그대로다.
     */
    unknown_grade?: string | null;
    unknown_grade_note?: string | null;
  };
  usage: {
    instances_used: number;
    ai_used_30d: number;
    backtest_used_30d: number;
  };
}

// ── v14 명세서 3.3.1 — 타임라인 ─────────────────────────────────
export interface TimelineItem {
  ts: string | null;
  type: string;
  symbol: string;
  asset_class: string | null;
  instance_id: number | null;
  title: string;
  subtitle: string;
  raw: any;
}

export interface TimelineResponse {
  count: number;
  days: number;
  filters: {
    asset_class: string | null;
    instance_id: number | null;
    event_types: string[] | null;
  };
  /**
   * 이 고객의 타임라인에 **실제로 있는** 자산군(원문 그대로 · 가나다순).
   *
   * ★`?` 이고 `?? []` 를 쓰지 않는다(§178)★ 이 칸은 백엔드 조각 `147c8b629` 부터
   * 온다. 폰 앱은 스토어 심사·설치 시점 때문에 그보다 **옛 서버에 붙는 회가 있어**
   * (지금 배포본이 1.0.6 이다) 값이 안 올 수 있다 — 그때는 `undefined` 다.
   * 「안 말해 줬다」와 「한 건도 없다」(`[]`)는 **다른 사실**이라, 여기서 빈 배열로
   * 뭉개면 옛 서버에 붙은 고객의 자산군 칩이 [전체] 하나로 줄어 국내주식 기록을
   * 좁힐 길이 사라진다. 그 두 갈래를 가르는 것은 `lib/timelineListState`
   * `timelineAssetFilters` 한 벌이다(PC 사본과 같은 몸).
   */
  asset_classes?: string[];
  /**
   * 이 고객의 타임라인에 **실제로 있는** 이벤트 유형(원문 그대로 · 가나다순).
   *
   * ★`?` 이고 `?? []` 를 쓰지 않는다(§178)★ 이 칸은 백엔드 조각 `6494bd44e` 부터
   * 온다. 폰 앱은 스토어 심사·설치 시점 때문에 그보다 **옛 서버에 붙는 회가 있어**
   * (지금 배포본이 1.0.6 이다) 값이 안 올 수 있다 — 그때는 `undefined` 다.
   * 「안 말해 줬다」와 「한 건도 없다」(`[]`)는 **다른 사실**이라, 여기서 빈 배열로
   * 뭉개면 옛 서버에 붙은 고객의 [구분] 칩이 [구분 전체] 하나로 줄어 제 기록을
   * 좁힐 길이 사라진다. 그 두 갈래를 가르는 것은 `lib/timelineListState`
   * `timelineEventFilters` 한 벌이다(PC 사본과 같은 몸).
   * ★위 `asset_classes` 와 갈래가 한 벌이다★ 둘 다 「좁힐 것이 하나뿐이면 칸 자체를
   * 안 그린다」까지 같다.
   */
  events?: string[];
  items: TimelineItem[];
  next_cursor: string | null;
  has_more: boolean;
}

// ── v12 알림 멀티 채널 ──────────────────────────────────────────
export interface AlertChannelStatus {
  enabled: boolean;
  chat_id_set?: boolean;
  webhook_set?: boolean;
  webhook_preview?: string | null;
}

export interface AlertChannels {
  telegram: AlertChannelStatus;
  discord: AlertChannelStatus;
  slack: AlertChannelStatus;
}

export interface AlertChannelsUpdate {
  telegram_enabled?: boolean;
  discord_enabled?: boolean;
  discord_webhook_url?: string;
  slack_enabled?: boolean;
  slack_webhook_url?: string;
}

export interface AlertTestResult {
  telegram: boolean | null;
  discord: boolean | null;
  slack: boolean | null;
  channels_tried: string[];
  channels_ok: string[];
  /**
   * 실패한 채널 → **고객이 읽을 한국어 한 줄**(서버가 지은 글자 그대로 쓴다).
   *
   * ★사유를 모르는 채널은 키가 아예 없다(§178)★ 서버
   * (`alert_fanout.notify_user` → `channel_fail_reason.channel_fail_text`)가
   * 「받는 쪽이 준 상태 코드」로 아는 회만 담는다. 그래서 `undefined` 는
   * 「실패 안 했다」가 아니라 **「왜인지 모른다」** 다 — 그 회의 화면은 종전처럼
   * 사유를 한 글자도 말하지 않는다(`alertChannelTestNote`).
   *
   * ★구버전 서버는 이 칸을 안 준다★ 그래서 옵셔널이다.
   */
  channel_reasons?: Record<string, string>;
}

// ── 예약 매매 타입 (v9 LEGAL) ───────────────────────────────────────────────
export interface ScheduledStrategyCreateBody {
  instance_id: number;
  asset_class: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures';
  symbol: string;
  symbol_name?: string;
  venue?: 'krx' | 'nxt' | 'auto';   // v9.3 — 한국 주식만 의미
  /** `finq_condition` 은 조건검색식 진입 — 이때 `entry_value` 는 가격이 아니라 **조건식 ID** 다. */
  entry_condition_type: 'price_below' | 'price_above' | 'rsi_below' | 'macd_cross_up' | 'ma_cross_up' | 'bb_lower' | 'market' | 'finq_condition';
  entry_value?: number;
  entry_size_type: 'usdt' | 'krw' | 'shares' | 'percent_balance';
  entry_size_value: number;
  take_profit_pct: number;
  stop_loss_pct: number;
  trailing_arm_pct?: number | null;
  trailing_distance_pct?: number | null;
  use_market_exit?: boolean;
  // 고급 전략 (구버전 이식) — 전부 선택, 미지정 시 단발 동작
  dca_max_tiers?: number;        // 차수 물타기 최대 차수(1=단발)
  dca_drop_pct?: number;         // 직전 차수 대비 하락% 트리거
  dca_multiplier?: number;       // 차수별 매수금액 배수
  half_sell_pct?: number | null; // 평단 +N% 도달 시 절반 매도
  recursive?: boolean;           // 청산 후 자동 재시작
  recursive_max_cycles?: number; // 0=무제한
  hold_line_pct?: number | null; // 보유선(-N% 하드스탑, stop_loss 대체)
  /* #8 자동보유선 — 켜지면 엔진이 매도를 전담한다(정규 목표선·절반매도·트레일링을
     평가조차 안 한다: `scheduled_strategy_engine.py:3002~3030`). 보유선과 상호배타.
     세 칸은 백엔드에서 Optional 이 아니라 `null` 도 422 다 — 안 켰으면 아예 보내지
     않고 서버 기본값(3/3/30, `scheduled_strategy.py:114~116`)에 맡긴다. */
  auto_hold_enabled?: boolean;
  auto_hold_first_pct?: number;  // ge=0.1 le=100
  auto_hold_step_pct?: number;   // ge=0.1 le=100
  auto_hold_scale_pct?: number;  // ge=1   le=100
  buy_at_close?: boolean;        // 종가매수(stock) — 마감 시각 창 15분 안에 시장가 진입
  sell_at_close?: boolean;       // 종가매도(stock)
  close_time_kst?: string;       // "HH:MM" — 종가매도 청산 시각 겸 종가매수 진입 시각
  split_buy_count?: number;      // 분할 매수 횟수(1=단발, TWAP)
  split_buy_interval_sec?: number; // 분할 매수 간격(초)
  split_sell_count?: number;     // 분할 매도 횟수(1=단발)
  split_sell_interval_sec?: number; // 분할 매도 간격(초)
  use_credit?: boolean;          // 신용융자 매수(국내주식, ⚠️레버리지)
  credit_type?: string;          // 저장용 라벨 — 백엔드가 받는 값은 "" | "loan" 뿐이다
  expires_in_days?: number;
  consent_accepted: boolean;
  consent_signature: string;
  note?: string;
}

export interface CommunityPost {
  id: number;
  nickname: string;
  category: string;
  symbol: string;
  title: string;
  content: string;
  like_count: number;
  comment_count: number;
  is_ai: boolean;
  created_at: string | null;
}
export interface CommunityComment {
  id: number;
  nickname: string;
  content: string;
  is_ai: boolean;
  created_at: string | null;
}
export interface CommunityListResp {
  total: number;
  page: number;
  posts: CommunityPost[];
}
// ─── 고객 게시판(오류신고·건의) — `app/api/routes/support.py` 응답 계약 ───────────
export interface SupportPost {
  id: number;
  kind: string;
  /** 서버가 주는 화면 문구. 화면에서 어휘를 새로 짓지 않는다. */
  kind_label: string;
  title: string;
  app_version: string;
  platform: string;
  status: string;
  status_label: string;
  /** 운영자 답변 + 내가 덧붙인 설명의 **합**이다 — 「답변 수」가 아니다(§178). */
  reply_count: number;
  /**
   * 그 중 **운영자가 쓴 답변만** 실제로 센 수. 「답이 왔는가」를 말할 수 있는 유일한 값이다.
   * ★없을 수 있다★ 이 필드가 생기기 전 서버에 붙으면 `undefined` 다 — 그때는
   * 0 으로 읽어 「답변 없음」이라 말하지 않는다(`supportStaffReplyText` 참고).
   */
  staff_reply_count?: number;
  /**
   * 마지막으로 말을 건 쪽이 **고객인가**. 운영자가 답한 뒤 내가 다시 물은 글은
   * 답변 수가 1 이상이면서도 **아직 답을 기다리는 중**이다.
   * ★없을 수 있다★ 이 필드가 생기기 전 서버에 붙으면 `undefined` 다 — 그때는 false 로
   * 읽어 「답이 갔다」고 말하지 않는다(`supportAnswerBadge` 참고).
   */
  awaiting_reply?: boolean;
  created_at: string | null;
  updated_at: string | null;
  content?: string;
}
export interface SupportReply {
  id: number;
  is_staff: boolean;
  /** '운영자' | '작성자' — 서버가 정한다. */
  author_label: string;
  content: string;
  created_at: string | null;
}
export interface SupportPostDetail extends SupportPost {
  content: string;
  replies: SupportReply[];
}
export interface SupportListResp {
  posts: SupportPost[];
  total: number;
  page: number;
  size: number;
}

export interface CommunityPostDetail extends CommunityPost {
  comments: CommunityComment[];
}
export interface AiCommentary {
  available: boolean;
  title?: string;
  text?: string;
  provider?: string;
  at?: string;
  message?: string;
}

export interface ScheduledTradeBrief {
  id: number;
  symbol: string;
  symbol_name: string;
  /** 원화 환산액 */
  realized_pnl: number;
  /** 검산용 원본 금액 + 그 통화(USD/USDT/KRW) */
  realized_pnl_raw: number;
  currency: string;
  realized_pnl_pct: number;
  exit_reason: string;
}

export interface ScheduledPerformance {
  total_strategies: number;
  closed_trades: number;
  wins: number;
  losses: number;
  win_rate: number;
  total_realized_pnl: number;
  avg_realized_pnl: number;
  /**
   * 위 두 수에 섞인 **모의투자(연습) 청산** 이 몇 건·얼마인지(2026-09-19).
   * ★합계에서 빼지 않는다 — 갈라 밝히기만 한다★ 전 기간 카드
   * (`LifetimeRealized.paper_exit_count`)와 같은 어휘다.
   * `null` = 서버가 계좌를 **못 갈랐다**(0건이 아니다 — 화면은 아무 말도 안 한다).
   * 구버전 백엔드는 아예 안 싣는다 → `undefined` 로 같은 침묵.
   */
  paper_closed_trades?: number | null;
  /** 그 연습분의 원화 환산 실현손익. 위와 같은 규약. */
  paper_realized_pnl?: number | null;
  /** 원화 환산이 실제로 일어났을 때만 채워진다(적용 환율). 국내만 거래하면 null. */
  fx_usd_krw?: number | null;
  /**
   * 그 환율이 «시세» 였는지 — `'fallback'` 만 시세가 아니다(2026-09-04 조각 ㋿¹⁰⁷).
   * 구버전 백엔드는 안 싣는다 → `undefined` 라 종전 그대로 환율을 낸다(`fxIsQuoted`).
   */
  fx_source?: string | null;
  total_cycles: number;
  active: number;
  pending: number;
  status_counts: Record<string, number>;
  best_trade: ScheduledTradeBrief | null;
  worst_trade: ScheduledTradeBrief | null;
}

export interface ScheduledStrategyDto {
  id: number;
  user_id: number;
  instance_id: number;
  asset_class: string;
  symbol: string;
  symbol_name: string;
  entry_condition_type: string;
  entry_value: number;
  entry_size_type: string;
  entry_size_value: number;
  take_profit_pct: number;
  stop_loss_pct: number;
  trailing_arm_pct: number | null;
  trailing_distance_pct: number | null;
  use_market_exit: boolean;
  /**
   * `paused` = **되돌릴 수 있는 정지**다(취소·만료와 다르다). 인스턴스 일시정지·
   * 긴급정지·서킷브레이커가 이 값을 만든다 — `resumeScheduled` 로 다시 켠다.
   */
  /* ★`entering`·`exiting` 이 빠져 있었다(2026-09-27)★ 분할매수·분할매도가 도는
     동안 백엔드가 실제로 싣는 값이다(`scheduled_strategy_engine.ACTIVE_STATUSES`). */
  status: 'pending_entry' | 'entered' | 'entering' | 'exiting' | 'paused' | 'exited' | 'expired' | 'cancelled';
  /* ★분할 진행분(2026-09-27)★ 엔진이 조각을 체결할 때마다 올리는 수다
     (`scheduled_strategy_engine:3566`·`:3764`). 백엔드 `_row` 가 같은 날부터 싣는다 —
     **그전 서버는 이 칸을 안 보낸다(`undefined` = 모름)**. 모르면 배지에 한 글자도
     안 적는다(§178 — 0 으로 가정하면 「아직 한 조각도 안 나갔다」는 거짓이 된다). */
  /** 등록한 분할 횟수. 1 이면 분할을 안 쓴 전략이라 진행분을 적지 않는다. */
  split_buy_count?: number;
  split_sell_count?: number;
  split_buy_done?: number;
  split_sell_done?: number;
  /** 다음 조각 실행 예정 시각(ISO) — 휴장이면 개장 뒤로 밀린다. */
  split_next_at?: string | null;
  entry_filled_at: string | null;
  entry_fill_price: number;
  entry_fill_qty: number;
  exit_filled_at: string | null;
  exit_fill_price: number;
  exit_reason: string;
  /**
   * 체결이 실제로 확인됐는지. false 면 증권사 **접수(ack)까지만** 확인된 상태이고
   * `entry_fill_price` 는 그 시점 현재가를 가정한 값이다(§178).
   * 미확정은 실패가 아니라 "아직 지정가에 안 닿음" 이다 — 화면에는
   * "접수됨(체결 확인 중)" 으로 구분해 표시한다. 구버전 서버 호환으로 optional.
   */
  entry_fill_confirmed?: boolean;
  exit_fill_confirmed?: boolean;
  /** 'assumed_ack'(가정) | 'broker' | 'balance' | 'reconcile' | 'paper' */
  entry_fill_source?: string;
  exit_fill_source?: string;
  /**
   * 실주문 전송 지원 여부. false 면 조건이 맞아도 **주문이 나가지 않는다**
   * (국내 선물·옵션 — 실주문 경로 미검증). 조건감시·기록은 정상 동작하므로
   * 화면에 '실행중' 으로만 보이면 고객이 오해한다 — 반드시 구분 표시(§178).
   */
  live_order_supported?: boolean;
  live_order_notice?: string;
  /**
   * 이 전략이 물린 인스턴스의 실제 상태(running/paused/stopped/error).
   * 서버가 다른 화면과 같은 한 벌로 정정한 값이다. 확인하지 못했으면 빈 문자열 —
   * 모르는 것을 '가동중' 으로 그리지 말 것(§178).
   */
  instance_status?: string;
  /**
   * 인스턴스가 가동중이 아닌데 이 전략은 **계속 감시·주문한다**는 사실 고지.
   * 비어 있지 않으면 반드시 보여줄 것.
   *
   * 고객은 인스턴스를 멈추면 매매도 멈춘다고 읽는다. '정지' 버튼을 직접 누른
   * 경우에는 전략도 함께 일시정지되지만, 백엔드 재시작 뒤 상태 정정으로
   * 'stopped' 가 된 경우에는 전략이 그대로 살아 있다 — 그때 이 문장이 내려온다.
   * 안 보여주면 고객은 아무 주문도 안 나간다고 믿는다.
   */
  instance_notice?: string;
  /**
   * 이 전략의 **주문 접수 시간대**를 가르는 값 — 'krx' | 'nxt' | 'auto'.
   * 백엔드 `_to_dict` 가 이미 내려주는데(`routes/scheduled_strategy.py:212`)
   * 폰만 버리고 있었다.
   *
   * 체결 거래소 지정이 **아니다**. krx 09:00~15:30 · nxt/auto(SOR) 08:00~20:00 로
   * 엔진이 조건을 보고 주문을 내는 구간이 갈린다. 그 계좌의 증권사가 넥스트레이드
   * 회원이 아니면 15:30 이후 주문은 거절되고, 3연속이면 전략이 영구 정지된다 —
   * 목록이 이 값을 안 보여주면 고객은 그 전략이 언제까지 주문을 내는지 모른다.
   * 구버전 서버 호환으로 optional, 없으면 아무 말도 하지 않는다(§178).
   */
  venue?: string;
  realized_pnl: number;
  realized_pnl_pct: number;
  expires_at: string | null;
  user_consent_at: string | null;
  note: string;
  created_at: string | null;
  /**
   * 마지막 점검 시각·사유 — "왜 아직 안 샀는지".
   *
   * 엔진은 30초마다 조건을 평가하지만 대부분의 틱은 아무 일도 하지 않고 끝난다
   * (조건 미충족·시세 실패·매수정지 등). 이 값이 없으면 사용자는 전략이 도는지
   * 죽었는지조차 알 수 없다. 화면은 이걸 반드시 보여줘야 한다(§178).
   */
  last_check_at?: string | null;
  last_check_note?: string;
  /**
   * 매수정지(#43) — **신규매수만** 막혀 있는가. 매도(청산)는 계속된다.
   *
   * 백엔드가 `_to_dict` 로 진작부터 내려주는데(`routes/scheduled_strategy.py:308`)
   * 폰만 버리고 있었다 — 읽는 자리가 PC 매매화면 '전략' 탭 하나뿐이었다.
   * 켜는 길은 `POST /api/strategies/scheduled/{id}/halt-buy`, 끄는 길은 `/resume-buy`
   * 인데 **부르는 자리는 PC 매매화면 '전략' 탭 하나**뿐이다 — 폰에는 0곳이라
   * 지금은 «읽기만» 한다(끄는 손잡이는 BACKLOG `ᵈʳᵛ-ᵇʰᵃˡᵗ²`).
   * 엔진은 이 값이 참이면 진입(`:4282`)·남은 분할매수 조각(`:4474`)·물타기(`:4589`)
   * 를 건너뛴다. 안 보여주면 고객은 조건이 맞는데도 안 사는 까닭을 물을 곳이 없다.
   * 구버전 서버 호환으로 optional, 없으면 아무 말도 하지 않는다(§178).
   */
  buy_halted?: boolean;
  /**
   * 신용융자 매수(레버리지)로 사는 전략인가 — **빌린 돈으로 산다**는 사실.
   *
   * 등록 폼이 보내고(`app/scheduled-new.tsx:1835` 「신용융자 매수 (레버리지)」 스위치)
   * 백엔드가 저장하며(`models.py:613`) 엔진이 그 값으로 실제 신용 주문을 낸다
   * (`scheduled_strategy_engine.py:2263`·`:2991`·`:3492` — `credit=bool(...use_credit)`).
   * 목록 응답도 `_to_dict` 가 진작부터 싣는데(`routes/scheduled_strategy.py:261`)
   * **읽는 자리가 폰·PC 통틀어 0곳**이었다 — 등록을 마친 고객은 어느 전략이 빌린
   * 돈으로 사는지 다시 볼 곳이 없었다(폰에는 전략 상세 화면조차 없다).
   * 판정·문구는 `src/lib/creditStrategyNote.ts` 한 벌.
   * 구버전 서버 호환으로 optional, 없으면 아무 말도 하지 않는다(§178).
   */
  use_credit?: boolean;
  /**
   * 반복매매(청산 후 자동 재진입) — **아직 도는가, 다 끝났는가.**
   *
   * 백엔드 `_to_dict` 가 셋을 진작부터 싣는데(`scheduled_strategy.py:256`·`:257`·
   * `:266`) 폰 목록 DTO 에는 세 칸이 **아예 없었다**(2026-09-28 · `git grep` 으로
   * 셌다 — 폰이 읽는 자리 0곳, 등록 폼·마켓 프리필 등 «보내는» 쪽뿐).
   * 엔진은 청산 뒤 재무장할 때 `cycle_count` 를 1 올리고, 그 값이
   * `recursive_max_cycles` 에 닿으면 **다시 진입하지 않고 그대로 끝낸다**
   * (`scheduled_strategy_engine.py:4714`). 폰에는 전략 상세 화면조차 없어
   * 「최대 3회」를 다 채운 전략과 아직 도는 전략을 가릴 곳이 한 군데도 없었다.
   * 판정·문구는 데스크톱과 한 벌인 `src/lib/recursiveCycleNote.ts`.
   * 구버전 서버 호환으로 optional — 없으면 아무 말도 하지 않는다(§178).
   */
  recursive?: boolean;
  /** 최대 반복 횟수. 0 = 만료까지 무제한. */
  recursive_max_cycles?: number;
  /** 끝난 사이클 수(런타임). 모르면 `undefined` — 0 으로 가정하지 않는다(§178). */
  cycle_count?: number;
  /**
   * 절반매도 트리거 — 평단 +N% 에 보유의 절반을 판다. 백엔드 `_to_dict` 가 이미
   * 내려주는데(`routes/scheduled_strategy.py:255`) 폰만 버리고 있었다. 아래
   * `half_sold` 와 짝으로만 쓴다 — 이 값 하나만으로는 ⟪이미 나갔는가⟫ 를 못 센다.
   */
  half_sell_pct?: number | null;
  /**
   * 절반매도가 **이번 회차에 이미 한 번 나갔는가**(런타임). 백엔드가 조회마다
   * 싣는데(`routes/scheduled_strategy.py:272`) 폰만 버리고 있었다.
   *
   * ★표시용이 아니라 엔진의 문(gate)이다★ 절반익절은
   * `if strategy.half_sell_pct and not strategy.half_sold` 일 때만 평가되고
   * (`scheduled_strategy_engine.py:4834`), 성공한 그 자리에서 `half_sold = True`
   * 가 박히며 **같은 함수가 `entry_fill_qty` 를 깎는다**(`:3371`·`:3372`).
   * 즉 이 값이 참이면 카드의 「체결 N」 은 ⟪진입 때 산 수⟫ 가 아니라
   * ⟪지금 남은 보유⟫ 다 — 그 고지를 `src/lib/halfSoldNote.ts` 가 만든다.
   * 구버전 서버 호환으로 optional, 없으면 아무 말도 하지 않는다(§178).
   */
  half_sold?: boolean;
  /**
   * 엔진 루프가 마지막으로 한 바퀴 돈 지 몇 초 지났는가 — "지금 살아 있는가".
   *
   * 위의 `last_check_at` 만으로는 「엔진이 죽었는지 대기 중인지」를 가릴 수 없다 —
   * 백엔드가 글자까지 같은 점검 문장은 5분 동안 다시 쓰지 않아서(`throttle_sec=300`)
   * 장외에는 그 시각이 최대 5분 뒤처진 채 멈춘다. 이 값은 그 throttle 과 **무관하게**
   * 루프가 돌 때마다 갱신되므로, 엔진이 지금 살아 있는지를 이걸로 말한다.
   *
   * 서버가 초 단위 나이로 내려주므로 **폰 시계가 어긋나도 안 틀린다**
   * (`routes/scheduled_strategy.py:_with_engine_pulse` — 목록·상세 한 벌).
   * 루프가 아직 안 돌았거나 구버전 서버면 없다 — 그때는 아무 말도 하지 않는다(§178).
   */
  engine_poll_age_sec?: number | null;
  /**
   * 마지막 주문 거절 사유·시각 — "왜 정지됐는지".
   *
   * 엔진은 주문이 최종 실패할 때마다 이 두 칸을 함께 갱신하고, 3연속이면
   * 전략을 `paused` + `exit_reason='circuit_breaker'` 로 **영구 정지**한다
   * (자동 재개 없음 — `_apply_circuit_breaker`). 서버는 이 둘을 이미
   * 내려주는데(`routes/scheduled_strategy.py:274-275`) 폰만 버리고 있었다.
   * 사유를 안 보여주면 고객은 원인을 모른 채 [재개] 를 눌러 같은 이유로 또
   * 정지된다. 시각이 없으면 그 거절이 장중이었는지 15:30 이후였는지 —
   * 곧 종목 문제인지 거래소 시간대 문제인지 — 를 가릴 수 없다.
   * 구버전 서버 호환으로 optional, 없으면 아무 말도 하지 않는다(§178).
   */
  last_fail_reason?: string;
  /** UTC ISO. 화면은 `scheduledFailAtLabel` 로 KST 로 되돌려 적는다. */
  last_fail_at?: string | null;
  /**
   * 차수 물타기 설정 — 백엔드 `_to_dict` 가 이미 내려주는 값인데 폰만 버리고
   * 있었다(`scheduled_strategy.py:232~234`).
   *
   * '진입 사이즈'(`entry_size_value`)는 **1차 투입금**일 뿐이고, 차수마다
   * `entry_size_value × dca_multiplier^(차수-1)` 이 **추가로** 들어간다.
   * 목록이 이 값을 안 보여주면 고객은 자기가 얼마까지 사게 되는지 알 수 없다 —
   * 폰에는 등록한 전략의 상세 화면이 없다. 구버전 서버 호환으로 optional,
   * 없으면 아무 말도 하지 않는다(§178).
   */
  dca_max_tiers?: number;
  /** 다음 차수 트리거 — 직전 차수 대비 하락%. **0이면 2차 이후를 사지 않는다.** */
  dca_drop_pct?: number;
  dca_multiplier?: number;
  /**
   * 지금까지 **체결된 차수 수**(런타임) — 백엔드 `_to_dict` 가 이미 내려주는데
   * (`scheduled_strategy.py:263`) 폰만 버리고 있었다. 데스크톱은 목록·패널
   * 양쪽에서 `{tier}/{tiers}` 로 그린다(`StrategyRunList.tsx:112`).
   * 위 셋은 **설정**이고 이 칸만 **지금 상태**다 — 이것이 없으면 3차 전략이
   * 1차만 산 상태인지 다 산 상태인지 폰에서는 알 수 없다(폰에는 상세 화면이 없다).
   * 구버전 서버 호환으로 optional, 없으면 아무 말도 하지 않는다(§178).
   */
  dca_current_tier?: number;
  /**
   * 엔진이 **다음 차수 물타기를 재는 기준가** — 직전 차수의 체결가(런타임).
   * 백엔드 `_to_dict` 가 조회마다 이미 싣는데(`scheduled_strategy.py:271`)
   * `alpha-mobile/` 전체 grep ★0건★ 으로 폰이 통째로 버리고 있었다(2026-10-07).
   *
   * ★위 「체결 … @ 가격」(`entry_fill_price`)과 ⟪다른 수⟫ 다★ 2차가 체결되는
   * 자리에서 엔진은 두 칸을 서로 다른 값으로 적는다
   * (`scheduled_strategy_engine.py:3193`~`:3198` — 앞은 가중평균 평단,
   * 이 칸은 **그 차수의 체결가**). 다음 차수의 문은 이 칸을 본다
   * (`_dca_should_add:3125` — `dca_last_fill_price or entry_fill_price`).
   * 그래서 이 칸이 없으면 카드는 다음 물타기 가격을 ★평단에서 5% 아래★ 로
   * 잘못 읽게 둘 수밖에 없다 — 폰에는 전략 상세 화면이 없다.
   * 구버전 서버 호환으로 optional, 없으면 아무 말도 하지 않는다(§178).
   */
  dca_last_fill_price?: number | null;
  /**
   * 보유선(`hold_line_pct`) — 백엔드 `_to_dict` 가 이미 내려주는 값인데
   * (`scheduled_strategy.py:225`) 폰만 버리고 있었다. 데스크톱 DTO 에는 있다
   * (`backend.ts`).
   *
   * 엔진은 이 값이 0보다 크면 **손절선 대신** 이 선으로 끊는다
   * (`scheduled_strategy_engine.py:541-546` 의 `if/elif`). 그래서 손절 0 이
   * 결함이 아닌 경우를 가려내려면 이 값이 필요하다 — 없으면 보유선으로
   * 끊고 있는 전략에까지 "손절이 안 걸린다" 고 잘못 말하게 된다(§178).
   * 구버전 서버 호환으로 optional.
   */
  hold_line_pct?: number | null;
  /**
   * 자동보유선(#8 계단식 트레일링 익절) — 백엔드 `_to_dict` 가 이미 내려주는 값인데
   * (`scheduled_strategy.py:226~230`) 폰만 통째로 버리고 있었다.
   *
   * 켜져 있으면 엔진은 그 분기에서 **매 폴링 `return`** 한다
   * (`scheduled_strategy_engine.py:3002~3030`) — 정규 익절(TP)·절반매도·트레일링·
   * 보유선을 **평가조차 하지 않고** 하드 손절만 병행한다. 목록이 이 값을 안 보면
   * 저장된 `take_profit_pct` 를 그대로 찍어 '「+2%」에 파는 전략' 처럼 보여 준다(§178).
   * 폰에는 등록한 전략의 상세 화면이 없어 고객이 다시 볼 곳도 없다.
   * 구버전 서버 호환으로 optional — 없으면 아무 말도 하지 않는다.
   */
  auto_hold_enabled?: boolean;
  /** 첫 목표 수익률 %. 엔진 기본 3. */
  auto_hold_first_pct?: number | null;
  /** 도달할 때마다 목표가 올라가는 폭 %. 엔진 기본 3. */
  auto_hold_step_pct?: number | null;
  /** 도달할 때마다 파는 남은 보유의 비율 %. 엔진 기본 30. */
  auto_hold_scale_pct?: number | null;
  /** 지금까지 오른 단계. 0 이면 아직 첫 목표 전이다. */
  auto_hold_level?: number;
  /**
   * 종가매수(`buy_at_close`) — 백엔드 `_to_dict` 가 이미 내려주는 값인데
   * (`scheduled_strategy.py:242`) 폰만 버리고 있었다. 데스크톱 DTO 에는 있다
   * (`alpha-desktop/src/api/backend.ts:1154`).
   *
   * 켜져 있으면 엔진은 **진입 조건을 한 번도 평가하지 않고**
   * (`scheduled_strategy_engine.py:2836` 의 `return`) 마감 시각 창 안에서
   * 시장가로 산다. 목록이 이 값을 안 보면 저장된 진입조건을 그대로 찍어
   * 'RSI 30 에서 사는 전략' 처럼 보여 주게 된다(§178).
   * 구버전 서버 호환으로 optional — 없으면 아무 말도 하지 않는다.
   */
  buy_at_close?: boolean;
  /**
   * 종가매도(`sell_at_close`) — 백엔드 `_to_dict` 가 이미 내려주는 값인데
   * (`scheduled_strategy.py:241`) 폰만 버리고 있었다. 데스크톱 DTO 에는 있다
   * (`alpha-desktop/src/api/backend.ts:1113,1153`).
   *
   * 켜져 있으면 엔진은 저장된 매도조건이 **하나도 걸리지 않아도** 마감 시각이
   * 지나면 보유분 전량을 시장가로 청산한다
   * (`scheduled_strategy_engine.py:2978-2981`). 목록이 이 값을 안 보면 익절·손절만
   * 찍혀 고객은 밤을 넘겨 들고 가는 전략으로 읽는다(§178).
   * 구버전 서버 호환으로 optional — 없으면 아무 말도 하지 않는다.
   */
  sell_at_close?: boolean;
  /** 종가매수 진입 시각 겸 종가매도 청산 시각("HH:MM", 서버 기본값 "15:20"). */
  close_time_kst?: string;
  /**
   * 조건검색식 진입(`entry_condition_type === 'finq_condition'`)일 때 그 조건식 이름.
   *
   * `entry_value` 는 가격이 아니라 **조건식 ID** 라 목록이 숫자를 못 찍는다. 그래서
   * 조건식을 여러 개 만든 고객은 이 전략이 어느 것으로 사는지 알 수 없었다.
   * 구버전 서버 호환으로 optional — 없으면 라벨을 그대로 둔다(§178).
   */
  entry_condition_name?: string;
  /**
   * 그 조건식이 **지금 없는가**(삭제됨 · 소유권 불일치 · 규칙 비어 있음).
   *
   * 등록 시점에는 서버가 막지만(`_finq_condition_guard`), 등록한 뒤에 조건식을
   * 지우면 아무도 말해 주지 않았다 — 엔진은 로그만 남기고 보류한다
   * (`scheduled_strategy_engine._finq_condition_met`). `undefined` 는 '모른다' 다.
   */
  entry_condition_missing?: boolean;
  /**
   * 위 상황을 고객에게 알리는 **서버가 쓴 문장**. 비어 있지 않으면 반드시 보여줄 것.
   * ★문구를 폰에서 만들지 않는다★ — `instance_notice` 와 같은 한 벌이다.
   */
  entry_condition_notice?: string;
}

// ── WILD_SNIPER 타입 ────────────────────────────────────────────────────────
export interface SniperConfigDto {
  instance_id: number;
  exists?: boolean;
  is_testnet: boolean;
  quote_currency: string;
  scan_top_n: number;
  min_24h_volume_usdt: number;
  min_volatility_pct: number;
  min_volume_ratio: number;
  rsi_min: number;
  rsi_max: number;
  entry_price_offset_pct: number;
  fill_timeout_sec: number;
  initial_position_usdt: number;
  max_position_usdt: number;
  min_position_usdt: number;
  compounding_after_trades: number;
  compounding_ratio_pct: number;
  take_profit_pct: number;
  stop_loss_pct: number;
  trailing_arm_pct: number;
  trailing_distance_pct: number;
  position_timeout_sec: number;
  daily_loss_limit_usdt: number;
  daily_max_trades: number;
  poll_interval_sec: number;
  scan_interval_sec: number;
}

export interface SniperPositionDto {
  symbol: string;
  qty: number;
  entry_price: number;
  high_price: number;
  trailing_armed: boolean;
  tp: number;
  sl: number;
  elapsed_sec: number;
}

export interface SniperStatsDto {
  trades_total: number;
  trades_win: number;
  trades_loss: number;
  pnl_today: number;
  pnl_total: number;
  win_rate: number;
  /**
   * 오늘 「🔔 신호 포착」 알림이 나간 회 수와 그 종목.
   * ★옵셔널이다★ 이 칸을 안 싣는 옛 백엔드가 아직 운영에 있다 — 없는 회를 «0회» 로
   * 바꿔 말하지 않는다(`sniperSignalsTodayNote` 가 그때 줄을 안 그린다).
   */
  signals_today?: number;
  signal_symbols_today?: string[];
  /**
   * 이 셈이 «언제부터» 인가 — 서버 ISO. 봇을 다시 시작하면 그 시각으로 다시 찍힌다.
   * ★옵셔널이다★ 이 칸이 없으면 화면은 구간을 적지 않고 종전 문장을 그대로 쓴다.
   */
  signals_since?: string | null;
}

export interface SniperSnapshot {
  instance_id: number;
  running: boolean;
  halted_reason: string | null;
  tracked_symbols: string[];
  positions: SniperPositionDto[];
  stats: SniperStatsDto;
  /** 봇 설정 스냅샷(`SniperConfig.to_dict()`). 가격의 **견적 통화**가 여기 있다. */
  config?: {
    quote_currency?: string | null;
    /** 일일 손실 한도 — 자동 정지 사유를 화면 말로 옮길 때 쓴다(`sniperHaltNotice`). */
    daily_loss_limit_usdt?: number | null;
    /** 일일 최대 거래 수 — 같은 자리. */
    daily_max_trades?: number | null;
  } | null;
}

export interface SniperStatusResp {
  running: boolean;
  instance_id: number;
  snapshot: SniperSnapshot | null;
  // ★`last_halt`★ 레지스트리는 프로세스 메모리라 서버가 재시작되면 `snapshot` 이
  //   `null` 이 된다 — 그때 「왜 멈췄는지」를 잃지 않으려고 백엔드가
  //   `SniperBotConfig.extra_settings["last_halt"]` 에 남겨 둔 기록이다.
  //   **봇이 없을 때만** 실려 온다(가동 중이면 스냅샷이 지금 상태다).
  last_halt?: SniperLastHaltRecord | null;
}

export interface SniperStartResp {
  ok: boolean;
  instance_id: number;
  snapshot: SniperSnapshot;
}

export interface SniperTrade {
  id: number;
  symbol: string;
  entry_price: number;
  exit_price: number;
  qty: number;
  entry_at: string | null;
  exit_at: string | null;
  pnl_usdt: number;
  pnl_pct: number;
  exit_reason: string;
  is_win: boolean;
}

export interface SniperTradesResp {
  total: number;
  win_count: number;
  loss_count: number;
  win_rate: number;
  /** DB 장부(`sniper_bot_trades`)에 적힌 청산 손익의 합. ★못 쟀으면 `null`★ */
  pnl_total?: number | null;
  /** 위 합이 «잰 값» 인가. 빈 장부는 잰 0 이 아니다(`ledger_pnl_total`). */
  pnl_total_measured?: boolean;
  trades: SniperTrade[];
}

// ── v9 타입 ────────────────────────────────────────────────────────────────
export type AssetClass = 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures';

export interface InstanceDto {
  id: number;
  name: string;
  broker_type: string;
  asset_class?: AssetClass;
  /**
   * 증권사에 «어떻게» 붙었는가 — `'openapi'`(서버가 증권사 API 로) 또는
   * `'ocx'`(고객 PC 의 키움 OCX 브리지). 백엔드는 이 칸을 예전부터 실어 보냈고
   * (`routes/instances._to_response`), 폰만 받지 않고 있었다.
   *
   * ★왜 폰이 이 칸을 받아야 하나(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ)★ 키움 OCX 브리지에는 미체결
   * 조회 메서드가 0개라 서버가 `adapter_no_open_orders` 로 답한다 — 그 계좌의
   * 주문 결과 문구가 「증권사 미체결 주문」 칸을 가리키면 고객은 답하지 못하는
   * 칸까지 갔다가 되돌아온다. 이 칸이 있어야 한 걸음에 말할 수 있다.
   * ★모르면 생략한다(§178)★ 옛 서버·옛 응답은 이 칸이 없다 — 그 회는 종전
   * 문장 글자 그대로다.
   */
  connection_type?: string | null;
  account_no: string;
  is_mock: boolean;
  status: 'running' | 'paused' | 'stopped' | 'error';
  config?: Record<string, unknown> | null;
  created_at?: string | null;
  runtime_status?: string | null;
  /**
   * 서버가 '가동중' 을 '중지' 로 정정했을 때만 채워진다(백엔드 재시작 등).
   * 고객이 직접 누른 정지에는 빈 문자열 — 그때는 아무 말도 하지 않는다.
   * ★문구를 폰에서 만들지 않는다★ 서버가 준 문장을 그대로 띄운다.
   */
  stop_notice?: string;
  strategies?: Array<{ id: number; strategy_id: number; status: string }>;
}

/**
 * `POST /api/instances/{id}/resume-strategies` 응답.
 *
 * ★`ok:false` 도 HTTP 200 이다★ 계좌가 가동 중이 아니면 아무것도 켜지 않고 사유만
 * 돌려준다 — 예외가 안 났다고 켜진 것이 아니다(§178).
 */
export interface InstanceResumeStrategiesResp {
  ok: boolean;
  reason?: string;
  instance_id?: number;
  instance_status?: string;
  /** 실제로 다시 켠 전략 id — 이 배열의 길이만이 '켜진 건수' 다 */
  resumed?: number[];
  resumed_to?: { pending_entry?: number; entered?: number };
  /** 멈춘 이유가 달라 **켜지 않은** 건수. 숨기지 않고 화면에 그대로 적는다 */
  skipped?: { circuit_breaker?: number; emergency_stop?: number; manual_pause?: number };
  paused_total?: number;
}

export interface InstanceCreateBody {
  name: string;
  broker_type: string;
  account_no: string;
  api_key?: string;
  api_secret?: string;
  is_mock?: boolean;
  asset_class?: AssetClass;
  connection_type?: 'openapi' | 'ocx';  // v15 — 국내주식만 'ocx' 가능
  auto_start?: boolean;                  // v16 — 데스크톱 부팅 시 자동 시작
  config?: Record<string, unknown>;
}

export interface InstanceUpdateBody {
  name?: string;
  asset_class?: AssetClass;
  config?: Record<string, unknown>;
  api_key?: string;
  api_secret?: string;
  auto_start?: boolean;  // v16
}

export interface InstanceOrderBody {
  side: 'buy' | 'sell';
  symbol: string;            // '005930' | 'BTC' | 'KRW-BTC' 등
  quantity: number;
  price?: number;
  order_type?: 'limit' | 'market';
}

export interface InstanceOrderResp {
  ok: boolean;
  order_id?: string | null;
  instance_id: number;
  asset_class: AssetClass;
  side: string;
  symbol: string;
  quantity: number;
  price: number;
  order_type: string;
  message?: string;
}

/**
 * `GET /api/instances/{id}/stock-balance`(조각 ㋿¹⁹⁵ᶠ′).
 * 금액 칸은 **못 읽으면 `null`** 이다 — 0 이 아니다. 사유는 `reason` 에 있다
 * (`not_running` · `use_crypto_balance` · `unreadable_balance` · `error: …`).
 */
export interface InstanceStockBalance {
  instance_id: number;
  broker_type: string | null;
  asset_class: string;
  is_mock: boolean | null;
  available_cash: number | null;
  total_asset: number | null;
  stock_value: number | null;
  /**
   * 증권사가 「이 현금이 어느 칸의 값인지」 알려 준 이름표. 못 받았으면 `null`
   * (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ — 옛 키움 브리지는 계좌 총액을 같은 칸에 실어 보낸다).
   */
  cash_field: string | null;
  /** 이 경로가 이름표를 실을 수 있는가. `true` 인데 `cash_field` 가 `null` 이면 「못 받았다」가 답이다. */
  cash_field_expected: boolean;
  reason: string | null;
}

/**
 * `GET /api/instances/{id}/crypto-balance` — 코인(crypto)·글로벌(spot/futures) 전용.
 * 금액 칸은 **못 읽으면 `null`** 이다(0 이 아니다). 사유는 `reason` 에 있다
 * (`no_keys` · `no_adapter` · `mock_adapter` · `unreadable_balance` · `no_quote` ·
 * `error: …`). 판정 규칙은 `src/lib/connectCheck.ts` 가 갖는다.
 */
export interface InstanceCryptoBalance {
  instance_id: number;
  exchange: string | null;
  available_krw: number | null;
  total_krw: number | null;
  total_eval_krw: number | null;
  holdings: unknown[];
  reason: string | null;
}

export interface InstanceDashboard {
  total_asset: number;
  total_pnl: number;
  total_pnl_rate: number;
  instance_count: number;
  running_count: number;
  by_asset_class?: Record<AssetClass, number>;
  instances: Array<{
    id: number;
    name: string;
    broker_type: string;
    asset_class?: AssetClass;
    account_no: string;
    is_mock: boolean;
    status: string;
    asset: number;
    pnl: number;
    pnl_rate: number;
  }>;
}

export interface InstanceSyncSnapshot {
  instance_id: number;
  asset: number;
  pnl: number;
  pnl_rate: number;
  holdings: Array<{
    code: string;
    name: string;
    qty: number;
    avg_price: number;
    current_price: number;
    eval: number;
    pnl: number;
    pnl_rate: number;
  }>;
  ts: number;
}

export interface InstanceSyncCacheResp {
  instances: Record<string, InstanceSyncSnapshot>;
  total_asset: number;
  count: number;
}

// ── 브로커 메타데이터 (UI 그리드용) ────────────────────────────────────────
export interface BrokerMeta {
  id: string;
  name: string;
  assetClass: AssetClass;
}

export const BROKERS: BrokerMeta[] = [
  // 국내주식
  { id: 'kiwoom',   name: '키움증권',         assetClass: 'stock' },
  { id: 'korea',    name: '한국투자증권',     assetClass: 'stock' },
  { id: 'ebest',    name: 'LS증권',           assetClass: 'stock' },
  { id: 'samsung',  name: '삼성증권',         assetClass: 'stock' },
  { id: 'mirae',    name: '미래에셋증권',     assetClass: 'stock' },
  // DB증권 — 백엔드에 어댑터가 있고 PC 는 이미 고르게 하는데 폰에만 0건이었다
  // (`broker_registry.BROKER_MAP['db'] = DBBroker`, `STOCK_BROKERS`·`BRIDGE_OCX_BROKERS`
  //  둘 다 `db` 있음). 이름은 PC(`alpha-desktop/src/types/index.ts`)와 같은 것을 쓴다.
  // ★2026-09-11 — 2024년에 「DB금융투자」에서 사명이 바뀌었다(BACKLOG ㋐-2ᵃ¹ᵃᵛ¹ᵃ⁴)★
  //  id 는 `db` 그대로다(이미 만든 계좌는 그대로 돌아간다). 이름만 백엔드
  //  `_BROKER_LABEL`·넥스트레이드 공시·신청 폼(`trial.php`)과 같아진다.
  { id: 'db',       name: 'DB증권',           assetClass: 'stock' },
  // 넥스트레이드 (NXT ATS — 한국 최초 대체거래소, 08:00~20:00 확장 시간)
  { id: 'nxt',      name: '넥스트레이드 (NXT)', assetClass: 'stock' },
  { id: 'mock',     name: '모의투자',         assetClass: 'stock' },
  // 코인 현물
  { id: 'upbit',    name: '업비트',           assetClass: 'crypto' },
  { id: 'bithumb',  name: '빗썸',             assetClass: 'crypto' },
  { id: 'coinone',  name: '코인원',           assetClass: 'crypto' },
  // 코인 선물 (CCXT)
  { id: 'binance',  name: '바이낸스',         assetClass: 'futures' },
  { id: 'bybit',    name: '바이비트',         assetClass: 'futures' },
  { id: 'okx',      name: 'OKX',              assetClass: 'futures' },
  { id: 'tapbit',   name: '탭비트',           assetClass: 'futures' },
  // 해외주식 (v10.2). kis_us: 한국투자 계좌로 미국 주식 (2026-07 — 국내 증권사 키 그대로)
  { id: 'kis_us',    name: '한국투자 해외주식', assetClass: 'us_stock' },
  { id: 'alpaca',    name: 'Alpaca (미국)',    assetClass: 'us_stock' },
  // 코인 현물 (v10.2)
  { id: 'binance_spot', name: '바이낸스 현물', assetClass: 'spot' },
  { id: 'bybit_spot',   name: '바이비트 현물', assetClass: 'spot' },
  { id: 'okx_spot',     name: 'OKX 현물',     assetClass: 'spot' },
  { id: 'coinbase',     name: 'Coinbase',     assetClass: 'spot' },
  { id: 'kraken',       name: 'Kraken',       assetClass: 'spot' },
  { id: 'kucoin',       name: 'KuCoin',       assetClass: 'spot' },
];

export function brokerAssetClass(brokerType: string): AssetClass {
  return BROKERS.find((b) => b.id === brokerType)?.assetClass ?? 'stock';
}

// ── 시장 브리핑 (v9.1) ─────────────────────────────────────────────────────
export type BriefingSignal = '강매수' | '매수' | '보유' | '매도' | '강매도';

export interface BriefingCard {
  code: string;
  name: string;
  price: number;
  change_pct: number;
  volume: number;
  order_count: number;
  sched_count: number;
  score: number;
  signal: BriefingSignal;
}

export interface BriefingDeep extends BriefingCard {
  action: string;
  risk: string;
  comment: string;
}

export interface BriefingResp {
  available?: boolean;
  date: string;
  slot: 'morning' | 'evening';
  generated_at: string;
  cards_total: number;
  cards: BriefingCard[];
  deep: BriefingDeep[];
  summary: {
    strong_buy: number;
    buy: number;
    hold: number;
    sell: number;
    strong_sell: number;
  };
}

// ── AI 자동연구 (v9.2) ─────────────────────────────────────────────────────
export interface AutoresearchExperiment {
  branch: string;
  parent: string | null;
  status: 'kept' | 'discarded' | 'proposed' | 'running';
  score: number;
  sharpe: number;
  max_drawdown_pct: number;
  num_trades: number;
  params: Record<string, number>;
  rationale: string;
  timestamp: number;
}

export interface AutoresearchBestResp {
  champion: AutoresearchExperiment;
  grade: string;
  current_params: Record<string, number>;
  disclaimer: string;
}

export interface AutoresearchSignal {
  symbol: string;
  direction: 'long' | 'short';
  votes: number;
  votes_max?: number;
  grade: 'S' | 'A' | 'B' | 'C';
  entry_price: number;
  stop_price: number;
  stop_distance_pct?: number;
  signals_breakdown?: {
    bull?: string[];
    bear?: string[];
  };
}

export interface AutoresearchSignalsResp {
  asset_class?: string;
  champion_branch: string;
  scanned_at: number | string | null;
  signal_count?: number;
  long_count?: number;
  short_count?: number;
  live_signals: AutoresearchSignal[];
  note?: string;
  /** 라이브 신호 면책 — 서버 정본. 없으면 화면 폰백을 쓴다. */
  disclaimer?: string;
}

// ── AI 워크플로우 (v9.2) ───────────────────────────────────────────────────
export interface WorkflowDto {
  name: string;
  emoji: string;
  description: string;
  schedule: string;
  body: string;
  category: string;
  on_demand_only: boolean;
  author: string;
}

export interface WorkflowRunResp {
  run_id: string;
  workflow: string;
  user_id: number | null;
  started_at: number;
  finished_at: number;
  status: 'completed' | 'failed';
  output_md: string;
  tokens_in?: number;
  tokens_out?: number;
  tokens_used?: number;
  error: string | null;
}

// ── 실전 모의투자 (v9.2) ───────────────────────────────────────────────────
export interface PaperPosition {
  symbol: string;
  notional: number;
  entry_price: number;
  last_price: number;
  peak_price: number;
  entry_time: number;
  unrealized_pct: number;
}

export interface PaperSummary {
  started: boolean;
  asset_class: 'kospi' | 'crypto';
  started_at?: number;
  last_tick_at?: number;
  initial_capital?: number;
  cash?: number;
  equity?: number;
  pnl_abs?: number;
  pnl_pct?: number;
  bar_count?: number;
  positions?: PaperPosition[];
}

export interface PaperTrade {
  trade_id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  price: number;
  exec_price: number;
  delta_notional: number;
  new_notional: number;
  fee: number;
  timestamp: number;
  datetime_kst: string;
}

export interface PaperEquitySnapshot {
  ts: number;
  datetime_kst: string;
  equity: number;
  cash: number;
  positions: number;
}

export interface PaperAccuracyPair {
  symbol: string;
  entry_ts: number | null;
  entry_price: number;
  exit_ts: number | null;
  exit_price: number;
  qty_abs: number;
  pnl_pct: number;
  holding_seconds: number;
}

export interface PaperAccuracyResp {
  asset_class: 'kospi' | 'crypto';
  trades_count: number;
  pairs_count: number;
  win_count?: number;
  loss_count?: number;
  win_rate_pct?: number;
  mean_pnl_pct?: number;
  median_pnl_pct?: number;
  stdev_pnl_pct?: number;
  sharpe_proxy_per_trade?: number;
  median_hold_seconds?: number;
  best_trades?: PaperAccuracyPair[];
  worst_trades?: PaperAccuracyPair[];
  note?: string;
  // Phase 2 (correlation)
  backtest_expectation_pct?: number;
  realized_vs_expected_diff_pct?: number;
}

export interface PaperStatsResp {
  asset_class: 'kospi' | 'crypto';
  lifetime: {
    ticks: number;
    sharpe_tick: number;
    max_drawdown_pct: number;
    winning_ticks: number;
    losing_ticks: number;
    win_rate_pct: number;
  };
  daily_pnl: Array<{ date: string; equity: number; pnl_abs: number; pnl_pct: number }>;
  symbol_contribution: Array<{
    symbol: string;
    trades: number;
    estimated_pnl: number;
    current_position: number;
  }>;
}

// ── 거래소 (v9.3 — NXT 추가) ────────────────────────────────────────────────
export interface VenueDto {
  id: 'krx' | 'nxt' | 'auto';
  name: string;
  name_en?: string;
  open_time: string;
  close_time: string;
  fee_taker_bps?: number;
  description?: string;
  weekdays_only?: boolean;
  currently_open?: boolean;
  open?: boolean;
  /** 닫혀 있는 사유 — '추석 연휴 휴장' | '주말 휴장' | '장 시간 아님'. 열려 있으면 null. */
  closed_reason?: string | null;
  /** 그 해 휴장일 달력을 서버가 갖고 있는가. false 면 공휴일 휴장이 반영 안 될 수 있다(§178). */
  holidays_known?: boolean;
  /**
   * ★그 날만 다른 시간표★ 수능일 등 — 평소와 같으면 서버가 `null` 을 준다
   * (`alpha-backend/app/core/venues.py` `Venue.hours_today`).
   * ★`open_time`/`close_time` 은 ⟪평소 표⟫ 다★ 이 칸이 있는 날 그 둘을 그대로
   * 적으면 화면이 열려 있는 장을 닫혔다고 말한다 — 판정은 한 벌에 있다
   * (`src/lib/venuesState.venueHoursTodayView`).
   */
  hours_today?: { open?: string | null; close?: string | null; reason?: string | null } | null;
  /**
   * ★평일인데 하루 내내 휴장인 날의 사유★ (예 '한글날') · 평소 영업일은 서버가 `null`.
   * 판정은 한 벌이 쥔다(`src/lib/venuesState.venueHoursTodayView` → `dayClosedNote`) —
   * 화면이 `closed_reason` 글자를 파싱하지 않게 서버가 따로 내려주는 칸이다
   * (`alpha-backend/app/core/venues.py` `Venue.day_closed_reason`).
   */
  day_closed_reason?: string | null;
}

// ── 감사 로그 (v9.4) ────────────────────────────────────────────────────────
export interface AuditRecord {
  timestamp: string;
  user_id: number;
  action: 'BUY' | 'SELL' | 'CANCEL';
  symbol: string;
  qty: number;
  price: number;
  order_id: string | null;
  result: string | null;
  strategy: string | null;
  ip: string | null;
  session_id: string | null;
}

export interface MyAuditResp {
  count: number;
  days: number;
  items: AuditRecord[];
  disclaimer?: string;
}

// ── 접속 기록 (AccessLog, GET /api/access-logs) ─────────────────────────────
// ★매매 기록과 다른 것이다★ 이쪽은 «계정»의 기록이다 — 로그인·로그인 실패·토큰 갱신.
// 필드 이름·타입은 백엔드 `_serialize_self()`(`app/api/routes/access_logs.py`)를 그대로
// 따른다. ★IP 는 앞 2옥텟(`ip_prefix`)만 내려온다★ 원문·해시는 서버가 안 준다.
export interface AccessLogItem {
  event: string;
  device_type: string | null;
  ip_prefix: string | null;
  /**
   * 어느 앱에서 들어왔나 — `pc-app|mobile-app|admin-web|homepage|browser|unknown`.
   *
   * ★`?` 를 지우지 마라★ 서버가 이 칸을 **2026-10-13 이후의 접속부터** 적는다
   * (`routes/access_logs.py` `parse_client_app`) — 그 전 기록과 옛 백엔드는 `null`·
   * 없음으로 온다. 화면은 그때 종전 그대로 `device_type` 을 그린다(§178 —
   * 「모른다」를 「알 수 없음」으로 덮으면 어제까지 보이던 글자가 사라진다).
   *
   * ★왜 `device_type` 으로는 안 되나★ 그 칸이 내는 값은 다섯인데 PC 프로그램도
   * 웹 브라우저도 둘 다 `desktop` 이다 — 보안 화면에서 가장 가리고 싶은 둘이다.
   */
  client_app?: string | null;
  created_at: string | null;
}

export interface MyAccessLogsResp {
  count: number;
  total: number;
  limit: number;
  offset: number;
  /** 이 고객의 기록에 «실제로 있는» 기기 종류(좁히기 전 기준). 옛 백엔드면 없을 수 있다. */
  device_types?: string[];
  /**
   * 이 고객의 기록에 «실제로 있는» 구분(좁히기 전 기준 · `device_types` 와 같은 잣대).
   *
   * ★`?` 를 지우지 마라★ 이 칸을 안 주는 옛 백엔드면 `undefined` 가 오고, 화면은 그때
   * 칩 아홉을 종전 그대로 세운다 — «모른다» 를 «한 건도 없다»(`[]`) 로 읽으면 실제로
   * 있는 기록을 좁혀 볼 길이 사라진다(§178).
   */
  events?: string[];
  /**
   * 이 고객의 기록에 «실제로 있는» 앱 갈래(`device_types` 와 같은 잣대).
   *
   * ★`?` 를 지우지 마라★ 이 칸을 안 주는 옛 백엔드면 `undefined` 가 오고, 화면은 그때
   * [앱] 칩 줄을 **아예 안 그린다**(`accessFilterVisible`) — «모른다» 를 «여섯 갈래가
   * 다 있다» 로 바꿔 읽으면 고를 때마다 반드시 0건인 칩이 선다(§178).
   * 폰 화면은 2026-10-13 부터 이 칸으로 [앱] 칩 줄을 세운다(조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂-ⓑ).
   */
  client_apps?: string[];
  items: AccessLogItem[];
}

// ── 매매일지 (TradeLog, GET /api/trade-logs) ────────────────────────────────
// ★감사 로그와 다른 기록이다★ `/api/audit/my-orders` 는 BUY·SELL·CANCEL 세 동작만
// 싣지만, 이쪽에는 엔진이 남긴 `reject`·`fail` 과 **사유**(`message`)가 들어 있다.
// 필드 이름·타입은 백엔드 `_serialize()`(`app/api/routes/trade_logs.py:26`)를 그대로 따른다.
export interface TradeLogItem {
  id: number;
  instance_id: number | null;
  /**
   * 그 줄을 낸 **전략 인스턴스의 이름** — 고객이 인스턴스 목록에서 보는 그 이름이다.
   * 수동 주문처럼 인스턴스가 없는 줄, 이미 지운 인스턴스의 줄은 `null` 이다(§178 —
   * 서버가 이름을 지어내지 않는다).
   */
  instance_name: string | null;
  strategy_id: number | null;
  source: string | null;
  event: string;
  side: string | null;
  asset_class: string | null;
  broker: string | null;
  /** 저장 시점에 이미 마스킹된 값(원문 아님). */
  account_no: string | null;
  is_mock: boolean;
  symbol: string | null;
  symbol_name: string | null;
  qty: number | null;
  price: number | null;
  filled_qty: number | null;
  filled_price: number | null;
  order_no: string | null;
  status: string | null;
  /** 서버가 남긴 원문 사유(잔고부족·권한없음·타임아웃 등). */
  message: string | null;
  created_at: string | null;
}

export interface MyTradeLogsResp {
  count: number;
  total: number;
  limit: number;
  offset: number;
  /**
   * 이 고객의 기록에 «실제로 있는» 자산군(기간·종목만 적용, 칩으로 좁히기 전).
   * 화면이 [자산군] 칩을 이걸로 만든다 — 없는 갈래를 고르게 두지 않는다(§178:
   * 고를 수 있는데 반드시 0건인 갈래를 없앤다). 이웃 `MyAccessLogsResp.device_types`
   * 와 같은 규칙이다. 옛 백엔드는 안 준다 — 그때는 일곱 갈래를 종전대로 세운다
   * (`lib/tradeLogView.tradeAssetFilters` 가 `undefined` 를 그렇게 가른다 —
   *  그래서 이 칸을 `?? []` 로 뭉개면 안 된다).
   */
  asset_classes?: string[];
  /**
   * 이 고객의 기록에 «실제로 있는» 구분(기간·종목만 적용, 칩으로 좁히기 전).
   * 위 `asset_classes` 와 **같은 기준**이다(라우트가 같은 `base` 로 센다).
   * 화면이 [구분] 칩을 이걸로 만든다 — 열네 갈래를 박아 두면 수동 주문만 내는
   * 고객에게 **열**이 뜨고 고를 때마다 반드시 0건이다(§178). 옛 백엔드는 안 준다 —
   * 그때는 열네 갈래를 종전대로 세운다(`lib/tradeLogView.tradeEventFilters` 가
   * `undefined` 를 그렇게 가른다 — 그래서 이 칸을 `?? []` 로 뭉개면 안 된다).
   */
  events?: string[];
  items: TradeLogItem[];
}

// ── 알림 (v9.4) ────────────────────────────────────────────────────────────
export interface PushCategories {
  execution: boolean;
  target: boolean;
  stop_loss: boolean;
  system: boolean;
  signal: boolean;
}

export interface PushTokenInfo {
  id: number;
  platform: string;
  token_masked: string;
  is_active: boolean;
  created_at: string | null;
}

export interface NotificationItem {
  id: string;
  type: 'execution' | 'target' | 'stop_loss' | 'system' | 'signal';
  title: string;
  message: string;
  timestamp: string | null;
  /** 서버의 읽음 기준(`read_at`)으로 판정한 값. 구버전 백엔드는 안 준다. */
  read?: boolean;
  symbol?: string;
  raw_result?: string;
  strategy?: string;
}

/** `/api/notifications/read-all`·`/read-reset` 응답. */
export interface NotificationReadSync {
  ok?: boolean;
  reason?: string;
  read_at?: string | null;
  changed?: boolean;
}

// === v10.5 AI 코파일럿 ===
export interface CopilotMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CopilotAskBody {
  message: string;
  history?: CopilotMessage[];
  include_portfolio?: boolean;
}

export interface CopilotReply {
  reply: string;
  tokens_in?: number;
  tokens_out?: number;
  mock: boolean;
  context_used: boolean;
}

// === v10.5 ScheduledStrategy 사전 시뮬레이션 ===
export interface ScheduledPreviewBody {
  asset_class: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures';
  symbol: string;
  /**
   * 2026-08-26: 지표 조건(RSI·MACD·이평·볼린저)도 미리보기가 받는다.
   * 그 전에는 가격·시장가만 받아서 지표 조건을 고른 고객은 등록해 봐야 알았다.
   */
  entry_condition_type:
    | 'price_below' | 'price_above' | 'market'
    | 'rsi_below' | 'macd_cross_up' | 'ma_cross_up' | 'bb_lower';
  /** 가격 조건이면 진입가, rsi_below 는 RSI 임계, ma_cross_up 은 장기 MA 기간. 나머지는 0. */
  entry_value: number;
  take_profit_pct: number;
  stop_loss_pct: number;
  trailing_arm_pct?: number;
  trailing_distance_pct?: number;
  use_market_exit?: boolean;
  days?: number;
  base_price?: number;
}

export interface ScheduledPreviewResult {
  entry_hit: boolean;
  entered_at: string | null;
  entry_price: number;
  exited: boolean;
  exited_at: string | null;
  exit_price: number;
  exit_reason: string;
  pnl_pct: number;
  max_drawdown_pct: number;
  high_after_entry: number;
  days_in_position: number;
  daily: Array<{ date: string; close: number; state: string }>;
  candles_count: number;
  note: string;
  /**
   * 'real' = 실제 일봉 · 'mock' = 난수 시계열 · 'none' = **판정하지 못했다**.
   * 'none' 이면 숫자는 전부 비어 있으므로 `unavailable_reason` 을 띄워야 한다 —
   * entry_hit=false 를 '진입 미달성'으로 읽으면 조건이 안 걸렸다는 거짓말이 된다(§178).
   * (구버전 서버는 이 필드를 주지 않는다 — optional.)
   */
  data_source?: 'real' | 'mock' | 'none';
  unavailable_reason?: string;
}

// 등록 전 종목 대조 (2026-08) — `POST /api/strategies/scheduled/check-symbol`
export interface ScheduledSymbolCheckDto {
  /** 두 대조를 통과했는가(= 등록이 이 사유로는 거절하지 않는다) */
  ok: boolean;
  /** 실제로 저장될 정규화 심볼('BTC' → 'KRW-BTC') */
  symbol: string;
  /** ok=false 일 때 등록이 낼 것과 같은 문구 */
  reason: string | null;
}

// === v10.4 포트폴리오 ===
export interface PortfolioAssetClassMetric {
  asset_krw: number;
  cash_krw: number;
  count: number;
  running: number;
  pct: number;
  // ★이 자산군의 금액을 서버가 단정했는가(2026-10-08)★ false 면 위의 `asset_krw`
  // ·`cash_krw`·`pct` 0 은 **「없다」가 아니라 「못 읽었다」** 다 — 화면은 그 0 을
  // 그리지 말고 못 읽었다고 적는다(`portfolioClassAmountText`).
  asset_known?: boolean;
  cash_known?: boolean;
}

export interface PortfolioInstance {
  id: number;
  name: string;
  broker_type: string;
  asset_class: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures';
  currency: string;
  raw_asset: number;
  raw_cash: number;
  asset_krw: number;
  cash_krw: number;
  is_running: boolean;
  is_mock: boolean;
  // ★이 계좌의 금액을 서버가 단정했는가(2026-10-08)★ false 면 위의 네 수는 **0 이고
  // 그 0 은 「없다」가 아니라 「못 읽었다」** 다 — 화면은 0원을 그리지 말고
  // `valuation_reason` 을 적어야 한다(§178).
  valuation_available: boolean;
  valuation_reason: string;
}

export interface PortfolioSummary {
  summary: {
    total_krw: number;
    asset_krw: number;
    cash_krw: number;
    today_pnl_krw: number;
    today_pnl_pct: number;
    // ★위 비율이 ⟪낸 값인가⟫★ false 면 `today_pnl_pct` 0 은 「0%」가 아니라
    // 「분모가 없어 못 냈다」다 — `todayPnlPctText` 가 그때 수를 안 그린다.
    // ★`undefined` 는 구버전 서버다★ 종전 글자를 바꾸지 않는다(§178).
    today_pnl_pct_known?: boolean;
    // ★위 금액이 ⟪확정된 실현손익인가⟫★ false 면 증권사가 체결을 아직 확인해
    // 주지 않은 청산(접수까지만 된 회)의 손익이 섞여 있다 — 뒤에 진짜 체결가로
    // 되쓰이면 그 수가 말없이 바뀐다. 화면은 합계를 그대로 적고 아래
    // `today_pnl_notice` 를 함께 그린다(`todayPnlUnconfirmedNote`).
    // ★`undefined` 는 구버전 서버다★ 종전 글자를 바꾸지 않는다(§178).
    today_pnl_confirmed?: boolean;
    // 그중 확인 전인 건수 — 0 이면 위가 true 이고 아래 문장은 "" 다.
    unconfirmed_exits?: number;
    // 그 사실을 적은 한 문장(한 벌: 백엔드 `portfolio_pnl_text`). 0건이면 "".
    today_pnl_notice?: string;
    instance_count: number;
    running_count: number;
    // ★합계를 확정된 수로 그려도 되는가★ 금액을 못 읽은 계좌가 하나라도 있으면
    // false 이고 `notice` 에 그 수가 적혀 온다(`portfolio_aggregator`).
    valuation_complete: boolean;
    unvalued_instances: number;
    unvalued_asset_classes: string[];
    notice: string;
  };
  by_asset_class: Record<string, PortfolioAssetClassMetric>;
  instances: PortfolioInstance[];
  scheduled: {
    pending: number;
    entered: number;
    exited_today: number;
    realized_pnl_krw_today: number;
  };
  fx: { usd_krw: number; ts: string };
}

// === v10.9 모의투자 시계열 스냅샷 ===
export interface MockSnapshot {
  ts: string;
  total_asset: number;
  balance: number;
  stock_value: number;
  pnl: number;
}

export const api = new ApiClient();
export default api;

// === 등락 상위 (/api/market/movers) ===
// 정보 탭 '검색종목' 이 쓰는 실데이터 소스. 백엔드가 못 구하면 items=[] + notice
// 를 준다 — 가짜로 채우지 않는다(§178).
// ★volume 의 뜻이 자산군마다 다르다★ 코인은 24시간 '거래대금', 국내주식은 '거래량',
// 미국주식은 백엔드가 0 을 준다(= 값 없음). 화면이 이 차이를 그대로 말해야 한다.
export type MoversAsset = 'kr_stock' | 'us_stock' | 'coin';

export interface MoverItem {
  symbol: string;
  name: string;
  price: number;
  change_pct: number;
  volume: number;
  // 미국주식만 채워 온다(`market_dashboard._us_stocks_live`) — 'yahoo' 면 근실시간,
  // 'fdr_daily' 면 일봉 폴백이다. 줄마다 무슨 값인지 밝히는 근거다(조각 ㉠-12).
  source?: string | null;
  market_state?: string | null;
}

export interface MoversResp {
  asset: string;
  items: MoverItem[];
  notice?: string;
}

export function fetchMovers(asset: MoversAsset, limit = 20) {
  return api.get<MoversResp>(`/api/market/movers?asset=${asset}&limit=${limit}`);
}

// === 단일 종목 시세 (/api/market/quote) ===
// 관심종목처럼 '내가 고른 코드' 를 실시세로 갱신할 때 쓴다. movers 는 바스켓
// 안에서만 뽑아 주므로 임의 코드에는 쓸 수 없다.
// ★못 구하면 price=null★ 백엔드가 사유(notice)를 함께 준다 — 화면이 그대로 말한다.
// ★지원 자산군은 3종★ 글로벌 현물·선물(spot·futures)은 이 엔드포인트에 없다.
export type QuoteAsset = 'kr_stock' | 'us_stock' | 'coin';

export interface MarketQuoteResp {
  symbol: string;
  name: string;
  price: number | null;
  change_pct: number | null;
  volume?: number | null;   // null = 값 없음 (거래량 0 이 아니다)
  ts: string;
  source: string;
  // 미국주식 Yahoo 갈래만 싣는다 — 'REGULAR'·'PRE'·'POST'… 는 거래 진행(실시간 근사),
  // 'CLOSED' 는 장마감 최근가다. 이 칸이 없으면 화면은 실시간이라 단정하지 않는다
  // (`lib/usStockQuote`).
  market_state?: string | null;
  notice?: string;
}

export function fetchMarketQuote(asset: QuoteAsset, symbol: string) {
  return api.get<MarketQuoteResp>(
    `/api/market/quote?asset=${asset}&symbol=${encodeURIComponent(symbol)}`,
  );
}

// === 자산군별 시세 출처 (/api/market/quote-sources) ===
// ★왜 서버에 물어보나 — BACKLOG ⓐ-3⁗★ 국내주식 시세는 서버에 KIS 시세 키가 있으면
// 장중 실시간, 없으면 **전일 종가(일봉)** 다. 그 갈림은 운영 환경변수가 정하므로
// 화면이 스스로 알 수 없다. PC 는 조각 24(`65ea6b0ae`)에서 이미 이 라우트를 쓴다.
// ★못 받으면 null★ 그러면 화면은 '시세' 칸 자체를 그리지 않는다 — '확인 중' 같은
//   말로 채우면 없는 사실을 주장하는 것이 된다(§178).
export type QuoteSourceState = 'realtime' | 'near' | 'delayed';

export interface QuoteSourceRow {
  asset_class: string;
  state: QuoteSourceState;
  /** 화면에 그대로 적을 수 있는 문구 */
  text: string;
  source: string;
  needs_server_key: boolean;
  server_key_configured: boolean;
}

export async function fetchQuoteSources(): Promise<QuoteSourceRow[] | null> {
  try {
    const res = await api.get<{ sources?: QuoteSourceRow[] }>('/api/market/quote-sources');
    const rows = res?.data?.sources;
    if (!Array.isArray(rows)) return null;
    // 반쯤 온 값으로 「실시간」이라고 적지 않는다 — 형식이 맞는 줄만 남긴다.
    const ok = rows.filter(
      (r) =>
        r &&
        typeof r.asset_class === 'string' &&
        typeof r.text === 'string' &&
        (r.state === 'realtime' || r.state === 'near' || r.state === 'delayed'),
    );
    return ok.length ? ok : null;
  } catch {
    // 구버전 백엔드에는 이 라우트가 없다(404 → throw). 모르는 것은 말하지 않는다.
    return null;
  }
}


/**
 * `GET /api/market/session` — 지금 이 자산군이 열려 있는가(휴장일 달력 반영).
 *
 * ★왜 폰에 필요했나★ 시세 탭은 장 상태를 아예 몰라서 장 마감 뒤에도 초록
 * 「실시세」 배지를 달고, 빈 호가 자리에 [재시도]를 내밀었다. 고객은 앱이 고장 난
 * 줄 알고 풀리지 않을 것을 반복해서 누른다. PC 는 이 라우트를 이미 쓴다
 * (`alpha-desktop/src/api/backend.ts` `fetchMarketSession`).
 *
 * ★요일·시각으로 다시 계산하지 않는다★ 그러면 평일 공휴일에 「장중」이라고 적는다.
 * 판정의 진실원본은 백엔드 `services/market_hours` 하나다.
 *
 * ★못 받으면 null★ 구버전 백엔드·통신 실패에는 화면이 **아무 말도 하지 않는다**
 * — 모르면서 「장 마감」이라고 적으면 열린 시장을 닫혔다고 말하는 것이 된다(§178).
 *
 * @param market `kr_stock` | `us_stock` | 24시간 자산군(`crypto`·`spot`·`futures`)
 */
export async function fetchMarketSession(
  market: string,
): Promise<MyPaperMarketSession | null> {
  try {
    const res = await api.get<MyPaperMarketSession>(
      `/api/market/session?market=${encodeURIComponent(market)}`,
    );
    const s = res?.data;
    // 반쯤 온 값으로 장 상태를 말하지 않는다 — 두 칸이 다 있어야 쓴다.
    if (!s || typeof s.is_open !== 'boolean' || typeof s.label !== 'string') return null;
    return s;
  } catch {
    return null;
  }
}


/**
 * `GET /api/instances/engine-window` — 지금 [시작] 을 누르면 그 실행이 곧 끝나는가.
 *
 * ★`fetchMarketSession` 과 무엇이 다른가(섞으면 안 된다)★ 저쪽의 진실원본은
 * `services/market_hours`(휴장일 달력 포함)이고, 이쪽을 정하는 것은 매매 엔진의
 * `TradingScheduler` 다 — 「지금 켠 실행이 첫 바퀴에 끝나는가」는 그 스케줄러만
 * 안다. 둘을 섞으면 화면이 말하는 근거와 엔진이 실제로 죽는 근거가 갈린다.
 *
 * ★문장을 폰이 짓지 않는다★ `note` 는 백엔드가 만든 한 벌을 그대로 옮긴다
 * (`scheduler.market_closed_pre_start_note`). PC 도 같은 자리를 본다(`9b72cd81b`).
 *
 * ★못 받으면 null★ 구버전 백엔드(404)·통신 실패에는 화면이 **아무 말도 하지
 * 않는다** — 종전 화면 그대로다(§178).
 */
export async function fetchEngineWindow(): Promise<InstanceEngineWindow | null> {
  try {
    const res = await api.get<InstanceEngineWindow>('/api/instances/engine-window');
    const w = res?.data;
    if (!w || typeof w !== 'object') return null;
    return w;
  } catch {
    return null;
  }
}

/**
 * `GET /api/instances/{id}/open-orders` — 거래소에 «걸려 있는» 주문 (READ-ONLY).
 *
 * ★왜 폰이 이 문을 두드리나(조각 ᵒᵐᶜ-b¹ᵇ³)★ 인스턴스 주문(`POST /{id}/order`)은 DB
 * `Order` 표에 행을 남기지 않아 `/api/account/pending` 에 안 잡히고, 폰 주문 화면의
 * 「미체결」 표는 국내주식 장부만 본다. 그래서 폰에서 코인 주문이 걸려 있는지를
 * 확인할 길이 **0곳**이었다. PC 는 `cb6b1d5a4` 로 같은 자리를 이미 본다.
 *
 * ★`items` 의 두 뜻을 뭉치지 않는다(§178)★ `[]` = 물어봤고 없다 ·
 * `null` = 못 물어봤다(사유는 `reason`). 판정·문구는 `lib/coinOpenOrders` 한 벌이다.
 *
 * ★못 받으면 null★ 구버전 백엔드(404)·통신 실패에는 «없다» 고 하지 않는다 —
 * 화면이 「확인하지 못했습니다」로 적는다.
 */
/**
 * ★던진다 — 삼키지 않는다(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ¹ᵝ)★ 종전에는 `catch { return null }`
 * 이라 네트워크 끊김·5xx·타임아웃이 전부 `null` 한 값으로 뭉개졌고, 화면은 사유 없는
 * 「미체결 주문을 확인하지 못했습니다.」 한 줄만 세웠다 — 고객은 **자기 폰이 오프라인인
 * 회**와 **서버가 거절한 회**를 구별할 수 없었다. 부르는 두 화면이 `catch` 에서
 * `coinOpenOrdersStateOf(null, err)` 로 사유를 적는다(PC 와 같은 규약).
 * `null` 은 이제 **몸통이 객체가 아닌 답**에만 쓴다.
 */
export async function fetchInstanceOpenOrders(
  instanceId: number,
): Promise<InstanceOpenOrdersResp | null> {
  const res = await api.get<InstanceOpenOrdersResp>(`/api/instances/${instanceId}/open-orders`);
  const r = res?.data;
  if (!r || typeof r !== 'object') return null;
  return r;
}

/** `GET /api/instances/{id}/open-orders` 의 한 줄. 백엔드 정규화 한 벌과 같은 모양. */
export interface InstanceOpenOrder {
  order_id: string;
  /** 취소·정정 라우트의 `order_no` 와 같은 값(WO-B5). 구버전 서버는 없다. */
  order_no?: string;
  symbol: string;
  side: string;
  order_type: string;
  price: number;
  quantity: number;
  remaining_quantity: number;
  created_at: string;
  state: string;
}

/** `POST /api/instances/{id}/cancel|modify` 응답. `ok` 는 서버가 true 라 한 회만 성공이다(§178). */
export interface InstanceManageResp {
  ok: boolean;
  action: 'cancel' | 'modify';
  instance_id: number;
  order_no: string;
  new_order_no: string | null;
  message: string;
  /** true = 보냈지만 접수 여부를 못 확인했다(「실패」로 못 박지 않는다). */
  unconfirmed: boolean;
}

/** `GET /api/instances/{id}/open-orders` 응답. */
export interface InstanceOpenOrdersResp {
  instance_id: number;
  exchange: string;
  asset_class: string;
  /** false = 이 자산군은 여기서 확인할 수 없다 */
  supported: boolean;
  /** `[]` = 걸린 주문이 없다 · `null` = 물어보지 못했다 */
  items: InstanceOpenOrder[] | null;
  reason: string | null;
}

/** `GET /api/instances/engine-window` 응답. 할 말이 없으면 두 칸 다 `null`. */
export interface InstanceEngineWindow {
  /** 'after_close' | 'closed' | null(= 지금은 할 말이 없다) */
  state?: string | null;
  /** 고객에게 그대로 보일 한 줄. 장중이면 `null`. */
  note?: string | null;
}


// === 내장 모의투자 (/api/paper-trading/*) ===
// 증권사 계정 없이 실시세로 체결하는 회원별 모의 계좌.
// ★모르는 값은 null★ — 0 과 구분된다("거래량 0" 과 "거래량 모름"은 다르다).

/**
 * 모의투자 자산군 — 실거래가 지원하는 5종을 그대로 지원한다.
 * 계좌는 자산군별로 분리 저장되므로 원화 계좌와 달러 계좌가 섞이지 않는다.
 */
export type PaperMarket = 'kr_stock' | 'crypto' | 'us_stock' | 'spot' | 'futures';

/** 자산군별 화면 표기·입력 규칙. 백엔드 `MARKETS` 와 짝을 이룬다. */
export interface PaperMarketMeta {
  label: string;
  /** 계좌 통화 — 달러 계좌에 '원' 을 붙이면 화면이 거짓말을 한다. */
  currency: 'KRW' | 'USD';
  /** 수량이 정수 단위인지. 주식은 1주, 코인은 0.001 같은 소수가 정상. */
  integerQty: boolean;
  /** 계좌 초기화 기본 시드. 달러 계좌에 1천만을 주면 1천만 달러가 된다. */
  seed: number;
  /** 레버리지 자산군인지 — 증거금·청산가를 함께 보여줘야 한다. */
  leveraged?: boolean;
}

export const PAPER_MARKETS: Record<PaperMarket, PaperMarketMeta> = {
  kr_stock: { label: '국내주식', currency: 'KRW', integerQty: true, seed: 10_000_000 },
  crypto: { label: '코인(원화)', currency: 'KRW', integerQty: false, seed: 10_000_000 },
  us_stock: { label: '해외주식', currency: 'USD', integerQty: true, seed: 7_000 },
  spot: { label: '글로벌 현물', currency: 'USD', integerQty: false, seed: 7_000 },
  futures: { label: '글로벌 선물', currency: 'USD', integerQty: false, seed: 7_000, leveraged: true },
};

/**
 * 자산군별 종목 검색창 안내문.
 *
 * ★왜 5자산군 전부인가★ 백엔드가 주는 종목 목록은 자산군마다 앞에서 잘린다 —
 * 코인 원화마켓 60개(실제 286개), 글로벌 현물·선물 각 40개(실제 733 / 701개,
 * 2026-08-26 실측). 잘린 뒤쪽 종목을 아는 고객은 그 자산군에서 **자기 종목을
 * 고를 방법이 아예 없었다.** 검색이 국내·해외주식에만 있었기 때문이다.
 *
 * ★데스크톱과 다른 점★ 데스크톱은 메인 화면 종목선택이 국내 전 종목을 찾으므로
 * 국내주식 자리가 비어 있다. 모바일에는 그 화면이 없어 여기서 직접 찾아야 한다.
 */
export const PAPER_SEARCH_PLACEHOLDER: Record<PaperMarket, string> = {
  kr_stock: '종목명 또는 6자리 코드로 검색',
  us_stock: '티커 또는 회사명으로 검색 (예: AAPL, Apple)',
  crypto: '코인 이름 또는 티커로 검색 (예: 리플, DOGE)',
  spot: '코인 티커로 검색 (예: SOL, PEPE)',
  futures: '코인 티커로 검색 (예: SOL, PEPE)',
};

/** 금액 표기 — 자산군 통화에 맞춘다. 달러를 '원' 으로 적으면 안 된다. */
export function paperMoney(v: number | null | undefined, market: PaperMarket): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return PAPER_MARKETS[market].currency === 'USD'
    ? `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${Math.round(v).toLocaleString('ko-KR')}원`;
}

/**
 * 예약매매 손익 표기 — 정산 통화를 자산군에서 판정한다.
 *
 * ★왜★ `realized_pnl` 은 **정산 통화 그대로** 쌓인다(미국주식=USD · 글로벌
 * 현물/선물=USDT · 국내주식·코인 원화마켓=KRW). 그런데 화면은
 * `Math.round(v).toLocaleString()` 로만 찍고 있었다 — ① 단위가 없어 $50 이
 * 50원처럼 보였고 ② $0.42 처럼 1달러 미만은 **반올림돼 '+0' 으로 사라졌다**
 * (바로 옆 수익률은 +3.20% 인데). 자산군 판정은 백엔드
 * `fx_rate.detect_currency` 와 같은 구분이고, 표기 규칙은 새로 만들지 않고
 * 모의투자가 쓰는 `paperMoney` 한 벌을 그대로 쓴다.
 *
 * ★모바일 사본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function scheduledPnlText(pnl: number | null | undefined, assetClass?: string | null): string {
  if (pnl === null || pnl === undefined || !Number.isFinite(pnl)) return '—';
  const ac = (assetClass || '').toLowerCase();
  const market: PaperMarket = ac === 'us_stock' ? 'us_stock' : ac === 'spot' ? 'spot' : ac === 'futures' ? 'futures' : 'kr_stock';
  return `${pnl >= 0 ? '+' : '-'}${paperMoney(Math.abs(pnl), market)}`;
}

/**
 * 예약매매 **가격** 표기 — 평단·체결가·목표/손절 예상가·진입 조건가.
 *
 * ★왜 금액(`paperMoney`)을 그대로 못 쓰는가★ 가격은 금액과 자릿수가 다르다.
 * 달러 2자리 고정이면 SHIB($0.00001234) 가 **'$0.00'** 이 되고, 원화 반올림이면
 * 업비트 원화마켓의 1원 미만 코인이 **'0원'** 이 된다. 지금 화면은 그보다도
 * 나빠서 `price.toLocaleString()` 뿐이다 — 기본 3자리라 $0.00001234 는 그냥
 * **'0'**, 단위도 없어 $185.32 가 '185.32원' 처럼 읽힌다.
 *
 * 자릿수는 **값 크기**로 정한다(차트 축 `buildPriceTicks` 와 같은 생각이다 —
 * 통화별 고정 자릿수로는 한쪽이 반드시 깨진다). 1 이상이면 통화 관례를 그대로
 * 따르므로 **모의투자 `paperMoney` 한 벌을 그대로 호출한다** — 표기를 새로
 * 만들지 않는다. 1 미만일 때만 유효숫자 3자리까지 자리를 늘린다(최대 8자리).
 *
 * 값이 없으면 `—`(§178) — 없는 가격을 0 으로 적지 않는다.
 *
 *
 * ★국내 선물·옵션은 통화가 아니라 지수 포인트다★ KOSPI200 선물 385.20 은
 * '385.2원' 이 아니라 **385.20pt** 이고, 1pt 는 승수 25만원이다(미니 5만원).
 * '원' 을 붙이면 값을 25만분의 1 로 잘못 말한다. 단위는 선물옵션 주문 패널이
 * 이미 쓰는 표기 그대로다(`DerivativesOrderPanel` — "가격 (pt · 승수 별도)").
 * 호가 틱(선물 0.05 · 옵션 0.01)이 반올림돼 사라지지 않게 소수 2자리를 항상
 * 남긴다. ★손익·증거금은 실제로 원이라 `scheduledPnlText`·`scheduledSizeText`
 * 는 손대지 않았다★(백엔드 `trade_telegram_notifier` 도 kr_futures=KRW).
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function scheduledPriceText(price: number | null | undefined, assetClass?: string | null): string {
  if (price === null || price === undefined || !Number.isFinite(price) || price <= 0) return '—';
  const ac = (assetClass || '').toLowerCase();
  if (ac === 'kr_futures' || ac === 'kr_options') {
    const pd = price >= 1 ? 2 : Math.max(2, Math.min(8, Math.ceil(-Math.log10(price)) + 3));
    return `${price.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: pd })}pt`;
  }
  const market: PaperMarket = ac === 'us_stock' ? 'us_stock' : ac === 'spot' ? 'spot' : ac === 'futures' ? 'futures' : 'kr_stock';
  const usd = market === 'us_stock' || market === 'spot' || market === 'futures';
  if (usd ? price >= 1 : price >= 1000) return paperMoney(price, market);
  const digits = Math.max(2, Math.min(8, Math.ceil(-Math.log10(price)) + 3));
  const body = price.toLocaleString(usd ? 'en-US' : 'ko-KR', { maximumFractionDigits: digits });
  return usd ? `$${body}` : `${body}원`;
}

/**
 * 예약매매 **수량** 표기 — 보유수량·체결 수량.
 *
 * ★왜★ 화면이 자산군을 안 보고 있었다. `StrategyPanel` 보유수량은 `'주'` 가
 * **하드코딩**돼 있어 0.0031 BTC 가 '0.003주' 였고(게다가 `toLocaleString`
 * 기본값이 소수 3자리라 0.0001 BTC 는 **'0주'** — 고객이 가진 코인이 화면에서
 * 사라진다), `ScheduledStrategyPanel`·모바일은 `toFixed(6)` 이라 삼성전자
 * 10주가 **'10.000000'** 이고 단위가 아예 없었다.
 *
 * 표기를 새로 만들지 않는다 — 모의투자 `fillQtyText` 와 **같은 규약**이다
 * (정수 수량=주 · 소수 수량=개, 최대 8자리). 다만 예약매매에는 국내
 * 선물·옵션이 있어 단위가 하나 더 있다 — 등록 폼과 같은 '계약'.
 *
 * 수량이 없으면 `—`(§178) — 없는 보유를 0 으로 적지 않는다. 음수는 그대로
 * 보여준다(숏 포지션이다 — 감추면 안 된다).
 *
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
/**
 * 수량 **한 개를 세는 말** — 자산군이 정한다(`주`·`계약`·`개`).
 *
 * ★왜 떼어 냈나(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢʰʳᵘⁿ)★ 이 한 줄은 아래 `scheduledQtyText`
 * 안에 박혀 있었다. 그래서 PC 「예약 매매」 등록 폼의 ‹사이즈 기준› 버튼은 이것을
 * 못 읽고 제 글자 `'수량(주)'` 를 들고 있었고, ★국내 선물·옵션 계좌(이 폼의 **기본
 * 단위가 `shares`** 이고 칸에 `1` 이 미리 차 있다)에서 「1계약」을 「1주」라고 적었다★ —
 * 같은 전략의 체결·보유 줄은 같은 값을 「계약」 이라 적는다. 이제 그 버튼이 이 한 벌에
 * 되묻는다(`lib/scheduledSizeUnitSwitch.scheduledSizeUnitLabel`).
 *
 * ★새 낱말 0개 · 답 0건 바뀜★ 세 글자와 갈림은 종전 `scheduledQtyText` 가 찍던 그대로다
 * (함수를 뺀 것이지 표를 고친 것이 아니다 — 일곱 자산군의 답이 전부 같다).
 * ★사본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function scheduledQtyUnit(assetClass?: string | null): string {
  const ac = (assetClass || '').toLowerCase();
  return ac === 'kr_futures' || ac === 'kr_options' ? '계약' : ac === 'stock' || ac === 'us_stock' ? '주' : '개';
}

export function scheduledQtyText(qty: number | null | undefined, assetClass?: string | null): string {
  if (qty === null || qty === undefined || !Number.isFinite(qty) || qty === 0) return '—';
  return `${qty.toLocaleString(undefined, { maximumFractionDigits: 8 })}${scheduledQtyUnit(assetClass)}`;
}

/**
 * 요약·목록에 찍는 조건 문구. **값을 쓰지 않는 조건에 숫자를 붙이지 않는다** —
 * 붙이면 고객이 있지도 않은 임계값을 읽는다(§178).
 *
 * ★데스크톱 `alpha-desktop/src/lib/scheduledEntry.ts` 와 같은 표다★
 * (`scripts/check_qty_text_parity.py` 가 대조한다). 갈라지면 같은 전략을 PC 와
 * 폰으로 보는 고객이 다른 진입 조건을 읽는다. 그 전에 폰은 지표 조건 이름을
 * 아예 몰라 **빈 라벨 + '0'** 을 찍고 있었다 — MACD 골든크로스 전략의
 * 진입조건 칸이 그냥 '0' 이었다.
 */
export function scheduledEntryLabel(
  t: string,
  entryValue: number | null | undefined,
  assetClass?: string | null,
): string {
  const v = Number(entryValue ?? 0);
  const price = (x: number) => (assetClass ? scheduledPriceText(x, assetClass) : x.toLocaleString());
  switch (t) {
    case 'market':
      return '즉시 진입';
    case 'price_below':
      return `진입 ≤ ${price(v)}`;
    case 'price_above':
      return `진입 ≥ ${price(v)}`;
    case 'rsi_below':
      return `RSI ≤ ${v.toLocaleString()}`;
    case 'macd_cross_up':
      return 'MACD 골든크로스';
    case 'ma_cross_up':
      return `MA5×${(5 <= v && v <= 120 ? v : 20).toLocaleString()} 골든크로스`;
    case 'bb_lower':
      return '볼린저 하단 터치';
    case 'finq_condition':
      // ★값을 붙이지 않는다★ 여기 `entry_value` 는 가격도 임계값도 아니라
      // **조건식 ID**(UserCondition.id) 다. 숫자를 그대로 찍으면 고객이 '진입 12'
      // 를 진입가로 읽는다. 어느 조건식인지는 목록이 이름을 주지 않아 못 적는다.
      return '조건검색식 충족';
    default:
      // 백엔드가 나중에 조건을 더 늘려도 **모르는 이름을 가격 조건으로 단정하지 않는다.**
      return t;
  }
}

/**
 * 전략마켓 상세에 찍는 진입 조건 — 바로 위 `scheduledEntryLabel` 과 **같은 표**를 본다.
 *
 * ★왜 한 줄이 더 붙는가★ 마켓 payload 의 `finq_condition` 은 **남의 조건식 ID**다.
 * 복제해도 그 조건식은 내 것이 아니라 재지정이 필요하다 — 마켓에서만 하는 말이다.
 * 그 외에는 내 전략 목록과 한 글자도 다르지 않다.
 *
 * 그 전에는 마켓 상세가 **자기만의 switch** 를 갖고 있어 다섯 종류
 * (market·price_below·price_above·rsi_below·finq_condition)만 알았다. 그래서
 * MACD·MA·볼린저 템플릿의 진입 칸에 **내부 이름 그대로** `macd_cross_up` 이 찍혔고,
 * 가격은 `toLocaleString()` 뿐이라 단위가 없고 기본 3자리에서 잘렸다
 * (0.00001234 → `'0'`). payload 에 `asset_class` 가 들어 있는데 안 쓰고 있었다.
 *
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function marketplaceEntryLabel(
  t: string | null | undefined,
  entryValue: number | null | undefined,
  assetClass?: string | null,
): string {
  if (!t) return '-';
  const base = scheduledEntryLabel(t, entryValue, assetClass);
  return t === 'finq_condition' ? `${base} (복제 후 내 조건식으로 재지정 필요)` : base;
}

/**
 * 30일 미리보기가 **왜 청산됐는가** 를 고객 말로 적는다.
 *
 * 엔진(`app/engine/scheduled_preview.py`)이 내주는 `exit_reason` 은
 * `take_profit|stop_loss|trailing_stop|open_position` — **내부 이름**이다.
 * 데스크톱은 이 표를 갖고 있었지만 폰 등록 화면(`app/scheduled-new.tsx`)은
 * 원문을 괄호에 그대로 찍어, 폰 고객만 청산 사유를 `(take_profit)` 로 읽었다.
 *
 * ★모르는 사유를 지우지 않는다★ 표에 없으면 원문 그대로 남긴다 — 빈칸으로
 * 만들면 고객은 무엇 때문에 잘렸는지 영영 못 본다(§178).
 * ★폼에 있는 이름 그대로 적는다★ '트레일링 스탑' 은 등록 폼의 토글 이름이다.
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function scheduledPreviewExitLabel(reason: string | null | undefined): string {
  const table: Record<string, string> = {
    take_profit: '목표가 도달(TP)',
    stop_loss: '손절가 도달(SL)',
    trailing_stop: '트레일링 스탑',
    expired: '유효기간 만료',
    open_position: '미청산(보유 중)',
  };
  if (!reason) return '-';
  return table[reason] ?? reason;
}

/**
 * 보유 1종목 — 조건검색 스캔 대상용(`GET /api/paper-trading/holdings-symbols`).
 * 수량이 음수면 숏(매도) 포지션이다.
 */
export interface PaperHoldingSymbol {
  code: string;
  market: PaperMarket;
  /** 자산군 표기(국내주식·해외주식·코인(원화) …). 백엔드가 준 문구를 그대로 쓴다. */
  label: string;
  qty: number;
  short: boolean;
}

/** 조건검색이 훑을 수 없는 보유 — 빼지 않고 사유와 함께 온다(§178). */
export interface PaperHoldingUnsupported extends PaperHoldingSymbol {
  reason: string;
}

export interface PaperHoldingsSymbolsResp {
  symbols: PaperHoldingSymbol[];
  unsupported: PaperHoldingUnsupported[];
  scannable: number;
  total: number;
}

/**
 * 실전 전환 준비물 한 줄(라이선스 / 실거래 연결 / 연습 기록).
 *
 * `blocking:false` 면 갖추지 않아도 전환을 막지 않는다.
 */
export interface GoLiveRequirement {
  key: 'license' | 'connection' | 'practice' | string;
  label: string;
  done: boolean;
  /** 지금 상태를 사실대로 적은 문장. 화면은 그대로 띄운다. */
  detail: string;
  /** 갖추려면 무엇을 해야 하는지. 빈 문자열일 수 있다. */
  how: string;
  blocking: boolean;
  /**
   * 화면이 **그 자리에서 열어 줄 수 있는 곳**. 빈 문자열이면 열 곳이 없다.
   * ★모르는 값이면 버튼을 만들지 마라★ 구버전 앱이 없는 화면으로 고객을
   * 보내는 것보다 문구만 보여주는 편이 낫다.
   */
  action: GoLiveAction | string;
}

/** 실거래 연결을 실제로 하는 화면. 서버가 준비물마다 알려 준다. */
export type GoLiveAction = 'connect_broker' | 'connect_exchange';

export interface GoLiveMarketReadiness {
  market: PaperMarket;
  label: string;
  currency: 'KRW' | 'USD';
  leveraged: boolean;
  /** 제품이 이 자산군의 실거래를 지원하는가. false 면 준비물을 갖춰도 못 간다. */
  supported: boolean;
  /** 준비물이 갖춰졌다는 뜻일 뿐, 수익이 난다는 뜻이 **아니다**. */
  ready: boolean;
  blocking: string[];
  requirements: GoLiveRequirement[];
  practice: {
    started: boolean;
    closed_trades: number;
    days_active: number | null;
    /** 표본이 적으면 false — 승률을 단정해 보여주면 안 된다. */
    reliable: boolean;
    win_rate: number | null;
  };
  /** 고객이 "넘어갔다" 고 표시했는가. ★주문 권한이 아니라 기록이다★ */
  went_live: boolean;
  /** 표시한 시각(`YYYY-MM-DD HH:MM KST`). 표시한 적이 없으면 빈 문자열. */
  went_live_at: string;
  /** 다음에 할 일 한 가지. 없으면 빈 문자열. */
  next_step: string;
  /** 그 일을 하는 화면. 빈 문자열이면 창 하나로 끝나지 않는 일이다. */
  next_step_action: GoLiveAction | string;
}

/**
 * 전환 표시 결과. ★`ok:false` 면 `reason` 을 그대로 보여준다(§178)★
 * 거절당한 고객이 '전환됨' 을 본 채로 남으면 그게 성공 위장이다.
 */
export interface GoLiveMarkResult {
  ok: boolean;
  market?: PaperMarket | string;
  /** 이미 표시돼 있었는가. */
  already?: boolean;
  went_live_at?: string;
  message?: string;
  /** 표시하지 못한 사유. */
  reason?: string;
  blocking?: string[];
}

export interface GoLiveReadiness {
  markets: GoLiveMarketReadiness[];
  ready_markets: PaperMarket[];
  live_markets: PaperMarket[];
  license: GoLiveRequirement;
  /** ★그대로 띄울 것★ 해석을 덧붙이면 투자자문이 된다. */
  notice: string;
}

export interface MyPaperQuote {
  code: string;
  available: boolean;
  reason?: string;
  price?: number;
  change_rate?: number | null;
  prev_close?: number | null;
  volume?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  source?: string;
  delayed?: boolean;
  /** 화면에 그대로 띄우는 문구. 예 '실시간 호가 기준' / '지연 시세(전일 종가 기준)' */
  source_label?: string;
}

/**
 * 모의투자 종목의 일봉 OHLCV.
 *
 * ★날짜 배열은 오지 않는다★ 백엔드가 값만 준다(데스크톱도 같다). 화면은 X축
 * 라벨을 비워 둔다 — 순서를 날짜처럼 지어내지 않는다(§178).
 */
export interface MyPaperChart {
  code: string;
  market: PaperMarket;
  available: boolean;
  /** available=false 일 때 왜 없는지. 화면은 이 문장을 그대로 띄울 것. */
  reason?: string;
  /**
   * 각 봉의 거래일(`YYYY-MM-DD`). 값·순서가 다른 배열과 1:1 로 맞는다.
   * 못 읽은 봉은 **빈 문자열**로 자리만 있다 — 화면은 그 라벨을 비울 것.
   * 예전 서버는 이걸 아예 주지 않았으므로 `undefined` 도 올 수 있다(`09c80dcd`).
   */
  dates?: string[];
  opens?: number[];
  highs?: number[];
  lows?: number[];
  closes?: number[];
  volumes?: number[];
}

export interface MyPaperHolding {
  code: string;
  qty: number;
  avg_price: number;
  /** 현재가를 못 가져오면 null — 평균단가를 현재가처럼 쓰지 않는다. */
  cur_price: number | null;
  eval_amount: number | null;
  pnl: number | null;
  pnl_rate: number | null;
  valuation_available: boolean;
  reason: string;

  // ── 레버리지 자산군(선물)에서만 채워진다 ──────────────────────────────
  /** 진입 배율. 현물·주식은 1. */
  leverage?: number;
  /** 이 포지션에 묶인 증거금. 1배면 null. */
  margin?: number | null;
  /**
   * 강제청산 가격. ★반드시 화면에 보여줘야 한다★ 3배면 진입가 대비 약 33%,
   * 10배면 약 10%만 빠져도 증거금이 사라진다. 배율만 보여주고 청산가를 숨기면
   * 고객은 자기가 어디서 죽는지 모른 채 들고 있게 된다.
   */
  liquidation_price?: number | null;
  /**
   * 청산까지 남은 여유(%). 롱은 내려갈 여유, 숏은 올라갈 여유로 **부호의 뜻이
   * 같다** — 음수면 청산가를 이미 지나쳤다. 표시 판정은 직접 하지 말고
   * `src/lib/liquidationRisk.ts` 를 쓴다.
   */
  liquidation_gap_pct?: number | null;
}

/**
 * 자산군의 장 상태. 백엔드 `market_hours` 가 판정한다.
 *
 * ★왜 화면까지 오는가★ 장이 닫혔는데 시장가를 눌렀다가 거부당하고 나서야
 * 아는 것은 나쁜 경험이다. 누르기 전에 알 수 있어야 한다.
 */
export interface MyPaperMarketSession {
  market: string;
  is_open: boolean;
  /** 그대로 띄우는 문구. 예 '정규장' / '장 마감 (다음 개장 08/24 09:00)' */
  label: string;
  /** 다음 개장 시각(ISO). 24시간 자산군은 null. */
  next_open: string | null;
  schedule: string;
  /** 공휴일을 반영하지 못한다는 한계 — 화면이 단정하지 않도록 함께 온다. */
  caveat: string;
  /** 추가 필드(Q-192) — 데스크톱 `MarketSessionResponse.mode` 와 같은 뜻. 사용은 다음 단계. */
  mode?: 'preopen' | 'regular' | 'afterhours' | 'closed';
  is_trading_day?: boolean;
  times?: { open: string | null; close: string | null; after_market_end: string | null; special: string | null };
}

export interface MyPaperPortfolio {
  cash: number;
  seed_cash: number;
  stock_value: number;
  total_asset: number;
  unrealized_pnl: number;
  unrealized_pnl_rate: number;
  realized_pnl: number;
  holdings: MyPaperHolding[];
  /** 평가하지 못한 종목이 있으면 true — 총자산을 단정해 보여주면 안 된다. */
  partial: boolean;
  unpriced_codes: string[];
  notice: string;
  trades_count: number;
  /** 이 자산군이 지금 열려 있는지. 구버전 백엔드는 안 보낼 수 있어 optional. */
  market_session?: MyPaperMarketSession;
  /** 대기 매수 주문이 잡아둔 금액을 뺀 '주문 가능 금액'. */
  available_cash?: number;
  reserved_cash?: number;
  pending_orders?: MyPaperPendingOrder[];
  /** 이번 조회에서 방금 체결된 예약주문 — 조용히 바뀌면 고객은 모른다. */
  newly_filled?: MyPaperOrderResult[];
  /** 이번 조회에서 강제청산된 포지션(레버리지 자산군만). */
  liquidated?: MyPaperLiquidation[];
  /** 유효기간이 지나 자동 취소된 예약주문 — 조용히 사라지면 안 된다. */
  expired_orders?: MyPaperPendingOrder[];
}

export interface MyPaperOrderResult {
  ok: boolean;
  status: 'filled' | 'partial' | 'pending' | 'rejected' | 'no_market_data';
  code: string;
  side: 'buy' | 'sell';
  requested_qty: number;
  filled_qty: number;
  avg_price?: number;
  remaining_qty?: number;
  commission?: number;
  tax?: number;
  /** 'order_book' = 실호가 소진 · 'last_price' = 호가 미연동, 현재가 체결 */
  fill_model?: 'order_book' | 'last_price' | null;
  price_source?: string;
  delayed?: boolean;
  reason: string;
  order_no?: string;
  /** 지정가가 안 닿아 대기 목록에 걸린 주문 — 사라지지 않았다는 표시. */
  resting?: boolean;
  /** 주문 시점의 장 상태 — 거부 사유가 '장 마감' 인지 구분하는 데 쓴다. */
  market_session?: MyPaperMarketSession;
}

/**
 * 강제청산된 레버리지 포지션.
 *
 * ★조용히 사라지면 안 된다★ 증거금 전액을 잃고 포지션이 없어졌는데 화면이
 * 아무 말도 하지 않으면, 고객은 무슨 일이 있었는지 모른 채 잔고만 줄어 있다.
 */
export interface MyPaperLiquidation {
  code: string;
  qty: number;
  avg_price: number;
  liquidation_price: number;
  market_price: number;
  lost_margin: number;
  leverage: number;
  reason: string;
  /**
   * 청산과 함께 취소된 **그 포지션의 청산 예약**(익절·손절). 닫을 것이 없어진
   * 주문이라 그대로 두면 예약 목록에 영영 남는다 — 사라진 것은 반드시 알린다.
   * 구버전 백엔드는 안 보낸다 → optional.
   */
  cancelled_orders?: MyPaperPendingOrder[];
}

/** 대기 중인 지정가(예약) 주문. */
export interface MyPaperPendingOrder {
  order_no: string;
  code: string;
  side: 'buy' | 'sell';
  qty: number;
  order_type: string;
  limit_price: number;
  /** 이 예약이 잡아둔 예수금(증거금). 숏 진입 예약도 잡는다. 롱 청산은 0. */
  reserved: number;
  created_at: string;
  /**
   * 유효 거래일(YYYY-MM-DD). 이 날 장이 끝나면 자동 취소되고 예수금이 풀린다 —
   * 실전 국내주식 지정가와 같다. null 이면 만료 없음(24시간 자산군).
   */
  valid_date?: string | null;
  /**
   * 가격은 닿았는데 **돈이 모자라 못 채운** 이유. 없으면(대부분) 그냥 가격
   * 대기 중이다. 갭에서 자주 생긴다 — 매도는 지정가 이상에서 체결되므로
   * 지정가 기준으로 잡아둔 증거금으로는 모자랄 수 있다.
   * 구버전 백엔드는 안 보낸다 → optional.
   */
  hold_reason?: string | null;
  /** 그 사유가 마지막으로 갱신된 시각(ISO). */
  hold_at?: string | null;
}

export interface MyPaperTrade {
  order_no: string;
  code: string;
  side: 'buy' | 'sell';
  qty: number;
  price: number;
  commission: number;
  tax: number;
  realized_pnl: number;
  fill_model: string | null;
  delayed: boolean;
  ts: string;
}

/** 자산 추이 한 점. ts 간격은 일정하지 않다(조회 시점 기록). */
export interface MyPaperEquityPoint {
  ts: string;
  total_asset: number;
  cash: number;
  stock_value: number;
  /** true 면 일부 종목 평가가 빠진 시점 — 없는 낙폭처럼 읽히면 안 된다. */
  partial: boolean;
}

/**
 * GET /api/paper-trading/performance
 * ★§178★ win_rate/profit_factor/max_drawdown_pct 는 null 일 수 있다.
 *   null 은 0 이 아니다(거래 없음 / 정의 불가 / 계산 데이터 없음).
 */
/** 자산군 한 줄 요약 — /summary 응답의 각 행. */
export interface MyPaperMarketSummary {
  market: PaperMarket;
  label: string;
  currency: 'KRW' | 'USD';
  leveraged: boolean;
  /** 거래가 없으면 false — '수익률 0%'(본전)와 구분해야 한다. */
  started: boolean;
  seed_cash: number;
  total_asset: number;
  /** 시드 대비 총자산 변화율(%). 통화·크기가 달라 **금액으로는 비교가 안 된다.** */
  total_return_pct: number | null;
  realized_pnl: number;
  closed_trades: number;
  win_rate: number | null;
  days_active: number | null;
  reliable: boolean;
  /** 평가 못 한 종목이 있으면 true — 총자산을 단정해 보여주면 안 된다. */
  partial: boolean;
}

export interface MyPaperAllMarkets {
  markets: MyPaperMarketSummary[];
  started_count: number;
  /** 표본이 충분해 '비교할 만한' 자산군만. 나머지는 참고용이다. */
  comparable: PaperMarket[];
  notice: string;
}

export interface MyPaperPerformance {
  closed_trades: number;
  wins: number;
  losses: number;
  win_rate: number | null;
  avg_win: number;
  avg_loss: number;
  profit_factor: number | null;
  realized_pnl: number;
  max_drawdown_pct: number | null;
  equity_points?: number;
  /**
   * 최대낙폭은 **화면을 연 시점의 총자산**으로만 계산된다. 자주 열지 않으면
   * 그 사이의 더 깊은 하락이 기록되지 않아 실제보다 작게 나온다 — 실전보다
   * 좋아 보이는 방향이라 화면이 밝혀야 한다(§178).
   */
  mdd_sampled?: boolean;
  notice_mdd?: string;
  equity_truncated?: boolean;
  /** 거래내역은 잘려도 승률·손익 통계는 전체 누적이다. */
  trades_kept?: number;
  history_truncated?: boolean;
  /** 시드 대비 실현 수익률(%). 금액만으로는 계좌 크기가 다른 자산군끼리 비교가 안 된다. */
  realized_pnl_rate: number | null;
  /** 첫 거래부터 며칠째인지. '3일 해보고 70%' 와 '3개월 해보고 55%' 는 다른 이야기다. */
  days_active: number | null;
  /** 최근 절반의 승률 — 전체와 나란히 보면 추세가 드러난다. 표본 부족하면 null. */
  recent_win_rate: number | null;
  reliable: boolean;
  notice: string;
  excludes_open_positions: boolean;
  notice_open: string;
  equity_curve: MyPaperEquityPoint[];
  seed_cash?: number;
}


// === 조건검색 (/api/condition/*) ===
// 백엔드는 예전부터 있었는데(프리셋 5종 + 내 조건식 + 스캔) 모바일에는 호출부가
// 0건이었다 — 폰 고객은 조건으로 종목을 추리는 것을 할 방법이 아예 없었다.
// ★READ-ONLY★ 스캔은 감시일 뿐이며 어떤 주문도 내지 않는다. 응답 `notice` 는
// "매수추천이 아닙니다" 고지다 — 화면이 반드시 그대로 띄운다(§178).

/** 조건식 규칙 1개(AND 로 묶인다). 값·파라미터는 백엔드가 저장한 그대로. */
export interface ConditionRule {
  indicator: string;
  op: string;
  value: number;
  params?: Record<string, number>;
}

/** 프리셋(읽기전용 원본) — 수정하려면 복제해야 한다. */
export interface ConditionPreset {
  key: string;
  name: string;
  description: string;
  rules: ConditionRule[];
  universe: string;
  is_preset: true;
}

/** 내 조건식(DB 행). */
export interface MyCondition {
  id: number;
  name: string;
  rules: ConditionRule[];
  universe: string;
  source_preset?: string | null;
  is_preset: false;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ConditionListResp {
  presets: ConditionPreset[];
  items: MyCondition[];
  notice: string;
}

export interface ConditionHit {
  code: string;              // 국내주식 6자리 / 해외주식 티커(AAPL) / 코인은 업비트 마켓(KRW-BTC)
  name: string;
  asset: 'stock' | 'us_stock' | 'coin';
  price: number;
  /** 규칙별 최신 지표값 — 왜 걸렸는지의 근거. 같은 지표가 겹치면 `rsi#2`. */
  evidence: Record<string, number>;
}

export interface ConditionScanResp {
  generated_at: string;
  universe: string;
  /** 훑은 종목 수. 유니버스는 시장 전체가 아니다 — 화면이 이 수를 밝힌다. */
  scanned: number;
  /** 봉이 21개 미만이라 지표를 못 낸 종목 수(정직 제외 — 0 이 아니다). */
  excluded: number;
  matched: number;
  items: ConditionHit[];
  notice: string;
  source?: { type: string; key?: string; id?: number; name: string };
  /** 지정 종목 스캔(symbols)일 때만 온다 — 보낸 종목 수. */
  requested?: number;
  /** 조건검색에 일봉 소스가 없어 훑지 못한 종목(사유 포함). 조용히 빠지지 않는다. */
  unsupported?: { code: string; name: string; reason: string }[];
  /** 상한(100종목)을 넘겨 잘라 낸 수. */
  truncated?: number;
  /**
   * 이번 스캔이 **코인 일봉을 어느 거래소에서** 받아 왔는지(백엔드
   * `condition_engine.COIN_CANDLE_EXCHANGE` 에코). 코인을 실제로 훑은 회차에만 온다 —
   * 국내주식만 훑은 스캔·구버전 서버에는 없다(그때는 화면이 줄을 안 그린다).
   */
  coin_exchange?: string;
}

export function fetchConditions() {
  return api.get<ConditionListResp>('/api/condition');
}

/**
 * 프리셋 key 또는 내 조건식 id 로 스캔. universe 미지정 시 조건식의 값을 쓴다.
 *
 * `symbols` 를 주면 유니버스(거래대금 상위 200) 대신 **그 종목만** 훑는다.
 * 관심종목은 기기 로컬 저장(`src/store/watchlist.ts`)이라 서버가 모르므로
 * 목록을 실어 보내야 한다. 이때 universe 는 서버가 무시한다.
 */
export function scanCondition(
  target: { preset_key: string } | { condition_id: number },
  universe?: string,
  symbols?: { code: string; name?: string }[],
) {
  return api.post<ConditionScanResp>('/api/condition/scan', {
    ...target,
    ...(universe ? { universe } : {}),
    ...(symbols && symbols.length ? { symbols } : {}),
  });
}

/**
 * 내 조건식 만들기 — 프리셋 복제(`source_preset`)든 처음부터든 같은 엔드포인트.
 * ★프리셋은 코드 상수라 DB 에 없다★ 그래서 프리셋 자체는 절대 수정·삭제되지
 * 않으며, 고객이 값을 바꾸려면 **복제해서 내 조건식으로 저장**하는 길뿐이다.
 * 백엔드가 규칙을 검증하므로(지표·연산자·숫자) 400 은 화면이 사유로 옮긴다.
 */
export function createCondition(body: {
  name: string;
  rules: ConditionRule[];
  universe: string;
  source_preset?: string | null;
}) {
  return api.post<MyCondition>('/api/condition', body);
}

/** 내 조건식 수정. 소유권은 백엔드가 user_id 로 거른다(타인 것은 404). */
export function updateCondition(
  id: number,
  body: { name?: string; rules?: ConditionRule[]; universe?: string },
) {
  return api.put<MyCondition>(`/api/condition/${id}`, body);
}

/** 내 조건식 삭제. 스캔 기록이 아니라 조건식 정의만 지운다 — 주문과 무관. */
export function deleteCondition(id: number) {
  return api.delete<{ ok: boolean }>(`/api/condition/${id}`);
}

// ── 라이선스 요금표 ────────────────────────────────────────────────────────
// 백엔드 `GET /api/payment/prices`(`payment.py:180`) — `{prices:{gold|platinum|
// diamond: 원}, note}`. `note` 는 서버가 쓴 **결제 방식 안내**다(실측:
// 「현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장」).
// ★인증이 필요 없다★ 라우트에 `Depends` 가 없다 — 로그인 전에도 값이 온다.
// ★이 값은 **라이선스 등급** 가격이지 '증권사 1개 추가' 단가가 아니다★
// 서버에 증권사 추가 단가는 없다(§178: 없는 값을 채우지 않는다).
export interface LicensePricesResponse {
  prices?: Record<string, unknown> | null;
  note?: string | null;
}

export function fetchLicensePrices() {
  return api.get<LicensePricesResponse>('/api/payment/prices');
}

// ── 등급별 요금 + 한도 (공개) ──────────────────────────────────────────────
// 백엔드 `GET /api/payment/plans`(`payment.py:204`) — 등급마다 금액·기간·**발급되는
// 라이선스 종류**·한도(`limits`)를 함께 준다. `/prices` 는 금액뿐이라 「500만원과
// 800만원이 무엇이 다른지」를 말할 수 없었다.
// ★인증이 필요 없다★ 라우트에 `Depends` 가 없다.
// ★한도는 «결제하면 실제로 받는 것» 기준이다★ 서버가 `GRADE_TO_LICENSE_TYPE`
// 쪽에서 읽는다 — 화면은 그것을 옮기기만 하고 등급 어휘를 합치지 않는다(P00 ③).
export function fetchLicensePlans() {
  return api.get<PlansResponse>('/api/payment/plans');
}

// ── AI 종목 종합분석 ───────────────────────────────────────────────────────
export interface AIStockAnalysis {
  code: string;
  name: string;
  asset_class: string;
  source_market?: string | null;
  /** 기술적 분석 — 문자열 서술 또는 지표 맵(PC `AIStockAnalysisModal.tsx` 와 같은 모양). */
  technical?: unknown;
  /** 기본적·재무 — 문자열 서술 또는 지표 맵. */
  fundamental?: unknown;
  /** 호가 — 문자열 요약 또는 레벨 맵. */
  orderbook?: unknown;
  ai_comment: string;
  source: 'ai' | 'rule';
  perspective: { id: string; label: string } | null;
  disclaimer: string;
}

/**
 * `POST /api/ai/stock-analysis` — 종목 종합 AI 서술 분석.
 * ★폰에는 이 호출이 0곳이었다(2026-10-17 BACKLOG 「일곱 바퀴째」 회차가 소스로
 *   셌다 — `grep -rln "stock-analysis|AIStockAnalysis|fetchStockAnalysis"
 *   alpha-mobile/src alpha-mobile/app` → 0건)★ PC `AIStockAnalysisModal.tsx`
 * 가 쓰는 그 엔드포인트를 그대로 부른다 — 새 라우트를 만들지 않는다.
 * ★2차 조각(2026-10-17)★ 관점(렌즈) 선택을 PC 와 같은 파라미터로 연다 —
 * 기술적/기본적 세부 그리드는 여전히 다음 조각으로 남긴다.
 */
export async function fetchStockAnalysis(params: {
  code: string;
  name?: string | null;
  assetClass?: string | null;
  symbol?: string | null;
  exchange?: string | null;
  perspective?: string;
}): Promise<AIStockAnalysis> {
  const res = await api.post<AIStockAnalysis>('/api/ai/stock-analysis', {
    code: params.code,
    name: params.name ?? undefined,
    asset_class: params.assetClass ?? undefined,
    symbol: params.symbol ?? undefined,
    exchange: params.exchange ?? undefined,
    perspective: params.perspective ?? undefined,
  });
  return res.data;
}
