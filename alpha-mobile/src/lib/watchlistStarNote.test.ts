import { describe, it, expect } from 'vitest';
import { starIconName, starFailNote, STAR_READ_FAIL_NOTE, STAR_SAVE_FAIL_NOTE } from './watchlistStarNote';

describe('starIconName — 모름을 꺼짐으로 그리지 않는다', () => {
  it('담김/안 담김/모름이 서로 다른 아이콘이다', () => {
    expect(starIconName(true)).toBe('star');
    expect(starIconName(false)).toBe('star-outline');
    expect(starIconName(null)).toBe('star-half-outline');
    expect(starIconName(null)).not.toBe(starIconName(false));
  });
});

describe('starFailNote', () => {
  it('성공이면 아무 말도 안 한다', () => {
    expect(starFailNote(null, null)).toBeNull();
  });

  it('읽기 실패 — 사유를 못 얻어도 덮어쓰지 않았다는 사실을 말한다', () => {
    const note = starFailNote('load', undefined);
    expect(note).toBe(STAR_READ_FAIL_NOTE);
    expect(note).toContain('읽지 못했습니다');
    expect(note).toContain('덮어쓰지 않도록');
  });

  it('읽기 실패 — 받은 사유를 해석하지 않고 그대로 싣는다', () => {
    const note = starFailNote('load', new Error('database or disk is full'));
    expect(note).toContain('사유: database or disk is full');
    expect(note).toContain('읽지 못했습니다');
  });

  it("읽기 실패에 '별표는 그대로 있습니다' 라고 말하지 않는다 (§178 — 확인한 적이 없다)", () => {
    expect(starFailNote('load', new Error('x'))).not.toContain('종전 그대로');
  });

  it('저장 실패 — 읽기는 됐으므로 종전 상태를 말해도 된다', () => {
    const note = starFailNote('save', undefined);
    expect(note).toBe(STAR_SAVE_FAIL_NOTE);
    expect(note).toContain('저장하지 못했습니다');
    expect(note).toContain('종전 그대로');
  });

  it('두 갈래는 서로 다른 말을 한다', () => {
    expect(STAR_READ_FAIL_NOTE).not.toBe(STAR_SAVE_FAIL_NOTE);
  });

  it('백엔드 연결을 의심하게 만들지 않는다 — 폰 안 저장소 실패다', () => {
    for (const n of [STAR_READ_FAIL_NOTE, STAR_SAVE_FAIL_NOTE, starFailNote('load', new Error('e'))!]) {
      expect(n).not.toContain('백엔드');
      expect(n).not.toContain('네트워크');
    }
  });
});
