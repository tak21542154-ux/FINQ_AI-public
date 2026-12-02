import { describe, it, expect } from 'vitest';
import { dailyFallbackPrice, stockQuotePatch, type DailyCandleLike } from './stockQuoteFallback';

const today = (over: Partial<DailyCandleLike> = {}): DailyCandleLike => ({
  open: 71000, high: 72500, low: 70800, close: 71900, volume: 12_345_678, ...over,
});

describe('dailyFallbackPrice', () => {
  it('오늘 행이 있으면 그 종가를 현재가 대신 쓴다', () => {
    expect(dailyFallbackPrice(today())).toBe(71900);
  });

  it('오늘 행이 없으면 null — 어제 종가를 오늘 현재가라 하지 않는다', () => {
    expect(dailyFallbackPrice(undefined)).toBeNull();
  });

  it('0·음수·NaN 은 값을 받은 적 없는 것과 같다', () => {
    expect(dailyFallbackPrice(today({ close: 0 }))).toBeNull();
    expect(dailyFallbackPrice(today({ close: -1 }))).toBeNull();
    expect(dailyFallbackPrice(today({ close: NaN }))).toBeNull();
    expect(dailyFallbackPrice(today({ close: Infinity }))).toBeNull();
  });
});

describe('stockQuotePatch', () => {
  it('전일종가로 등락과 등락률을 낸다', () => {
    const p = stockQuotePatch(71900, 70000, today());
    expect(p.price).toBe(71900);
    expect(p.change).toBe(1900);
    expect(p.changePct).toBeCloseTo((1900 / 70000) * 100, 10);
    expect(p.base).toBe(70000);
  });

  it('내림세도 그대로 (부호를 잃지 않는다)', () => {
    const p = stockQuotePatch(69000, 70000, today());
    expect(p.change).toBe(-1000);
    expect(p.changePct).toBeCloseTo((-1000 / 70000) * 100, 10);
  });

  it('전일종가를 모르면 등락을 추정하지 않는다', () => {
    const p = stockQuotePatch(71900, 0, today());
    expect(p.change).toBe(0);
    expect(p.changePct).toBe(0);
    expect(p.base).toBeUndefined();
  });

  it('오늘 행이 없으면 시고저·거래량을 지어내지 않는다', () => {
    const p = stockQuotePatch(71900, 70000, undefined);
    expect(p.open).toBeUndefined();
    expect(p.high).toBeUndefined();
    expect(p.low).toBeUndefined();
    expect(p.volume).toBe(0);
  });

  it('★호가가 살았을 때와 막혔을 때가 같은 규칙이다★ 같은 현재가면 같은 값이 나온다', () => {
    // 호가 성공(현재가 71900) 과 호가 실패 → 일봉 종가 71900 은 등락이 갈리면 안 된다.
    const t = today({ close: 71900 });
    const viaOrderbook = stockQuotePatch(71900, 70000, t);
    const viaDaily = stockQuotePatch(dailyFallbackPrice(t)!, 70000, t);
    expect(viaDaily).toEqual(viaOrderbook);
  });
});
