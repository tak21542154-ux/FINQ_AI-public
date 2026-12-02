// 커뮤니티 목록 '내 글' 배지 판정 (2026-09-02, 조각 ㉜˟)
//
// 커뮤니티는 익명이라 목록 응답(`CommunityPost`)에 작성자 정보가 없다 — 어느 카드가
// 내 글인지 서버가 알려주지 않는다. 그래서 이 기기에 적어 둔 글 번호
// (`myCommunityPosts.ts`, AsyncStorage)와 대조하는 것이 유일한 방법이다.
//
// ★이건 권한이 아니다★ 삭제 권한은 백엔드가 `p.user_id != user.id` 로 막는다
// (`community.py:333`). 여기 판정은 **배지를 어디에 낼지**만 정한다.
//
// ★`null` 과 `[]` 는 다른 뜻이다★ null = 아직 못 읽었다(AsyncStorage 는 비동기다) ·
// [] = 읽었고 이 기기에서 쓴 글이 없다. 둘 다 배지를 내지 않지만 이유가 다르므로
// 화면이 구분할 수 있게 갈라 둔다 — 못 읽은 것을 '내 글 아님' 으로 단정하지 않는다(§178).

/**
 * 목록 카드에 '내 글' 배지를 낼지.
 * @param myIds 이 기기에 적힌 글 번호. `null` 이면 아직 못 읽은 것이다 → 내지 않는다.
 */
export function showsMyPostBadge(
  myIds: readonly number[] | null | undefined,
  postId: number | null | undefined,
): boolean {
  if (!myIds || myIds.length === 0) return false;
  if (typeof postId !== 'number' || !Number.isFinite(postId)) return false;
  return myIds.includes(postId);
}
