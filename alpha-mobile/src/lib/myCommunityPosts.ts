// 이 기기에서 쓴 커뮤니티 글 번호 (2026-09-02, 조각 ㉜⁹)
//
// 커뮤니티는 익명이라 서버 응답(`_post_dto`, `community.py:58~64`)에 작성자 정보가
// 일부러 없다 — 화면이 '내 글' 인지 알 방법이 응답에는 없다. PC 도 같은 이유로
// 기기에 글 번호를 적어 두고 그것으로만 삭제 버튼을 낸다
// (`alpha-desktop/src/api/backend.ts:2061~2088`, localStorage). 폰은 AsyncStorage 다.
//
// ★이건 권한이 아니다★ 실제 삭제 권한은 백엔드가 `p.user_id != user.id` 로 막는다
// (`community.py:333`). 여기 목록은 **버튼을 어디에 낼지** 정할 뿐이라,
// 다른 기기에서 쓴 글에는 버튼이 안 뜬다(PC 도 같다).
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'community_my_post_ids';

/** 이 기기에 적어 두는 글 번호의 최대 개수(오래된 것부터 밀려난다). */
export const MY_POST_IDS_MAX = 200;

/**
 * 저장소에서 읽은 결과.
 *
 * ★'못 읽었다' 와 '적어 둔 게 없다' 는 다른 사실이다★ (`store/watchlist.ts` 와 같은 꼴)
 * `ok:false` 면 `ids` 는 **아무 주장도 아니다** — 그 위에 쓰면 지우는 것이 된다.
 */
export interface MyCommunityPostIdsLoad {
  /** 저장소를 실제로 읽었나. */
  ok: boolean;
  ids: number[];
  /** 실패 사유 — 받은 값 그대로. 성공이면 `null`(지어내지 않는다). */
  error: unknown;
}

/**
 * 저장소에 담긴 값에서 글 번호를 꺼낸다(순수).
 *
 * ★못 꺼내는 회를 «빈 목록» 으로 돌려준다★ 키가 아직 없거나(처음 쓰는 기기),
 * 담긴 값이 깨졌거나(`JSON.parse` 실패), 배열이 아닌 다른 것이 담긴 회에는
 * **지킬 옛 표식 자체가 없다.** 그런 회에 덮어써도 잃는 것이 없다.
 * ★저장소가 «던진» 회는 여기로 오지 않는다★ 그때는 옛 표식이 있는지조차 모르므로
 * 부르는 쪽이 아예 쓰지 않는다 — 모르는 것을 「없다」로 바꾸지 않는다(§178).
 */
export function parseStoredMyPostIds(raw: string | null | undefined): number[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
}

/**
 * 읽기 성공 여부까지 돌려주는 원본. **저장소에 쓰는 쪽은 이것을 쓴다.**
 *
 * ★지어낸 문제가 아니다(2026-09-22, 조각 `ᵈʳᵛ-h⁴ʰ`)★ 종전에는 읽기 실패도
 * `catch { return [] }` 로 삼켜, 바로 뒤의 `setItem` 이 **담아 둔 글 번호 전체를**
 * **방금 쓴 글 하나로 덮었다.** 알림함에서 고친 것(`notificationsRead.ts`,
 * 조각 `ᵈʳᵛ-h⁴ᵍ`)과 같은 병이다 — 읽지 못한 목록 위에 쓰는 것은 지우는 것과 같다.
 */
export async function readMyCommunityPostIds(): Promise<MyCommunityPostIdsLoad> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return { ok: true, ids: parseStoredMyPostIds(raw), error: null };
  } catch (e) {
    return { ok: false, ids: [], error: e };
  }
}

/**
 * 종전 그대로의 시그니처 — 화면이 '내 글' 표식을 그릴 때 쓴다.
 * 동작도 종전과 같다(못 읽으면 빈 목록 = 버튼이 안 뜬다).
 */
export async function getMyCommunityPostIds(): Promise<number[]> {
  return (await readMyCommunityPostIds()).ids;
}

/**
 * 쓰기 직전에 저장소의 옛 표식과 **합친다**(순수).
 * 이미 담겨 있으면 `null` — 쓸 것이 없다는 뜻이다(쓸데없이 저장소를 건드리지 않는다).
 */
export function mergeMyPostIdForWrite(stored: readonly number[], id: number): number[] | null {
  if (stored.includes(id)) return null;
  return [...stored, id].slice(-MY_POST_IDS_MAX);
}

/** 글을 쓴 직후 그 번호를 적는다. 실패해도 글쓰기를 막지 않는다(삭제 버튼만 못 뜬다). */
export async function rememberMyCommunityPostId(id: number): Promise<void> {
  if (!Number.isFinite(id)) return;
  const cur = await readMyCommunityPostIds();
  // ★읽지 못했으면 쓰지 않는다★ 그 회에 우리가 쥔 것은 빈 목록이 아니라 **모르는**
  // **목록**이다. 여기서 쓰면 전에 쓴 글의 삭제 버튼이 전부 사라진다. 안 쓰면
  // 잃는 것은 «방금 쓴 글 하나» 의 삭제 버튼뿐이다 — 적게 잃는 쪽을 고른다.
  if (!cur.ok) return;
  const next = mergeMyPostIdForWrite(cur.ids, id);
  if (next === null) return;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 기기 저장 실패는 고객에게 알릴 것이 없다 — 글은 이미 서버에 올라갔다.
  }
}

/**
 * 표식을 지운다.
 * ★서버가 삭제를 못 박았을 때만 부른다★(`communityDeleteState.forgetMine`)
 * 확인 못 한 채 지우면 글은 남았는데 삭제 버튼이 다시는 안 뜬다.
 */
export async function forgetMyCommunityPostId(id: number): Promise<void> {
  const cur = await readMyCommunityPostIds();
  // ★읽지 못했으면 쓰지 않는다★ 종전에는 이 갈래에서 `[]` 를 걸러 **빈 목록을 썼다** —
  // 글 하나를 지웠을 뿐인데 이 기기의 표식이 통째로 날아갔다. 안 쓰면 손해는
  // '삭제된 글에 삭제 버튼이 남는' 것뿐이다 — 서버가 404 로 답한다.
  if (!cur.ok) return;
  if (!cur.ids.includes(id)) return;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(cur.ids.filter((n) => n !== id)));
  } catch {
    // 못 지워도 손해는 위와 같다.
  }
}
