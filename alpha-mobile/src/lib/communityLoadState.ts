// 폰 '커뮤니티' 화면의 두 조회를 따로 판정한다 (§178)
//
// 왜 있나 — 화면(`app/community.tsx:30~43`)이 두 요청을 `Promise.all` 로 묶고
// `catch` 에서 **`setPosts([])` 하나로 끝냈다.** `loadError` 갈래가 아예 없어서,
// 목록을 못 불러온 화면과 정말 글이 하나도 없는 화면이 **바이트 단위로 같았다** —
// 둘 다 「첫 글을 남겨보세요. AI 애널리스트가 댓글로 함께해요.」 였다.
// 고객은 '커뮤니티에 글이 없다' 로 읽고 새로고침하지 않는다. 못 물어본 것을
// '없다' 로 말한 것이므로 §178 위반이다.
//
// 둘은 서로 다른 라우트다:
//   · `/api/community/posts`  → `client.ts:569` `listCommunityPosts`
//   · `/api/ai/commentary`    → `client.ts:603` `getAiCommentary` (무료 AI, 공개)
// AI 시황 쪽은 화면에서 이미 `.catch(() => ({ data: null }))` 로 갈라 뒀는데,
// **목록이 터지면 `Promise.all` 이 reject 해서 그 성공한 응답까지 함께 버려졌다**
// (`catch` 갈래는 `setAi` 를 아예 부르지 않는다). 받아 온 것을 버리는 것도
// 있는 것을 없다고 말하는 일이다.
//
// 판정 규칙은 형제 화면을 그대로 따른다 — `aiResearchLoadState.ts`(조각 ㋓⁵ `b3bad79b`),
// `paperStatsLoadState.ts`(㋓′ `a6ab53b4`), `paperAccountLoadState.ts`(㋓⁗ `563c8b53`):
// **실패를 값으로 담고**(`null` 하나로 '없음' 과 '못 물어봄' 을 겸하지 않는다),
// 하나라도 받았으면 받은 것을 그린다.

import { apiErrorText } from './apiErrorText';

/** 요청 하나의 결과. `null` 로 뭉개지 않으려고 실패도 값으로 담는다. */
export type Settled<T> = { data: T; err: null } | { data: null; err: unknown };

/** 실패를 값으로 바꾼다 — `market.tsx` 의 `settle()` 과 같은 몫이다. */
export function settle<T>(p: Promise<T>): Promise<Settled<T>> {
  return p.then(
    (data) => ({ data, err: null }) as Settled<T>,
    (err: unknown) => ({ data: null, err }) as Settled<T>,
  );
}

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

export type CommunityLoadState<P, A> = {
  /**
   * 받아 온 글 목록. ★`null` 과 `[]` 는 다른 뜻이다★
   * `null` = 못 물어봤다 / `[]` = 물어봤고 정말 글이 없다.
   */
  posts: P[] | null;
  /** 받아 온 AI 시황. 못 받았거나 서버가 `available:false` 면 화면이 알아서 안 그린다. */
  ai: A | null;
  /** 글 목록을 못 받았는지 — 빈 상태 문구를 '글이 없다' 로 쓰면 안 되는 자리다. */
  postsFailed: boolean;
  /** AI 시황만 못 받았는지. 이쪽은 부가 정보라 사유 상자를 내지 않는다. */
  aiFailed: boolean;
  /** 목록이 비어 보이는 이유가 '정말 없어서' 인지 — 빈 상태 그림을 낼 자리. */
  showEmptyView: boolean;
  /** 사유 상자 제목. 목록을 받았으면 null(상자를 아예 내지 않는다). */
  errorTitle: string | null;
  /** 사유 상자 본문. 무엇을 못 받았는지 이름으로 말한다. */
  errorDesc: string | null;
  /**
   * 서버가 준 **전체 글 수**(`community.py:192` `{"total": ...}`). 조각 ㉞ 전에는
   * 화면이 이 값을 통째로 버려서, 1페이지 20개를 그려 놓고 그것이 전부인 것처럼
   * 보였다(§178). 못 받았으면 `null` — 개수를 지어내지 않는다.
   */
  total: number | null;
};

export function communityLoadState<P, A>(input: {
  posts: Settled<{ posts: P[]; total?: number } | null>;
  ai: Settled<A | null>;
}): CommunityLoadState<P, A> {
  const pOk = input.posts.err === null;
  const aOk = input.ai.err === null;

  // 서버가 `posts` 를 빼먹고 200 을 주는 갈래가 있으면 빈 배열로 본다 —
  // 물어보기는 했으므로 '못 물어봄'(null)이 아니다.
  const posts = pOk ? (input.posts.data?.posts ?? []) : null;
  // ★한쪽이 실패해도 다른 쪽은 버리지 않는다★ 예전에는 목록이 터지면
  // 이미 받아 온 AI 시황까지 함께 사라졌다.
  const ai = aOk ? (input.ai.data ?? null) : null;
  // 서버가 `total` 을 빼먹은 갈래도 있을 수 있다 — 그때는 `null` 이고, 화면은
  // 「전체 N개 중」을 말하지 않는다(`communityPageState.ts` 가 그 갈래를 가른다).
  const rawTotal = pOk ? input.posts.data?.total : undefined;
  const total = typeof rawTotal === 'number' && Number.isFinite(rawTotal) ? rawTotal : null;

  if (pOk) {
    return {
      posts,
      ai,
      postsFailed: false,
      aiFailed: !aOk,
      showEmptyView: posts !== null && posts.length === 0,
      errorTitle: null,
      errorDesc: null,
      total,
    };
  }

  return {
    posts: null,
    ai,
    postsFailed: true,
    aiFailed: !aOk,
    // ★빈 상태 그림을 내면 안 된다★ 글이 없어서 빈 것이 아니다.
    showEmptyView: false,
    errorTitle: '글 목록을 불러오지 못했습니다',
    errorDesc:
      // ★원인을 고르지 않는다★ 종전에는 「네트워크·서버 상태를 확인한 뒤」 라고
      // 단정했다 — 서버가 500 으로 답한 회에도 고객이 제 와이파이만 붙잡았다.
      // 괄호 안 사유는 이미 `apiErrorText` 를 거친 값이라, 닿지 못한 회에는
      // 그 문장이 스스로 「인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다」
      // 라고 말한다. 아는 만큼만 싣는다(§178). 다시 시도 권유는 그대로 둔다 —
      // `GET /api/community/posts` 는 읽기 전용이라 다시 당겨도 중복이 없다.
      `커뮤니티 글을 조회하는 데 실패했습니다(${reason(input.posts.err)}) — ` +
      '글이 없다는 뜻이 아닙니다. 당겨서 새로고침해 주세요.' +
      (aOk && ai !== null ? ' AI 시황은 정상적으로 받아 위에 그대로 표시했습니다.' : ''),
    // 못 물어봤으니 전체 개수도 모른다.
    total: null,
  };
}
