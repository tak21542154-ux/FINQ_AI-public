/**
 * supportOpenRequest — 「고객 게시판을 열어 달라」 쪽지의 규칙 (조각 ⓐ-2)
 *
 * 화면 없이 못박을 수 있는 자리만 여기서 잰다 — 남겼는가 · 집으면 지워지는가 ·
 * 오래된 것은 무효인가 · 저장소가 막히면 **거짓말을 안 하는가**.
 */
import { describe, it, expect } from 'vitest'
import {
  SUPPORT_OPEN_REQUEST_KEY,
  SUPPORT_OPEN_REQUEST_MAX_AGE_MS,
  parseSupportOpenRequest,
  requestSupportBoard,
  takeSupportBoardRequest,
  takeSupportBoardOpen,
  readSupportOpenRequest,
  serializeSupportOpenRequest,
  supportOpenPostId,
  supportBoardOpenTarget,
  type StorageLike,
} from './supportOpenRequest'

function memStore(init: Record<string, string> = {}) {
  const map = new Map(Object.entries(init))
  const s: StorageLike & { map: Map<string, string> } = {
    map,
    getItem: (k) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k, v) => { map.set(k, v) },
    removeItem: (k) => { map.delete(k) },
  }
  return s
}

const NOW = 1_757_000_000_000

describe('requestSupportBoard', () => {
  it('쪽지를 남기면 true 이고, 곧바로 집으면 열라고 한다', () => {
    const s = memStore()
    expect(requestSupportBoard(NOW, s)).toBe(true)
    expect(s.map.has(SUPPORT_OPEN_REQUEST_KEY)).toBe(true)
    expect(takeSupportBoardRequest(NOW, s)).toBe(true)
  })

  it('저장소가 없으면 false — 열 수 있다고 말하지 않는다(§178)', () => {
    expect(requestSupportBoard(NOW, null)).toBe(false)
  })

  it('저장소가 던지면 false — 삼키되 성공했다고 하지 않는다', () => {
    const s: StorageLike = {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceeded') },
      removeItem: () => {},
    }
    expect(requestSupportBoard(NOW, s)).toBe(false)
  })
})

describe('takeSupportBoardRequest', () => {
  it('쪽지는 **한 번만** 통한다 — 집으면 지워진다', () => {
    const s = memStore()
    requestSupportBoard(NOW, s)
    expect(takeSupportBoardRequest(NOW, s)).toBe(true)
    expect(s.map.has(SUPPORT_OPEN_REQUEST_KEY)).toBe(false)
    // 다음에 앱을 열 때 안 부른 게시판이 또 뜨면 안 된다.
    expect(takeSupportBoardRequest(NOW, s)).toBe(false)
  })

  it('3분이 지난 쪽지는 무효이고, **그래도 지운다**', () => {
    const s = memStore()
    requestSupportBoard(NOW, s)
    const later = NOW + SUPPORT_OPEN_REQUEST_MAX_AGE_MS + 1
    expect(takeSupportBoardRequest(later, s)).toBe(false)
    expect(s.map.has(SUPPORT_OPEN_REQUEST_KEY)).toBe(false)
  })

  it('마감 직전(3분 정각)까지는 유효하다 — 로그인하고 오는 시간', () => {
    const s = memStore()
    requestSupportBoard(NOW, s)
    expect(takeSupportBoardRequest(NOW + SUPPORT_OPEN_REQUEST_MAX_AGE_MS, s)).toBe(true)
  })

  it('쪽지가 없으면 아무것도 안 한다', () => {
    expect(takeSupportBoardRequest(NOW, memStore())).toBe(false)
    expect(takeSupportBoardRequest(NOW, null)).toBe(false)
  })

  it('읽다가 던지는 저장소에서도 앱을 멈추지 않는다', () => {
    const s: StorageLike = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => {},
      removeItem: () => {},
    }
    expect(takeSupportBoardRequest(NOW, s)).toBe(false)
  })
})

describe('parseSupportOpenRequest', () => {
  it('깨진 값은 열라고 하지 않는다(§178 — 반쯤 읽어서 꾸미지 않는다)', () => {
    for (const raw of [null, undefined, '', 'not json', '[]', '{}', '{"atMs":"어제"}', '{"atMs":null}']) {
      expect(parseSupportOpenRequest(raw, NOW)).toBe(false)
    }
  })

  it('PC 시계가 앞서 있어도 방금 누른 쪽지를 버리지 않는다', () => {
    const raw = JSON.stringify({ v: 1, atMs: NOW + 60_000 })
    expect(parseSupportOpenRequest(raw, NOW)).toBe(true)
  })
})

/**
 * 로그인 화면이 쪽지를 **들고 있다가 다시 놓는** 왕복 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ).
 *
 * 화면은 못 그린다(이 저장소에 `@testing-library/react` 가 없다 —
 * `AppErrorBoundary.test.tsx` 와 같은 벽). 그래서 `LoginScreen` 이 하는 두 번의
 * 저장소 호출을 그 순서대로 재현해, **3분 시계가 어디에 걸리는지**를 못박는다.
 */
describe('오류 화면 → 로그인 → 가입 → 매매 화면 왕복', () => {
  it('가입·연동에 12분이 걸려도 게시판이 열린다 — 시계는 마지막 한 걸음에만 흐른다', () => {
    const s = memStore()
    // ① 오류 화면에서 [앱 새로고침 후 고객 게시판 열기]
    expect(requestSupportBoard(NOW, s)).toBe(true)
    // ② 다시 뜬 앱이 로그인 화면 — LoginScreen 이 집어 든다(저장소에서는 지워진다)
    expect(takeSupportBoardRequest(NOW + 2_000, s)).toBe(true)
    expect(s.map.has(SUPPORT_OPEN_REQUEST_KEY)).toBe(false)
    // ③ 로그인 → 가입 → 증권사 연동 → 계좌 설정 … 12분
    const arrived = NOW + 12 * 60_000
    // ④ enterMain() 이 다시 놓는다 → 상단줄이 곧바로 집는다
    expect(requestSupportBoard(arrived, s)).toBe(true)
    expect(takeSupportBoardRequest(arrived + 300, s)).toBe(true)
  })

  it('들고 있지 않으면 그 12분 사이에 죽는다 — 이것이 고치기 전 동작이다', () => {
    const s = memStore()
    requestSupportBoard(NOW, s)
    expect(takeSupportBoardRequest(NOW + 12 * 60_000, s)).toBe(false)
  })

  it('저장소가 막히면 들었다고 하지 않는다 — 안내문도 안 뜬다(§178)', () => {
    expect(takeSupportBoardRequest(NOW, null)).toBe(false)
  })
})


/**
 * ★접수한 그 글로 바로 들어간다 (2026-09-17, 조각 ⓐ-3‴)★
 *
 * 오류 화면은 접수를 마치면 「고객 게시판에 N번 글로 남았습니다」라고 **번호까지
 * 읽어 주고서도**, 바로 아래 버튼은 게시판을 **목록으로** 열었다 — 고객은 방금 들은
 * 번호를 잡고 50건짜리 목록을 눈으로 다시 훑어야 했다. 이제 쪽지가 번호를 실어 나른다.
 */
describe('쪽지가 글 번호를 실어 나른다', () => {
  it('남긴 번호를 그대로 돌려준다', () => {
    const s = memStore()
    expect(requestSupportBoard(NOW, s, { postId: 412 })).toBe(true)
    expect(takeSupportBoardOpen(NOW + 1_000, s)).toEqual({ open: true, postId: 412 })
  })

  it('번호를 안 주면 종전과 같다 — 열긴 열되 목록이다', () => {
    const s = memStore()
    expect(requestSupportBoard(NOW, s)).toBe(true)
    expect(takeSupportBoardOpen(NOW + 1_000, s)).toEqual({ open: true, postId: null })
  })

  it('★번호를 지어내지 않는다(§178)★ 양의 정수가 아니면 칸을 아예 안 적는다', () => {
    for (const bad of [0, -3, 1.5, NaN, Infinity, null, undefined, '', 'abc', {}, []]) {
      expect(supportOpenPostId(bad)).toBeNull()
      expect(serializeSupportOpenRequest(NOW, bad)).not.toContain('postId')
    }
    // 서버가 숫자 글자로 줘도 그것은 번호다.
    expect(supportOpenPostId('7')).toBe(7)
  })

  it('★열 이유가 없으면 번호도 말하지 않는다★ 오래된 쪽지의 번호로 옛 글을 펼치지 않는다', () => {
    const s = memStore()
    requestSupportBoard(NOW, s, { postId: 412 })
    expect(takeSupportBoardOpen(NOW + SUPPORT_OPEN_REQUEST_MAX_AGE_MS + 1, s))
      .toEqual({ open: false, postId: null })
  })

  it('손으로 구긴 값은 번호로 안 본다 — 그래도 열긴 열다', () => {
    const raw = JSON.stringify({ v: 1, atMs: NOW, postId: '쉼지' })
    expect(readSupportOpenRequest(raw, NOW + 10)).toEqual({ open: true, postId: null })
  })

  it('저장소가 막히면 번호도 없다', () => {
    expect(takeSupportBoardOpen(NOW, null)).toEqual({ open: false, postId: null })
  })

  it('「열까 말까」만 묻는 예전 호출부도 그대로 산다', () => {
    const s = memStore()
    requestSupportBoard(NOW, s, { postId: 9 })
    expect(takeSupportBoardRequest(NOW + 1_000, s)).toBe(true)
  })
})

/**
 * 쪽지를 집었을 때 **어디를 펴는가** (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴).
 *
 * 이 쪽지가 서는 회는 언제나 「방금 앱이 멈췄다」다 — 그러니 번호를 모르는 회는
 * 목록이 아니라 **글쓰기**여야 한다(폰 `supportBoardHrefFor` 와 같은 잣대).
 */
describe('supportBoardOpenTarget', () => {
  it('번호를 알면 그 글을 편다', () => {
    expect(supportBoardOpenTarget(412)).toEqual({ view: 'detail', postId: 412 })
  })

  it('글자로 온 번호도 그 글이다 — 서버가 준 id 가 글자일 수 있다', () => {
    expect(supportBoardOpenTarget('7')).toEqual({ view: 'detail', postId: 7 })
  })

  it('번호를 모르면 목록이 아니라 글쓰기다', () => {
    expect(supportBoardOpenTarget(null)).toEqual({ view: 'write' })
    expect(supportBoardOpenTarget(undefined)).toEqual({ view: 'write' })
  })

  it('번호로 쓸 수 없는 값은 지어내지 않고 글쓰기다', () => {
    for (const bad of [0, -3, 1.5, NaN, Infinity, '', '쉼지', {}, []]) {
      expect(supportBoardOpenTarget(bad)).toEqual({ view: 'write' })
    }
  })

  it('`supportOpenPostId` 와 잣대가 갈리지 않는다', () => {
    for (const v of [1, 99, '412', 0, -1, 2.5, null, 'x']) {
      const id = supportOpenPostId(v)
      expect(supportBoardOpenTarget(v)).toEqual(
        id === null ? { view: 'write' } : { view: 'detail', postId: id },
      )
    }
  })

  it('쪽지를 집어 그대로 넘긴 회 — 번호 없이 남긴 쪽지는 글쓰기로 간다', () => {
    const s = memStore()
    requestSupportBoard(NOW, s)
    const req = takeSupportBoardOpen(NOW + 10, s)
    expect(req.open).toBe(true)
    expect(supportBoardOpenTarget(req.postId)).toEqual({ view: 'write' })
  })
})
