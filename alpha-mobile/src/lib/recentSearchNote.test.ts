import { describe, it, expect } from 'vitest';
import {
  recentSectionView,
  recentLoadFailNote,
  RECENT_LOAD_FAIL_NOTE,
  RECENT_OBSERVED,
} from './recentSearchNote';

describe('recentSectionView — 못 읽은 것을 검색한 적 없음으로 그리지 않는다', () => {
  it('성공한 화면은 종전 게이트와 결과가 같다 (0픽셀 변화)', () => {
    expect(recentSectionView({ hasQuery: false, state: 'known', count: 3 })).toEqual({
      kind: 'chips',
    });
    expect(recentSectionView({ hasQuery: false, state: 'known', count: 0 })).toEqual({
      kind: 'hidden',
    });
    expect(recentSectionView({ hasQuery: false, state: 'loading', count: 0 })).toEqual({
      kind: 'hidden',
    });
  });

  it('검색어를 친 뒤에는 어느 갈래에서도 숨긴다', () => {
    expect(recentSectionView({ hasQuery: true, state: 'known', count: 5 }).kind).toBe('hidden');
    expect(recentSectionView({ hasQuery: true, state: 'failed', count: 0 }).kind).toBe('hidden');
  });

  it("못 읽은 갈래는 '검색한 적 없음'(hidden) 과 다르다", () => {
    const failed = recentSectionView({ hasQuery: false, state: 'failed', count: 0 });
    const empty = recentSectionView({ hasQuery: false, state: 'known', count: 0 });
    expect(failed.kind).toBe('note');
    expect(failed).not.toEqual(empty);
  });

  it('사유를 못 얻어도 무슨 일이 났는지는 말한다', () => {
    const v = recentSectionView({ hasQuery: false, state: 'failed', count: 0, err: undefined });
    expect(v).toEqual({ kind: 'note', note: RECENT_LOAD_FAIL_NOTE });
  });

  it('받은 사유를 해석하지 않고 그대로 싣는다', () => {
    const v = recentSectionView({
      hasQuery: false,
      state: 'failed',
      count: 0,
      err: new Error('database or disk is full'),
    });
    expect(v.kind).toBe('note');
    expect(v.kind === 'note' && v.note).toContain('사유: database or disk is full');
  });
});

describe('recentLoadFailNote', () => {
  it('관측 사실 → 사유 → 할 일 순서다', () => {
    const note = recentLoadFailNote(new Error('SQLite: disk I/O error'));
    expect(note.indexOf(RECENT_OBSERVED)).toBe(0);
    expect(note.indexOf('사유:')).toBeLessThan(note.indexOf('덮어쓰지 않도록'));
  });

  it('덮어쓰지 않았다는 사실을 말한다 (목록을 지우지 않는 것이 이 조각의 고침이다)', () => {
    expect(RECENT_LOAD_FAIL_NOTE).toContain('덮어쓰지 않도록');
    expect(RECENT_LOAD_FAIL_NOTE).toContain('저장하지 않았습니다');
  });

  it("'기록은 그대로 있습니다' 라고 단정하지 않는다 (§178 — 확인한 적이 없다)", () => {
    expect(RECENT_LOAD_FAIL_NOTE).not.toContain('그대로 있습니다');
  });

  it('백엔드 문구가 새어 나오지 않는다 — 이 실패는 폰 안 저장소다', () => {
    expect(recentLoadFailNote(undefined)).not.toContain('백엔드');
    expect(recentLoadFailNote(new Error('x'))).not.toContain('백엔드');
  });
});
