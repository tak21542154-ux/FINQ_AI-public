/**
 * 오류신고·건의 목록의 **운영자 쪽 분류 규칙** (BACKLOG 조각 ④ 의 ⓘ)
 *
 * ★고객 화면과 극성이 반대다★ 앱 쪽 `supportBoardView.supportStaffReplyText` 는
 * 운영자 답변이 0건이면 **아무 말도 하지 않는다** — 고객에게 답을 기다리는 것은
 * 접수된 글의 기본 상태이고, 모든 줄에 「답변 없음」을 달면 정작 답이 온 줄이
 * 묻히기 때문이다. 운영자는 정확히 그 **0건인 글을 찾으러** 목록에 온다. 그래서
 * 여기서는 0 이 말해야 하는 값이다. 같은 수를 두 화면이 반대로 쓰는 것이 맞다.
 *
 * ★모르면 아무 말도 하지 않는다(§178)★ `staff_reply_count` 가 없는 서버(그 필드가
 * 생기기 전 빌드)에 붙었을 때 없는 값을 0 으로 읽으면 **답이 이미 간 글을 전부
 * 「미답변」으로 표시한다** — 운영자가 같은 글에 두 번 답하게 만들고, 그 표시를
 * 믿을 수 없게 만든다. 숫자가 아니면 `known: false` 로 두고 아무 표도 달지 않는다.
 */

export interface SupportTriageView {
  /** 서버가 운영자 답변 수를 실제로 알려 줬는가. false 면 아래 둘은 말이 없다. */
  known: boolean
  /** 「운영자 답변」 칸에 적을 말. 모르면 null. */
  staffText: string | null
  /** 「미답변」 표를 달아야 하는가. 모르면 **false** — 모르는 것을 단정하지 않는다. */
  unanswered: boolean
}

const UNKNOWN: SupportTriageView = { known: false, staffText: null, unanswered: false }

/**
 * 한 줄의 운영자 답변 수 → 화면에 적을 것.
 *
 * ★상태(`status`)와 섞지 않는다★ 「완료」로 바꿔 두고 답은 안 단 글이 있을 수 있다.
 * 그때 이 표가 사라지면 가장 놓치기 쉬운 글이 조용해진다. 이 값은 **이 게시판에
 * 운영자 답변이 실제로 몇 건 있는가** 하나만 말한다.
 */
export function supportTriage(staffReplyCount: unknown): SupportTriageView {
  if (typeof staffReplyCount !== 'number' || !Number.isFinite(staffReplyCount)) return UNKNOWN
  const n = Math.trunc(staffReplyCount)
  if (n <= 0) return { known: true, staffText: null, unanswered: true }
  return { known: true, staffText: `${n}`, unanswered: false }
}

/**
 * 한 줄이 **답을 기다리는 중인가**.
 *
 * ★`staff_reply_count === 0` 과 다른 것을 본다★ 운영자가 한 번 답한 뒤 고객이 다시
 * 물은 글은 답변 수가 1 이상이면서도 답을 기다리는 중이다. 「미답변」 표만 보는
 * 화면에서는 그 글이 답이 간 글로 보여, 답을 조른 사람이 가장 조용해진다.
 *
 * ★모르면 단정하지 않는다(§178)★ 이 필드가 없는 서버(그 필드가 생기기 전 빌드)에
 * 붙었을 때 없는 값을 false 로 읽으면 **답을 기다리는 글을 「답이 갔다」로 덮어쓴다.**
 * 불리언이 아니면 `known: false` 로 두고 아무 표도 달지 않는다.
 */
export interface SupportAwaitingView {
  /** 서버가 이 값을 실제로 알려 줬는가. false 면 아래는 말이 없다. */
  known: boolean
  /** 답을 기다리는 중인가. 모르면 **false** — 모르는 것을 단정하지 않는다. */
  awaiting: boolean
}

export function supportAwaiting(awaitingReply: unknown): SupportAwaitingView {
  if (typeof awaitingReply !== 'boolean') return { known: false, awaiting: false }
  return { known: true, awaiting: awaitingReply }
}

/**
 * 지금 화면에 그려진 **이 페이지** 안에서 답을 기다리는 건수.
 *
 * ★전체 건수라고 말하지 않는다(§178)★ 거르지 않은 목록은 한 장(기본 20건)만 온다.
 * 여기서 센 값을 「N건」이라 적으면 뒷장에 남은 글을 없는 것으로 만든다. 부르는 쪽이
 * 반드시 «이 페이지»라고 적도록 문구까지 여기서 만든다.
 *
 * 한 줄이라도 값을 모르면 셀 수 없으므로 **null**(아무 말도 하지 않는다).
 */
export function supportPendingNote(
  posts: ReadonlyArray<{ awaiting_reply?: unknown }>,
): string | null {
  if (!Array.isArray(posts) || posts.length === 0) return null
  let pending = 0
  for (const p of posts) {
    const a = supportAwaiting(p?.awaiting_reply)
    if (!a.known) return null
    if (a.awaiting) pending += 1
  }
  if (pending === 0) return null
  return `이 페이지 ${posts.length}건 중 답을 기다리는 글 ${pending}건`
}

/**
 * 서버 `pending=true` 로 거른 목록의 배너 문구.
 *
 * ★서버가 실제로 걸러 줬는지 화면이 확인한다★ FastAPI 는 모르는 쿼리 파라미터를
 * **조용히 무시한다.** 그 필드가 생기기 전 백엔드에 붙으면 목록은 전부 오는데
 * `total` 만 그대로라, 그것을 「답을 기다리는 N건」이라 적으면 **답이 이미 간 글까지
 * 센 수를 말하는 것**이 된다(§178). 확인할 방법이 있다 — 정말 걸러졌다면 이 페이지의
 * 모든 줄이 기다리는 중이어야 한다. 한 줄이라도 답이 가 있으면 수를 말하지 않고
 * 그 사실을 그대로 적는다.
 *
 * 값을 모르는 줄(`awaiting_reply` 없음)이 섞이면 확인할 수 없으므로 침묵한다.
 */
export interface SupportPendingFilterView {
  /** 서버가 실제로 걸러 줬다고 말할 수 있는가. */
  applied: boolean
  /** 서버가 조건을 무시한 것이 **눈에 보였는가**(옛 빌드에 붙었을 때). */
  ignored: boolean
  /** 배너에 적을 말. 말할 수 없으면 null. */
  note: string | null
}

export function supportPendingFilterNote(
  posts: ReadonlyArray<{ awaiting_reply?: unknown }>,
  total: unknown,
): SupportPendingFilterView {
  if (!Array.isArray(posts) || posts.length === 0) {
    return { applied: false, ignored: false, note: null }
  }
  for (const p of posts) {
    const a = supportAwaiting(p?.awaiting_reply)
    if (!a.known) return { applied: false, ignored: false, note: null }
    if (!a.awaiting) {
      return {
        applied: false,
        ignored: true,
        note: '서버가 「답 기다리는 글만」 조건을 받지 않았습니다 — 아래 목록에는 답이 간 글도 섞여 있습니다.',
      }
    }
  }
  if (typeof total !== 'number' || !Number.isFinite(total)) {
    return { applied: true, ignored: false, note: null }
  }
  // ★여기서만 «전체» 라고 말할 수 있다★ 거르기가 서버에 있으므로 `total` 이 곧
  //   전체 건수다(한 장을 센 값이 아니다).
  return {
    applied: true,
    ignored: false,
    note: `답을 기다리는 글 전체 ${Math.trunc(total)}건`,
  }
}
