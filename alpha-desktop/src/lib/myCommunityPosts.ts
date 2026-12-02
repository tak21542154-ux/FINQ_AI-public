// 이 PC 에서 쓴 커뮤니티 글 번호 — 삭제 버튼을 낼 유일한 근거 (조각 `ᵈʳᵛ-h⁴ᵏ″`)
//
// 커뮤니티는 익명이라 서버 응답(`_post_dto`, `community.py:58~64`)에 작성자 정보가
// 일부러 없다 — 화면이 '내 글' 인지 알 방법이 응답에는 없다. 그래서 이 PC 가
// 적어 둔 번호가 목록의 「내 글」 표식(`CommunityPanel.tsx`)과 상세의 삭제 버튼
// (`CommunityDetailModal.tsx`)을 내는 **유일한 근거**다. 한 번 날아가면 그 글들은
// 이 PC 에서 영영 못 지운다.
//
// ★이건 권한이 아니다★ 실제 삭제 권한은 백엔드가 `p.user_id != user.id` 로 막는다
// (`community.py:333`). 여기 목록은 **버튼을 어디에 낼지** 정할 뿐이라, 다른 기기에서
// 쓴 글에는 버튼이 안 뜬다(폰도 같다 — `alpha-mobile/src/lib/myCommunityPosts.ts`).
//
// ★왜 `api/backend.ts` 에서 뺐나★ 종전에는 읽기 실패를 `catch { return [] }` 로 삼킨
// 값 위에 곧바로 `setItem` 을 해서, 못 읽은 회에 글을 하나 더 쓰면 저장소가
// **[방금 쓴 글] 하나**로 갈렸다. 폰에서 고친 그 병이다(조각 `ᵈʳᵛ-h⁴ⁱ`).
// 가름을 시험으로 못 박으려면 순수 규칙이 따로 있어야 한다.

/** localStorage 키. 값은 `[<글번호>, …]`. */
export const MY_COMMUNITY_POSTS_KEY = 'alpha_community_myposts'

/**
 * 저장소에 담긴 값에서 글 번호를 꺼낸다(순수).
 *
 * ★못 꺼내는 회를 «빈 목록» 으로 돌려준다★ 키가 아직 없거나(처음 쓰는 PC),
 * 담긴 값이 깨졌거나(`JSON.parse` 실패), 배열이 아닌 다른 것이 담긴 회에는
 * **지킬 옛 표식 자체가 없다.** 그런 회에 덮어써도 잃는 것이 없다.
 * ★저장소가 «던진» 회는 여기로 오지 않는다★ 그때는 옛 표식이 있는지조차 모르므로
 * 부르는 쪽이 아예 쓰지 않는다 — 모르는 것을 「없다」로 바꾸지 않는다(§178).
 */
export function parseStoredMyPostIds(raw: string | null | undefined): number[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  return parsed.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
}

/**
 * 저장된 글 번호를 읽되, **「못 읽었다」와 「적어 둔 게 없다」를 가른다.**
 *
 * · `ok:false` — `localStorage` 가 **던졌다**(사생활 모드·용량·저장소 손상). 담긴 것이
 *   무엇인지 모르므로 **그 위에 쓰면 안 된다.**
 * · `ok:true` + 빈 목록 — 담긴 것이 없거나(첫 실행) 담긴 값이 **깨졌다.** 지킬 옛
 *   표식이 애초에 없으므로 그 위에 써도 잃는 것이 없다.
 *
 * 그리는 쪽에는 둘 다 빈 목록으로 족하다(삭제 버튼이 그 회에 안 뜰 뿐이다).
 * 가르는 것은 **그 위에 쓰는 쪽**을 위해서다.
 */
export function readMyCommunityPostIdsResult(): { ok: boolean; ids: number[] } {
  let raw: string | null
  try {
    raw = localStorage.getItem(MY_COMMUNITY_POSTS_KEY)
  } catch {
    return { ok: false, ids: [] }
  }
  return { ok: true, ids: parseStoredMyPostIds(raw) }
}

/**
 * 쓰기 직전에 저장소의 옛 표식과 **합친다**(순수).
 * 이미 담겨 있으면 `null` — 쓸 것이 없다는 뜻이다(쓸데없이 저장소를 건드리지 않는다).
 */
export function mergeMyPostIdForWrite(stored: readonly number[], id: number): number[] | null {
  if (stored.includes(id)) return null
  return [...stored, id]
}

/**
 * 표식에서 하나를 뺀다(순수).
 * 담겨 있지 않으면 `null` — 뺄 것이 없다(빈 목록을 쓰지 않는다).
 */
export function removeMyPostIdForWrite(stored: readonly number[], id: number): number[] | null {
  if (!stored.includes(id)) return null
  return stored.filter((n) => n !== id)
}
