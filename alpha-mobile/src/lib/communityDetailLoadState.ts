// 폰 '커뮤니티 상세' 화면의 조회 결과를 판정한다 (§178)
//
// 왜 있나 — 화면(`app/community-detail.tsx:25~30`)의 `catch` 가 **`Alert` 하나로
// 끝났다.** 에러 상태가 아예 없어서 실패해도 `post` 는 `null` 그대로인데,
// 렌더 가드가 `:90` `if (loading || !post)` 였다. 그래서 실패 직후
// (`loading=false` · `post=null`) 화면은 **`ActivityIndicator` 로 되돌아갔다** —
// 고객은 알림을 닫고 나면 사유도 [다시 시도] 도 없는 **영원히 도는 스피너**를 본다.
// `load()` 를 다시 부르는 것은 `useFocusEffect`(화면에 다시 들어와야 한다)와
// `useCommunityRealtime`(그 글에 남이 댓글을 달아야 한다)뿐이라 **스스로 안 풀린다.**
// 뒤로 가는 것 말고 방법이 없다. 못 불러온 것을 '불러오는 중' 이라고 말한 것이므로
// §178 위반이다.
//
// 짝이 되는 목록 화면은 조각 ㋓⁶(`0c3384d1`)에서 고쳤다. 갈래가 다르다 —
// 목록은 '빈 상태'로 거짓말했고, 상세는 '로딩 중'으로 거짓말한다.
//
// 판정 규칙은 형제 화면을 그대로 따른다 — `communityLoadState.ts`(㋓⁶ `0c3384d1`),
// `aiResearchLoadState.ts`(㋓⁵ `b3bad79b`), `paperAccountLoadState.ts`(㋓⁗ `563c8b53`):
// **실패를 값으로 담고**, 하나라도 받았으면 받은 것을 그린다.

import { type Settled } from './communityLoadState';
import { apiErrorText } from './apiErrorText';

export { settle, type Settled } from './communityLoadState';

/**
 * 사유를 **고객이 읽을 말**로. (2026-09-07, 조각 ㉠³)
 *
 * ★지어낸 문제가 아니다★ 여기 들어오는 `err` 는 `api/client.ts` 가 던진 것이고,
 * 그 형식은 `API Error: <상태코드> — <사유>` 다. 서버까지 못 갔으면 React Native 가
 * 던지는 `Network request failed` 가 그대로 온다. 예전 이 함수는 `err.message` 를
 * **날것 그대로** 돌려줬고, 그 값이 화면 문장 안에 괄호로 박혔다 —
 * 「…조회에 실패했습니다(Network request failed)」.
 * PC 의 형제 판정은 이미 `lib/apiErrorText` 를 거친다
 * (`alpha-desktop/src/lib/communityBlockState.ts:65`) — 폰만 안 거쳤다.
 *
 * ★`client.ts` 의 throw 형식은 건드리지 않는다★ `app/login.tsx` 등이 그 문자열로
 * 분기하고 있다. **표시 직전에만** 걷어낸다.
 *
 * ★사유를 지어내지 않는다(§178)★ Error 도 문자열도 아니면 예전과 똑같이
 * 자리표시자('알 수 없는 오류')다 — 없는 사유를 만들지 않는다.
 */
function reason(err: unknown): string {
  if (err instanceof Error && err.message) return apiErrorText(err, '알 수 없는 오류');
  if (typeof err === 'string' && err !== '') return apiErrorText(err, '알 수 없는 오류');
  return '알 수 없는 오류';
}

export type CommunityDetailLoadState<D> = {
  /** 화면에 그릴 글. 실패해도 **손에 든 글이 있으면 버리지 않는다.** */
  post: D | null;
  /**
   * 그릴 것이 하나도 없다 — 사유 화면을 낼 자리.
   * ★여기서 스피너를 내면 안 된다★ 불러오는 중이 아니라 못 불러온 것이다.
   */
  blocked: boolean;
  /** 손에 든 글은 있는데 갱신만 실패했다 — 위에 띠 하나로 알리고 본문은 그대로 둔다. */
  staleNotice: boolean;
  /** 사유 제목. 성공했으면 null. */
  errorTitle: string | null;
  /** 사유 본문. 무엇을 못 했는지 이름으로 말한다. */
  errorDesc: string | null;
};

export function communityDetailLoadState<D>(input: {
  /** 이번 조회 결과. */
  result: Settled<D | null>;
  /** 이미 화면에 그리고 있던 글(첫 조회면 null). */
  current: D | null;
}): CommunityDetailLoadState<D> {
  if (input.result.err === null) {
    // 서버가 200 에 본문을 안 준 갈래가 있으면 손에 든 것을 유지한다 —
    // 받아 온 적 있는 글을 빈 화면으로 덮지 않는다.
    const post = input.result.data ?? input.current ?? null;
    return {
      post,
      // 200 인데 본문이 없고 손에 든 것도 없으면 그릴 것이 없다.
      blocked: post === null,
      staleNotice: false,
      errorTitle: post === null ? '글을 불러오지 못했습니다' : null,
      errorDesc:
        post === null
          ? '서버가 글 내용을 주지 않았습니다 — 이미 지워진 글일 수 있습니다. 다시 시도해도 같으면 목록으로 돌아가 주세요.'
          : null,
    };
  }

  const why = reason(input.result.err);

  // ★손에 든 글이 있으면 버리지 않는다★ 실시간 이벤트나 좋아요 뒤의 재조회가
  // 실패한 경우다 — 읽던 글을 지우고 스피너로 되돌리는 것이 더 나쁘다.
  if (input.current !== null) {
    return {
      post: input.current,
      blocked: false,
      staleNotice: true,
      errorTitle: '최신 내용을 갱신하지 못했습니다',
      errorDesc: `아래 내용은 마지막으로 받아 온 것입니다(${why}) — 새 댓글이 빠져 있을 수 있습니다.`,
    };
  }

  return {
    post: null,
    // ★스피너로 되돌아가면 안 된다★ 이 조각이 고친 자리가 정확히 여기다.
    blocked: true,
    staleNotice: false,
    errorTitle: '글을 불러오지 못했습니다',
    // ★원인을 고르지 않는다★ 종전에는 「네트워크·서버 상태를 확인한 뒤」 라고
    // 단정했다 — 서버가 500 으로 답한 회에도 고객이 제 와이파이만 붙잡았다.
    // 바로 위 «낡은 내용» 갈래(`:97`)는 이미 사유만 싣고 원인을 안 고른다.
    // 다시 시도 권유는 그대로 둔다 — `GET /api/community/posts/{id}` 는
    // 읽기 전용이라 다시 눌러도 같은 일이 두 번 일어나지 않는다.
    errorDesc:
      `글을 조회하는 데 실패했습니다(${why}) — ` +
      '불러오는 중이 아닙니다. 다시 시도해 주세요.',
  };
}

/* ──────────────────────────────────────────────────────────────────────────
 * 「다시 시도」를 누른 동안 — 읽던 글을 뺏지 않는다
 * (2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈˡᵐ · PC `34e2a22b5` 의 폰 쌍둥이)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 이 화면의 `retry` 는
 * `setLoading(true)` 를 함께 해서 렌더 가드(`if (loading)`)를 세웠다. 그래서
 * 「최신 내용을 갱신하지 못했습니다」 띠를 보고 [다시 시도] 를 누른 고객에게
 * 한꺼번에 **셋이 사라졌다** ::
 *   ⑴ 읽던 글 본문 ⑵ 그 아래 댓글 ⑶ **쓰던 댓글 입력칸**
 * 그리고 **사유 띠 자체가 함께 사라졌다** — 화면에 남는 것은 아무 글자도 없는
 * 스피너 하나다. 20초 타임아웃(`timedFetch`)까지 그대로 서 있고, 그 사이 고객은
 * 자기가 무엇을 눌렀는지도, 왜 안 됐는지도 볼 수 없다.
 * PC 는 이 자리를 이미 갈랐다(`alpha-desktop/src/lib/communityDetailLoadState.ts`
 * 의 `refreshing` 갈래) — 「읽던 글을 뺏지 않는 것이 이 파일의 핵심」이라 스피너
 * 대신 같은 자리에 띠를 세운다. 그 파일 머리말이 폰의 이 동작을 적어 두고
 * **일부러 안 맞췄다**고 남겼다. 이 조각이 그 갈림을 닫는다.
 *
 * ★사유 띠가 먼저다(PC 와 같은 순서)★ 갱신에 실패한 채로 [다시 시도] 를 누르면
 * 사유 띠를 그대로 두고 이 띠를 세우지 않는다 — 사유가 사라졌다 나타나면 고객은
 * 자기가 눌렀는지조차 알 수 없다(PC `communityDetailLoadView` 머리말 그대로).
 *
 * ★조용한 재조회는 조용한 채로 둔다★ `useFocusEffect` 와 WS(`new_comment`·`like`)
 * 가 부르는 `load()` 는 `pending` 을 세우지 않으므로 이 갈래로 오지 않는다 —
 * 남이 댓글을 달 때마다 띠가 깜빡이면 그것이 새 소음이다.
 * ────────────────────────────────────────────────────────────────────────── */

/** 「갱신 중」 띠의 앞 표식. PC `DETAIL_REFRESHING_BADGE` 와 같은 글자다. */
export const DETAIL_REFRESHING_BADGE = '갱신 중';

/** 띠가 적는 말. PC `DETAIL_REFRESHING_NOTE` 와 한 글자도 같다. */
export const DETAIL_REFRESHING_NOTE =
  '다시 불러오는 중입니다 — 아래는 마지막으로 받은 내용입니다.';

/**
 * 「갱신 중」 띠를 세울까. 없으면 `null` — 아무 말도 덧붙이지 않는다.
 *
 * @param pending  [다시 시도] 로 시작한 재조회가 아직 안 끝났는가.
 * @param hasPost  손에 든 글이 있는가. 없으면 첫 조회라 종전대로 스피너다.
 * @param failed   사유 띠가 지금 서 있는가. 서 있으면 **그것이 먼저다**.
 */
export function communityDetailRefreshBanner(opts: {
  pending: boolean;
  hasPost: boolean;
  failed: boolean;
}): { badge: string; note: string } | null {
  if (!opts.pending || !opts.hasPost) return null;
  if (opts.failed) return null;
  return { badge: DETAIL_REFRESHING_BADGE, note: DETAIL_REFRESHING_NOTE };
}
