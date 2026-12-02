import { describe, it, expect, beforeEach, vi } from 'vitest';

// AsyncStorage 한 개만 밖에서 받는다 — 갈아 끼우면 store 는 순수 로직이다.
const store = { value: null as string | null, readErr: null as Error | null, writeErr: null as Error | null };
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => {
      if (store.readErr) throw store.readErr;
      return store.value;
    }),
    setItem: vi.fn(async (_k: string, v: string) => {
      if (store.writeErr) throw store.writeErr;
      store.value = v;
    }),
  },
}));

import {
  loadWatchlistResult,
  toggleWatchlistResult,
  toggleWatchlist,
  isInWatchlistResult,
} from './watchlist';

const stockA = { code: '005930', name: '삼성전자' } as any;
const stockB = { code: '000660', name: 'SK하이닉스' } as any;

beforeEach(() => {
  store.value = null;
  store.readErr = null;
  store.writeErr = null;
});

describe('읽기가 깨졌을 때 — ★고객 목록을 덮지 않는다★ (조각 ㊳⁗)', () => {
  it('저장소가 던지면 저장을 아예 시도하지 않는다', async () => {
    store.value = JSON.stringify([stockA, stockB]); // 실제로는 멀쩡히 담겨 있다
    store.readErr = new Error('database disk image is malformed');

    const res = await toggleWatchlistResult(stockA);

    expect(res.ok).toBe(false);
    expect(res.failedAt).toBe('load');
    expect(res.starred).toBeNull(); // '안 담김' 이라 말하지 않는다
    // 원래 담겨 있던 두 종목이 그대로다 — 종전 코드는 여기서 [stockA] 로 덮었다.
    store.readErr = null;
    expect((await loadWatchlistResult()).items).toHaveLength(2);
  });

  it('종전 시그니처(toggleWatchlist)도 더 이상 덮지 않는다', async () => {
    store.value = JSON.stringify([stockA, stockB]);
    store.readErr = new Error('read fail');

    await toggleWatchlist(stockB);

    store.readErr = null;
    expect((await loadWatchlistResult()).items.map((s: any) => s.code)).toEqual(['005930', '000660']);
  });

  it('깨진 JSON 도 같은 갈래다 — 지우지 않는다', async () => {
    store.value = '{not json';
    const res = await toggleWatchlistResult(stockA);
    expect(res.failedAt).toBe('load');
    expect(store.value).toBe('{not json'); // 한 글자도 안 썼다
  });

  it('isInWatchlistResult 는 못 읽었으면 null 이다', async () => {
    store.readErr = new Error('boom');
    expect((await isInWatchlistResult('005930')).starred).toBeNull();
  });
});

describe('저장이 깨졌을 때 — 바뀐 척하지 않는다', () => {
  it('setItem 이 던지면 담긴 상태는 종전 그대로라고 말한다', async () => {
    store.value = JSON.stringify([stockA]);
    store.writeErr = new Error('SQLITE_FULL: database or disk is full');

    const res = await toggleWatchlistResult(stockB); // 담으려 했다

    expect(res.ok).toBe(false);
    expect(res.failedAt).toBe('save');
    expect(res.starred).toBe(false); // B 는 여전히 안 담겨 있다
    expect(res.items.map((s: any) => s.code)).toEqual(['005930']);
  });

  it('빼려다 저장이 깨지면 여전히 담겨 있다고 말한다', async () => {
    store.value = JSON.stringify([stockA]);
    store.writeErr = new Error('disk full');

    const res = await toggleWatchlistResult(stockA);

    expect(res.failedAt).toBe('save');
    expect(res.starred).toBe(true);
  });
});

describe('정상 갈래는 종전과 같다', () => {
  it('없으면 담고, 있으면 뺀다', async () => {
    const added = await toggleWatchlistResult(stockA);
    expect(added.ok).toBe(true);
    expect(added.starred).toBe(true);
    expect(added.items.map((s: any) => s.code)).toEqual(['005930']);

    const removed = await toggleWatchlistResult(stockA);
    expect(removed.ok).toBe(true);
    expect(removed.starred).toBe(false);
    expect(removed.items).toEqual([]);
  });

  it('새로 담은 종목이 맨 앞이다', async () => {
    await toggleWatchlistResult(stockA);
    const res = await toggleWatchlistResult(stockB);
    expect(res.items.map((s: any) => s.code)).toEqual(['000660', '005930']);
  });

  it('빈 저장소는 못 읽은 것이 아니다 — 0 이라 말해도 된다', async () => {
    const res = await loadWatchlistResult();
    expect(res.ok).toBe(true);
    expect(res.items).toEqual([]);
  });
});
