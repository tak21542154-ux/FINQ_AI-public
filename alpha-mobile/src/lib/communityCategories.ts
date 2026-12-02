/**
 * 커뮤니티 카테고리 정본 한 벌 (폰)
 *
 * ★왜 한 벌인가★ 이 표가 두 앱 네 화면에 **지역 사본 넷**으로 들어앉아 있었고,
 * PC 가 `기능요청` 을 늘렸을 때(`CommunityWriteModal` 머리말의 `#30`) 폰 두 사본은
 * 따라오지 않았다. 그 결과 **폰 고객은 기능요청 글을 쓸 수도, 그 칸으로 목록을 좁힐
 * 수도 없었다** — 같은 돈을 낸 고객인데 폰에서만 칸 하나가 없었다.
 * 이름이 지역이라 `pair-sentences.py` 의 두 갈래(export 비교·쌍둥이) 어느 쪽에도
 * 걸리지 않았다(그 구멍을 메운 것이 `--locals` 다).
 *
 * ★백엔드는 자유 문자열이다★ `api/routes/community.py` 는 `category: str = "자유"` 로
 * 받아 `CommunityPost.category == category` 로 **정확히 일치**만 본다(`:189`).
 * 즉 한 글자만 갈려도 그 글은 그 칸에서 사라진다 — 두 앱이 **같은 글자**를 써야 한다.
 * `전체` 는 서버에 보내지 않는 **목록 필터 전용** 값이라 쓰기 칸에는 없다(`:189`).
 */

/** 글을 쓸 때 고를 수 있는 칸. PC `alpha-desktop/src/lib/communityCategories.ts` 와 같아야 한다. */
export const COMMUNITY_CATEGORIES = ['자유', '종목토론', '질문', '자랑', '기능요청'] as const

/** 목록을 좁히는 칸 — 쓰기 칸 앞에 «전체» 가 붙는다(서버에 안 보내는 값이다). */
export const COMMUNITY_CATEGORY_FILTERS = ['전체', ...COMMUNITY_CATEGORIES] as const

/** 목록 필터의 첫 칸 = 안 좁힌 상태. */
export const COMMUNITY_CATEGORY_ALL = '전체'

/**
 * 글쓰기 화면이 미리 골라 두는 칸.
 *
 * 쓰기 칸의 **첫 칸에서 파생**한다 — 손으로 `'자유'` 를 적어 두면 표를 고칠 때
 * 이 자리가 따라오지 않아 고객이 목록에 없는 칸으로 글을 쓰게 된다
 * (백엔드는 `category` 를 자유 문자열로 받아 그대로 저장한다).
 */
export const COMMUNITY_CATEGORY_DEFAULT: string = COMMUNITY_CATEGORIES[0]
