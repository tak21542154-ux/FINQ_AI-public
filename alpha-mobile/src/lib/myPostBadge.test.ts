import { describe, it, expect } from 'vitest';
import { showsMyPostBadge } from './myPostBadge';

describe('showsMyPostBadge', () => {
  it("아직 못 읽었으면(null) 배지를 내지 않는다 — '내 글 아님' 으로 단정하지 않는다", () => {
    expect(showsMyPostBadge(null, 7)).toBe(false);
    expect(showsMyPostBadge(undefined, 7)).toBe(false);
  });

  it('이 기기에서 쓴 글이 없으면 아무 카드에도 안 낸다', () => {
    expect(showsMyPostBadge([], 7)).toBe(false);
  });

  it('번호가 맞는 카드에만 낸다', () => {
    expect(showsMyPostBadge([3, 7, 11], 7)).toBe(true);
    expect(showsMyPostBadge([3, 7, 11], 8)).toBe(false);
  });

  it('글 번호가 없거나 숫자가 아니면 내지 않는다', () => {
    expect(showsMyPostBadge([3], null)).toBe(false);
    expect(showsMyPostBadge([3], undefined)).toBe(false);
    expect(showsMyPostBadge([3], Number.NaN)).toBe(false);
    expect(showsMyPostBadge([3], '3' as unknown as number)).toBe(false);
  });
});
