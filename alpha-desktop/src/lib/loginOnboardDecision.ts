/**
 * loginOnboardDecision — 로그인 직후 "온보딩(증권사 연동창)을 띄울까" 판단 (조각 ㋕″)
 *
 * ★고치는 문제★ 예전 `LoginScreen.goStep2()` 는 인스턴스 목록 조회 실패를 `catch {}` 로
 * 통째로 삼키고, 로컬 플래그가 없으면 그대로 Step2(증권사 연동창)로 내려보냈다.
 * 즉 **'서버가 아직 안 깨어났다' 와 '이 사람은 정말 계좌가 없다' 를 구별하지 않았다.**
 *
 *   조회는 실제로 던진다 — `apiFetch` 가 `!res.ok` 에서 throw 하고(`api/backend.ts`),
 *   `timedFetch` 의 콜드스타트 재시도는 **타임아웃일 때만** 걸린다. Render 가 깨어나며
 *   내는 502/503 이나 네트워크 오류는 재시도 없이 즉시 예외다.
 *
 *   → 이미 실계좌를 연동해 둔 고객이 **재설치·다른 PC·저장소 삭제** 상태로 그 순간에
 *     로그인하면(로컬 플래그가 없다) 「증권사 연동」 화면을 다시 본다. 이미 한 일을
 *     또 하라는 화면이고, 거기서 계좌를 또 만들면 같은 계좌가 둘이 된다.
 *
 * ★그래서 실패는 실패라고 말한다★ 모르는 것을 '계좌 없음' 으로 단정하지 않는다(§178).
 * 조회에 실패했으면 온보딩으로 내려보내는 대신 **사유와 '다시 시도'** 를 보여 준다.
 * 온보딩 자체도 서버가 있어야 끝나므로(계좌 생성은 POST 다) 내려보내 봐야 어차피 막힌다.
 *
 * ★로컬 플래그는 그대로 둔다★ 오프라인 폴백이다. 이미 온보딩을 마친 고객은 조회가
 * 실패해도 메인으로 들어간다 — 그것까지 빼면 서버가 안 뜰 때 아무도 못 들어온다.
 */

import { apiErrorText } from './apiErrorText'

/** 인스턴스 목록 조회 결과. **실패와 '조회했고 0개' 는 뜻이 다르다.** */
export type InstanceLookup =
  | { ok: true; count: number }
  | { ok: false; reason: string }

export interface OnboardDecision {
  /**
   * `main` — 메인으로 / `onboarding` — Step2(증권사 연동창) /
   * `blocked` — 아직 모른다. 사유를 보여 주고 다시 시도하게 한다.
   */
  next: 'main' | 'onboarding' | 'blocked'
  /** 로컬 온보딩 플래그를 이번에 저장할지. **서버로 확인했을 때만** true 다. */
  markOnboarded: boolean
  /** `blocked` 일 때 고객에게 보여 줄 사유. 그 외에는 빈 문자열. */
  reason: string
}

/**
 * 예외 객체에서 고객에게 보여 줄 한 줄을 뽑는다. 없으면 지어내지 않고 일반 문구를 쓴다.
 *
 * ★날것을 싣지 않는다(조각 ⓜ-1ᵇ‴)★ 예전에는 `err.message` 를 **그대로** 돌려줬다.
 * 그런데 여기 오는 예외는 `listInstances()` → `apiFetch`(`api/backend.ts:271`)가
 * 던진 것이라 원문이 `` `/api/instances → 503: <html>…</html>` `` 꼴이고,
 * 서버에 닿지도 못했으면 Chromium 의 `Failed to fetch` 가 그대로 올라온다.
 * `LoginScreen.tsx:172` 의 `role="alert"` 판이 그것을 그대로 그렸다 —
 * **로그인 직후 반드시 지나는 자리**에서 고객이 내부 경로·HTML·영어를 읽었다.
 * (같은 예외를 부팅 화면에서 읽는 `bootProgressBus`·`hydrateRetryPlan` 은 조각 ㋕ᶠ¹⁷
 * 에서 이미 걷어냈다. 로그인 쪽만 남아 있었다.)
 *
 * ★두 fallback 을 가른다(§178)★ 메시지가 **아예 없는** 갈래는 정말로 받은 것이
 * 없으니 종전대로 「서버에 연결하지 못했습니다.」다. 반대로 상태코드는 왔는데
 * 사유만 없는 갈래는 **서버에 닿은 것**이라 그렇게 말하면 거짓이다 —
 * 「서버가 사유를 주지 않았습니다. (503)」으로 코드를 남긴다.
 */
export function lookupFailureReason(err: unknown): string {
  const raw = err instanceof Error ? err.message.trim() : typeof err === 'string' ? err.trim() : ''
  if (!raw) return '서버에 연결하지 못했습니다.'
  return apiErrorText(err, '서버가 사유를 주지 않았습니다.')
}

export function decideAfterLogin(lookup: InstanceLookup, isOnboarded: boolean): OnboardDecision {
  // 서버로 확인했다 — 가장 확실한 근거다. PC 가 바뀌어도 유효하다.
  if (lookup.ok) {
    if (lookup.count > 0) return { next: 'main', markOnboarded: true, reason: '' }
    // 조회했고 정말 하나도 없다 → 온보딩이 맞다.
    // (로컬 플래그가 있으면 이미 마친 사람이므로 자동표시하지 않는다 — 기존 방침 그대로.)
    return { next: isOnboarded ? 'main' : 'onboarding', markOnboarded: false, reason: '' }
  }

  // 조회 실패 — 계좌가 있는지 **모른다.**
  // 이미 온보딩을 마친 기록이 있으면 그것으로 들어간다(오프라인 폴백).
  if (isOnboarded) return { next: 'main', markOnboarded: false, reason: '' }

  // 아는 것이 하나도 없다. 없다고 단정하고 온보딩을 띄우지 않는다.
  return { next: 'blocked', markOnboarded: false, reason: lookup.reason }
}
