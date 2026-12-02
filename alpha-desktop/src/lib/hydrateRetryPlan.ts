/**
 * 인스턴스 목록 조회(`listInstances`) 실패 뒤 **다시 부를지**를 정하는 규칙 (조각 ㋕‴).
 *
 * 왜 있나 — 실측:
 *   `hooks/useInstanceHydrate.ts` 의 `useEffect` deps 는 `[setInstances, recompute]`
 *   (zustand 셀렉터라 안정)이다. 즉 **매매 화면 마운트 때 딱 한 번** 돈다. 실패하면
 *   `.catch()` 가 부팅 토스트에 사유만 남기고 끝났고, 다시 부르는 자리(인터벌·포커스
 *   복귀·재시도)는 **한 곳도 없었다.** 그래서 Render 콜드스타트의 502/503 이나 잠깐의
 *   네트워크 끊김 한 번이면 `instances` 가 빈 채로 굳고, 화면은 그것을
 *   「등록된 인스턴스가 없습니다」(`InstanceTabBar:123`·`UnifiedDashboard:653`·
 *   `DailyLaunchModal:109`)로 보여 준다 — 계좌가 사라진 것처럼 읽힌다.
 *
 * 정직 원칙(§178): 사유는 **받은 예외를 그대로** 쓴다. 지어내지 않는다.
 *
 * ★조회(GET)만 재시도한다★ 이 모듈은 목록 조회 전용이다. 주문 같은 POST 경로에는
 *   쓰지 마라 — `api/backend.ts` 가 같은 이유로 비멱등 요청의 재시도를 금지한다.
 */

import { apiErrorText } from './apiErrorText'
import { isAuthFailure } from './authFailure'

/**
 * 재시도 간격. 콜드스타트(2026-08-23 실측 64.6초)를 덮되 영원히 두드리지는 않는다.
 * `timedFetch` 가 타임아웃 갈래에서 이미 최대 ~140초를 기다려 주므로, 여기서는
 * **즉시 떨어지는 실패**(502/503·네트워크 오류)를 겨냥해 짧게 세 번만 더 본다.
 */
export const HYDRATE_RETRY_DELAYS_MS = [3_000, 8_000, 20_000] as const

function errText(err: unknown): string {
  const raw =
    err instanceof Error ? err.message
      : typeof err === 'string' ? err
        : ''
  return raw.trim()
}

/**
 * 다시 불러 볼 만한 실패인가.
 *
 * 인증 실패(401·403)는 **아니다** — `apiFetch` 가 이미 refresh 로 한 번 되살려 보고도
 * 실패한 자리라, 같은 토큰으로 다시 부르면 같은 401 이 온다. 그 경우 고객이 할 일은
 * 기다리는 것이 아니라 다시 로그인하는 것이다(`alpha:auth-expired`).
 */
export function isRetryableHydrateError(err: unknown): boolean {
  // ★판정은 `lib/authFailure` 한 벌이다★ 여기 있던 식을 그대로 옮긴 것이라 가름은
  //   한 글자도 안 바뀌었다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵈ — 텔레그램 모달이 403 을 놓치고 있었다).
  return !isAuthFailure(err)
}

/**
 * `attempt` 번째 시도가 실패했을 때 다음 재시도까지 기다릴 ms.
 * 더 시도하지 않을 자리(횟수 소진·재시도 불가 오류)면 `null`.
 *
 * @param attempt 방금 실패한 시도 번호(1부터 — 첫 조회가 1).
 */
export function hydrateRetryDelayMs(attempt: number, err: unknown): number | null {
  if (!Number.isFinite(attempt) || attempt < 1) return null
  if (!isRetryableHydrateError(err)) return null
  const idx = Math.floor(attempt) - 1
  return idx < HYDRATE_RETRY_DELAYS_MS.length ? HYDRATE_RETRY_DELAYS_MS[idx] : null
}

/**
 * 재시도가 남았을 때 부팅 토스트에 올릴 한 줄. 사유는 그대로 붙이고 남은 횟수를 밝힌다.
 *
 * ★사유를 '그대로' 붙이는 것과 '원문 채로' 붙이는 것은 다르다(조각 ㋕ᶠ¹⁷)★
 * 여기 오는 `err` 는 `listInstances()` → `apiFetch` 가 던진 것이라 원문이
 * `` `/api/instances → 503: <html>…</html>` `` 꼴이고, 이 문자열은
 * `BootProgress.tsx:145` 가 **부팅 화면에 그대로 그린다.** 게다가 이 줄은 실패 줄
 * (`hydrateFailMessage`)보다 **먼저 세 번** 뜬다. 내부 경로와 본문 껍데기를 걷어내고
 * 서버가 준 사유만 남긴다 — 걷어내는 것은 **표시 직전 이 한 자리뿐**이다.
 *
 * ★재시도 분기는 한 글자도 안 건드린다★ `isRetryableHydrateError` 는 `errText` 로
 * 원문을 따로 읽어 `→ 401|403` 을 본다. 그쪽에 손대면 인증 만료가 조용히 재시도로 샌다.
 */
export function hydrateRetryMessage(err: unknown, attempt: number, delayMs: number): string {
  const reason = errText(err)
    ? apiErrorText(err, '서버가 사유를 주지 않았습니다')
    : '서버 응답 없음'
  const sec = Math.max(1, Math.round(delayMs / 1000))
  const total = HYDRATE_RETRY_DELAYS_MS.length + 1
  return `인스턴스 목록을 불러오지 못했습니다 — ${reason} · ${sec}초 뒤 다시 시도합니다 (${attempt}/${total})`
}

/** 재시도로 살아났을 때. 몇 번째에 됐는지 그대로 적는다(성공을 위장하지 않는다). */
export function hydrateRecoveredMessage(count: number, attempt: number): string {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  const what = n === 0 ? '등록된 인스턴스 없음' : `인스턴스 ${n}개 동기화`
  return `${what} (${attempt}번째 시도에 성공)`
}
