// 「인증이 끊겼는가」 판정 — 한 벌 (2026-09-23, 조각 ᵈʳᵛ-h⁴ᵐ¹ᵈ)
//
// ★왜 따로 뺐나(소스로 셌다 · 추측 0건)★ 같은 판정이 **두 벌**로 갈려 있었고,
// 그중 한 벌이 좁아서 고객 화면이 거짓이 됐다:
//  · `lib/hydrateRetryPlan.isRetryableHydrateError` — `/→\s*(401|403)\b/` (**넓다**)
//  · `components/modals/TelegramModal.tsx:22` `statusOf` — `/→ 401/` (**좁다**)
//
// ★좁은 쪽이 왜 거짓이 되나★ PC 는 토큰이 없으면 `Authorization` 헤더를 **아예 안**
// **붙인다**(`api/backend.ts:255`). 백엔드의 `HTTPBearer()`(`app/api/deps.py:8`)는
// 헤더가 없는 요청을 **403 `Not authenticated`** 로 막는다 — 401 이 아니다. 그래서
// 세션이 끊긴 회에 `statusOf` 는 그것을 「그냥 오류」로 보고, 화면은 **다시 로그인하면**
// **될 일에 「잠시 후 다시 시도해주세요」** 라고 말했다.
//
// ★새 판정을 짓지 않았다★ 넓은 쪽(`hydrateRetryPlan`)이 이미 제품이 정해 둔 한 벌이고,
// 그 정규식을 **글자 그대로** 옮겨 왔다. `hydrateRetryPlan` 은 이제 이것을 부른다 —
// 가름이 한 글자도 안 바뀌므로 그쪽 동작은 종전 그대로다.
//
// ★403 이 여기서 «권한 없음» 일 수는 없나★ 이 판정을 쓰는 자리가 읽는 라우트는
// `get_current_user` 만 본다(`app/api/routes/user_settings.py:25·112` ·
// `app/api/routes/instances.py`). 관리자 전용 403(「관리자 권한이 필요합니다」)은
// `get_current_admin` 라우트에서만 나오고, 그쪽을 부르는 자리는 이 판정을 안 쓴다.

/** 던져진 예외에서 읽을 수 있는 글자만 꺼낸다. 못 읽으면 빈 문자열이다. */
function errText(err: unknown): string {
  const raw =
    err instanceof Error ? err.message
      : typeof err === 'string' ? err
        : ''
  return raw.trim()
}

/**
 * 인증이 끊겨서 실패한 회인가.
 *
 * `api/backend.ts` 의 `apiFetch` 는 실패를 늘 `` `<경로> → <상태코드>: <본문>` `` 으로
 * 던진다. 그 상태코드가 401(토큰이 죽었고 refresh 도 실패) 이거나 403(토큰이 아예
 * 없어 헤더를 안 붙였다) 이면 고객이 할 일은 **기다리는 것이 아니라 다시 로그인**이다.
 *
 * ★넓히지도 좁히지도 않았다★ 본문에 `401` 이 들어 있을 뿐인 회를 잡지 않도록
 * `→` 뒤의 상태코드 자리만 본다 — 종전 `hydrateRetryPlan` 의 식 그대로다.
 */
export function isAuthFailure(err: unknown): boolean {
  return /→\s*(401|403)\b/.test(errText(err))
}
