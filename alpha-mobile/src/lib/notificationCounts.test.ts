import { describe, it, expect } from 'vitest';
import {
  notificationCountsState,
  notificationPartialNote,
  nextNotificationLimit,
  NOTIFICATION_LIMIT_STEPS,
} from './notificationCounts';

const item = (id: string) => ({ id });

describe('notificationCountsState', () => {
  it('조회 실패면 두 칩이 0 이 아니라 — 다 (§178)', () => {
    const s = notificationCountsState({
      loadError: true,
      items: [],
      readIds: new Set(),
      limit: 100,
    });
    expect(s.kind).toBe('unknown');
    expect(s.totalText).toBe('—');
    expect(s.unreadText).toBe('—');
    expect(s.badgeText).toBeNull();
    expect(s.canMarkAllRead).toBe(false);
    if (s.kind === 'unknown') expect(s.reason).toContain('0 건이라는 뜻이 아닙니다');
  });

  it('손에 든 목록이 있어도 조회가 실패했으면 그 수를 사실로 찍지 않는다', () => {
    // 폴링 중 한 번 끊긴 경우 — 지금 계좌 사실이 아니다.
    const s = notificationCountsState({
      loadError: true,
      items: [item('a'), item('b')],
      readIds: new Set(),
      limit: 100,
    });
    expect(s.kind).toBe('unknown');
    expect(s.totalText).toBe('—');
  });

  it('성공했고 비어 있으면 0 을 그대로 찍는다', () => {
    const s = notificationCountsState({
      loadError: false,
      items: [],
      readIds: new Set(),
      limit: 100,
    });
    expect(s.kind).toBe('counts');
    expect(s.totalText).toBe('0');
    expect(s.unreadText).toBe('0');
    expect(s.badgeText).toBeNull();
    expect(s.canMarkAllRead).toBe(false);
    if (s.kind === 'counts') {
      expect(s.truncated).toBe(false);
      expect(s.note).toBeNull();
    }
  });

  it('안 읽음은 읽음 표시와의 교집합으로 센다', () => {
    const s = notificationCountsState({
      loadError: false,
      items: [item('a'), item('b'), item('c')],
      readIds: new Set(['a']),
      limit: 100,
    });
    expect(s.kind).toBe('counts');
    if (s.kind === 'counts') {
      expect(s.total).toBe(3);
      expect(s.unread).toBe(2);
    }
    expect(s.totalText).toBe('3');
    expect(s.unreadText).toBe('2');
    expect(s.badgeText).toBe('2');
    expect(s.canMarkAllRead).toBe(true);
  });

  it('기기에만 남은 읽음 표시는 세지 않는다 (목록에 없는 id)', () => {
    const s = notificationCountsState({
      loadError: false,
      items: [item('a')],
      readIds: new Set(['a', 'x', 'y']),
      limit: 100,
    });
    if (s.kind === 'counts') {
      expect(s.total).toBe(1);
      expect(s.unread).toBe(0);
    }
  });

  it('받은 건수가 상한과 같으면 잘렸을 수 있다고 + 로 말한다', () => {
    const items = Array.from({ length: 100 }, (_, i) => item(`n${i}`));
    const s = notificationCountsState({
      loadError: false,
      items,
      readIds: new Set(['n0']),
      limit: 100,
    });
    expect(s.totalText).toBe('100+');
    expect(s.unreadText).toBe('99+');
    expect(s.badgeText).toBe('99+');
    if (s.kind === 'counts') {
      expect(s.truncated).toBe(true);
      expect(s.nextLimit).toBe(300);
      expect(s.note).toContain('100건까지만 받았습니다');
    }
  });

  it('라우트 상한(500)까지 받았으면 더 보기를 내지 않고 기간을 좁히라고 말한다', () => {
    const items = Array.from({ length: 500 }, (_, i) => item(`n${i}`));
    const s = notificationCountsState({
      loadError: false,
      items,
      readIds: new Set(),
      limit: 500,
    });
    if (s.kind === 'counts') {
      expect(s.truncated).toBe(true);
      expect(s.nextLimit).toBeNull();
      expect(s.note).toContain('기간을 좁혀');
    }
  });

  it('상한 단계는 라우트 상한 500 을 넘지 않는다', () => {
    expect(nextNotificationLimit(100)).toBe(300);
    expect(nextNotificationLimit(300)).toBe(500);
    expect(nextNotificationLimit(500)).toBeNull();
    expect(Math.max(...NOTIFICATION_LIMIT_STEPS)).toBe(500);
  });
});

// ★서버가 「저장된 알림을 못 읽어 빠졌다」고 한 회(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᶜ)★
//   라우트는 그 회에 감사 로그만 담아 **200** 으로 준다(`notifications.py:273~296`).
//   폰 화면은 `partial`·`missing` 을 읽지도 않아 짧아진 목록이 온전해 보였다.
describe('notificationPartialNote', () => {
  it('서버가 준 사유를 그대로 쓴다 — 화면이 지어내지 않는다', () => {
    expect(
      notificationPartialNote({ partial: true, missing: '저장된 알림을 불러오지 못했습니다.' }),
    ).toBe('저장된 알림을 불러오지 못했습니다.');
  });

  it('사유가 없어도 빠졌다는 사실은 감추지 않는다', () => {
    expect(notificationPartialNote({ partial: true })).toBe(
      '일부 알림을 불러오지 못해 목록에서 빠져 있습니다.',
    );
    expect(notificationPartialNote({ partial: true, missing: '   ' })).toBe(
      '일부 알림을 불러오지 못해 목록에서 빠져 있습니다.',
    );
  });

  it('빠진 것이 없으면 아무 말도 하지 않는다', () => {
    expect(notificationPartialNote({ partial: false })).toBeNull();
    expect(notificationPartialNote({})).toBeNull();
    expect(notificationPartialNote(null)).toBeNull();
    expect(notificationPartialNote(undefined)).toBeNull();
  });

  it('`partial` 이 참이 아닌 값이면 빠졌다고 하지 않는다 — 모르는 것을 단정하지 않는다', () => {
    expect(notificationPartialNote({ partial: 1 as unknown as boolean })).toBeNull();
    expect(notificationPartialNote({ partial: 'true' as unknown as boolean })).toBeNull();
  });
});

describe('notificationCountsState — 서버가 빠뜨렸다고 한 회', () => {
  it('상한에 안 걸려도 숫자에 + 를 붙인다 — 이게 전부가 아니다', () => {
    const s = notificationCountsState({
      loadError: false,
      items: [item('a'), item('b')],
      readIds: new Set(['a']),
      limit: 100,
      partial: true,
    });
    expect(s.totalText).toBe('2+');
    expect(s.unreadText).toBe('1+');
    expect(s.badgeText).toBe('1+');
    if (s.kind === 'counts') {
      expect(s.partial).toBe(true);
      // 상한 때문이 아니므로 [더 보기] 는 내지 않는다 — 올려도 안 채워진다.
      expect(s.truncated).toBe(false);
      expect(s.nextLimit).toBeNull();
      expect(s.note).toBeNull();
    }
  });

  it('빠진 것이 없으면 종전과 한 글자도 다르지 않다', () => {
    const base = { loadError: false, items: [item('a')], readIds: new Set<string>(), limit: 100 };
    const before = notificationCountsState(base);
    expect(notificationCountsState({ ...base, partial: false })).toEqual(before);
    expect(before.totalText).toBe('1');
    if (before.kind === 'counts') expect(before.partial).toBe(false);
  });

  it('조회가 통째로 실패한 회는 여전히 — 다 (빠짐 여부와 무관하다)', () => {
    const s = notificationCountsState({
      loadError: true,
      items: [],
      readIds: new Set(),
      limit: 100,
      partial: true,
    });
    expect(s.kind).toBe('unknown');
    expect(s.totalText).toBe('—');
  });
});
