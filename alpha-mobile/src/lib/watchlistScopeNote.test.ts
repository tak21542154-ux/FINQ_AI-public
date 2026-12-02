import { describe, it, expect } from 'vitest';
import {
  watchLoadFailNote,
  watchScopeNote,
  watchScopeChipLabel,
  canClaimNoWatchlist,
  WATCH_LOAD_FAIL_NOTE,
} from './watchlistScopeNote';

describe('watchlistScopeNote — 못 읽은 관심종목을 0이라 말하지 않는다(조각 ㊳‴)', () => {
  it('읽어 본 뒤에만 수를 말한다', () => {
    expect(watchScopeChipLabel('known', 3)).toBe('내 관심종목 3');
    expect(watchScopeChipLabel('known', 0)).toBe('내 관심종목 0');
    // ★핵심★ 못 읽었는데 0 이라 단언하지 않는다(§178).
    expect(watchScopeChipLabel('failed', 0)).toBe('내 관심종목');
    expect(watchScopeChipLabel('loading', 0)).toBe('내 관심종목');
  });

  it('읽기가 깨진 사유를 그대로 싣는다', () => {
    const s = watchLoadFailNote(new Error('database or disk is full'));
    expect(s).toContain('database or disk is full');
    expect(s).toContain('이 폰에 저장된 관심종목 목록을 읽지 못했습니다.');
  });

  it('저장값이 깨진 경우(JSON.parse)도 사유가 남는다', () => {
    let thrown: unknown = null;
    try {
      JSON.parse('{oops');
    } catch (e) {
      thrown = e;
    }
    expect(watchLoadFailNote(thrown)).toContain('JSON');
  });

  it('폰 안 저장소 실패를 백엔드 탓으로 말하지 않는다', () => {
    // `quoteFailNote` 를 그대로 쓰면 「백엔드 연결을 확인해 주세요」가 새어 나온다.
    expect(watchLoadFailNote(new Error('Network request failed'))).not.toContain('백엔드');
    expect(WATCH_LOAD_FAIL_NOTE).not.toContain('백엔드');
  });

  it('사유를 한 마디도 못 얻으면 종전 문구만 남는다', () => {
    expect(watchLoadFailNote(null)).toBe(WATCH_LOAD_FAIL_NOTE);
    expect(watchLoadFailNote(new Error('  '))).toBe(WATCH_LOAD_FAIL_NOTE);
  });

  it('읽는 중·읽은 뒤에는 줄을 붙이지 않는다', () => {
    expect(watchScopeNote('known', 'x')).toBeNull();
    expect(watchScopeNote('loading', 'x')).toBeNull();
    expect(watchScopeNote('failed', '')).toBe(WATCH_LOAD_FAIL_NOTE);
    expect(watchScopeNote('failed', '사유 있음')).toBe('사유 있음');
  });

  it("못 읽었으면 '별표를 담아 보라'고 말하지 않는다", () => {
    expect(canClaimNoWatchlist('known')).toBe(true);
    expect(canClaimNoWatchlist('failed')).toBe(false);
    expect(canClaimNoWatchlist('loading')).toBe(false);
  });
});
