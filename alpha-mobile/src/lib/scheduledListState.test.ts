import { describe, it, expect } from 'vitest';
import { scheduledListView } from './scheduledListState';

describe('scheduledListView', () => {
  it('첫 조회 전에는 건수도 "없습니다" 도 그리지 않는다', () => {
    const v = scheduledListView({ attempted: false, fetched: false, itemCount: 0 });
    expect(v.tone).toBe('loading');
    expect(v.showCounts).toBe(false);
    expect(v.showEmptyBox).toBe(false);
  });

  it('★조회 실패를 "전략이 없습니다" 로 단정하지 않는다★', () => {
    const v = scheduledListView({ attempted: true, fetched: false, itemCount: 0 });
    expect(v.tone).toBe('failed');
    expect(v.showEmptyBox).toBe(false);
    expect(v.showCounts).toBe(false);
    expect(v.notice).toContain('불러오지 못했습니다');
  });

  it('실패 사유가 있으면 그대로 붙인다 — 지어내지 않는다', () => {
    const v = scheduledListView({ attempted: true, fetched: false, itemCount: 0, errorText: 'Network request failed' });
    expect(v.notice).toContain('Network request failed');
  });

  it('사유가 빈 문자열이면 괄호를 붙이지 않는다', () => {
    const v = scheduledListView({ attempted: true, fetched: false, itemCount: 0, errorText: '   ' });
    expect(v.notice).not.toContain('(');
  });

  it('조회가 됐고 0건이면 그때만 "없습니다" 를 쓴다', () => {
    const v = scheduledListView({ attempted: true, fetched: true, itemCount: 0 });
    expect(v.tone).toBe('empty');
    expect(v.showEmptyBox).toBe(true);
    expect(v.showCounts).toBe(true);
    expect(v.cacheHint).toBeNull();
  });

  it('★데이터가 플래그보다 우선★ 조회가 실패해도 손에 든 목록은 숨기지 않는다', () => {
    const v = scheduledListView({ attempted: true, fetched: false, itemCount: 3, fromCache: true });
    expect(v.tone).toBe('stale');
    expect(v.showCounts).toBe(true);
    expect(v.showEmptyBox).toBe(false);
    expect(v.cacheHint).toContain('최신 상태를 받지 못했습니다');
  });

  it('낡은 목록 배너에도 사유를 붙인다', () => {
    const v = scheduledListView({ attempted: true, fetched: false, itemCount: 3, errorText: '502 Bad Gateway' });
    expect(v.cacheHint).toContain('502 Bad Gateway');
  });

  it('저장본을 띄우고 아직 응답 전이면 "갱신하는 중" 이 맞다', () => {
    const v = scheduledListView({ attempted: false, fetched: false, itemCount: 2, fromCache: true });
    expect(v.tone).toBe('ready');
    expect(v.cacheHint).toContain('갱신하는 중');
  });

  it('응답이 도착하면 갱신 배너를 내린다', () => {
    const v = scheduledListView({ attempted: true, fetched: true, itemCount: 2, fromCache: false });
    expect(v.tone).toBe('ready');
    expect(v.cacheHint).toBeNull();
  });

  it('건수가 이상해도 음수로 새지 않는다', () => {
    expect(scheduledListView({ attempted: true, fetched: true, itemCount: -5 }).tone).toBe('empty');
    expect(scheduledListView({ attempted: true, fetched: true, itemCount: NaN }).tone).toBe('empty');
  });
});
