import { describe, it, expect } from 'vitest';
import {
  coinPriceFractionDigits,
  formatCoinPrice,
  usdtPriceFractionDigits,
  formatCoinPriceIn,
  coinPriceCurrency,
} from './coinPriceText';

/**
 * ★이 회차가 없앤 것★ 폰 종목 헤더가 `toLocaleString()` 맨몸이라 소수 3자리에서
 * 잘렸다. 아래 '수정 전' 값들은 `node` 로 직접 확인한 것이다(2026-08-28).
 */
describe('수정 전 맨몸 toLocaleString 이 지우던 값', () => {
  it('PEPE 0.00000393 은 맨몸으로는 0 이었다', () => {
    expect((0.00000393).toLocaleString()).toBe('0');
    expect(formatCoinPriceIn(0.00000393, 'USDT')).toBe('0.00000393');
  });

  it('SHIB 0.0000075 도 맨몸으로는 0 이었다', () => {
    expect((0.0000075).toLocaleString()).toBe('0');
    expect(formatCoinPriceIn(0.0000075, 'USDT')).toBe('0.0000075');
  });
});

describe('usdtPriceFractionDigits — 유효숫자 6자리', () => {
  it('큰 값도 소수를 지우지 않는다', () => {
    expect(formatCoinPriceIn(80184.65, 'USDT')).toBe('80,184.65');
    expect(formatCoinPriceIn(108.98, 'USDT')).toBe('108.98');
  });

  it('없는 자리를 채우지 않는다', () => {
    expect(formatCoinPriceIn(80250, 'USDT')).toBe('80,250');
  });

  it('자릿수는 2 이상 8 이하다', () => {
    expect(usdtPriceFractionDigits(1234567)).toBe(2);
    expect(usdtPriceFractionDigits(0.00000001)).toBe(8);
    expect(usdtPriceFractionDigits(0)).toBe(2);
    expect(usdtPriceFractionDigits(NaN)).toBe(2);
  });

  it('음수는 크기로 본다 — 전일대비가 음수로 온다', () => {
    expect(formatCoinPriceIn(-0.00000012, 'USDT')).toBe('-0.00000012');
  });
});

describe('KRW 경로는 데스크톱 표 그대로다', () => {
  it('BTT 0.000401 을 0 으로 지우지 않는다', () => {
    expect(coinPriceFractionDigits(0.000401)).toBe(7);
    expect(formatCoinPrice(0.000401)).toBe('0.000401');
    expect(formatCoinPriceIn(0.000401, 'KRW')).toBe('0.000401');
  });

  it('억대 원화는 소수부가 없다', () => {
    expect(formatCoinPriceIn(110997000, 'KRW')).toBe('110,997,000');
  });

  it('값을 못 받으면 지어내지 않고 - 를 낸다', () => {
    expect(formatCoinPriceIn(null, 'KRW')).toBe('-');
    expect(formatCoinPriceIn(undefined, 'USDT')).toBe('-');
    expect(formatCoinPriceIn(Number.NaN, 'USDT')).toBe('-');
  });
});

describe('coinPriceCurrency — 코인이 아닌 자산군은 손대지 않는다', () => {
  it('코인 KR 은 KRW, 글로벌 현물·선물은 USDT', () => {
    expect(coinPriceCurrency('crypto')).toBe('KRW');
    expect(coinPriceCurrency('spot')).toBe('USDT');
    expect(coinPriceCurrency('futures')).toBe('USDT');
  });

  it('주식은 null — 호출부가 기존 표기를 그대로 쓴다', () => {
    expect(coinPriceCurrency('stock')).toBeNull();
    expect(coinPriceCurrency('us_stock')).toBeNull();
  });
});
