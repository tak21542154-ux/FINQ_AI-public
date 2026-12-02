/**
 * PC 커뮤니티 목록(`CommunityPanel`)의 '못 받았다' 갈래.
 *
 * 왜 필요한가(2026-09-02 실측, `CommunityPanel.tsx` 수정 전 소스):
 * 목록 조회는 세 갈래로 들어온다 —
 *   ① 패널을 열 때 / 카테고리를 바꿀 때 (`silent=false`, 스켈레톤)
 *   ② 폴링 (WS 끊김 30초 · WS 연결 3분)          (`silent=true`)
 *   ③ 창 포커스 복귀 · visibilitychange          (`silent=true`)
 * 그런데 `catch` 가 `silent` 를 안 보고 `setError(...)` 만 했고, 렌더는
 * `error ? <오류 화면> : <목록>` 이었다. 그래서 **②③ 이 한 번만 실패해도
 * 이미 받아 둔 글 목록이 화면에서 통째로 사라졌다** — 고객이 글을 읽는 중에
 * 백엔드가 한 번 깜빡이면 읽던 자리가 오류 화면으로 바뀐다. 조용한 새로고침은
 * 조용히 실패해야 한다(사유는 남기되 읽던 것을 뺏지 않는다).
 *
 * 반대 방향도 틀려 있었다. `lastUpdated` 는 성공했을 때만 갱신되므로
 * 갱신이 계속 실패하면 화면의 「업데이트 hh:mm:ss」 만 낡아 가고 **갱신이
 * 실패하고 있다는 말은 어디에도 없다.** 낡은 값을 보여 주는 것은 빈 화면보다
 * 낫지만(`ProfitTrendChart` 와 같은 판단), 낡았다는 사실을 감추는 것은
 * 다른 문제다(§178).
 *
 * 처방은 집안 관례 그대로 — 판정을 화면에서 떼어 값으로 만든다.
 * 형제: `aiScanLoadState.ts`(㋏ `1b8be710`), `moversEmptyState`, `ProfitTrendChart`.
 */

import { apiErrorText } from './apiErrorText'

export type CommunityListLoad =
  /** 첫 응답을 기다리는 중 — 스켈레톤 자리 */
  | { kind: 'loading' }
  /** 목록을 손에 들고 있고 마지막 조회도 성공했다 */
  | { kind: 'ok' }
  /** 한 번도 못 받았다 — 「아직 글이 없습니다」 라고 말하면 안 된다(§178) */
  | { kind: 'unreachable'; note: string; reason: string }
  /** 받아 둔 목록은 있는데 갱신이 실패했다 — 목록은 그대로 두고 낡았다고 말한다 */
  | { kind: 'stale'; note: string; reason: string }

/**
 * 사유를 사람 말로. 서버·네트워크가 준 메시지가 있으면 그대로 쓴다(지어내지 않는다).
 *
 * ★원문을 그대로 돌려주면 안 된다★ 이 자리의 호출자는 `apiFetch`(`src/api/backend.ts:248`)라
 * 던져지는 것이 `` `<경로> → <상태코드>: <본문>` `` 이다. 그대로 실으면 고객이 읽는 것은
 * `목록을 불러오지 못했습니다 — /api/community/posts → 503: {"detail":"…"}` 이고
 * 정작 사유는 그 JSON 안에 묻힌다.
 * 조각 ㋕ᵃ 의 `apiErrorText` 로 **표시 직전에만** 걷어낸다 — `backend.ts` 의 throw 형식은
 * 건드리지 않는다(그 형식으로 분기하는 코드가 넷 있다). 서버가 준 사유가 없으면
 * 상태코드를 괄호로 남긴다(`알 수 없는 오류 (500)`) — 문의할 때 그 숫자가 유일한 단서다.
 */
export function listLoadReason(err: unknown): string {
  return apiErrorText(err, '알 수 없는 오류')
}

/**
 * @param everLoaded 한 번이라도 목록 응답을 받아 화면에 그렸는가
 * @param lastError  마지막 조회가 던진 사유(성공했으면 `null`)
 * @param pending    첫 응답을 아직 기다리는 중인가
 *
 * ★판정 순서가 이 함수의 절반이다★
 * · `everLoaded` 가 `lastError` 보다 앞선다 — 받아 둔 목록을 실패로 지우지 않는다.
 * · `lastError` 가 `pending` 보다 앞선다 — [다시 시도] 를 누른 동안 사유가
 *   사라졌다 나타나면 고객은 자기가 눌렀는지조차 알 수 없다.
 */
export function communityListLoadView(
  everLoaded: boolean,
  lastError: unknown,
  pending: boolean,
): CommunityListLoad {
  const failed = lastError !== null && lastError !== undefined

  if (!everLoaded) {
    if (failed) {
      return {
        kind: 'unreachable',
        note: '목록을 불러오지 못했습니다.',
        reason: listLoadReason(lastError),
      }
    }
    if (pending) return { kind: 'loading' }
    // 조회가 끝났는데 실패도 아니고 받은 적도 없다 — 화면 코드상 나올 수 없는
    // 조합이지만, 나오더라도 없는 장애를 말하지 않는다.
    return { kind: 'ok' }
  }

  if (failed) {
    return {
      kind: 'stale',
      note: '갱신하지 못했습니다 — 아래는 마지막으로 받은 목록입니다.',
      reason: listLoadReason(lastError),
    }
  }
  return { kind: 'ok' }
}

/**
 * 「업데이트 hh:mm:ss」 옆에 붙일 한 줄. 갱신에 실패한 동안에만 있다.
 * 성공했을 때는 `null` — 아무 말도 덧붙이지 않는다.
 */
export function refreshFailedNote(view: CommunityListLoad): string | null {
  return view.kind === 'stale' ? '갱신 실패' : null
}
