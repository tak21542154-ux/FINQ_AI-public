import { describe, it, expect } from 'vitest';
import {
  WATCH_TAB_FAIL_NOTE,
  WATCH_TAB_FAIL_TITLE,
  canClaimEmptyWatchTab,
  watchTabFailNote,
} from './watchlistTabNote';
import { WATCH_OBSERVED } from './watchlistScopeNote';

describe('watchlistTabNote — 못 읽은 관심종목을 "없다"고 단언하지 않는다(조각 ㊳⁶)', () => {
  it('읽어 본 뒤에만 "없습니다 / 추가하면 표시됩니다" 를 말한다', () => {
    expect(canClaimEmptyWatchTab('known')).toBe(true);
    // ★핵심★ 못 읽었는데 없다고 단언하면, 담아 둔 고객에게 틀린 말이 된다(§178).
    expect(canClaimEmptyWatchTab('failed')).toBe(false);
    expect(canClaimEmptyWatchTab('loading')).toBe(false);
  });

  it('제목이 "없다" 고 말하지 않는다', () => {
    expect(WATCH_TAB_FAIL_TITLE).not.toContain('없습니다');
    expect(WATCH_TAB_FAIL_TITLE).toContain('읽지 못했습니다');
  });

  it('읽기가 깨진 사유를 그대로 싣는다', () => {
    const s = watchTabFailNote(new Error('database or disk is full'));
    expect(s).toContain('database or disk is full');
    expect(s).toContain(WATCH_OBSERVED);
  });

  it('저장값이 깨진 경우(JSON.parse)도 사유가 남는다', () => {
    let thrown: unknown = null;
    try {
      JSON.parse('{oops');
    } catch (e) {
      thrown = e;
    }
    expect(watchTabFailNote(thrown)).toContain('JSON');
  });

  it('사유를 한 마디도 못 얻으면 관측 사실 + 할 일만 남는다', () => {
    expect(watchTabFailNote(null)).toBe(WATCH_TAB_FAIL_NOTE);
    expect(watchTabFailNote(new Error('   '))).toBe(WATCH_TAB_FAIL_NOTE);
    expect(WATCH_TAB_FAIL_NOTE).toBe(
      '이 폰에 저장된 관심종목 목록을 읽지 못했습니다. 아래로 당기거나 화면에 다시 들어오면 다시 읽습니다.',
    );
  });

  it('폰 안 저장소 실패를 백엔드·네트워크 탓으로 말하지 않는다', () => {
    const s = watchTabFailNote(new Error('Network request failed'));
    expect(s).not.toContain('백엔드');
    expect(WATCH_TAB_FAIL_NOTE).not.toContain('백엔드');
    expect(WATCH_TAB_FAIL_NOTE).not.toContain('네트워크');
  });

  it('확인한 적 없는 것을 약속하지 않는다 — "그대로 있습니다" 라고 쓰지 않는다', () => {
    expect(WATCH_TAB_FAIL_NOTE).not.toContain('그대로');
  });

  it('관측 문장은 조건검색 칩과 한 벌이다 — 같은 실패를 두 문장으로 말하지 않는다', () => {
    expect(WATCH_TAB_FAIL_NOTE.startsWith(WATCH_OBSERVED)).toBe(true);
  });
});
