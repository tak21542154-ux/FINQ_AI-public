/**
 * themePageState — 테마 순위 목록의 페이지 끝 판정(순수 모듈)
 *
 * 백엔드 `market.py:396 get_themes` 는 네이버 테마 목록을 페이지 단위로 긁어 오고,
 * **범위 밖 페이지·차단·파싱 실패에 전부 빈 배열**을 준다(§178 — 합성하지 않는다).
 * 그런데 화면의 `▶` 에는 상한이 없어서 마지막 페이지를 지나면
 * 「표시할 테마가 없습니다」 한 줄만 남고, 그 문구는 «데이터가 없다» 로 읽힌다 —
 * 고객은 자기가 페이지를 지나쳤다는 것도, 돌아갈 곳이 있다는 것도 모른다.
 *
 * ★빈 배열의 원인을 단정하지 않는다★ 응답만으로는 «마지막 페이지를 지났다» 와
 * «못 불러왔다» 를 가를 수 없다. 둘 다 적고 돌아갈 길을 준다.
 */

/** `▶`(다음 페이지)를 막을지 — 지금 페이지가 빈 채로 왔으면 그 뒤도 빈 페이지다. */
export function themeNextDisabled(count: number): boolean {
  return count === 0
}

export type ThemeEmptyState = {
  /** 빈 상태 제목 */
  title: string
  /** 부가 설명. 없으면 null */
  hint: string | null
  /** 되돌아갈 페이지 번호. 없으면 null(되돌릴 곳이 없다) */
  backTo: number | null
}

/**
 * 목록이 비었을 때 화면에 낼 것.
 * @param page    지금 페이지(1부터)
 * @param count   서버가 준 테마 개수(검색 필터 **전**)
 * @param keyword 테마명 검색어
 */
export function themeEmptyState(page: number, count: number, keyword: string): ThemeEmptyState {
  // 검색어가 있으면 비어 있는 이유는 검색이다 — 페이지 문제로 읽히면 안 된다.
  if (keyword.trim() !== '') {
    return { title: '검색 결과 없음', hint: null, backTo: null }
  }
  if (count === 0 && page > 1) {
    return {
      title: `${page}페이지에는 테마가 없습니다`,
      hint: '마지막 페이지를 지났거나 목록을 불러오지 못했습니다',
      backTo: page - 1,
    }
  }
  return { title: '표시할 테마가 없습니다', hint: null, backTo: null }
}
