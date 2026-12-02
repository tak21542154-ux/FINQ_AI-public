// 고객 게시판(오류신고·건의) — 「답이 왔는가」를 게시판 밖에서 말하는 규칙 (조각 ⑥)
//
// ★조각 ⑤ 가 못 하던 일이다★ 조각 ⑤(`supportStaffReplyText`)는 **게시판을 연 사람**에게
// 「운영자 답변 n」을 보여 준다. 그런데 고객은 답이 왔는지 모르니 게시판을 열 이유가
// 없고, 그래서 답을 받고도 며칠씩 모른 채 지낸다. 답을 기다리는 쪽이 매일 게시판을
// 열어 확인해야 하는 것은 왕복이 아니다. 이 파일은 **도구줄의 🛟 단추**가 그 사실을
// 말할 수 있게 하는 규칙이다.
//
// ★왜 '새로 달린 것' 인가★ 「운영자 답변이 있는 글 수」를 그냥 세면, 이미 다 읽은
// 글까지 영영 배지에 남는다. 그러면 배지가 늘 켜져 있어 아무 뜻도 없어진다. 세야
// 하는 것은 **내가 본 뒤에 늘어난 운영자 답변**이다.
//
// ★서버에는 '읽음' 이 없다★ `support_posts` 에 읽은 시각을 담는 칸이 없고, 칸을
// 더하는 것은 운영 DB 스키마를 건드리는 일이라 이 회차의 범위를 넘는다. 그래서
// 읽음 표시는 이 PC 안(localStorage)에만 둔다. 그 한계는 정직하게 적어 둔다 —
// **다른 기기에서 읽은 것은 이 PC 가 모른다**(그쪽에서 읽었어도 여기서는 배지가
// 남는다). 답을 놓치는 쪽보다 한 번 더 말하는 쪽이 낫다.
//
// ★글 번호는 계정마다 갈리지 않는다★ `support_posts.id` 는 표 전체에서 하나뿐이고
// 서버는 남의 글을 404 로 감춘다. 그래서 이 지도를 계정별로 나눌 필요가 없다 —
// 한 PC 에서 계정을 바꿔 써도 번호가 겹치지 않는다.

/** localStorage 키. 값은 `{ "<글번호>": <그때 본 운영자 답변 수> }`. */
export const SUPPORT_SEEN_KEY = 'alpha_support_seen'

/** 배지에 숫자로 적는 상한. 넘으면 `99+`. */
export const SUPPORT_BADGE_MAX = 99

export type SupportSeenMap = Record<string, number>

/** 이 규칙이 보는 것만 추린 글 모양(백엔드 `SupportPost` 의 부분집합). */
export interface UnreadPostLike {
  id: number
  /** ★없을 수 있다★ 이 필드가 생기기 전 서버에 붙으면 `undefined` 다. */
  staff_reply_count?: number
}

/** 운영자 답변 수로 쓸 수 있는 값인가. 숫자가 아니면 **아무 말도 하지 않는다**(§178). */
function staffCountOf(post: UnreadPostLike): number | null {
  const v = post?.staff_reply_count
  if (typeof v !== 'number' || !Number.isFinite(v)) return null
  const n = Math.trunc(v)
  return n > 0 ? n : 0
}

/**
 * 「내가 본 뒤에 운영자 답변이 늘어난 글」의 수.
 *
 * ★모르는 것은 세지 않는다(§178)★ `staff_reply_count` 를 안 주는 서버(그 필드가
 * 생기기 전 빌드)에 붙으면 그 글은 **아예 세지 않는다**. 0 으로 읽어 「답 없음」이라
 * 하지도 않고, 1 로 읽어 있지도 않은 답을 알리지도 않는다.
 *
 * ★읽음 지도를 못 읽었을 때는 '더 말하는' 쪽으로 기운다★ 지도가 비면 답변이 있는
 * 글이 전부 새 것으로 잡힌다. 배지를 한 번 더 켜는 쪽이, 온 답을 안 왔다고 하는
 * 쪽보다 낫다 — 열어 보면 사실은 그대로 있다.
 */
export function supportUnreadCount(
  posts: readonly UnreadPostLike[] | null | undefined,
  seen: SupportSeenMap | null | undefined,
): number {
  if (!Array.isArray(posts)) return 0
  const map = seen && typeof seen === 'object' ? seen : {}
  let n = 0
  for (const p of posts) {
    if (!p || typeof p.id !== 'number' || !Number.isFinite(p.id)) continue
    const staff = staffCountOf(p)
    if (staff === null || staff <= 0) continue
    const before = map[String(Math.trunc(p.id))]
    const seenN = typeof before === 'number' && Number.isFinite(before) ? Math.trunc(before) : 0
    if (staff > seenN) n += 1
  }
  return n
}

/** 배지에 적을 글자. 없으면 null — **0 을 그리지 않는다**(빈 배지는 뜻이 없다). */
export function supportUnreadBadgeText(count: unknown): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count)) return null
  const n = Math.trunc(count)
  if (n <= 0) return null
  return n > SUPPORT_BADGE_MAX ? `${SUPPORT_BADGE_MAX}+` : String(n)
}

/**
 * 단추에 붙일 설명(title). 배지가 없으면 종전 문구 그대로다.
 *
 * ★넓혀 말하지 않는다★ 「답변이 새로 달렸다」까지만 말하고 「처리됐다」로 넓히지
 * 않는다 — 답이 달린 것과 해결된 것은 다르고, 상태는 운영자만 움직인다.
 */
export function supportUnreadTitle(count: unknown, base: string): string {
  const badge = supportUnreadBadgeText(count)
  if (!badge) return base
  const n = Math.trunc(count as number)
  return `운영자 답변이 새로 달린 글 ${n}개 — ${base}`
}

/**
 * 상세를 열었을 때 '본 것' 으로 적을 값.
 *
 * ★화면에 실제로 그려진 것만 센다★ 답글 목록이 왔으면 그 중 운영자 것을 센다 —
 * 고객이 눈으로 본 것이 그것이다. 목록이 안 왔으면(실패·구버전) 서버가 따로 세어
 * 준 값을 쓰고, 그것도 없으면 **아무것도 적지 않는다**(null). 못 읽은 것을 읽은
 * 것으로 표시하면 답을 놓친다.
 */
export function staffReplySeenValue(detail: {
  replies?: readonly { is_staff?: boolean }[]
  staff_reply_count?: number
} | null | undefined): number | null {
  if (!detail) return null
  if (Array.isArray(detail.replies)) {
    return detail.replies.reduce((acc, r) => acc + (r && r.is_staff === true ? 1 : 0), 0)
  }
  const v = detail.staff_reply_count
  if (typeof v !== 'number' || !Number.isFinite(v)) return null
  return Math.max(0, Math.trunc(v))
}

/** 읽음 지도에 한 글을 적어 넣는다(순수). 값이 null 이면 지도를 그대로 돌려준다. */
export function withSeen(
  seen: SupportSeenMap | null | undefined,
  postId: number,
  value: number | null,
): SupportSeenMap {
  const base: SupportSeenMap = seen && typeof seen === 'object' ? { ...seen } : {}
  if (value === null || typeof postId !== 'number' || !Number.isFinite(postId)) return base
  base[String(Math.trunc(postId))] = Math.max(0, Math.trunc(value))
  return base
}

/**
 * 지금 목록에 없는 글의 읽음 기록을 버린다(순수).
 *
 * 지우지 않으면 이 PC 를 오래 쓸수록 지도만 커진다. 목록은 최근 것부터 오므로,
 * 아주 오래된 글이 지도에서 빠졌다가 다시 목록에 나타나면 배지가 한 번 더 켜진다 —
 * 그때도 답은 실제로 거기 있다(없는 것을 말하지 않는다).
 */
export function pruneSeen(
  seen: SupportSeenMap | null | undefined,
  ids: readonly number[] | null | undefined,
): SupportSeenMap {
  if (!seen || typeof seen !== 'object') return {}
  if (!Array.isArray(ids)) return { ...seen }
  const keep = new Set(ids.filter((i) => typeof i === 'number' && Number.isFinite(i)).map((i) => String(Math.trunc(i))))
  const out: SupportSeenMap = {}
  for (const [k, v] of Object.entries(seen)) {
    if (keep.has(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = Math.trunc(v)
  }
  return out
}

/**
 * 저장된 읽음 지도를 읽되, **「못 읽었다」와 「읽었는데 지킬 것이 없다」를 가른다.**
 *
 * ★왜 갈라야 하나★ 그리는 쪽에는 둘 다 빈 지도로 족하다(배지가 한 번 더 켜질 뿐이다).
 * 그런데 **그 위에 쓰는 쪽**은 다르다 — 못 읽은 회에 빈 지도를 그대로 저장하면
 * 그 PC 가 여태 쌓은 읽음 표시가 **영영 사라진다**(그 뒤로는 저장소가 멀쩡해져도
 * 돌아오지 않는다). 한 회의 과잉 알림과 영구 소실은 같은 것이 아니다.
 *
 * · `ok:false` — `localStorage` 가 **던졌다**(사생활 모드·용량·저장소 손상). 담긴 것이
 *   무엇인지 모르므로 **그 위에 쓰면 안 된다.**
 * · `ok:true` + 빈 지도 — 담긴 것이 없거나(첫 실행) 담긴 값이 **깨졌다**. 지킬 옛 표식이
 *   애초에 없으므로 그 위에 써도 잃는 것이 없다.
 */
export function readSupportSeenResult(): { ok: boolean; map: SupportSeenMap } {
  let raw: string | null
  try {
    raw = localStorage.getItem(SUPPORT_SEEN_KEY)
  } catch {
    return { ok: false, map: {} }
  }
  if (!raw) return { ok: true, map: {} }
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: true, map: {} }
    const out: SupportSeenMap = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.trunc(v)
    }
    return { ok: true, map: out }
  } catch {
    // 담긴 값이 깨졌다 — 지킬 옛 표식이 없다.
    return { ok: true, map: {} }
  }
}

/** 저장된 읽음 지도. 못 읽으면 빈 지도(위 주석의 '더 말하는 쪽'). */
export function readSupportSeen(): SupportSeenMap {
  return readSupportSeenResult().map
}

/** 읽음 지도 저장. 실패해도 화면을 막지 않는다(배지가 한 번 더 켜질 뿐이다). */
export function writeSupportSeen(map: SupportSeenMap): void {
  try {
    localStorage.setItem(SUPPORT_SEEN_KEY, JSON.stringify(map))
  } catch {
    /* 저장 못 해도 배지만 한 번 더 켜진다 — 답을 놓치지는 않는다 */
  }
}

/** 배지가 바뀌었을 수 있음을 알리는 신호. 게시판과 도구줄이 다른 나무에 있어서 필요하다. */
export const SUPPORT_SEEN_CHANGED_EVENT = 'alpha:support-seen-changed'

/**
 * 상세를 읽었다고 적는다. 값이 null 이면 아무것도 하지 않는다.
 *
 * ★못 읽은 회에는 «아예 쓰지 않는다»★ 지금 쥔 것은 빈 지도가 아니라 **모르는 지도**라,
 * 그 위에 쓰면 여태 읽어 둔 글이 전부 「새 답변」으로 되살아난다(그리고 돌아오지 않는다).
 * 안 쓰면 잃는 것은 **방금 연 글 하나**의 읽음뿐이다 — 적게 잃는 쪽을 고른다.
 */
export function markSupportPostSeen(postId: number, value: number | null): void {
  if (value === null) return
  const cur = readSupportSeenResult()
  if (!cur.ok) return
  const next = withSeen(cur.map, postId, value)
  writeSupportSeen(next)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SUPPORT_SEEN_CHANGED_EVENT))
  }
}
