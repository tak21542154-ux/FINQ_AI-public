// 운영자 전용 도구를 «고객에게 권하지 않는다» 는 판정 한 벌.
//
// ★무엇이 거짓이었나(2026-09-20 · 소스로 셌다)★ 도구 탭줄 맨 앞의
//   「📷 이미지 전략등록」 은 **모든 고객에게** 떠 있었는데, 그 버튼이 부르는
//   라우트는 운영자 전용이다 — `app/api/routes/ai_propose.py:207` 의
//   `_admin: User = Depends(get_current_admin)` 이고, 권한이 없으면
//   `api/deps.py:68` 이 **403 「관리자 권한이 필요합니다.」** 로 돌려보낸다.
//   그래서 돈을 내는 고객은 ⑴ 탭을 누르고 ⑵ 차트 캡처를 고르고 ⑶ [인식] 을 누른
//   **뒤에야** 「관리자 권한이 필요합니다.」 라는 토스트 한 줄을 받았다. 쓸 수 없는
//   도구를 제품이 먼저 권한 것이다.
//
// ★«모르는 회» 에 도구를 빼앗지 않는다(§178)★ 아래 판정은 **운영자가 아님을 잰
//   회에만** 숨긴다. 못 물어본 회(`error`)·세션이 끝난 회(`unauthed`)는 확인된
//   사실이 없으므로 **종전 그대로 보인다** — 운영자의 `/api/auth/me` 가 한 번
//   실패했다고 도구가 사라지면 그것이 더 나쁜 거짓이다.

/** `fetchMyInfo()` 가 돌려주는 세 갈래 중 이 판정이 보는 것만. */
export type AdminProbe =
  | { status: 'ok'; info: { is_admin: boolean } }
  | { status: 'unauthed' }
  | { status: 'error' }

/**
 * 운영자 전용 도구를 탭줄에 그릴 것인가.
 *
 * @param probe 아직 안 물어봤으면 `null`.
 *
 * ★아직 모르는 동안은 그리지 않는다★ 먼저 그렸다가 답이 온 뒤 지우면, 고객이
 * 한 번 본 버튼이 눈앞에서 사라진다. 운영자에게는 답이 오는 순간 뜬다(늦어도
 * `/api/auth/me` 한 번이다).
 */
export function showAdminOnlyTool(probe: AdminProbe | null): boolean {
  if (probe === null) return false
  if (probe.status === 'ok') return probe.info.is_admin === true
  // 못 잰 회 — 종전 그대로 보인다.
  return true
}
