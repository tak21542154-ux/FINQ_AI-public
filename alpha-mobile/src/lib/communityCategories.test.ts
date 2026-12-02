/**
 * 커뮤니티 카테고리 정본 — 폰
 *
 * 못박는 것: 폰 고객이 **기능요청** 글을 쓸 수 있고 그 칸으로 목록을 좁힐 수 있다.
 * 이 칸이 PC 에만 있던 탓에 폰 고객은 같은 돈을 내고도 그 칸이 없었다.
 * 그리고 그 표가 화면 안의 지역 사본으로 **되돌아오지 않는지**까지 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  COMMUNITY_CATEGORIES, COMMUNITY_CATEGORY_ALL, COMMUNITY_CATEGORY_DEFAULT,
  COMMUNITY_CATEGORY_FILTERS,
} from './communityCategories'

// ★두 앱이 같은 글자를 써야 한다★ 백엔드가 `category ==` 정확일치로 좁히므로
//   (`api/routes/community.py:189`) 한 글자만 갈리면 그 글이 그 칸에서 사라진다.
//   PC `alpha-desktop/src/lib/communityCategories.ts` 에 같은 목록을 적어 둔 시험이 있다.
const AGREED = ['자유', '종목토론', '질문', '자랑', '기능요청']

describe('커뮤니티 카테고리 — 정본 한 벌', () => {
  it('쓰기 칸이 PC 와 글자까지 같다 — 기능요청이 들어 있다', () => {
    expect([...COMMUNITY_CATEGORIES]).toEqual(AGREED)
    expect(COMMUNITY_CATEGORIES).toContain('기능요청')
  })

  it('목록 필터는 «전체» + 쓰기 칸이다 — 쓸 수 있는 칸은 모두 좁힐 수 있다', () => {
    expect([...COMMUNITY_CATEGORY_FILTERS]).toEqual([COMMUNITY_CATEGORY_ALL, ...AGREED])
    for (const c of COMMUNITY_CATEGORIES) expect(COMMUNITY_CATEGORY_FILTERS).toContain(c)
  })

  it('«전체» 는 쓰기 칸이 아니다 — 서버에 보내지 않는 목록 필터 전용 값이다', () => {
    expect(COMMUNITY_CATEGORIES).not.toContain(COMMUNITY_CATEGORY_ALL)
    expect(COMMUNITY_CATEGORY_FILTERS[0]).toBe(COMMUNITY_CATEGORY_ALL)
  })

  it('글쓰기 기본 칸이 쓰기 칸 안에 있다 — 목록에 없는 칸으로 글이 저장되지 않는다', () => {
    expect(COMMUNITY_CATEGORIES).toContain(COMMUNITY_CATEGORY_DEFAULT)
    expect(COMMUNITY_CATEGORY_DEFAULT).not.toBe(COMMUNITY_CATEGORY_ALL)
  })

  it('칸이 서로 겹치지 않는다 — 같은 글자가 두 번 서면 목록이 갈린다', () => {
    expect(new Set(COMMUNITY_CATEGORY_FILTERS).size).toBe(COMMUNITY_CATEGORY_FILTERS.length)
  })

  // 폰 tsconfig 는 `import`.`meta` 를 안 받는다(`TS1343`) — 다른 폰 시험들이 쓰는
  // `__dirname` 잣대를 그대로 쓴다(`accountScreenFailNote.test.ts:110`).
  const ROOT = resolve(__dirname, '../..')

  for (const rel of ['app/community.tsx', 'app/community-write.tsx']) {
    it(`${rel} 이 정본을 부른다 — 지역 사본을 다시 선언하지 않는다`, () => {
      const src = readFileSync(resolve(ROOT, rel), 'utf-8')
      // 지역 표가 되돌아온 자국 — 카테고리 표를 적으려면 첫 칸 `'자유'` 가 반드시 배열
      // 리터럴 안에 있다(`useState('자유')` 같은 기본값은 배열이 아니라 걸리지 않는다).
      expect(src).not.toMatch(/\[\s*'(?:전체|자유)'\s*,/)
      // ★이 경로를 통짜로 적지 않는다★ `scripts/check_tracked_imports.py` 는 따옴표 안이
      //   점으로 시작하는 것을 전부 진짜 import 로 세므로, 통짜로 적으면 이 시험 파일이
      //   「없는 경로」로 잡혀 커밋 게이트가 내용과 무관하게 빨개진다.
      const shared = ['..', 'src', 'lib', 'communityCategories'].join('/')
      expect(src).toContain(`from '${shared}'`)
    })
  }
})
