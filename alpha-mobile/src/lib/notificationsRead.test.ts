import { describe, it, expect } from 'vitest';
import {
  effectiveReadIds,
  mergeReadIdsForWrite,
  newestTimestamp,
  parseStoredReadIds,
  readSyncFailNote,
  isReadSyncOk,
  READ_STATE_SAVE_FAIL_NOTE,
  READ_STATE_LOAD_FAIL_NOTE,
  NOTIFICATION_BADGE_MAX,
  NOTIFICATION_READ_KEY,
  notificationBadgeText,
  notificationUnreadAfterFetch,
  notificationUnreadCount,
} from './notificationsRead';

const item = (id: string, timestamp: string | null, read?: boolean) => ({ id, timestamp, read });

describe('effectiveReadIds — 로컬 ∪ 서버', () => {
  it('서버가 읽음이라 한 것이 더해진다(기기를 바꿔도 읽음이 남는다)', () => {
    const merged = effectiveReadIds(
      [item('msg_1', '2026-09-06T01:00:00Z', true), item('msg_2', '2026-09-06T02:00:00Z', false)],
      new Set(),
    );
    expect(merged.has('msg_1')).toBe(true);
    expect(merged.has('msg_2')).toBe(false);
  });

  it('이 기기에서 읽은 것을 서버 기준이 덮어쓰지 않는다', () => {
    const merged = effectiveReadIds(
      [item('msg_2', '2026-09-06T02:00:00Z', false)],
      new Set(['msg_2']),
    );
    expect(merged.has('msg_2')).toBe(true);
  });

  it('서버가 read 를 안 주면(구버전) 로컬만 쓴다 — 모르는 것을 읽음이라 하지 않는다', () => {
    const merged = effectiveReadIds(
      [{ id: 'msg_3', timestamp: '2026-09-06T02:00:00Z' }],
      new Set(['msg_9']),
    );
    expect(merged.has('msg_3')).toBe(false);
    expect(merged.has('msg_9')).toBe(true);
  });

  it('원본 집합을 건드리지 않는다', () => {
    const local = new Set(['a']);
    effectiveReadIds([item('b', null, true)], local);
    expect([...local]).toEqual(['a']);
  });
});

describe('newestTimestamp — 「모두 읽음」 기준', () => {
  it('가장 새로운 시각을 원문 그대로 돌려준다', () => {
    expect(
      newestTimestamp([
        item('a', '2026-09-06T01:00:00Z'),
        item('b', '2026-09-06T05:30:00Z'),
        item('c', '2026-09-05T23:00:00Z'),
      ]),
    ).toBe('2026-09-06T05:30:00Z');
  });

  it('시각 없는 항목은 건너뛴다', () => {
    expect(newestTimestamp([item('a', null), item('b', '2026-09-06T01:00:00Z')])).toBe(
      '2026-09-06T01:00:00Z',
    );
  });

  it('읽을 수 있는 시각이 하나도 없으면 null (서버가 지금을 기준으로 잡는다)', () => {
    expect(newestTimestamp([item('a', null), item('b', '어제')])).toBeNull();
    expect(newestTimestamp([])).toBeNull();
  });
});

describe('isReadSyncOk — HTTP 200 만 보고 성공이라 하지 않는다', () => {
  it('본문 ok 가 true 일 때만 성공이다', () => {
    expect(isReadSyncOk({ ok: true })).toBe(true);
    expect(isReadSyncOk({ ok: false, reason: 'save_failed' })).toBe(false);
    expect(isReadSyncOk({})).toBe(false);
    expect(isReadSyncOk(null)).toBe(false);
    expect(isReadSyncOk(undefined)).toBe(false);
  });
});

describe('readSyncFailNote — 사유를 지어내지 않는다', () => {
  it('아는 사유는 사람 말로 옮긴다', () => {
    const note = readSyncFailNote({ ok: false, reason: 'save_failed' });
    expect(note).toContain('서버가 읽음 기준을 저장하지 못했습니다');
    expect(note).toContain('다른 기기에서는 다시 안 읽음');
  });

  it('모르는 사유는 받은 말을 그대로 남긴다', () => {
    expect(readSyncFailNote({ ok: false, reason: 'weird_code' })).toContain('사유: weird_code');
  });

  it('사유가 아예 없으면 모른다고 적는다', () => {
    expect(readSyncFailNote({ ok: false })).toContain('사유를 알 수 없습니다');
  });

  it('예외가 있으면 예외 메시지를 쓴다', () => {
    expect(readSyncFailNote(null, new Error('인증 만료'))).toContain('인증 만료');
  });

  it('빈 예외 메시지를 성공처럼 보이게 두지 않는다', () => {
    expect(readSyncFailNote(null, new Error('   '))).toContain('사유를 알 수 없습니다');
  });
});

describe('readSyncFailNote — 개발자용 문자열을 고객 화면에 싣지 않는다 (조각 ㉠-5)', () => {
  it('서버에 닿지도 못한 실패를 한국어로 말한다 — 영어를 남기지 않는다', () => {
    const note = readSyncFailNote(null, new TypeError('Network request failed'));
    expect(note).toContain('서버에 연결하지 못했습니다');
    expect(note).not.toContain('Network request failed');
    // 이 실패가 「이 기기에서만 읽음」이라는 결과를 낳는다는 안내는 그대로 남는다.
    expect(note).toContain('다른 기기에서는 다시 안 읽음');
  });

  it('`Failed to fetch`·`Load failed` 도 같은 갈래로 본다', () => {
    for (const m of ['Failed to fetch', 'Load failed', 'TypeError: Network request failed']) {
      const note = readSyncFailNote(null, new Error(m));
      expect(note).toContain('서버에 연결하지 못했습니다');
      expect(note).not.toContain(m);
    }
  });

  it('★부분 일치로 잡지 않는다★ 서버가 준 사유 안에 그 영어가 있으면 서버에 닿은 것이다', () => {
    const note = readSyncFailNote(null, new Error('API Error: 502 — upstream Network request failed'));
    expect(note).not.toContain('서버에 연결하지 못했습니다');
    expect(note).toContain('upstream Network request failed');
  });

  it('`API Error:` 접두사를 벗기고 서버가 준 사유만 싣는다', () => {
    const note = readSyncFailNote(null, new Error('API Error: 400 — 읽음 기준 시각이 올바르지 않습니다'));
    expect(note).toContain('읽음 기준 시각이 올바르지 않습니다');
    expect(note).not.toContain('API Error');
    expect(note).not.toContain('400');
  });

  it('사유 없이 상태코드만 오면 코드를 버리지 않는다 — 문의할 때 유일한 단서다', () => {
    const note = readSyncFailNote(null, new Error('API Error: 500'));
    expect(note).toContain('사유를 알 수 없습니다');
    expect(note).toContain('(500)');
    expect(note).not.toContain('API Error');
  });

  it('그 밖의 말은 받은 그대로 전한다(§178)', () => {
    expect(readSyncFailNote(null, new Error('인증 만료'))).toContain('인증 만료');
  });

  it('`[object Object]` 를 사유인 척 싣지 않는다', () => {
    const note = readSyncFailNote(null, { nope: true } as unknown);
    expect(note).toContain('사유를 알 수 없습니다');
    expect(note).not.toContain('object Object');
  });

  it('본문 `ok:false` 갈래는 종전 그대로다 — 예외 갈래만 바뀌었다', () => {
    expect(readSyncFailNote({ ok: false, reason: 'save_failed' })).toContain('서버가 읽음 기준을 저장하지 못했습니다');
    expect(readSyncFailNote({ ok: false, reason: 'weird_code' })).toContain('사유: weird_code');
    expect(readSyncFailNote({ ok: false })).toContain('사유를 알 수 없습니다');
  });
});

describe('READ_STATE_LOAD_FAIL_NOTE — 이 기기의 읽음 표시를 못 읽은 회 (조각 ᵈʳᵛ-h⁴ᵉ)', () => {
  it('무엇을 잃었는지 말한다 — 「안 읽음으로 보일 수 있다」까지', () => {
    expect(READ_STATE_LOAD_FAIL_NOTE).toContain('이 기기에 저장된 읽음 표시');
    expect(READ_STATE_LOAD_FAIL_NOTE).toContain('안 읽음');
    expect(READ_STATE_LOAD_FAIL_NOTE).toContain('수 있습니다');
  });

  it('원인을 단정하지 않는다 — 인터넷·로그인을 탓하지 않는다(§178)', () => {
    for (const word of ['네트워크', '인터넷', '와이파이', '로그인', '서버']) {
      expect(READ_STATE_LOAD_FAIL_NOTE).not.toContain(word);
    }
  });

  it('런타임이 던진 영어를 싣지 않는다(조각 ㉠-5)', () => {
    expect(READ_STATE_LOAD_FAIL_NOTE).not.toMatch(/[A-Za-z]/);
  });
});

describe('READ_STATE_SAVE_FAIL_NOTE — 이 기기에 읽음 표시를 못 저장한 회 (조각 ᵈʳᵛ-h⁴ᶠ)', () => {
  it('무엇을 잃었는지 말한다 — 「다시 열면 다를 수 있다」까지', () => {
    expect(READ_STATE_SAVE_FAIL_NOTE).toContain('저장하지 못했습니다');
    expect(READ_STATE_SAVE_FAIL_NOTE).toContain('다시 열면');
    expect(READ_STATE_SAVE_FAIL_NOTE).toContain('수 있습니다');
  });

  it('어느 방향으로 틀어지는지 «단정하지» 않는다 — 자리마다 반대다', () => {
    expect(READ_STATE_SAVE_FAIL_NOTE).toContain('읽음·안 읽음');
  });

  it('원인을 단정하지 않는다 — 인터넷·로그인을 탓하지 않는다(§178)', () => {
    for (const word of ['네트워크', '인터넷', '와이파이', '로그인', '서버']) {
      expect(READ_STATE_SAVE_FAIL_NOTE).not.toContain(word);
    }
  });

  it('런타임이 던진 영어를 싣지 않는다(조각 ㉠-5)', () => {
    expect(READ_STATE_SAVE_FAIL_NOTE).not.toMatch(/[A-Za-z]/);
  });

  it('읽기 실패 안내와 «다른» 문장이다 — 시점이 다르다', () => {
    expect(READ_STATE_SAVE_FAIL_NOTE).not.toBe(READ_STATE_LOAD_FAIL_NOTE);
  });
});

describe('parseStoredReadIds — 저장소에 담긴 값 꺼내기 (조각 ᵈʳᵛ-h⁴ᵍ)', () => {
  it('담긴 ID 를 그대로 꺼낸다', () => {
    const got = parseStoredReadIds(JSON.stringify(['msg_1', 'msg_2']));
    expect([...got].sort()).toEqual(['msg_1', 'msg_2']);
  });

  it('키가 아직 없으면 빈 집합이다 — 처음 쓰는 기기에는 지킬 옛 표시가 없다', () => {
    expect(parseStoredReadIds(null).size).toBe(0);
    expect(parseStoredReadIds(undefined).size).toBe(0);
    expect(parseStoredReadIds('').size).toBe(0);
  });

  it('담긴 값이 깨졌으면 빈 집합이다 — 꺼낼 옛 표시가 없다', () => {
    expect(parseStoredReadIds('{ 깨진').size).toBe(0);
  });

  it('배열이 아닌 것이 담겼으면 빈 집합이다', () => {
    expect(parseStoredReadIds(JSON.stringify({ msg_1: true })).size).toBe(0);
    expect(parseStoredReadIds(JSON.stringify('msg_1')).size).toBe(0);
  });

  it('문자열이 아닌 원소는 버린다 — ID 가 아니다', () => {
    const got = parseStoredReadIds(JSON.stringify(['msg_1', 7, null, { a: 1 }, 'msg_2']));
    expect([...got].sort()).toEqual(['msg_1', 'msg_2']);
  });
});

describe('mergeReadIdsForWrite — 한 건씩 누른 읽음은 옛 표시를 지우지 않는다 (조각 ᵈʳᵛ-h⁴ᵍ)', () => {
  it('★이 항목이 적은 바로 그 회 — 못 읽은 회에 한 건을 읽어도 옛 표시가 산다★', () => {
    // `loadReadState` 가 실패한 회라 화면이 든 집합은 방금 누른 한 건뿐이다.
    const stored = parseStoredReadIds(JSON.stringify(['msg_1', 'msg_2', 'msg_3']));
    const merged = mergeReadIdsForWrite(stored, new Set(['msg_9']));
    expect([...merged].sort()).toEqual(['msg_1', 'msg_2', 'msg_3', 'msg_9']);
  });

  it('저장소에 아직 아무것도 없으면 누른 것만 남는다', () => {
    const merged = mergeReadIdsForWrite(new Set(), new Set(['msg_9']));
    expect([...merged]).toEqual(['msg_9']);
  });

  it('겹치는 것은 한 번만 남는다', () => {
    const merged = mergeReadIdsForWrite(new Set(['msg_1']), new Set(['msg_1', 'msg_2']));
    expect([...merged].sort()).toEqual(['msg_1', 'msg_2']);
  });

  it('넘겨준 두 집합을 건드리지 않는다 — 화면이 든 `readIds` 가 몰래 늘면 안 된다', () => {
    const stored = new Set(['msg_1']);
    const next = new Set(['msg_2']);
    mergeReadIdsForWrite(stored, next);
    expect([...stored]).toEqual(['msg_1']);
    expect([...next]).toEqual(['msg_2']);
  });
});


/* ── 배지: 열어 보지 않고도 «새 알림이 있다» (조각 ᵈʳᵛ-h⁴ᵐ⁶) ──────────────────────── */

describe('notificationUnreadCount — 안 읽은 건수', () => {
  it('로컬·서버 어느 쪽으로든 읽은 것은 세지 않는다(판정은 effectiveReadIds 한 벌)', () => {
    const items = [
      item('a', '2026-09-24T01:00:00Z'),            // 안 읽음
      item('b', '2026-09-24T02:00:00Z', true),      // 서버가 읽음이라 했다
      item('c', '2026-09-24T03:00:00Z'),            // 이 기기에서 읽었다
    ];
    expect(notificationUnreadCount(items, new Set(['c']))).toBe(1);
  });

  it('하나도 안 읽었으면 전부 센다', () => {
    expect(notificationUnreadCount([item('a', null), item('b', null)], new Set())).toBe(2);
  });

  it('목록이 비면 0 이다(빈 목록도 잰 사실이다)', () => {
    expect(notificationUnreadCount([], new Set())).toBe(0);
  });

  it('목록에 없는 읽음 표시가 건수를 음수로 만들지 않는다', () => {
    expect(notificationUnreadCount([item('a', null)], new Set(['x', 'y', 'z']))).toBe(1);
  });
});

describe('notificationBadgeText — 배지 글자', () => {
  it('0 건은 그리지 않는다 — 「0」은 「읽을 것이 없다」를 단정한다(§178)', () => {
    expect(notificationBadgeText(0)).toBeNull();
  });

  it('음수·수가 아닌 값도 그리지 않는다(빈 배지는 뜻이 없다)', () => {
    expect(notificationBadgeText(-1)).toBeNull();
    expect(notificationBadgeText(NaN)).toBeNull();
    expect(notificationBadgeText(null)).toBeNull();
    expect(notificationBadgeText(undefined)).toBeNull();
    expect(notificationBadgeText('3')).toBeNull();
  });

  it('1 건 이상은 수를 그대로 찍는다', () => {
    expect(notificationBadgeText(1)).toBe('1');
    expect(notificationBadgeText(12)).toBe('12');
    expect(notificationBadgeText(NOTIFICATION_BADGE_MAX)).toBe('99');
  });

  it('상한을 넘으면 `99+` 다 — PC 와 같은 글자다', () => {
    expect(notificationBadgeText(NOTIFICATION_BADGE_MAX + 1)).toBe('99+');
    expect(notificationBadgeText(4321)).toBe('99+');
  });

  it('소수는 버림으로 읽는다(배지에 소수점을 찍지 않는다)', () => {
    expect(notificationBadgeText(2.7)).toBe('2');
    expect(notificationBadgeText(0.4)).toBeNull();
  });
});

describe('NOTIFICATION_READ_KEY — 키는 한 벌이다', () => {
  it('저장소 키가 종전 화면이 쓰던 그 값이다(고객의 읽음 표시를 잃지 않는다)', () => {
    // ★값을 바꾸면 이미 읽어 둔 알림이 전부 다시 「안 읽음」으로 돌아온다★
    expect(NOTIFICATION_READ_KEY).toBe('alpha_notifications_read_v2');
  });
});

/*
 * ★「모두 읽음」과 「읽음 상태 초기화」는 실패했을 때 남는 것이 서로 반대다★
 * 백엔드(`app/api/routes/notifications.py`) 기준 ::
 *   · `/read-all` 실패  → 워토마크가 안 올라가 모든 기기에서 계속 **안 읽음**.
 *   · `/read-reset` 실패 → 워토마크가 그대로 남아 모든 기기에서 계속 **읽음**.
 * 종전에는 문장이 한 벌이라 뒤짝 자리에도 「다시 안 읽음으로 보인다」고 적어
 * 사심과 반대인 말을 했다(§178).
 */
describe('readSyncFailNote — 「읽음 상태 초기화」가 실패한 회는 계속 「읽음」이다', () => {
  it('reset 은 「계속 읽음으로 보인다」고 말한다', () => {
    const note = readSyncFailNote({ ok: false, reason: 'save_failed' }, undefined, 'reset');
    expect(note).toContain('서버가 읽음 기준을 저장하지 못했습니다');
    expect(note).toContain('계속 읽음으로 보입니다');
    // ★사심과 반대인 말이 한 조각도 섞여 있지 않다★
    expect(note).not.toContain('다시 안 읽음으로 보입니다');
  });
  it('reset 도 사유는 같은 한 벌로 적는다 — 개발자용 문자열을 싣지 않는다', () => {
    const note = readSyncFailNote(null, new TypeError('Network request failed'), 'reset');
    expect(note).not.toContain('Network request failed');
    expect(note).toContain('계속 읽음으로 보입니다');
  });
  it('기부값은 「모두 읽음」 — 종전 부르는 자리는 한 글자도 안 바뀐다', () => {
    expect(readSyncFailNote({ ok: false, reason: 'save_failed' }))
      .toBe(readSyncFailNote({ ok: false, reason: 'save_failed' }, undefined, 'all'));
    expect(readSyncFailNote({ ok: false, reason: 'save_failed' }))
      .toContain('다시 안 읽음으로 보입니다');
  });
});

// ── 반쪽 조회(`partial:true`)는 배지를 내리지 않는다 (2026-09-25) ────────────
// 서버가 저장된 알림을 못 읽은 회(`app/api/routes/notifications.py:293`)에 짧아진
// 목록을 온전한 목록처럼 세면 「못 읽었다」가 「읽을 것이 없다」가 된다(§178).
describe('notificationUnreadAfterFetch — 반쪽 조회는 배지를 내리지 않는다', () => {
  it('온전한 조회는 이번에 센 수가 그대로 앉는다 — 종전과 한 글자도 같다', () => {
    expect(notificationUnreadAfterFetch(7, 2, undefined)).toBe(2);
    expect(notificationUnreadAfterFetch(7, 0, false)).toBe(0);
    expect(notificationUnreadAfterFetch(0, 5, false)).toBe(5);
  });

  it('반쪽 조회에서 센 수가 더 적으면 직전 값을 그대로 둔다', () => {
    expect(notificationUnreadAfterFetch(7, 2, true)).toBe(7);
    // 저장된 알림이 통째로 빠져 0 건이 된 회 — 배지가 사라지면 안 된다.
    expect(notificationUnreadAfterFetch(3, 0, true)).toBe(3);
  });

  it('반쪽 조회라도 더 세어졌으면 올린다 — 더 세는 쪽으로만 틀린다', () => {
    expect(notificationUnreadAfterFetch(2, 9, true)).toBe(9);
  });

  it('직전 값이 수가 아니면 0 으로 본 뒤 센 수를 쓴다 — 첫 조회를 막지 않는다', () => {
    expect(notificationUnreadAfterFetch(undefined, 4, true)).toBe(4);
    expect(notificationUnreadAfterFetch(NaN, 4, true)).toBe(4);
  });

  it('`partial` 이 true 가 아닌 값이면 온전한 조회로 본다 — 지어내지 않는다', () => {
    // 구버전 서버는 이 칸 자체를 안 준다.
    expect(notificationUnreadAfterFetch(7, 1, null)).toBe(1);
    expect(notificationUnreadAfterFetch(7, 1, 'true')).toBe(1);
  });
});
