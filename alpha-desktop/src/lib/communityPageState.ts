/**
 * PC '커뮤니티' 패널의 페이지 넘김 판정 (2026-09-02, 조각 ㉞′)
 *
 * ★왜 이 파일이 생겼나 — PC 에서는 21번째 글부터 영영 못 열었다★
 * 폰은 조각 ㉞(`60b3894e1`)로 [더 보기] 가 붙었는데 PC 는 그대로였다.
 * 백엔드 `list_posts`(`app/api/routes/community.py:176~192`)는 `page` 와 `limit`
 * (기본 20)을 받고 응답에 **`total` 을 이미 준다.** 어댑터
 * (`src/api/backend.ts:1896 listCommunityPosts`)도 `page` 를 받는다.
 * 그런데 패널이 `listCommunityPosts({ category })` 로 **`page` 를 안 넘겼고**
 * 받은 `total` 도 버렸다(`setPosts(list.posts)`). 목록에 '더 보기' 0건.
 * 그래서 **같은 계정이 폰에서는 열리는 글을 PC 에서는 못 열었다.**
 *
 * ★폰과 규칙을 두 벌로 두지 않는다★ 판정·문구는 폰
 * `alpha-mobile/src/lib/communityPageState.ts` 를 그대로 가져왔다. RN 과 Vite 라
 * 소스를 공유할 수 없어 사본이지만(집안 관례 — `quoteExchange.ts` 와 같다),
 * 갈라지면 같은 계정이 기기마다 다른 말을 듣는다.
 * 사유 문장만 PC 어휘를 쓴다 — 폰은 `quoteFailNote`, PC 는 이 폴더가 이미 쓰는
 * `communityListLoadState.listLoadReason` 이다(같은 패널의 '갱신 실패' 와 같은 말).
 *
 * ★자동 무한스크롤이 아니라 버튼이다★ 이 패널은 저사양 PC 때문에 주기 요청을
 * 늘리지 않는 쪽으로 계속 판단해 왔다(`loadBlockCount` 를 폴링에 안 얹은 것과 같다).
 * 고객이 누를 때만 한 번 더 물어본다 — 주기 요청 증가 0건.
 *
 * ★`total` 을 버리지 않는다(§178)★ 20개를 다 그려 놓고 그것이 전부인 척하면
 * 고객은 더 있는 줄 모른다. 서버가 준 `total` 로 「전체 N개 중 M개」를 말한다.
 * 서버가 `total` 을 빼먹으면 **개수를 지어내지 않고** 마지막 페이지가 가득 찼는지로만
 * 더 있는지를 가른다.
 *
 * ★조용한 갱신이 읽던 페이지를 덮으면 안 된다★ PC 는 폰보다 조용한 재조회가 훨씬
 * 잦다 — WS 커뮤니티 이벤트 + 창 포커스 복귀 + `visibilitychange` + 폴링
 * (WS 끊김 30초 · 연결 3분). 거기서 `setPosts(새 1페이지)` 를 하면 [더 보기] 로
 * 읽어 둔 2·3페이지가 **30초마다 사라진다.** 그래서 `mergeCommunityPosts` 로
 * 덮지 않고 합친다 — 형제 `communityListLoadState.ts` 의 "읽던 목록을 뺏지 않는다" 와
 * 같은 규칙이다.
 */

import { listLoadReason } from './communityListLoadState'

/**
 * 한 페이지 크기. 백엔드 기본값과 같은 수다
 * (`community.py:181` `limit: int = Query(20, ge=1, le=50)`).
 * 패널은 `limit` 을 넘기지 않으므로 서버 기본값이 곧 이 값이다 —
 * 여기서 다른 수를 쓰면 '마지막 페이지인가' 판정이 틀린다.
 */
export const COMMUNITY_PAGE_SIZE = 20

/** 병합에 필요한 최소한의 모양. 패널의 `CommunityPost` 가 이걸 만족한다. */
export interface HasId {
  id: number
}

/**
 * 이미 손에 든 목록과 새로 받은 목록을 **덮지 않고 합친다.**
 *
 * 규칙:
 *  · 같은 `id` 는 **새 것이 이긴다** — 좋아요·댓글 수가 조용한 갱신으로 최신이 된다.
 *  · 순서는 서버와 같은 **id 내림차순**이다(`community.py:191`
 *    `order_by(desc(CommunityPost.id))`). 새 글은 자연히 맨 위에 온다.
 *  · 한쪽이 비어 있어도 다른 쪽을 그대로 돌려준다.
 *
 * ★왜 정렬까지 여기서 하나★ 서버는 `offset` 페이징이라, 읽는 도중 새 글이 하나
 * 생기면 2페이지가 1페이지의 마지막 글을 다시 준다. `id` 로 합치면 그 중복이
 * 사라지고, 내림차순으로 세우면 새 글이 목록 한가운데 끼는 일도 없다.
 */
export function mergeCommunityPosts<P extends HasId>(prev: P[], incoming: P[]): P[] {
  if (prev.length === 0) return [...incoming]
  if (incoming.length === 0) return [...prev]
  const byId = new Map<number, P>()
  for (const p of prev) byId.set(p.id, p)
  for (const p of incoming) byId.set(p.id, p) // 새 것이 이긴다
  return [...byId.values()].sort((a, b) => b.id - a.id)
}

/**
 * 목록 아래에 무엇을 그릴지.
 * · `hidden`  — 그릴 카드가 없다(첫 조회 실패·빈 목록은 본문이 이미 말한다).
 * · `loading` — 다음 페이지를 불러오는 중.
 * · `failed`  — 다음 페이지가 막혔다. ★읽던 목록은 그대로 남는다★
 * · `more`    — 더 있다. 누르면 한 페이지 더.
 * · `end`     — 여기가 끝이다.
 */
export type CommunityMoreStage = 'hidden' | 'loading' | 'failed' | 'more' | 'end'

export interface CommunityMoreView {
  stage: CommunityMoreStage
  /** 버튼·문구에 그대로 쓸 한 줄. `hidden` 이면 null. */
  label: string | null
  /** 실패 사유. `failed` 일 때만 붙는다 — 목록을 지우는 대신 이 줄로 알린다. */
  note: string | null
}

export interface CommunityMoreInput {
  /** 지금 화면에 그려진 글 수 */
  shown: number
  /** 서버가 준 전체 개수. 못 받았으면 null — 지어내지 않는다. */
  total: number | null
  /** 마지막으로 받은 페이지의 글 수. 아직 없으면 null. */
  lastPageCount: number | null
  /** 다음 페이지를 부르는 중인가 */
  loadingMore: boolean
  /** 다음 페이지가 던진 값. 없으면 null */
  error: unknown
}

export function communityMoreView(input: CommunityMoreInput): CommunityMoreView {
  // 그릴 카드가 없으면 아래에 아무것도 안 붙인다 — 실패·빈 목록은 본문의 몫이다.
  if (input.shown <= 0) return { stage: 'hidden', label: null, note: null }

  if (input.loadingMore) {
    return { stage: 'loading', label: '불러오는 중…', note: null }
  }

  // ★목록을 지우지 않는다★ 다음 페이지가 막혀도 손에 든 글은 그대로 두고
  // 사유만 한 줄 붙인다(형제 `communityListLoadState` 의 `stale` 과 같은 규칙).
  if (input.error !== null && input.error !== undefined) {
    return {
      stage: 'failed',
      label: '다시 시도',
      note: `다음 글을 불러오지 못했습니다 — ${listLoadReason(input.error)}`,
    }
  }

  // 방금 받은 페이지가 비었으면 더 물어봐야 소용없다 — 아무 일도 안 하는
  // 버튼을 남기지 않는다(`total` 이 뭐라 하든 실제로 못 받았다).
  if (input.lastPageCount === 0) {
    return { stage: 'end', label: `${input.shown}개를 모두 보고 있습니다`, note: null }
  }

  if (input.total !== null) {
    if (input.shown < input.total) {
      return {
        stage: 'more',
        label: `더 보기 (전체 ${input.total}개 중 ${input.shown}개)`,
        note: null,
      }
    }
    return { stage: 'end', label: `전체 ${input.total}개를 모두 보고 있습니다`, note: null }
  }

  // 서버가 `total` 을 안 줬다 — 개수를 지어내지 않고, 마지막 페이지가 가득 찼는지로만
  // 더 있는지를 가른다. 가득 찼으면 더 있을 수 있으니 물어볼 길을 남긴다.
  if (input.lastPageCount !== null && input.lastPageCount >= COMMUNITY_PAGE_SIZE) {
    return { stage: 'more', label: '더 보기', note: null }
  }
  return { stage: 'end', label: `${input.shown}개를 모두 보고 있습니다`, note: null }
}
