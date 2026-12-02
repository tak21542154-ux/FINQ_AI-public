/**
 * sessionExpiryRedirect — 세션이 정말로 끝난 회에 «로그인 화면으로 보내는» 판정
 * (2026-09-16)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ refresh 토큰까지 만료되면
 * (`src/api/client.ts` 가 `clearToken()` 하고 `AuthExpiredError` 를 던지는 그 자리)
 * 화면마다 「인증이 만료되었습니다」가 뜬다. 그런데 그 신호를 받아 **로그인 화면으로
 * 보내는 곳이 0곳**이었다 — `isAuthExpiredError` 를 쓰는 곳은
 * `src/lib/cryptoHomeSections.ts` 한 곳뿐이고 거기서도 «안내 문구»만 바꾼다.
 * 고객은 무엇이 잘못됐는지 모른 채 헤더의 나가기 아이콘을 스스로 찾아 눌러야
 * 다시 들어올 수 있었다.
 *
 * ★여기에 화면이 없는 이유★ 이 파일은 import 0개의 순수 판정이다(vitest 가 읽는다).
 * 실제 이동은 `app/_layout.tsx` 가 하고, 이 파일은 **어디로 보낼지/보낼지 말지**만 답한다.
 */

import { LOGIN_RETURN_ROUTES } from './loginRedirect'

/** 로그인 화면이 「왜 여기로 왔는지」를 알아보는 칸. */
export const SESSION_EXPIRED_PARAM = 'expired'

/**
 * 로그인 화면에 적는 사유.
 *
 * ★§178 — 아는 것만 말한다★ 「비밀번호가 틀렸다」도 「서버가 죽었다」도 아니다.
 * 우리가 아는 것은 «로그인 유지 기간이 끝났다» 하나뿐이고, 고객이 할 일은 다시
 * 로그인하는 것 하나뿐이다. 계정에 문제가 생긴 것처럼 읽히면 고객은 멀쩡한 계정을
 * 지우려 든다(`biometricFailNote` 와 같은 이유).
 */
export const SESSION_EXPIRED_NOTICE =
  '로그인 유지 기간이 지나 자동으로 로그아웃되었습니다. 다시 로그인해 주세요.'

/** 인증 화면들 — 여기서 만료 신호가 와도 «또 로그인 화면으로» 밀지 않는다. */
const AUTH_SCREENS: readonly string[] = ['/login', '/signup']

/** `usePathname()` 이 주는 값을 비교할 수 있는 꼴로 — 물음표 뒤·끝 슬래시를 뗀다. */
export function normalizePath(pathname: unknown): string {
  if (typeof pathname !== 'string') return ''
  const cut = pathname.split('?')[0].split('#')[0].trim()
  if (!cut) return ''
  const withSlash = cut.startsWith('/') ? cut : `/${cut}`
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : withSlash
}

/** 지금 화면에서 로그인 화면으로 보내도 되는가. */
export function shouldLeaveForLogin(pathname: unknown): boolean {
  return !AUTH_SCREENS.includes(normalizePath(pathname))
}

/**
 * 만료된 회에 `router.replace` 에 그대로 넘길 값. 보내지 않을 회에는 `null`.
 *
 * ★돌아갈 곳은 «미리 적어 둔 길»일 때만 싣는다★ 지금 화면 경로를 그대로 `next` 에
 * 담으면, 로그인 직후에 아무 화면으로나 떨어뜨릴 수 있는 길이 생긴다. 판정은 이미
 * `lib/loginRedirect` 에 한 벌 있으므로 그 목록(`LOGIN_RETURN_ROUTES`)을 그대로 쓴다 —
 * 목록 밖이면 `next` 없이 보내고, 로그인 뒤에는 종전대로 첫 화면이다.
 */
export function sessionExpiredHref(
  pathname: unknown,
): { pathname: string; params: Record<string, string> } | null {
  if (!shouldLeaveForLogin(pathname)) return null
  const here = normalizePath(pathname)
  const params: Record<string, string> = { [SESSION_EXPIRED_PARAM]: '1' }
  if (LOGIN_RETURN_ROUTES.includes(here)) params.next = here
  return { pathname: '/login', params }
}

/**
 * 로그인 화면이 받은 칸 → 적을 사유. 만료로 온 회가 아니면 `null`(아무 말도 안 한다).
 * 같은 이름이 여러 번이면 첫 값만 본다(`loginReturnTarget` 과 같은 규칙).
 */
export function sessionExpiredNotice(
  all: Record<string, unknown> | null | undefined,
): string | null {
  if (!all || typeof all !== 'object' || Array.isArray(all)) return null
  const raw = (all as Record<string, unknown>)[SESSION_EXPIRED_PARAM]
  const one = Array.isArray(raw) ? raw[0] : raw
  return typeof one === 'string' && one.trim() === '1' ? SESSION_EXPIRED_NOTICE : null
}
