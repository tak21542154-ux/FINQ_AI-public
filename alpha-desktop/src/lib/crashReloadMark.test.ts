import { describe, it, expect } from 'vitest'
import {
  CRASH_RELOAD_MARK_KEY,
  CRASH_RELOAD_MARK_MAX_AGE_MS,
  markCrashReload,
  parseCrashReloadMark,
  serializeCrashReloadMark,
  takeCrashReloadMark,
  type StorageLike,
} from './crashReloadMark'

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

describe('crashReloadMark — 「이 오류로 새로고침했다」를 담는다', () => {
  it('담고 집으면 참이다 — 시킨 대로 눌렀는데 또 난 경우', () => {
    const s = fakeStorage()
    expect(markCrashReload(KEY, 1_000, s)).toBe(true)
    expect(takeCrashReloadMark(KEY, 2_000, s)).toBe(true)
  })

  it('한 번 쓰고 버린다 — 두 번째는 거짓이다', () => {
    const s = fakeStorage()
    markCrashReload(KEY, 1_000, s)
    expect(takeCrashReloadMark(KEY, 2_000, s)).toBe(true)
    expect(takeCrashReloadMark(KEY, 3_000, s)).toBe(false)
    expect(s.map.has(CRASH_RELOAD_MARK_KEY)).toBe(false)
  })

  it('열쇠가 다르면 거짓이다 — 새로고침 뒤 난 «다른» 사고다', () => {
    const s = fakeStorage()
    markCrashReload(KEY, 1_000, s)
    expect(takeCrashReloadMark('crash:RangeError: nope', 2_000, s)).toBe(false)
  })

  it('열쇠가 달라도 쪽지는 지운다 — 남겨 두면 나중에 인과를 지어낸다', () => {
    const s = fakeStorage()
    markCrashReload(KEY, 1_000, s)
    takeCrashReloadMark('crash:RangeError: nope', 2_000, s)
    expect(s.map.has(CRASH_RELOAD_MARK_KEY)).toBe(false)
    expect(takeCrashReloadMark(KEY, 3_000, s)).toBe(false)
  })

  it('7일이 지난 쪽지는 버린다 — 그것을 「눌렀는데도」라고 읽지 않는다', () => {
    const s = fakeStorage()
    markCrashReload(KEY, 0, s)
    expect(takeCrashReloadMark(KEY, CRASH_RELOAD_MARK_MAX_AGE_MS + 1, s)).toBe(false)
  })

  it('경계값(딱 7일)은 아직 산다', () => {
    const s = fakeStorage()
    markCrashReload(KEY, 0, s)
    expect(takeCrashReloadMark(KEY, CRASH_RELOAD_MARK_MAX_AGE_MS, s)).toBe(true)
  })

  it('PC 시계가 뒤로 갔어도 방금 누른 쪽지를 버리지 않는다', () => {
    const s = fakeStorage()
    markCrashReload(KEY, 10_000, s)
    expect(takeCrashReloadMark(KEY, 5_000, s)).toBe(true)
  })

  it('쪽지가 없으면 거짓이다 — 안 누른 고객에게 「눌렀는데도」라고 하지 않는다', () => {
    expect(takeCrashReloadMark(KEY, 1_000, fakeStorage())).toBe(false)
  })

  it('저장소가 막히면 없던 일이다 — 화면은 종전 줄만 그린다', () => {
    expect(markCrashReload(KEY, 1_000, null)).toBe(false)
    expect(takeCrashReloadMark(KEY, 1_000, null)).toBe(false)
  })

  it('저장이 터져도(용량 초과) false 만 돌려주고 앱을 안 멈춘다', () => {
    const s = fakeStorage()
    s.setItem = () => { throw new Error('QuotaExceeded') }
    expect(markCrashReload(KEY, 1_000, s)).toBe(false)
  })

  it('읽기가 터져도 false 다', () => {
    const s = fakeStorage()
    s.getItem = () => { throw new Error('blocked') }
    expect(takeCrashReloadMark(KEY, 1_000, s)).toBe(false)
  })

  it('못 지워도 판정은 그대로 한다', () => {
    const s = fakeStorage()
    markCrashReload(KEY, 1_000, s)
    s.removeItem = () => { throw new Error('blocked') }
    expect(takeCrashReloadMark(KEY, 2_000, s)).toBe(true)
  })

  it('열쇠가 비면 담지 않는다 — 무엇의 새로고침인지 모른다', () => {
    const s = fakeStorage()
    expect(markCrashReload('', 1_000, s)).toBe(false)
    expect(s.map.size).toBe(0)
  })
})

describe('parseCrashReloadMark — 못 읽으면 지어내지 않는다', () => {
  it('빈 값·깨진 JSON 은 거짓', () => {
    expect(parseCrashReloadMark(null, KEY, 1)).toBe(false)
    expect(parseCrashReloadMark('', KEY, 1)).toBe(false)
    expect(parseCrashReloadMark('{', KEY, 1)).toBe(false)
    expect(parseCrashReloadMark('"문자열"', KEY, 1)).toBe(false)
  })

  it('모양이 다르면 거짓 — 반쯤 읽어서 있는 것처럼 꾸미지 않는다', () => {
    expect(parseCrashReloadMark(JSON.stringify({ v: 1, atMs: 1 }), KEY, 1)).toBe(false)
    expect(parseCrashReloadMark(JSON.stringify({ v: 1, key: KEY }), KEY, 1)).toBe(false)
    expect(parseCrashReloadMark(JSON.stringify({ v: 1, key: KEY, atMs: 'x' }), KEY, 1)).toBe(false)
    expect(parseCrashReloadMark(JSON.stringify({ v: 1, key: 7, atMs: 1 }), KEY, 1)).toBe(false)
  })

  it('담는 것은 열쇠와 시각뿐이다 — 스택·계좌·종목을 담지 않는다', () => {
    const raw = JSON.parse(serializeCrashReloadMark(KEY, 1_000))
    expect(Object.keys(raw).sort()).toEqual(['atMs', 'key', 'v'])
  })
})
