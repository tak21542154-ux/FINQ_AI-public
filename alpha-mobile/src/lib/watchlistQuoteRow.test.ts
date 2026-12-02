// 관심종목 줄 판정 — 해외주식이 '무슨 값' 인지 줄마다 밝히는가 (조각 ㉠-9″)

import { describe, it, expect } from 'vitest';
import { usWatchRow, krWatchRow, thrownWatchRow, WATCH_QUOTE_THROWN_NOTE } from './watchlistQuoteRow';

const yahooLive = {
  symbol: 'AAPL', name: 'Apple', price: 241.5, change_pct: 1.2,
  volume: null, source: 'yahoo', market_state: 'REGULAR',
  notice: '실시간 근사',
};

describe('usWatchRow — 통화와 시세 성격을 줄마다 말한다', () => {
  it('장중이면 실시간 근사라고 적고 USD 를 밝힌다', () => {
    const r = usWatchRow('AAPL', yahooLive);
    expect(r.price).toBe(241.5);
    expect(r.changePct).toBe(1.2);
    expect(r.note).toBeUndefined();
    expect(r.sourceNote).toContain('USD');
    expect(r.sourceNote).toContain('실시간 근사');
  });

  it('장마감이면 실시간이라 말하지 않는다', () => {
    const r = usWatchRow('AAPL', { ...yahooLive, market_state: 'CLOSED' });
    expect(r.price).toBe(241.5);
    expect(r.sourceNote).toContain('장마감 최근가');
    expect(r.sourceNote).not.toContain('실시간 근사');
  });

  it('일봉 폴백이면 실시간이 아님을 적는다', () => {
    const r = usWatchRow('AAPL', {
      ...yahooLive, source: 'fdr_daily', market_state: null, volume: 1234,
    });
    expect(r.sourceNote).toContain('일봉 종가');
    expect(r.sourceNote).toContain('실시간 아님');
    expect(r.volume).toBe(1234);
  });

  it('야후 갈래의 거래량 없음(0)은 0 이 아니라 모름으로 둔다', () => {
    expect(usWatchRow('AAPL', yahooLive).volume).toBeNull();
  });

  it('물어본 종목과 다른 종목이 오면 값을 쓰지 않는다', () => {
    const r = usWatchRow('AAPL', { ...yahooLive, symbol: 'MSFT' });
    expect(r.price).toBeNull();
    expect(r.note).toContain('MSFT');
    expect(r.sourceNote).toBeUndefined();
  });

  it('등락률이 없으면 가격도 그리지 않는다 — 0 으로 채우면 보합이라 말하게 된다', () => {
    const r = usWatchRow('AAPL', { ...yahooLive, change_pct: null });
    expect(r.price).toBeNull();
    expect(r.changePct).toBeNull();
  });

  it('값이 없으면 백엔드 사유를 그대로 전한다', () => {
    const r = usWatchRow('AAPL', {
      symbol: 'AAPL', price: null, change_pct: null,
      source: 'fdr_daily', notice: '미국주식 시세 연결 안 됨 (일봉)',
    });
    expect(r.note).toBe('미국주식 시세 연결 안 됨 (일봉)');
  });

  it('응답 자체가 없으면 사유를 지어내지 않는다', () => {
    expect(usWatchRow('AAPL', null).note).toBeTruthy();
  });
});

describe('krWatchRow — 국내주식·코인은 종전 그대로 (출처 줄을 붙이지 않는다)', () => {
  it('값이 오면 그대로 쓴다', () => {
    const r = krWatchRow(
      { price: 75800, change_pct: -0.5, volume: 12_345_678 }, '시세를 받지 못했습니다');
    expect(r).toEqual({ price: 75800, changePct: -0.5, volume: 12_345_678 });
    expect(r.sourceNote).toBeUndefined();
  });

  it('거래량 0 은 "거래 없음" 이 아니라 모름으로 둔다', () => {
    expect(krWatchRow({ price: 100, change_pct: 0, volume: 0 }, 'x').volume).toBeNull();
  });

  it('가격이 없으면 백엔드 사유를, 없으면 기본 문구를 쓴다', () => {
    expect(krWatchRow({ price: null, notice: '국내주식 시세 연결 안 됨' }, 'x').note)
      .toBe('국내주식 시세 연결 안 됨');
    expect(krWatchRow({ price: null }, '시세를 받지 못했습니다').note)
      .toBe('시세를 받지 못했습니다');
  });

  it('등락률이 없어도 국내주식은 가격을 그린다 — 종전 동작을 바꾸지 않는다', () => {
    const r = krWatchRow({ price: 75800, volume: 10 }, 'x');
    expect(r.price).toBe(75800);
    expect(r.changePct).toBeNull();
  });
});

describe('thrownWatchRow — 던져진 회의 사유를 줄에 싣는다 (조각 ᵈʳᵛ-h⁴)', () => {
  it('백엔드가 사유를 말한 회는 그 말을 그대로 붙인다', () => {
    const r = thrownWatchRow(new Error('API Error: 500 — 시세 제공사 응답 없음'));
    expect(r.note).toBe('시세를 불러오지 못했습니다 — 시세 제공사 응답 없음');
    expect(r.price).toBeNull();
  });

  it('세션이 만료된 회는 통신을 의심하게 두지 않는다', () => {
    expect(thrownWatchRow(new Error('세션이 만료되었습니다. 다시 로그인해주세요.')).note)
      .toBe('시세를 불러오지 못했습니다 — 세션이 만료되었습니다. 다시 로그인해주세요.');
  });

  it('서버에 닿지도 못한 회는 영어를 새게 두지 않는다', () => {
    const note = thrownWatchRow(new Error('Network request failed')).note!;
    expect(note.startsWith('시세를 불러오지 못했습니다 — ')).toBe(true);
    expect(note).not.toContain('Network request failed');
  });

  it('상태코드만 아는 회에도 그 단서는 버리지 않는다', () => {
    const note = thrownWatchRow(new Error('API Error: 502')).note!;
    expect(note).toContain('API Error: 502');
    // 줄은 두 줄까지만 보인다 — 한 줄로 잇는다.
    expect(note).not.toContain('\n');
  });

  it('사유를 한 마디도 못 얻으면 종전 문장 그대로다 (§178)', () => {
    expect(thrownWatchRow(undefined).note).toBe(WATCH_QUOTE_THROWN_NOTE);
    expect(WATCH_QUOTE_THROWN_NOTE).toBe('시세를 불러오지 못했습니다');
  });
});
