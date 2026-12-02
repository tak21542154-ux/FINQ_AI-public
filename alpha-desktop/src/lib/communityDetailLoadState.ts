/**
 * PC 커뮤니티 **상세**(`CommunityDetailModal`)의 '못 받았다' 갈래.
 *
 * 왜 필요한가(2026-09-02 실측, `CommunityDetailModal.tsx` 수정 전 소스):
 * 상세 조회 `load()` 는 세 갈래로 들어온다 —
 *   ① 모달을 열 때                                   (스켈레톤 「불러오는 중...」)
 *   ② WS `new_comment` — **남이 이 글에 댓글을 달 때마다**(`:87`)  조용한 재조회
 *   ③ WS `like` 에 `likes` 가 없을 때(`:94`)                        조용한 재조회
 * 그런데 `catch` 가 갈래를 안 보고 `setError(...)` 만 했고, 렌더는
 * `error ? <오류 화면> : post ? <본문>` 이었다. 그래서 **②③ 이 한 번만 실패해도
 * 이미 받아 둔 글과 댓글이 화면에서 통째로 사라졌다** — 고객이 글을 읽는 중에
 * 남이 댓글 하나 달고 그 순간 백엔드가 깜빡이면 읽던 자리가 오류 화면이 된다.
 * 더 나쁜 것은 입력바가 `post && !error` 가지에 있어 **쓰던 댓글까지 같이 사라진다.**
 * 조용한 새로고침은 조용히 실패해야 한다(사유는 남기되 읽던 것을 뺏지 않는다).
 *
 * 목록 짝(`communityListLoadState.ts`, 화면㉜ `582d08f6`)이 고친 그 병의 상세 짝이고
 * 판정 순서·어휘를 그대로 가져온다. 형제: `aiScanLoadState.ts`(㋏ `1b8be710`).
 */

export type CommunityDetailLoad =
  /** 첫 응답을 기다리는 중 — 「불러오는 중...」 자리 */
  | { kind: 'loading' }
  /** 글을 손에 들고 있고 마지막 조회도 성공했다 */
  | { kind: 'ok' }
  /** 한 번도 못 받았다 — 오류 화면 + [다시 시도] */
  | { kind: 'unreachable'; note: string; reason: string }
  /**
   * 받아 둔 글은 있는데 갱신이 실패했다 — 글은 그대로 두고 낡았다고 말한다.
   *
   * ★`note` 가 사유를 품는다(2026-09-24, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` ⑴)★ 종전에는 이 띠가
   * `note` 만 보이게 그리고 `reason` 은 **`title=` 툴팁 한 곳**에만 있었다
   * (`CommunityDetailModal.tsx:311`). 이 띠가 서는 회는 남이 이 글에 댓글을 달아
   * 조용한 재조회가 돈 회이므로, 고객은 「갱신하지 못했습니다」만 읽고 그것이 제
   * 인터넷 탓인지 서버 탓인지 알 길이 없었다 — 아는 사실을 마우스를 올려야만
   * 보이는 자리에 둔 것이다. **폰은 이미 보이게 적는다**
   * (`alpha-mobile/src/lib/communityDetailLoadState.ts` 의 `errorDesc` —
   * `community-detail.tsx:254` 가 그린다).
   * ★새 어휘를 0줄 지었다★ 사유를 괄호로 끼우는 자리는 폰과 같고, 글자는 종전
   * 두 마디 그대로다. `reason` 은 남겨 둔다 — «못 받은» 갈래(`unreachable`)가
   * 따로 그리고, 시험이 두 값을 같이 못박는다.
   */
  | { kind: 'stale'; note: string; reason: string }
  /**
   * 받아 둔 글은 있고, 고객이 **[다시 시도] 를 눌러** 다시 받는 중이다.
   *
   * ★지어낸 갈래가 아니다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈˡ`)★ 종전에는 이 자리가
   * `ok` 로 떨어졌다 — `load()` 가 맨 앞에서 `setError(null)` 을 하므로 누르는
   * 순간 `lastError` 가 사라지고, `everLoaded` 갈래에는 `pending` 을 보는 줄이
   * 아예 없었기 때문이다. 그래서 「갱신하지 못했습니다(…)」 띠가 **누르자마자
   * 통째로 사라졌고**, 다시 실패하면 최대 20초(`api/backend.ts` `API_TIMEOUT_MS`)
   * 뒤에 되살아났다. 그 사이 화면은 «성공해서 띠가 걷힌 회» 와 **한 글자도
   * 구분되지 않는다** — 고객은 지금 보는 것이 방금 받아 온 것인지, 아직도
   * 마지막으로 받아 둔 낡은 것인지 알 방법이 0곳이었다(§178).
   * 이 파일 머리말이 「[다시 시도] 를 누른 동안 사유가 사라졌다 나타나면 고객은
   * 자기가 눌렀는지조차 알 수 없다」고 이미 적어 둔 그 병이다 — 판정은 그 순서를
   * 지키는데 **`everLoaded` 쪽에 `pending` 을 읽는 줄이 없어서** 못 지켜졌다.
   *
   * ★폰은 같은 일을 이미 한다★ `alpha-mobile/app/community-detail.tsx:78` 의
   * `retry` 가 `setLoading(true)` 를 같이 해서 스피너를 세운다. PC 는 읽던 글을
   * 뺏지 않는 것이 이 파일의 핵심이라 스피너 대신 **같은 띠에 「갱신 중」**을 적는다.
   *
   * ★조용한 재조회는 조용한 채로 둔다★ WS `new_comment`·`like` 가 부르는 `load()`
   * 는 `pending` 을 세우지 않으므로 이 갈래로 오지 않는다 — 남이 댓글을 달 때마다
   * 띠가 깜빡이면 그것이 새 소음이다.
   */
  | { kind: 'refreshing'; note: string }

/** 사유를 사람 말로. 서버·네트워크가 준 메시지가 있으면 그대로 쓴다(지어내지 않는다). */
export function detailLoadReason(err: unknown): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'string' && err !== '') return err
  return '알 수 없는 오류'
}

/**
 * @param everLoaded 한 번이라도 글 응답을 받아 화면에 그렸는가
 * @param lastError  마지막 조회가 던진 사유(성공했으면 `null`)
 * @param pending    첫 응답을 아직 기다리는 중인가
 *
 * ★판정 순서가 이 함수의 절반이다★
 * · `everLoaded` 가 `lastError` 보다 앞선다 — 받아 둔 글을 실패로 지우지 않는다.
 * · `lastError` 가 `pending` 보다 앞선다 — [다시 시도] 를 누른 동안 사유가
 *   사라졌다 나타나면 고객은 자기가 눌렀는지조차 알 수 없다.
 */
export function communityDetailLoadView(
  everLoaded: boolean,
  lastError: unknown,
  pending: boolean,
): CommunityDetailLoad {
  const failed = lastError !== null && lastError !== undefined

  if (!everLoaded) {
    if (failed) {
      return {
        kind: 'unreachable',
        note: '글을 불러오지 못했습니다.',
        reason: detailLoadReason(lastError),
      }
    }
    if (pending) return { kind: 'loading' }
    // 조회가 끝났는데 실패도 아니고 받은 적도 없다 — 화면 코드상 나올 수 없는
    // 조합이지만, 나오더라도 없는 장애를 말하지 않는다.
    return { kind: 'ok' }
  }

  if (failed) {
    const reason = detailLoadReason(lastError)
    return {
      kind: 'stale',
      // ★사유를 툴팁에 숨기지 않는다(2026-09-24)★ 아래 `note` 머리말 참조.
      note: `갱신하지 못했습니다(${reason}) — 아래는 마지막으로 받은 내용입니다.`,
      reason,
    }
  }
  // ★사유가 걷힌 뒤에도 «다시 받는 중» 을 말한다★ 위 `refreshing` 머리말 참조.
  if (pending) return { kind: 'refreshing', note: DETAIL_REFRESHING_NOTE }
  return { kind: 'ok' }
}

/**
 * 「갱신 중」 띠가 적는 말. `stale` 의 뒤 토막(「아래는 마지막으로 받은 내용입니다.」)을
 * **글자 그대로** 떼 썼다 — 두 띠가 가리키는 것이 같은 본문이라 말이 갈리면 안 된다.
 * 앞 토막도 새 어휘가 아니다(첫 조회 자리의 「불러오는 중...」).
 */
export const DETAIL_REFRESHING_NOTE =
  '다시 불러오는 중입니다 — 아래는 마지막으로 받은 내용입니다.'

/** 「갱신 중」 띠의 앞 표식. 실패 띠의 `갱신 실패` 와 같은 자리에 선다. */
export const DETAIL_REFRESHING_BADGE = '갱신 중'

/**
 * 본문 위에 붙일 한 줄. 갱신에 실패한 동안에만 있다.
 * 성공했을 때는 `null` — 아무 말도 덧붙이지 않는다.
 * (다시 받는 중인 회는 `DETAIL_REFRESHING_BADGE` 가 대신 선다.)
 */
export function detailRefreshFailedNote(view: CommunityDetailLoad): string | null {
  return view.kind === 'stale' ? '갱신 실패' : null
}

/**
 * 읽던 글을 계속 보여 줘야 하는가. `stale` 은 **보여 준다** — 이 조각의 핵심이다.
 * 입력바(댓글 쓰기)도 같은 판정을 쓴다(쓰던 댓글을 뺏지 않는다).
 */
export function keepsShowingPost(view: CommunityDetailLoad): boolean {
  // ★`refreshing` 도 보여 준다★ 다시 받는 동안 본문을 치우면 폰처럼 스피너로
  // 되돌아가는 것이고, 입력바가 같은 판정에 걸려 있어 **쓰던 댓글까지 사라진다.**
  return view.kind === 'ok' || view.kind === 'stale' || view.kind === 'refreshing'
}
