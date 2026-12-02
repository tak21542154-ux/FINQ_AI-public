// Alpha-backend (FastAPI) HTTP API client
// 사용자 인증, 백테스트, AI, Telegram 등 비-증권사 기능
// base URL은 중앙 config(src/lib/config.ts)에서만 관리 — 하드코딩 금지.

import { API_BASE } from '../lib/config'
import { apiErrorText } from '../lib/apiErrorText'
import { markSessionEnd, type SessionEndReason } from '../lib/sessionEndNotice'
import type { ScheduledEntryType } from '../lib/scheduledEntry'
import type { AnalysisSourceMarket } from '../lib/analysisSourceNote'
import type { SniperLastHaltRecord } from '../lib/sniperLastHalt'
import type { SniperStopResultLike } from '../lib/sniperStopResult'
import type { AccountDeleteResponse } from '../lib/accountDeleteNotice'
import { isColdStartRetrySafe } from './coldStartRetrySafe'
import { newIdempotencyKey } from '../lib/idempotencyKey'
import { backendReadyVerdict, type BackendReadyVerdict } from '../lib/backendReadyNote'
import { parseExchangeKeyList, type ExchangeKeyEntry as ExchangeKeyEntryT } from '../lib/exchangeKeyList'
import type { NotificationsResp } from '../lib/notificationsView'
import type { ReadSyncResponse } from '../lib/notificationsRead'
import type { PlansResponse } from '../lib/planCompare'
import type { ScheduledVenueFormChoice } from '../lib/scheduledVenue'
import type { ScheduledTradeBriefLike } from '../lib/scheduledBestWorst'
import {
  MY_COMMUNITY_POSTS_KEY,
  mergeMyPostIdForWrite,
  readMyCommunityPostIdsResult,
  removeMyPostIdForWrite,
} from '../lib/myCommunityPosts'

const BACKEND_BASE = API_BASE

export interface UserOut {
  id: number
  username: string
  email: string
  full_name?: string | null
  is_active: boolean
  is_admin?: boolean
}

export interface TokenResponse {
  access_token: string
  refresh_token: string
  token_type: string
  user_id: number
  username: string
  user?: UserOut | null
}

let cachedToken: string | null = null
let cachedRefresh: string | null = null

/**
 * 토큰 **값**이 바뀔 때마다 뜨는 신호 — 만료된 토큰을 들고 있다가 재로그인하는 경우까지 포함한다.
 *
 * ★왜 `alpha:auth-changed` 로 안 되나★ 그건 익명↔인증 '플립' 때만 뜬다(`wasLoggedIn !== !!token`).
 * 토큰이 만료된 채 남아 있다가 다시 로그인하면 앞뒤가 모두 '인증' 이라 **뜨지 않는다.**
 * 그런데 그때가 바로 호가창이 「다시 로그인하면 호가가 표시됩니다」라고 말해 놓고 5분을 쉬는
 * (`lib/orderbookPollPlan.ts`) 순간이라, 고객이 시킨 대로 해도 화면이 죽은 채 남았다.
 * ★기존 이벤트의 조건은 한 글자도 바꾸지 않는다★ WS(`useBackendWS`)는 토큰이 갱신될 때마다
 * 끊고 다시 붙으면 안 된다 — 그래서 신호를 **하나 더** 쏘고, 필요한 쪽만 이것을 듣는다.
 */
export const AUTH_TOKEN_CHANGED_EVENT = 'alpha:auth-token-changed'

export function setAuthToken(token: string | null) {
  const prev = getAuthToken()
  const wasLoggedIn = !!prev
  cachedToken = token
  if (token) localStorage.setItem('alpha_token', token)
  else localStorage.removeItem('alpha_token')
  // ★새로고침([🔄 새로고침] = `location.reload()`)으로 세션을 잃지 않기 위한 근거
  //   (조각 `lib/sessionRestore`, 2026-11-02 실사용 버그 수정)★ `sessionStorage` 는
  //   같은 렌더러가 살아 있는 동안만 남고 앱을 통째로 껐다 켜면 비어 있다 — 그래서
  //   "자동 로그인" 체크 여부와 무관하게 새로고침 한 번은 로그인 화면으로 돌려보내지
  //   않을 근거가 된다. `useAppStore` 의 부팅 시 초기 화면 판단이 이것을 읽는다.
  if (typeof window !== 'undefined') {
    if (token) window.sessionStorage.setItem('alpha_session_active', '1')
    else window.sessionStorage.removeItem('alpha_session_active')
  }
  if (typeof window !== 'undefined' && prev !== token) {
    window.dispatchEvent(new CustomEvent(AUTH_TOKEN_CHANGED_EVENT))
  }
  // Phase C3 — 로그인 상태(익명↔인증)가 '플립'될 때만 알림.
  // 백엔드 WS(useBackendWS)가 이를 듣고 ?token= 을 갱신해 재연결한다.
  // (access 토큰 단순 갱신 때는 연결 유지 — 백엔드가 토큰 무효여도 익명으로 유지해줌)
  if (typeof window !== 'undefined' && wasLoggedIn !== !!token) {
    window.dispatchEvent(new CustomEvent('alpha:auth-changed'))
  }
}

export function getAuthToken(): string | null {
  if (cachedToken) return cachedToken
  cachedToken = localStorage.getItem('alpha_token')
  return cachedToken
}

export function setRefreshToken(token: string | null) {
  cachedRefresh = token
  if (token) localStorage.setItem('alpha_refresh', token)
  else localStorage.removeItem('alpha_refresh')
}

export function getRefreshToken(): string | null {
  if (cachedRefresh) return cachedRefresh
  cachedRefresh = localStorage.getItem('alpha_refresh')
  return cachedRefresh
}

// 소셜 로그인(카카오/네이버/구글) 성공 시 메인 프로세스(electron)가 OAuth 창에서
// 가로챈 토큰을 그대로 저장. 일반 login() 과 동일하게 이후 요청에 Bearer 로 실린다.
export function applySocialTokens(accessToken: string, refreshToken?: string) {
  setAuthToken(accessToken)
  if (refreshToken) setRefreshToken(refreshToken)
}

/**
 * 로그아웃을 **서버 접속 기록**(「내 기록 › 접속」)에 한 줄 남긴다.
 *
 * ★이 호출이 하는 일은 «기록» 하나뿐이다(§178)★ 토큰·refresh 를 버리는 일은
 * `clearAuth()` 가 이미 하고 있고 여기서는 한 글자도 안 건드린다. 액세스 토큰은
 * JWT 라 서버가 폐기할 자리도 0곳이다 — 그래서 이 줄의 뜻은 「이 기기에서
 * 로그아웃을 눌렀다」이지 「그 토큰이 더는 안 먹는다」가 아니다.
 *
 * ★왜 `apiFetch` 를 안 쓰는가★ 그쪽은 401 을 받으면 재발급을 시도하고 실패하면
 * `clearAuth()` 를 부른다 — 로그아웃 중에 그 기계를 타면 스스로를 다시 부른다.
 * 게다가 이 요청은 실패해도 **고객에게 할 말이 0건**이다. `rawFetch` 는 토큰만
 * 싣고 타임아웃만 거는 얇은 한 벌이라 그 두 가지가 다 없다
 * (`/api/auth/logout` 은 콜드스타트 재전송 허용 목록에도 없다 —
 *  `api/coldStartRetrySafe.ts`. 로그아웃이 「서버 깨우는 중」을 띄우지 않는다).
 *
 * ★절대 던지지 않는다★ 기록이 실패해도 로그아웃은 그대로 끝나야 한다. 서버가 이
 * 길을 모르는 구버전(404)이어도 마찬가지다. 폰의 한 벌과 같은 규칙이다
 * (`alpha-mobile/src/api/client.ts` `recordLogout`).
 *
 * @returns 서버가 줄을 받았는가. 부르는 쪽은 이 값을 기다리지 않아도 된다.
 */
export async function recordLogout(): Promise<boolean> {
  // ★들고 있는 세션이 없으면 남길 주인이 없다★ 서버는 토큰으로만 누구인지 안다.
  if (!getAuthToken()) return false
  try {
    const res = await rawFetch('/api/auth/logout', { method: 'POST' })
    return res.ok
  } catch {
    /* 네트워크가 끊겨도 로그아웃은 끝난다 — 사유를 지어내지 않고 false 만 낸다. */
    return false
  }
}

// 로그아웃 — access/refresh 토큰 폐기.
// UI(App)가 이 이벤트를 듣고 로그인 화면으로 되돌린다.
//
// ★사유를 받는다 (조각 ᵈʳᵛ-f¹ᵃ)★ 부르는 자리가 셋인데(refresh 거절 · [로그아웃] ·
// 회원 탈퇴) 그중 **고객이 시키지 않은 것은 첫째뿐**이다. 로그인 화면이 「왜 여기냐」를
// 말하려면 그 갈래를 알아야 하는데, 종전에는 이벤트가 사유를 한 글자도 안 실었다.
// 기본값이 'expired' 인 이유는 이 함수가 원래 **갱신 실패 전용**이었기 때문이다 —
// 사유를 안 넘기는 새 호출부가 생겨도 종전과 같은 뜻으로 읽힌다.
export function clearAuth(reason: SessionEndReason = 'expired') {
  // ★토큰을 버리기 **전에** 기록한다 (조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ¹)★ 서버는 토큰으로만
  //   누구인지 알아서, 지운 뒤에 부르면 주인 없는 요청이 된다. 기다리지 않는
  //   까닭은 — 기록은 best-effort 인데 기다리면 네트워크가 느린 회에 [로그아웃]
  //   이 멎은 것처럼 보인다(이 함수는 동기라 기다릴 자리도 없다).
  //   ★`void` 로만 두면 안 된다★ 안 잡힌 거부가 되어 시험 하네스에서는 파일
  //   전체가 빨개지고 기기에서는 콘솔에 남의 오류로 뜬다.
  //   ★`'logout'` 만 적는다(§178)★ 나머지 둘은 고객이 [로그아웃] 을 누른 회가
  //   아니다 — `'expired'` 는 서버가 refresh 를 거절한 회고(누른 적이 없다),
  //   `'account_deleted'` 는 계정 자체가 사라진 회다. 「로그아웃」으로 적으면
  //   둘 다 «내가 눌렀다»고 읽힌다.
  if (reason === 'logout') {
    try {
      const p = recordLogout()
      if (p && typeof p.catch === 'function') {
        p.catch(() => { /* 기록 실패가 로그아웃을 막지 않는다 — best-effort */ })
      }
    } catch { /* 부르는 것조차 터져도 로그아웃은 그대로 끝난다 */ }
  }
  setAuthToken(null)
  setRefreshToken(null)
  markSessionEnd(reason)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('alpha:auth-expired'))
  }
}

export function isRefreshRejected(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

// refresh_token 으로 access_token 재발급. 성공 시 저장 후 true.
// 갱신 실패(만료/무효)면 로그아웃하고 false.
let refreshInFlight: Promise<boolean> | null = null
// ★export 한 까닭(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹-⑵¹ⓐ)★ 실시간 연결(`hooks/useBackendWS`)에는
//   상태코드가 없어 `authedFetch` 의 401 갈래를 못 탄다. 백엔드가 핸드셰이크에
//   「토큰을 못 썼다」(`auth: 'token_rejected'`)를 실어 보내면 그 자리에서 같은
//   재발급을 한 번 부른다 — 재발급 판정을 두 벌로 두지 않으려고 이 한 벌을 쓴다.
export async function tryRefreshToken(): Promise<boolean> {
  const refresh = getRefreshToken()
  if (!refresh) return false
  // 동시 401 폭주 시 refresh 요청 1건으로 합침
  if (refreshInFlight) return refreshInFlight
  refreshInFlight = (async () => {
    try {
      const res = await timedFetch(`${BACKEND_BASE}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refresh }),
      })
      if (!res.ok) {
        // ★서버가 refresh 토큰을 «거절» 한 회에만 세션을 닫는다(2026-11-06)★ 배포·재시작 중
        //   nginx 는 몇 초간 502 를 준다. 그 순간 재발급이 겹치면 종전엔 무조건 로그아웃이라
        //   「PC 프로그램은 서버 재시작 중 강제 로그아웃」이 됐다. 폰(`client.ts`)과 같은 규칙 —
        //   4xx 는 거절, 5xx·408·429 는 서버 사정이라 토큰을 지키고 다음 요청에서 다시 해 본다.
        if (isRefreshRejected(res.status)) clearAuth()
        return false
      }
      const data = (await res.json()) as TokenResponse
      setAuthToken(data.access_token)
      if (data.refresh_token) setRefreshToken(data.refresh_token)
      return true
    } catch {
      // 네트워크 오류는 로그아웃하지 않음(오프라인 가능) — 갱신만 실패 처리
      return false
    } finally {
      refreshInFlight = null
    }
  })()
  return refreshInFlight
}

/**
 * 요청 응답 대기 상한(ms).
 *
 * ★2026-08-15 실장애 사후조치 — 화면 전체가 멈추던 원인★
 *   `fetch` 는 기본 타임아웃이 **없다**. 서버가 TCP/TLS 는 받아주면서 응답 본문을
 *   한 바이트도 보내지 않으면(실제로 Render 백엔드가 그 상태였다 — 3분을 기다려도
 *   0바이트) 이 프로미스는 **영원히 끝나지 않는다.**
 *   로그인 직후 TradingScreen 이 마운트되며 여러 초기 로딩이 동시에 나가는데,
 *   그것들이 전부 무한 pending 이 되어 모든 패널이 로딩 상태로 굳었다.
 *   프로세스는 살아있고 CPU 도 0 이라 "앱이 멈췄다" 로만 보였고, 콘솔에는
 *   아무 에러도 남지 않아 원인을 알 수 없었다.
 *   → 상한을 두고 **실패로 끝낸다.** 화면은 에러를 표시할 수 있어야 한다.
 */
export const API_TIMEOUT_MS = 20_000

/**
 * 타임아웃이 걸린 `fetch`.
 *
 * ★이 모듈에는 `rawFetch` 를 거치지 않고 `fetch` 를 직접 부르는 곳이 16군데 있었다.★
 * 그 호출들은 전부 타임아웃이 없어, 서버가 응답을 주지 않으면 프로미스가 영원히
 * 끝나지 않았다(로그인 직후 화면 전체가 멈추던 실제 원인). 한 곳으로 모은다.
 */
/**
 * 콜드스타트 재시도용 긴 타임아웃.
 *
 * 운영 백엔드(Render 무료 플랜)는 무트래픽 15분이면 잠들고, 깨어나는 데 90초 넘게
 * 걸린다(2026-08-23 실측: 잠든 상태 90초 무응답 → 깨어난 뒤 0.3초). 평소 타임아웃이
 * 20초라 **잠들어 있으면 첫 요청은 반드시 실패**하고, 고객은 앱을 켜자마자
 * "서버가 20초 안에 응답하지 않았습니다" 를 본다.
 */
const COLD_START_TIMEOUT_MS = 120_000

// ★재시도해도 되는가는 `api/coldStartRetrySafe.ts` 한 곳에서만 판정한다★
// 여기 있던 `isIdempotent`(메서드만 보는 판정)는 로그인 POST 를 콜드스타트 재시도에서
// 빼 버렸다 — 서버가 잠든 날 고객이 문 앞에서 20초 만에 돌아섰다(조각 ᵈʳᵛ-d²).

/** '서버 깨우는 중' 안내 이벤트 이름 — BackendWakingNotice 가 듣는다. */
export const BACKEND_WAKING_EVENT = 'alpha:backend-waking'

// 화면 여러 곳이 동시에 폴링하므로 콜드스타트 재시도도 동시에 여러 개 뜬다.
// 카운터로 세서, 마지막 하나가 끝날 때만 안내를 내린다(하나 끝났다고 내리면 깜빡인다).
let wakingCount = 0

function notifyWaking(start: boolean): void {
  if (typeof window === 'undefined') return
  wakingCount = Math.max(0, wakingCount + (start ? 1 : -1))
  window.dispatchEvent(
    new CustomEvent(BACKEND_WAKING_EVENT, { detail: { waking: wakingCount > 0 } }),
  )
}

async function fetchWithTimeout(
  url: string, init: RequestInit | undefined, timeoutMs: number,
): Promise<Response> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: ctl.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function timedFetch(url: string, init?: RequestInit): Promise<Response> {
  if (init?.signal) return fetch(url, init)   // 호출부 취소 로직 존중

  try {
    return await fetchWithTimeout(url, init, API_TIMEOUT_MS)
  } catch (e) {
    const timedOut = e instanceof DOMException && e.name === 'AbortError'
    if (!timedOut) throw e

    // ★POST/PUT/DELETE 는 절대 재시도하지 않는다★ 타임아웃은 '서버가 못 받았다'가
    // 아니라 '받았는지 모른다'는 뜻이다. 주문 POST 를 재전송하면 같은 주문이 증권사에
    // 두 번 나갈 수 있다(백엔드가 FillPendingError 로 재전송을 막는 것과 같은 이유).
    if (!isColdStartRetrySafe(url, init)) {
      throw new Error(
        `서버가 ${API_TIMEOUT_MS / 1000}초 안에 응답하지 않았습니다. ` +
        `요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.`,
      )
    }

    // 재전송해도 안전한 요청만 — 서버가 깨어나는 중일 수 있으니 한 번 더, 넉넉히 기다린다.
    //
    // 이 사이 고객은 최대 2분을 기다린다(2026-08-23 실측 콜드스타트 64.6초). 아무 표시가
    // 없으면 "고장났다" 고 판단하고 앱을 닫는다 — 실제로는 정상 동작 중인데도. 그래서
    // 화면에 알릴 수 있게 이벤트를 쏜다. API 계층이 UI 를 직접 import 하지 않도록
    // window 이벤트를 쓴다(alpha:auth-expired 등 기존 관례와 동일).
    notifyWaking(true)
    try {
      return await fetchWithTimeout(url, init, COLD_START_TIMEOUT_MS)
    } catch (e2) {
      if (e2 instanceof DOMException && e2.name === 'AbortError') {
        // ★전체 대기(§178)★ 여기 오는 길은 항상 1차 시도(API_TIMEOUT_MS)가 먼저
        //   실패한 뒤라, 고객이 실제로 기다린 시간은 COLD_START_TIMEOUT_MS 혼자가
        //   아니라 둘의 합이다(모바일 `api/client.ts` 와 같은 계산).
        throw new Error(
          `서버가 응답하지 않습니다(${(API_TIMEOUT_MS + COLD_START_TIMEOUT_MS) / 1000}초 대기). ` +
          `잠시 후 다시 시도해 주세요.`,
        )
      }
      throw e2
    } finally {
      notifyWaking(false)   // 성공이든 실패든 안내를 반드시 내린다
    }
  }
}

async function rawFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  }
  const token = getAuthToken()
  if (token) headers['Authorization'] = `Bearer ${token}`

  // ★타임아웃·콜드스타트 재시도 정책은 timedFetch 한 곳에만 둔다.★
  //   예전에는 여기서 AbortController 를 따로 만들어 signal 을 넘겼는데,
  //   timedFetch 는 `init.signal` 이 있으면 **호출부 취소를 존중해 재시도를 건너뛴다.**
  //   그 결과 일반 API 호출 전부가 콜드스타트 재시도를 못 받았다(내가 만든 버그).
  //   정책이 두 곳에 갈라져 있으면 이런 식으로 조용히 어긋난다.
  return timedFetch(`${BACKEND_BASE}${path}`, { ...init, headers })
}

/**
 * 토큰을 싣고 보내되, **401 이면 한 번만 재발급해 다시 보낸다.**
 *
 * ★왜 내보내는가 — 이 정책이 «두 벌» 이면 한쪽 화면만 조용히 로그아웃된 것처럼 군다★
 * `fetchStockOrderbookResult`(:2217) 의 주석이 이미 그 말을 적어 두었는데, 정작
 * `components/condition/conditionApi.ts` 의 `condFetch` 는 토큰만 직접 붙이고
 * **이 401 갈래가 통째로 없었다**(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵃ 가 소스로 셌다). 액세스 토큰은
 * 60분짜리라(`config.py:62`) 앱을 한 시간 넘게 켜 둔 고객이 조건검색을 누르면 그
 * 화면만 「Not authenticated」로 멎었다 — 옆 패널은 조용히 갱신하고 멀쩡히 돌았는데도.
 * 그래서 규칙을 이 한 곳에 두고 부르는 쪽이 가져다 쓴다.
 *
 * ★응답을 그대로 돌려준다★ 실패 문구를 짓는 방식이 자리마다 다르다(`apiFetch` 는
 * `<경로> → <코드>: <본문>`, `condFetch` 는 `<코드>: <본문>`). 그 꼴을 여기서 통일하면
 * 표시 직전에 사유를 뽑는 `lib/apiErrorText` 의 계약이 조용히 바뀐다.
 */
export async function authedFetch(path: string, init?: RequestInit): Promise<Response> {
  const res = await rawFetch(path, init)
  // 401 → refresh 로 access 재발급 후 원요청 1회 재시도. 갱신 실패면 받은 응답 그대로.
  // (갱신이 서버에 거절당한 회는 `tryRefreshToken` 안에서 `clearAuth()` 가 이미 세션을
  //  닫고 로그인 화면으로 돌려보낸다 — 이 자리가 따로 할 일이 없다.)
  if (res.status !== 401 || !getRefreshToken()) return res
  const refreshed = await tryRefreshToken()
  return refreshed ? rawFetch(path, init) : res
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await authedFetch(path, init)

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`${path} → ${res.status}: ${text || res.statusText}`)
  }
  return res.json()
}

export async function login(username: string, password: string) {
  const data = await apiFetch<TokenResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
  setAuthToken(data.access_token)
  if (data.refresh_token) setRefreshToken(data.refresh_token)
  return data
}

export async function register(username: string, email: string, password: string, full_name?: string) {
  const data = await apiFetch<TokenResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, email, password, full_name }),
  })
  setAuthToken(data.access_token)
  if (data.refresh_token) setRefreshToken(data.refresh_token)
  return data
}

// ── 환경설정 동기화(PC·폰 공통값) ────────────────────────────────────────
// `app/api/routes/settings.py`(`UserSettings` 테이블) 를 그대로 쓴다 —
// 새 엔드포인트를 만들지 않았다. 번역은 `lib/settingsSync.ts` 가 한다.

/** 사용자 환경설정 전체 조회. 미인증/네트워크 오류면 `null`(지어내지 않는다 — §178). */
export async function getUserSettings(): Promise<Record<string, unknown> | null> {
  if (!getAuthToken()) return null
  try {
    return await apiFetch<Record<string, unknown>>('/api/settings', { method: 'GET' })
  } catch {
    return null
  }
}

/** 환경설정 일부만 서버에 반영(PATCH — 보낸 칸만 바뀌고 나머지는 그대로). */
export async function patchUserSettings(partial: Record<string, unknown>): Promise<boolean> {
  if (!getAuthToken()) return false
  try {
    await apiFetch('/api/settings', { method: 'PATCH', body: JSON.stringify(partial) })
    return true
  } catch {
    return false
  }
}

// ── 7일 무료체험 가입 ─────────────────────────────────────────────
// 가입 정보는 백엔드가 CRM으로 어드민에 연동한다 — 프론트는 호출만.
// 성공 시 login 과 동일하게 access/refresh 토큰을 저장하고 TokenResponse 반환.
export interface TrialSignupPayload {
  full_name: string
  phone: string
  username: string
  password: string
  email?: string
  consent: boolean
}

export async function trialSignup(payload: TrialSignupPayload) {
  // ★«이 가입 시도» 를 가리키는 키를 싣는다(조각 ᵍᵃᵗᵉ-ˢᵍⁱᵈ)★
  //   서버가 잠들어 있으면 `timedFetch` 가 이 POST 를 한 번 더 보낸다
  //   (`coldStartRetrySafe` 허용목록). 키가 없으면 1차가 계정을 만든 뒤 답만 못 준
  //   회에 2차가 「이미 사용 중인 아이디입니다」로 거절돼, 계정은 생겼는데 고객은
  //   가입 실패로 읽는다. 백엔드는 같은 키로 두 번 들어오면 1차의 토큰을 그대로
  //   돌려준다(`app/services/signup_idempotency.py`). 폰은 이미 이 칸을 채운다.
  //   ★키는 «시도 1건»에 하나다★ 재전송은 이 몸통을 그대로 다시 보내므로 여기서
  //   한 번 만들면 두 번의 요청이 같은 키를 쓴다. 고객이 실패를 보고 다시 누르면
  //   그때는 새 키가 나가 평소 경로를 탄다.
  const idempotency_key = newIdempotencyKey()
  // 400 응답의 { detail } 메시지를 그대로 사용자에게 노출하기 위해
  // apiFetch 대신 직접 fetch 하여 detail 을 파싱한다.
  const res = await timedFetch(`${BACKEND_BASE}/api/auth/trial-signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, idempotency_key }),
  })
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      detail = typeof body?.detail === 'string' ? body.detail : ''
    } catch {
      // JSON 파싱 실패 시 상태 텍스트로 폴백
    }
    throw new Error(detail || `가입 실패 (${res.status})`)
  }
  const data = (await res.json()) as TokenResponse
  setAuthToken(data.access_token)
  if (data.refresh_token) setRefreshToken(data.refresh_token)
  return data
}

// #3 휴대폰 본인인증 — 인증번호 발송 / 확인 (가입 전, 토큰 불필요).
async function _postDetail(path: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await timedFetch(`${BACKEND_BASE}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  if (!res.ok) {
    let detail = ''
    try { const b = await res.json(); detail = typeof b?.detail === 'string' ? b.detail : '' } catch { /* noop */ }
    throw new Error(detail || `요청 실패 (${res.status})`)
  }
  try { return await res.json() } catch { return {} }
}
export async function requestPhoneVerify(phone: string) {
  return _postDetail('/api/auth/phone-verify/request', { phone })
}
export async function confirmPhoneVerify(phone: string, code: string) {
  return _postDetail('/api/auth/phone-verify/confirm', { phone, code })
}

// ── 비밀번호 재설정 (이메일 코드 방식) ───────────────────────────────
// 흐름: ①이메일 입력 → reset-request(존재여부 노출 안 함, 항상 동일 응답)
//        → 이메일로 코드 발송(SENDGRID 없으면 mock)
//       ②코드 + 새 비밀번호 → reset-confirm → 성공 시 로그인 복귀.
// 보안: 코드는 백엔드가 해시로 저장·만료·시도제한. 프론트는 호출/표시만.
// 응답 형태(방어적): reset-request → { ok, message }, reset-confirm → { ok } 또는 오류.
export interface PasswordResetRequestResp {
  ok: boolean
  message?: string
}

export interface PasswordResetConfirmResp {
  ok: boolean
  message?: string
  /**
   * true = 서버가 2xx 를 줬지만 본문을 읽지 못해 **정말 바뀌었는지 모른다**.
   * 화면은 이것을 성공으로도 실패로도 말하면 안 된다(§178).
   * 판정은 `lib/passwordChangeState.ts` 한 벌이 한다.
   */
  unconfirmed?: boolean
}

// 이메일 존재여부를 노출하지 않으려 성공/실패 모두 200 + {ok:true} 를 가정하되,
// detail 오류(잘못된 요청 등)는 파싱해 그대로 노출. 네트워크 오류는 throw.
export async function requestPasswordReset(email: string): Promise<PasswordResetRequestResp> {
  const res = await timedFetch(`${BACKEND_BASE}/api/auth/password/reset-request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  })
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      detail = typeof body?.detail === 'string' ? body.detail : ''
    } catch {
      // JSON 파싱 실패 시 상태 텍스트로 폴백
    }
    throw new Error(detail || `요청 실패 (${res.status})`)
  }
  // 응답 형태가 확정 전이므로 방어적으로 파싱 — 바디 없거나 형식 달라도 ok 취급.
  try {
    const body = await res.json()
    return {
      ok: body?.ok !== false,
      message: typeof body?.message === 'string' ? body.message : undefined,
    }
  } catch {
    return { ok: true }
  }
}

// 코드 + 새 비밀번호로 확정. 성공 시 { ok:true }. 코드 불일치/만료/시도초과는 detail 노출.
export async function confirmPasswordReset(
  email: string,
  code: string,
  newPassword: string,
): Promise<PasswordResetConfirmResp> {
  const res = await timedFetch(`${BACKEND_BASE}/api/auth/password/reset-confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code, new_password: newPassword }),
  })
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      detail = typeof body?.detail === 'string' ? body.detail : ''
    } catch {
      // 무시 — 상태 텍스트로 폴백
    }
    throw new Error(detail || `재설정 실패 (${res.status})`)
  }
  // 바디 파싱은 실패해도(204/비JSON) 2xx 이므로 성공 취급 — 파싱 단계에서만 catch.
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    return { ok: true }
  }
  // 성공 위장 금지: 바디의 ok 가 명시적으로 false 면 실패로 처리.
  const b = body as { ok?: boolean; message?: string } | null
  if (b?.ok === false) {
    throw new Error(typeof b?.message === 'string' ? b.message : '재설정에 실패했습니다.')
  }
  return {
    ok: true,
    message: typeof b?.message === 'string' ? b.message : undefined,
  }
}

// 휴대폰 본인확인 재설정 — 아이디 + 가입 시 휴대폰 번호 대조 후 즉시 새 비번 설정.
// 무료체험 가입은 이메일이 선택 항목이라 이메일 코드 방식이 안 되는 회원용(기본 방식).
export async function resetPasswordByPhone(
  username: string,
  phone: string,
  newPassword: string,
): Promise<PasswordResetConfirmResp> {
  const res = await timedFetch(`${BACKEND_BASE}/api/auth/password/reset-by-phone`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, phone, new_password: newPassword }),
  })
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      detail = typeof body?.detail === 'string' ? body.detail : ''
    } catch {
      // 무시 — 상태 텍스트로 폴백
    }
    throw new Error(detail || `재설정 실패 (${res.status})`)
  }
  try {
    const body = await res.json()
    return { ok: body?.ok !== false, message: typeof body?.message === 'string' ? body.message : undefined }
  } catch {
    return { ok: true }
  }
}

// 비밀번호 변경(로그인 사용자) — 현재 비밀번호 확인 후 변경. JWT 자동 첨부.
// apiFetch 대신 rawFetch 로 직접 호출 — 오류 detail 을 사용자 문구로 파싱하기 위함.
export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<PasswordResetConfirmResp> {
  const init: RequestInit = {
    method: 'POST',
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  }
  let res = await rawFetch('/api/auth/password/change', init)
  // 401 → refresh 후 1회 재시도 (apiFetch 와 동일 패턴)
  if (res.status === 401 && getRefreshToken()) {
    const refreshed = await tryRefreshToken()
    if (refreshed) res = await rawFetch('/api/auth/password/change', init)
  }
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      detail = typeof body?.detail === 'string' ? body.detail : ''
    } catch {
      // 무시 — 상태 텍스트로 폴백
    }
    throw new Error(detail || `변경 실패 (${res.status})`)
  }
  try {
    const body = await res.json()
    // 비번 변경 시 백엔드가 token_version 을 올려 기존 토큰을 폐기하고,
    // 현재 세션용 새 토큰쌍을 반환한다 → 저장해 로그아웃 없이 유지.
    if (body?.access_token) {
      setAuthToken(body.access_token)
      if (body?.refresh_token) setRefreshToken(body.refresh_token)
    }
    return { ok: body?.ok !== false, message: typeof body?.message === 'string' ? body.message : undefined }
  } catch {
    // ★성공 위장 금지 — 아래 `deleteMyAccount` 와 같은 규칙★
    // 2xx 는 받았지만 본문을 못 읽었다. 그런데 이 라우트의 본문에는 **새 토큰쌍**이
    // 들어 있고, 백엔드는 이미 `token_version` 을 올려 기존 토큰을 폐기했다.
    // 즉 여기에 닿았다는 것은 (a) 바뀌었는지 모르고 (b) 손에 든 토큰은 죽었을 수
    // 있다는 뜻이다. '변경되었습니다' 라고 말하면 고객은 다음 요청에서 영문 모르고
    // 튕긴다 — 모른다고 말한다.
    return { ok: false, unconfirmed: true }
  }
}

export async function checkBackendHealth() {
  try {
    const res = await timedFetch(`${BACKEND_BASE}/api/health`, { cache: 'no-store' })
    return res.ok
  } catch {
    return false
  }
}

/**
 * 서버가 **지금** 로그인을 처리할 수 있는가 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁵).
 *
 * ★위 `checkBackendHealth()` 로는 못 잰다★ 그것이 부르는 `GET /api/health` 는
 * `health_simple()` 이라 **DB 를 한 번도 안 찌르고 늘 `{"status":"ok"}`** 를 낸다
 * (`alpha-backend/app/api/routes/health.py:15`). 그래서 운영 DB 가 죽어 있던
 * 2026-09-22~24 내내 로그인 화면은 `backendOnline === true` 였고 아무 말도 못 했다.
 *
 * ★`/api/health/ready` 는 부를 때마다 실제로 잰다★ `engine.connect()` + `SELECT 1`
 * 을 돌리고 실패하면 `503` + `checks.database = "fail: <예외종류>"` 다(`health.py:33`).
 * 루트 `/health` 의 `db` 칸은 **기동 때 한 번** 정해진 값이라 쓰지 않는다
 * (`backendReadyNote.ts` 머리말에 근거를 적어 두었다).
 *
 * ★이 함수는 «닿았는가» 를 말하지 않는다★ 닿지 못한 회는 `unknown` 이고, 그 말은
 * 종전 `checkBackendHealth()` 갈래가 이미 한다 — 판정을 두 벌로 두지 않는다.
 * ★`checkBackendHealth()` 의 뜻은 한 글자도 안 바꿨다★ `Step2Broker` 가 그 값으로
 * 「백엔드 길로 갈지 오프라인 fallback 으로 갈지」를 가르는데, 거기서 `false` 는
 * 키 불요 방식을 **무검증 성공**으로 적는 길이다(`lib/brokerTestOutcome` 머리말).
 * DB 상태를 그 값에 섞으면 DB 가 죽은 날 「연결 성공」이라는 거짓이 난다.
 */
export async function checkBackendReady(): Promise<BackendReadyVerdict> {
  try {
    const res = await timedFetch(`${BACKEND_BASE}/api/health/ready`, { cache: 'no-store' })
    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      /* 본문을 못 읽었다 — 아래 판정이 `unknown` 으로 끝낸다. 지어내지 않는다. */
    }
    return backendReadyVerdict(res.status, body)
  } catch {
    // 닿지도 못했다. 그 말은 이 자리의 것이 아니다.
    return 'unknown'
  }
}

// ── Telegram 설정 ──────────────────────────────────────────────
export interface TelegramSettings {
  telegram_chat_id?: string
  telegram_alerts_enabled: boolean
}

export async function getTelegramSettings() {
  return apiFetch<TelegramSettings>('/api/user/telegram')
}

export async function updateTelegramSettings(settings: TelegramSettings) {
  return apiFetch<TelegramSettings>('/api/user/telegram', {
    method: 'PUT',
    body: JSON.stringify(settings),
  })
}

export async function sendTelegramTest() {
  return apiFetch<{ ok: boolean; message?: string }>('/api/user/telegram/test', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

// ── 텔레그램 계정 연동 (봇 인증 코드) ────────────────────────────────
// 흐름: 본인 로그인 상태에서 1회성 코드 발급 → 봇에게 코드(또는 '/link 코드') 전송
//   → 봇이 그 chat_id 를 본인 계정에 연결. chat_id 직접 설정 금지(하이재킹 방지).
// 응답 필드는 백엔드 LinkCodeResponse/LinkStatusResponse 와 1:1 (임의 추가 금지).
export interface TelegramLinkCode {
  code: string            // 봇에게 보낼 6자리 코드
  ttl_sec: number         // 코드 유효시간(초)
  bot_username?: string | null  // 코드를 보낼 봇 사용자명(@ 제외) — 없으면 null
  instructions: string    // 백엔드가 만든 안내 문구
}

export interface TelegramLinkStatus {
  linked: boolean
  telegram_chat_id?: string | null  // 연결 시에만
}

// 인증 필요. 중앙 인증 헤더(apiFetch → getAuthToken) 재사용.
export async function requestTelegramLinkCode() {
  return apiFetch<TelegramLinkCode>('/api/user/telegram/link-code', {
    method: 'POST',
  })
}

// 인증 필요. 연동 상태 폴링용.
export async function fetchTelegramLinkStatus() {
  return apiFetch<TelegramLinkStatus>('/api/user/telegram/link-status')
}

export interface TradeNotifyPayload {
  side: '매수' | '매도' | 'buy' | 'sell'
  stock_code: string
  stock_name?: string
  qty: number
  price: number
  profit?: number
  profit_rate?: number
}

// 시스템 트레이딩이 주문 발사 직후 호출 — 본인 텔레그램으로 체결 알림
// 인증 안 되어있거나 chat_id 미등록이면 silent skip
export async function notifyTrade(payload: TradeNotifyPayload): Promise<boolean> {
  if (!getAuthToken()) return false
  try {
    const r = await apiFetch<{ ok: boolean }>('/api/user/telegram/notify-trade', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    return r.ok
  } catch {
    return false
  }
}

// ── 본인 라이센스 정보 ─────────────────────────────────────────────
export interface MyLicenseInfo {
  ok: boolean
  // ★null 이 실제로 온다★ 활성 라이센스 행이 없으면 백엔드(`account.py:236`)가
  //   has_license:false · status:'no_license' · end_date:null · days_left:null 을 준다.
  //   종전 타입은 `days_left?: number` 라 화면이 그 null 을 `?? 999` 로 덮고
  //   「D-999 만료」를 초록으로 띄웠다(§178). 규칙은 `lib/licenseBadge.ts`.
  has_license?: boolean
  license_key?: string | null
  license_type?: string | null
  license_label?: string | null
  start_date?: string | null
  end_date?: string | null
  status?: string
  days_left?: number | null
  // ★만료 안내 «메일» 이 이 회원에게 닿는가 (2026-10-03 · ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ)★
  //   `false` = 가입 경로가 지어 넣은 자리채움 주소(`.local`)라 메일은 **0통**이다
  //   (`routes/account.py:318` · `services/placeholder_email`). 서버는 이 칸을 2026-10-03
  //   부터 싣고 있었는데 PC 는 타입에 칸이 없어 **읽을 수조차 없었다** — 돈을 낸 회원
  //   (`@payment.alpha.local`)이 갱신 안내 메일을 못 받는 사실을 들을 자리가 0곳이었다.
  //   규칙은 `lib/licenseMailUnreachable.ts`, 그리는 곳은 `MyLicenseModal.tsx`.
  expiry_mail_reachable?: boolean
  // ★서버는 한도·사용량까지 같이 준다★ (`account.py` — v17). 종전 타입에 이 두 칸이
  //   없어 PC 는 읽을 수조차 없었다(폰에는 보는 화면이 있다). 규칙은
  //   `lib/myLicenseView.ts`, 화면은 `components/modals/MyLicenseModal.tsx`.
  //   `null` 한도 = 무제한(서버가 그렇게 **말한** 것) · 칸 자체가 없으면 모른다.
  limits?: MyLicenseLimits | null
  usage?: MyLicenseUsage | null
}

export interface MyLicenseLimits {
  max_instances?: number | null
  asset_classes?: string[] | null
  mock_only?: boolean | null
  ai_monthly_limit?: number | null
  backtest_monthly_limit?: number | null
  // ★주문 금액 한도 (2026-10-01)★ 종전 이 응답에는 주문 한도가 **한 칸도** 없어서
  //   고객이 종목당 50만원에 막히는 수를 미리 볼 자리가 0곳이었다. 규칙은
  //   `lib/myLicenseView.ts` 의 `licenseOrderLimitRows`.
  order_limits?: MyLicenseOrderLimits | null
}

export interface MyLicenseOrderLimits {
  per_stock?: number | null
  daily?: number | null
  /**
   * ★오늘 이미 매수에 쓴 금액(원) — 2026-10-09 에 생긴 칸★
   * 엔진이 일일 한도를 막을 때 세는 `used` 와 **같은 함수**에서 온다
   * (`services/daily_buy_usage.daily_buy_used_krw`).
   * ★`null` 은 «못 쟀다» 다 — 0 과 다르다★(0 은 「오늘 0원 썼다」는 사실이다).
   */
  used_today?: number | null
  max_stocks?: number | null
  daily_loss?: number | null
  /** 문자열이면 «그 등급이 한도표에 없어 체험판 한도가 걸려 있다». 아니면 `null`. */
  unknown_grade?: string | null
  unknown_grade_note?: string | null
}

export interface MyLicenseUsage {
  instances_used?: number | null
  ai_used_30d?: number | null
  backtest_used_30d?: number | null
}

// 실제 라이센스만 반환 — 백엔드 미연결/미인증 시 가짜 PRO 라이센스로 덮지 않는다.
// null 이면 TitleBar 가 라이센스 배지를 표시하지 않음 (조용한 위조 제거).
/**
 * ★사유를 삼키지 않는다 (2026-09-23, 조각 `ᵈʳᵛ-h⁴ᵐ¹ᶜ`)★
 *
 * 종전에는 `catch { return null }` 로 예외를 **인자로 받지도 않고** 버렸다. 그래서
 * 「🔑 내 라이선스」 창(`components/modals/MyLicenseModal.tsx`)은 무슨 일이 있어도
 * 「라이선스 정보를 불러오지 못했습니다. **잠시 후 다시 열어 주세요.**」 한 줄만 띄웠다 —
 * 세션이 만료된 날에도 그 말이라, 고객은 창을 닫았다 열기만 반복했다(그 길로는 풀리지
 * 않는다). 이 라우트는 로그인이 필요하다(`app/api/routes/account.py` —
 * `Depends(get_current_user)`)므로 여기서 사라지던 것은 ⑴ 401 의 한국어
 * ⑵ 토큰이 없을 때의 403 `Not authenticated` ⑶ 서버에 닿지 못한 회 — 셋 다 할 일이 다르다.
 *
 * ★`null` 계약은 그대로다★ 토큰이 없는 회는 종전처럼 `null` 이고, 2xx 로 빈 본문을
 * 받은 회도 그렇다. 바뀐 것은 **던져진 사유를 부르는 쪽까지 올려 보낸다**는 것뿐이라,
 * 부르는 두 자리는 각자 그 사유로 무엇을 할지 정한다(`TitleBar` 는 배지를 건드리지
 * 않고, 창은 그 말을 싣는다).
 */
export async function fetchMyLicense(): Promise<MyLicenseInfo | null> {
  if (!getAuthToken()) return null
  return await apiFetch<MyLicenseInfo>('/api/account/license')
}

// #27 마이페이지 — 내 정보 / 이메일 변경
export interface MyInfo {
  username: string
  email: string
  full_name: string
  is_admin: boolean
  email_verified: boolean
}
// ★실패를 삼키면 화면이 '값이 없다' 와 '못 물어봤다' 를 다시 가를 수 없다★
// 종전에는 세 경우(토큰 없음·조회 실패·정상) 중 앞 둘을 모두 `null` 로 내서,
// 마이페이지가 조회 실패를 「아이디 `-` · 이름 `-` · 이메일 빈칸」으로
// 계정 사실처럼 찍었다(§178). 호출자는 `MyPageModal` 하나라 갈래를 늘려도 번지지 않는다.
export type MyInfoResult =
  | { status: 'ok'; info: MyInfo }
  | { status: 'unauthed' }
  | { status: 'error' }

export async function fetchMyInfo(): Promise<MyInfoResult> {
  if (!getAuthToken()) return { status: 'unauthed' }
  try {
    return { status: 'ok', info: await apiFetch<MyInfo>('/api/auth/me') }
  } catch (e) {
    // 401 은 `apiFetch` 가 refresh 재시도까지 하고도 안 된 것이다(`:238~244`)
    // — 세션이 끝난 것이라 고객이 할 일이 '잠시 후 다시' 가 아니라 '다시 로그인' 이다.
    return /→ 401/.test(e instanceof Error ? e.message : String(e))
      ? { status: 'unauthed' }
      : { status: 'error' }
  }
}
export async function changeMyEmail(newEmail: string) {
  return apiFetch<{ ok: boolean; email: string }>('/api/auth/me/email', {
    method: 'PATCH',
    body: JSON.stringify({ new_email: newEmail }),
  })
}

// ── 일일 리포트 수동 트리거 ───────────────────────────────────────
export async function triggerDailyReport() {
  if (!getAuthToken()) return { ok: false, error: '로그인이 필요합니다' }
  try {
    return await apiFetch<{ ok: boolean; report?: unknown; error?: string }>(
      '/api/user/daily-report/trigger',
      { method: 'POST' }
    )
  } catch (e) {
    return { ok: false, error: (e instanceof Error) ? e.message : String(e) }
  }
}

// ── 증권사 검증 ───────────────────────────────────────────────
/**
 * `message` 가 **서버가 한 말인가**, 이 함수가 지어낸 말인가.
 *
 * ★섞여 있으면 화면이 쓸 수 없다(§178)★ `/api/broker/test` 는 고객이 그대로 읽을
 * 수 있는 사유를 돌려준다(`broker_auth.py:113~` — 「App Secret 이 필요합니다」·
 * 「bridge 미가동: 알파시스템 EXE 를 실행해주세요」·「OCX 미연결 — ASTx 로그인 필요」).
 * 그런데 이 함수가 만드는 두 문장(「백엔드 응답 오류 (500)」·「백엔드 미연결: Failed to
 * fetch」)은 서버가 한 말이 아니고 고객이 읽을 말도 아니다. 같은 `message` 칸에 있으면
 * 화면은 둘을 가를 수 없어 영어 런타임 오류를 그대로 싣는다 — 그래서 출처를 같이 적는다.
 */
export type BrokerTestSource = 'server' | 'http_error' | 'unreachable'

/**
 * 서버가 **무엇을 확인했는지** (`/api/broker/test` 의 `verified`, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ).
 *
 * · `account` — 실계좌(또는 그 연결)를 실제로 확인했다(키움 bridge `connected`).
 * · `format`  — 입력 «형식»만 봤다(`len(api_key) >= 16` 과 빈 칸 여부, 그것이 전부다).
 * · `none`    — 아무것도 확인하지 못했다.
 *
 * ★없을 수도 있다 — 그때는 «모른다»★ 배포된 백엔드가 이 칸을 아직 안 보내면
 * `undefined` 다. 그 경우를 `account` 로 취급하면 **종전의 거짓말이 그대로 남는다**.
 */
export type BrokerTestVerified = 'account' | 'format' | 'none'

export interface BrokerTestResult {
  ok: boolean
  broker?: string
  account?: string
  message: string
  source: BrokerTestSource
  /** 서버가 답했고(`source === 'server'`) 그 칸을 보냈을 때만 채워진다. */
  verified?: BrokerTestVerified
}

/**
 * 서버가 「로그인 전에는 형식까지만 봤다」고 답할 때의 **그 문장 그대로**
 * (`alpha-backend/app/api/routes/broker_auth.py` 의 `LOGIN_REQUIRED_FOR_PROBE_MESSAGE`).
 *
 * ★왜 문장으로 가르는가★ 그 회의 응답은 `ok:true · verified:'format'` 인데,
 * **같은 두 값을 내는 갈래가 둘 더 있다**(「거래소에 닿지 못해 …」·「키 형식 OK …」).
 * 서버는 그 셋을 가를 다른 칸을 안 보낸다 — 지금 있는 자는 이 한 문장뿐이다.
 * ★새 어휘를 0줄 지었다★ 서버가 적어 보내는 그대로를 옮겼다.
 * ★어긋나면 «안 하는» 쪽으로 떨어진다★ 서버 문구가 바뀌면 아래 재발급이 안 돌 뿐
 * 종전 동작 그대로다 — 거짓으로 「확인했다」가 되지는 않는다.
 */
export const LOGIN_REQUIRED_FOR_PROBE_MESSAGE =
  '로그인 전에는 입력 «형식»까지만 확인합니다 — 거래소에 이 키로 잔고를 물어보는 ' +
  '조회는 로그인한 뒤에만 나갑니다. 키가 틀렸다는 뜻은 아닙니다.'

/** 키 검증 요청을 **한 번** 보낸다. 실을 토큰은 부르는 쪽이 정한다(재발급 뒤 다시 보내야 해서). */
async function sendBrokerTest(
  args: { broker_code: string; api_key?: string; api_secret?: string },
  token: string | null,
): Promise<BrokerTestResult> {
  try {
    // ★로그인해 있으면 토큰을 같이 보낸다 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᶜ)★
    //   이 호출은 `rawFetch` 를 쓰지 않는다(사유 문구를 직접 빚어야 해서) — 그래서
    //   토큰도 여기서 직접 붙여야 한다. 서버는 **거래소로 나가는 갈래에서만**
    //   로그인을 보고, 없으면 거절 대신 「형식까지만」이라고 답한다. 토큰을 안 보내면
    //   로그인한 고객도 그 «형식까지만» 갈래로 떨어져, 거래소에 물어볼 수 있는데도
    //   물어보지 않게 된다.
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) headers['Authorization'] = `Bearer ${token}`
    const r = await timedFetch(`${BACKEND_BASE}/api/broker/test`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args),
    })
    if (!r.ok) {
      return { ok: false, message: `백엔드 응답 오류 (${r.status})`, source: 'http_error' }
    }
    // 본문이 JSON 이 아니면 「닿았는데 알아볼 수 없는 답」이다 — 닿지 못한 것으로 적지 않는다.
    let body: { ok?: unknown; broker?: unknown; account?: unknown; message?: unknown; verified?: unknown }
    try {
      body = await r.json()
    } catch {
      return { ok: false, message: `백엔드 응답 오류 (${r.status})`, source: 'http_error' }
    }
    // 아는 세 값만 통과시킨다 — 모르는 글자를 그대로 실어 화면이 「확인했다」로
    // 읽게 하지 않는다(§178).
    const v = body?.verified
    const verified: BrokerTestVerified | undefined =
      (v === 'account' || v === 'format' || v === 'none') ? v : undefined
    return {
      ok: body?.ok === true,
      broker: typeof body?.broker === 'string' ? body.broker : undefined,
      account: typeof body?.account === 'string' ? body.account : undefined,
      message: typeof body?.message === 'string' ? body.message : '',
      source: 'server',
      verified,
    }
  } catch (e) {
    const msg = (e instanceof Error) ? e.message : String(e)
    return { ok: false, message: `백엔드 미연결: ${msg}`, source: 'unreachable' }
  }
}

/**
 * 증권사/거래소 키 검증 — 서버가 **우리 토큰을 «없는 것» 으로 보고 답한 회**에는
 * 한 번만 재발급해 다시 보낸다.
 *
 * ★근거(2026-09-24 · 소스로 셌다 · 추측 0건)★ `/api/broker/test` 는 선택적 인증
 * (`alpha-backend/app/api/deps.py` 의 `get_current_user_optional`)이라 **만료된 토큰에도
 * 401 을 안 낸다** — 서명이 안 맞거나 `tv`(토큰 버전)가 어긋나면 조용히 `None` 을
 * 돌려주고, 라우트는 그것을 「로그인 전」으로 읽어 «형식까지만» 으로 답한다.
 * 그래서 세션이 만료된 고객은 [연결 확인] 을 눌러도 **오류가 한 글자도 안 뜬 채**
 * 「로그인 전에는 …」을 읽는다 — 자기는 로그인해 있는데. 그리고 그 회에 **거래소에는
 * 아무것도 안 물어봤다**(`verified:'format'`).
 * ★이 모듈이 401 에 이미 두는 수와 같다★ `authedFetch` 의 「재발급 한 번, 재시도 한 번」
 * 그대로다 — 판정을 새로 짓지 않았다.
 * ★안 하는 회를 갈랐다★ 토큰을 안 실은 회(정말 로그인 전이다 — 서버 말이 맞다)·
 * 서버가 아닌 갈래(`http_error`·`unreachable`)·refresh 가 없는 회에는 한 글자도 안 바꾼다.
 * 재발급이 서버에 거절당하면 `tryRefreshToken` 안에서 `clearAuth()` 가 이미 세션을
 * 끝내므로, 그때는 **첫 응답을 그대로** 돌려준다 — 그 회에는 그 말이 참이다.
 */
export async function testBroker(
  args: { broker_code: string; api_key?: string; api_secret?: string },
): Promise<BrokerTestResult> {
  const token = getAuthToken()
  const first = await sendBrokerTest(args, token)
  if (!token) return first
  if (first.source !== 'server') return first
  if (first.message !== LOGIN_REQUIRED_FOR_PROBE_MESSAGE) return first
  if (!getRefreshToken()) return first
  if (!(await tryRefreshToken())) return first
  return sendBrokerTest(args, getAuthToken())
}

// ── 코인 시세 ─────────────────────────────────────────────────
export interface CoinTicker {
  symbol: string
  name: string
  price: number
  change24h: number
  volume24h: number
}

// ★실패 사유를 버리지 않는다★ 예전에는 네트워크 끊김·HTTP 오류·거래소 실패를
// 전부 `[]` 한 가지로 삼켜, 화면(`CoinTicker.tsx`)은 바를 통째로 지우는 것
// 외에 할 수 있는 것이 없었다. 그러면 고객은 **바가 원래 없는 것인지 시세를 못
// 받은 것인지 구별할 수 없다.** 코인 호가(`fetchCryptoOrderbookResult`)가 이미 같은 일을
// 해 둔 한 벌이 있어 그것을 그대로 따른다.
// ★`200 []` 도 실패다★ 백엔드는 업비트 공개 API 가 실패하면 — 가짜 시세 금지
// 원칙대로 — **빈 리스트를 200 으로** 돌려준다(`crypto.py:337`). 즉 빈 배열은
// '코인이 없다' 가 아니라 '시세를 못 받았다' 다 — 그렇게 읽는다.
export type CoinTickersFailure =
  | { ok: false; reason: 'not_deployed' }
  | { ok: false; reason: 'unreachable' }
  | { ok: false; reason: 'server_error'; status: number }
  | { ok: false; reason: 'no_source' }

export type CoinTickersResult =
  | { ok: true; tickers: CoinTicker[] }
  | CoinTickersFailure

// ★어느 거래소의 시세인지 말한다★ 예전에는 이 목록이 **언제나 업비트**였다.
// 빗썸·코인원 계좌로 접속한 고객은 같은 화면에서 위쪽 시세바(업비트)와 아래쪽
// 호가창(자기 거래소)이 서로 다른 거래소를 말하는 것을 보고 있었다 — 호가는
// 이미 `exchange` 를 넘기고 있었다(`coinmarket.ts fetchCryptoOrderbookResult`).
// 안 넘기면 서버 기본값(`upbit`)이라 종전 동작 그대로다.
export async function fetchCoinTickersResult(exchange?: string): Promise<CoinTickersResult> {
  const ex = (exchange || '').trim().toLowerCase()
  const qs = ex && ex !== 'upbit' ? `?exchange=${encodeURIComponent(ex)}` : ''
  let r: Response
  try {
    r = await timedFetch(`${BACKEND_BASE}/api/crypto/tickers${qs}`, { cache: 'no-store' })
  } catch {
    return { ok: false, reason: 'unreachable' }
  }
  // 서버가 이 경로를 아직 모른다 — 기다려도 풀리지 않는다(서버 배포가 답이다).
  // 코인 호가(`fetchCryptoOrderbookResult`)가 404 를 다루는 방식과 같은 판단이다.
  if (r.status === 404) return { ok: false, reason: 'not_deployed' }
  if (!r.ok) return { ok: false, reason: 'server_error', status: r.status }
  let tickers: CoinTicker[]
  try {
    tickers = await r.json() as CoinTicker[]
  } catch {
    return { ok: false, reason: 'server_error', status: r.status }
  }
  if (!Array.isArray(tickers) || tickers.length === 0) {
    return { ok: false, reason: 'no_source' }
  }
  return { ok: true, tickers }
}

// 사유가 필요 없는 호출부용 얇은 껍데기 — 반환 계약(`CoinTicker[]`)은 예전 그대로다.
export async function fetchCoinTickers(exchange?: string): Promise<CoinTicker[]> {
  const r = await fetchCoinTickersResult(exchange)
  return r.ok ? r.tickers : []
}

// ── AI 추천 종목 ─────────────────────────────────────────────────
export interface AIRecommendation {
  code: string
  action: 'BUY' | 'SELL' | 'HOLD'
  score?: number
  signals?: Record<string, unknown>
  reason?: string
}

export interface AIRecommendationsResponse {
  generated_at: string
  total: number
  buy_count: number
  sell_count: number
  hold_count: number
  recommendations: AIRecommendation[]
}

export async function fetchAIRecommendations(codes?: string[]) {
  const path = codes && codes.length
    ? `/api/ai/recommendations?stock_codes=${codes.join(',')}`
    : '/api/ai/recommendations'
  try {
    const res = await timedFetch(`${BACKEND_BASE}${path}`, { cache: 'no-store' })
    if (!res.ok) return null
    return await res.json() as AIRecommendationsResponse
  } catch {
    return null
  }
}

// ── AI 포착종목 (실데이터 기술적 신호 스캐너) ────────────────────────────────
// GET /api/ai/scan — 업비트 공개 REST + FinanceDataReader 실데이터 기반.
// ⚠️ §178: '기술적 신호 기반 참고 후보'. 투자자문·수익보장 아님. READ-ONLY.
// 종목별 제안 전략 (전략매매 간편 등록용) — 백엔드가 실지표에서 파생.
// ⚠️ §178 참고 파라미터일 뿐 투자자문·수익보장 아님. 사용자가 [예]로 예약매매 등록 시 기본값.
export interface AIScanSuggested {
  drop_pct: number                // 차수 간 하락폭 % (dca_drop_pct)
  tiers: number                   // 회차 (dca_max_tiers)
  multiplier: number              // 배수 (dca_multiplier)
  take_profit_pct: number         // 목표선 % (take_profit)
  stop_loss_pct: number           // 손절선 % (stop_loss)
}

export interface AIScanItem {
  code: string                    // 코인=KRW-BTC / 주식=005930
  name: string
  asset: 'coin' | 'stock'
  action: 'BUY' | 'WATCH'
  score: number                   // 0~1 매수 매력도
  reason: string                  // 기술적 근거 (예 "RSI 31 과매도 · 5>20 정배열 · 거래량 185%")
  suggested?: AIScanSuggested     // 제안 전략(있으면 간편 등록에 사용)
}

export interface AIScanResponse {
  generated_at: string
  universe: { coin: number; stock: number }
  total: number
  buy_count: number
  watch_count: number
  items: AIScanItem[]
}

// 실데이터 스캐너 결과. 실패/미연결이면 null → UI가 정직한 빈 상태 표시.
//
// ★`onError` 는 `fetchMarketQuote` 와 같은 이유다(2026-09-23 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵇ`)★
// 이 함수는 `!res.ok` 를 **본문도 안 읽고** `null` 로 접어 버렸다. 그런데 백엔드
// `app/api/routes/ai.py:148` 은 스캐너가 터진 회에 **503 `신호 스캐너 데이터 연결 안 됨`**
// 이라고 제 말로 알려 준다 — 서버는 멀쩡히 답한 것이다. 화면(`aiScanLoadState`)은
// 그 갈래를 못 받아 늘 「백엔드에 연결하지 못했습니다. 연결을 확인해주세요.」라고만
// 말했고, 고객은 자기 인터넷·방화벽을 붙잡았다(§178 — 모르는 것을 단정했다).
// `null` 을 돌려주는 계약은 그대로다 — 부르는 쪽의 빈 상태가 그 값에 걸려 있다.
export async function fetchAIScan(
  onError?: (e: unknown) => void,
): Promise<AIScanResponse | null> {
  const path = '/api/ai/scan'
  try {
    const res = await timedFetch(`${BACKEND_BASE}${path}`, { cache: 'no-store' })
    if (!res.ok) {
      // `apiFetch`(:278)가 던지는 꼴 그대로 짓는다 — `lib/apiErrorText` 가 그 꼴만 읽는다.
      const text = await res.text().catch(() => '')
      throw new Error(`${path} → ${res.status}: ${text || res.statusText}`)
    }
    return await res.json() as AIScanResponse
  } catch (e) {
    onError?.(e)
    return null
  }
}

// ── 이미지 OCR → 다종목 배치 전략 제안 (관리자) ──────────────────────────────
// POST /api/ai/image-propose (multipart) — 종목명 이미지 업로드 → OCR로 종목명 추출 →
// 종목코드 매칭 → 종목별 전략 제안 → 텔레그램 배치 [예/아니오] 발송(옵션) + items 반환.
// ⚠️ §178: 제안값은 실지표 파생 참고 파라미터. 매수추천·수익보장 아님. 등록은 사용자 동의 시에만.
// OCR 엔진(pytesseract/easyocr) 미설치 시 symbols(종목명 텍스트)로 폴백 가능.
export interface ImageProposeItem {
  code: string
  name: string
  asset: 'stock' | 'coin'
  score?: number | null
  reason?: string
  suggested?: AIScanSuggested
}

export interface ImageProposeResponse {
  ok: boolean
  reason?: string
  ocr_path?: string            // 사용된 OCR 경로(pytesseract/easyocr/symbols_fallback...)
  match_source?: string        // 종목 매칭 소스(fdr_krx/db_stocks/scanner_universe)
  recognized_names?: string[]  // 인식된 종목명
  matched_count?: number
  excluded_count?: number
  unmatched?: string[]         // 매칭 실패 종목명(정직 표기)
  items?: ImageProposeItem[]   // 인앱 배치등록용
  telegram?: { sent: boolean; ok?: boolean; proposal_id?: string; count?: number; reason?: string }
}

/** 이미지 전략제안 요청을 **한 번** 보낸다. 토큰은 부르는 쪽이 정한다(재발급 뒤 다시 보내야 해서). */
async function sendImagePropose(form: FormData, token: string | null): Promise<Response> {
  const headers: Record<string, string> = {}
  if (token) headers['Authorization'] = `Bearer ${token}`
  // Content-Type 은 지정하지 않음 — 브라우저가 multipart boundary 를 자동 설정.
  return timedFetch(`${BACKEND_BASE}/api/ai/image-propose`, {
    method: 'POST',
    headers,
    body: form,
  })
}

/**
 * file 또는 symbols(종목명 텍스트) 중 하나 필수. 관리자 인증 필요(Authorization 헤더).
 * apiFetch 는 JSON 강제라 multipart 는 여기서 직접 fetch(경계 자동 설정) — 그래서
 * `rawFetch`/`authedFetch` 의 「401 이면 재발급 한 번, 재시도 한 번」을 못 거친다.
 * `sendBrokerTest`/`testBroker` 와 같은 수로 이 자리에서 직접 그 수를 둔다
 * (BACKLOG ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹ ⑴ — FormData 는 재전송해도 소비되지 않는다).
 */
export async function postImagePropose(
  file: File | null,
  opts?: {
    symbols?: string
    sendTelegram?: boolean
    chatId?: string
    instanceId?: number
    /**
     * 국내주식 전략이 **몇 시까지 주문을 내는지**(`auto` = 평일 08:00~20:00 ·
     * `krx` = 정규장 09:00~15:30). 이 값은 **텔레그램 [예] 로 등록될 때** 걸린다 —
     * 백엔드가 배치 제안에 실어 두었다가 누를 때 그대로 쓴다(`ai_propose.py`).
     *
     * ★안 보내면 백엔드 기본값 `'auto'`★ 여태 이 경로가 값을 안 실어 텔레그램으로
     * 등록한 국내주식 전략은 전부 `auto` 였고, **같은 제안인데 앱에서 [예] 를 누르면
     * 좁혀지고 텔레그램에서 누르면 안 좁혀지는** 자리가 있었다.
     *
     * 고를 수 있는 값은 등록 폼과 같은 **셋**이다(`PROPOSAL_VENUE_CHOICES` ·
     * `nxt` = 평일 08:00~20:00). ★2026-09-25(BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)에 `nxt` 가 들어왔다★
     * 그 전에는 이 경로만 `nxt` 를 400 으로 거절해서, 같은 고객이 등록 폼·AI 포착·
     * 조건검색에서는 고를 수 있는 값을 **이미지 제안에서만** 못 골랐다.
     * 표 밖의 값은 여전히 **400** 이다 — 조용히 `auto` 로 바꿔 넣지 않는다(§178).
     * 코인 종목에는 실리지 않는다.
     */
    venue?: ScheduledVenueFormChoice
  },
): Promise<ImageProposeResponse> {
  const form = new FormData()
  if (file) form.append('file', file)
  if (opts?.symbols) form.append('symbols', opts.symbols)
  form.append('send_telegram', String(opts?.sendTelegram ?? true))
  if (opts?.chatId) form.append('chat_id', opts.chatId)
  if (typeof opts?.instanceId === 'number') form.append('instance_id', String(opts.instanceId))
  // 안 보내면 백엔드 기본값(`auto`) — 옛 호출은 한 글자도 달라지지 않는다.
  if (opts?.venue) form.append('venue', opts.venue)

  let res = await sendImagePropose(form, getAuthToken())
  if (res.status === 401 && getRefreshToken() && (await tryRefreshToken())) {
    res = await sendImagePropose(form, getAuthToken())
  }
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      detail = typeof body?.detail === 'string' ? body.detail : ''
    } catch {
      // 무시 — 상태 텍스트로 폴백
    }
    throw new Error(detail || `이미지 전략제안 실패 (${res.status})`)
  }
  return res.json() as Promise<ImageProposeResponse>
}

export interface MarketIndexQuote {
  /** ★백엔드가 실제로 보내는 칸★ `IndexData.value`(schemas.py). 종전 타입은 `price` 만 적어
   *  매핑이 `undefined` 를 읽었고, 지수 요청이 늘 403 이던 동안엔 드러나지 않았다(Q-179 후속). */
  value?: number
  /** 옛 이름 — 남겨 두되 읽는 쪽은 `value` 를 먼저 본다. */
  price?: number
  change: number
  change_rate?: number
}

/** 지수 한 칸을 상태바가 그릴 수 있는 모양으로. 숫자가 아니면 null(지어내지 않는다 §178). */
export function indexQuoteFromResponse(q: MarketIndexQuote | undefined | null): { value: number; change: number } | null {
  if (!q) return null
  const v = typeof q.value === 'number' ? q.value : q.price
  const c = q.change
  if (typeof v !== 'number' || !Number.isFinite(v) || typeof c !== 'number' || !Number.isFinite(c)) return null
  return { value: v, change: c }
}
export interface MarketIndicesResponse {
  kospi?: MarketIndexQuote
  kosdaq?: MarketIndexQuote
  updated_at?: string
  /**
   * ★§178 고지★ 백엔드가 실시간 조회에 실패해 **마지막 정규장 종가 스냅샷**을
   * 대신 보냈다는 표시(`schemas.py:157` · `market.py:140`). 종전 타입에는 이 필드가
   * 없어서 값이 파싱 단계에서 사라졌고, 상태바가 며칠 전 종가를 장중 시세처럼
   * 초록으로 찍었다. 판정은 `lib/indexQuoteState.ts` 가 한다.
   */
  stale?: boolean
}

// KOSPI / KOSDAQ 지수 조회 — 실데이터. 응답 없거나 형식 다르면 null 반환 → StatusBar 가 "--" 표시.
// ★로그인 필수 라우트다(Q-179, 2026-10-28 운영 실측)★ 백엔드 `market.py get_indices` 는
//   `Depends(get_current_user)` 라 토큰 없이 부르면 403 이다 — 종전 주석은 «인증 불요»라
//   적고 토큰을 안 실어, 상태바 KOSPI/KOSDAQ 이 운영에서 늘 「--」였다. 토큰은 **싣기만**
//   한다: 지수는 장식 칸이라 401 에 재발급·로그아웃 연쇄(`authedFetch`)를 걸지 않는다.
export async function fetchMarketIndices(): Promise<MarketIndicesResponse | null> {
  try {
    const token = getAuthToken()
    const r = await timedFetch(`${BACKEND_BASE}/api/market/indices`, {
      cache: 'no-store',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
    if (!r.ok) return null
    return await r.json() as MarketIndicesResponse
  } catch {
    return null
  }
}

/**
 * `GET /api/market/session` — 거래시간 판정(휴장일 달력 반영).
 * 진실원본은 백엔드 `services/market_hours` 하나뿐이다. 화면이 요일·시각으로
 * 다시 계산하면 두 벌이 되어 해가 바뀔 때 한쪽만 낡는다.
 */
export interface MarketSessionResponse {
  market: string
  is_open: boolean
  /** 그대로 띄울 수 있는 문구. 예 "휴장 — 삼일절 대체공휴일 (다음 개장 03/03 09:00)" */
  label: string
  next_open?: string | null
  schedule?: string
  /** 달력이 담지 못하는 것(임시공휴일 등). §178 — 화면이 단정하지 않도록 함께 온다. */
  caveat?: string
  /**
   * 그 날 **장후 시간외단일가** 창이 평소(16:00~18:00)와 다르면 그 창.
   * 평소와 같거나 그 창이 없는 자산군(파생·미국주식)이면 `null`.
   * ★읽는 자리는 한 벌이다★ `lib/afterHoursWindow.afterHoursWindowToday` —
   * 그 파일 머리말에 **수능일 16:30~17:00 에 「시간외」 를 적고 있었다** 는
   * 사유가 적혀 있다(서버 쪽은 `services/market_hours.MarketSession`).
   */
  after_hours_today?: { open?: string | null; close?: string | null; reason?: string | null } | null
  /**
   * 장 상태 한 낱말: `preopen`(개장 60분 전~개장)·`regular`·`afterhours`(시간외
   * 단일가 창 — `after_hours_today` 와 같은 출처, 파생엔 없음)·`closed`.
   * 추가 필드(Q-192) — 사용은 다음 단계. 구버전 백엔드는 안 보낼 수 있어 optional.
   */
  mode?: 'preopen' | 'regular' | 'afterhours' | 'closed'
  /** 오늘이 거래일인가(주말·휴장일 False, 24시간 자산군은 항상 True). */
  is_trading_day?: boolean
  /** 오늘의 시각표('HH:MM', KST). 거래일이 아니면 전부 null. */
  times?: { open: string | null; close: string | null; after_market_end: string | null; special: string | null }
}

// 거래시간 조회. 인증 불요(공개 달력 정보).
// 못 받으면 null — 상태바는 PC 시각으로 그리되 그 사실을 툴팁에 밝힌다(lib/marketSessionBadge).
export async function fetchMarketSession(market = 'kr_stock'): Promise<MarketSessionResponse | null> {
  try {
    const r = await timedFetch(`${BACKEND_BASE}/api/market/session?market=${encodeURIComponent(market)}`,
                               { cache: 'no-store' })
    if (!r.ok) return null
    const data = await r.json() as MarketSessionResponse
    // 형식이 다르면 '못 받음' 으로 친다 — 반쯤 온 값으로 장 상태를 적지 않는다.
    if (typeof data?.is_open !== 'boolean' || typeof data?.label !== 'string') return null
    return data
  } catch {
    return null
  }
}

/**
 * `GET /api/market/quote-sources` — 자산군마다 시세를 **어디서** 받아오는가.
 *
 * ★왜 서버에 물어보나★ 국내주식 시세는 서버에 KIS 시세 키가 있으면 장중 실시간,
 * 없으면 **전일 종가(일봉)** 다. 그 갈림은 운영 환경변수가 정하므로 화면이 스스로
 * 알 수 없다. 못 받으면 `null` — 그러면 시세 칸 자체를 그리지 않는다(§178).
 */
export type QuoteSourceState = 'realtime' | 'near' | 'delayed'

export interface QuoteSourceRow {
  asset_class: string
  state: QuoteSourceState
  /** 화면에 그대로 적을 수 있는 문구 */
  text: string
  source: string
  needs_server_key: boolean
  server_key_configured: boolean
}

export async function fetchQuoteSources(): Promise<QuoteSourceRow[] | null> {
  try {
    const data = await apiFetch<{ sources?: QuoteSourceRow[] }>('/api/market/quote-sources')
    const rows = data?.sources
    if (!Array.isArray(rows)) return null
    // 반쯤 온 값으로 「실시간」 이라고 적지 않는다 — 형식이 맞는 줄만 남긴다.
    const ok = rows.filter(
      (r) => r && typeof r.asset_class === 'string' && typeof r.text === 'string'
        && (r.state === 'realtime' || r.state === 'near' || r.state === 'delayed'),
    )
    return ok.length ? ok : null
  } catch {
    return null
  }
}

/**
 * `GET /api/venues` 의 `nxt_member_brokers` — **넥스트레이드 회원 증권사 id 목록**.
 *
 * ★왜 서버에 물어보나★ 이 표는 백엔드 `app/core/venues.py` 의 `NXT_MEMBER_BROKERS`
 * 한 벌이고, 화면이 사본을 두면 낡는다(BACKLOG ㋐ 가 이미 그렇게 깨진 자리다).
 * 인증 불요(공개 메타).
 *
 * ★못 받으면 `null` — 빈 배열이 아니다(§178)★ `[]` 로 돌려주면 「회원이 한 곳도
 * 없다」 가 되어 모든 증권사에 경고가 붙는다. 모르면 모른다고 해야 화면이 한 글자도
 * 안 그린다(`lib/nxtVenueNote.ts` 의 `unknown`).
 */
export async function fetchNxtMemberBrokers(): Promise<string[] | null> {
  return (await fetchVenuesMeta()).nxtMemberBrokers
}

/**
 * `GET /api/venues` 의 **한 줄 한 거래소** — 지금 쓰는 칸은 시간표 셋이다.
 *
 * (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ)
 */
export interface VenueHoursRowDto {
  id?: string | null
  /** 평소 개장 — `HH:MM` */
  open_time?: string | null
  /** 평소 폐장 — `HH:MM` */
  close_time?: string | null
  /**
   * 그 날만 다른 시간표(수능 등). **평소와 같은 날은 `null`** 이다
   * (`alpha-backend/app/core/venues.py` `Venue.hours_today`).
   */
  hours_today?: { open?: string | null; close?: string | null; reason?: string | null } | null
  /**
   * ★평일인데 하루 내내 휴장인 날의 사유★ (예 '한글날') · 평소 영업일은 서버가 `null`.
   * 판정은 한 벌이 쥔다(`lib/venueHoursToday.venueHoursTodayView` → `dayClosedNote`) —
   * 화면이 `closed_reason` 글자를 파싱하지 않게 서버가 따로 내려주는 칸이다
   * (`alpha-backend/app/core/venues.py` `Venue.day_closed_reason`).
   */
  day_closed_reason?: string | null
}

export interface VenuesMeta {
  /** 넥스트레이드 회원 증권사 id 목록. 못 받으면 `null`(= 모른다). */
  nxtMemberBrokers: string[] | null
  /** 거래소 줄. 못 받으면 `null`(= 모른다 — 빈 배열이 아니다). */
  venues: VenueHoursRowDto[] | null
}

/**
 * `GET /api/venues` **한 번**에서 두 칸을 함께 꺼낸다 — 새 라우트 0개.
 *
 * ★왜 묶나★ 종전에 PC 는 이 응답에서 `nxt_member_brokers` 만 쓰고 `venues[]` 를
 * **버렸다.** 그 안에 ⟪그 날만 다른 시간표⟫(`hours_today`)가 있고, 그것이 없으면
 * 예약 전략의 「거래소 … 평일 08:00~20:00 접수」 줄이 특례일(수능 등)에 거짓이 된다
 * (`lib/scheduledVenue.scheduledVenueTodayNote` 머리말). 두 칸이 같은 응답에 오니
 * 조회를 늘리지 않고 그 자리에서 꺼낸다.
 *
 * ★못 받으면 `null` — 빈 배열이 아니다(§178)★ `[]` 로 돌려주면 「회원이 한 곳도
 * 없다」·「거래소가 0곳이다」 가 되어 화면이 거짓을 적는다. 모르면 모른다고 해야
 * 화면이 한 글자도 안 그린다(`lib/nxtVenueNote.ts` 의 `unknown` ·
 * `scheduledVenueTodayNote` 의 `venues === null`).
 *
 * ★한 칸이 반쯤 와도 다른 칸은 버리지 않는다★ 두 칸은 서로 독립이다 — 배열이 아닌
 * 쪽만 `null` 이 된다.
 */
export async function fetchVenuesMeta(): Promise<VenuesMeta> {
  try {
    const r = await timedFetch(`${BACKEND_BASE}/api/venues`, { cache: 'no-store' })
    if (!r.ok) return { nxtMemberBrokers: null, venues: null }
    const data = await r.json() as { nxt_member_brokers?: unknown; venues?: unknown }
    const rows = data?.nxt_member_brokers
    const venueRows = data?.venues
    return {
      // 반쯤 온 값으로 「목록에 없다」 고 적지 않는다 — 문자열인 줄만 남긴다.
      nxtMemberBrokers: Array.isArray(rows)
        ? rows.filter((x): x is string => typeof x === 'string' && x.trim() !== '')
        : null,
      // 줄의 모양은 보지 않는다 — 어느 칸이 비었는지는 `venueHoursTodayView` 가
      // 한 벌로 가른다(반쪽짜리 시간표는 평소 표를 그대로 둔다).
      venues: Array.isArray(venueRows) ? venueRows as VenueHoursRowDto[] : null,
    }
  } catch {
    return { nxtMemberBrokers: null, venues: null }
  }
}

export interface DiscoveredChat {
  chat_id: string
  type?: string
  username?: string
  first_name?: string
  last_name?: string
}

// 텔레그램 봇과 대화한 사용자의 chat_id 자동 검색 (인증 미필요)
export async function discoverTelegramChats(): Promise<DiscoveredChat[]> {
  try {
    const r = await timedFetch(`${BACKEND_BASE}/api/user/telegram/discover-chat-id`, { cache: 'no-store' })
    const data = await r.json()
    if (!data?.ok) return []
    return Array.isArray(data.chats) ? data.chats : []
  } catch {
    return []
  }
}

// ── 백테스트 ──────────────────────────────────────────────────
export interface BacktestRequest {
  code: string
  start_date: string
  end_date: string
  initial_capital: number
  strategy: 'split_buy' | 'momentum' | 'grid'
  params?: Record<string, unknown>
}

export interface BacktestResult {
  ok: boolean
  total_return?: number
  max_drawdown?: number
  win_rate?: number
  trade_count?: number
  trades?: Array<{ time: string; type: 'buy' | 'sell'; price: number; qty: number; profit?: number }>
  equity_curve?: Array<{ time: string; value: number }>
  error?: string
}

export async function runBacktest(req: BacktestRequest) {
  return apiFetch<BacktestResult>('/api/backtest/run', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

// ── 멀티 인스턴스 ──────────────────────────────────────────────
export interface InstanceCreateRequest {
  name: string
  broker_type: string
  account_no: string
  api_key?: string
  api_secret?: string
  is_mock?: boolean
  asset_class?: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures' | 'kr_futures' | 'kr_options'  // v9
  connection_type?: 'openapi' | 'ocx'  // v15 — 국내주식만 ocx 가능
  auto_start?: boolean                  // v16 — 데스크톱 부팅 시 자동 시작
  config?: Record<string, unknown>
}

export interface InstanceResponse {
  id: number
  name: string
  broker_type: string
  asset_class?: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures' | 'kr_futures' | 'kr_options'  // v9
  connection_type?: 'openapi' | 'ocx'  // v15
  auto_start?: boolean                  // v16
  account_no: string
  is_mock: boolean
  status: string
  config?: Record<string, unknown> | null
  // 서버가 '가동중' 을 '중지' 로 **말없이 정정**했을 때만 채워지는 한 줄
  // (백엔드 `instance_manager.system_stop_notice`). 정정이 없었으면 빈 문자열.
  // ★문장을 앱에서 만들지 않는다★ — 폰(`alpha-mobile`)과 같은 한 벌을 그대로 띄운다.
  stop_notice?: string
}

export async function updateInstance(
  id: number,
  // ★부분 갱신이다★ 백엔드 `InstanceUpdateRequest` 의 필드가 전부 `Optional = None` 이고
  // 핸들러가 `is not None` 일 때만 대입한다(`routes/instances.py:337~377`) — 안 보낸
  // 필드는 지워지지 않는다. `account_no` 는 2026-09-04 조각 ㋿¹²⁵ 에서 더했다:
  // 데스크톱이 브리지에서 읽어 낸 실제 로그인 계좌번호를 남겨, 브리지를 끄고 앱을
  // 다시 켜도 「등록 계좌: 키움증권 (-)」 로 되돌아가지 않게 한다.
  body: {
    name?: string
    api_key?: string
    api_secret?: string
    auto_start?: boolean
    account_no?: string
  }
) {
  return apiFetch<InstanceResponse>(`/api/instances/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}

export async function listInstances() {
  return apiFetch<InstanceResponse[]>('/api/instances')
}

export async function createInstance(req: InstanceCreateRequest) {
  return apiFetch<InstanceResponse>('/api/instances', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export async function deleteInstance(id: number) {
  return apiFetch<{ ok: boolean }>(`/api/instances/${id}`, { method: 'DELETE' })
}

// ★HTTP 200 이 '켜졌다' 는 뜻이 아니다★ (2026-09-06)
//   백엔드 `POST /api/instances/{id}/start` 는 인스턴스 객체가 아니라 결과 한 줄을
//   돌려준다. 어댑터가 붙지 않아 엔진이 «뜨지 못한» 경우에도 **200 + status:'error'**
//   다(`instance_manager.start_instance`). 예외가 안 났다고 성공이라 읽으면 화면만
//   '가동중' 이 되고 주문은 한 건도 안 나간다 — 백엔드에서 막은 그 거짓말을 앱에서
//   되풀이하지 않는다.
export interface InstanceStartResult {
  status: 'started' | 'already_running' | 'error' | string
  instance_id?: number
  reason?: string
  /**
   * ★켜지긴 했는데 «곧 꺼질» 자리★ (2026-09-17) 장 마감 뒤·주말에 시작하면 매매
   * 엔진 스케줄러가 첫 바퀴에 끝나고(`scheduler.run` — AFTER_CLOSE·CLOSED) 몇 초 뒤
   * 서버가 '중지' 로 정정한다. 그때 이 인스턴스의 예약매매 전략도 함께 일시정지된다.
   * 서버가 응답을 만드는 순간 이미 아는 사실이라 **그 한 줄을 함께 보낸다**.
   * 문장은 백엔드 한 벌(`scheduler.market_closed_start_note`)이 만든다 — 화면이
   * 요일·시각으로 다시 계산하면 시간표 상수가 바뀔 때 한쪽만 낡는다.
   * 장중이거나 구버전 백엔드면 **없다**(그때는 아무 말도 하지 않는다).
   */
  market_note?: string
  /** 'after_close' | 'closed'. 문구는 `market_note` 에 다 들어 있다. */
  market_state?: string
  /**
   * ★켜지긴 했는데 «증권사가 키를 거절했다»★ (2026-10-04) 백엔드 `_init_broker` 는
   * 인증 검증(`get_balance` 1회)이 실패하면 `status="error"` 를 적고 **예외 없이**
   * 돌아오는데, 「시작 실패」 갈래는 어댑터가 `None` 일 때만 들어가므로 이 회는
   * 그 error 가 `rt.status = "running"` 에 덮여 응답이 `{status:'started'}` 였다 —
   * 고객은 키가 거절된 계좌를 '가동중' 으로 보았다.
   * 문장은 백엔드 한 벌(`instance_manager.broker_auth_start_note`)이 만든다.
   * 검증이 통했거나 구버전 백엔드면 **없다**(그때는 아무 말도 하지 않는다).
   */
  auth_note?: string
}

export async function startInstance(id: number) {
  return apiFetch<InstanceStartResult>(`/api/instances/${id}/start`, { method: 'POST' })
}

// ★[시작] 을 «누르기 전» 에 같은 사실을 말하려고 묻는다★ (2026-09-17 · BACKLOG ①-1ᵇ)
//   위 `market_note` 는 누른 «뒤» 에만 온다 — 그래서 켜졌다 꺼지는 일 자체는 그대로
//   한 번 났고, 예약매매 전략이 그 한 번에 함께 멈췄다(자동 재개 없음).
//   판정·문장은 여기서도 짓지 않는다. 백엔드 한 벌
//   (`scheduler.market_closed_pre_start_note`)이 준 문장을 그대로 옮긴다.
export interface EngineWindow {
  /** 'after_close' | 'closed' | null(= 지금은 할 말이 없다) */
  state?: string | null
  /** 고객에게 그대로 보일 한 줄. 장중이면 `null`. */
  note?: string | null
}

export async function getEngineWindow() {
  return apiFetch<EngineWindow>('/api/instances/engine-window')
}

// ★200 이 '멈췄다' 는 뜻이 아니다★ (2026-09-06) — 매매 엔진 실행이 취소 신호를
//   받고도 끝나지 않으면 백엔드는 200 + `{status:'stop_failed', reason}` 을 준다
//   (`instance_manager.stop_instance`). 판정은 `lib/instanceStopResult` 한 곳에서만
//   만든다.
export interface InstanceStopResult {
  status: 'stopped' | 'stop_failed' | string
  instance_id?: number
  reason?: string
  paused_strategies?: number[]
  /**
   * 함께 멈추라고 지시받은 코인 봇(WILD_SNIPER)의 결말 —
   * `{checked, was_running, stopped, still_running, open_positions, error}`.
   * 옛 서버는 아예 주지 않으므로 없을 수 있다(`lib/instanceSniperHalt` 가 판정한다).
   */
  sniper?: unknown
}

export async function stopInstance(id: number) {
  return apiFetch<InstanceStopResult>(`/api/instances/${id}/stop`, { method: 'POST' })
}

// ★200 이 '일시정지됐다' 는 뜻이 아니다★ (2026-09-06) — 매매 엔진을 세우지 못하면
//   백엔드는 200 + `{status:'pause_failed', reason}` 을 주고 DB 는 'running' 인 채로
//   둔다(`instance_manager.pause_instance`). 판정은 `lib/instancePauseResult` 한 곳
//   에서만 만든다(폰 `instancePauseResult.ts` 와 같은 규칙 한 벌).
export interface InstancePauseResult {
  status: 'paused' | 'pause_failed' | string
  instance_id?: number
  reason?: string
  /** 함께 멈춘 예약매매 전략 id 목록 — 성공·실패 어느 갈래에서도 온다. */
  paused_strategies?: number[]
  /** 코인 봇의 결말 — 정지와 같은 칸(`lib/instanceSniperHalt`). */
  sniper?: unknown
}

export async function pauseInstance(id: number) {
  return apiFetch<InstancePauseResult>(`/api/instances/${id}/pause`, { method: 'POST' })
}

// ★인스턴스와 함께 멈춘 전략만 한 번에 켠다★ (2026-09-06)
//   계좌를 [중지]/[일시정지] 하면 그 계좌의 예약매매 전략이 한꺼번에 'paused' 가 되는데
//   (`pause_strategies_for_instance`), 되살리는 길은 전략 한 건씩 누르는 것뿐이었다.
//   ★200 이 '켜졌다' 는 뜻이 아니다★ 인스턴스가 running 이 아니면 백엔드는 아무것도
//   켜지 않고 200 + `{ok:false, reason:'instance_not_running'}` 을 준다. 판정은
//   `lib/instanceResumeStrategies` 한 곳에서만 만든다.
export interface InstanceResumeStrategiesResult {
  ok?: boolean
  reason?: string
  instance_id?: number
  instance_status?: string
  /** 실제로 되살아난 전략 id 목록 */
  resumed?: number[]
  resumed_to?: { pending_entry?: number; entered?: number }
  /** 멈춘 이유가 달라 켜지 않은 것 — 숨기지 않고 건수로 온다 */
  skipped?: { circuit_breaker?: number; emergency_stop?: number; manual_pause?: number }
  paused_total?: number
}

export async function resumeInstanceStrategies(id: number) {
  return apiFetch<InstanceResumeStrategiesResult>(
    `/api/instances/${id}/resume-strategies`, { method: 'POST' },
  )
}

// 모의투자 «계좌» 되돌리기 — POST /api/instances/{id}/reset-mock (`instances.py:1173`).
// 잔고 10,000,000원 · holdings/orders 비움 · config['mock_state'] 제거. 가동 중이면
// 런타임 broker._mock 도 즉시 되돌린다.
// ★실계좌에는 부르지 않는다★ 백엔드가 `is_mock` 이 아니면 400 으로 막지만, 화면도
//   `canResetMockInstance`(`lib/mockResetVerdict`)로 먼저 가른다.
// ★`resetPaperAccount`(/api/paper-trading/reset)와 다른 것이다★ 저쪽은 사용자 단위
//   내장 연습 계좌, 이쪽은 broker_type='mock' 인 계좌 한 건이다.
export interface ResetMockInstanceResult {
  ok: boolean
  instance_id?: number
  message?: string
}

export async function resetMockInstance(id: number) {
  return apiFetch<ResetMockInstanceResult>(
    `/api/instances/${id}/reset-mock`, { method: 'POST' },
  )
}

// v9: 인스턴스 단위 주문 — 자산군 자동 디스패치 (stock/crypto/futures)
export interface PlaceInstanceOrderReq {
  side: 'buy' | 'sell'
  symbol: string
  quantity: number
  price?: number
  order_type?: 'limit' | 'market'
}

export interface PlaceInstanceOrderResp {
  ok: boolean
  order_id?: string | null
  instance_id: number
  asset_class: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures' | 'kr_futures' | 'kr_options'
  side: string
  symbol: string
  quantity: number
  price: number
  order_type: string
  message?: string
  // 이 주문을 받은 어댑터가 거래소 testnet(sandbox)에 붙어 있었는가.
  // ★모르는 회는 키가 없거나 `null` 이다★ 서버가 «모른다» 를 `false` 로 적지 않는다
  // (`instance_open_orders.adapter_sandbox_state`) — 그 회는 화면도 단정하지 않는다.
  sandbox?: boolean | null
  // 이 주문 중 **벌써 체결된 수량**(`broker_mock_result.order_result_filled_qty`).
  // ★모르는 회는 `null` 이다★ 어댑터가 체결 수량을 안 내면 «0 건» 이 아니라
  // «모른다» — 서버가 0 으로 접지 않고, 화면도 그 회는 한 글자도 안 바꾼다(§178).
  filled?: number | null
  // 그 체결이 **얼마에** 됐는가(`broker_mock_result.order_result_fill_price`).
  // ★모르는 회는 `null` 이다★ 어댑터가 체결단가를 안 내면 «0 원/0 달러» 가 아니라
  // «모른다» — 서버가 0 을 «잰 값» 으로 세지 않고(`104b13a70`), 화면도 그 회는
  // 단가를 한 글자도 안 적는다(§178).
  filled_price?: number | null
}

export async function placeInstanceOrder(instanceId: number, req: PlaceInstanceOrderReq) {
  return apiFetch<PlaceInstanceOrderResp>(`/api/instances/${instanceId}/order`, {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

// ── 코인 인스턴스 실잔고 (READ-ONLY) — GET /api/instances/{id}/crypto-balance ──
// 코인별 보유내역(holdings) + 매매가능 KRW + 총 평가금액. 주문 없음.
// 미연결/실패/빈계좌는 available_krw=null·holdings=[] 로 정직 처리.
export interface CryptoHolding {
  currency: string        // 코인 심볼 (BTC, ETH, …)
  balance: number         // 보유 수량 (가용+묶인)
  avg_buy_price: number   // 평균 매수가 (KRW)
  current_price: number   // 현재가 (KRW, public 시세) — 0이면 조회 실패
  eval_krw: number        // 평가금액 (KRW)
  // 지금 매도 주문에 넣을 수 있는 수량(= 보유 − 주문에 묶인 수량).
  // ★없을 수 있다★ 거래소가 묶인 수량을 안 주면 서버가 이 키를 아예 안 싣는다.
  // 그때는 종전대로 `balance` 가 기준이다 — 0 으로 넘겨짚으면 팔 수 있는 코인을
  // 못 팔게 막는다(2026-09-05 조각 ㋿¹⁹³′ᵃ³).
  available?: number
}
export interface CryptoBalanceResp {
  instance_id: number
  exchange: string
  available_krw: number | null   // 매매가능 KRW — null 이면 미연결/실패
  total_krw: number | null       // 총 KRW (가용+묶인)
  holdings: CryptoHolding[]       // 보유 코인 목록 (없으면 빈 배열)
  total_eval_krw: number | null  // 총 평가금액 = Σeval + 총KRW(묶인 것 포함)
  reason: string | null           // 실패/빈 사유 (no_keys/no_krw/error:…) — 정상은 null
}
export async function getCryptoBalance(instanceId: number) {
  return apiFetch<CryptoBalanceResp>(`/api/instances/${instanceId}/crypto-balance`)
}

// ── 인스턴스 미체결 주문 (READ-ONLY) — GET /api/instances/{id}/open-orders ──
// 거래소에 «걸려 있는» 주문. 주문·취소·정정 0줄.
// ★`items` 의 두 뜻을 뭉치지 않는다(§178)★ `[]` 는 「물어봤고 없다」,
//   `null` 은 「물어보지 못했다」다 — 사유는 `reason` 에 있다. 화면이 둘을 같은
//   「미체결 없음」으로 그리면 거래소에 걸린 주문을 고객이 없는 것으로 읽는다.
export interface InstanceOpenOrder {
  order_id: string
  symbol: string
  side: string                 // 국내 거래소는 bid/ask, ccxt 는 buy/sell
  order_type: string
  price: number
  quantity: number
  remaining_quantity: number
  created_at: string
  state: string
}
export interface InstanceOpenOrdersResp {
  instance_id: number
  exchange: string
  asset_class: string
  supported: boolean           // false = 이 자산군은 여기서 확인할 수 없다
  items: InstanceOpenOrder[] | null
  reason: string | null
}
export async function getInstanceOpenOrders(instanceId: number) {
  return apiFetch<InstanceOpenOrdersResp>(`/api/instances/${instanceId}/open-orders`)
}

// ── 주식 인스턴스 매수가능 현금 (READ-ONLY stock-balance) ─────────────────────
// `GET /api/instances/{id}/stock-balance`(백엔드 `routes/instances.py:913`).
// ★코인 갈래와 다른 점★ 이 라우트는 키를 복호화해 임시 어댑터를 열지 «않는다» —
//   **가동 중인 런타임 broker** 의 `get_balance()` 만 읽는다. 그래서 중지된 계좌는
//   값 대신 `reason="not_running"` 을 준다(장애가 아니다).
// 보유 종목 한 줄(조각 WO-D1 · Q-180) — 가동 중인 런타임 broker 의 `get_holdings()`
// 를 그대로 옮긴다. 매매가능수량(`sellable_qty`)은 broker 가 실어 줄 때만 있다.
export interface StockHolding {
  code: string
  name: string
  quantity: number
  avg_price: number
  current_price: number
  profit: number
  profit_rate: number
  eval_amount: number
  sellable_qty?: number
}
export interface StockBalanceResp {
  instance_id: number
  broker_type: string | null
  asset_class: string
  is_mock: boolean | null
  available_cash: number | null
  total_asset: number | null
  stock_value: number | null
  cash_field: string | null
  cash_field_expected: boolean
  // 보유 종목 목록. `null` = 물어보지 못했다(중지된 계좌·조회 실패),
  // `[]` = 물어봤고 보유가 없다 — 둘을 섞으면 '못 읽음' 이 '보유 없음' 으로 둔갑한다(§178).
  holdings: StockHolding[] | null
  // 실패/빈 사유 — 정상은 null. `not_running` / `use_crypto_balance` /
  // `unreadable_balance` / `error: XxxError`.
  reason: string | null
}
export async function getStockBalance(instanceId: number) {
  return apiFetch<StockBalanceResp>(`/api/instances/${instanceId}/stock-balance`)
}

// ── 주식 인스턴스 보유 종목 (READ-ONLY) — Q-180 잔여(2026-10-28) ──────────────────
// `GET /api/instances/{id}/stock-holdings`. 가동 중 런타임 broker 의 보유만 읽는다.
// `items === null` 이면 못 읽은 것(사유는 `reason`) — 빈 배열(보유 없음)과 다르다.
export interface StockHoldingItem {
  code: string
  name: string | null
  qty: number
  sellable_qty: number | null
  avg_price: number | null
  cur_price: number | null
}
export interface StockHoldingsResp {
  instance_id: number
  asset_class: string
  is_mock: boolean | null
  items: StockHoldingItem[] | null
  reason: string | null
}
export async function getStockHoldings(instanceId: number) {
  return apiFetch<StockHoldingsResp>(`/api/instances/${instanceId}/stock-holdings`)
}

// ── 최근 체결 내역 (체결 토스트용) — GET /api/instances/fills/recent ──────────
// 서버 엔진(ScheduledStrategy)이 체결한 실제 매수/매도만 반환(READ-ONLY, 가짜 없음).
// FillToast 가 폴링해 since 이후 '새 체결'만 우측 하단 토스트로 띄운다.
export interface RecentFill {
  fill_id: string          // 중복 방지 고유 키 (예: 'entry-123' / 'exit-123')
  ts: string               // 체결 시각 (ISO8601)
  symbol: string           // 종목코드/마켓 (005930 / KRW-BTC)
  symbol_name: string      // 표시용 이름 (삼성전자) — 없으면 ''
  // 자산군 — 수량 단위(주/개/계약)·가격 통화(원/$/pt)를 고르는 근거.
  // 구 백엔드는 안 보낸다 → `fillAssetClass` 가 심볼로 대신 가른다.
  asset_class?: string
  qty: number              // 체결 수량
  price: number            // 체결 가격
  side: 'buy' | 'sell'     // 매수 | 매도
  instance_id: number
  instance_name: string    // 인스턴스명 (없으면 '')
  // 그 계좌가 모의투자인가. **모르면 null/undefined** — 계좌를 못 찾았거나
  // 구 백엔드다. false(=실계좌)로 읽으면 «돈이 실제로 나갔다» 는 말이 된다.
  is_mock?: boolean | null
}
export interface RecentFillsResp {
  fills: RecentFill[]
  count: number
  server_time: string      // 서버 시각 (ISO8601) — 다음 폴링 since 기준
}

// sinceIso 이후 체결만 조회. 미인증이면 호출하지 않음(빈 결과 반환).
// ★`includeBot` 은 **부르는 쪽이 달라고 한 회에만** 붙는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ²)★
//   서버 기본값이 `false` 라 이 인자를 안 넘기는 곳(체결 토스트 `FillToast`)은
//   종전과 **같은 목록**을 받는다 — 봇이 청산할 때마다 토스트가 뜨게 만들지 않는다.
export async function fetchRecentFills(
  sinceIso?: string,
  opts?: { includeBot?: boolean },
): Promise<RecentFillsResp> {
  if (!getAuthToken()) return { fills: [], count: 0, server_time: new Date().toISOString() }
  const qs: string[] = []
  if (sinceIso) qs.push(`since=${encodeURIComponent(sinceIso)}`)
  if (opts?.includeBot) qs.push('include_bot=true')
  const q = qs.length ? `?${qs.join('&')}` : ''
  return apiFetch<RecentFillsResp>(`/api/instances/fills/recent${q}`)
}

// ── v9 LEGAL — 예약 매매 (시스템트레이딩 표준) ───────────────────────────
export interface ScheduledStrategyDto {
  id: number
  user_id: number
  instance_id: number
  asset_class: string
  /**
   * 이 전략의 주문이 나가는 **체결소**. `'krx' | 'nxt' | 'auto'`
   * (`routes/scheduled_strategy.py:71` 의 pattern, 응답은 `:212`).
   *
   * ★단순 표시값이 아니다★ 엔진은 이 값으로 **접수 시간대**를 가른다 —
   * krx 09:00~15:30 · nxt/auto(SOR) 08:00~20:00
   * (`scheduled_strategy_engine.py:2044` `_kr_offhours_note`). 즉 `auto` 전략은
   * 국내장이 닫힌 15:30 뒤에도 20:00 까지 조건을 보고 주문을 낸다.
   *
   * 구버전 서버는 이 필드를 안 준다 — `undefined` 면 화면이 아무 말도 하지 않는다.
   * `null`·빈 값은 엔진과 같이 `auto` 로 읽는다(`lib/scheduledVenue.ts`).
   */
  venue?: string | null
  symbol: string
  symbol_name: string
  entry_condition_type: string
  entry_value: number
  entry_size_type: string
  entry_size_value: number
  take_profit_pct: number
  stop_loss_pct: number
  trailing_arm_pct: number | null
  trailing_distance_pct: number | null
  use_market_exit: boolean
  status: 'pending_entry' | 'entered' | 'paused' | 'exited' | 'expired' | 'cancelled'
  entry_filled_at: string | null
  entry_fill_price: number
  entry_fill_qty: number
  exit_filled_at: string | null
  exit_fill_price: number
  exit_reason: string
  /**
   * 체결이 **실제로 확인됐는지**. `false` 면 증권사가 주문을 접수(ack)한 것까지만
   * 확인된 상태이고, `entry_fill_price` 는 그 시점의 **현재가를 가정한 값**이다.
   *
   * ★왜 있나★ 예전에는 접수만 되면 곧바로 "체결됨" 으로 표시하고, 증권사가
   * 체결가를 안 주면 현재가를 체결가로 적었다. 미체결 지정가가 화면에서는
   * 체결된 것처럼 보였고, 그 가정 가격으로 손익까지 계산됐다(§178).
   *
   * 미확정은 **실패가 아니다** — 지정가가 아직 안 닿았을 뿐이다.
   * 화면에는 "접수됨(체결 확인 중)" 으로 구분해 보여준다.
   * 나중에 체결이 확인되면 서버가 진짜 체결가로 되쓰고 `true` 로 바뀐다.
   *
   * 구버전 서버 호환을 위해 optional — `undefined` 면 확정 여부를 알 수 없다.
   */
  entry_fill_confirmed?: boolean
  exit_fill_confirmed?: boolean
  /** 체결 확인 출처: 'assumed_ack'(가정) | 'broker' | 'balance' | 'reconcile' | 'paper' */
  entry_fill_source?: string
  exit_fill_source?: string
  /**
   * 실주문 전송을 지원하는 자산군인지. `false` 면 조건이 맞아도 **주문이 나가지
   * 않는다** — 국내 선물·옵션은 증거금·승수·만기 때문에 실주문 경로가 미검증이라
   * 어댑터가 전송을 막아 두었다.
   *
   * 등록·조건감시·기록은 정상 동작하므로 화면에 '실행중' 으로만 보이면 고객은
   * 주문이 안 나가는 것을 알 수 없다. 반드시 구분해서 표시할 것(§178).
   */
  live_order_supported?: boolean
  /** 위가 false 일 때 보여줄 사유 문장. */
  live_order_notice?: string
  /**
   * 이 전략이 물린 인스턴스의 **현재 상태**(running/paused/stopped/error).
   * 서버가 다른 화면과 같은 한 벌로 정정한 값이다. 확인하지 못했으면 빈 문자열 —
   * 모르는 것을 '가동중' 으로 그리지 말 것(§178).
   */
  instance_status?: string
  /**
   * 인스턴스가 가동중이 아닌데 이 전략은 **계속 감시·주문한다**는 사실 고지.
   * 비어 있지 않으면 반드시 보여줄 것.
   *
   * 고객은 인스턴스를 멈추면 매매도 멈춘다고 읽는다. '정지' 버튼을 직접 누른
   * 경우에는 실제로 전략도 함께 일시정지된다. 하지만 백엔드 재시작 뒤 상태
   * 정정으로 'stopped' 가 된 경우에는 전략이 그대로 살아 있다 — 그때 이 문장이
   * 내려온다. 안 보여주면 고객은 아무 주문도 안 나간다고 믿는다.
   */
  instance_notice?: string
  /**
   * 조건검색식(`entry_condition_type === 'finq_condition'`) 진입 전략일 때,
   * 서버가 읽어 준 **그 조건식의 이름**. 진입조건 칸은 여태 '조건검색식 충족'
   * 한 마디였고(`entry_value` 가 가격이 아니라 조건식 ID 다), 조건식을 여러 개
   * 만든 고객은 이 전략이 그중 무엇으로 사는지 알 수 없었다.
   * 구버전 서버는 이 필드를 안 준다 — 그때는 화면을 한 글자도 바꾸지 않는다.
   */
  entry_condition_name?: string
  /**
   * 그 조건식이 **지금 없는가**(삭제됐거나 규칙이 비었는가) — 서버 판정.
   * 엔진은 조건식을 못 찾으면 로그만 남기고 보류하므로
   * (`_finq_condition_met` → `return False`), 이 값이 true 인 전략은 영영 사지
   * 않는데 화면에는 '조건검색식 충족 / 감시중' 만 떠 있었다.
   */
  entry_condition_missing?: boolean
  /**
   * 위가 true 이고 **아직 진입 전**일 때 서버가 내려주는 고지 문장.
   * 비어 있지 않으면 반드시 보여줄 것. ★문구는 서버가 쓴다★ — `instance_notice`
   * 와 같은 한 벌이다. 이미 산 전략·종가매수 전략에는 서버가 내려주지 않는다.
   */
  entry_condition_notice?: string
  // #22: 마지막 주문 최종실패 사유(긴급정지 원인). 실패 이력 없으면 빈 문자열.
  last_fail_reason?: string
  /**
   * 그 거절이 **난 시각**(서버가 UTC 로 넣는다). 실패 이력이 없거나 컬럼이 생기기
   * 전의 옛 행이면 없다 — 화면은 없으면 시각을 아예 적지 않는다(§178).
   * 사유 옆에 붙일 글자는 `lib/scheduledFailAt` 의 `scheduledFailAtLabel` 한 벌이다.
   */
  last_fail_at?: string | null
  /**
   * 마지막 점검 시각·사유 — "왜 아직 안 샀는지".
   *
   * 엔진은 30초마다 조건을 평가하지만 대부분의 틱은 아무 일도 하지 않고 끝난다
   * (조건 미충족·시세 실패·매수정지 등). 이 값이 없으면 사용자는 전략이 도는지
   * 죽었는지조차 알 수 없다. 화면은 이걸 **반드시 보여줘야 한다**.
   */
  last_check_at?: string | null
  last_check_note?: string
  /**
   * 엔진 루프가 마지막으로 한 바퀴 돈 지 **몇 초** 됐는가 (서버가 센 값).
   *
   * `last_check_at` 만으로는 「엔진이 죽었는지 대기 중인지」를 가릴 수 없다 —
   * 백엔드가 글자까지 같은 점검 문장은 5분 동안 다시 쓰지 않아서(`throttle_sec=300`)
   * 장외에는 그 시각이 최대 5분 뒤처진 채 멈춘다. 이 값은 그 throttle 과 **무관하게**
   * 루프가 돌 때마다 갱신되므로, 엔진이 지금 살아 있는지를 이걸로 말한다.
   *
   * 서버가 초 단위 나이로 내려주므로 **PC 시계가 어긋나도 안 틀린다**.
   * 루프가 아직 안 돌았으면 `null` — 그때는 아무 말도 하지 않는다(지어내지 않는다).
   */
  engine_poll_age_sec?: number | null
  // #43: 매수정지(신규매수만 차단, 매도는 허용).
  buy_halted?: boolean
  /**
   * 이 전략이 **신용융자(빌린 돈)로 사는가** — `routes/scheduled_strategy.py:261`.
   *
   * ★백엔드는 진작 싣고 엔진은 진짜로 그 값으로 주문을 낸다★
   * `scheduled_strategy_engine.py:2263`·`:2991`·`:3492`
   * (`credit=bool(getattr(strategy,"use_credit",False))`). 그런데 2026-09-27 까지
   * PC 에서 이 칸을 읽는 자리는 **0곳**이었다 — 있던 한 줄(`:1919`)은 «등록 요청»
   * 타입이라 목록 응답과 무관했다. 신용융자는 이자가 붙고 반대매매가 걸리는데
   * 어느 전략이 그것인지 목록에서 알 수 없었다.
   *
   * 구버전 서버는 이 필드를 안 준다(`undefined` = 모름) — 그때는 화면이 아무 말도
   * 하지 않는다. `false` 로 가정해 「현금 매수」라고 적으면 그것이 단정이다(§178).
   * 판정·문구는 `lib/creditStrategyNote.ts` 한 곳(폰과 같은 한 벌).
   */
  use_credit?: boolean
  realized_pnl: number
  realized_pnl_pct: number
  expires_at: string | null
  user_consent_at: string | null
  note: string
  created_at: string | null
  // 2026-07: 전략매매(구 환경설정) 설정 + 차수 진행 (백엔드 _to_dict 확장)
  hold_line_pct?: number | null
  // #8 자동보유선 — 켜져 있으면 엔진이 **정규 익절·절반매도·트레일링을 평가하지 않고**
  // 이 로직이 매도를 전담한다(`scheduled_strategy_engine.py:3002~3030`, 매 폴링 `return`).
  // 백엔드는 진작 내려주고 있었는데(`routes/scheduled_strategy.py:226~231`) 이 DTO 가
  // 통째로 버려서, 목록이 저장된 `TP/SL` 만 찍어 **얼마에서 파는지를 틀리게 말했다**.
  // 문구는 `lib/autoHoldNote.ts` 한 곳(폰과 같은 한 벌).
  auto_hold_enabled?: boolean
  auto_hold_first_pct?: number | null
  auto_hold_step_pct?: number | null
  auto_hold_scale_pct?: number | null
  auto_hold_level?: number
  half_sell_pct?: number | null
  dca_max_tiers?: number
  dca_drop_pct?: number
  dca_multiplier?: number
  split_buy_count?: number
  split_buy_interval_sec?: number
  split_sell_count?: number
  split_sell_interval_sec?: number
  recursive?: boolean
  /* ★반복 한도(2026-09-28)★ 목록 응답이 진작부터 싣는다
     (`app/api/routes/scheduled_strategy.py:257` — 0 이면 만료까지 무제한).
     그런데 PC 는 이 칸을 **선언조차 안 하고 있었다** — 엔진은 이 한도에 닿으면
     청산 뒤 재진입을 그만두는데(`scheduled_strategy_engine.py:4714`) 화면은
     「반복 ON」만 적어 **다 끝난 전략과 아직 도는 전략이 한 글자도 안 달랐다**.
     판정·문구는 `lib/recursiveCycleNote.ts` 한 곳. */
  recursive_max_cycles?: number
  sell_at_close?: boolean
  buy_at_close?: boolean
  /* ★종가청산이 몇 시에 도는가★ 목록 응답이 진작부터 싣는다
     (`app/api/routes/scheduled_strategy.py:260` — 값이 없으면 `"15:20"`).
     2026-09-27 까지 PC 는 이 칸을 **목록에서 한 곳도 읽지 않았다**(있던 두 줄은
     «등록 요청» 타입과 마켓 게시본이다). `lib/sellAtCloseSaved.ts` 가 읽는다. */
  close_time_kst?: string
  dca_current_tier?: number
  dca_last_fill_price?: number
  half_sold?: boolean
  cycle_count?: number
  /* ★분할 진행분(2026-09-27)★ 엔진이 조각을 체결할 때마다 올리는 수다
     (`scheduled_strategy_engine:3566`·`:3764`). 백엔드 `_row` 가 같은 날부터 싣는다 —
     **그전 서버는 이 칸을 안 보낸다(`undefined` = 모름)**. 모르면 배지에 한 글자도
     안 적는다(§178 — 0 으로 가정하면 「아직 한 조각도 안 나갔다」는 거짓이 된다). */
  split_buy_done?: number
  split_sell_done?: number
  /** 다음 조각 실행 예정 시각(ISO) — 휴장이면 개장 뒤로 밀린다. */
  split_next_at?: string | null
}

export interface ScheduledStrategyCreateBody {
  instance_id: number
  asset_class: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures' | 'kr_futures' | 'kr_options'
  symbol: string
  symbol_name?: string
  /**
   * 이 전략이 **몇 시부터 몇 시까지 주문을 낼지**. 국내주식에만 뜻이 있다.
   * 안 보내면 백엔드 기본값 `'auto'`(`ScheduledStrategyCreate.venue`) —
   * 즉 **여태 폼이 등록한 모든 전략과 같은 값**이다. 보내는 쪽이 늘어나도
   * 안 보내는 쪽의 동작은 한 글자도 달라지지 않는다.
   *
   * 엔진은 이 값으로 접수 시간대를 가른다(`_kr_offhours_note` →
   * krx 09:00~15:30 · nxt/auto 08:00~20:00). **체결 거래소를 지정하는 값이
   * 아니다** — 실제 체결 장소는 증권사가 정한다(어댑터는 이 값을 안 받는다).
   * 고를 수 있는 값은 `lib/scheduledVenue.ts` 의 `SCHEDULED_VENUE_CHOICES`
   * 한 곳에서만 정한다(`nxt` 를 왜 빼 두었는지도 거기 적혀 있다).
   */
  venue?: 'krx' | 'nxt' | 'auto'
  //: 백엔드 등록도 지표 4종을 받는다(`scheduled_strategy.py`). 폼이 내주는
  //: 조건과 어긋나면 tsc 에서 잡힌다 — 정의는 `lib/scheduledEntry.ts` 한 곳.
  entry_condition_type: ScheduledEntryType
  entry_value?: number
  entry_size_type: 'usdt' | 'krw' | 'shares' | 'percent_balance'
  entry_size_value: number
  take_profit_pct: number
  stop_loss_pct: number
  trailing_arm_pct?: number | null
  trailing_distance_pct?: number | null
  use_market_exit?: boolean
  // 2026-07: 구 환경설정(메인전략) — 차수 물타기/보유선/절반매도/분할/반복/종가
  dca_max_tiers?: number          // 회차(limit_step) 1~10
  dca_drop_pct?: number           // 하락폭(dgap) — 직전 차수 대비 %
  dca_multiplier?: number         // 배수(multi)
  hold_line_pct?: number | null   // 보유선(holdv) — 설정 시 stop_loss 대체
  // #8 자동보유선 — 계단식 트레일링 익절(활성 시 정규 TP/절반매도 대체)
  auto_hold_enabled?: boolean
  auto_hold_first_pct?: number
  auto_hold_step_pct?: number
  auto_hold_scale_pct?: number
  half_sell_pct?: number | null   // 절반매도(target_gravity)
  split_buy_count?: number        // 분할매수 횟수(bcnt)
  split_buy_interval_sec?: number // 분할매수 간격(bsec)
  split_sell_count?: number       // 분할매도 횟수(scnt)
  split_sell_interval_sec?: number
  recursive?: boolean             // 반복매매
  /* 반복 한도(`Field(default=0, ge=0, le=100)`) — ★0 = 청산 후 만료까지 무제한★ 이다
     (엔진 `scheduled_strategy_engine.py:4898` 이 0 을 falsy 로 보아 한도 비교를 건너뛴다).
     이 칸이 ⟪타입에 없어서⟫ 전략 등록 폼이 보낼 수조차 없었다 — 2026-10-08 부터 보낸다. */
  recursive_max_cycles?: number
  sell_at_close?: boolean         // 종가매도(국내주식)
  buy_at_close?: boolean          // #42 종가매수(국내주식)
  close_time_kst?: string
  use_credit?: boolean            // 신용융자(국내주식 실계좌)
  expires_in_days?: number
  consent_accepted: boolean
  consent_signature: string
  note?: string
}

export async function getScheduledConsent() {
  return apiFetch<{ text: string }>(`/api/strategies/scheduled/consent-text`)
}
// 등록 전 종목 대조 — 등록이 거는 두 대조(자산군 모양 · 코인 상장목록)만 떼어 본다.
// 400 이 아니라 { ok, symbol, reason } 으로 오므로 종목칸 옆에 사유를 그대로 띄운다.
// ★ok=true 가 '반드시 등록된다'는 뜻은 아니다★ 사이즈·통화·인스턴스는 등록 시점에 본다.
export interface ScheduledSymbolCheckDto {
  ok: boolean
  symbol: string
  reason: string | null
}
export async function checkScheduledSymbol(assetClass: string, symbol: string) {
  return apiFetch<ScheduledSymbolCheckDto>(`/api/strategies/scheduled/check-symbol`, {
    method: 'POST',
    body: JSON.stringify({ asset_class: assetClass, symbol }),
  })
}
// 등록 전 30일 미리보기 — 실제 일봉에 이 조건을 그대로 적용한 결과.
// ★`data_source` 를 반드시 본다★ 실일봉을 못 받으면 백엔드가 mock(난수) 시계열로
// 떨어지는데, 그 숫자는 이 종목의 과거와 무관하다. 화면은 'real' 일 때만 손익을
// 보여주고 아니면 사유를 띄운다(§178 — 지어낸 수치를 결과처럼 두지 않는다).
// 진입조건은 price_below|price_above|market 만 받는다 — 'RSI 과매도'로 부르면 422.
export interface ScheduledPreviewBody {
  asset_class: string
  symbol: string
  //: 2026-08-27: 지표 4종을 전부 받는다. 백엔드 `/preview` 는 `d9e4cf18` 이후
  //: `rsi_below`·`macd_cross_up`·`ma_cross_up`·`bb_lower` 를 판정하고, 데스크톱
  //: 등록 폼도 이제 7종을 다 내준다(`lib/scheduledEntry.ts` 가 단일 정의).
  //: ★값을 쓰지 않는 조건(macd·bb·market)에는 `entry_value: 0` 을 보낸다★
  //: 0 을 보내야 백엔드 `_entry_value_guard` 가 값을 요구하지 않는다.
  entry_condition_type: ScheduledEntryType
  entry_value: number
  take_profit_pct: number
  stop_loss_pct: number
  trailing_arm_pct?: number | null
  trailing_distance_pct?: number | null
  use_market_exit?: boolean
  days?: number
}
export interface ScheduledPreviewDto {
  entry_hit: boolean
  entered_at: string | null
  entry_price: number
  exited: boolean
  exited_at: string | null
  exit_price: number
  exit_reason: string
  pnl_pct: number
  max_drawdown_pct: number
  high_after_entry: number
  days_in_position: number
  daily: Array<{ date: string; close: number; state: string }>
  candles_count: number
  /** 'real' = 실제 일봉 · 'mock' = 난수 시계열(이 종목과 무관) · 'none' = 판정 불가 */
  data_source: 'real' | 'mock' | 'none' | string
  /** `data_source === 'none'` 일 때 **왜 판정하지 못했는지**. 숫자 대신 이걸 띄운다. */
  unavailable_reason?: string
  first_date: string
  last_date: string
  note: string
}
export async function previewScheduled(body: ScheduledPreviewBody) {
  return apiFetch<ScheduledPreviewDto>(`/api/strategies/scheduled/preview`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}
export async function createScheduled(body: ScheduledStrategyCreateBody) {
  return apiFetch<ScheduledStrategyDto>(`/api/strategies/scheduled`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}
export async function listScheduled(status?: string) {
  const q = status ? `?status=${status}` : ''
  return apiFetch<ScheduledStrategyDto[]>(`/api/strategies/scheduled${q}`)
}
/**
 * 내 예약 매매 **누적 성과** (`my_scheduled_performance`).
 *
 * ★PC 가 2026-10-08 까지 이 호출을 0건 냈다★ 폰은 「예약매매」 탭 '전략 성과'
 * 카드로 진작부터 그리고 있었다(`alpha-mobile/src/api/client.ts:992`) —
 * PC 로만 쓰는 고객은 청산 누계를 볼 자리가 0곳이었다.
 * 칸의 뜻은 폰 `ScheduledPerformance` 와 **같다**(서버가 한 벌이다).
 */
export interface ScheduledPerformance {
  total_strategies: number
  closed_trades: number
  wins: number
  losses: number
  win_rate: number
  total_realized_pnl: number
  avg_realized_pnl: number
  /** 위 두 수에 섞인 모의투자(연습) 청산 건수. `null` = 계좌를 **못 갈랐다**(0건이 아니다). */
  paper_closed_trades?: number | null
  /** 그 연습분의 원화 환산 실현손익. 위와 같은 규약. */
  paper_realized_pnl?: number | null
  /** 원화 환산이 실제로 일어났을 때만 채워진다(적용 환율). 국내만 거래하면 null. */
  fx_usd_krw?: number | null
  /** 그 환율이 «시세» 였는지 — `'fallback'` 만 시세가 아니다. */
  fx_source?: string | null
  total_cycles: number
  active: number
  pending: number
  status_counts: Record<string, number>
  /**
   * 청산된 전략 중 **원화환산 손익의 최대·최소** 한 건씩(`_brief()`).
   * 2026-10-08 까지 `unknown` 이라 PC 는 읽을 수조차 없었다 — 이제
   * `scheduledExtremeRows` 가 두 줄로 그린다(폰 사본과 parity).
   * 청산이 0건이면 둘 다 `null`, 1건이면 **같은 전략**이다(한 줄로 합친다).
   */
  best_trade: ScheduledTradeBriefLike | null
  worst_trade: ScheduledTradeBriefLike | null
}
export async function scheduledPerformance() {
  return apiFetch<ScheduledPerformance>(`/api/strategies/scheduled/performance`)
}
export async function cancelScheduled(id: number) {
  return apiFetch<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}`, { method: 'DELETE' })
}
// paused → 원래 status(pending_entry/entered) 로 복귀. 서킷브레이커 정지면 실패 카운터도 리셋(백엔드 처리).
export async function resumeScheduled(id: number) {
  return apiFetch<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/resume`, { method: 'POST' })
}
// #43 일시정지(감시 중단 — 매수·매도 모두 정지)
export async function pauseScheduled(id: number) {
  return apiFetch<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/pause`, { method: 'POST' })
}
// #43 매수정지(신규매수만 차단, 매도는 계속) / 해제
export async function haltBuyScheduled(id: number) {
  return apiFetch<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/halt-buy`, { method: 'POST' })
}
export async function resumeBuyScheduled(id: number) {
  return apiFetch<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/resume-buy`, { method: 'POST' })
}

/**
 * 조건검색식 진입 전략의 **조건식만** 다른 조건식으로 갈아끼운다.
 *
 * ★왜 있는가★ 등록 뒤에 조건검색 탭에서 그 조건식을 지우면 엔진은 로그만 남기고
 * 영영 진입하지 않는다(`_finq_condition_met` → `return False`). 지금까지 화면은
 * 그 사실을 고지하면서 "전략을 **새로 등록하세요**" 라고만 말했다 — 백엔드에
 * 수정 경로가 없었기 때문이다. 이제는 조건식 하나만 다시 고르면 살아난다.
 *
 * 서버가 막는 것(400): 조건검색식 진입이 아닌 전략 · 진입을 기다리는(`pending_entry`)
 * 전략이 아닌 것 · 내 것이 아니거나 규칙이 비어 있는 조건식.
 * 응답은 목록·상세와 같은 한 벌이라 `entry_condition_name` 이 새 이름으로 온다.
 */
export async function retargetEntryCondition(id: number, conditionId: number) {
  return apiFetch<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/entry-condition`, {
    method: 'POST',
    body: JSON.stringify({ condition_id: conditionId }),
  })
}

/**
 * 이미 등록된 **국내주식** 예약 전략의 주문 접수 거래소(= 접수 시간대)를 바꾼다.
 *
 * ★왜 있는가★ `venue` 는 등록 때만 정해졌고 수정 경로가 **0건**이었다. 그런데 이 값은
 * 엔진이 몇 시까지 주문을 받는지를 가른다(krx 09:00~15:30 · nxt/auto 08:00~20:00,
 * `_kr_offhours_note` → `app/core/venues.py`). 등록 폼이 여태 이 필드를 안 보냈으므로
 * 오늘 돌고 있는 전략은 전부 `auto` 다 — 15:30 뒤에도 20:00 까지 주문을 낸다.
 * 그것을 좁히려면 고객은 **살아 있는 전략을 버리고 다시 등록**하는 수밖에 없었다.
 *
 * ★바뀌는 것은 접수 시간대 하나뿐★ 종목·수량·진입·익절·손절·만기는 그대로다.
 * 서버가 막는 것(400): 국내주식이 아닌 전략 · 이미 끝난 전략(exited·expired·cancelled).
 * 응답은 목록과 같은 한 벌이라 `venue` 가 바뀐 값으로 온다.
 */
export async function retargetScheduledVenue(id: number, venue: 'krx' | 'nxt' | 'auto') {
  return apiFetch<ScheduledStrategyDto>(`/api/strategies/scheduled/${id}/venue`, {
    method: 'POST',
    body: JSON.stringify({ venue }),
  })
}

// ── v9 WILD_SNIPER (Binance Spot ccxt 시스템 트레이딩 봇) ─────────────────────────
export interface SniperConfigDto {
  instance_id: number
  exists?: boolean
  is_testnet: boolean
  quote_currency: string
  scan_top_n: number
  min_24h_volume_usdt: number
  min_volatility_pct: number
  min_volume_ratio: number
  rsi_min: number
  rsi_max: number
  entry_price_offset_pct: number
  fill_timeout_sec: number
  initial_position_usdt: number
  max_position_usdt: number
  min_position_usdt: number
  compounding_after_trades: number
  compounding_ratio_pct: number
  take_profit_pct: number
  stop_loss_pct: number
  trailing_arm_pct: number
  trailing_distance_pct: number
  position_timeout_sec: number
  daily_loss_limit_usdt: number
  daily_max_trades: number
  poll_interval_sec: number
  scan_interval_sec: number
}

export interface SniperPositionDto {
  symbol: string
  qty: number
  entry_price: number
  high_price: number
  trailing_armed: boolean
  tp: number
  sl: number
  elapsed_sec: number
}

export interface SniperStatsDto {
  trades_total: number
  trades_win: number
  trades_loss: number
  pnl_today: number
  pnl_total: number
  win_rate: number
  /**
   * 오늘 「🔔 신호 포착」 알림이 나간 회 수와 그 종목.
   * ★옵셔널이다★ 이 칸을 안 싣는 옛 백엔드가 아직 운영에 있다 — 없는 회를 «0회» 로
   * 바꿔 말하지 않는다(`sniperSignalsTodayNote` 가 그때 줄을 안 그린다).
   */
  signals_today?: number
  signal_symbols_today?: string[]
  /**
   * 이 셈이 «언제부터» 인가 — 서버 ISO. 봇을 다시 시작하면 그 시각으로 다시 찍힌다.
   * ★옵셔널이다★ 이 칸이 없으면 화면은 구간을 적지 않고 종전 문장을 그대로 쓴다.
   */
  signals_since?: string | null
}

export interface SniperSnapshot {
  instance_id: number
  running: boolean
  halted_reason: string | null
  tracked_symbols: string[]
  positions: SniperPositionDto[]
  stats: SniperStatsDto
  /** 봇 설정 스냅샷(`SniperConfig.to_dict()`). 가격의 **견적 통화**가 여기 있다. */
  config?: {
    quote_currency?: string | null
    /** 일일 손실 한도 — 자동 정지 사유를 화면 말로 옮길 때 쓴다(`sniperHaltNotice`). */
    daily_loss_limit_usdt?: number | null
    /** 일일 최대 거래 수 — 같은 자리. */
    daily_max_trades?: number | null
  } | null
}

export interface SniperTrade {
  id: number
  symbol: string
  entry_price: number
  exit_price: number
  qty: number
  entry_at: string | null
  exit_at: string | null
  pnl_usdt: number
  pnl_pct: number
  exit_reason: string
  is_win: boolean
}

export async function getSniperConfig(instanceId: number) {
  return apiFetch<SniperConfigDto>(`/api/sniper/${instanceId}/config`)
}
export async function putSniperConfig(instanceId: number, body: Partial<SniperConfigDto>) {
  return apiFetch<SniperConfigDto>(`/api/sniper/${instanceId}/config`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}
export async function startSniper(instanceId: number) {
  return apiFetch<{ ok: boolean; snapshot: SniperSnapshot }>(`/api/sniper/${instanceId}/start`, { method: 'POST' })
}
/**
 * ★본문을 버리지 않는다 (2026-10-16 · 조각 `ᵈʳᵛ-ˢⁿᵖʳˢᵗᵖ`)★ 종전 타입은 `{ok: boolean}`
 * 하나여서 서버가 싣는 `already_stopped`(이미 멈춰 있었다)·`open_positions`(거래소에
 * 남은 포지션)를 읽는 자리가 **0곳**이었다. 판정·문구는 `lib/sniperStopResult` 한 벌이
 * 한다 — 여기서는 모양만 받는다.
 */
export async function stopSniper(instanceId: number, liquidate = true) {
  return apiFetch<{ ok: boolean } & SniperStopResultLike>(
    `/api/sniper/${instanceId}/stop?liquidate=${liquidate}`,
    { method: 'POST' },
  )
}
export async function getSniperStatus(instanceId: number) {
  // ★`last_halt`★ 레지스트리는 프로세스 메모리라 서버가 재시작되면 `snapshot` 이
  // `null` 이 된다. 그때 봇이 «스스로» 멈춰 있었다면 백엔드가 설정 행에 남겨 둔
  // 사유가 여기 실려 온다(스냅샷이 있으면 백엔드가 보내지 않는다).
  return apiFetch<{
    running: boolean
    snapshot: SniperSnapshot | null
    last_halt?: SniperLastHaltRecord | null
  }>(`/api/sniper/${instanceId}/status`)
}
export async function getSniperTrades(instanceId: number, limit = 100, offset = 0) {
  // ★`pnl_total`★ 봇 스냅샷의 `stats.pnl_total` 은 프로세스 메모리라 서버가
  // 재시작되면 0 으로 돌아간다(백엔드 `wild_sniper.py:551` — 「파일에 영속」이라
  // 적혀 있지만 그 파일에 적는 코드는 0곳이다). 청산 거래는 DB 에 전부 남으므로
  // 재시작을 넘어 사는 누적 손익은 이 응답 쪽이다. **못 잰 회차는 `null`** 이고
  // 그때는 지어내지 않는다(§178).
  return apiFetch<{
    total: number
    win_count: number
    loss_count: number
    win_rate: number
    pnl_total?: number | null
    pnl_total_measured?: boolean
    trades: SniperTrade[]
  }>(`/api/sniper/${instanceId}/trades?limit=${limit}&offset=${offset}`)
}

// ── 메인 전략 (전략매매 차수 시스템) — /api/strategy/main ─────────────────
// 백엔드 strategy_main_sub.py 의 MainStrategyCreate/Update 스키마와 1:1 대응.
// 백엔드에 없는 필드는 추가하지 않는다.

// 차수별 매도 전략 (백엔드 StepStgItem)
export interface MainStepStg {
  step: number            // 차수 (1~)
  target: number          // 목표 수익률 %
  target_gravity: number  // 목표 도달 시 분할매도 비율 %
  holdv: number           // 보유선 %
  cut: number             // 손절선 %
  ssec: number            // 매도 감시 간격(초)
  scnt: number            // 매도 감시 횟수
}

// 차수별 체결 기록 — 백엔드 엔진이 기록(qty/amount 기준 합산). 필드 유동적.
export interface MainStepData {
  step?: number
  qty?: number
  amount?: number
  price?: number
  [key: string]: unknown
}

export interface MainStrategyDto {
  id: number
  shcode: string
  hname: string
  pd_amt: number          // 차수당 투입금(원)
  dgap: number            // 차수 간 하락 간격 %
  multi: number           // 차수별 배수
  limit_step: number      // 최대 차수
  bsec: number            // 매수 감시 간격(초)
  bcnt: number            // 매수 감시 횟수
  step: number            // 현재 진행 차수
  step_data: MainStepData[]
  step_stg: MainStepStg[]
  status: string          // ready | running | stopped
  created_at: string | null
}

export interface MainStrategyCreateBody {
  shcode: string
  hname: string
  pd_amt: number
  dgap: number
  multi: number
  limit_step: number
  bsec: number
  bcnt: number
  step_stg?: MainStepStg[]
  ai_mode?: boolean
  no_consecutive_buy?: boolean
}

// PUT 수정용 — 백엔드 MainStrategyUpdate (shcode 변경 불가)
export type MainStrategyUpdateBody = Partial<
  Pick<MainStrategyCreateBody, 'hname' | 'pd_amt' | 'dgap' | 'multi' | 'limit_step' | 'bsec' | 'bcnt' | 'step_stg'>
>

export interface MainStrategyStatusResp {
  ok: boolean
  strategy_id: number
  status: string
  current_step: number
  limit_step: number
  step_data: MainStepData[]
  holding: { qty: number; avgPrice: number; totalAmount: number }
}

export async function listMainStrategies() {
  return apiFetch<{ ok: boolean; total: number; strategies: MainStrategyDto[] }>('/api/strategy/main')
}

// ── 국내주식 실캔들 (2026-07 — ChartPanel 가짜 캔들 제거용) ──────────────────
// 백엔드 GET /api/market/chart/{code}?period=1W|1M|3M|1Y — FDR 실일봉(가짜 생성 금지)
export interface MarketCandle {
  date: string      // 'YYYY-MM-DD'
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export async function fetchMarketChart(code: string, period: '1W' | '1M' | '3M' | '1Y') {
  return apiFetch<MarketCandle[]>(`/api/market/chart/${encodeURIComponent(code)}?period=${period}`)
}

// ── 국내주식 호가 (멀티호가창용) ─────────────────────────────────────────────
// 백엔드 GET /api/market/orderbook/{code} — 현재가는 항상 실데이터(FDR/bridge),
// 10단계 호가는 bridge 연결 시에만(합성 금지 §178). asks/bids 빈 배열이면 현재가만.
export interface StockOrderbookLevel {
  price: number
  quantity: number
}
export interface StockOrderbook {
  stock_code: string
  stock_name: string
  current_price: number
  asks: StockOrderbookLevel[]
  bids: StockOrderbookLevel[]
  stale?: boolean   // #11 마지막 정규장 호가 스냅샷(장마감/미수신)일 때 true
  // ★200 인데 단계가 0 일 때 «왜» 비었는지★ 백엔드가 실어 보내는 사유다
  // (`schemas.OrderbookResponse.orderbook_notice`, 2026-09-17). 값이 있으면 `null` 이다.
  // 여태 화면은 이 칸을 안 읽고 제 문구(`NO_BOOK_NOTE_KR`)로 뭉뚱그렸다 — 그 문구는
  // 「키움 브리지 연결을 확인해주세요」라 **브리지가 애초에 없는 클라우드 고객**에게
  // 있지도 않은 것을 확인하라고 시킨다.
  orderbook_notice?: string | null
  //: `bridge` · `kis` · `snapshot` · `none` — 호가를 어디서 얻었나.
  orderbook_source?: string
  // ★그 «현재가» 는 어디서 왔나★ `bridge`(키움 체결가) · `fdr_daily`(FinanceDataReader
  // 일봉 종가 — 마지막 거래일 값이지 지금 값이 아니다). 백엔드가 `45ea0cc96` 부터 싣는다
  // (`schemas.OrderbookResponse.price_source`). 칸이 없는 옛 서버면 `undefined` 다 —
  // 그때는 아무 말도 하지 않는다(모르는 것을 「실시간 아님」이라 단정하지 않는다).
  price_source?: string
  // ★그 스냅샷이 «언제» 것인가★ 백엔드가 실호가를 받아 둔 시각(UTC ISO-8601, 오프셋
  // 포함 — `new Date()` 가 그대로 읽는다). `stale` 인 회에만 온다. 종전에는 이 칸이
  // 없어서, 프로세스가 안 죽으면 **며칠 전 호가**도 방금 받은 것과 같은 얼굴로 왔다.
  // 시각을 모르는 스냅샷(이 칸이 생기기 전 서버)은 `null`/없음 — 그때는 말하지 않는다.
  orderbook_saved_at?: string | null
}

// ★실패 사유를 버리지 않는다★ 예전에는 `apiFetch` 가 `!ok` 를 통째로 `throw` 했고,
// 멀티호가(`MultiOrderbook.tsx`)의 `catch` 는 그 예외를 버리고 `state:'error'` 만 냈다.
// 그래서 셀은 원인과 무관하게 **'시세 연결 안 됨' 한 마디만** 했다 — 같은 화면의 코인
// 셀은 같은 자리에서 `orderbookFailCellText` 로 사유를 갈라 말하는데 주식만 남아 있었다.
// 고객이 할 수 있는 조치가 사유마다 다르다:
//   · 로그인이 만료됐다        → 다시 로그인한다(기다려도 안 풀린다)
//   · 서버가 옛 빌드다         → 기다려도 안 된다(서버 배포가 답이다)
//   · 인터넷이 끊겼다          → 내 네트워크를 본다
//   · 서버가 현재가를 못 받았다 → 기다리면 된다
// ★이 라우트는 코인과 달리 **인증이 필요하다**★ `market.py:174` 이
// `Depends(get_current_user)` 다. 그래서 코인 호가에는 없는 `auth` 갈래가 있다 —
// 세션이 만료된 고객에게 '연결 안 됨' 이라고 말하면 브리지·네트워크를 뒤지게 된다.
export type StockOrderbookFailure =
  // 라우트가 없다(404) — 서버가 옛 빌드다. 기다려도 풀리지 않는다.
  | { ok: false; reason: 'not_deployed' }
  // 서버까지 닿지 못했다(네트워크·타임아웃). `detail` 은 `timedFetch` 가 만든 문구다.
  | { ok: false; reason: 'unreachable'; detail?: string }
  // 401 — refresh 재발급까지 실패했다. 다시 로그인해야 한다.
  | { ok: false; reason: 'auth' }
  // 서버가 응답은 했지만 오류다(500 등).
  | { ok: false; reason: 'server_error'; status: number }
  // 서버가 '시세를 못 받았다' 고 말했다(503 + detail). 지어내지 않고 그대로 전한다.
  | { ok: false; reason: 'no_source'; detail?: string }

export type StockOrderbookResult =
  | { ok: true; book: StockOrderbook }
  | StockOrderbookFailure

export async function fetchStockOrderbookResult(code: string): Promise<StockOrderbookResult> {
  const path = `/api/market/orderbook/${encodeURIComponent(code)}`
  let res: Response
  try {
    res = await rawFetch(path)
  } catch (e) {
    const detail = (e instanceof Error && e.message.trim()) ? e.message.trim() : undefined
    return { ok: false, reason: 'unreachable', detail }
  }
  // 401 → refresh 로 재발급 후 1회 재시도. `apiFetch` 와 **같은 정책**이다 —
  // 여기서만 다르면 이 호출만 조용히 로그아웃된 것처럼 굴게 된다.
  if (res.status === 401 && getRefreshToken()) {
    if (await tryRefreshToken()) {
      try {
        res = await rawFetch(path)
      } catch (e) {
        const detail = (e instanceof Error && e.message.trim()) ? e.message.trim() : undefined
        return { ok: false, reason: 'unreachable', detail }
      }
    }
  }
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'auth' }
  if (res.status === 404) return { ok: false, reason: 'not_deployed' }
  if (res.status === 503) {
    // 백엔드가 이유를 적어 보낸 경우다(`market.py:203` "시세 데이터 연결 안 됨 (현재가)").
    // 못 읽으면 없는 대로 둔다 — 우리가 지어내지 않는다(§178).
    let detail: string | undefined
    try {
      const body = await res.json() as { detail?: unknown }
      if (typeof body?.detail === 'string' && body.detail.trim()) detail = body.detail.trim()
    } catch { /* 본문이 JSON 이 아니면 사유 없음 */ }
    return { ok: false, reason: 'no_source', detail }
  }
  if (!res.ok) return { ok: false, reason: 'server_error', status: res.status }
  let book: StockOrderbook
  try {
    book = await res.json() as StockOrderbook
  } catch {
    return { ok: false, reason: 'server_error', status: res.status }
  }
  return { ok: true, book }
}

// 사유가 필요 없는 호출부용 얇은 껍데기 — 반환 계약(성공 시 `StockOrderbook`,
// 실패 시 `throw`)은 예전 그대로다. `OrderBook.tsx` 등 기존 호출부는 0줄 변경.
export async function fetchStockOrderbook(code: string): Promise<StockOrderbook> {
  const r = await fetchStockOrderbookResult(code)
  if (r.ok) return r.book
  throw new Error(`/api/market/orderbook/${code} → ${r.reason}`)
}

// ── 테마 순위 (테마매매 탭용) ────────────────────────────────────────────────
// 백엔드 GET /api/market/themes?page=N — 네이버 금융 테마 크롤링(무료·무키 실데이터).
// GET /api/market/themes/{no} — 테마 소속 종목. 크롤링 실패 시 빈 배열(가짜 금지).
export interface ThemeItem {
  no: number
  name: string
  change_pct: number
  up_count: number
  flat_count: number
  down_count: number
  rank: number
}
export interface ThemeStock {
  code: string
  name: string
  price: number
  change_pct: number
  volume: number
}
export interface ThemeDetail {
  no: number
  name: string
  change_pct: number
  stocks: ThemeStock[]
}

export async function fetchThemes(page = 1) {
  return apiFetch<ThemeItem[]>(`/api/market/themes?page=${page}`)
}

export async function fetchThemeStocks(no: number) {
  return apiFetch<ThemeDetail>(`/api/market/themes/${no}`)
}

// ── 종목 재무지표 / 뉴스 / 공시 (재무패널용) ─────────────────────────────────
// 백엔드 GET /api/market/financials|news|disclosures/{code} — 네이버 금융 실데이터.
// 재무 숫자는 파싱 실패 시 null(0/가짜 금지 §178). 뉴스/공시는 제목·시간·출처·링크만.
export interface Financials {
  code: string
  name: string
  per: number | null
  eps: number | null
  pbr: number | null
  bps: number | null
  dividend_yield: number | null
  market_cap: number | null  // 억원 단위
  roe: number | null
}
export interface StockNewsItem {
  title: string
  datetime: string
  source: string
  url: string
}
export interface StockDisclosureItem {
  title: string
  date: string
  source: string
  url: string
}

export async function fetchFinancials(code: string) {
  return apiFetch<Financials>(`/api/market/financials/${encodeURIComponent(code)}`)
}
export async function fetchStockNews(code: string, limit = 10) {
  return apiFetch<StockNewsItem[]>(`/api/market/news/${encodeURIComponent(code)}?limit=${limit}`)
}
export async function fetchStockDisclosures(code: string, limit = 10) {
  return apiFetch<StockDisclosureItem[]>(`/api/market/disclosures/${encodeURIComponent(code)}?limit=${limit}`)
}

// ── 테마 AI 분석 (테마매매 우측 상단) ────────────────────────────────────────
// 백엔드 GET /api/market/themes/{no}/insight — 실데이터(테마 종목·등락) 기반 분석.
// source='ai'면 LLM 생성, 'data'면 실데이터 규칙 요약(둘 다 가짜 예측 아님).
export interface ThemeInsight {
  no: number
  name: string
  summary: string          // 이 테마가 왜 움직이는지 한두 문단
  reasons: string[]        // 핵심 근거 불릿
  source: 'ai' | 'data'
}
export async function fetchThemeInsight(no: number) {
  return apiFetch<ThemeInsight>(`/api/market/themes/${no}/insight`)
}

// ── 종목 AI 종합분석 (StockInfoBar → AIStockAnalysisModal) ────────────────────
// 백엔드 POST /api/ai/stock-analysis (AI백엔드 트랙 동시개발) — 실지표/재무/호가 기반
// '서술형 분석'. ⚠️ §178 매수추천·투자자문·수익보장 아님. source='rule'이면 AI 미연동
// 규칙기반 요약(가짜 예측 금지). 하위 필드 구조는 백엔드 확정 전이라 방어적으로 unknown 처리
// (모달이 문자열/객체/배열을 모두 안전하게 렌더). 응답 필드는 임의 확장 금지.
export interface AIStockAnalysis {
  code: string
  name: string
  technical?: unknown        // 기술적 분석 (문자열 서술 또는 지표 맵)
  fundamental?: unknown      // 기본적·재무 (문자열 서술 또는 지표 맵)
  orderbook?: unknown        // 호가 (문자열 요약 또는 레벨 맵)
  ai_comment?: string        // AI 종합 코멘트 (서술형)
  source?: 'ai' | 'rule' | string  // 'rule'=AI 미연동 규칙기반
  disclaimer?: string        // 백엔드가 내려주는 고지 문구(없으면 프론트 기본값)
  /** 이 분석이 **실제로 본** 시장(2026-09-03). 구버전 백엔드면 없다. */
  source_market?: AnalysisSourceMarket
  /** 이 분석이 **실제로 쓴** 관점(렌즈)(2026-10-17). 빈값·미지원이면 null, 구버전이면 없다. */
  perspective?: { id: string; label: string } | null
}

// POST /api/ai/stock-analysis — code 필수, name/asset 은 참고용. 실패 시 throw(모달이 에러 표시).
//
// ★`assetClass`·`symbol`·`exchange` 는 글로벌(USDT) 인스턴스가 싣는다★
// 종전에는 `asset`('stock'|'coin') 만 보냈고, 백엔드 모델에는 그 이름이 없어
// **통째로 버려졌다**(`ai_stock_analysis.py` 는 `asset_class` 를 받는다). 그래서
// 바이낸스/바이비트 USDT 계좌에서도 코드 모양으로만 추론돼 업비트 원화 마켓이
// 분석됐다. 이제 계좌의 자산군과 ccxt 심볼·거래소를 실어, 백엔드가 그 거래소의
// 공개 실데이터를 본다. 심볼 모양은 시세바·차트·호가창이 쓰는 것과 같은
// `toCcxtSymbol` 결과다 — 새로 만들지 않는다.
export async function fetchStockAnalysis(
  code: string,
  opts?: {
    name?: string
    asset?: 'stock' | 'coin'
    /** 계좌 자산군 원본('crypto'|'spot'|'futures'|주식). 백엔드가 시장을 고른다. */
    assetClass?: string | null
    /** ccxt 통일 심볼 — 글로벌만. 'BTC/USDT' · 'BTC/USDT:USDT'. */
    symbol?: string | null
    /** ccxt 거래소 id — 글로벌만. 'binance' · 'bybit' … */
    exchange?: string | null
    /** 분석 관점(렌즈) id — `lib/analysisPerspective.ts`. 빈값이면 기본 종합분석. */
    perspective?: string | null
  },
) {
  return apiFetch<AIStockAnalysis>('/api/ai/stock-analysis', {
    method: 'POST',
    body: JSON.stringify({
      code,
      name: opts?.name,
      asset: opts?.asset,
      asset_class: opts?.assetClass ?? undefined,
      symbol: opts?.symbol ?? undefined,
      exchange: opts?.exchange ?? undefined,
      perspective: opts?.perspective ?? undefined,
    }),
  })
}

// ── 포트폴리오 AI 조언 (통합 대시보드) ──────────────────────────────────────
// 백엔드 POST /api/ai/portfolio-advice — 실보유(holdings) 기반 성향 분석·배분 조언.
// 데이터 없으면 빈/안내. 가짜 수익예측 금지.
export interface PortfolioAdviceReq {
  holdings: Array<{ name: string; asset_class: string; value: number; pnl_pct: number }>
  total: number
}
export interface PortfolioAdvice {
  tendency: string         // 투자 성향 (예: 공격형/균형형/방어형)
  summary: string          // 종합 코멘트
  suggestions: string[]    // 배분/리밸런싱 제안 (참고용)
  risk_level: string       // 위험도 (낮음/보통/높음)
  source: 'ai' | 'data'
}
export async function fetchPortfolioAdvice(body: PortfolioAdviceReq) {
  return apiFetch<PortfolioAdvice>('/api/ai/portfolio-advice', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function createMainStrategy(body: MainStrategyCreateBody) {
  return apiFetch<{ ok: boolean; id: number; strategy: MainStrategyDto }>('/api/strategy/main', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function updateMainStrategy(id: number, body: MainStrategyUpdateBody) {
  return apiFetch<{ ok: boolean; strategy: MainStrategyDto }>(`/api/strategy/main/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}

// start 는 body 없이 호출 — 빈 객체({})를 보내면 백엔드가 기본값으로
// 기존 설정을 덮어쓰므로(모델 기본값 병합) 반드시 body 를 생략한다.
export async function startMainStrategy(id: number) {
  return apiFetch<{ ok: boolean; status: string; message: string }>(`/api/strategy/main/${id}/start`, {
    method: 'POST',
  })
}

export async function stopMainStrategy(id: number) {
  return apiFetch<{ ok: boolean; status: string; message: string }>(`/api/strategy/main/${id}/stop`, {
    method: 'POST',
  })
}

export async function getMainStrategyStatus(id: number) {
  return apiFetch<MainStrategyStatusResp>(`/api/strategy/main/${id}/status`)
}

// 전략 등록/변경 후 각 패널(StrategyPanel/StrategyRunList)이 즉시 재조회하도록 브로드캐스트
export function emitStrategyRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('alpha:strategy-refresh'))
  }
}

// ── 코인 거래소 API 키 ──────────────────────────────────────────
export interface ExchangeKeyRequest {
  exchange: 'upbit' | 'bithumb' | 'coinone'
  access_key: string
  secret_key: string
}

// ★타입을 서버에 맞춰 옮겼다★ 예전 `has_key`·`updated_at` 은 서버에 없는 필드였다
// (`crypto.py:252` 는 `exchange`·`access_key_hint`·`created_at` 을 준다).
// 응답 해석·빈 상태 판정은 순수 모듈이 갖는다 — `lib/exchangeKeyList.ts`.
export type { ExchangeKeyEntry } from '../lib/exchangeKeyList'

export async function saveExchangeKey(req: ExchangeKeyRequest) {
  return apiFetch<{ ok: boolean; message: string }>('/api/crypto/exchange-key', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

// ★서버는 배열이 아니라 `{ok:true, keys:[…]}` 를 준다★ 여기서 그것을 배열로 받아
// 그대로 넘겼기 때문에 화면의 `registered.length > 0` 이 **언제나 false** 였고,
// 「등록된 거래소」와 [삭제] 가 한 번도 뜨지 않았다. 언랩은 순수 모듈이 한다.
export async function listExchangeKeys(): Promise<ExchangeKeyEntryT[]> {
  return parseExchangeKeyList(await apiFetch<unknown>('/api/crypto/exchange-key'))
}

export async function deleteExchangeKey(exchange: string) {
  return apiFetch<{ ok: boolean }>(`/api/crypto/exchange-key/${exchange}`, { method: 'DELETE' })
}

// ── 입출금 내역 (잔고 대시보드) ──────────────────────────────────
// GET /api/transfers — 전체 인스턴스의 입금/출금 내역 통합 (READ-ONLY 조회 전용)

export interface TransferItem {
  instance_id: number
  instance_name: string
  exchange: string
  type: 'deposit' | 'withdrawal'
  currency: string
  amount: number
  fee: number
  status: string
  timestamp: string // UTC ISO8601
  tx_id: string
}

export interface TransferInstanceStatus {
  instance_id: number
  instance_name: string
  exchange: string
  supported: boolean
  reason: string | null // 미지원 사유 (supported=false 일 때)
  count: number
  error: string | null // 지원 어댑터의 조회 오류 (가짜 데이터 대신 정직 표기)
}

export interface TransferHistoryResp {
  transfers: TransferItem[]
  instances: TransferInstanceStatus[]
  count: number
  server_time: string
}

// limit 은 라우트가 1~500 으로 받는다(transfers.py:110 `Query(100, ge=1, le=500)`).
// 안 넘기면 파라미터 자체를 안 붙여 서버 기본값(100)을 그대로 쓴다 — 종전 호출과 같다.
export async function fetchTransferHistory(instanceId?: number, days = 30, limit?: number) {
  const params = new URLSearchParams()
  params.set('days', String(days))
  if (instanceId != null) params.set('instance_id', String(instanceId))
  if (limit != null) params.set('limit', String(limit))
  return apiFetch<TransferHistoryResp>(`/api/transfers?${params.toString()}`)
}

// ── 커뮤니티 (익명 + AI 애널리스트) — 2026-07 ────────────────────────────────
// 백엔드 app/api/routes/community.py 와 1:1. 응답 필드는 _post_dto/_comment_dto 와 동일
// (임의 확장 금지). 읽기(list/detail)는 공개(인증 불요), 쓰기(작성·댓글·좋아요·신고·삭제)는
// 로그인 필요 → apiFetch 가 Bearer 자동 첨부. 닉네임은 서버가 익명 자동 생성(사용자 노출 X).
// 모바일 alpha-mobile/src/api/client.ts 의 Community* 타입과 동일 데이터모델.
export interface CommunityPost {
  id: number
  nickname: string
  category: string
  symbol: string
  title: string
  content: string
  like_count: number
  comment_count: number
  is_ai: boolean
  created_at: string | null
}

export interface CommunityComment {
  id: number
  nickname: string
  content: string
  is_ai: boolean
  created_at: string | null
}

export interface CommunityListResp {
  total: number
  page: number
  posts: CommunityPost[]
}

export interface CommunityPostDetail extends CommunityPost {
  comments: CommunityComment[]
}

export interface CommunityCreateBody {
  category: string
  symbol?: string
  title: string
  content: string
}

// GET /api/community/posts — 공개. category='전체'면 필터 생략, symbol 은 종목 태그 필터.
export async function listCommunityPosts(
  params?: { category?: string; symbol?: string; page?: number },
) {
  const q = new URLSearchParams()
  if (params?.category && params.category !== '전체') q.set('category', params.category)
  if (params?.symbol) q.set('symbol', params.symbol)
  if (params?.page) q.set('page', String(params.page))
  const qs = q.toString()
  return apiFetch<CommunityListResp>(`/api/community/posts${qs ? `?${qs}` : ''}`)
}

// GET /api/community/posts/{id} — 공개. 글 전문 + 댓글(AI 자동댓글 포함).
export async function getCommunityPost(id: number) {
  return apiFetch<CommunityPostDetail>(`/api/community/posts/${id}`)
}

// GET /api/account/summary — 내 계좌 손익 요약(서버 집계, §178 실데이터).
//   커뮤니티 '자랑' 수익률 첨부(#34)에 사용. 당일/누적 손익률을 그대로 노출.
export interface AccountSummary {
  total_asset?: number
  total_profit?: number
  total_profit_rate?: number
  daily_profit?: number
  daily_profit_rate?: number
}
/**
 * ★사유를 삼키지 않는다 (2026-09-23, 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵃ`)★
 *
 * 종전에는 `catch { return null }` 로 예외를 **인자로 받지도 않고** 버렸다.
 * 부르는 자리는 커뮤니티 글쓰기의 [오늘/누적 수익률 첨부] **한 곳뿐**인데
 * (`components/community/CommunityWriteModal.tsx:58` — `git grep` 으로 셌다),
 * 그 자리는 `null` 을 받으면 갈래를 가리지 않고 늘 「수익 정보를 불러올 수
 * 없습니다」 한 줄만 띄웠다.
 *
 * ★버려지던 것에 무엇이 섞여 있었나(소스로 셌다)★ 이 라우트는 로그인이 필요하다
 * (`app/api/routes/account.py:274` — `Depends(get_current_user)`). `apiFetch` 는
 * 실패를 늘 `` `<경로> → <상태코드>: <본문>` `` 으로 던지므로 여기서 사라지던 것은
 * ⑴ 401 의 한국어(`deps.py` 의 셋은 전부 한국어다) ⑵ 토큰이 없을 때의
 * 403 `Not authenticated`(PC 는 토큰이 없으면 헤더를 아예 안 붙인다)
 * ⑶ 서버에 닿지 못한 회의 갈래 — **셋 다 고객이 할 일이 다르다.**
 *
 * ★부르는 자리에는 이미 사유를 싣는 길이 있었다★ 같은 함수의 `catch (e)` 가
 * `apiErrorText(e, …)` 로 말을 짓는데, 여기서 삼켜 **그 갈래에 한 번도 닿지 않았다.**
 *
 * ★`null` 갈래는 남겨 둔다★ 서버가 2xx 로 `null` 본문을 준 회다 — 그때는 잰 것이
 * 없으므로 종전 문장을 그대로 쓴다(없는 사유를 지어내지 않는다, §178).
 */
export async function fetchAccountSummary(): Promise<AccountSummary | null> {
  return await apiFetch<AccountSummary | null>('/api/account/summary')
}

// ── 일별 실현손익 30일 — GET /api/account/profit ──────────────────────────────
// ★§178★ 수익추이 차트는 **반드시** 이걸 쓴다. 과거 ProfitTrendChart 는
// `Math.random()` 으로 30일 손익 곡선을 만들어 고객 본인 실적처럼 그렸다
// (게다가 -0.38 오프셋이라 평균이 양수로 편향 = '수익 나는 것처럼' 보였다).
// 백엔드는 예약매매 청산 realized_pnl 실데이터만 집계하고, 청산이 없으면
// 랜덤이 아니라 정직한 0(빈 상태)을 돌려준다.
export interface ProfitRecord {
  date: string           // YYYY-MM-DD (★KST 날짜★ — UTC 아님)
  profit: number         // 당일 실현손익(원)
  profit_rate: number    // 당일 수익률(%)
  cumulative: number     // 누적 실현손익(원)
  // 그 날 외화(미국주식·선물) 실현손익을 원화로 환산했을 때의 적용 환율.
  // 환산이 없던 날은 null/undefined → ★환율 문구를 붙이지 말 것★.
  // (없는 환산을 밝히면 그것도 거짓이다 — 일일 다이제스트와 같은 규칙)
  fx_usd_krw?: number | null
  /**
   * 위 환율을 **어디서 얻었는지**. `'env'|'live'|'cache'|'fallback'`.
   * `'fallback'` 은 원/달러를 아무 데서도 못 구해 하드코딩 상수(1,350)를 쓴 것이라
   * **시세가 아니다** — 그 값을 「적용 환율」이라 부르면 검산이 어긋난다(§178).
   *
   * ★구버전 백엔드는 이 필드를 안 준다 — 그때는 종전대로 환율을 그대로 낸다★
   * (`LifetimeRealized.fx_source` 와 같은 어휘·같은 규칙이다.)
   */
  fx_source?: string | null
  /**
   * 그 날 **청산 건수**. `paper_exit_count` 를 **포함**한 전체 건수다.
   *
   * ★`profit === 0` 은 「청산이 없었다」가 아니다★ 본전에 청산했거나(수수료 0 인
   * 모의 체결) 백엔드의 `realized_pnl` 이 아직 NULL 인 행은 금액 0 으로 접힌다 —
   * 그래도 청산은 일어났다. 금액만 보고 「이 집계 구간에는 청산이 없습니다」라고
   * 적으면 거짓이다(§178 · `windowHasExits`).
   *
   * ★구버전 백엔드는 이 필드를 안 준다★ 그때는 `undefined` 이고 화면은 종전
   * 판정(금액)으로 돌아간다 — 한 글자도 바뀌지 않는다.
   */
  exit_count?: number | null
  /**
   * 그 날 실현손익(`profit`) 중 **모의투자 계좌**에서 난 몲과 그 청산 건수.
   *
   * ★빼는 값이 아니다 — 갈라 밝히는 값이다★ `profit` 에는 이 몲이 **그대로 들어
   * 있다**(백엔드가 빼지 않는다). 화면은 숫자를 고치지 말고 「… 중 모의투자 청산
   * N건 · ±X원 포함」 한 줄을 덧붙인다(`todayPaperNote`).
   *
   * ★구버전 백엔드는 둘 다 안 준다 · 가르지 못한 날은 `null` 이다★ 그때 「0건」 이라
   * 말하면 그게 새 거짓말이다 — 한 글자도 내지 않는다(§178).
   */
  paper_profit?: number | null
  paper_exit_count?: number | null
  /**
   * 그 날 `profit` 에 섞인 **증권사가 체결을 아직 확인해 주지 않은 청산** 건수와,
   * 그 사실을 밝히는 **서버가 지은 한 줄**.
   *
   * ★빼는 값이 아니다 — 갈라 밝히는 값이다★ `profit` 에는 그 손익이 **그대로 들어
   * 있다**(백엔드가 빼지 않는다 · `paper_profit` 과 같은 규약). 실전 엔진은 매도가
   * **접수(ack)만 된** 회에도 행을 청산으로 닫고 `realized_pnl` 을 ⟪그 시점 현재가⟫
   * 로 적으므로, 뒤에 진짜 체결가가 확인되면 그 날 금액이 바뀐다.
   *
   * ★문장을 화면이 짓지 않는다★ `unconfirmed_notice` 를 **글자 그대로** 그린다 —
   * 건수를 보고 화면이 글자를 지으면 전 기간 카드(`realized_notice`)·폰 「통합
   * 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 코파일럿과 갈린다.
   *
   * ★구버전 백엔드는 둘 다 안 준다★ 그때는 `undefined` 이고 화면은 **0픽셀**이다 —
   * 「확정됐습니다」로 바꿔 적지 않는다(§178).
   */
  unconfirmed_exits?: number | null
  unconfirmed_notice?: string | null
  /**
   * 그 **창 전체**(최근 N일)·**이번달**(그 달 1일~오늘) 합계에 섞인 같은 건수와
   * 그 사실을 적은 문장(`window_*`·`month_*`). ★창의 모든 레코드에 같은 값이
   * 실린다★ — 이 응답은 평면 배열이라 ⟪창 수준의 칸⟫ 을 둘 봉투가 없다.
   * 문장을 화면이 짓지 않는다(`windowUnconfirmedNote`·`monthUnconfirmedNote`).
   * ★구버전 백엔드는 넷 다 없다★ — 그때 두 줄은 0픽셀이다(§178).
   */
  window_unconfirmed_exits?: number | null
  window_unconfirmed_notice?: string | null
  month_unconfirmed_exits?: number | null
  month_unconfirmed_notice?: string | null
}

/**
 * 못 받은 회의 **까닭까지** 들고 돌아온다 (2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ²′).
 *
 * ★왜 `null` 하나로는 모자랐나★ 여기가 `catch { return null }` 로 사유를 통째로
 * 삼키는 바람에, 이 질의를 쓰는 두 화면(매매 › 수익추이 · 수익현황)이 **무슨 일이
 * 있었는지 모른 채** 「네트워크·로그인 상태를 확인해 주세요」라고 원인을 골라
 * 단정하고 있었다 — 세션이 만료된 날에도, 서버가 500 을 낸 날에도 같은 말이었다.
 */
export interface ProfitHistoryOutcome {
  /** 받은 레코드. 못 받았으면 `null` — **빈 배열과 다르다**(그건 「집계 0줄」이다). */
  rows: ProfitRecord[] | null
  /** 못 받은 까닭 한 문장. 받은 회는 `null`. 화면은 이 말을 **그대로** 옮긴다(§178). */
  reason: string | null
}

/**
 * 아무도 사유를 안 준 회(본문 없는 500 등)에 쓰는 **자리표시자**.
 * 화면 문장은 부르는 쪽이 앞에 붙인다 — `apiErrorText` 의 ⑵ 꼴 그대로다.
 */
export const PROFIT_HISTORY_NO_REASON = '알 수 없는 오류'

// 실패 시 `rows: null` + `reason` — 호출부는 **난수로 대체하지 말고** 빈 상태 + 사유를 표시할 것.
//
// `days` 는 집계 창 길이(오늘 포함). 생략하면 서버 기본 30 — 종전과 같은 요청이다.
// ★구버전 백엔드는 이 질의를 무시하고 30 일을 준다★ 그래도 안전하다 — 호출부는
// 요청한 길이를 믿지 않고 **받은 레코드의 날짜**로 무엇을 덮었는지 판정한다
// (`realizedProfitSummary`). 짧게 왔으면 그 사실이 화면에 그대로 나온다.
export async function fetchProfitHistory(days?: number): Promise<ProfitHistoryOutcome> {
  const q = days && Number.isFinite(days) ? `?days=${Math.round(days)}` : ''
  try {
    return { rows: await apiFetch<ProfitRecord[]>(`/api/account/profit${q}`), reason: null }
  } catch (e) {
    return { rows: null, reason: apiErrorText(e, PROFIT_HISTORY_NO_REASON) }
  }
}

// GET /api/account/profit/lifetime — **창을 두지 않은** 전 기간 누적 실현손익(원화).
//
// ★왜 별도 호출인가★ `/api/account/profit` 의 `cumulative` 는 받은 창의 시작에서
// 0 으로 놓고 누적한 값이라 **전 기간 누계가 아니다**. 창 밖의 과거는 그 응답
// 어느 필드에도 없어서 화면이 만들 수 없다.
//
// ★구버전 백엔드는 이 경로가 없어 404 를 낸다 — 그때는 `null`★ 호출부는 카드를
// 아예 그리지 않는다. 없는 값을 0 으로 말하지 않는다(§178).
export interface LifetimeRealized {
  /** 원화 환산 합계. `exit_count === 0` 이면 '0원을 벌었다'가 아니라 빈 상태다. */
  realized: number
  exit_count: number
  /**
   * 위 합계 중 **모의투자 계좌**에서 난 몫. ★합계에서 빠져 있지 않다 — 그 안에
   * 들어 있다★ 모의투자도 고객이 한 일이라 빼면 화면에서 사라진다.
   * ★`null` 은 0건이 아니다★ 서버가 계좌를 **가르지 못한** 경우라, 그때 화면은
   * 종전과 같이 아무 말도 하지 않는다(§178).
   */
  paper_realized?: number | null
  paper_exit_count?: number | null
  /** 청산 시각이 기록된 건들의 처음/마지막 날(KST). 그런 건이 없으면 null. */
  first_exit_date?: string | null
  last_exit_date?: string | null
  /** 청산 시각이 없어 위 구간 밖에 있는 건수. 합계에는 **포함**돼 있다. */
  undated_count?: number
  /**
   * 위 합계에 섞인 ★증권사가 체결을 아직 확인해 주지 않은 청산★ 건수.
   *
   * ★합계에서 빠져 있지 않다 — 그 안에 들어 있다★(`paper_realized` 와 같은 규약)
   * 확정되면 `realized` 가 바뀔 수 있다.
   *
   * ★문장은 서버가 짓는다 — 화면이 건수를 보고 글자를 지으면 안 된다★ 같은 사실을
   * 폰 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 코파일럿 넷이 서버 문장으로
   * 적고 있어(`summary.today_pnl_notice`), 여기서 따로 지으면 또 갈린다.
   *
   * ★구버전 백엔드는 이 셋을 안 준다★ 그때는 종전대로 한 글자도 안 그린다(§178).
   */
  unconfirmed_exits?: number
  realized_confirmed?: boolean
  realized_notice?: string
  /** 외화 청산을 실제로 환산했을 때의 적용 환율. 환산이 없으면 null. */
  fx_usd_krw?: number | null
  /**
   * 위 환율이 **어디서 온 값인가** — `'env' | 'live' | 'cache' | 'fallback'`.
   *
   * ★`'fallback'` 은 시세가 아니다★ 백엔드가 원/달러를 아무 데서도 못 구했을 때
   * 쓰는 하드코딩 상수(`FALLBACK_RATES`)다. 그 값으로 환산한 원화 금액을
   * 「1 USD=N원 으로 환산했습니다」라고 말하면 상수를 시세라고 말한 것이 된다(§178).
   *
   * ★구버전 백엔드는 이 필드를 안 준다 — 그때는 종전대로 환율을 그대로 낸다★
   * 없는 근거로 이미 보여 주던 것을 지우지 않는다.
   */
  fx_source?: string | null
}

/**
 * 전 기간 누적 실현손익.
 *
 * ★`onError` 는 `fetchAIScan` 과 같은 이유다(2026-09-27, 조각 `ᵈʳᵛ-h⁴ᵐ¹ˡᶠ`)★
 * 이 함수는 예외를 **인자로 받지도 않고** `null` 로 접어 버렸다. 그래서 「청산이
 * 한 건도 없다」와 「물어보지도 못했다」가 화면에서 **같은 그림**이었고, 창 안에
 * 청산이 없는 회에 화면이 「아직 실현손익이 없습니다.」라고 **단언**했다 —
 * 1년 전에 청산한 고객에게 그 말은 거짓이다(§178).
 *
 * `null` 을 돌려주는 계약은 그대로다 — 부르는 쪽의 빈 상태가 그 값에 걸려 있다.
 */
export async function fetchLifetimeRealized(
  onError?: (e: unknown) => void,
): Promise<LifetimeRealized | null> {
  try {
    return await apiFetch<LifetimeRealized>('/api/account/profit/lifetime')
  } catch (e) {
    onError?.(e)
    return null
  }
}

// POST /api/community/posts — 로그인 필요. 작성 즉시 백엔드가 AI 애널리스트 댓글을 생성해
// 상세(글+댓글)를 반환한다.
export async function createCommunityPost(body: CommunityCreateBody) {
  return apiFetch<CommunityPostDetail>('/api/community/posts', {
    method: 'POST',
    body: JSON.stringify({
      category: body.category || '자유',
      symbol: body.symbol ?? '',
      title: body.title,
      content: body.content,
    }),
  })
}

// POST /api/community/posts/{id}/comments — 로그인 필요. 내용이 @AI 포함 또는 '?'로 끝나면
// 백엔드가 AI 응답 댓글을 추가한다. 갱신된 상세를 반환.
export async function addCommunityComment(postId: number, content: string) {
  return apiFetch<CommunityPostDetail>(`/api/community/posts/${postId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  })
}

// POST /api/community/posts/{id}/like — 로그인 필요.
export async function likeCommunityPost(postId: number) {
  return apiFetch<{ ok: boolean; like_count: number }>(
    `/api/community/posts/${postId}/like`,
    { method: 'POST' },
  )
}

// POST /api/community/posts/{id}/report — 로그인 필요. 누적 신고 시 백엔드가 자동 숨김.
export async function reportCommunityPost(postId: number) {
  return apiFetch<{ ok: boolean; hidden: boolean; reports: number }>(
    `/api/community/posts/${postId}/report`,
    { method: 'POST' },
  )
}

// DELETE /api/community/posts/{id} — 본인/어드민만(백엔드가 최종 강제, 아니면 403). 소프트 삭제.
export async function deleteCommunityPost(postId: number) {
  return apiFetch<{ ok: boolean }>(`/api/community/posts/${postId}`, { method: 'DELETE' })
}

// POST /api/community/posts/{id}/block-author — 그 글 작성자 차단(2026-07-12 스토어 UGC 요건).
// 백엔드가 목록·상세에서 차단 작성자의 글과 댓글을 걷어낸다(`community.py:89~110`).
// 멱등 — 이미 차단돼 있어도 { blocked: true }. AI 글·자기 자신은 400, 없는 글은 404 로 사유를 준다.
export async function blockCommunityPostAuthor(postId: number) {
  return apiFetch<{ blocked: boolean }>(
    `/api/community/posts/${postId}/block-author`,
    { method: 'POST' },
  )
}

// DELETE /api/community/posts/{id}/block-author — 같은 글로 그 작성자 차단 해제(조각 ㉝′).
// 멱등 — 차단돼 있지 않아도 { blocked: false }. 백엔드는 이 경로에서 차단 필터를 타지 않으므로
// (`community.py:367~383` 은 글을 id 로 바로 찾는다) 차단해 둔 작성자의 글 번호로도 해제된다.
// ★그래서 해제는 목록 쪽 자리여야 한다★ 상세(`get_post`)는 차단 작성자의 글을 404 로 은닉해
// 차단한 뒤에는 그 글을 다시 열 수 없다.
export async function unblockCommunityPostAuthor(postId: number) {
  return apiFetch<{ blocked: boolean }>(
    `/api/community/posts/${postId}/block-author`,
    { method: 'DELETE' },
  )
}

// GET /api/community/blocks — 내가 차단한 작성자 **수**(익명 커뮤니티라 상대 정보는 없다).
// 목록을 지어내면 안 된다 — 서버가 주는 것은 개수뿐이다(`community.py:386~390`).
export async function fetchMyCommunityBlockCount() {
  return apiFetch<{ count: number }>('/api/community/blocks')
}

// DELETE /api/community/blocks — 내 차단을 **전부** 해제(조각 ㉝⁵, 백엔드 `community.py:392`).
// ★왜 이 경로여야 하나★ 글 단위 해제(`DELETE .../block-author`)는 글 번호가 손에 있을 때만
// 되는데, 차단하면 그 글은 상세가 404 로 은닉되므로(`community.py:200`) 패널을 닫아 번호를
// 잃은 고객은 되돌릴 수단이 0 이었다. 익명 원칙상 차단 '목록' 은 서버가 내주지 않으니
// (상대 정보 미노출) 목록 없이 되는 전부 해제가 유일한 되돌림이다.
// 응답에도 상대 정보는 없다 — 푼 개수와 남은 개수뿐. 멱등(없으면 { removed: 0, count: 0 }).
export async function clearMyCommunityBlocks() {
  return apiFetch<{ removed: number; count: number }>(
    '/api/community/blocks',
    { method: 'DELETE' },
  )
}

// ── AI 시황 코멘트 (무료 AI, 공개) — GET /api/ai/commentary ─────────────────────
// 커뮤니티 상단 참고 카드용. 미생성/실패면 { available:false } — 가짜 시황을 만들지 않는다(§178).
export interface AiCommentary {
  available: boolean
  title?: string
  text?: string
  provider?: string
  at?: string
  message?: string
}

export async function fetchAiCommentary(): Promise<AiCommentary> {
  try {
    const res = await timedFetch(`${BACKEND_BASE}/api/ai/commentary`, { cache: 'no-store' })
    if (!res.ok) return { available: false }
    return (await res.json()) as AiCommentary
  } catch {
    return { available: false }
  }
}

// ── 커뮤니티 '내가 쓴 글' 로컬 추적 (본인글 삭제 버튼 노출 판별용) ────────────────
// 글 DTO 는 익명이라 user_id 를 노출하지 않는다 → 이 기기에서 작성한 글 id 만 localStorage 에
// 기록해 '삭제' 버튼 노출 여부에 사용. 삭제 권한 자체는 백엔드가 최종 강제(403)한다.
// (다른 기기/재설치 시 목록이 비므로 삭제 버튼이 안 보일 수 있음 — 위장 없는 정직한 한계.)
// ★규칙은 `lib/myCommunityPosts.ts` 에 있다★ 읽기 실패를 삼킨 값 위에 그대로
// 썼던 병(조각 `ᵈʳᵛ-h⁴ᵏ″`)을 고치면서 순수 규칙만 따로 뺀 것이다.
// 여기 셋은 **시그니처도 돌려주는 값도 종전 그대로**라 부르는 화면 셋은 0줄 바뀌었다.

export function getMyCommunityPostIds(): number[] {
  return readMyCommunityPostIdsResult().ids
}

export function addMyCommunityPostId(id: number) {
  if (!Number.isFinite(id)) return
  const cur = readMyCommunityPostIdsResult()
  // ★읽지 못했으면 쓰지 않는다★ 그 회에 쥐 것은 빈 목록이 아니라 **모르는**
  // **목록**이다. 여기서 쓰면 전에 쓴 글의 삭제 버튼이 전부 사라진다.
  // 안 쓰면 잃는 것은 «방금 쓴 글 하나» 의 삭제 버튼뿐이다 — 적게 잃는 쪽을 고른다.
  if (!cur.ok) return
  const next = mergeMyPostIdForWrite(cur.ids, id)
  if (next === null) return
  try {
    localStorage.setItem(MY_COMMUNITY_POSTS_KEY, JSON.stringify(next))
  } catch {
    // localStorage 접근 실패는 무시 — 삭제 버튼만 안 보일 뿐 다른 기능엔 지장 없음.
  }
}

export function removeMyCommunityPostId(id: number) {
  const cur = readMyCommunityPostIdsResult()
  // ★읽지 못했으면 쓰지 않는다★ 종전에는 이 갈래에서 `[]` 를 걸러 **빈 목록을 옖다** —
  // 글 하나를 지웠을 뿐인데 이 PC 의 표식이 통째로 날아갔다. 안 쓰면 손해는
  // '삭제된 글에 삭제 버튼이 남는' 것뿐이다 — 서버가 404 로 답한다.
  if (!cur.ok) return
  const next = removeMyPostIdForWrite(cur.ids, id)
  if (next === null) return
  try {
    localStorage.setItem(MY_COMMUNITY_POSTS_KEY, JSON.stringify(next))
  } catch {
    // 못 지워도 손해는 위와 같다.
  }
}

// ── 백테스트 미리보기 (다자산 통합 엔진) — POST /api/backtest/simulate ──────────
// 백엔드 backtest_engine.py(BacktestRunRequest) + services/backtest/engine.py(run_backtest)
// 응답과 1:1. ⚠️ 위 runBacktest(레거시 /api/backtest/run · 주식 분할매수 백테스트, BacktestModal
// 전용)과는 별개의 엔드포인트다 — 요청/응답 shape 이 완전히 다르므로 절대 혼용 금지.
// §178: 과거 실캔들로만 계산한다. 캔들 부족(<30봉)이면 엔진이 status='insufficient_data' 로
// 정직 반환(가짜 수치 생성 금지). 미래 수익 보장 아님, 투자자문·일임 아님 — 참고 통계일 뿐.
export type BacktestSimAssetClass = 'stock' | 'us_stock' | 'crypto' | 'futures'
export type BacktestSimEntryType =
  | 'market' | 'price_below' | 'price_above' | 'rsi_below' | 'rsi_above'

export interface BacktestSimConditionRule {
  indicator: string                    // rsi | macd_hist | ma_cross | bb_pos | volume_surge | momentum | price | change_rate
  op: string                           // < | > | <= | >= | cross_up | cross_down
  value: number
  params?: Record<string, number>
}

export interface BacktestSimRule {
  type: 'condition' | 'strategy'
  // type='condition' — 조건검색식 규칙(AND)
  rules?: BacktestSimConditionRule[]
  // type='strategy' — 진입 조건
  entry?: { type: BacktestSimEntryType; value?: number; params?: Record<string, number> }
  // 공통 청산 / 차수 물타기(DCA)
  target_profit_pct?: number
  stop_loss_pct?: number
  // 보유선(목표가보유선) — 있으면 엔진이 **손절선 대신** 이 선으로 끊는다(배타).
  // 실엔진 `_check_exit_condition` 과 같은 규칙이고 범위도 등록과 같은 0.1~90 이다.
  hold_line_pct?: number
  dca?: { max_tiers: number; drop_pct: number; multiplier: number }
}

export interface BacktestSimRequest {
  symbol: string
  asset_class: BacktestSimAssetClass
  interval?: string                    // 기본 '1d'
  start?: string                       // 'YYYY-MM-DD' (선택)
  end?: string                         // 'YYYY-MM-DD' (선택)
  exchange?: string                    // 코인/선물 거래소(선택)
  lookback_days?: number               // start/end 미지정 시 조회 기간(선택)
  rule: BacktestSimRule
}

export interface BacktestSimTrade {
  entry_date: string
  entry_price: number
  avg_entry_price?: number
  exit_date: string
  exit_price: number
  pnl_pct: number
  holding_days: number
  exit_reason: string                  // take_profit | stop_loss | hold_line_stop | period_end
  tiers?: number
}

export interface BacktestSimResult {
  status: 'ok' | 'insufficient_data'
  reason?: string                      // insufficient_data 사유(캔들 부족 등)
  period?: { start: string | null; end: string | null; bars: number; interval: string }
  trade_count: number
  win_count: number
  loss_count: number
  win_rate: number                     // %
  total_return_pct: number             // %
  avg_return_pct: number               // %
  mdd_pct: number                      // % (양수)
  sharpe: number | null                // 연율화 불가 주기면 null
  trades: BacktestSimTrade[]
  // ★앞/뒤 구간의 MDD·샤프 — 백엔드만 잴 수 있다★ 승률·평균·누적은 `backtestHoldout`
  //   가 거래 목록으로 가르지만, 이 둘은 **봉 단위 자산곡선**에서 나오고 그 곡선은
  //   응답에 실리지 않는다(`engine.holdout_curve_stats` 가 거기서 재서 내려준다).
  //   못 가른 회에는 **칸이 아예 없다** — 「낙폭 0%」 로 읽힐 빈 값을 안 보낸다(§178).
  //   `split_date` 는 프론트가 **제 값과 맞춰 보라고** 함께 온다(다르면 입을 다문다).
  holdout_curve?: {
    split_date: string
    front: { mdd_pct: number; sharpe: number | null }
    back: { mdd_pct: number; sharpe: number | null }
  }
  notice: string                       // 백엔드 고지 문구
  symbol?: string                      // 라우트가 에코
  asset_class?: string
  exchange?: string                    // 라우트가 에코 — **실제로 돈** 거래소(요청이 비면 백엔드 기본값)
}

// 인증 필요(apiFetch 가 Bearer 자동 첨부). 실패(400/504/네트워크)는 throw → 모달이 오류 표시.
// 정상 응답이어도 status 로 'ok' / 'insufficient_data' 를 구분해 표기한다.
export async function runBacktestSimulate(req: BacktestSimRequest) {
  return apiFetch<BacktestSimResult>('/api/backtest/simulate', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

// ── 7일 온보딩 상태 (Phase B1/B2) ─────────────────────────────────
// GET /api/onboarding/status — 로그인 후 대시보드 상단 온보딩 체크리스트 + 승격 넛지가 소비.
// ⚠️ 정직 원칙(§178): 모든 수치(completed_count·trial_days_left·win_rate 등)는 응답 그대로
//   사용한다. 프론트에서 완료 상태를 하드코딩·위조하지 않는다. 백엔드 미가동/오류 시엔
//   호출부(useOnboarding)가 카드를 조용히 숨긴다.
export interface OnboardingSteps {
  strategy_created: boolean      // 전략 생성
  mock_executed: boolean         // 모의 체결
  telegram_linked: boolean       // 텔레그램 알림 연동
  community_engaged: boolean     // 커뮤니티 참여
  real_account_linked: boolean   // 실계좌 연동
}

// 모의→실계좌 승격 넛지 — eligible=true 일 때만 사실 통계(승률 등)를 제시.
// 수익보장·투자자문·권유가 아닌 '검토 제안' 수준의 정보만 담는다.
export interface OnboardingPromotion {
  eligible: boolean
  reason: string | null
  win_rate: number | null        // 모의 승률(백엔드 제공값 그대로)
}

export interface OnboardingStatus {
  steps: OnboardingSteps
  completed_count: number
  total: number
  trial_days_left: number | null       // 무료체험 남은 일수(없으면 null)
  first_strategy_at: string | null      // ISO
  first_execution_at: string | null     // ISO
  promotion: OnboardingPromotion
}

// 인증 필요(apiFetch 가 Bearer 자동 첨부). 실패/네트워크 오류는 throw →
// useOnboarding 훅이 catch 하여 카드를 숨긴다(가짜 완료 상태로 대체하지 않음).
export async function fetchOnboardingStatus(): Promise<OnboardingStatus> {
  return apiFetch<OnboardingStatus>('/api/onboarding/status')
}

// ── Phase C1 — 전략 마켓플레이스 (설정 공유) — /api/marketplace/* ─────────────
// 회원이 만든 조건식/전략 '설정값(템플릿)'을 둘러보고 미리보기·복제하고, 내 것을
// 공유하는 기능. ⚠️ 컴플라이언스: 투자자문·매수추천·리딩이 아닌 "설정 공유"다.
// 응답의 notice(고지문)는 UI 에 상시 노출한다. 미들웨어가 top-level `disclaimer`
// 필드를 추가로 붙일 수 있으므로 모든 응답 타입에 옵션으로 관용 처리한다.
// 백엔드(alpha-backend, 동시 구현 중) 계약과 1:1 — 필드 임의 확장 금지.

export type MarketplaceTemplateType = 'condition' | 'strategy'

export interface MarketplaceTemplateItem {
  id: number
  title: string
  description: string
  template_type: MarketplaceTemplateType
  asset_class: string          // stock|crypto|... (조건식은 universe 값일 수 있음: stock|coin|all)
  owner_name: string           // 서버가 마스킹해 내려주는 공유자명
  clone_count: number
  created_at: string | null
  is_mine: boolean
  disclaimer?: string          // 미들웨어 부착 가능 — 관용 처리
}

export interface MarketplaceListResp {
  items: MarketplaceTemplateItem[]
  total: number
  page: number
  page_size: number
  notice: string               // 고지문 — 목록 상단 상시 노출
  disclaimer?: string
}

// 조건식 payload — conditionApi.ConditionRule 과 동일 shape(백엔드가 저장한 그대로)
export interface MarketplaceConditionRule {
  indicator: string
  op: string
  value: number
  params?: Record<string, number>
}

export interface MarketplaceConditionPayload {
  rules: MarketplaceConditionRule[]
  universe?: string            // stock | coin | all
}

// 전략 payload — ScheduledStrategy 설정 필드(계좌·체결·수익 정보는 포함되지 않음)
export interface MarketplaceStrategyPayload {
  entry_condition_type?: string
  entry_value?: number
  entry_size_type?: string
  entry_size_value?: number
  take_profit_pct?: number
  stop_loss_pct?: number
  trailing_arm_pct?: number | null
  trailing_distance_pct?: number | null
  /* 청산을 **시장가로 던지는가 지정가로 거는가**(`use_market_exit`).
     백엔드 화이트리스트(`marketplace.py` 의 `STRATEGY_SETTING_FIELDS:73`)가 진작부터
     이 값을 내려 주는데 이 타입에는 칸이 없어 **읽을 수조차 없었다** — 폰 등록 화면의
     「매도는 시장가」 스위치를 끈 채 공유한 전략은 익절·손절이 그 시점 조회가의
     ★지정가★ 로 나가 **안 채워질 수 있는데**(`scheduled_strategy_engine.py:2582`)
     상세 표에서 시장가 전략과 한 글자도 다르지 않았다.
     ★없을 수 있다★ 옛 게시본에는 이 칸이 없다(`undefined`) — 서버 기본값이 `True`
     라는 사실로 「시장가다」 라고 단정하지 않는다(§178 · `marketplaceMarketExitRow.ts`). */
  use_market_exit?: boolean
  dca_max_tiers?: number
  dca_drop_pct?: number
  dca_multiplier?: number
  half_sell_pct?: number | null
  hold_line_pct?: number | null
  // #8 자동보유선 — 켜져 있으면 엔진이 매도를 전담한다(정규 TP/절반매도는 평가조차 안 함).
  // 2026-09-03 이전에 공유된 템플릿에는 이 네 칸이 **없다**(백엔드 화이트리스트에 없었다) —
  // `undefined` 면 모르는 것이니 말하지도 적용하지도 않는다(§178).
  auto_hold_enabled?: boolean
  auto_hold_first_pct?: number | null
  auto_hold_step_pct?: number | null
  auto_hold_scale_pct?: number | null
  split_buy_count?: number
  split_buy_interval_sec?: number
  split_sell_count?: number
  split_sell_interval_sec?: number
  recursive?: boolean
  /* 반복매매를 **몇 바퀴까지** 돌리는가(0 = 청산 후 만료까지 무제한).
     백엔드 화이트리스트(`marketplace.py` 의 `STRATEGY_SETTING_FIELDS:79`)가 진작부터
     이 값을 내려 주는데 이 타입에는 칸이 없어 **읽을 수조차 없었다** — ⟪반복 3회⟫ 로
     걸어 공유한 전략을 복제하면 PC 는 그 한도를 버리고 ★무제한★ 으로 등록했다
     (`close_time_kst` 와 ★같은 꼴의 누락★ 이다 · 2026-10-08). */
  recursive_max_cycles?: number | null
  sell_at_close?: boolean
  buy_at_close?: boolean
  /* 종가 청산이 **몇 시에** 도는가(`HH:MM` · KRX 15:20 / NXT 20:00).
     백엔드 화이트리스트(`marketplace.py` 의 `STRATEGY_SETTING_FIELDS`)에 2026-09-26
     에 들어가 값이 오기 시작했는데 이 타입에는 칸이 없어 **읽을 수조차 없었다** —
     그래서 복제가 시각을 조용히 버리고 서버 기본값 15:20 으로 등록됐다.
     ★없을 수 있다★ 그 전에 공유된 템플릿에는 이 칸이 없다(`undefined`) — 모르는
     것을 15:20 이라고 단정하지 않는다(§178 · `closeTimeClone.ts` 가 가른다). */
  close_time_kst?: string
  asset_class?: string
  symbol?: string
  symbol_name?: string
}

export interface MarketplaceTemplateDetail extends MarketplaceTemplateItem {
  payload: MarketplaceConditionPayload | MarketplaceStrategyPayload | null
  notice?: string
}

export interface MarketplaceListParams {
  type?: MarketplaceTemplateType | ''
  asset_class?: string
  q?: string
  sort?: 'latest' | 'popular' | ''
  page?: number
  page_size?: number
}

// GET /api/marketplace/templates — 목록 + 필터/정렬/검색/페이지네이션
export async function listMarketplaceTemplates(params?: MarketplaceListParams) {
  const qp = new URLSearchParams()
  if (params?.type) qp.set('type', params.type)
  if (params?.asset_class) qp.set('asset_class', params.asset_class)
  if (params?.q) qp.set('q', params.q)
  if (params?.sort) qp.set('sort', params.sort)
  if (params?.page) qp.set('page', String(params.page))
  if (params?.page_size) qp.set('page_size', String(params.page_size))
  const qs = qp.toString()
  return apiFetch<MarketplaceListResp>(`/api/marketplace/templates${qs ? `?${qs}` : ''}`)
}

// GET /api/marketplace/templates/{id} — 상세 (payload + notice 포함)
export async function getMarketplaceTemplate(id: number) {
  return apiFetch<MarketplaceTemplateDetail>(`/api/marketplace/templates/${id}`)
}

// POST /api/marketplace/templates — 내 조건식/예약 전략을 템플릿으로 공유
export interface MarketplaceShareBody {
  title: string
  description?: string
  source: { kind: MarketplaceTemplateType; id: number }
}

export async function shareMarketplaceTemplate(body: MarketplaceShareBody) {
  return apiFetch<MarketplaceTemplateDetail>('/api/marketplace/templates', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

// POST /api/marketplace/templates/{id}/clone —
//   condition: 백엔드가 내 조건식으로 복제 → { cloned, kind:'condition', condition_id }
//   strategy : 설정 payload 만 반환 → { cloned, kind:'strategy', payload } (등록은 사용자가 직접)
export interface MarketplaceCloneResp {
  cloned: boolean
  kind: MarketplaceTemplateType
  condition_id?: number
  payload?: MarketplaceStrategyPayload
  disclaimer?: string
}

export async function cloneMarketplaceTemplate(id: number) {
  return apiFetch<MarketplaceCloneResp>(`/api/marketplace/templates/${id}/clone`, {
    method: 'POST',
  })
}

// DELETE /api/marketplace/templates/{id} — 내 템플릿 공유 해제(본인만, 백엔드가 강제)
export async function deleteMarketplaceTemplate(id: number) {
  return apiFetch<{ ok?: boolean; disclaimer?: string }>(`/api/marketplace/templates/${id}`, {
    method: 'DELETE',
  })
}

// ── D2 오픈 트리거 웹훅 — 외부 시그널(트레이딩뷰 얼럿 등)로 '사전 등록·동의' 전략 트리거 ──
// 백엔드: alpha-backend/app/api/routes/webhooks.py
//  - 웹훅 본문은 주문 파라미터(종목/수량/가격/방향)를 절대 받지 않는다 —
//    회원이 사전 등록한 strategy_config 만 실행(외부 신호는 방아쇠일 뿐).
//  - url_token 은 POST 생성 응답에서만 1회 전체 노출, 이후 목록은 앞 6자+*** 마스킹.
//  - 발화 URL: `${API_BASE}/api/webhook/fire/{url_token}` (무인증 — 외부 시그널이 호출)

// strategy_config — 백엔드 STRATEGY_SETTING_FIELDS 화이트리스트(C1 마켓플레이스와 동일)의
// 핵심 부분집합. 화이트리스트 밖 키는 백엔드가 422 로 정직 거절한다.
export interface WebhookStrategyConfig {
  asset_class: string          // 인스턴스 자산군과 일치해야 함 (백엔드 400 검증)
  symbol: string
  symbol_name?: string
  entry_condition_type: 'market' | 'price_below' | 'price_above'
  entry_value?: number         // market 이 아니면 필수(>0)
  entry_size_type: 'usdt' | 'krw' | 'shares' | 'percent_balance'
  entry_size_value: number
  take_profit_pct: number
  stop_loss_pct: number
  dca_max_tiers?: number       // 차수 물타기 — 회차 1~10
  dca_drop_pct?: number        // 직전 차수 대비 하락% (0=비활성)
  dca_multiplier?: number      // 차수별 매수금액 배수 1~10
}

export interface WebhookDto {
  id: number
  name: string
  instance_id: number
  // 목록/토글 응답: 앞 6자+'***' 마스킹. ★생성(POST) 응답에서만 전체 토큰 1회 노출.
  url_token: string
  strategy_config: WebhookStrategyConfig & Record<string, unknown>
  has_passphrase: boolean
  is_active: boolean
  fire_count: number
  last_fired_at: string | null
  created_at: string | null
  // ★이 웹훅이 만든 전략 중 «아직 살아있는» 수와 서버 상한★ 상한에 닿으면 발화가
  //   409 로 거절되는데 그 회에는 `fire_count` 가 늘지 않는다 — 목록만 보면
  //   멀쩡해 보이므로 함께 받는다. 구버전 응답에서는 `undefined`/`null` 이다.
  active_strategy_count?: number | null
  max_active_strategies?: number | null
  // ★고지문이 말하는 두 제한 중 나머지 한쪽★ 발화 최소 간격(초) — 이보다 짧게 오는
  //   얼럿은 429 로 거절된다. `.env`(`WEBHOOK_MIN_FIRE_INTERVAL_SEC`)로 바뀌므로
  //   화면이 숫자를 짓지 않고 이 값만 쓴다. 구버전 응답에서는 `undefined`/`null`.
  min_fire_interval_sec?: number | null
  notice?: string              // 생성 응답에만 — '1회 노출·재조회 불가' 안내문
}

export interface WebhookCreateBody {
  name: string
  instance_id: number
  strategy_config: WebhookStrategyConfig
  passphrase?: string          // 선택 — 설정 시 발화 본문 {"passphrase":"..."} 필수
}

// 발화 URL 조립 — 베이스 URL 은 중앙 config(BACKEND_BASE=API_BASE) 재사용, 하드코딩 금지
export function webhookFireUrl(urlToken: string): string {
  return `${BACKEND_BASE}/api/webhook/fire/${urlToken}`
}

// POST /api/webhooks — 등록. 응답 url_token 은 이 1회만 전체 노출된다(분실 시 삭제 후 재등록).
export async function createWebhook(body: WebhookCreateBody) {
  return apiFetch<WebhookDto>('/api/webhooks', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

// GET /api/webhooks — 내 웹훅 목록 (토큰 마스킹)
export async function listWebhooks() {
  return apiFetch<WebhookDto[]>('/api/webhooks')
}

// PATCH /api/webhooks/{id} — 활성/비활성 토글
export async function patchWebhook(id: number, isActive: boolean) {
  return apiFetch<WebhookDto>(`/api/webhooks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_active: isActive }),
  })
}

// PATCH /api/webhooks/{id} — ★passphrase 재설정★ (`null` 이면 없애기)
// ★url_token 은 바뀌지 않는다★ — 트레이딩뷰 얼럿의 주소를 고치지 않아도 된다.
// 종전엔 passphrase 를 잊으면 발화가 매번 403 인데 되찾을 길이 0개였고, 삭제·재등록이
// 유일한 길이라 토큰이 새로 발급됐다(얼럿 전부 수정). 길이 기준은 서버와 같은 4~200.
export async function patchWebhookPassphrase(id: number, passphrase: string | null) {
  return apiFetch<WebhookDto>(`/api/webhooks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(passphrase === null ? { clear_passphrase: true } : { passphrase }),
  })
}

// DELETE /api/webhooks/{id} — 삭제 (토큰 분실 시 재발급 경로 = 삭제 후 재등록)
export async function deleteWebhook(id: number) {
  return apiFetch<{ ok: boolean; id: number }>(`/api/webhooks/${id}`, {
    method: 'DELETE',
  })
}

// ── Phase C2 — 마켓플레이스 템플릿 별점 (2026-07-12, append 전용 섹션) ────────
// 백엔드(marketplace.py C2, 동시 구현)가 목록/상세 응답에 avg_rating(null 가능)·
// rating_count·my_stars 를 추가하고 sort=rating 을 지원한다.
// ⚠️ C1 계약 원칙("필드 임의 확장 금지")에 따라 위의 기존 인터페이스는 손대지 않고,
//    C2 평점 필드는 교차(&) 확장 타입으로만 관용 수용한다.

export interface MarketplaceRatingFields {
  avg_rating?: number | null   // 평균 별점 — 평가가 없으면 null
  rating_count?: number        // 평가 건수
  my_stars?: number | null     // 내가 남긴 별점 (미평가면 0 또는 null)
}

export type MarketplaceTemplateItemRated = MarketplaceTemplateItem & MarketplaceRatingFields
export type MarketplaceTemplateDetailRated = MarketplaceTemplateDetail & MarketplaceRatingFields

export interface MarketplaceListRespRated extends MarketplaceListResp {
  items: MarketplaceTemplateItemRated[]
}

export interface MarketplaceListParamsRated extends Omit<MarketplaceListParams, 'sort'> {
  sort?: 'latest' | 'popular' | 'rating' | ''
}

// GET /api/marketplace/templates?sort=rating — 기존 목록 함수 재사용(쿼리 직렬화 동일).
// sort 값은 문자열로 그대로 실리므로 타입만 확장 캐스팅한다(기존 함수/타입 무수정 원칙).
export async function listMarketplaceTemplatesRated(params?: MarketplaceListParamsRated) {
  return listMarketplaceTemplates(params as unknown as MarketplaceListParams) as Promise<MarketplaceListRespRated>
}

// GET /api/marketplace/templates/{id} — 상세도 C2 평점 필드 포함(확장 타입으로 수신)
export async function getMarketplaceTemplateRated(id: number) {
  return getMarketplaceTemplate(id) as Promise<MarketplaceTemplateDetailRated>
}

// POST /api/marketplace/templates/{id}/rate — 별점 남기기/변경 (1~5, 본인 템플릿 불가)
// 응답의 확정값(avg/count/my_stars)으로 UI 를 즉시 갱신한다(재조회 불필요).
export interface MarketplaceRateResp {
  ok: boolean
  avg_rating: number
  rating_count: number
  my_stars: number
  disclaimer?: string
}

export async function rateMarketplaceTemplate(id: number, stars: number) {
  return apiFetch<MarketplaceRateResp>(`/api/marketplace/templates/${id}/rate`, {
    method: 'POST',
    body: JSON.stringify({ stars }),
  })
}

// ── 계정 삭제(회원 탈퇴) — DELETE /api/auth/me (백엔드 라이브, 2026-07-12) ────
// 본인 재확인: 일반 계정 {password}, 소셜 가입 계정(비밀번호 미보유)은 {confirm:"삭제"}.
// 성공 {deleted:true} → 호출측이 clearAuth() 로 토큰 폐기 + 로그인 화면 복귀.
// 오류(403 비번 불일치 / 400 admin·확인문구 등)는 서버 detail 을 그대로 노출(정직 원칙).
export async function deleteMyAccount(
  body: { password: string } | { confirm: string },
): Promise<AccountDeleteResponse> {
  const init: RequestInit = { method: 'DELETE', body: JSON.stringify(body) }
  let res = await rawFetch('/api/auth/me', init)
  // 401 → refresh 후 1회 재시도 (changePassword 와 동일 패턴)
  if (res.status === 401 && getRefreshToken()) {
    const refreshed = await tryRefreshToken()
    if (refreshed) res = await rawFetch('/api/auth/me', init)
  }
  if (!res.ok) {
    let detail = ''
    try {
      const b = await res.json()
      detail = typeof b?.detail === 'string' ? b.detail : ''
    } catch {
      // JSON 아님 — 상태 텍스트로 폴백
    }
    throw new Error(detail || `탈퇴 실패 (${res.status})`)
  }
  try {
    const b = await res.json()
    // 성공 위장 금지 — deleted 가 명시적으로 true 일 때만 성공 처리
    const out: AccountDeleteResponse = { deleted: b?.deleted === true }
    // ★매매 엔진을 끊었는지는 삭제 성공과 별개의 사실이다★ 백엔드가 boolean 으로
    //   말해 준 경우에만 옮긴다 — 없으면 '모름' 이고, 화면이 그렇게 다룬다.
    if (typeof b?.trading_halted === 'boolean') out.trading_halted = b.trading_halted
    if (typeof b?.warning === 'string' && b.warning.trim()) out.warning = b.warning
    return out
  } catch {
    return { deleted: false }
  }
}

// ── 내 기록 (접속 로그 / 매매 로그) — MyLogsPanel 소비 ──────────────────────────
// 로그인 회원 본인의 기록만 조회한다(get_current_user, apiFetch Bearer 자동 첨부).
// §178: 실데이터만. 가짜 로그 합성 금지. 백엔드 미연결/미배포(404·네트워크)는
// 패널이 조용한 빈 상태로 처리하고, 그 외 오류(401/500 등)는 정직하게 표기한다.

// GET /api/access-logs — 본인 접속 로그(로그인/로그인실패/토큰갱신). 개인정보 최소화:
// IP 는 앞자리(ip_prefix)만, 기기 종류(device_type)만 내려온다.
export interface AccessLogItem {
  event: string            // login | login_failed | token_refresh …
  device_type: string      // desktop | mobile | web … (없으면 '')
  // 어느 앱에서 들어왔나 — pc-app | mobile-app | admin-web | homepage | browser | unknown.
  // device_type 은 PC 프로그램과 웹 브라우저를 둘 다 `desktop` 으로 뭉갠다(보안 화면에서
  // 「이게 나였나」를 가르는 단서). ★이 조각 이전의 옛 행과 옛 백엔드는 안 준다★
  client_app?: string | null
  ip_prefix: string        // IP 앞자리만 (예: '203.0.') — 전체 IP 미노출
  created_at: string       // ISO8601
}
export interface AccessLogsResp {
  count: number
  total: number
  limit: number
  offset: number
  // 이 고객의 기록에 «실제로 있는» 기기 종류(기간만 적용, 좁히기 전). 화면이 [기기]
  // 칸을 이걸로 만든다 — 없는 갈래를 고르게 두지 않는다(§178). 옛 백엔드는 안 준다.
  device_types?: string[]
  // 이 고객의 기록에 «실제로 있는» 구분(기간만 적용, 좁히기 전). [기기] 와 같은 규칙 —
  // 화면이 [구분] 칸을 이걸로 만든다(§178: 고를 수 있는데 반드시 0건인 갈래를 없앤다).
  // 옛 백엔드는 안 준다 — 그때는 `ACCESS_EVENT_FILTERS` 여덟 갈래를 그대로 세운다.
  events?: string[]
  // 이 고객의 기록에 «실제로 있는» 앱(기간만 적용, 좁히기 전). [기기]·[구분] 과 같은 규칙.
  // 옛 백엔드는 안 준다.
  client_apps?: string[]
  items: AccessLogItem[]
}

export interface FetchMyAccessLogsParams {
  days?: number
  limit?: number
  offset?: number
  event?: string
  device_type?: string
  // 앱으로 좁히기 — pc-app | mobile-app | admin-web | homepage | browser | unknown.
  // 갈래는 화면이 짓지 않고 위 `AccessLogsResp.client_apps` 가 준 것만 쓴다(§178).
  // ★옛 백엔드는 이 칸을 모른다★ 그 서버는 `client_apps` 를 안 주고, 그러면 화면이
  //   [앱] 칸을 아예 안 그려서 이 값도 안 실린다 — 종전과 한 글자도 같은 질의가 나간다.
  client_app?: string
}

// 인증 필요. 미로그인이면 호출하지 않고 빈 결과 반환(불필요한 401 방지).
export async function fetchMyAccessLogs(params?: FetchMyAccessLogsParams): Promise<AccessLogsResp> {
  const limit = params?.limit ?? 50
  const offset = params?.offset ?? 0
  if (!getAuthToken()) return { count: 0, total: 0, limit, offset, items: [] }
  const q = new URLSearchParams()
  if (params?.days != null) q.set('days', String(params.days))
  q.set('limit', String(limit))
  q.set('offset', String(offset))
  if (params?.event) q.set('event', params.event)
  if (params?.device_type) q.set('device_type', params.device_type)
  if (params?.client_app) q.set('client_app', params.client_app)
  return apiFetch<AccessLogsResp>(`/api/access-logs?${q.toString()}`)
}

// GET /api/trade-logs — 본인 매매 로그(라이브). 서버 엔진이 기록한 실제 이벤트만.
// event: 진입/청산/DCA(물타기)/절반매도/분할/체결/제출/거절 등. is_mock=모의계좌.
export interface TradeLogItem {
  id: number
  event: string            // entry|exit|dca|half_sell|split|fill|submit|reject …
  source: string           // 기록 출처(엔진/수동 등)
  /**
   * 그 줄을 낸 **전략 인스턴스의 이름** — 고객이 인스턴스 목록에서 보는 그 이름이다
   * (서버 `_serialize` 의 `instance_name` · `trade_logs.py:_instance_names`).
   * ★왜 필요한가★ 위 `source` 는 **길의 갈래**만 말한다(「예약매매」·「물타기」) —
   * 같은 갈래의 전략을 둘 이상 돌리는 고객은 거절 한 줄을 보고 셋 중 어느 것을
   * 고쳐야 하는지 가릴 수 없었다. 폰은 2026-09-28(`0a832ad16`)에 이 칸을 읽기
   * 시작했고 PC 타입에만 칸이 없어 표가 그릴 수 없었다.
   * ★`| null`★ 인스턴스가 없는 줄(수동 주문)·지운 인스턴스의 줄은 서버가 이름을
   * 지어내지 않고 `null` 을 보낸다(§178).
   */
  instance_name: string | null
  side: string             // buy | sell (없으면 '')
  /**
   * 그 줄이 **어느 시장** 것인가 — `_serialize` 가 종전부터 실어 보내던 칸이다
   * (`app/api/routes/trade_logs.py:37`). PC 타입에만 이 칸이 없어서 표가 그릴 수
   * 없었다(폰은 `client.ts:2836` 에 이미 있다 — 같은 꼴 `string | null` 로 적는다).
   * ★증권사 이름이 이것을 대신하지 못한다★ 같은 `broker` 가 두 자산군에 동시에
   * 속한다 — `kis`·`hantu`·`korea` 는 `STOCK_BROKERS`(국내주식)와
   * `DERIVATIVES_BROKERS`(국내 선물옵션) 에 **둘 다** 적혀 있다
   * (`adapters/unified_registry.py:94`·`:169`).
   * ★DB 에서 NULL 일 수 있다★ 그래서 `| null` 이다(구 기록·시스템 회).
   */
  asset_class: string | null
  symbol: string
  symbol_name: string      // 표시용 이름 (없으면 '')
  qty: number
  price: number
  filled_qty: number
  filled_price: number
  order_no: string         // 주문번호 (없으면 '')
  broker: string
  account_no: string
  is_mock: boolean         // 모의계좌 여부
  status: string           // 상태 문구 (없으면 '')
  message: string          // 부가 메시지 (없으면 '')
  created_at: string       // ISO8601
}
export interface TradeLogsResp {
  count: number
  total: number
  filters?: Record<string, unknown>
  limit: number
  offset: number
  // 이 고객의 기록에 «실제로 있는» 자산군(기간·종목만 적용, 셀렉트로 좁히기 전).
  // 화면이 [자산군] 칸을 이걸로 만든다 — 없는 갈래를 고르게 두지 않는다(§178:
  // 고를 수 있는데 반드시 0건인 갈래를 없앤다). 이웃 `AccessLogsResp.device_types` 와
  // 같은 규칙이다. 옛 백엔드는 안 준다 — 그때는 일곱 갈래를 종전대로 세운다
  // (`lib/tradeLogView.tradeAssetFilters` 가 `undefined` 를 그렇게 가른다).
  asset_classes?: string[]
  // 이 고객의 기록에 «실제로 있는» 구분(같은 기준 — 기간·종목만 적용).
  // ★`?? []` 로 뭉개지 말라★ `undefined`(옛 백엔드가 «안 말해 줬다»)와 `[]`(서버가
  // 「한 건도 없다」고 말해 준 것)는 뜻이 다르다 — 섞으면 옛 백엔드에서 [구분] 칸이
  // 통째로 사라진다(§178). `lib/tradeLogView.tradeEventFilters` 가 둘을 가른다.
  events?: string[]
  items: TradeLogItem[]
}

export interface FetchMyTradeLogsParams {
  days?: number
  limit?: number
  offset?: number
  /** 종목코드 **완전일치**. 뜻을 바꾸지 않는다 — 코드를 정확히 아는 호출부용. */
  symbol?: string
  /** 종목코드·종목명 **부분일치**. 고객이 아는 것은 「삼성전자」이지 `005930` 이 아니다.
   *  좁히는 일은 서버가 한다(`/api/trade-logs` 의 `search`) — 손에 든 1페이지만
   *  걸러 「없습니다」를 그리면 그건 거짓이다(§178). 서버 상한과 같은 40자로 자른다. */
  search?: string
  event?: string
  /** 자산군 코드 **완전일치**(일곱: stock·us_stock·crypto·spot·futures·kr_futures·kr_options).
   *  좁히는 일은 서버가 한다(`/api/trade-logs` 의 `asset_class`) — 손에 든 1페이지만
   *  걸러 「없습니다」를 그리면 [더 보기] 뒤가 거짓이 된다(§178).
   *  표 밖의 값은 **보내기 전에** `lib/tradeLogView.tradeAssetParam` 이 거른다
   *  (라우트가 pattern 으로 막아 422 면 그 회는 0건이 아니라 조회 실패다). */
  asset_class?: string
}

/** 서버 `search` 의 `max_length=40` 과 같은 값. 넘겨 보내면 422 로 조회 자체가 죽는다. */
export const TRADE_LOG_SEARCH_MAX = 40

// 인증 필요. 미로그인이면 호출하지 않고 빈 결과 반환.
export async function fetchMyTradeLogs(params?: FetchMyTradeLogsParams): Promise<TradeLogsResp> {
  const limit = params?.limit ?? 50
  const offset = params?.offset ?? 0
  if (!getAuthToken()) return { count: 0, total: 0, limit, offset, items: [] }
  const q = new URLSearchParams()
  if (params?.days != null) q.set('days', String(params.days))
  q.set('limit', String(limit))
  q.set('offset', String(offset))
  if (params?.symbol) q.set('symbol', params.symbol)
  const search = params?.search?.trim()
  if (search) q.set('search', search.slice(0, TRADE_LOG_SEARCH_MAX))
  if (params?.event) q.set('event', params.event)
  if (params?.asset_class) q.set('asset_class', params.asset_class)
  return apiFetch<TradeLogsResp>(`/api/trade-logs?${q.toString()}`)
}

// GET /api/audit/my-timeline — 본인 전략/체결 타임라인(`api/routes/audit.py:36`).
// ★왜 PC 에 생겼나(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ)★ 이 라우트를 읽는 자리가 **폰 2곳 ·
// PC 0곳**이었다. 폰에는 화면(`app/timeline.tsx`)과 들어가는 문(`app/settings.tsx:1036`)이
// 다 있는데, PC 로만 쓰는 고객은 「내가 언제 이 예약매매를 걸었나 · 전략이 언제
// 멈췄나」를 물을 자리가 0곳이었다. PC 알림함(`/api/notifications`)이 겹쳐 주는 것은
// 주문 세 동작(BUY·SELL·CANCEL)뿐이고, 그 밖의 행(`UserActivityEvent` — 예약매매 등록·
// AI 코파일럿·온보딩·라이선스)은 **PC 고객도 만들고 있는데** 읽을 자리가 없었다.
//
// ★제목·부제를 화면이 짓지 않는다★ 서버가 한국어로 만들어 보낸다
// (`audit_service._event_title`·`_event_subtitle`) — 두 기기가 같은 글자를 읽는다.
export interface TimelineItem {
  /** ISO8601. 못 읽는 회가 있어 null 을 허용한다(화면이 그 자리를 안 그린다). */
  ts: string | null
  /** BUY|SELL|CANCEL|STRATEGY_PAUSE|scheduled_register|onboarding_*|ai_copilot_call … */
  type: string
  /** ★종목 **코드**다★ 기계가 읽는 칸이라 서버가 한 글자도 안 바꾼다. */
  symbol: string
  /**
   * 고객이 전략에 적어 둔 **표시용 이름**(예: 「삼성전자」). 모르면 빈 문자열이고,
   * 낡은 서버는 이 칸 자체를 안 보낸다 — 그 두 회에는 화면이 종전처럼 코드만 그린다.
   */
  symbol_name?: string
  asset_class: string | null
  instance_id: number | null
  /** 서버가 만든 한국어 한 줄(예: 「005930 매수 10주」·「예약매매 등록」). */
  title: string
  /** 그 아래 붙는 한국어 보충(예: 「체결 71,200원」). 없으면 빈 문자열. */
  subtitle: string
  raw?: unknown
}
export interface TimelineResp {
  count: number
  days: number
  items: TimelineItem[]
  /** cursor — 다음 쪽 요청의 `before` 에 그대로 넣는다. */
  next_cursor: string | null
  has_more: boolean
  /**
   * 이 고객의 기록에 **실제로 있는** 자산군(기간만 적용, 칩으로 좁히기 전).
   *
   * ★`?? []` 로 뭉개지 말라★ `undefined`(= 이 칸을 안 주는 옛 백엔드 · 「모른다」)와
   * `[]`(= 서버가 「한 건도 없다」고 말해 준 것)는 **다른 사실**이다. 빈 배열로
   * 뭉개면 옛 서버에 붙은 고객의 칩 줄이 통째로 사라진다(§178).
   * 쓰는 곳은 `lib/timelineListState.timelineAssetFilters`.
   */
  asset_classes?: string[]
  /**
   * 이 고객의 기록에 **실제로 있는** 구분(기간만 적용, 셀렉트로 좁히기 전).
   *
   * ★`?? []` 로 뭉개지 말라★ 위 `asset_classes` 와 같은 까닭이다 — `undefined`(옛
   * 백엔드 · 「모른다」)와 `[]`(「한 건도 없다」)는 **다른 사실**이다.
   * 쓰는 곳은 `lib/timelineListState.timelineEventFilters`.
   */
  events?: string[]
}

export interface FetchMyTimelineParams {
  days?: number
  limit?: number
  /** cursor(ISO timestamp) — 이 시각 **이전** 이벤트만. */
  before?: string
  /**
   * 자산군 좁히기 — 라우트 pattern 의 **일곱**(`TRADE_LOG_ASSET_CLASSES`) 중 하나.
   * 전체라면 **싣지 않는다**. (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷ — `kr_futures`·
   * `kr_options` 가 더해졌다. 그 두 값은 타임라인에 실제로 쌓이는데 pattern 이
   * 다섯이라 국내 선물·옵션 고객은 제 기록을 좁힐 길이 0곳이었다.)
   *
   * ★라우트가 pattern 으로 막는다★ 표 밖의 값은 422 라 화면이 빈다 — 그 회는
   * 「이벤트가 없습니다」가 아니라 **실패**다. 부르는 곳이
   * `lib/timelineListState.timelineAssetParam` 으로 먼저 걸러 보낸다(폰과 같은 한 벌).
   */
  asset_class?: string
  /**
   * 구분 좁히기 — 라우트가 받는 콤마목록(`event_types`). 전체라면 **싣지 않는다**.
   *
   * ★여기에는 pattern 이 없다★ 라우트가 값을 그대로 쪼개 `in_`/`not in` 으로 쓰므로
   * 표 밖의 값도 422 가 아니라 **정말로 좁혀진다**(`audit.py` 의 `event_types`).
   * 부르는 곳이 `lib/timelineListState.timelineEventParam` 으로 만든다.
   */
  event_types?: string
}

// 인증 필요. 미로그인이면 부르지 않고 빈 결과(불필요한 401 방지 — 위 두 벌과 같은 규칙).
// ★`has_more` 를 지어내지 않는다★ 서버가 `true` 라고 말한 회에만 참이다 — 안 실어 보낸
//   구버전 서버에서는 false 이고, 화면은 「N건을 모두 보고 있습니다」 대신 본 줄 수만 적는다.
export async function fetchMyTimeline(params?: FetchMyTimelineParams): Promise<TimelineResp> {
  const limit = params?.limit ?? 50
  const days = params?.days ?? 7
  if (!getAuthToken()) return { count: 0, days, items: [], next_cursor: null, has_more: false }
  const q = new URLSearchParams()
  q.set('days', String(days))
  q.set('limit', String(limit))
  if (params?.before) q.set('before', params.before)
  // ★보낸 회에만 싣는다★ 빈 값이나 `all` 을 싣으면 라우트 pattern 에 걸려 422 가 떨어진다.
  if (params?.asset_class) q.set('asset_class', params.asset_class)
  // ★보낸 회에만 싣는다★ 빈 값을 싣으면 서버가 `['']` 로 쪼개 **모든 줄이 걸러진다.**
  if (params?.event_types) q.set('event_types', params.event_types)
  const r = await apiFetch<TimelineResp>(`/api/audit/my-timeline?${q.toString()}`)
  return {
    count: Number(r?.count ?? 0),
    days: Number(r?.days ?? days),
    items: Array.isArray(r?.items) ? r.items : [],
    next_cursor: typeof r?.next_cursor === 'string' ? r.next_cursor : null,
    has_more: r?.has_more === true,
    // ★배열로 온 회에만 싣는다★ 안 주면 `undefined` 그대로 둔다 — 「모른다」를
    //   「없다」로 바꾸지 않는다(위 타입 주석).
    asset_classes: Array.isArray(r?.asset_classes)
      ? r.asset_classes.filter((a): a is string => typeof a === 'string')
      : undefined,
    events: Array.isArray(r?.events)
      ? r.events.filter((e): e is string => typeof e === 'string')
      : undefined,
  }
}

// ── 📊 투자분석 대시보드 (2026-07) ────────────────────────────────────────────
// 신규 '투자분석' 탭이 소비하는 시장 개요·등락상위·시세·그래프 가이드 계약.
// 전부 실데이터(백엔드가 네이버/업비트 등 공개소스 폴링). apiFetch 재사용 → 인증 시
// Bearer 자동 첨부(백엔드 get_current_user 가 있으면 개인화, 없으면 공개 데이터).
// ⚠️ §178 정직 원칙: 미배포/미연결/실패는 예외를 삼켜 null 반환 → UI가 조용한 빈상태.
// 절대 가짜 시세/등락을 합성하지 않는다. 교육용 참고 지표일 뿐 투자권유·수익보장 아님.

export interface MarketOverviewIndex {
  symbol: string
  name: string
  value: number
  change_pct: number
}
export interface MarketOverviewCoin {
  symbol: string           // 예: 'KRW-BTC'
  name: string
  price: number
  change_pct: number
}
export interface MarketOverviewFx {
  name: string             // 예: '원/달러'
  value: number
  // ★null 이 실제로 온다★ FDR 'USD/KRW' 가 실패하면 백엔드가 fx_rate 서비스 값으로 폴백하는데
  //   그 갈래는 전일 종가가 없어 `change_pct: None` 을 싣는다(`market_dashboard.py:215`).
  //   논널로 적어 둔 탓에 화면이 `pct.toFixed()` 를 곧바로 불러 스트립이 통째로 죽었다(조각 ㋿¹⁰¹).
  change_pct: number | null
  // ★값이 시세가 아닐 수 있다★ 2번 갈래의 `fx_rate` 는 아무 데서도 못 구하면 상수
  //   1,350 을 돌려준다(2026 평균치 근사). 그 갈래를 `source: 'fallback'` 으로 말해 준다
  //   (`live`/`cache`/`env`/`fallback`, 조각 ㋿¹⁰²). 구버전 백엔드는 안 싣는다 → undefined.
  source?: 'live' | 'cache' | 'env' | 'fallback' | (string & {})
}
export interface MarketRegimeComponent {
  key: string
  label: string
  weight: number
  score: number       // -1 ~ +1
  note: string
}
export interface MarketRegimeIndicator {
  key: string
  name: string
  value: number
  unit: string
  change_1d_pct: number | null
  change_20d_pct: number | null
  change_20d_bp?: number | null
  percentile_1y: number | null
  as_of: string
  source: string
}
export interface MarketRegimePayload {
  available: boolean
  generated_at: string
  age_sec?: number
  source: string
  regime: {
    score: number | null
    label: string            // 위험선호 / 중립 / 위험회피 / 판정 불가
    bias: 'risk_on' | 'neutral' | 'risk_off' | 'unknown' | (string & {})
    gate: 'normal' | 'caution' | 'restrict' | (string & {})
    axes_used: number
    components: MarketRegimeComponent[]
  }
  indicators: MarketRegimeIndicator[]
  notes: string[]
}
export interface MarketCalendarEvent {
  at: string                 // ISO8601(UTC)
  kst: string                // 'MM-DD HH:MM' — 백엔드가 KST 로 변환해 보낸다
  country: string            // 'US' | 'KR' | 'EU' | 'CN' | 'JP'
  country_kr?: string | null
  title: string
  importance: number         // 1=high · 0=medium · -1=low
  level: 'high' | 'medium' | 'low'
  period?: string | null
  unit?: string | null
  actual: number | null      // 발표 전이면 null(0 으로 채우지 않는다)
  forecast: number | null
  previous: number | null
  ticker?: string | null
  hours_until?: number       // `next` 에서만 온다
}
export interface MarketCalendar {
  available: boolean
  generated_at: string
  age_sec?: number
  source: string             // 'tradingview'
  window_days: number
  level: 'high' | 'medium' | 'none'   // 24h 내 고중요도 → high, 72h 내 → medium
  next: MarketCalendarEvent[]
  counts: { total: number; high: number; high_within_24h: number; high_within_72h: number }
  events?: MarketCalendarEvent[]
  notes: string[]
}

export interface MarketFundamentalsMetrics {
  revenue: number | null
  revenue_yoy_pct: number | null
  net_income: number | null
  net_margin_pct: number | null
  stockholders_equity: number | null
  liabilities: number | null
  debt_to_equity: number | null
  roe_pct: number | null
  eps_diluted: number | null
  per: number | null         // Yahoo 현재가가 없으면 null(미산출 — 추정 금지)
  price: number | null
  fiscal_end: string | null  // 'YYYY-MM-DD'
}
export interface MarketFundamentals {
  available: boolean
  symbol: string
  source: string             // 'sec-edgar-xbrl'
  note?: string
  generated_at: string
  notes: string[]
  cik?: number | null
  metrics: MarketFundamentalsMetrics
  disclaimer?: string
}

export interface SuperinvestorHolder {
  code: string               // dataroma 관리자 코드(예: BRK)
  manager: string
  weight_pct: number | null  // 그 관리자 포트폴리오 내 비중(%)
}
export interface MarketSuperinvestorHolders {
  available: boolean
  symbol: string
  holders: SuperinvestorHolder[]
  // 13F 는 분기 공시라 최대 45일 지연된다 — 화면이 그 사실을 같이 말한다(§178).
  note?: string
  notes?: string[]
  disclaimer?: string
}

export interface MarketOverview {
  indices: MarketOverviewIndex[]
  coins: MarketOverviewCoin[]
  fx: MarketOverviewFx[]
  // 백엔드 국면 스냅샷이 살아 있을 때만 온다(5분 주기 백그라운드 갱신).
  // 구버전 백엔드는 안 싣는다 → undefined.
  regime?: MarketRegimePayload
  // 다가오는 경제지표 일정(15분 주기 백그라운드 캐시). 없으면 undefined(가짜 일정 금지).
  calendar?: MarketCalendar
  updated_at: string       // ISO8601
}

// GET /api/market/overview — 지수·주요코인·환율 스냅샷. 실패/미배포면 null(빈상태).
//
// ★`onError` 는 사유를 화면까지 흘리기 위한 것이다(2026-09-04 조각 ㋿¹⁷⁰)★
// 종전에는 `catch { return null }` 로 예외를 **인자로 받지도 않고** 버렸고, 그래서
// 화면이 원인을 알 길이 없어 「(백엔드 미연결)」이라고 **단정**했다. 이 라우트는
// 로그인이 필요해 401(세션 만료) 갈래가 실제로 오는데 그때 그 말은 거짓이다(§178).
// null 을 돌려주는 계약은 그대로다 — 부르는 쪽의 재시도 로직이 그 값에 걸려 있다.
export async function fetchMarketOverview(
  onError?: (e: unknown) => void,
): Promise<MarketOverview | null> {
  try {
    return await apiFetch<MarketOverview>('/api/market/overview')
  } catch (e) {
    onError?.(e)
    return null
  }
}

// 자산 카테고리 — 코인 · 국내주식 · 미국주식.
// 백엔드가 기존 'stock'=kr_stock 하위호환을 유지하되, 신규는 kr_stock/us_stock 을 쓴다.
export type MarketAsset = 'coin' | 'kr_stock' | 'us_stock'

export interface MarketMoverItem {
  symbol: string           // 코인='KRW-BTC' / 국내주식='005930' / 미국주식='AAPL'
  name: string
  price: number
  change_pct: number
  volume: number
}
export interface MarketMovers {
  asset: MarketAsset
  items: MarketMoverItem[]
  // 미국주식 등 지연/일봉 데이터일 때 백엔드가 내려주는 안내(§178 정직 표기) — 있으면 그대로 노출.
  notice?: string
  source?: string
}

// GET /api/market/movers?asset=coin|kr_stock|us_stock&limit=N — 등락 상위. 실패/미배포면 null.
//
// ★`onError` 는 바로 위 `fetchMarketOverview` 와 같은 이유다(2026-09-04 조각 ㋿¹⁷⁰′)★
// 이 라우트도 로그인이 필요한데(`app/api/routes/market_dashboard.py` 의 `Depends`)
// 예외를 **인자로 받지도 않고** 버려서, 화면 빈상태가 사유와 무관하게 늘
// 「백엔드에 연결하지 못했습니다」였다 — 401(세션 만료) 갈래에서는 연결이 된
// 상태라 그 말이 거짓이고 기다려도 안 풀린다(§178).
// null 을 돌려주는 계약은 그대로다 — 부르는 쪽의 5초 빠른 재시도(최대 3회)가
// 그 값에 걸려 있다.
export async function fetchMarketMovers(
  asset: MarketAsset,
  limit = 10,
  onError?: (e: unknown) => void,
): Promise<MarketMovers | null> {
  try {
    return await apiFetch<MarketMovers>(`/api/market/movers?asset=${asset}&limit=${limit}`)
  } catch (e) {
    onError?.(e)
    return null
  }
}

export interface MarketQuote {
  symbol: string
  name: string
  price: number
  change_pct: number
  ts: string               // ISO8601
  source: string           // 시세 출처 (naver/upbit/fdr 등)
  // 지연/일봉 등 실시간이 아닐 때의 안내(미국주식 등) — 있으면 그대로 노출(§178).
  notice?: string
}

// GET /api/market/quote?asset=&symbol= — 선택 종목 실시간 시세(폴링용). 실패면 null.
//
// ★`onError` 는 위 두 함수와 같은 이유다(2026-09-05 조각 ㋿¹⁷⁰‴)★ 이 라우트도
// 로그인이 필요한데(`app/api/routes/market_dashboard.py` 의 `Depends`) 예외를
// **인자로 받지도 않고** 버려서, 실패하면 화면이 등락 상위 목록 값으로 조용히
// 폴백할 뿐 **왜 실시간 시세가 없는지 한 마디도 못 했다** — 401(세션 만료)
// 갈래에서는 기다려도 안 풀리는데 고객은 그냥 느린 줄 안다(§178).
// null 을 돌려주는 계약은 그대로다 — 부르는 쪽의 폴백이 그 값에 걸려 있다.
export async function fetchMarketQuote(
  asset: MarketAsset,
  symbol: string,
  onError?: (e: unknown) => void,
): Promise<MarketQuote | null> {
  try {
    return await apiFetch<MarketQuote>(
      `/api/market/quote?asset=${asset}&symbol=${encodeURIComponent(symbol)}`,
    )
  } catch (e) {
    onError?.(e)
    return null
  }
}

// GET /api/market/fundamentals?symbol=AAPL — SEC EDGAR XBRL 연간(10-K) 값으로 계산한
// 매출 성장률·순이익률·ROE·부채비율·PER. **미국 종목만** 값이 있고, 없으면
// `available: false` + 사유(`notes`)가 온다 — 프런트가 0 으로 채우지 않는다(§178).
// 실패/미배포면 null. `onError` 계약은 위 함수들과 같다.
export async function fetchMarketFundamentals(
  symbol: string,
  onError?: (e: unknown) => void,
): Promise<MarketFundamentals | null> {
  try {
    return await apiFetch<MarketFundamentals>(
      `/api/market/fundamentals?symbol=${encodeURIComponent(symbol)}`,
    )
  } catch (e) {
    onError?.(e)
    return null
  }
}

// GET /api/market/superinvestors?symbol=MSFT — dataroma 요약표에서 그 종목을 **상위 10종목
// 안에** 담은 대가 목록. 13F 분기 공시라 최대 45일 지연된다(응답 `note` 가 그 사실을 싣는다).
// 실패/미배포면 null.
export async function fetchMarketSuperinvestors(
  symbol: string,
  onError?: (e: unknown) => void,
): Promise<MarketSuperinvestorHolders | null> {
  try {
    return await apiFetch<MarketSuperinvestorHolders>(
      `/api/market/superinvestors?symbol=${encodeURIComponent(symbol)}`,
    )
  } catch (e) {
    onError?.(e)
    return null
  }
}

export interface GraphGuideSection {
  key: string
  title: string
  summary: string
  points: string[]
  tip: string
}
export interface GraphGuide {
  sections: GraphGuideSection[]
}

// GET /api/guide/graph — 초보자 그래프 가이드(교육용). 미배포/실패면 null →
// UI가 내장 기본 가이드(자체 교육 콘텐츠)로 폴백. 가짜 시세가 아니므로 폴백 허용.
export async function fetchGraphGuide(): Promise<GraphGuide | null> {
  try {
    return await apiFetch<GraphGuide>('/api/guide/graph')
  } catch {
    return null
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 내장 모의투자 (/api/paper-trading/*) — 증권사 계정 없이 프로그램 안에서 매매
//
// 기존 경로와 별개다(무엇도 대체하지 않는다):
//   /api/account/*  실계좌(증권사 연동)  ·  /api/paper/*  기존 전역 페이퍼 트레이더
//
// ★§178★ 백엔드는 실시세가 없으면 체결을 만들지 않고 사유를 돌려준다.
//   UI 는 그 사유를 **그대로 보여줘야 한다.** 성공한 것처럼 꾸미지 않는다.
// ════════════════════════════════════════════════════════════════════════════

export type PaperFillStatus =
  | 'filled' | 'partial' | 'pending' | 'rejected' | 'no_market_data'

export interface PaperHolding {
  code: string
  qty: number
  avg_price: number
  /** 현재가를 못 가져오면 null — 0 이 아니다(모름과 0은 다르다). */
  cur_price: number | null
  eval_amount: number | null
  pnl: number | null
  pnl_rate: number | null
  valuation_available: boolean
  reason: string
  // ── 레버리지 자산군(선물)에서만 채워진다 ──────────────────────────────
  /** 진입 배율. 현물·주식은 1. */
  leverage?: number
  /** 이 포지션에 묶인 증거금. 1배면 null. */
  margin?: number | null
  /**
   * 강제청산 가격. ★반드시 화면에 보여줘야 한다★ 3배면 진입가 대비 약 33%,
   * 10배면 약 10%만 빠져도 증거금이 사라진다. 배율만 보여주고 청산가를 숨기면
   * 고객은 자기가 어디서 죽는지 모른 채 들어간다.
   */
  liquidation_price?: number | null
  /** 현재가가 청산가에서 몇 % 떨어져 있는지. 음수면 이미 청산 구간이다. */
  liquidation_gap_pct?: number | null
}

/** 강제청산된 포지션 — 포트폴리오 응답에 실려 온다. 화면은 사용자에게 알려야 한다. */
export interface PaperLiquidation {
  code: string
  qty: number
  avg_price: number
  liquidation_price: number
  market_price: number
  lost_margin: number
  leverage: number
  reason: string
  /**
   * 청산과 함께 취소된 **그 포지션의 청산 예약**(익절·손절). 닫을 것이 없어진
   * 주문이라 그대로 두면 화면에 영영 남는다 — 사라진 것은 반드시 알려야 한다.
   * 구버전 백엔드는 안 보낸다 → optional.
   */
  cancelled_orders?: PaperPendingOrder[]
}

/**
 * 자산군의 장 상태. 백엔드 `market_hours` 가 판정한다.
 *
 * ★왜 화면까지 오는가★ 장이 닫혔는데 시장가를 눌렀다가 거부당하고 나서야
 * 아는 것은 나쁜 경험이다. 버튼을 누르기 전에 알 수 있어야 한다.
 */
export interface PaperMarketSession {
  market: string
  is_open: boolean
  /** 그대로 띄우는 문구. 예 '정규장' / '장 마감 (다음 개장 08/24 09:00)' */
  label: string
  /** 다음 개장 시각(ISO). 24시간 자산군은 null. */
  next_open: string | null
  /** 예 '평일 09:00~15:30 (KST)' */
  schedule: string
  /** 공휴일을 반영하지 못한다는 한계 — 화면이 단정하지 않도록 함께 온다. */
  caveat: string
  /** 추가 필드(Q-192) — `MarketSessionResponse.mode` 와 같은 뜻. 사용은 다음 단계. */
  mode?: 'preopen' | 'regular' | 'afterhours' | 'closed'
  is_trading_day?: boolean
  times?: { open: string | null; close: string | null; after_market_end: string | null; special: string | null }
}

export interface PaperPortfolio {
  cash: number
  seed_cash: number
  stock_value: number
  total_asset: number
  unrealized_pnl: number
  unrealized_pnl_rate: number
  realized_pnl: number
  holdings: PaperHolding[]
  /** 평가하지 못한 종목이 있으면 true — 총자산을 단정해 보여주면 안 된다. */
  partial: boolean
  unpriced_codes: string[]
  notice: string
  trades_count: number
  /** 대기 매수 주문이 잡아둔 금액을 뺀 '주문 가능 금액'. */
  available_cash: number
  reserved_cash: number
  pending_orders: PaperPendingOrder[]
  /** 이번 조회에서 방금 체결된 대기 주문들 — 화면이 알려줄 수 있게. */
  newly_filled: PaperOrderResult[]
  /**
   * 이번 조회에서 강제청산된 포지션들(레버리지 자산군만).
   * 조용히 사라지면 고객은 무슨 일이 있었는지 모른다 — 반드시 알려야 한다.
   */
  liquidated?: PaperLiquidation[]
  /** 이 자산군이 지금 열려 있는지. 구버전 백엔드는 안 보낼 수 있어 optional. */
  market_session?: PaperMarketSession
  /** 이번 조회에서 유효기간이 지나 자동 취소된 예약주문 — 조용히 사라지면 안 된다. */
  expired_orders?: PaperPendingOrder[]
}

export interface PaperPendingOrder {
  order_no: string
  code: string
  side: 'buy' | 'sell'
  qty: number
  order_type: string
  limit_price: number
  reserved: number
  created_at: string
  /**
   * 유효 거래일(YYYY-MM-DD). 이 날 장이 끝나면 자동 취소되고 예수금이 풀린다 —
   * 실전 국내주식 지정가와 같다. null 이면 만료 없음(코인 등 24시간 자산군).
   */
  valid_date?: string | null
  /**
   * 가격은 닿았는데 **돈이 모자라 못 채운** 이유. 없으면(대부분) 그냥 가격
   * 대기 중이다. 갭에서 자주 생긴다 — 매도는 지정가 이상에서 체결되므로
   * 지정가 기준으로 잡아둔 증거금으로는 모자랄 수 있다.
   * 구버전 백엔드는 안 보낸다 → optional.
   */
  hold_reason?: string | null
  /** 그 사유가 마지막으로 갱신된 시각(ISO). */
  hold_at?: string | null
}

export interface PaperOrderResult {
  ok: boolean
  status: PaperFillStatus
  code: string
  side: 'buy' | 'sell'
  requested_qty: number
  filled_qty: number
  avg_price?: number
  remaining_qty?: number
  amount?: number
  commission?: number
  tax?: number
  net_amount?: number
  /** 'order_book' = 실호가 소진 체결 · 'last_price' = 호가 미연동, 현재가 체결 */
  fill_model?: 'order_book' | 'last_price' | null
  price_source?: string
  delayed?: boolean
  reason: string
  order_no?: string
  /** 지정가가 안 닿아 **대기 목록에 걸린** 주문 — 사라지지 않았다는 표시. */
  resting?: boolean
  /** 주문 시점의 장 상태 — 거부 사유가 '장 마감' 인지 구분하는 데 쓴다. */
  market_session?: PaperMarketSession
  limit_price?: number
}

export interface PaperTrade {
  order_no: string
  code: string
  side: 'buy' | 'sell'
  qty: number
  price: number
  amount: number
  commission: number
  tax: number
  realized_pnl: number
  fill_model: string | null
  price_source: string
  delayed: boolean
  ts: string
}

export interface PaperQuote {
  code: string
  available: boolean
  reason?: string
  price?: number
  change_rate?: number | null
  prev_close?: number | null
  volume?: number | null
  open?: number | null
  high?: number | null
  low?: number | null
  source?: string
  /**
   * 화면이 **그대로 띄울 수 있는** 출처 문구(`실시간 호가 기준` ·
   * `지연 시세(전일 종가 기준)` · `실시간 현재가 기준(호가 미연동)` ·
   * `실시간 현재가 기준(정규장 밖)`). 호가 응답에만 선언돼 있고 시세에는 빠져 있어
   * PC 가 이 칸을 통째로 버리고 있었다 — `lib/paperQuoteSourceNote` 가 옮긴다.
   * 옛 서버는 안 준다(`undefined` = 모름).
   */
  source_label?: string
  delayed?: boolean
}

export interface PaperOrderbookLevel { price: number; qty: number }

export interface PaperOrderbook {
  code: string
  asks: PaperOrderbookLevel[]
  bids: PaperOrderbookLevel[]
  available: boolean
  last_price?: number
  source?: string
  source_label?: string
  delayed?: boolean
  reason: string
}

export interface PaperChart {
  code: string
  /** 어느 자산군으로 조회했는지. 지원하지 않는 자산군이면 available=false 와 reason 이 온다. */
  market: PaperMarket
  available: boolean
  /** available=false 일 때 왜 없는지. 화면은 이 문장을 그대로 띄울 것 — 빈 차트만 보이면 안 된다. */
  reason?: string
  /**
   * 각 봉의 거래일(`YYYY-MM-DD`). 값·순서가 다른 배열과 1:1 로 맞는다.
   * 못 읽은 봉은 **빈 문자열**로 자리만 있다 — 화면은 그 라벨을 비울 것.
   * 예전 서버는 이걸 아예 주지 않았으므로 `undefined` 도 올 수 있다.
   */
  dates?: string[]
  opens?: number[]
  highs?: number[]
  lows?: number[]
  closes?: number[]
  volumes?: number[]
}

/**
 * 모의투자 자산군 — 실거래가 지원하는 5종을 그대로 지원한다.
 * 계좌는 자산군별로 분리 저장되므로 원화 계좌와 달러 계좌가 섞이지 않는다.
 */
export type PaperMarket = 'kr_stock' | 'crypto' | 'us_stock' | 'spot' | 'futures'

/** 자산군별 화면 표기·입력 규칙. 백엔드 `MARKETS` 와 짝을 이룬다. */
export interface PaperMarketMeta {
  label: string
  /** 계좌 통화 — 금액 표기에 쓴다. 달러 계좌에 '원' 을 붙이면 거짓 표기가 된다. */
  currency: 'KRW' | 'USD'
  /** 수량이 정수 단위인지. 주식은 1주, 코인은 0.001 같은 소수가 정상이다. */
  integerQty: boolean
  /** 계좌 초기화 시 기본 시드. 달러 계좌에 1천만을 주면 1천만 달러가 된다. */
  seed: number
  /** 레버리지 자산군인지 — 증거금·청산가를 화면에 함께 보여줘야 한다. */
  leveraged?: boolean
}

export const PAPER_MARKETS: Record<PaperMarket, PaperMarketMeta> = {
  kr_stock: { label: '국내주식', currency: 'KRW', integerQty: true, seed: 10_000_000 },
  crypto: { label: '코인(원화)', currency: 'KRW', integerQty: false, seed: 10_000_000 },
  us_stock: { label: '해외주식', currency: 'USD', integerQty: true, seed: 7_000 },
  spot: { label: '글로벌 현물', currency: 'USD', integerQty: false, seed: 7_000 },
  futures: { label: '글로벌 선물', currency: 'USD', integerQty: false, seed: 7_000, leveraged: true },
}

/** 금액 표기 — 통화에 맞는 기호와 자릿수. 달러를 '원' 으로 적으면 안 된다. */
export function paperMoney(v: number | null | undefined, market: PaperMarket): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  const { currency } = PAPER_MARKETS[market]
  return currency === 'USD'
    ? `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${Math.round(v).toLocaleString('ko-KR')}원`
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
  if (pnl === null || pnl === undefined || !Number.isFinite(pnl)) return '—'
  const ac = (assetClass || '').toLowerCase()
  const market: PaperMarket = ac === 'us_stock' ? 'us_stock' : ac === 'spot' ? 'spot' : ac === 'futures' ? 'futures' : 'kr_stock'
  return `${pnl >= 0 ? '+' : '-'}${paperMoney(Math.abs(pnl), market)}`
}

/**
 * 예약매매 정산 통화 — 자산군이 정한다. 백엔드 `fx_rate.detect_currency` 와 같은 구분.
 *
 * 미국주식=USD · 글로벌 현물/선물=USDT(달러 표기) · 국내주식·코인 원화마켓·
 * 국내선물옵션=KRW. 모르는 자산군은 원(안전 — 국내 고객이 다수다).
 */
export function scheduledCurrency(assetClass?: string | null): 'KRW' | 'USD' {
  const ac = (assetClass || '').toLowerCase()
  return ac === 'us_stock' || ac === 'spot' || ac === 'futures' ? 'USD' : 'KRW'
}

/**
 * 투입금 표기 — `entry_size_type` 이 **무엇을 세는지** 보고 단위를 붙인다.
 *
 * ★왜★ 화면은 `entry_size_value` 를 자산군도 사이즈 타입도 안 보고
 * `(v / 10000).toFixed(1)만` 으로만 찍고 있었다. 그런데 그 값이 세는 것은
 * 등록 폼(`sizeTypeFor`)이 자산군마다 다르게 정한다:
 *   국내주식·코인 → `krw`(원 금액) · 미국주식·글로벌 현물/선물 → `usdt`(달러 금액)
 *   국내선물·옵션 → `shares`(**계약 수**) · 웹훅은 `percent_balance`(**잔고 %**)
 * 그래서 3계약이 "0.0만", 잔고 20% 가 "0.0만", $1,000 이 "0.1만"(실제 135만원)
 * 으로 찍혔다 — 고객이 자기가 얼마를 넣는지 화면에서 읽을 수 없었다.
 *
 * 금액 표기는 새로 만들지 않고 모의투자가 쓰는 `paperMoney` 한 벌을 그대로 쓴다.
 * 수량 단위도 `fillQtyText` 와 같은 규약이다(정수 수량=주 · 소수 수량=개).
 * 선물·옵션은 '계약' — 등록 폼이 화면에 붙이는 단위와 같다.
 */
export function scheduledSizeText(
  sizeType: string | null | undefined,
  sizeValue: number | null | undefined,
  assetClass?: string | null,
): string {
  if (sizeValue === null || sizeValue === undefined || !Number.isFinite(sizeValue) || sizeValue <= 0) return '—'
  const st = (sizeType || '').toLowerCase()
  const ac = (assetClass || '').toLowerCase()
  if (st === 'percent_balance') return `잔고 ${sizeValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`
  if (st === 'shares') return scheduledQtyText(sizeValue, ac)
  // krw / usdt / 미지정 — 정산 통화 금액
  const market: PaperMarket = ac === 'us_stock' ? 'us_stock' : ac === 'spot' ? 'spot' : ac === 'futures' ? 'futures' : 'kr_stock'
  return paperMoney(sizeValue, market)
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
 * ★모바일 사본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function scheduledPriceText(price: number | null | undefined, assetClass?: string | null): string {
  if (price === null || price === undefined || !Number.isFinite(price) || price <= 0) return '—'
  const ac = (assetClass || '').toLowerCase()
  if (ac === 'kr_futures' || ac === 'kr_options') {
    const pd = price >= 1 ? 2 : Math.max(2, Math.min(8, Math.ceil(-Math.log10(price)) + 3))
    return `${price.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: pd })}pt`
  }
  const market: PaperMarket = ac === 'us_stock' ? 'us_stock' : ac === 'spot' ? 'spot' : ac === 'futures' ? 'futures' : 'kr_stock'
  const usd = market === 'us_stock' || market === 'spot' || market === 'futures'
  if (usd ? price >= 1 : price >= 1000) return paperMoney(price, market)
  const digits = Math.max(2, Math.min(8, Math.ceil(-Math.log10(price)) + 3))
  const body = price.toLocaleString(usd ? 'en-US' : 'ko-KR', { maximumFractionDigits: digits })
  return usd ? `$${body}` : `${body}원`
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
 * ★사본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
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
  const ac = (assetClass || '').toLowerCase()
  return ac === 'kr_futures' || ac === 'kr_options' ? '계약' : ac === 'stock' || ac === 'us_stock' ? '주' : '개'
}

export function scheduledQtyText(qty: number | null | undefined, assetClass?: string | null): string {
  if (qty === null || qty === undefined || !Number.isFinite(qty) || qty === 0) return '—'
  return `${qty.toLocaleString(undefined, { maximumFractionDigits: 8 })}${scheduledQtyUnit(assetClass)}`
}

const mq = (m: PaperMarket) => `market=${encodeURIComponent(m)}`

export function fetchPaperPortfolio(market: PaperMarket = 'kr_stock') {
  return apiFetch<PaperPortfolio>(`/api/paper-trading/portfolio?${mq(market)}`)
}

export function fetchPaperTrades(limit = 100, market: PaperMarket = 'kr_stock') {
  return apiFetch<{ trades: PaperTrade[] }>(
    `/api/paper-trading/trades?limit=${limit}&${mq(market)}`,
  )
}

/**
 * 국내주식 전 종목(약 2,900) 검색.
 *
 * ★왜 필요한가★ 고를 수 있는 국내 종목이 시그널 스캐너 유니버스 40개뿐이었다.
 * 자기가 아는 종목이 목록에 없으면 '실제 프로그램 체험' 이 되지 않는다.
 *
 * 정렬은 이름 앞부분 일치 우선, 같으면 시가총액 큰 순 — 상장목록이 주는 사실이지
 * 인기순·추천순 같은 주관적 순위가 아니다.
 */
export function searchPaperStocks(
  q: string,
  limit = 20,
  market: PaperMarket = 'kr_stock',
) {
  return apiFetch<{
    /**
     * market: 국내는 'KOSPI'/'KOSDAQ', 해외는 KIS 거래소코드 'NAS'/'NYS'/'AMS'.
     *   ★코인·글로벌에는 없다★ 거래소 목록이 주지 않는 값이므로 비워 둔다 —
     *   자리를 채우려고 지어내지 않는다(§178). 화면은 있을 때만 표시한다.
     * caution: 거래소가 지정한 사실만 담는다 — '관리종목' / '스팩' / ''(해외는 항상 '').
     */
    items: { code: string; name: string; market?: string; caution?: string }[]
    available: boolean
    /** 목록을 못 받았거나 결과가 없으면 그 사유가 온다. */
    reason: string
  }>(`/api/paper-trading/search?q=${encodeURIComponent(q)}&limit=${limit}&market=${market}`)
}

/**
 * 자산군별 검색창 안내문. **검색을 지원하지 않는 자산군은 `''`** 이며 화면은
 * 검색창을 띄우지 않는다(국내주식은 메인 화면 종목선택이 전 종목을 찾는다).
 *
 * ★왜 5자산군 전부인가★ 목록은 자산군마다 앞에서 잘린다 — 코인 원화마켓 60개
 * (실제 286개), 글로벌 현물·선물 각 40개(실제 733 / 701개, 2026-08-26 실측).
 * 잘린 뒤쪽에 있는 종목을 아는 고객은 그 자산군에서 **자기 종목을 고를 방법이
 * 아예 없었다.** 검색이 국내·해외주식에만 있었기 때문이다.
 */
export const PAPER_SEARCH_PLACEHOLDER: Record<PaperMarket, string> = {
  kr_stock: '',
  us_stock: '티커 또는 회사명으로 검색 (예: AAPL, Apple)',
  crypto: '코인 이름 또는 티커로 검색 (예: 리플, DOGE)',
  spot: '코인 티커로 검색 (예: SOL, PEPE)',
  futures: '코인 티커로 검색 (예: SOL, PEPE)',
}

/**
 * 모의투자가 실전과 **어디서 다른지**.
 *
 * ★왜 화면에 필요한가★ 모의의 목적은 실제 프로그램 체험이다. 무엇이 다른지
 * 모르면 체험이 아니라 오해가 된다. 좋다·나쁘다는 말하지 않고 차이만 보여준다.
 */
export function fetchPaperDisclosures(market: PaperMarket = 'kr_stock') {
  return apiFetch<{
    market: string
    items: { title: string; detail: string }[]
    notice: string
  }>(`/api/paper-trading/disclosures?${mq(market)}`)
}

export function fetchPaperQuote(code: string, market: PaperMarket = 'kr_stock') {
  return apiFetch<PaperQuote>(
    `/api/paper-trading/quote?code=${encodeURIComponent(code)}&${mq(market)}`,
  )
}

export function fetchPaperOrderbook(code: string, market: PaperMarket = 'kr_stock') {
  return apiFetch<PaperOrderbook>(
    `/api/paper-trading/orderbook?code=${encodeURIComponent(code)}&${mq(market)}`,
  )
}

/**
 * 모의투자 일봉 차트.
 *
 * ★자산군을 넘겨야 한다★ 예전에는 market 이 없어 코인 심볼을 넣어도 국내·미국
 * 주식 소스(FDR)로 갔고, 사유 없이 빈 결과가 왔다. 지금은 지원하지 않는
 * 자산군이면 available=false 와 사유가 온다 — 화면은 그 사유를 그대로 띄울 것.
 */
export function fetchPaperChart(code: string, days = 180, market: PaperMarket = 'kr_stock') {
  // 심볼은 쿼리로 보낸다 — 경로에 넣으면 슬래시 심볼(BTC/USDT)이 %2F 로 인코딩해도
  // 서버 라우팅 전에 풀려서 404 가 된다. 경로형 엔드포인트는 하위호환으로만 남아 있다.
  return apiFetch<PaperChart>(
    `/api/paper-trading/chart?code=${encodeURIComponent(code)}&days=${days}&${mq(market)}`,
  )
}

/**
 * 자산군별 거래 가능 종목. 코인은 업비트 원화마켓(공개 API) — 실패 시 빈 목록.
 *
 * `reason` 은 **거래소에 물었다가 못 받았을 때만** 채워진다(조각 ㋿¹²⁷).
 * 물어봤는데 0건이면 빈 문자열이다 — 그 둘을 화면이 같은 말로 접으면 §178 위반이다.
 */
export function fetchPaperMarkets(market: PaperMarket = 'kr_stock') {
  return apiFetch<{
    market: string
    available: boolean
    /** 왜 비었는지. 0건이거나 정상이면 `''` — 옛 서버는 이 키가 없다. */
    reason?: string
    items: { code: string; name: string }[]
  }>(`/api/paper-trading/markets?${mq(market)}`)
}

export function placePaperOrder(body: {
  code: string
  side: 'buy' | 'sell'
  qty: number
  order_type: '지정가' | '시장가'
  price?: number
  market?: PaperMarket
}) {
  return apiFetch<PaperOrderResult>('/api/paper-trading/order', {
    method: 'POST',
    body: JSON.stringify({ market: 'kr_stock', ...body }),
  })
}

/**
 * 모의투자 계좌 초기화.
 *
 * ★시드를 기본으로 넘기지 않는다★ 10,000,000 을 하드코딩해 두면 달러 계좌에
 * 원화 기준값이 들어간다. 생략하면 백엔드가 자산군 시드를 쓴다 — 기준이
 * 한 곳에만 있어야 어긋나지 않는다.
 */
export function resetPaperAccount(market: PaperMarket = 'kr_stock', seedCash?: number) {
  return apiFetch<{ ok: boolean; cash: number; seed_cash: number }>(
    '/api/paper-trading/reset',
    {
      method: 'POST',
      body: JSON.stringify(seedCash === undefined ? { market } : { seed_cash: seedCash, market }),
    },
  )
}

export function fetchPaperPending(market: PaperMarket = 'kr_stock') {
  return apiFetch<{
    pending_orders: PaperPendingOrder[]
    reserved_cash: number
    available_cash: number
    newly_filled: PaperOrderResult[]
  }>(`/api/paper-trading/pending?${mq(market)}`)
}

export function cancelPaperOrder(orderNo: string, market: PaperMarket = 'kr_stock') {
  return apiFetch<{ ok: boolean; order_no: string; message: string }>(
    `/api/paper-trading/order/${encodeURIComponent(orderNo)}?${mq(market)}`,
    { method: 'DELETE' },
  )
}

export interface PaperEquityPoint {
  ts: string
  total_asset: number
  cash: number
  stock_value: number
  /** 이 시점 평가에서 빠진 종목이 있었는지 — 그래프가 밝혀야 한다. */
  partial: boolean
}

export interface PaperPerformance {
  closed_trades: number
  wins: number
  losses: number
  /** 거래가 없으면 null — '승률 0%'(다 졌다)와 구분된다. */
  win_rate: number | null
  avg_win: number
  avg_loss: number
  profit_factor: number | null
  realized_pnl: number
  max_drawdown_pct: number | null
  equity_points: number
  /**
   * 최대낙폭은 **화면을 연 시점의 총자산**으로만 계산된다. 하루에 두 번만 열어 본
   * 사람은 그 사이의 더 깊은 하락이 기록되지 않아 실제보다 작게 나온다.
   * 실전보다 좋아 보이는 방향이라 화면이 반드시 밝혀야 한다(§178).
   */
  mdd_sampled?: boolean
  notice_mdd?: string
  /** 총자산 시계열도 상한에서 잘린다 — 그 이전 구간의 낙폭은 빠진다. */
  equity_truncated?: boolean
  /** 거래내역은 잘려도 승률·손익 통계는 전체 누적이다. */
  trades_kept?: number
  history_truncated?: boolean
  /** 시드 대비 실현 수익률(%). 금액만으로는 계좌 크기가 다른 자산군끼리 비교가 안 된다. */
  realized_pnl_rate: number | null
  /** 첫 거래부터 며칠째인지. '3일 해보고 70%' 와 '3개월 해보고 55%' 는 다른 이야기다. */
  days_active: number | null
  /** 최근 절반의 승률 — 전체와 나란히 보면 추세가 드러난다. 표본 부족하면 null. */
  recent_win_rate: number | null
  /** 표본이 적으면 false — 화면은 승률을 단정해 보여주면 안 된다. */
  reliable: boolean
  notice: string
  excludes_open_positions: boolean
  notice_open: string
  equity_curve: PaperEquityPoint[]
  seed_cash: number
}

/** 자산군 한 줄 요약 — /summary 응답의 각 행. */
export interface PaperMarketSummary {
  market: PaperMarket
  label: string
  currency: 'KRW' | 'USD'
  leveraged: boolean
  /** 거래가 없으면 false — '수익률 0%'(본전)와 구분해야 한다. */
  started: boolean
  seed_cash: number
  total_asset: number
  /** 시드 대비 총자산 변화율(%). 통화·크기가 달라 **금액으로는 비교가 안 된다.** */
  total_return_pct: number | null
  realized_pnl: number
  closed_trades: number
  win_rate: number | null
  days_active: number | null
  reliable: boolean
  /** 평가 못 한 종목이 있으면 true — 총자산을 단정해 보여주면 안 된다. */
  partial: boolean
}

export interface PaperAllMarkets {
  markets: PaperMarketSummary[]
  started_count: number
  /** 표본이 충분해 '비교할 만한' 자산군만. 나머지는 참고용이다. */
  comparable: PaperMarket[]
  notice: string
}

/**
 * 5자산군 계좌를 한 번에 비교 — 어디서 잘하고 있는지 보기 위한 것.
 *
 * ★사실 보고이지 투자 판단 제안이 아니다★ 어느 자산군을 하라거나 실전으로
 * 가라는 해석을 화면에 붙이면 투자자문이 된다 — 숫자만 보여준다.
 */
export function fetchPaperAllMarkets() {
  return apiFetch<PaperAllMarkets>('/api/paper-trading/summary')
}

export function fetchPaperPerformance(market: PaperMarket = 'kr_stock') {
  return apiFetch<PaperPerformance>(`/api/paper-trading/performance?${mq(market)}`)
}

// ── 실전 전환 준비 상태 (/api/paper-trading/go-live/readiness) ──────────────
// 모의로 만져 본 다음 **무엇이 남았는지**. 읽기 전용이며 전환을 실행하지 않는다.

/** 준비물 한 줄. `done=false` 면 `how`(방법) 또는 `detail`(사유)이 남은 일이다. */
export interface GoLiveRequirement {
  key: 'license' | 'connection' | 'practice' | string
  label: string
  done: boolean
  detail: string
  how: string
  /** false 면 갖추지 않아도 전환을 막지 않는다. */
  blocking: boolean
  /**
   * 화면이 **그 자리에서 열어 줄 수 있는 곳**. 빈 문자열이면 열어 줄 곳이 없다.
   * ★모르는 값이 오면 버튼을 만들지 마라★ 없는 화면으로 보내는 것보다
   * 문구만 보여주는 편이 낫다.
   */
  action: GoLiveAction | string
}

/** 실전 연결을 실제로 하는 창. 서버가 준비물마다 알려 준다. */
export type GoLiveAction = 'connect_broker' | 'connect_exchange' 

export interface GoLiveMarket {
  market: PaperMarket
  label: string
  currency: 'KRW' | 'USD'
  leveraged: boolean
  /** 제품이 이 자산군의 실거래를 지원하는가. false 면 준비물을 갖춰도 못 간다. */
  supported: boolean
  /** 준비물이 갖춰졌다는 뜻일 뿐, 수익이 난다는 뜻이 **아니다**. */
  ready: boolean
  blocking: string[]
  requirements: GoLiveRequirement[]
  practice: {
    started: boolean
    closed_trades: number
    days_active: number | null
    /** 표본이 적으면 false — 승률을 단정해 보여주면 안 된다. */
    reliable: boolean
    win_rate: number | null
  }
  /**
   * 고객이 이 자산군을 실전으로 넘어갔다고 **표시했는가**.
   * ★주문 권한이 아니다★ 표시했다고 실주문이 열리지 않는다 — 실주문 가능
   * 여부는 라이선스·증권사 실전 키가 정한다. 이건 기록일 뿐이다.
   */
  went_live: boolean
  /** 표시한 시각(`YYYY-MM-DD HH:MM KST`). 표시한 적이 없으면 빈 문자열. */
  went_live_at: string
  /**
   * 다음에 할 일 한 가지. 없으면 빈 문자열.
   * 이미 넘어갔다고 표시했고 남은 준비물도 없으면 비어서 온다 — 넘어간 고객에게
   * 같은 안내를 계속 들이밀지 않기 위해서다. 라이선스가 만료되는 등 다시 막히면
   * 이 값이 **되돌아온다**.
   */
  next_step: string
  /** 그 일을 하는 창. 빈 문자열이면 창 하나로 끝나지 않는 일이다. */
  next_step_action: GoLiveAction | string
}

export interface GoLiveReadiness {
  markets: GoLiveMarket[]
  ready_markets: PaperMarket[]
  /** 고객이 실전으로 넘어갔다고 표시한 자산군. */
  live_markets: PaperMarket[]
  license: GoLiveRequirement
  /** ★그대로 띄울 것★ 해석을 덧붙이면 투자자문이 된다. */
  notice: string
}

/**
 * 실전 전환 준비 상태 — 자산군별 라이선스·실거래 연결·연습 기록.
 *
 * ★화면은 이 응답을 사실 그대로만 보여준다★ "지금 실전 가세요" 류의 해석을
 * 붙이면 투자자문이 된다. `supported:false` 자산군은 사유 문구를 그대로 띄운다.
 */
export function fetchGoLiveReadiness() {
  return apiFetch<GoLiveReadiness>('/api/paper-trading/go-live/readiness')
}

/** 전환 표시 결과. `ok:false` 면 `reason` 을 **그대로** 보여준다(§178). */
export interface GoLiveMarkResult {
  ok: boolean
  market?: PaperMarket | string
  /** 이미 표시돼 있었는가. */
  already?: boolean
  went_live_at?: string
  message?: string
  /** 표시하지 못한 사유. 성공한 것처럼 꾸미지 않는다. */
  reason?: string
  blocking?: string[]
}

/**
 * "이 자산군은 실전으로 넘어갔다" 고 남긴다 — **기록이지 주문이 아니다**.
 *
 * ★여기서 실자금 주문이 나가지 않는다★ 이 호출로 열리는 주문 권한은 하나도
 * 없다. 준비물이 안 갖춰졌으면 서버가 `ok:false` 와 사유를 준다.
 */
export function markGoLive(market: PaperMarket) {
  return apiFetch<GoLiveMarkResult>('/api/paper-trading/go-live/mark', {
    method: 'POST',
    body: JSON.stringify({ market }),
  })
}

/** 잘못 표시했을 때 되돌린다 — 해제하면 남은 준비물 안내가 다시 보인다. */
export function unmarkGoLive(market: PaperMarket) {
  return apiFetch<GoLiveMarkResult>('/api/paper-trading/go-live/unmark', {
    method: 'POST',
    body: JSON.stringify({ market }),
  })
}

// ── 모의투자 전략매매(Phase 1, 2026-11-02) — /api/paper-trading/strategy/* ──
// 실전 예약매매(`ScheduledStrategyCreateBody`/`ScheduledStrategyDto`)와 최대한
// 같은 모양이다 — 백엔드 `app/api/routes/paper_strategy.py` 머리말이 밝힌 설계
// 의도대로, 데스크톱 `StrategyForm.tsx` 가 이미 가진 레이아웃(Row/Help)을
// `PaperStrategyForm.tsx` 가 재사용한다. 실전과 다른 점 둘:
//   · `instance_id`/`asset_class` 대신 `market`(모의투자 자산군 키)을 받는다.
//   · 사전동의가 필수가 아니다(실자금이 아니라 자본시장법 §6 근거가 없다).
// Phase 1 엔진이 평가하는 것: 진입·물타기(DCA)·절반매도·전량청산(익절/손절/
// 보유선)·반복매매. 자동보유선·분할매수매도·종가매수매도·신용거래는 등록만
// 받고 아직 효과가 없다(`unevaluated_fields`) — 이 폼은 그 칸을 애초에 보여주지
// 않는다(§178: 조용한 미지원 대신 노출하지 않는 쪽을 택했다).
export type PaperStrategyEntryType =
  | 'price_below' | 'price_above' | 'rsi_below' | 'macd_cross_up' | 'ma_cross_up' | 'bb_lower' | 'market' | 'finq_condition'

export interface PaperStrategyCreateBody {
  market: PaperMarket
  symbol: string
  symbol_name?: string
  entry_condition_type?: PaperStrategyEntryType
  entry_value?: number
  entry_size_type?: 'usdt' | 'krw' | 'shares' | 'percent_balance'
  entry_size_value: number
  take_profit_pct?: number
  stop_loss_pct?: number
  trailing_arm_pct?: number | null
  trailing_distance_pct?: number | null
  use_market_exit?: boolean
  dca_max_tiers?: number
  dca_drop_pct?: number
  dca_multiplier?: number
  half_sell_pct?: number | null
  recursive?: boolean
  recursive_max_cycles?: number
  hold_line_pct?: number | null
  expires_in_days?: number
  consent_accepted?: boolean
  consent_signature?: string
  note?: string
}

/** 모의투자 전략 응답 — 실전 `ScheduledStrategyDto`와 같은 모양(백엔드 `_to_out`). */
export interface PaperStrategyOut {
  id: number
  user_id: number
  market: PaperMarket
  symbol: string
  symbol_name: string
  entry_condition_type: string
  entry_value: number
  entry_size_type: string
  entry_size_value: number
  take_profit_pct: number
  stop_loss_pct: number
  trailing_arm_pct: number | null
  trailing_distance_pct: number | null
  use_market_exit: boolean
  dca_max_tiers: number
  dca_drop_pct: number
  dca_multiplier: number
  dca_current_tier: number
  half_sell_pct: number | null
  half_sold: boolean
  recursive: boolean
  recursive_max_cycles: number
  cycle_count: number
  hold_line_pct: number | null
  status: 'pending_entry' | 'entered' | 'exited' | 'expired' | 'cancelled'
  status_label: string
  entry_filled_at: string | null
  entry_fill_price: number
  entry_fill_qty: number
  exit_filled_at: string | null
  exit_fill_price: number
  exit_fill_qty: number | null
  exit_reason: string
  exit_reason_label: string
  realized_pnl: number
  realized_pnl_pct: number
  last_check_at: string | null
  last_check_note: string
  last_fail_reason: string
  expires_at: string | null
  note: string
  entry_fill_confirmed: boolean
  exit_fill_confirmed: boolean
  entry_fill_source: string
  exit_fill_source: string
  live_order_supported: boolean
  live_order_notice: string
  /** Phase 1 이 등록만 받고 아직 평가하지 않는 필드 이름 — §178: 조용한 미지원 금지. */
  unevaluated_fields: string[]
}

export function registerPaperStrategy(body: PaperStrategyCreateBody) {
  return apiFetch<PaperStrategyOut>('/api/paper-trading/strategy/register', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function fetchPaperStrategies(market?: PaperMarket) {
  const q = market ? `?${mq(market)}` : ''
  return apiFetch<{ strategies: PaperStrategyOut[] }>(`/api/paper-trading/strategy/list${q}`)
}

export function fetchPaperStrategy(id: number) {
  return apiFetch<PaperStrategyOut>(`/api/paper-trading/strategy/${id}`)
}

/** 상태만 `cancelled` 로 — 보유 중인 포지션은 그대로 둔다(백엔드 문서 그대로). */
export function cancelPaperStrategy(id: number) {
  return apiFetch<PaperStrategyOut>(`/api/paper-trading/strategy/${id}`, { method: 'DELETE' })
}

// ── 라이선스 요금표 (PaymentModal 자리표시자 제거용, 2026-09-06) ─────────────
// 백엔드 GET /api/payment/prices — `{prices: {gold|platinum|diamond: 원}, note}`.
// note 는 서버가 쓴 결제 방식 안내(실측: 「현재 수기 처리 모드 — 계좌이체 후
// 어드민에서 수동 연장」). ★이 값은 **라이선스 등급** 가격이지 '증권사 1개 추가'
// 단가가 아니다★ — 서버에 증권사 추가 단가는 없다(§178: 없는 값을 채우지 않는다).
export interface LicensePricesResponse {
  prices?: Record<string, unknown> | null
  note?: string | null
}

export async function fetchLicensePrices() {
  return apiFetch<LicensePricesResponse>('/api/payment/prices')
}

// ── 등급별 요금 + 한도 (등급 비교표, 2026-09-07 조각 ㉡-3ᵃ) ──────────────────
// 백엔드 GET /api/payment/plans — `/prices` 는 **금액만** 준다. 등급을 올릴지
// 정하려는 고객은 「500만원과 800만원이 무엇이 다른지」를 볼 자리가 없었다.
// ★한도는 «결제하면 실제로 받는» 라이선스 종류 기준이다★ 등급 이름(gold)과
// 발급되는 종류(starter)가 두 벌이라 서버가 둘 다 준다 — 화면도 둘 다 적는다.
export async function fetchLicensePlans() {
  return apiFetch<PlansResponse>('/api/payment/plans')
}

// ─── 고객 게시판 (오류신고·건의) — 백엔드 app/api/routes/support.py ────────────
//   ★한 방향 접수(`/api/v1/consult/submit`)와 다르다★ 그쪽은 보내면 끝이라 고객이
//   자기가 무엇을 보냈는지도, 답이 왔는지도 다시 볼 수 없었다. 이쪽은 왕복이다.
//   조회는 **본인 글만**이다(서버가 남의 글을 404 로 감춘다) — 운영자만 scope=all.
//   ★인증 필요★ 전부 로그인 사용자 경로다. 토큰은 apiFetch 가 붙인다.

export interface SupportPost {
  id: number
  kind: string
  /** 서버가 주는 화면 문구. 화면에서 어휘를 새로 짓지 않는다. */
  kind_label: string
  title: string
  app_version: string
  platform: string
  status: string
  status_label: string
  /** 운영자 답변 + 내가 덧붙인 설명의 **합**이다 — 「답변 수」가 아니다(§178). */
  reply_count: number
  /**
   * 그 중 **운영자가 쓴 답변만** 실제로 센 수. 「답이 왔는가」를 말할 수 있는 유일한 값이다.
   * ★없을 수 있다★ 이 필드가 생기기 전 서버에 붙으면 `undefined` 다 — 그때는
   * 0 으로 읽어 「답변 없음」이라 말하지 않는다(`supportStaffReplyText` 참고).
   */
  staff_reply_count?: number
  /**
   * 「**지금** 이 글이 답을 기다리는가」. 마지막으로 말을 건 쪽이 고객이면 true 다.
   * ★`staff_reply_count > 0` 으로는 못 말한다★ 운영자가 한 번 답한 뒤 내가 다시 물은
   * 글은 답변 수가 1 이상이면서도 **아직 답을 기다리는 중**이다.
   * ★없을 수 있다★ 이 필드가 생기기 전 서버에 붙으면 `undefined` 다 — 그때는 false 로
   * 읽어 「답이 갔다」고 말하지 않는다(`supportAnswerBadge` 참고).
   */
  awaiting_reply?: boolean
  created_at: string | null
  updated_at: string | null
  content?: string
}

export interface SupportReply {
  id: number
  is_staff: boolean
  /** '운영자' | '작성자' — 서버가 정한다. */
  author_label: string
  content: string
  created_at: string | null
}

export interface SupportPostDetail extends SupportPost {
  content: string
  replies: SupportReply[]
}

export interface SupportListResp {
  posts: SupportPost[]
  total: number
  page: number
  size: number
}

/** GET /api/support/posts — 내 글만. */
export async function listSupportPosts(params?: { page?: number; size?: number }) {
  const q = new URLSearchParams()
  if (params?.page) q.set('page', String(params.page))
  if (params?.size) q.set('size', String(params.size))
  const qs = q.toString()
  return apiFetch<SupportListResp>(`/api/support/posts${qs ? `?${qs}` : ''}`)
}

/** GET /api/support/posts/{id} — 본문 + 답글(운영자 답변 포함). */
export async function getSupportPost(id: number) {
  return apiFetch<SupportPostDetail>(`/api/support/posts/${id}`)
}

/**
 * POST /api/support/posts — 글 작성.
 * `app_version`·`platform` 은 **클라이언트가 아는 사실**이라 실어 보낸다(서버는 추정하지
 * 않는다). 버전을 못 읽었으면 **빈 값으로 보낸다** — 틀린 버전을 적으면 CS 가 엉뚱한
 * 빌드를 확인한다(§178, TitleBar 와 같은 원칙).
 */
export async function createSupportPost(body: {
  kind: string
  title: string
  content: string
  app_version?: string
  platform?: string
}) {
  return apiFetch<SupportPostDetail>('/api/support/posts', {
    method: 'POST',
    body: JSON.stringify({
      kind: body.kind,
      title: body.title,
      content: body.content,
      app_version: body.app_version || '',
      platform: body.platform || 'desktop',
    }),
  })
}

/** POST /api/support/posts/{id}/replies — 고객이 덧붙이는 추가 설명. */
export async function addSupportReply(postId: number, content: string) {
  return apiFetch<SupportReply>(`/api/support/posts/${postId}/replies`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  })
}

// ── 🔔 알림함 (조각 ⓜ-2) ──────────────────────────────────────────
// `GET /api/notifications` — 본인 실주문 감사 로그 + 저장된 알림(장전 브리핑·마감
// 요약·이상 변동·어드민 푸시)을 서버가 시간순으로 합쳐서 준다.
// ★PC 에는 이 경로를 부르는 곳이 여태 0곳이었다★ 폰에만 알림 화면이 있어서
// PC 로만 쓰는 고객은 푸시를 놓치면 그날 브리핑을 다시 볼 수 없었다.
// 응답의 `partial`/`missing` 은 **버리지 않는다** — 저장된 알림을 못 읽었다는
// 서버의 고백이라, 짧아진 목록을 「알림이 없다」로 읽으면 안 된다(§178).
export async function listNotifications(params?: { days?: number; limit?: number }) {
  const q = new URLSearchParams()
  if (params?.days) q.set('days', String(params.days))
  if (params?.limit) q.set('limit', String(params.limit))
  const qs = q.toString()
  return apiFetch<NotificationsResp>(`/api/notifications${qs ? `?${qs}` : ''}`)
}

/**
 * 「모두 읽음」 — 읽음 기준 시각을 **서버에** 남긴다(조각 ⓜ-1ᵇ).
 * ★기기 로컬에 두지 않는다★ PC 와 폰이 같은 기준을 본다.
 * ★저장 실패도 HTTP 200 이다★ 호출부는 본문 `ok` 를 직접 봐야 한다(`isReadSyncOk`).
 */
export async function markAllNotificationsRead(until?: string | null) {
  return apiFetch<ReadSyncResponse>('/api/notifications/read-all', {
    method: 'POST',
    body: JSON.stringify(until ? { until } : {}),
  })
}

/** 「읽음 초기화」 — 기준을 지워 다시 안 읽음으로 되돌린다. */
export async function resetNotificationsRead() {
  return apiFetch<ReadSyncResponse>('/api/notifications/read-reset', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}
