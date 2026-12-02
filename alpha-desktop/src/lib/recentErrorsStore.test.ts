/**
 * recentErrorsStore — 담아 둔 오류를 **앱을 껐다 켜도** 다시 꺼낼 수 있는가.
 * 조각 ⓑ-2‴. 여기서 못박는 것은 「살아남는가」와 「거짓말을 안 하는가」 둘이다.
 */
import { describe, it, expect } from 'vitest'
import {
  parseStoredErrors,
  serializeStoredErrors,
  createLocalRecentErrorStore,
  RECENT_ERRORS_MAX_AGE_MS,
  RECENT_ERROR_TEXT_MAX,
  RECENT_ERRORS_STORAGE_KEY,
  type StorageLike,
} from './recentErrorsStore'
import { createRecentErrorLog, type RecentError } from './recentErrors'

const NOW = Date.parse('2026-09-10T12:00:00.000Z')

function fakeStorage(): StorageLike & { box: Record<string, string> } {
  const box: Record<string, string> = {}
  return {
    box,
    getItem: (k) => (k in box ? box[k] : null),
    setItem: (k, v) => { box[k] = v },
    removeItem: (k) => { delete box[k] },
  }
}

const one = (over: Partial<RecentError> = {}): RecentError => ({
  key: 'k1', text: '서버에 연결하지 못했습니다', firstAtMs: NOW - 1000, lastAtMs: NOW, count: 1, ...over,
})

describe('parseStoredErrors — 못 읽으면 지어내지 않는다', () => {
  it('빈 값·깨진 JSON·모양이 다른 것은 전부 빈 목록', () => {
    expect(parseStoredErrors(null, NOW)).toEqual([])
    expect(parseStoredErrors('', NOW)).toEqual([])
    expect(parseStoredErrors('{{{', NOW)).toEqual([])
    expect(parseStoredErrors('[]', NOW)).toEqual([])              // 옛 모양(맨 배열)은 안 읽는다
    expect(parseStoredErrors('{"v":1}', NOW)).toEqual([])
    expect(parseStoredErrors('{"v":1,"items":"x"}', NOW)).toEqual([])
  })

  it('열쇠·문장·마지막 시각이 없는 줄은 버린다 — 반쯤 읽어 있는 척하지 않는다', () => {
    const raw = JSON.stringify({ v: 1, items: [
      { key: '', text: 'a', lastAtMs: NOW },
      { key: 'b', text: '', lastAtMs: NOW },
      { key: 'c', text: 'c', lastAtMs: 'nope' },
      { key: 'd', text: 'd', lastAtMs: NOW },
    ] })
    expect(parseStoredErrors(raw, NOW).map((i) => i.key)).toEqual(['d'])
  })

  it('보관기간(7일)이 지난 줄은 버리고, 안 지난 줄은 남긴다', () => {
    const raw = serializeStoredErrors([
      one({ key: 'old', lastAtMs: NOW - RECENT_ERRORS_MAX_AGE_MS - 1 }),
      one({ key: 'edge', lastAtMs: NOW - RECENT_ERRORS_MAX_AGE_MS }),
      one({ key: 'fresh', lastAtMs: NOW - 60_000 }),
    ])
    expect(parseStoredErrors(raw, NOW).map((i) => i.key)).toEqual(['edge', 'fresh'])
  })

  it('시계가 바뀐 PC 의 «미래» 줄은 버리지 않는다 — 실제로 일어난 일이다', () => {
    const raw = serializeStoredErrors([one({ key: 'future', lastAtMs: NOW + 86_400_000 })])
    expect(parseStoredErrors(raw, NOW).map((i) => i.key)).toEqual(['future'])
  })

  it('횟수를 모르면 1번으로 본다(0건으로 깎지 않는다)', () => {
    const raw = JSON.stringify({ v: 1, items: [{ key: 'k', text: 't', lastAtMs: NOW, count: 0 }] })
    expect(parseStoredErrors(raw, NOW)[0].count).toBe(1)
  })

  it('처음 시각이 마지막보다 뒤면 마지막에 맞춘다 — 「처음」이 나중에 찍히면 안 된다', () => {
    const raw = JSON.stringify({ v: 1, items: [{ key: 'k', text: 't', firstAtMs: NOW + 5, lastAtMs: NOW }] })
    expect(parseStoredErrors(raw, NOW)[0].firstAtMs).toBe(NOW)
  })

  it('문장이 너무 길면 잘라 담는다(저장소가 무한히 커지지 않게)', () => {
    const raw = serializeStoredErrors([one({ text: 'ㄱ'.repeat(RECENT_ERROR_TEXT_MAX + 50) })])
    expect(parseStoredErrors(raw, NOW)[0].text.length).toBe(RECENT_ERROR_TEXT_MAX)
  })

  it('같은 열쇠가 두 번 적혀 있으면 나중 것만 남긴다', () => {
    const raw = JSON.stringify({ v: 1, items: [
      { key: 'k', text: '옛것', lastAtMs: NOW - 10, count: 1 },
      { key: 'k', text: '새것', lastAtMs: NOW, count: 4 },
    ] })
    const got = parseStoredErrors(raw, NOW)
    expect(got).toHaveLength(1)
    expect(got[0].text).toBe('새것')
    expect(got[0].count).toBe(4)
  })
})

describe('createLocalRecentErrorStore — 저장소가 없거나 던져도 앱을 안 멈춘다', () => {
  it('저장소가 없으면 빈 목록이고, 담아도 아무 일 안 난다', () => {
    const store = createLocalRecentErrorStore(null)
    expect(store.load(NOW)).toEqual([])
    expect(() => store.save([one()])).not.toThrow()
  })

  it('저장이 막히거나 용량을 넘겨 던져도 삼킨다', () => {
    const s: StorageLike = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('quota') },
      removeItem: () => { throw new Error('blocked') },
    }
    const store = createLocalRecentErrorStore(s)
    expect(store.load(NOW)).toEqual([])
    expect(() => store.save([one()])).not.toThrow()
  })

  it('빈 목록을 담으면 저장소에서 지운다(빈 껍데기를 남기지 않는다)', () => {
    const s = fakeStorage()
    const store = createLocalRecentErrorStore(s)
    store.save([one()])
    expect(s.box[RECENT_ERRORS_STORAGE_KEY]).toBeTruthy()
    store.save([])
    expect(RECENT_ERRORS_STORAGE_KEY in s.box).toBe(false)
  })
})

describe('앱을 껐다 켜도 남는다 — 이 조각이 고치려던 것', () => {
  it('한 실행에서 담은 오류를 다음 실행이 그대로 꺼낸다', () => {
    const s = fakeStorage()
    const mk = () => createRecentErrorLog(20, { store: createLocalRecentErrorStore(s), now: () => NOW })

    const first = mk()
    first.record('k1', '서버에 연결하지 못했습니다', NOW - 1000)
    first.record('k1', '서버에 연결하지 못했습니다', NOW - 500)
    first.record('k2', '주문이 거부됐습니다', NOW)

    // [앱 새로고침] = 새 실행
    const got = mk().list()
    expect(got.map((i) => i.key)).toEqual(['k2', 'k1'])
    expect(got[1].count).toBe(2)          // 「몇 번 일어났는가」도 같이 살아남는다
    expect(got[1].firstAtMs).toBe(NOW - 1000)
  })

  it('7일이 지난 것은 다음 실행에서 안 나온다', () => {
    const s = fakeStorage()
    const store = createLocalRecentErrorStore(s)
    createRecentErrorLog(20, { store, now: () => NOW })
      .record('k1', '오래된 오류', NOW - RECENT_ERRORS_MAX_AGE_MS - 1)

    expect(createRecentErrorLog(20, { store, now: () => NOW }).list()).toEqual([])
  })

  it('지우면 저장소에서도 지워져 다음 실행에 안 되살아난다', () => {
    const s = fakeStorage()
    const store = createLocalRecentErrorStore(s)
    const a = createRecentErrorLog(20, { store, now: () => NOW })
    a.record('k1', '오류', NOW)
    a.clear()
    expect(a.list()).toEqual([])
    expect(createRecentErrorLog(20, { store, now: () => NOW }).list()).toEqual([])
  })

  it('한도를 넘으면 오래된 것부터 버린 채로 담긴다', () => {
    const s = fakeStorage()
    const store = createLocalRecentErrorStore(s)
    const a = createRecentErrorLog(2, { store, now: () => NOW })
    a.record('k1', '1', NOW - 30)
    a.record('k2', '2', NOW - 20)
    a.record('k3', '3', NOW - 10)
    expect(createRecentErrorLog(2, { store, now: () => NOW }).list().map((i) => i.key)).toEqual(['k3', 'k2'])
  })

  // ── 조각 ⓐ-1ᵃ¹′ᵃ — 이미 갈린 채로 담겨 있던 7일치도 읽어 올 때 한 줄로 모인다
  it('이미 갈린 채 담겨 있던 줄은 다음 실행에서 한 줄로 모이고, 저장소에도 한 줄로 남는다', () => {
    const s = fakeStorage()
    const store = createLocalRecentErrorStore(s)
    // 이 조각 이전에 담긴 모습 그대로: 같은 문장인데 열쇠가 갈려 두 줄이다.
    const stored: RecentError[] = [
      { key: 'crash:TypeError: Failed to fetch', text: '서버에 연결하지 못했습니다', firstAtMs: NOW - 2_000, lastAtMs: NOW - 2_000, count: 1 },
      { key: 'crash:Error: Network request failed', text: '서버에 연결하지 못했습니다', firstAtMs: NOW - 1_000, lastAtMs: NOW - 1_000, count: 3 },
    ]
    store.save(stored)

    const next = createRecentErrorLog(20, { store, now: () => NOW })
    const got = next.list()
    expect(got).toHaveLength(1)
    expect(got[0].count).toBe(4)                 // 1 + 3 — 지어내지 않고 담긴 값만 더한다
    expect(got[0].firstAtMs).toBe(NOW - 2_000)
    expect(got[0].lastAtMs).toBe(NOW - 1_000)

    // 다음 담기에서 저장소도 한 줄이 된다 — 갈린 줄이 계속 칸을 먹지 않는다.
    next.record('k-other', '다른 오류', NOW)
    expect(createRecentErrorLog(20, { store, now: () => NOW }).list().map((i) => i.text))
      .toEqual(['다른 오류', '서버에 연결하지 못했습니다'])
  })

  it('껐다 켠 뒤 같은 오류가 또 나면 줄이 둘로 갈리지 않고 이어 세어진다', () => {
    const s = fakeStorage()
    const store = createLocalRecentErrorStore(s)
    createRecentErrorLog(20, { store, now: () => NOW }).record('k1', '서버에 연결하지 못했습니다', NOW - 10_000)

    const next = createRecentErrorLog(20, { store, now: () => NOW })
    next.record('k1', '서버에 연결하지 못했습니다', NOW)
    const got = next.list()
    expect(got).toHaveLength(1)
    expect(got[0].count).toBe(2)              // 어제 1번 + 오늘 1번
    expect(got[0].firstAtMs).toBe(NOW - 10_000)  // 「처음」은 껐다 켠 저쪽에 있다
    expect(got[0].lastAtMs).toBe(NOW)
  })

  it('저장소를 안 주면 예전 그대로 — 이 실행에서만 산다', () => {
    const a = createRecentErrorLog(20)
    a.record('k1', '오류', NOW)
    expect(createRecentErrorLog(20).list()).toEqual([])
  })

  it('불러오다 터져도 앱은 그냥 빈 채로 산다', () => {
    const broken = { load: () => { throw new Error('down') }, save: () => {} }
    const a = createRecentErrorLog(20, { store: broken, now: () => NOW })
    expect(() => a.record('k1', '오류', NOW)).not.toThrow()
    expect(a.list().map((i) => i.key)).toEqual(['k1'])
  })

  it('담다가 터져도 이번 실행의 기록은 메모리에 그대로 있다', () => {
    const broken = { load: () => [], save: () => { throw new Error('quota') } }
    const a = createRecentErrorLog(20, { store: broken, now: () => NOW })
    expect(() => a.record('k1', '오류', NOW)).not.toThrow()
    expect(a.list().map((i) => i.key)).toEqual(['k1'])
  })
})
