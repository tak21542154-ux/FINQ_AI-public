/**
 * loginRedirect — 로그인 뒤 «어디로 돌려보낼 것인가» (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 앞 회차(`a66f8faed`)가 고객 게시판의 비로그인
 * 자리에 [로그인하러 가기] 를 붙였다. 그런데 로그인에 성공하면 `app/login.tsx` 의 세
 * 자리가 전부 `router.replace('/(tabs)')` 로 못박혀 있어(`:42` 생체인증 자동 ·
 * `:58` 아이디/비밀번호 · `:79` 생체인증 버튼), 고객은 **첫 화면으로 떨어진다.**
 * 크래시 화면 → [오류신고·건의] → [로그인하러 가기] 로 온 고객은 로그인을 마친 뒤
 * 다시 설정 › 고객 지원 › 오류신고·건의 를 **손으로 찾아 들어가야** 했다.
 *
 * ★§178 — 가라는 곳만 간다★ 로그인 화면에 실려 온 글자를 그대로 경로로 쓰지 않는다.
 * 우리가 **미리 적어 둔 목록**에 있는 길일 때만 그리로 보내고, 그 밖은 전부 첫 화면이다.
 * 목록에 없는 글자를 조용히 통과시키면, 링크 한 줄로 로그인 직후의 고객을 아무 화면에나
 * 떨어뜨릴 수 있다.
 *
 * ★목록에 «지금 보내는 자리»만 적는다★ 「있으면 좋을 것 같다」로 늘리지 않는다.
 * 지금 `next` 를 실어 보내는 곳은 고객 게시판 한 곳뿐이다(`app/support.tsx`,
 * `supportBoardView.NEED_LOGIN_ACTION`).
 */

/** 로그인 뒤 기본으로 가는 곳 — 종전 그대로. */
export const LOGIN_DEFAULT_ROUTE = '/(tabs)'

/**
 * 돌아가도 되는 길. **여기 없는 값은 전부 첫 화면으로 돌린다.**
 * 늘릴 때는 그 화면이 로그인 직후에 열려도 되는지 한 번 더 보고 늘린다.
 *
 * ★`/order` 를 넣은 근거 (2026-09-16, BACKLOG ˢᵉ-a)★ 세션이 만료되면
 * `sessionExpiredHref` 가 어느 화면에서든 `/login` 으로 보내는데, 주문 화면에서
 * 만료된 고객은 목록 밖이라 로그인을 마치면 **첫 화면**이었다 — 종목을 다시 고르고
 * 주문 화면을 다시 찾아 들어가야 했다. 「로그인 직후에 열려도 되는가」는
 * `lib/orderReturnAfterLogin` 의 머리말에 소스 근거를 적어 두었다(요지: 이 화면은
 * **경로 칸으로 주문을 만들지 않는다** — 종목·계좌는 앱 안의 store 에서 오고, 주문은
 * 고객이 확인창까지 눌러야 나간다).
 */
export const LOGIN_RETURN_ROUTES: readonly string[] = ['/support', '/order']

/**
 * 로그인 화면이 받은 `next` → 실제로 보낼 경로.
 *
 * 배열이 오면(expo-router 는 같은 이름이 여러 번이면 배열을 준다) **첫 값만** 본다.
 * 못 알아보는 값·빈 값·목록 밖은 전부 `'/(tabs)'`.
 */
export function loginReturnTarget(next: unknown): string {
  const raw = Array.isArray(next) ? next[0] : next
  if (typeof raw !== 'string') return LOGIN_DEFAULT_ROUTE
  const trimmed = raw.trim()
  if (!LOGIN_RETURN_ROUTES.includes(trimmed)) return LOGIN_DEFAULT_ROUTE
  return trimmed
}

/** 돌아갈 곳이 실려 왔는가(= 로그인 화면이 「돌아간다」고 말해도 되는가). */
export function hasLoginReturnTarget(next: unknown): boolean {
  return loginReturnTarget(next) !== LOGIN_DEFAULT_ROUTE
}

/* ──────────────────────────────────────────────────────────────────────────
 * 「돌아갈 곳」 옆에 **함께 실려 온 칸**을 넘겨준다 (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 앞 회차(`81eec1c34`)가 크래시 화면에서 온
 * 고객에게 **글쓰기가 열린** 게시판(`/support?write=1`)을 열어 줬다. 그런데 그때
 * 로그아웃 상태면 게시판은 글쓰기를 열지 않고(`app/support.tsx` — 로그인 안내 위에
 * 빈 글쓰기 칸을 겹치지 않는다) [로그인하고 돌아오기] 를 내민다. 그 손잡이가 싣는
 * 것은 `next` **하나뿐**이었으므로, 로그인을 마치고 돌아온 자리는 **목록**이었다 —
 * 고객은 방금 난 오류를 붙일 칸에 닿으려고 [＋ 오류신고·건의 남기기] 를 한 번 더
 * 눌러야 했다. 크래시에서 온 길인데 로그인 여부에 따라 도착지가 갈렸다.
 *
 * ★§178 — 넘겨주는 칸도 «미리 적어 둔 것»만★ 로그인 화면에 실려 온 칸을 전부 다음
 * 화면에 쏟아 붓지 않는다. 여기 적은 이름만, 그것도 **돌아갈 곳이 목록 안일 때만**
 * 넘어간다. 첫 화면으로 돌리는 회(= 못 알아보는 `next`)에는 아무 칸도 안 붙인다 —
 * 링크 한 줄로 첫 화면에 엉뚱한 칸을 실어 보낼 길을 만들지 않는다.
 * 값이 옳은지는 **받는 화면**이 제 규칙으로 다시 본다(`supportOpensWrite` 는 `'1'`
 * 한 글자만 참으로 본다). 여기서 하는 일은 「넘겨줘도 되는 이름인가」 하나뿐이다.
 * ────────────────────────────────────────────────────────────────────────── */

/**
 * 돌아갈 때 **함께 넘겨주는** 칸 이름. 여기 없는 이름은 전부 버린다.
 * 늘릴 때는 그 칸이 로그인 직후에 실려 가도 되는지 한 번 더 보고 늘린다.
 * 지금 넘겨주는 것은 둘이다 — 게시판의 `write`(= 글쓰기를 열어 달라)와,
 * ★`expired`(= 로그인 유지 기간이 끝나서 밀려났던 길이다)★. 뒤엣것은
 * `sessionExpiryRedirect.SESSION_EXPIRED_PARAM` 과 **같은 이름이어야 한다** —
 * 그 파일이 이 파일을 읽으므로(순환) 여기서 import 하지 않고 글자로 적되,
 * 둘이 어긋나지 않게 `loginRedirect.test.ts` 가 대조한다.
 * 이 칸이 넘어가야 돌아온 화면이 「왜 새로 열렸는지」를 말할 수 있다 — 주문 화면은
 * 수량·가격 칸이 비어 있는 이유가 그것이다(`lib/orderReturnAfterLogin`).
 *
 * ★`postId` 를 셋째로 넣은 근거 (2026-09-24, BACKLOG ⓐ-3⁴ᵇ)★ 운영자 답변 푸시는
 * 글 번호를 싣고(`support_push.py:50` → `lib/pushRoute` 가 `postId` 로 넘긴다)
 * 게시판이 그 글을 편다(`app/support.tsx:108`). 그런데 **로그인 유지 기간이 끝난 뒤**
 * 그 알림을 누르면 게시판은 [로그인하고 돌아오기] 를 내미는데, 그 손잡이가 싣는 것이
 * `next` 뿐이라 로그인을 마친 자리는 **목록**이었다 — 「답변이 도착했습니다」를 누르고
 * 들어온 고객이 어느 글에 답이 달렸는지를 목록에서 다시 찾아야 했다.
 * 알림을 받았다는 것은 곧 앱을 오래 안 열었다는 뜻이라, 이 갈래는 드물지 않다.
 * ★로그인 직후에 실려 가도 되는가★ 이 칸이 닿는 곳은 `LOGIN_RETURN_ROUTES` 안뿐이고
 * (`/support`·`/order`), `/order` 는 `postId` 를 **읽지 않는다**(`git grep` · 0건).
 * 값이 옳은지는 받는 화면이 제 규칙으로 다시 본다(`supportDeepLinkPostId` 는
 * `^[0-9]{1,15}$` 만 받는다) — 여기서 하는 일은 「넘겨줘도 되는 이름인가」 하나뿐이다.
 * 이름은 `supportOpenRequest.SUPPORT_POST_PARAM` 과 **같아야 한다** —
 * `loginRedirect.test.ts` 가 대조한다.
 */
export const LOGIN_RETURN_PARAM_KEYS: readonly string[] = ['write', 'expired', 'postId']

/** 로그인 화면이 받은 칸 전부 → 돌아갈 곳에 함께 실어 보낼 칸. 없으면 `null`. */
export function loginReturnParams(
  next: unknown,
  all: Record<string, unknown> | null | undefined,
): Record<string, string> | null {
  // 첫 화면으로 돌리는 회에는 아무것도 안 붙인다.
  if (loginReturnTarget(next) === LOGIN_DEFAULT_ROUTE) return null
  if (!all || typeof all !== 'object' || Array.isArray(all)) return null
  const out: Record<string, string> = {}
  for (const key of LOGIN_RETURN_PARAM_KEYS) {
    const raw = (all as Record<string, unknown>)[key]
    // 같은 이름이 여러 번이면 **마지막 것**이다 — 받는 화면(`supportOpensWrite`)이
    // 그렇게 읽으므로, 로그인을 거쳐 가도 곧장 간 것과 같은 값이 보여야 한다.
    const one = Array.isArray(raw) ? raw[raw.length - 1] : raw
    if (typeof one !== 'string') continue
    const trimmed = one.trim()
    if (!trimmed) continue
    out[key] = trimmed
  }
  return Object.keys(out).length > 0 ? out : null
}

/**
 * 로그인에 성공했을 때 `router.replace` 에 그대로 넘길 값.
 *
 * 넘겨줄 칸이 없으면 **종전 그대로 경로 문자열 하나**다 — 빈 `params` 를 붙여
 * 가던 길을 바꾸지 않는다.
 */
export function loginReturnHref(
  all: Record<string, unknown> | null | undefined,
): string | { pathname: string; params: Record<string, string> } {
  const next = all && typeof all === 'object' && !Array.isArray(all) ? all.next : undefined
  const pathname = loginReturnTarget(next)
  const params = loginReturnParams(next, all)
  return params ? { pathname, params } : pathname
}

/* ──────────────────────────────────────────────────────────────────────────
 * 로그인 ↔ 회원가입 사이를 건너갈 때도 «들고 간다» (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 앞 회차(`b5784b4b9`)가 크래시 → 게시판 →
 * [로그인하고 돌아오기] → 로그인 → **글쓰기가 열린 게시판** 까지를 이었다. 그런데
 * 로그인 화면의 [회원가입] 은 `router.push('/signup')` **하나**였고(`app/login.tsx`),
 * 가입 화면이 끝에서 가는 곳도 `router.replace('/(tabs)')` **하나**였다
 * (`app/signup.tsx` — 가입에 성공하면 토큰이 그 자리에서 발급되어 **이미 로그인
 * 상태**다). 즉 「계정이 없네」 하고 가입을 거쳐 온 고객은 **가입을 마쳐도 첫 화면**
 * 이었고, 방금 난 오류를 접수하려면 설정 › 고객 지원 을 손으로 다시 찾아 들어가야
 * 했다 — 같은 버튼을 눌렀는데 계정이 있느냐 없느냐로 도착지가 갈렸다.
 *
 * ★§178 — 건너갈 때도 «미리 적어 둔 것»만★ 여기서 넘기는 것은 `next` 와
 * `LOGIN_RETURN_PARAM_KEYS` 에 적힌 이름뿐이다. 그것도 `next` 가 `LOGIN_RETURN_ROUTES`
 * 안일 때만 — 못 알아보는 `next` 에는 **아무것도 안 붙는다**(첫 화면으로 가는 회에
 * 엉뚱한 칸을 실어 보낼 길을 만들지 않는다). 넘기는 `next` 는 실려 온 원문이 아니라
 * `loginReturnTarget` 이 목록과 대조해 돌려준 **정규화된 값**이다.
 * ────────────────────────────────────────────────────────────────────────── */

/**
 * 로그인 ↔ 회원가입을 건너갈 때 함께 실어 보낼 칸. 실어 보낼 것이 없으면 `null`.
 * 돌아갈 곳(`next`)과 그 옆에 함께 온 칸(`write` …)을 한 벌로 묶어 준다.
 */
export function authFlowParams(
  all: Record<string, unknown> | null | undefined,
): Record<string, string> | null {
  const next = all && typeof all === 'object' && !Array.isArray(all) ? all.next : undefined
  const target = loginReturnTarget(next)
  // 첫 화면으로 돌리는 회에는 아무것도 안 들고 간다.
  if (target === LOGIN_DEFAULT_ROUTE) return null
  return { next: target, ...(loginReturnParams(next, all) ?? {}) }
}

/**
 * 로그인 ↔ 회원가입 사이의 `router.push`/`replace` 에 그대로 넘길 값.
 *
 * 들고 갈 것이 없으면 **종전 그대로 경로 문자열 하나**다 — 빈 `params` 를 붙여
 * 가던 길을 바꾸지 않는다. `extra` 는 그 화면이 제 사정으로 덧붙이는 칸이다
 * (지금은 가입 실패 뒤 로그인으로 되돌릴 때의 `id` 하나) — 위에서 들고 온 칸을
 * 덮어쓰지 못하게 **먼저** 깔고 그 위에 얹는다.
 */
export function authFlowHref(
  pathname: string,
  all: Record<string, unknown> | null | undefined,
  extra?: Record<string, string> | null,
): string | { pathname: string; params: Record<string, string> } {
  const carried = authFlowParams(all)
  const merged: Record<string, string> = { ...(extra ?? {}), ...(carried ?? {}) }
  return Object.keys(merged).length > 0 ? { pathname, params: merged } : pathname
}
