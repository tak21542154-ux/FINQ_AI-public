import { describe, it, expect } from 'vitest'
import {
  CRASH_SEEN_MARK_KEY,
  CRASH_SEEN_MARK_MAX_AGE_MS,
  markCrashSeen,
  parseCrashSeenMark,
  rendererSessionId,
  serializeCrashSeenMark,
  takeCrashSeenMark,
  type StorageLike,
} from './crashSeenMark'

function fakeStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  const s: StorageLike & { map: Map<string, string> } = {
    map,
    getItem: (k) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k, v) => { map.set(k, v) },
    removeItem: (k) => { map.delete(k) },
  }
  return s
}

const KEY = 'crash:TypeError: x is not a function'
const S1 = 'session-one'
const S2 = 'session-two'

describe('crashSeenMark — 「이 오류 화면을 봤다」를 담는다', () => {
  it('★핵심★ 다른 판에서 봤으면 참이다 — 창을 닫고 다시 연 고객', () => {
    const s = fakeStorage()
    expect(markCrashSeen(KEY, 1_000, s, S1)).toBe(true)
    expect(takeCrashSeenMark(KEY, 2_000, s, { sessionId: S2 })).toBe(true)
  })

  it('★같은 판이면 거짓이다 — [다시 시도] 는 «앱이 다시 뜬 것»이 아니다', () => {
    const s = fakeStorage()
    markCrashSeen(KEY, 1_000, s, S1)
    expect(takeCrashSeenMark(KEY, 2_000, s, { sessionId: S1 })).toBe(false)
  })

  it('열쇠가 다르면 거짓이다 — 다시 열어 «다른» 오류가 난 것은 다른 사고다', () => {
    const s = fakeStorage()
    markCrashSeen(KEY, 1_000, s, S1)
    expect(takeCrashSeenMark('crash:RangeError: nope', 2_000, s, { sessionId: S2 })).toBe(false)
  })

  it('집으면 지운다 — 한 번 쓰고 버린다(두 번째는 거짓)', () => {
    const s = fakeStorage()
    markCrashSeen(KEY, 1_000, s, S1)
    expect(takeCrashSeenMark(KEY, 2_000, s, { sessionId: S2 })).toBe(true)
    expect(s.map.has(CRASH_SEEN_MARK_KEY)).toBe(false)
    expect(takeCrashSeenMark(KEY, 3_000, s, { sessionId: S2 })).toBe(false)
  })

  it('열쇠가 달라도 지운다 — 남겨 두면 나중에 인과를 지어낸다', () => {
    const s = fakeStorage()
    markCrashSeen(KEY, 1_000, s, S1)
    expect(takeCrashSeenMark('crash:other', 2_000, s, { sessionId: S2 })).toBe(false)
    expect(s.map.has(CRASH_SEEN_MARK_KEY)).toBe(false)
  })

  it('7일이 지난 쪽지는 버린다 — 그보다 오래된 것을 인과로 읽지 않는다', () => {
    const s = fakeStorage()
    markCrashSeen(KEY, 1_000, s, S1)
    const late = 1_000 + CRASH_SEEN_MARK_MAX_AGE_MS + 1
    expect(takeCrashSeenMark(KEY, late, s, { sessionId: S2 })).toBe(false)
  })

  it('경계값(딱 7일)은 살린다', () => {
    const s = fakeStorage()
    markCrashSeen(KEY, 1_000, s, S1)
    expect(takeCrashSeenMark(KEY, 1_000 + CRASH_SEEN_MARK_MAX_AGE_MS, s, { sessionId: S2 })).toBe(true)
  })

  it('미래 시각은 봐 준다 — PC 시계를 바꿨어도 본 것은 본 것이다', () => {
    const s = fakeStorage()
    markCrashSeen(KEY, 10_000, s, S1)
    expect(takeCrashSeenMark(KEY, 5_000, s, { sessionId: S2 })).toBe(true)
  })

  it('저장소가 막혀 못 남기면 false — 안 한 일을 했다고 하지 않는다(§178)', () => {
    const blocked: StorageLike = {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceeded') },
      removeItem: () => {},
    }
    expect(markCrashSeen(KEY, 1_000, blocked, S1)).toBe(false)
    expect(markCrashSeen(KEY, 1_000, null, S1)).toBe(false)
    expect(takeCrashSeenMark(KEY, 1_000, null)).toBe(false)
  })

  it('빈 열쇠는 담지 않는다', () => {
    const s = fakeStorage()
    expect(markCrashSeen('', 1_000, s, S1)).toBe(false)
    expect(s.map.size).toBe(0)
  })

  it('읽다가 터지는 저장소도 조용히 false', () => {
    const angry: StorageLike = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => {},
      removeItem: () => {},
    }
    expect(takeCrashSeenMark(KEY, 1_000, angry)).toBe(false)
  })

  it('지우기가 막혀도 판정은 그대로 한다', () => {
    const s = fakeStorage({ [CRASH_SEEN_MARK_KEY]: serializeCrashSeenMark(KEY, S1, 1_000) })
    const stubborn: StorageLike = {
      getItem: s.getItem,
      setItem: s.setItem,
      removeItem: () => { throw new Error('nope') },
    }
    expect(takeCrashSeenMark(KEY, 2_000, stubborn, { sessionId: S2 })).toBe(true)
  })
})

describe('parseCrashSeenMark — 깨진 값에 속지 않는다', () => {
  it('없는 값·빈 값·JSON 아님 → false', () => {
    expect(parseCrashSeenMark(null, KEY, S2, 1_000)).toBe(false)
    expect(parseCrashSeenMark('', KEY, S2, 1_000)).toBe(false)
    expect(parseCrashSeenMark('{', KEY, S2, 1_000)).toBe(false)
    expect(parseCrashSeenMark('"글자"', KEY, S2, 1_000)).toBe(false)
    expect(parseCrashSeenMark('null', KEY, S2, 1_000)).toBe(false)
  })

  it('★판 id 가 없으면 false★ 같은 판인지 모르는 것을 참으로 세지 않는다(§178)', () => {
    const raw = JSON.stringify({ v: 1, key: KEY, atMs: 1_000 })
    expect(parseCrashSeenMark(raw, KEY, S2, 2_000)).toBe(false)
    const empty = JSON.stringify({ v: 1, key: KEY, sessionId: '', atMs: 1_000 })
    expect(parseCrashSeenMark(empty, KEY, S2, 2_000)).toBe(false)
  })

  it('시각이 숫자가 아니면 false', () => {
    const raw = JSON.stringify({ v: 1, key: KEY, sessionId: S1, atMs: '어제' })
    expect(parseCrashSeenMark(raw, KEY, S2, 2_000)).toBe(false)
  })

  it('빈 열쇠로 묻는 것도 false', () => {
    const raw = serializeCrashSeenMark(KEY, S1, 1_000)
    expect(parseCrashSeenMark(raw, '', S2, 2_000)).toBe(false)
  })
})

describe('rendererSessionId — 한 판 안에서는 한 값이다', () => {
  it('두 번 불러도 같다(모듈이 한 번만 평가된다)', () => {
    const a = rendererSessionId()
    expect(typeof a).toBe('string')
    expect(a.length).toBeGreaterThan(0)
    expect(rendererSessionId()).toBe(a)
  })

  it('기본 판 id 로 담고 기본 판 id 로 집으면 false — 같은 판이다', () => {
    const s = fakeStorage()
    markCrashSeen(KEY, 1_000, s)
    expect(takeCrashSeenMark(KEY, 2_000, s)).toBe(false)
  })
})
