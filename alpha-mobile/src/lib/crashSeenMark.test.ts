import { describe, it, expect } from 'vitest';
import {
  CRASH_SEEN_MARK_KEY,
  CRASH_SEEN_MARK_MAX_AGE_MS,
  appSessionId,
  markCrashSeen,
  parseCrashSeenMark,
  serializeCrashSeenMark,
  takeCrashSeenMark,
  type AsyncStorageLike,
} from './crashSeenMark';

const NOW = 1_780_000_000_000;

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  const s: AsyncStorageLike & { map: Map<string, string> } = {
    map,
    getItem: async (k) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: async (k, v) => {
      map.set(k, v);
    },
    removeItem: async (k) => {
      map.delete(k);
    },
  };
  return s;
}

describe('parseCrashSeenMark', () => {
  it('다른 판에서 같은 열쇠로 남긴 쪽지면 참이다', () => {
    const raw = serializeCrashSeenMark('crash:TypeError: x', 'sess-A', NOW);
    expect(parseCrashSeenMark(raw, 'crash:TypeError: x', 'sess-B', NOW + 1000)).toBe(true);
  });

  it('★같은 판이면 거짓이다 — [다시 시도] 로 두 번 잡힌 회를 «앱이 다시 뜸» 이라 하지 않는다', () => {
    const raw = serializeCrashSeenMark('crash:x', 'sess-A', NOW);
    expect(parseCrashSeenMark(raw, 'crash:x', 'sess-A', NOW + 1000)).toBe(false);
  });

  it('열쇠가 다르면 거짓이다 — 다시 열어 «다른» 오류가 난 것은 다른 사고다', () => {
    const raw = serializeCrashSeenMark('crash:A', 'sess-A', NOW);
    expect(parseCrashSeenMark(raw, 'crash:B', 'sess-B', NOW + 1000)).toBe(false);
  });

  it('7일이 지난 쪽지는 버린다', () => {
    const raw = serializeCrashSeenMark('crash:x', 'sess-A', NOW);
    expect(parseCrashSeenMark(raw, 'crash:x', 'sess-B', NOW + CRASH_SEEN_MARK_MAX_AGE_MS + 1)).toBe(
      false,
    );
    expect(parseCrashSeenMark(raw, 'crash:x', 'sess-B', NOW + CRASH_SEEN_MARK_MAX_AGE_MS)).toBe(true);
  });

  it('미래 시각은 봐 준다 — 폰 시계를 바꿨다고 방금 남긴 쪽지를 버리지 않는다', () => {
    const raw = serializeCrashSeenMark('crash:x', 'sess-A', NOW + 60_000);
    expect(parseCrashSeenMark(raw, 'crash:x', 'sess-B', NOW)).toBe(true);
  });

  it('판 id 를 못 읽으면 거짓이다 — 모르는 것을 참으로 세지 않는다', () => {
    const raw = JSON.stringify({ v: 1, key: 'crash:x', atMs: NOW });
    expect(parseCrashSeenMark(raw, 'crash:x', 'sess-B', NOW + 1)).toBe(false);
  });

  it('깨진 글자·빈 값·빈 열쇠는 거짓이다', () => {
    expect(parseCrashSeenMark('{not json', 'crash:x', 'sess-B', NOW)).toBe(false);
    expect(parseCrashSeenMark(null, 'crash:x', 'sess-B', NOW)).toBe(false);
    expect(parseCrashSeenMark(serializeCrashSeenMark('crash:x', 'sess-A', NOW), '', 'sess-B', NOW)).toBe(
      false,
    );
  });
});

describe('markCrashSeen / takeCrashSeenMark', () => {
  it('남긴 뒤 다른 판에서 집으면 참이고, 집는 즉시 지워진다', async () => {
    const s = fakeStorage();
    expect(await markCrashSeen(s, 'crash:x', NOW, 'sess-A')).toBe(true);
    expect(s.map.get(CRASH_SEEN_MARK_KEY)).toBeTruthy();
    expect(await takeCrashSeenMark(s, 'crash:x', NOW + 1000, { sessionId: 'sess-B' })).toBe(true);
    expect(s.map.has(CRASH_SEEN_MARK_KEY)).toBe(false);
    // 한 번 쓰고 버린다 — 두 번째는 거짓이다.
    expect(await takeCrashSeenMark(s, 'crash:x', NOW + 2000, { sessionId: 'sess-C' })).toBe(false);
  });

  it('열쇠가 달라도 지운다 — 남겨 두면 나중에 인과를 지어낸다', async () => {
    const s = fakeStorage();
    await markCrashSeen(s, 'crash:A', NOW, 'sess-A');
    expect(await takeCrashSeenMark(s, 'crash:B', NOW + 1000, { sessionId: 'sess-B' })).toBe(false);
    expect(s.map.has(CRASH_SEEN_MARK_KEY)).toBe(false);
  });

  it('저장소가 없거나 막혔으면 없던 일이다(조용히 false)', async () => {
    expect(await markCrashSeen(null, 'crash:x', NOW)).toBe(false);
    expect(await takeCrashSeenMark(null, 'crash:x', NOW)).toBe(false);
    const broken: AsyncStorageLike = {
      getItem: async () => {
        throw new Error('blocked');
      },
      setItem: async () => {
        throw new Error('blocked');
      },
      removeItem: async () => {
        throw new Error('blocked');
      },
    };
    expect(await markCrashSeen(broken, 'crash:x', NOW)).toBe(false);
    expect(await takeCrashSeenMark(broken, 'crash:x', NOW)).toBe(false);
  });

  it('빈 열쇠는 안 담는다', async () => {
    const s = fakeStorage();
    expect(await markCrashSeen(s, '', NOW)).toBe(false);
    expect(s.map.has(CRASH_SEEN_MARK_KEY)).toBe(false);
  });

  it('판 id 는 한 판 안에서 늘 같다', () => {
    expect(appSessionId()).toBe(appSessionId());
    expect(appSessionId().length).toBeGreaterThan(4);
  });
});
