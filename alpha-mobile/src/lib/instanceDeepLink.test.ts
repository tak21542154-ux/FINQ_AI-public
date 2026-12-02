import { describe, it, expect } from 'vitest';
import {
  instanceDeepLinkId,
  instanceDeepLinkCount,
  instanceDeepLinkNote,
} from './instanceDeepLink';

describe('instanceDeepLinkId', () => {
  it('문자열 숫자를 읽는다 — 서버는 FCM 때문에 문자열로 싣는다', () => {
    expect(instanceDeepLinkId('7')).toBe(7);
    expect(instanceDeepLinkId(' 7 ')).toBe(7);
    expect(instanceDeepLinkId('007')).toBe(7);
  });

  it('숫자로 와도 읽는다(로컬 알림)', () => {
    expect(instanceDeepLinkId(12)).toBe(12);
  });

  it('같은 키가 두 번 실리면 마지막 것이 이번 이동의 값이다', () => {
    expect(instanceDeepLinkId(['3', '9'])).toBe(9);
    expect(instanceDeepLinkId([])).toBeNull();
  });

  it('숫자꼴이 아니면 아무 카드도 짚지 않는다', () => {
    // 서버는 id 가 없으면 빈 문자열을 싣는다(`instance_start_push.py`) — 그것도 버린다.
    for (const bad of [undefined, null, '', '   ', 'abc', '1.5', '-3', '0', '7abc', {}, true]) {
      expect(instanceDeepLinkId(bad)).toBeNull();
    }
  });

  it('터무니없이 긴 값은 버린다', () => {
    expect(instanceDeepLinkId('1234567890123456')).toBeNull();
  });
});

describe('instanceDeepLinkCount', () => {
  it('개수를 읽는다', () => {
    expect(instanceDeepLinkCount('3')).toBe(3);
    expect(instanceDeepLinkCount(1)).toBe(1);
  });

  it('모르면 지어내지 않는다', () => {
    for (const bad of [undefined, null, '', 'many', '0', '-1']) {
      expect(instanceDeepLinkCount(bad)).toBeNull();
    }
  });
});

describe('instanceDeepLinkNote', () => {
  it('카드를 짚어 줬고 그것 하나뿐이면 아무 줄도 그리지 않는다', () => {
    expect(instanceDeepLinkNote({ id: 7, count: 1, found: true })).toBeNull();
    expect(instanceDeepLinkNote({ id: 7, count: null, found: true })).toBeNull();
  });

  it('알림이 여러 개였으면 나머지가 있다는 사실을 반드시 적는다', () => {
    const note = instanceDeepLinkNote({ id: 7, count: 3, found: true });
    expect(note).toContain('3개');
    expect(note).toContain('나머지');
  });

  it('개수는 알림 «시점» 의 것이라고 적는다 — 지금 몇 개가 멈춰 있다고 말하지 않는다', () => {
    const note = instanceDeepLinkNote({ id: 7, count: 2, found: true }) ?? '';
    expect(note).toContain('알림 시점');
    expect(note).not.toContain('지금');
  });

  it('목록에 없으면 번호를 적고 지금 할 수 있는 일을 가리킨다', () => {
    const note = instanceDeepLinkNote({ id: 7, count: null, found: false }) ?? '';
    expect(note).toContain('#7');
    expect(note).toContain('직접 확인해 주세요');
  });

  it('목록에 없어도 삭제됐다고 단정하지 않는다', () => {
    const note = instanceDeepLinkNote({ id: 7, count: 4, found: false }) ?? '';
    expect(note).not.toContain('삭제');
    expect(note).not.toContain('사라졌');
    // 못 찾은 갈래에서도 나머지 개수는 그대로 알려 준다.
    expect(note).toContain('4개');
  });
});
