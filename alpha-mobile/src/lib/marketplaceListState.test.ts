import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  marketplaceListView,
  marketplaceFailNote,
  MARKETPLACE_ROUTE,
  MARKETPLACE_STALE_TITLE,
} from './marketplaceListState';
import { DEFAULT_QUOTE_FAIL_HINT } from './quoteFailNote';

// 실제로 `src/api/client.ts` 가 던지는 말들 (client.ts:95·143·146·158)
const AUTH = new Error('인증 만료');
const COLD = new Error(
  '서버가 응답하지 않습니다 (110초 대기). 무료 플랜 서버가 절전에서 깨어나는 중일 수 있습니다.',
);
const DETAIL500 = new Error('API Error: 500 — 템플릿 목록을 읽지 못했습니다');
const NETWORK = new Error('Network request failed');

describe('marketplaceListView — 전략마켓 목록이 무엇을 그리나', () => {
  // ★이 회차가 고친 병★ 여태는 [더 보기] 가 한 번 실패하면 `error` 분기가
  // 카드 렌더를 통째로 대체해, 읽던 20개와 스크롤 위치가 함께 사라졌다.
  it('[더 보기] 가 실패해도 이미 읽은 카드를 지우지 않는다', () => {
    const v = marketplaceListView({ itemCount: 20, loading: false, error: NETWORK });
    expect(v.stage).toBe('list');
  });

  it('당겨서 새로고침이 실패해도 목록이 남는다', () => {
    const v = marketplaceListView({ itemCount: 7, loading: false, error: COLD });
    expect(v.stage).toBe('list');
  });

  // §178 — 목록을 남긴다고 실패를 숨기는 것은 아니다. 띠로 사유를 그대로 낸다.
  it('목록을 남기되 실패를 띠로 알린다 — 조용히 삼키지 않는다', () => {
    const v = marketplaceListView({ itemCount: 20, loading: false, error: DETAIL500 });
    expect(v.stale?.title).toBe(MARKETPLACE_STALE_TITLE);
    expect(v.stale?.note).toContain('템플릿 목록을 읽지 못했습니다');
    expect(v.stale?.note).toContain(MARKETPLACE_ROUTE.path);
  });

  it('실패가 없으면 띠를 붙이지 않는다', () => {
    const v = marketplaceListView({ itemCount: 20, loading: false, error: null });
    expect(v.stage).toBe('list');
    expect(v.stale).toBeNull();
  });

  // 세션 만료와 통신 두절은 고객이 할 일이 다르다 — 받은 말을 그대로 전한다.
  it('사유를 통신 문제 한 마디로 뭉개지 않는다', () => {
    const v = marketplaceListView({ itemCount: 3, loading: false, error: AUTH });
    expect(v.stale?.note).toContain('인증 만료');
    const cold = marketplaceListView({ itemCount: 3, loading: false, error: COLD });
    expect(cold.stale?.note).toContain('절전에서 깨어나는 중');
  });

  // 필터를 바꾼 직후엔 손에 든 카드가 '다른 질문의 답' 이다. 화면이 비우고 오므로
  // 옛 카드에 새 필터칩이 씌워지는 일이 없다.
  it('첫 페이지 재조회 중에는 스켈레톤이 먼저다 — 옛 답을 새 필터 아래 두지 않는다', () => {
    const v = marketplaceListView({ itemCount: 20, loading: true, error: null });
    expect(v.stage).toBe('loading');
    expect(v.stale).toBeNull();
  });

  it('그릴 카드가 없고 조회가 막혔으면 실패다', () => {
    const v = marketplaceListView({ itemCount: 0, loading: false, error: NETWORK });
    expect(v.stage).toBe('failed');
    // 실패가 본문이라 띠를 겹쳐 두 번 말하지 않는다.
    expect(v.stale).toBeNull();
  });

  // 읽었는데 0건인 것과 못 읽은 것은 다르다 — 기다려서 될 일인지가 갈린다.
  it('조회는 됐는데 0건이면 빈 목록이다 — 실패로 뭉개지 않는다', () => {
    const v = marketplaceListView({ itemCount: 0, loading: false, error: null });
    expect(v.stage).toBe('empty');
  });
});

describe('marketplaceFailNote — 실패 본문의 사유', () => {
  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const note = marketplaceFailNote(NETWORK);
    expect(note).toContain(NETWORK_FAIL_TEXT);
    expect(note).not.toContain('Network request failed');
  });

  it('사유를 한 마디도 못 얻으면 기존 문구를 앞세우고 기술 문자열은 뒤로 내린다', () => {
    const note = marketplaceFailNote(new Error('API Error: 500'));
    expect(note).toContain(DEFAULT_QUOTE_FAIL_HINT);
    expect(note).toContain('API Error: 500');
  });

  it('어느 라우트가 막혔는지 붙인다', () => {
    expect(marketplaceFailNote(AUTH)).toContain(MARKETPLACE_ROUTE.path);
  });
});
