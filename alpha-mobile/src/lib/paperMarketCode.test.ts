import { describe, it, expect } from 'vitest';
import {
  nextPaperCode,
  isPaperCodeReady,
  KR_STOCK_DEFAULT_CODE,
  NO_PAPER_CODE_NOTE,
  paperMarketsNote,
  PAPER_MARKETS_ROUTE,
} from './paperMarketCode';
import { quoteFailNote } from './quoteFailNote';

describe('nextPaperCode', () => {
  it('국내주식은 고정표를 쓰므로 기본 종목으로 돌아간다', () => {
    expect(nextPaperCode({ kind: 'kr_stock' })).toBe(KR_STOCK_DEFAULT_CODE);
  });

  it('목록을 받으면 첫 종목을 고른다', () => {
    expect(nextPaperCode({ kind: 'list', items: [{ code: 'KRW-BTC' }, { code: 'KRW-ETH' }] }))
      .toBe('KRW-BTC');
  });

  it('서버가 0건을 주면 종목을 지어내지 않는다', () => {
    expect(nextPaperCode({ kind: 'list', items: [] })).toBe('');
  });

  // ★이 조각이 고친 자리★ 조회가 막히면 이전 시장의 코드가 그대로 남아
  // 코인 계좌에 `005930` 이 전송됐다.
  it('목록 조회가 막히면 이전 시장 코드를 남기지 않고 비운다', () => {
    expect(nextPaperCode({ kind: 'unavailable' })).toBe('');
  });

  it('빈 문자열 코드가 섞여 있어도 그것을 고르지 않는다', () => {
    expect(nextPaperCode({ kind: 'list', items: [{ code: '' }, { code: 'AAPL' }] })).toBe('');
  });
});

describe('isPaperCodeReady', () => {
  it('실제 종목코드는 통과시킨다 — 막는 쪽으로 틀리지 않는다', () => {
    expect(isPaperCodeReady('005930')).toBe(true);
    expect(isPaperCodeReady('KRW-BTC')).toBe(true);
    expect(isPaperCodeReady('BTC-USDT')).toBe(true);
  });

  it('없거나 공백뿐이면 종목이 아니다', () => {
    expect(isPaperCodeReady('')).toBe(false);
    expect(isPaperCodeReady('   ')).toBe(false);
    expect(isPaperCodeReady(null)).toBe(false);
    expect(isPaperCodeReady(undefined)).toBe(false);
  });

  it('안내 문구는 다음 행동을 가리킨다', () => {
    expect(NO_PAPER_CODE_NOTE).toContain('검색창');
  });
});

/* 조각 ㊳¹³ᵇ — 종목 목록 안내가 사유를 못박고 로딩·0건까지 겸하던 자리 */
describe('paperMarketsNote', () => {
  const base = { usesOwnPicker: true, count: 0, searchable: true };

  it('국내주식은 고정 종목표라 이 안내 자체가 없다', () => {
    expect(paperMarketsNote({ ...base, usesOwnPicker: false, state: 'loading' })).toBeNull();
    expect(paperMarketsNote({ ...base, usesOwnPicker: false, state: 'failed' })).toBeNull();
  });

  it('아직 받는 중이면 못 받았다고 말하지 않는다', () => {
    const note = paperMarketsNote({ ...base, state: 'loading' });
    expect(note).toBe('종목 목록을 불러오는 중입니다.');
    expect(note).not.toContain('가져오지 못했습니다');
  });

  it('받아 온 종목이 있으면 상자를 아예 내지 않는다', () => {
    expect(paperMarketsNote({ ...base, state: 'loaded', count: 40 })).toBeNull();
  });

  it('받았는데 0건인 것을 "못 받았다" 로 말하지 않는다', () => {
    const note = paperMarketsNote({ ...base, state: 'loaded', count: 0 })!;
    expect(note).toContain('받았지만');
    expect(note).toContain('0건');
    expect(note).not.toContain('가져오지 못했습니다');
    expect(note).toContain('검색창');
  });

  it('실패하면 받은 사유를 그대로 싣는다 — 거래소를 단정하지 않는다', () => {
    const note = paperMarketsNote({
      ...base,
      state: 'failed',
      failNote: quoteFailNote(PAPER_MARKETS_ROUTE, new Error('인증 만료')),
    })!;
    expect(note).toContain('종목 목록을 가져오지 못했습니다.');
    expect(note).toContain('인증 만료');
    expect(note).toContain('/api/paper-trading/markets');
    // 종전 문구가 못박던 사유 — 어느 갈래인지 모르면서 말하지 않는다.
    expect(note).not.toContain('거래소 공개 API 응답 없음');
  });

  it('검색창이 없는 자산군에는 검색을 권하지 않는다', () => {
    const note = paperMarketsNote({ ...base, state: 'failed', searchable: false, failNote: '사유' })!;
    expect(note).not.toContain('검색창');
  });

  it('사유를 한 마디도 못 얻으면 제목만 남는다 — 지어내지 않는다', () => {
    const note = paperMarketsNote({ ...base, state: 'failed', failNote: null })!;
    expect(note).toBe('종목 목록을 가져오지 못했습니다. 아래 검색창으로 종목을 직접 찾을 수 있습니다.');
  });
});
