import { describe, it, expect, beforeEach, vi } from 'vitest';

// AsyncStorage 한 개만 밖에서 받는다 — 갈아 끼우면 이 모듈은 순수 로직이다.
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
  supportUnreadCount,
  supportUnreadBadgeText,
  supportUnreadNote,
  staffReplySeenValue,
  withSeen,
  pruneSeen,
  parseStoredSupportSeen,
  loadSupportSeen,
  readSupportSeen,
  writeSupportSeen,
  markSupportPostSeen,
  onSupportSeenChanged,
  SUPPORT_SEEN_KEY,
} from './supportUnread';

beforeEach(() => {
  store.value = null;
  store.readErr = null;
  store.writeErr = null;
});

describe('supportUnreadCount — 「내가 본 뒤에 늘어난 운영자 답변」', () => {
  it('아직 안 본 답변이 있는 글만 센다', () => {
    const posts = [
      { id: 1, staff_reply_count: 2 }, // 1 까지 봤다 → 새 것
      { id: 2, staff_reply_count: 1 }, // 1 까지 봤다 → 다 봤다
      { id: 3, staff_reply_count: 1 }, // 본 적 없다 → 새 것
    ];
    expect(supportUnreadCount(posts, { '1': 1, '2': 1 })).toBe(2);
  });

  it('★답변이 없는 글은 세지 않는다★ 0 은 「답이 왔다」가 아니다', () => {
    expect(supportUnreadCount([{ id: 1, staff_reply_count: 0 }], {})).toBe(0);
  });

  it('★필드를 안 주는 서버에서는 아예 세지 않는다(§178)★ 없는 답을 알리지 않는다', () => {
    expect(supportUnreadCount([{ id: 1 }, { id: 2, staff_reply_count: undefined }], {})).toBe(0);
  });

  it('숫자가 아닌 값은 세지 않는다', () => {
    const posts = [{ id: 1, staff_reply_count: NaN as unknown as number }];
    expect(supportUnreadCount(posts, {})).toBe(0);
  });

  it('읽음 지도를 못 읽었으면(빈 지도) 답변 있는 글이 전부 잡힌다 — 더 말하는 쪽', () => {
    expect(supportUnreadCount([{ id: 7, staff_reply_count: 3 }], null)).toBe(1);
  });

  it('목록이 아니면 0 이다(던지지 않는다)', () => {
    expect(supportUnreadCount(null, {})).toBe(0);
    expect(supportUnreadCount(undefined, { '1': 0 })).toBe(0);
  });

  it('본 수보다 줄어들어도 새 것으로 세지 않는다(운영자가 답을 지운 경우)', () => {
    expect(supportUnreadCount([{ id: 1, staff_reply_count: 1 }], { '1': 3 })).toBe(0);
  });
});

describe('supportUnreadBadgeText / supportUnreadNote — 0 은 그리지 않는다', () => {
  it('0·음수·숫자 아님은 null 이다', () => {
    expect(supportUnreadBadgeText(0)).toBeNull();
    expect(supportUnreadBadgeText(-1)).toBeNull();
    expect(supportUnreadBadgeText('2' as unknown as number)).toBeNull();
    expect(supportUnreadNote(0)).toBeNull();
  });
  it('1 이상은 숫자, 99 를 넘으면 99+', () => {
    expect(supportUnreadBadgeText(3)).toBe('3');
    expect(supportUnreadBadgeText(99)).toBe('99');
    expect(supportUnreadBadgeText(140)).toBe('99+');
  });
  it('★「처리됐다」로 넓히지 않는다★ 답변이 달렸다까지만 말한다', () => {
    const note = supportUnreadNote(2);
    expect(note).toBe('운영자 답변이 새로 달린 글 2개');
    expect(note).not.toMatch(/처리|완료|해결/);
  });
});

describe('staffReplySeenValue — 화면에 실제로 그려진 것만 센다', () => {
  it('답글 목록이 있으면 그 중 운영자 것을 센다', () => {
    const detail = {
      replies: [{ is_staff: true }, { is_staff: false }, { is_staff: true }],
      staff_reply_count: 99,
    };
    expect(staffReplySeenValue(detail)).toBe(2); // 서버 요약이 아니라 그려진 것
  });
  it('목록이 없으면 서버가 센 값을 쓴다', () => {
    expect(staffReplySeenValue({ staff_reply_count: 4 })).toBe(4);
  });
  it('★둘 다 없으면 아무것도 적지 않는다(null)★ 못 읽은 것을 읽었다고 하지 않는다', () => {
    expect(staffReplySeenValue({})).toBeNull();
    expect(staffReplySeenValue(null)).toBeNull();
  });
});

describe('withSeen / pruneSeen', () => {
  it('null 값이면 지도를 그대로 둔다', () => {
    expect(withSeen({ '1': 2 }, 1, null)).toEqual({ '1': 2 });
  });
  it('적어 넣는다(원본을 바꾸지 않는다)', () => {
    const base = { '1': 2 };
    const next = withSeen(base, 5, 3);
    expect(next).toEqual({ '1': 2, '5': 3 });
    expect(base).toEqual({ '1': 2 });
  });
  it('목록에 없는 글의 기록은 버린다', () => {
    expect(pruneSeen({ '1': 1, '2': 2, '3': 3 }, [1, 3])).toEqual({ '1': 1, '3': 3 });
  });
  it('목록을 모르면(null) 지도를 그대로 둔다 — 조회 실패로 기록을 잃지 않는다', () => {
    expect(pruneSeen({ '1': 1 }, null)).toEqual({ '1': 1 });
  });
});

describe('읽음 저장(AsyncStorage) — 실패해도 답을 놓치지 않는 쪽으로 기운다', () => {
  it('저장된 지도를 읽는다', async () => {
    store.value = JSON.stringify({ '9': 2 });
    expect(await readSupportSeen()).toEqual({ '9': 2 });
  });
  it('★못 읽으면 빈 지도★ 배지가 한 번 더 켜질 뿐 답을 감추지 않는다', async () => {
    store.readErr = new Error('boom');
    expect(await readSupportSeen()).toEqual({});
    store.readErr = null;
    store.value = 'not json';
    expect(await readSupportSeen()).toEqual({});
    store.value = JSON.stringify([1, 2]); // 배열은 지도가 아니다
    expect(await readSupportSeen()).toEqual({});
  });
  it('숫자 아닌 값은 버린다', async () => {
    store.value = JSON.stringify({ '1': 2, '2': 'x', '3': null });
    expect(await readSupportSeen()).toEqual({ '1': 2 });
  });
  it('저장에 실패해도 던지지 않는다', async () => {
    store.writeErr = new Error('full');
    await expect(writeSupportSeen({ '1': 1 })).resolves.toBeUndefined();
  });
  it('상세를 읽으면 그 값이 적히고, 듣는 화면에 신호가 간다', async () => {
    let called = 0;
    const off = onSupportSeenChanged(() => { called += 1; });
    await markSupportPostSeen(12, 3);
    expect(JSON.parse(store.value as string)).toEqual({ '12': 3 });
    expect(called).toBe(1);
    off();
    await markSupportPostSeen(12, 4);
    expect(called).toBe(1); // 해제되면 더 듣지 않는다
  });
  it('★값이 null 이면 아무것도 적지 않는다★ 안 본 것을 봤다고 하지 않는다', async () => {
    await markSupportPostSeen(12, null);
    expect(store.value).toBeNull();
  });
  it('키 이름은 PC 와 같다', () => {
    expect(SUPPORT_SEEN_KEY).toBe('alpha_support_seen');
  });
});

describe('★읽지 못한 지도 위에 쓰지 않는다★ (조각 ᵈʳᵛ-h⁴ʲ)', () => {
  it('«못 읽었다» 와 «적어 둔 게 없다» 를 가른다', async () => {
    store.value = JSON.stringify({ '9': 2 });
    expect(await loadSupportSeen()).toEqual({ ok: true, map: { '9': 2 }, error: null });

    store.value = null; // 처음 쓰는 기기 — 지킬 옛 표시가 없다
    expect(await loadSupportSeen()).toEqual({ ok: true, map: {}, error: null });

    const boom = new Error('boom');
    store.readErr = boom; // 저장소가 던졌다 — 옛 표시가 있는지조차 모른다
    const failed = await loadSupportSeen();
    expect(failed.ok).toBe(false);
    expect(failed.map).toEqual({});
    expect(failed.error).toBe(boom);
  });

  it('깨진 값·지도 아닌 값은 «읽었지만 비었다» 다 — 덮어써도 잃을 것이 없다', async () => {
    store.value = 'not json';
    expect(await loadSupportSeen()).toEqual({ ok: true, map: {}, error: null });
    store.value = JSON.stringify([1, 2]);
    expect(await loadSupportSeen()).toEqual({ ok: true, map: {}, error: null });
  });

  it('parseStoredSupportSeen 은 숫자만 남긴다(순수)', () => {
    expect(parseStoredSupportSeen(null)).toEqual({});
    expect(parseStoredSupportSeen('{oops')).toEqual({});
    expect(parseStoredSupportSeen(JSON.stringify({ '1': 2.9, '2': 'x', '3': null }))).toEqual({ '1': 2 });
  });

  it('★못 읽은 회에 상세를 열어도 이 기기의 읽음 지도를 갈지 않는다★', async () => {
    store.value = JSON.stringify({ '7': 1, '8': 3 }); // 전에 읽어 둔 글 둘
    store.readErr = new Error('boom');
    await markSupportPostSeen(12, 3);
    // 종전에는 여기서 `{"12":3}` 으로 갈려 7·8 이 영영 「새 답변」으로 남았다.
    expect(JSON.parse(store.value as string)).toEqual({ '7': 1, '8': 3 });
  });

  it('읽은 회에는 종전 그대로 «합쳐» 쓴다', async () => {
    store.value = JSON.stringify({ '7': 1 });
    await markSupportPostSeen(12, 3);
    expect(JSON.parse(store.value as string)).toEqual({ '7': 1, '12': 3 });
  });

  it('못 읽은 회에도 배지를 그리는 화면에는 신호가 간다', async () => {
    store.readErr = new Error('boom');
    let called = 0;
    const off = onSupportSeenChanged(() => { called += 1; });
    await markSupportPostSeen(12, 3);
    off();
    expect(called).toBe(1);
  });

  it('readSupportSeen 은 종전 그대로 — 세는 쪽은 빈 지도로 «더 말하는» 쪽에 기운다', async () => {
    store.readErr = new Error('boom');
    expect(await readSupportSeen()).toEqual({});
  });
});
