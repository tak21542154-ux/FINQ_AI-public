import { describe, it, expect } from 'vitest';
import { judgeUsQuote, US_ORDERBOOK_NOTE, US_QUOTE_FAIL_NOTE } from './usStockQuote';

// 폰 시세 탭 해외주식 갈래 — `/api/market/quote?asset=us_stock` 응답 판정.
// 백엔드 `market_dashboard.market_quote` 의 us_stock 갈래가 내는 모양 그대로 잰다.

describe('judgeUsQuote — 값이 있을 때', () => {
  it('Yahoo 장중이면 실시세로 본다', () => {
    const v = judgeUsQuote('AAPL', {
      symbol: 'AAPL', name: 'Apple', price: 241.5, change_pct: 1.25,
      volume: null, source: 'yahoo', market_state: 'REGULAR',
      notice: '미국주식·지수는 실시간 근사(Yahoo Finance).',
    });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.price).toBe(241.5);
    expect(v.changePct).toBe(1.25);
    expect(v.priceSource).toBe('realtime');
    expect(v.priceNote).toContain('USD');
    expect(v.priceNote).toContain('실시간 근사');
  });

  it('프리·애프터마켓도 거래 진행이라 실시세다 (백엔드 _YAHOO_LIVE_STATES 와 같은 집합)', () => {
    for (const st of ['PRE', 'POST', 'PREPRE', 'POSTPOST']) {
      const v = judgeUsQuote('TSLA', {
        symbol: 'TSLA', price: 400, change_pct: -2, source: 'yahoo', market_state: st,
      });
      expect(v.ok && v.priceSource).toBe('realtime');
    }
  });

  it('★장마감이면 실시세라 하지 않는다★ — 최근가라고 적는다', () => {
    const v = judgeUsQuote('MSFT', {
      symbol: 'MSFT', price: 500.1, change_pct: 0.4, source: 'yahoo', market_state: 'CLOSED',
    });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.priceSource).toBe('delayed');
    expect(v.priceNote).toContain('장마감 최근가');
  });

  it('marketState 를 모르면 실시간이라 단정하지 않는다', () => {
    const v = judgeUsQuote('NVDA', { symbol: 'NVDA', price: 180, change_pct: 1, source: 'yahoo' });
    expect(v.ok && v.priceSource).toBe('delayed');
  });

  it('★FDR 일봉 폴백은 일봉 종가라고 적는다★', () => {
    const v = judgeUsQuote('AMZN', {
      symbol: 'AMZN', price: 230, change_pct: 0.8, volume: 1234,
      source: 'fdr_daily', notice: '미국주식·지수는 일봉 종가 기준(실시간 아님…).',
    });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.priceSource).toBe('delayed');
    expect(v.priceNote).toContain('일봉 종가');
    expect(v.priceNote).toContain('실시간 아님');
    expect(v.volume).toBe(1234);
  });

  it('등락 금액은 코인 갈래와 같은 규칙으로 되짚는다', () => {
    // 100 에서 +25% 면 전일종가 80, 대비 +20. 1000 미만이라 소수 2자리.
    const v = judgeUsQuote('X', { symbol: 'X', price: 100, change_pct: 25, source: 'yahoo' });
    expect(v.ok && v.change).toBe(20);
    // 1000 이상은 정수로 반올림한다(국내주식·코인과 같다).
    const w = judgeUsQuote('Y', { symbol: 'Y', price: 2000, change_pct: 25, source: 'yahoo' });
    expect(w.ok && w.change).toBe(400);
  });

  it('거래량을 모르면(null) 0 이다 — 화면이 그때 "-" 를 그린다', () => {
    const v = judgeUsQuote('AAPL', {
      symbol: 'AAPL', price: 241.5, change_pct: 1, volume: null, source: 'yahoo',
      market_state: 'REGULAR',
    });
    expect(v.ok && v.volume).toBe(0);
  });

  it('심볼 대소문자·공백은 같은 종목으로 본다', () => {
    const v = judgeUsQuote('  aapl ', {
      symbol: 'AAPL', price: 1, change_pct: 0, source: 'yahoo', market_state: 'REGULAR',
    });
    expect(v.ok).toBe(true);
  });
});

describe('judgeUsQuote — 안 그리는 경우 (§178)', () => {
  it('★다른 종목의 시세가 오면 안 쓴다★', () => {
    const v = judgeUsQuote('AAPL', { symbol: 'MSFT', price: 500, change_pct: 1, source: 'yahoo' });
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.reason).toContain('AAPL');
    expect(v.reason).toContain('MSFT');
  });

  it('price=null 이면 백엔드가 준 사유를 그대로 전한다', () => {
    const v = judgeUsQuote('ZZZZ', {
      symbol: 'ZZZZ', price: null, change_pct: null, source: 'fdr_daily',
      notice: '미국주식 시세 연결 안 됨 (일봉)',
    });
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.reason).toBe('미국주식 시세 연결 안 됨 (일봉)');
  });

  it('사유가 없으면 아는 것 하나만 말한다 — 지어내지 않는다', () => {
    const v = judgeUsQuote('ZZZZ', { symbol: 'ZZZZ', price: null });
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.reason).toBe(US_QUOTE_FAIL_NOTE);
  });

  it('0 이하·비수치 가격은 값으로 치지 않는다', () => {
    for (const price of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(judgeUsQuote('A', { symbol: 'A', price, change_pct: 1 }).ok).toBe(false);
    }
  });

  it('★등락률이 없으면 가격도 안 그린다★ 0 으로 채우면 「보합」이라 말하게 된다', () => {
    const v = judgeUsQuote('AAPL', {
      symbol: 'AAPL', price: 241.5, change_pct: null, source: 'yahoo', market_state: 'REGULAR',
    });
    expect(v.ok).toBe(false);
  });

  it('응답 자체가 없으면 실패다', () => {
    expect(judgeUsQuote('AAPL', null).ok).toBe(false);
    expect(judgeUsQuote('AAPL', undefined).ok).toBe(false);
  });
});

describe('호가 안내', () => {
  it('없는 것을 "준비 중" 이라 하지 않는다', () => {
    expect(US_ORDERBOOK_NOTE).toContain('호가 소스가 없습니다');
    expect(US_ORDERBOOK_NOTE).not.toContain('준비 중');
  });
});
