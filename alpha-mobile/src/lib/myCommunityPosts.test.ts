import { describe, it, expect, beforeEach, vi } from 'vitest';

// AsyncStorage 한 개만 밖에서 받는다 — 갈아 끼우면 이 모듈은 순수 로직이다
// (`store/watchlist.test.ts` 와 같은 꼴).
const store = {
  value: null as string | null,
  readErr: null as Error | null,
  writeErr: null as Error | null,
};
const setItem = vi.fn(async (_k: string, v: string) => {
  if (store.writeErr) throw store.writeErr;
  store.value = v;
});
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => {
      if (store.readErr) throw store.readErr;
      return store.value;
    }),
    setItem: (k: string, v: string) => setItem(k, v),
  },
}));

import {
  MY_POST_IDS_MAX,
  forgetMyCommunityPostId,
  getMyCommunityPostIds,
  mergeMyPostIdForWrite,
  parseStoredMyPostIds,
  readMyCommunityPostIds,
  rememberMyCommunityPostId,
} from './myCommunityPosts';

beforeEach(() => {
  store.value = null;
  store.readErr = null;
  store.writeErr = null;
  setItem.mockClear();
});

describe('parseStoredMyPostIds — 담긴 값이 없거나 깨진 회는 지킬 것이 없다', () => {
  it('키가 없으면 빈 목록', () => {
    expect(parseStoredMyPostIds(null)).toEqual([]);
    expect(parseStoredMyPostIds('')).toEqual([]);
  });

  it('JSON 이 깨졌으면 빈 목록(던지지 않는다)', () => {
    expect(parseStoredMyPostIds('{')).toEqual([]);
  });

  it('배열이 아니면 빈 목록', () => {
    expect(parseStoredMyPostIds('{"a":1}')).toEqual([]);
  });

  it('숫자가 아닌 원소는 버린다', () => {
    expect(parseStoredMyPostIds('[1,"2",null,3]')).toEqual([1, 3]);
  });
});

describe('readMyCommunityPostIds — «못 읽었다» 와 «적어 둔 게 없다» 를 가른다', () => {
  it('키가 없으면 ok:true 빈 목록', async () => {
    expect(await readMyCommunityPostIds()).toEqual({ ok: true, ids: [], error: null });
  });

  it('저장소가 던지면 ok:false 이고 사유를 그대로 들고 온다', async () => {
    store.readErr = new Error('SQLite corrupt');
    const res = await readMyCommunityPostIds();
    expect(res.ok).toBe(false);
    expect(res.error).toBe(store.readErr);
  });

  it('담긴 값이 깨진 회는 ok:true 다 — 지킬 옛 표식이 없다', async () => {
    store.value = '{';
    expect(await readMyCommunityPostIds()).toEqual({ ok: true, ids: [], error: null });
  });
});

describe('mergeMyPostIdForWrite — 옛 표식 위에 더한다', () => {
  it('이미 담겨 있으면 null(쓸 것이 없다)', () => {
    expect(mergeMyPostIdForWrite([1, 2], 2)).toBeNull();
  });

  it('없으면 뒤에 붙인다', () => {
    expect(mergeMyPostIdForWrite([1, 2], 3)).toEqual([1, 2, 3]);
  });

  it(`${MY_POST_IDS_MAX}개를 넘으면 오래된 것부터 밀려난다`, () => {
    const stored = Array.from({ length: MY_POST_IDS_MAX }, (_, i) => i + 1);
    const next = mergeMyPostIdForWrite(stored, 9999)!;
    expect(next).toHaveLength(MY_POST_IDS_MAX);
    expect(next[0]).toBe(2);
    expect(next[next.length - 1]).toBe(9999);
  });
});

describe('★읽지 못한 목록 위에 쓰지 않는다★ (조각 ᵈʳᵛ-h⁴ʰ)', () => {
  it('글을 쓴 뒤 읽기가 깨졌으면 저장을 아예 시도하지 않는다 — 옛 표식이 남는다', async () => {
    store.value = JSON.stringify([11, 12, 13]);
    store.readErr = new Error('SQLite corrupt');
    await rememberMyCommunityPostId(77);
    expect(setItem).not.toHaveBeenCalled();
    // 저장소에 담긴 것은 그대로다.
    store.readErr = null;
    expect(await getMyCommunityPostIds()).toEqual([11, 12, 13]);
  });

  it('삭제 뒤 읽기가 깨졌으면 빈 목록을 쓰지 않는다 — 표식이 통째로 날아가지 않는다', async () => {
    store.value = JSON.stringify([11, 12, 13]);
    store.readErr = new Error('SQLite corrupt');
    await forgetMyCommunityPostId(12);
    expect(setItem).not.toHaveBeenCalled();
    store.readErr = null;
    expect(await getMyCommunityPostIds()).toEqual([11, 12, 13]);
  });
});

describe('읽을 수 있는 회는 종전대로 동작한다', () => {
  it('글 번호를 더해 적는다', async () => {
    store.value = JSON.stringify([11]);
    await rememberMyCommunityPostId(12);
    expect(await getMyCommunityPostIds()).toEqual([11, 12]);
  });

  it('이미 담긴 번호는 저장소를 건드리지 않는다', async () => {
    store.value = JSON.stringify([11]);
    await rememberMyCommunityPostId(11);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('처음 쓰는 기기(키 없음)에도 적는다', async () => {
    await rememberMyCommunityPostId(5);
    expect(await getMyCommunityPostIds()).toEqual([5]);
  });

  it('담긴 값이 깨진 기기는 새로 적는다(지킬 것이 없다)', async () => {
    store.value = '{';
    await rememberMyCommunityPostId(5);
    expect(await getMyCommunityPostIds()).toEqual([5]);
  });

  it('지운 번호만 빠진다', async () => {
    store.value = JSON.stringify([11, 12, 13]);
    await forgetMyCommunityPostId(12);
    expect(await getMyCommunityPostIds()).toEqual([11, 13]);
  });

  it('담기지 않은 번호를 지우라 하면 저장소를 건드리지 않는다', async () => {
    store.value = JSON.stringify([11]);
    await forgetMyCommunityPostId(99);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('쓰기가 던져도 글쓰기를 막지 않는다(던지지 않는다)', async () => {
    store.writeErr = new Error('disk full');
    await expect(rememberMyCommunityPostId(5)).resolves.toBeUndefined();
    await expect(forgetMyCommunityPostId(5)).resolves.toBeUndefined();
  });

  it('숫자가 아닌 id 는 적지 않는다', async () => {
    await rememberMyCommunityPostId(Number.NaN);
    expect(setItem).not.toHaveBeenCalled();
  });
});
