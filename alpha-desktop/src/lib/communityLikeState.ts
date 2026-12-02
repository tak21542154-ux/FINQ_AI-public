/**
 * PC 커뮤니티 상세(`CommunityDetailModal`)의 **좋아요 결과** 판정 (§178)
 *
 * 왜 필요한가(2026-09-02 실측, `CommunityDetailModal.tsx` 수정 전 소스):
 * `onLike` 가 `const r = await likeCommunityPost(postId)` 뒤에
 * `setPost(prev => ({ ...prev, like_count: r.like_count }))` 로 **바로 숫자를 갈아끼웠다.**
 * 두 가지가 틀렸다.
 *
 * 1. **`ok` 를 안 본다.** 2xx 이기만 하면 반영됐다고 단정한다. 서버가 반영을 못 박지 않아도
 *    (프록시가 200 을 만들었거나 응답 모양이 달라도) 화면 숫자는 서버가 확인해 준 것처럼 바뀐다.
 * 2. **응답에 `like_count` 가 없으면 화면 숫자가 `undefined` 가 된다** — 하트 옆이 **빈칸**이 된다.
 *    좋아요가 0 건이라서 그런 것과 구별되지 않는다.
 *
 * 그리고 실패는 토스트 한 줄로 사라져, 고객은 반영됐는지 모른 채 **다시 누른다.**
 * 백엔드의 좋아요는 토글이 아니라 **누를 때마다 +1**(`app/api/routes/community.py:308`
 * `p.like_count = (p.like_count or 0) + 1`) 이라, 사실은 성공했는데 화면만 못 따라온 경우
 * 그 반복 클릭이 그대로 **중복 증가**가 된다 — 조용한 실패가 조용한 오작동이 되는 자리다.
 *
 * 폰 짝 `alpha-mobile/src/lib/communityLikeState.ts`(㋓⁸ `c1f16a25`)가 고친 그 병이다.
 * 어휘를 그대로 가져오되 PC 는 알림이 토스트 한 줄이라 `kind`·`text` 로 좁혔다 —
 * 바로 옆 형제 `communityReportState.ts`(㉜‴ `49c41b659`)와 같은 모양이다.
 */

import {
  apiErrorText,
  isNetworkFailMessage,
  isServerNoAnswerMessage,
  NETWORK_FAIL_RETRY_ADVICE,
} from './apiErrorText'

/** 좋아요 요청의 응답 봉투(`api/backend.ts:2014`). 모양이 어긋날 수 있으니 전부 optional 이다. */
export type LikeReply = { ok?: boolean; like_count?: number } | null | undefined

export type CommunityLikeView = {
  /** 서버가 반영을 **못 박았다**. 실패했거나 확인 못 했으면 false. */
  accepted: boolean
  /**
   * 서버가 **확인해 준** 새 좋아요 수. 확인 못 했으면 null —
   * ★null 을 '이전 값 +1' 로 메우지 마라★ 그건 지어내는 것이다.
   * 화면은 null 이면 **종전 숫자를 그대로 둔다**(빈칸으로 만들지 않는다).
   */
  likeCount: number | null
  /** 반영되지 않았다(또는 반영됐는지 모른다) — 사유를 낼 자리. */
  failed: boolean
  /**
   * **다시 눌러도 되는가.** `failed` 와 따로 두는 까닭이 있다 (2026-09-24, 조각 ㋓⁸ᵖᶜ).
   *
   * ★지어낸 문제가 아니다 — 소스로 셌다★ 화면
   * (`CommunityDetailModal.tsx:361`)은 하트 옆 흔적을 `failed` 하나로 갈라
   * `` `${trace} · 다시 시도` `` 를 적었다. 그런데 아래 「확인 안 됨」 갈래의 본문은
   * 같은 회에 **「확인 없이 다시 누르면 두 번 반영될 수 있습니다」**라고 말한다 —
   * 한 화면이 서로 반대되는 두 말을 동시에 했다. 백엔드의 좋아요는 토글이 아니라
   * **누를 때마다 +1**(`app/api/routes/community.py:308`)이라, 그 「다시 시도」를
   * 따른 고객의 좋아요는 그대로 **두 번** 올라간다.
   *
   * ★참일 때만 켠다(§178)★ 서버가 **답을 준** 회 — 즉 사유가 실린 실패 — 만 `true` 다.
   * 답을 못 받은 회(닿지 못함·타임아웃)와 2xx 인데 `ok` 를 못 박지 않은 회는
   * 반영됐는지 우리가 **모르므로** 권하지 않는다.
   */
  retry: boolean
  /** 토스트 색. 실패는 error, '반영은 됐는데 수를 모른다' 는 info, 평범한 성공은 success. */
  kind: 'success' | 'info' | 'error'
  /** 토스트 문구. */
  text: string
  /**
   * 하트 옆에 남길 흔적. 토스트는 사라지지만 이건 모달이 열려 있는 동안 남는다.
   * ★평범한 성공은 null★ 숫자가 바로 옆에서 이미 올라가므로 같은 말을 두 번 하지 않는다.
   */
  trace: string | null
}

/**
 * 사유를 사람 말로. 서버·네트워크가 준 메시지가 있으면 그대로 쓴다(지어내지 않는다).
 *
 * ★원문을 그대로 돌려주면 안 된다★ 이 자리의 호출자는 `apiFetch`(`src/api/backend.ts:248`)라
 * 던져지는 것이 `` `<경로> → <상태코드>: <본문>` `` 이다. 그대로 실으면 고객이 읽는 것은
 * `좋아요를 반영하지 못했습니다(/api/community/posts/12/like → 500: {"detail":"…"})` 이고
 * 정작 사유는 그 JSON 안에 묻힌다.
 * 조각 ㋕ᵃ 의 `apiErrorText` 로 **표시 직전에만** 걷어낸다 — `backend.ts` 의 throw 형식은
 * 건드리지 않는다(그 형식으로 분기하는 코드가 넷 있다). 서버가 준 사유가 없으면
 * 상태코드를 괄호로 남긴다(`알 수 없는 오류 (500)`) — 문의할 때 그 숫자가 유일한 단서다.
 */
export function likeReason(err: unknown): string {
  return apiErrorText(err, '알 수 없는 오류')
}

/**
 * 반영됐는지 **모르는** 회에 하는 말. 종전 「확인 안 됨」 갈래가 쓰던 꼬리 그대로다 —
 * 떼어 둔 것은 아래 「답을 못 받은」 갈래가 **같은 말**을 해야 하기 때문이다(새 어휘 0줄).
 */
const UNKNOWN_TAIL =
  '반영됐는지 알 수 없습니다. ' +
  '글을 다시 열어 숫자를 확인해 주세요(확인 없이 다시 누르면 두 번 반영될 수 있습니다).'

/** 그 실패가 **서버가 답을 안 준** 회인가 — 닿지 못했거나 기다리다 끊긴 회. */
function noAnswer(err: unknown): boolean {
  const anyErr = err as { message?: unknown } | null | undefined
  const msg = String(
    (anyErr && typeof anyErr === 'object' ? anyErr.message : err) ?? '',
  ).trim()
  if (!msg) return false
  return isNetworkFailMessage(msg) || isServerNoAnswerMessage(msg)
}

/**
 * 「답을 못 받은」 갈래에서 쓸 사유 — **「다시 시도해 주세요」를 떼고** 돌려준다.
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 바로 아래 갈래의 주석은 「그 회에 『다시 시도해
 * 주세요』를 권하면 좋아요가 **두 번** 올라간다」고 못 박아 두고, 정작 문장은
 * `likeReason(err)` 를 그대로 괄호에 넣었다. 닿지 못한 회에 그 값은
 * `NETWORK_FAIL_TEXT`(`apiErrorText:189`)이고 그 꼬리가 바로
 * `NETWORK_FAIL_RETRY_ADVICE`(「잠시 후 다시 시도해 주세요.」)다. 그래서 한 토스트가
 * 앞에서는 다시 시도하라 하고 뒤에서는 확인 없이 다시 누르지 말라고 했다.
 * 백엔드 좋아요는 토글이 아니라 **누를 때마다 +1** 이라
 * (`app/api/routes/community.py:311`) 그 권유는 곧 중복 증가다.
 *
 * ★폰은 이미 갈랐다★ `alpha-mobile/src/lib/communityLikeState.noAnswerReason` 과
 * 같은 규칙이다 — 「한쪽이 이미 고친 자국」 부류.
 *
 * ★새 어휘를 0줄 짓지 않는다(§178)★ 꼬리를 **떼기만** 한다. 그 꼬리가 없는 사유는
 * **한 글자도 안 바뀐다** — POST 타임아웃 문장(「요청이 처리됐을 수도 있으니 잠시 후
 * 확인해 주세요.」)이 그렇다. 반면 GET 타임아웃 문장은 꼬리가 같은 글자라 함께
 * 떨어지는데, **그 문장도 같은 모순을 지고 있었으므로** 그게 맞다.
 */
export function noAnswerLikeReason(err: unknown): string {
  const why = likeReason(err)
  const t = why.trimEnd()
  if (!t.endsWith(NETWORK_FAIL_RETRY_ADVICE)) return why
  return t.slice(0, -NETWORK_FAIL_RETRY_ADVICE.length).replace(/[\s—–-]+$/, '')
}

/**
 * @param err  요청이 던진 것(성공했으면 `null`)
 * @param data 서버 응답(요청이 던졌으면 `null`)
 *
 * ★판정 순서★ 던진 것이 먼저다. 그 다음이 `ok !== true` — 2xx 를 받았다는 것과
 * 서버가 반영을 못 박았다는 것은 다른 사실이라 문구도 다르다. 마지막이 숫자다.
 */
export function communityLikeView(err: unknown, data: LikeReply): CommunityLikeView {
  if (err !== null && err !== undefined) {
    /* ★답을 못 받은 회에 「반영되지 않았습니다」는 거짓이다(§178)★ 닿지 못했거나
       기다리다 끊긴 회에 우리가 아는 것은 「서버의 답을 못 받았다」 하나뿐이다 —
       요청이 이미 서버에 닿아 `like_count` 가 +1 된 뒤일 수 있다
       (`backend.ts` 의 타임아웃 문장도 「요청이 처리됐을 수도 있으니」라고 적는다).
       그 회에 「다시 시도해 주세요」를 권하면 좋아요가 **두 번** 올라간다 —
       이 파일이 생긴 까닭인 바로 그 중복 증가다. */
    if (noAnswer(err)) {
      return {
        accepted: false,
        likeCount: null,
        failed: true,
        retry: false,
        kind: 'error',
        text: `좋아요를 반영했는지 확인하지 못했습니다(${noAnswerLikeReason(err)}) — ${UNKNOWN_TAIL}`,
        trace: '반영 확인 안 됨',
      }
    }
    return {
      accepted: false,
      likeCount: null,
      failed: true,
      retry: true,
      kind: 'error',
      text: `좋아요를 반영하지 못했습니다(${likeReason(err)}) — 반영되지 않았습니다. 다시 시도해 주세요.`,
      trace: '좋아요 실패',
    }
  }

  // ★2xx 를 받았다고 반영된 것이 아니다★ 서버가 `ok` 를 못 박지 않았으면 못 박지 않은 대로 말한다.
  if (!data || data.ok !== true) {
    return {
      accepted: false,
      likeCount: null,
      failed: true,
      // 본문이 「확인 없이 다시 누르면 두 번 반영될 수 있습니다」라고 말하는 회다 —
      // 같은 화면이 「다시 시도」를 권하면 제 본문과 반대되는 말을 한다.
      retry: false,
      kind: 'error',
      text: `서버가 좋아요를 반영했다고 확인해 주지 않았습니다 — ${UNKNOWN_TAIL}`,
      trace: '반영 확인 안 됨',
    }
  }

  // 반영은 확인됐다. 숫자는 서버가 준 것만 쓴다 — 없으면 **모른다**(null).
  const n =
    typeof data.like_count === 'number' && Number.isFinite(data.like_count) ? data.like_count : null

  if (n === null) {
    return {
      accepted: true,
      likeCount: null,
      failed: false,
      retry: false,
      kind: 'info',
      text:
        '좋아요가 반영됐습니다 — 다만 서버가 새 좋아요 수를 주지 않아 화면 숫자는 그대로입니다. ' +
        '글을 다시 열면 반영된 수가 보입니다.',
      trace: '좋아요함 · 수 확인 안 됨',
    }
  }

  return {
    accepted: true,
    likeCount: n,
    failed: false,
    retry: false,
    kind: 'success',
    text: `좋아요가 반영됐습니다 — 이 글의 좋아요는 ${n}건입니다.`,
    trace: null,
  }
}
