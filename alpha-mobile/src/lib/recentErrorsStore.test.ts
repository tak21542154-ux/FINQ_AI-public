// recentErrorsStore — 담아 둔 오류를 **앱을 껐다 켜도** 다시 읽어 오는가 (조각 ⓑ-1‴)
//
// 여기서 못박는 것은 두 가지다.
// ⑴ 못 읽으면 **지어내지 않는다** — 깨진 값·모양이 다른 값은 빈 목록이다.
// ⑵ 기록 때문에 **앱이 멈추지 않는다** — 저장소가 없거나 던져도 조용히 산다.

import { describe, expect, it, vi } from 'vitest';

import type { RecentError } from './recentErrors';
import {
  RECENT_ERRORS_MAX_AGE_MS,
  RECENT_ERROR_TEXT_MAX,
  createAsyncRecentErrorStore,
  parseStoredErrors,
  serializeStoredErrors,
  type AsyncStorageLike,
} from './recentErrorsStore';

const NOW = 1_800_000_000_000;

function err(over: Partial<RecentError> = {}): RecentError {
  return { key: 'k', text: '연결이 끊겼습니다', firstAtMs: NOW, lastAtMs: NOW, count: 1, ...over };
}

/** 메모리 위의 가짜 AsyncStorage. 실제 것과 같은 비동기 모양이다. */
function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    storage: {
      getItem: async (k: string) => map.get(k) ?? null,
      setItem: async (k: string, v: string) => void map.set(k, v),
      removeItem: async (k: string) => void map.delete(k),
    } satisfies AsyncStorageLike,
  };
}

describe('parseStoredErrors — 못 읽으면 빈 목록이다(§178)', () => {
  it('담은 것을 그대로 다시 읽는다', () => {
    const items = [err({ key: 'a' }), err({ key: 'b', count: 3 })];
    expect(parseStoredErrors(serializeStoredErrors(items), NOW)).toEqual(items);
  });

  it('깨진 글자·모양이 다른 값은 빈 목록이다 — 반쯤 읽어 있는 척하지 않는다', () => {
    expect(parseStoredErrors('{{{', NOW)).toEqual([]);
    expect(parseStoredErrors('null', NOW)).toEqual([]);
    expect(parseStoredErrors('{"items":"셋"}', NOW)).toEqual([]);
    expect(parseStoredErrors(null, NOW)).toEqual([]);
    expect(parseStoredErrors('', NOW)).toEqual([]);
  });

  it('열쇠·문장·마지막 시각이 없는 줄만 버리고 나머지는 살린다', () => {
    const raw = JSON.stringify({
      v: 1,
      items: [
        { key: '', text: 'ㄱ', lastAtMs: NOW },
        { key: 'a', text: '', lastAtMs: NOW },
        { key: 'b', text: 'ㄴ' },
        { key: 'c', text: 'ㄷ', lastAtMs: NOW },
      ],
    });
    expect(parseStoredErrors(raw, NOW).map((i) => i.key)).toEqual(['c']);
  });

  it('7일이 지난 줄은 버린다', () => {
    const old = err({ key: 'old', lastAtMs: NOW - RECENT_ERRORS_MAX_AGE_MS - 1 });
    const fresh = err({ key: 'fresh', lastAtMs: NOW - 1000 });
    const got = parseStoredErrors(serializeStoredErrors([old, fresh]), NOW);
    expect(got.map((i) => i.key)).toEqual(['fresh']);
  });

  it('폰 시계를 바꿔 「미래」가 된 줄은 버리지 않는다 — 일어난 것은 일어났다', () => {
    const future = err({ key: 'f', firstAtMs: NOW + 60_000, lastAtMs: NOW + 60_000 });
    expect(parseStoredErrors(serializeStoredErrors([future]), NOW).map((i) => i.key)).toEqual(['f']);
  });

  it('횟수를 모르면 1번으로 본다 — 0으로 깎지 않는다', () => {
    const raw = JSON.stringify({ v: 1, items: [{ key: 'a', text: 'ㄱ', lastAtMs: NOW, count: 0 }] });
    expect(parseStoredErrors(raw, NOW)[0].count).toBe(1);
  });

  it('처음 시각이 마지막보다 늦게 적혀 있으면 마지막에 맞춘다', () => {
    const raw = JSON.stringify({
      v: 1,
      items: [{ key: 'a', text: 'ㄱ', firstAtMs: NOW + 1000, lastAtMs: NOW }],
    });
    expect(parseStoredErrors(raw, NOW)[0].firstAtMs).toBe(NOW);
  });

  it('같은 열쇠가 두 번 적혀 있으면 나중 것만 남는다', () => {
    const raw = JSON.stringify({
      v: 1,
      items: [
        { key: 'a', text: '옛', lastAtMs: NOW - 5000, count: 1 },
        { key: 'a', text: '새', lastAtMs: NOW, count: 4 },
      ],
    });
    const got = parseStoredErrors(raw, NOW);
    expect(got).toHaveLength(1);
    expect(got[0].text).toBe('새');
    expect(got[0].count).toBe(4);
  });

  it('아주 긴 문장은 잘라서 담는다 — 저장소가 무한히 커지지 않게', () => {
    const long = 'ㄱ'.repeat(RECENT_ERROR_TEXT_MAX + 100);
    const got = parseStoredErrors(serializeStoredErrors([err({ text: long })]), NOW);
    expect(got[0].text).toHaveLength(RECENT_ERROR_TEXT_MAX);
  });
});

describe('createAsyncRecentErrorStore — 기록 때문에 앱이 멈추지 않는다', () => {
  it('담고 나서 다시 읽으면 그대로 나온다', async () => {
    const { storage } = fakeStorage();
    const store = createAsyncRecentErrorStore(storage);
    await store.save([err({ key: 'a' })]);
    expect((await store.load(NOW)).map((i) => i.key)).toEqual(['a']);
  });

  it('빈 목록을 담으면 저장소에서 지운다 — 껍데기를 남기지 않는다', async () => {
    const { storage, map } = fakeStorage();
    const store = createAsyncRecentErrorStore(storage);
    await store.save([err()]);
    expect(map.size).toBe(1);
    await store.save([]);
    expect(map.size).toBe(0);
  });

  it('저장소가 없으면 아무 일도 안 하고 빈 목록이다', async () => {
    const store = createAsyncRecentErrorStore(null);
    await expect(store.save([err()])).resolves.toBeUndefined();
    expect(await store.load(NOW)).toEqual([]);
  });

  it('읽다가 던져도 빈 목록으로 돈다 — 앱을 세우지 않는다', async () => {
    const store = createAsyncRecentErrorStore({
      getItem: async () => {
        throw new Error('저장소 차단');
      },
      setItem: async () => {},
      removeItem: async () => {},
    });
    expect(await store.load(NOW)).toEqual([]);
  });

  it('쓰다가 던져도 삼킨다 — 용량 초과로 앱이 멈추면 고치려던 것보다 나쁘다', async () => {
    const store = createAsyncRecentErrorStore({
      getItem: async () => null,
      setItem: async () => {
        throw new Error('용량 초과');
      },
      removeItem: async () => {},
    });
    await expect(store.save([err()])).resolves.toBeUndefined();
  });

  it('연달아 담아도 옛 목록이 최신을 덮지 않는다 — 쓰기를 줄 세운다', async () => {
    const { map } = fakeStorage();
    // 첫 쓰기를 일부러 늦춘다(폰에서 실제로 겹치는 모양).
    let first = true;
    const store = createAsyncRecentErrorStore({
      getItem: async () => null,
      setItem: async (k, v) => {
        if (first) {
          first = false;
          await new Promise((r) => setTimeout(r, 20));
        }
        map.set(k, v);
      },
      removeItem: async (k) => void map.delete(k),
    });
    const slow = store.save([err({ key: 'a' })]);
    const fast = store.save([err({ key: 'a' }), err({ key: 'b' })]);
    await Promise.all([slow, fast]);
    const saved = parseStoredErrors([...map.values()][0], NOW);
    expect(saved.map((i) => i.key)).toEqual(['a', 'b']);
  });

  it('줄 서서 기다리는 사이에 원본 목록이 바뀌어도 담긴 것은 그때 것이다', async () => {
    const { storage } = fakeStorage();
    const store = createAsyncRecentErrorStore(storage);
    const items = [err({ key: 'a' })];
    const p = store.save(items);
    items.push(err({ key: 'b' })); // 부른 뒤에 밀어 넣는다
    await p;
    expect((await store.load(NOW)).map((i) => i.key)).toEqual(['a']);
  });

  it('시계는 읽는 쪽이 받는다 — 보관기간 판정에 `Date.now` 를 몰래 쓰지 않는다', async () => {
    const { storage } = fakeStorage();
    const store = createAsyncRecentErrorStore(storage);
    await store.save([err({ key: 'a', lastAtMs: NOW })]);
    const spy = vi.spyOn(Date, 'now');
    expect((await store.load(NOW + RECENT_ERRORS_MAX_AGE_MS + 1)).length).toBe(0);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
