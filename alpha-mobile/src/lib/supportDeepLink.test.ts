import { describe, it, expect } from 'vitest';
import { supportDeepLinkPostId, supportDeepLinkFailNote } from './supportDeepLink';

describe('supportDeepLinkPostId', () => {
  it('문자열 숫자를 읽는다', () => {
    expect(supportDeepLinkPostId('12')).toBe(12);
    expect(supportDeepLinkPostId(' 12 ')).toBe(12);
    expect(supportDeepLinkPostId('007')).toBe(7);
  });

  it('숫자로 와도 읽는다', () => {
    expect(supportDeepLinkPostId(12)).toBe(12);
  });

  it('같은 키가 두 번 실리면 마지막 것이 이번 이동의 값이다', () => {
    expect(supportDeepLinkPostId(['3', '9'])).toBe(9);
    expect(supportDeepLinkPostId([])).toBeNull();
  });

  it('숫자꼴이 아니면 아무 글도 열지 않는다', () => {
    for (const bad of [undefined, null, '', '   ', 'abc', '1.5', '-3', '0', '12abc', {}, true]) {
      expect(supportDeepLinkPostId(bad)).toBeNull();
    }
  });

  it('터무니없이 긴 값은 버린다', () => {
    expect(supportDeepLinkPostId('1234567890123456')).toBeNull();
  });
});

describe('supportDeepLinkFailNote', () => {
  it('사유를 그대로 적고 지금 할 수 있는 일을 가리킨다', () => {
    const note = supportDeepLinkFailNote(12, '글을 찾을 수 없습니다.');
    expect(note).toContain('#12');
    expect(note).toContain('글을 찾을 수 없습니다.');
    expect(note).toContain('아래 목록에서 직접 찾아 주세요.');
  });

  it('사유를 모르면 지어내지 않는다', () => {
    const note = supportDeepLinkFailNote(12);
    expect(note).toContain('#12');
    expect(note).not.toContain('—');
  });

  it('글이 사라졌다고 단정하지 않는다', () => {
    const note = supportDeepLinkFailNote(9, '일시적인 오류');
    expect(note).not.toContain('삭제');
    expect(note).not.toContain('사라졌');
  });
});
