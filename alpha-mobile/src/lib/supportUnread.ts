// 고객 게시판(오류신고·건의) — 「답이 왔는가」를 게시판 밖에서 말하는 규칙 (폰, 조각 ⓖ-1)
//
// ★PC 와 같은 규칙 한 벌이다★ `alpha-desktop/src/lib/supportUnread.ts` 를 옮겼다.
// 판정이 두 벌로 갈리면 한쪽만 배지를 켜고 다른 쪽은 안 켜는 일이 생긴다 — 고객은
// 같은 계정으로 PC 와 폰을 오간다. 다른 것은 **읽음을 어디에 적는가** 하나뿐이다:
// PC 는 localStorage, 폰은 AsyncStorage(비동기)다.
//
// ★조각 ⑤ 가 못 하던 일이다★ 조각 ⑤(`supportStaffReplyText`)는 **게시판을 연 사람**
// 에게 「운영자 답변 n」을 보여 준다. 그런데 고객은 답이 왔는지 모르니 게시판을 열
// 이유가 없고, 그래서 답을 받고도 며칠씩 모른 채 지낸다. 답을 기다리는 쪽이 매일
// 게시판을 열어 확인해야 하는 것은 왕복이 아니다.
//
// ★왜 '새로 달린 것' 인가★ 「운영자 답변이 있는 글 수」를 그냥 세면, 이미 다 읽은
// 글까지 영영 배지에 남는다. 그러면 배지가 늘 켜져 있어 아무 뜻도 없어진다. 세야
// 하는 것은 **내가 본 뒤에 늘어난 운영자 답변**이다.
//
// ★서버에는 '읽음' 이 없다★ `support_posts` 에 읽은 시각을 담는 칸이 없고, 칸을
// 더하는 것은 운영 DB 스키마를 건드리는 일이라 이 회차의 범위를 넘는다. 그래서
// 읽음 표시는 이 기기 안에만 둔다. 그 한계는 정직하게 적어 둔다 — **다른 기기에서
// 읽은 것은 이 폰이 모른다**(그쪽에서 읽었어도 여기서는 배지가 남는다). 답을
// 놓치는 쪽보다 한 번 더 말하는 쪽이 낫다.
//
// ★글 번호는 계정마다 갈리지 않는다★ `support_posts.id` 는 표 전체에서 하나뿐이고
// 서버는 남의 글을 404 로 감춘다. 그래서 이 지도를 계정별로 나눌 필요가 없다.
import AsyncStorage from '@react-native-async-storage/async-storage';

/** AsyncStorage 키. 값은 `{ "<글번호>": <그때 본 운영자 답변 수> }`. PC 와 같은 이름이다. */
export const SUPPORT_SEEN_KEY = 'alpha_support_seen';

/** 배지에 숫자로 적는 상한. 넘으면 `99+`. */
export const SUPPORT_BADGE_MAX = 99;

export type SupportSeenMap = Record<string, number>;

/** 이 규칙이 보는 것만 추린 글 모양(백엔드 `SupportPost` 의 부분집합). */
export interface UnreadPostLike {
  id: number;
  /** ★없을 수 있다★ 이 필드가 생기기 전 서버에 붙으면 `undefined` 다. */
  staff_reply_count?: number;
}

/** 운영자 답변 수로 쓸 수 있는 값인가. 숫자가 아니면 **아무 말도 하지 않는다**(§178). */
function staffCountOf(post: UnreadPostLike): number | null {
  const v = post?.staff_reply_count;
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const n = Math.trunc(v);
  return n > 0 ? n : 0;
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
  if (!Array.isArray(posts)) return 0;
  const map = seen && typeof seen === 'object' ? seen : {};
  let n = 0;
  for (const p of posts) {
    if (!p || typeof p.id !== 'number' || !Number.isFinite(p.id)) continue;
    const staff = staffCountOf(p);
    if (staff === null || staff <= 0) continue;
    const before = map[String(Math.trunc(p.id))];
    const seenN = typeof before === 'number' && Number.isFinite(before) ? Math.trunc(before) : 0;
    if (staff > seenN) n += 1;
  }
  return n;
}

/** 배지에 적을 글자. 없으면 null — **0 을 그리지 않는다**(빈 배지는 뜻이 없다). */
export function supportUnreadBadgeText(count: unknown): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count)) return null;
  const n = Math.trunc(count);
  if (n <= 0) return null;
  return n > SUPPORT_BADGE_MAX ? `${SUPPORT_BADGE_MAX}+` : String(n);
}

/**
 * 배지 옆에 적는 한 줄. 배지가 없으면 null — **아무 줄도 그리지 않는다.**
 *
 * ★넓혀 말하지 않는다★ 「답변이 새로 달렸다」까지만 말하고 「처리됐다」로 넓히지
 * 않는다 — 답이 달린 것과 해결된 것은 다르고, 상태는 운영자만 움직인다.
 */
export function supportUnreadNote(count: unknown): string | null {
  const badge = supportUnreadBadgeText(count);
  if (!badge) return null;
  const n = Math.trunc(count as number);
  return `운영자 답변이 새로 달린 글 ${n}개`;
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
  replies?: readonly { is_staff?: boolean }[];
  staff_reply_count?: number;
} | null | undefined): number | null {
  if (!detail) return null;
  if (Array.isArray(detail.replies)) {
    return detail.replies.reduce((acc, r) => acc + (r && r.is_staff === true ? 1 : 0), 0);
  }
  const v = detail.staff_reply_count;
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.max(0, Math.trunc(v));
}

/** 읽음 지도에 한 글을 적어 넣는다(순수). 값이 null 이면 지도를 그대로 돌려준다. */
export function withSeen(
  seen: SupportSeenMap | null | undefined,
  postId: number,
  value: number | null,
): SupportSeenMap {
  const base: SupportSeenMap = seen && typeof seen === 'object' ? { ...seen } : {};
  if (value === null || typeof postId !== 'number' || !Number.isFinite(postId)) return base;
  base[String(Math.trunc(postId))] = Math.max(0, Math.trunc(value));
  return base;
}

/**
 * 지금 목록에 없는 글의 읽음 기록을 버린다(순수).
 *
 * 지우지 않으면 이 폰을 오래 쓸수록 지도만 커진다. 목록은 최근 것부터 오므로,
 * 아주 오래된 글이 지도에서 빠졌다가 다시 목록에 나타나면 배지가 한 번 더 켜진다 —
 * 그때도 답은 실제로 거기 있다(없는 것을 말하지 않는다).
 */
export function pruneSeen(
  seen: SupportSeenMap | null | undefined,
  ids: readonly number[] | null | undefined,
): SupportSeenMap {
  if (!seen || typeof seen !== 'object') return {};
  if (!Array.isArray(ids)) return { ...seen };
  const keep = new Set(
    ids.filter((i) => typeof i === 'number' && Number.isFinite(i)).map((i) => String(Math.trunc(i))),
  );
  const out: SupportSeenMap = {};
  for (const [k, v] of Object.entries(seen)) {
    if (keep.has(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = Math.trunc(v);
  }
  return out;
}

/**
 * 저장소에서 읽은 결과.
 *
 * ★'못 읽었다' 와 '적어 둔 게 없다' 는 다른 사실이다★
 * (`lib/myCommunityPosts.ts`·`store/watchlist.ts` 와 같은 꼴)
 * `ok:false` 면 `map` 은 **아무 주장도 아니다** — 그 위에 쓰면 지우는 것이 된다.
 */
export interface SupportSeenLoad {
  /** 저장소를 실제로 읽었나. */
  ok: boolean;
  map: SupportSeenMap;
  /** 실패 사유 — 받은 값 그대로. 성공이면 `null`(지어내지 않는다). */
  error: unknown;
}

/**
 * 저장소에 담긴 값에서 읽음 지도를 꺼낸다(순수).
 *
 * ★못 꺼내는 회를 «빈 지도» 로 돌려준다★ 키가 아직 없거나(처음 쓰는 기기), 담긴 값이
 * 깨졌거나(`JSON.parse` 실패), 지도가 아닌 것(배열 따위)이 담긴 회에는 **지킬 옛 읽음**
 * **표시 자체가 없다.** 그런 회에 덮어써도 잃는 것이 없다.
 * ★저장소가 «던진» 회는 여기로 오지 않는다★ 그때는 옛 표시가 있는지조차 모른다.
 */
export function parseStoredSupportSeen(raw: string | null | undefined): SupportSeenMap {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const out: SupportSeenMap = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.trunc(v);
  }
  return out;
}

/**
 * 읽기 성공 여부까지 돌려주는 원본. **저장소에 쓰는 쪽은 이것을 쓴다.**
 *
 * ★지어낸 문제가 아니다(2026-09-22, 조각 `ᵈʳᵛ-h⁴ʰ` 이 남긴 자리)★ 종전에는 읽기 실패도
 * `catch { return {} }` 로 삼켜, 바로 뒤의 `setItem` 이 **이 기기에 담긴 읽음 지도 전체를**
 * 방금 연 글 하나로(또는 빈 지도로) 덮었다. 알림함(`notificationsRead.ts`, 조각 `ᵈʳᵛ-h⁴ᵍ`)·
 * 커뮤니티(`myCommunityPosts.ts`, 조각 `ᵈʳᵛ-h⁴ⁱ`)와 같은 병이다.
 */
export async function loadSupportSeen(): Promise<SupportSeenLoad> {
  try {
    const raw = await AsyncStorage.getItem(SUPPORT_SEEN_KEY);
    return { ok: true, map: parseStoredSupportSeen(raw), error: null };
  } catch (e) {
    return { ok: false, map: {}, error: e };
  }
}

/**
 * 종전 그대로의 시그니처 — **세는 쪽**이 쓴다. 동작도 종전과 같다(못 읽으면 빈 지도 =
 * 위 주석의 '더 말하는 쪽'. 배지가 한 번 더 켜질 뿐 답을 감추지 않는다).
 * ★쓰는 쪽은 이것을 쓰면 안 된다★ `loadSupportSeen` 을 써서 `ok` 를 봐야 한다.
 */
export async function readSupportSeen(): Promise<SupportSeenMap> {
  return (await loadSupportSeen()).map;
}

/** 읽음 지도 저장. 실패해도 화면을 막지 않는다(배지가 한 번 더 켜질 뿐이다). */
export async function writeSupportSeen(map: SupportSeenMap): Promise<void> {
  try {
    await AsyncStorage.setItem(SUPPORT_SEEN_KEY, JSON.stringify(map));
  } catch {
    /* 저장 못 해도 배지만 한 번 더 켜진다 — 답을 놓치지는 않는다 */
  }
}

// ── 배지가 바뀌었을 수 있음을 알리는 신호 ──────────────────────────────────────
//
// PC 는 `window.dispatchEvent` 를 쓰지만 RN 에는 window 가 없다. 게시판 화면과
// 배지를 그리는 화면(설정·홈)이 다른 나무에 있어 신호가 필요하다 — 상세를 읽고
// 돌아왔는데 배지가 그대로면 고객은 배지를 믿지 않게 된다.
type SeenListener = () => void;
const seenListeners = new Set<SeenListener>();

/** 배지를 그리는 화면이 듣는다. 돌려주는 함수를 부르면 해제된다. */
export function onSupportSeenChanged(fn: SeenListener): () => void {
  seenListeners.add(fn);
  return () => { seenListeners.delete(fn); };
}

/** 배지를 그리는 화면들에 「다시 세라」고 알린다. */
function notifySeenChanged(): void {
  for (const fn of Array.from(seenListeners)) {
    try { fn(); } catch { /* 한 화면이 실패해도 나머지는 듣는다 */ }
  }
}

/** 상세를 읽었다고 적는다. 값이 null 이면 아무것도 하지 않는다. */
export async function markSupportPostSeen(postId: number, value: number | null): Promise<void> {
  if (value === null) return;
  const cur = await loadSupportSeen();
  // ★읽지 못했으면 쓰지 않는다★ 그 회에 우리가 쥔 것은 빈 지도가 아니라 **모르는 지도**다.
  // 여기서 쓰면 전에 읽어 둔 글들의 읽음 표시가 **방금 연 글 하나로 갈린다** — 그 글들은
  // 배지에 영영 「새 답변」으로 남아, 답을 이미 읽은 고객이 하나씩 다시 열어야 한다.
  // 안 쓰면 잃는 것은 «방금 읽은 글 하나» 의 배지뿐이다 — 적게 잃는 쪽을 고른다.
  if (cur.ok) await writeSupportSeen(withSeen(cur.map, postId, value));
  notifySeenChanged();
}
