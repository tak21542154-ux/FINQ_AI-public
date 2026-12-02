import { describe, it, expect } from 'vitest';
import { moverRow, moversTopNotice, US_MOVERS_NOTICE } from './moverRow';

// 백엔드 `_us_stocks_live()` 가 실제로 주는 모양(`market_dashboard.py:300`).
const yahooLive = {
  symbol: 'NVDA',
  price: 178.19,
  change_pct: 2.31,
  volume: 0,
  source: 'yahoo',
  market_state: 'REGULAR',
};
const yahooClosed = { ...yahooLive, symbol: 'AAPL', price: 241.5, market_state: 'CLOSED' };
const fdrFallback = {
  symbol: 'TSLA',
  price: 412.8,
  change_pct: -1.04,
  volume: 82_913_400,
  source: 'fdr_daily',
};

describe('moverRow — 등락 상위 한 줄 (조각 ㉠-12)', () => {
  describe('미국주식 — 통화도 시세 종류도 없던 자리', () => {
    it('장중이면 USD 와 실시간 근사임을 줄에 적는다', () => {
      const r = moverRow('us_stock', yahooLive);
      expect(r.price).toBe(178.19);
      expect(r.changePct).toBe(2.31);
      expect(r.sourceNote).toBe('USD · 실시간 근사(Yahoo Finance)');
      expect(r.note).toBeUndefined();
    });

    it('장마감이면 지금 값이 아님을 줄에 적는다 — 241.5 가 원으로 읽히던 자리', () => {
      expect(moverRow('us_stock', yahooClosed).sourceNote).toBe(
        'USD · 장마감 최근가(Yahoo Finance)',
      );
    });

    it('Yahoo 가 실패해 일봉으로 채워진 줄은 일봉이라고 말한다', () => {
      // ★맨 위 한 줄이 못 하던 일★ 백엔드 notice 는 바스켓에 하나라도 장중이면
      //   전부에게 「실시간 근사」라 한다. 이 줄은 일봉이다.
      expect(moverRow('us_stock', fdrFallback).sourceNote).toBe('USD · 일봉 종가 · 실시간 아님');
    });

    it('야후 갈래의 거래량 0 은 「거래가 없었다」가 아니라 모름이다', () => {
      expect(moverRow('us_stock', yahooLive).volume).toBeNull();
      expect(moverRow('us_stock', fdrFallback).volume).toBe(82_913_400);
    });

    it('등락률이 없으면 가격도 안 그린다 — 0 으로 채우면 화면이 「보합」이라 말한다', () => {
      const r = moverRow('us_stock', { symbol: 'AAPL', price: 241.5, source: 'yahoo' });
      expect(r.price).toBeNull();
      expect(r.changePct).toBeNull();
      expect(r.note).toBeTruthy();
      expect(r.sourceNote).toBeUndefined();
    });

    it('가격이 0 이하면 사유만 남긴다', () => {
      const r = moverRow('us_stock', { symbol: 'AAPL', price: 0, change_pct: 0, source: 'yahoo' });
      expect(r.price).toBeNull();
      expect(r.note).toBeTruthy();
    });

    it('source 를 못 받은 줄을 실시간이라 부르지 않는다', () => {
      // 지금 백엔드는 두 갈래 모두 source 를 채우지만(yahoo / fdr_daily),
      // 못 받은 회차에 「실시간」이라 말하는 쪽으로 기울면 안 된다.
      const r = moverRow('us_stock', { symbol: 'META', price: 612.3, change_pct: 0.8 });
      expect(r.price).toBe(612.3);
      expect(r.sourceNote).toContain('USD');
      expect(r.sourceNote).not.toContain('실시간 근사');
    });
  });

  describe('국내주식·코인 — 종전과 한 글자도 다르지 않다', () => {
    it('국내주식 줄에는 출처 한 줄을 덧붙이지 않는다', () => {
      const r = moverRow('kr_stock', {
        symbol: '005930',
        price: 75_800,
        change_pct: 1.2,
        volume: 12_345_678,
      });
      expect(r).toEqual({ price: 75_800, changePct: 1.2, volume: 12_345_678 });
    });

    it('코인 줄도 같다', () => {
      const r = moverRow('coin', {
        symbol: 'BTC',
        price: 96_500_000,
        change_pct: -0.4,
        volume: 852_300_000_000,
      });
      expect(r.sourceNote).toBeUndefined();
      expect(r.note).toBeUndefined();
      expect(r.volume).toBe(852_300_000_000);
    });

    it('거래량 0 은 모름이다(국내주식도 같다)', () => {
      expect(moverRow('kr_stock', { symbol: '005930', price: 100, change_pct: 0, volume: 0 }).volume)
        .toBeNull();
    });
  });
});

describe('moversTopNotice — 맨 위 한 줄', () => {
  const backend = '미국주식·지수는 실시간 근사(Yahoo Finance). 참고 정보이며 투자판단은 본인 책임.';

  it('줄마다 출처를 적은 회차에는 맨 위에서 되풀이하지 않는다', () => {
    const rows = [moverRow('us_stock', yahooLive), moverRow('us_stock', fdrFallback)];
    // ★어긋남을 없앤다★ 위 두 줄은 실시간과 일봉이 섞였는데 백엔드 notice 는
    //   둘 다 「실시간 근사」라 부른다.
    expect(moversTopNotice('us_stock', backend, rows)).toBe(US_MOVERS_NOTICE);
  });

  it('옛 서버라 줄에 아무 단서도 못 적었으면 백엔드 말을 그대로 둔다', () => {
    const rows = [moverRow('us_stock', { symbol: 'META', price: 612.3, change_pct: 0.8 })];
    // (이 응답도 판정은 되지만) source 를 못 주는 서버까지 상정한 계약을 못박는다.
    expect(moversTopNotice('us_stock', backend, [{ ...rows[0], sourceNote: undefined }])).toBe(
      backend,
    );
  });

  it('그릴 줄이 하나도 없으면 백엔드 사유를 그대로 둔다', () => {
    expect(moversTopNotice('us_stock', '미국주식 시세 연결 안 됨', [])).toBe(
      '미국주식 시세 연결 안 됨',
    );
  });

  it('국내주식·코인 탭은 한 글자도 바뀌지 않는다', () => {
    expect(moversTopNotice('kr_stock', '국내주식 시세 연결 안 됨', [])).toBe(
      '국내주식 시세 연결 안 됨',
    );
    expect(moversTopNotice('coin', '', [])).toBe('');
  });
});
