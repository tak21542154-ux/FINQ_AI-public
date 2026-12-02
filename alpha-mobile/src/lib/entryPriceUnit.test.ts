import { describe, expect, it } from 'vitest';
import { entryPricePlaceholder, entryPriceUnit, entryValueIsPrice } from './entryPriceUnit';

describe('entryPriceUnit — 진입가는 사이즈가 아니라 가격이다', () => {
  it('원화 정산 자산군은 원', () => {
    expect(entryPriceUnit('stock')).toBe('원');
    expect(entryPriceUnit('crypto')).toBe('원');
  });

  it('해외주식은 USD — USDT(코인 스테이블코인)가 아니다', () => {
    expect(entryPriceUnit('us_stock')).toBe('USD($)');
  });

  it('글로벌 현물·선물은 USDT', () => {
    expect(entryPriceUnit('spot')).toBe('USDT');
    expect(entryPriceUnit('futures')).toBe('USDT');
  });

  it('국내 선물·옵션은 통화가 아니라 지수 포인트다', () => {
    expect(entryPriceUnit('kr_futures')).toBe('pt');
    expect(entryPriceUnit('kr_options')).toBe('pt');
  });

  it('모르는 자산군·빈 값은 원(국내 고객이 다수)', () => {
    expect(entryPriceUnit(undefined)).toBe('원');
    expect(entryPriceUnit(null)).toBe('원');
    expect(entryPriceUnit('')).toBe('원');
    expect(entryPriceUnit('what_is_this')).toBe('원');
  });

  it('데스크톱 `dcaPriceUnit` 과 문구가 같다 — 같은 전략을 두 기기가 다르게 말하지 않는다', () => {
    // alpha-desktop/src/lib/dcaPreviewText.test.ts 가 못박은 값 그대로.
    expect([
      entryPriceUnit('kr_futures'),
      entryPriceUnit('kr_options'),
      entryPriceUnit('stock'),
      entryPriceUnit('crypto'),
      entryPriceUnit('us_stock'),
      entryPriceUnit('spot'),
    ]).toEqual(['pt', 'pt', '원', '원', 'USD($)', 'USDT']);
  });
});

describe('entryPricePlaceholder — 자산군마다 자릿수가 다르다', () => {
  it('해외주식에 원화 코인 가격을 예시로 주지 않는다', () => {
    expect(entryPricePlaceholder('us_stock')).toBe('예: 185.32');
    expect(entryPricePlaceholder('us_stock')).not.toContain('91000000');
  });

  it('글로벌 현물·선물은 USDT 자릿수', () => {
    expect(entryPricePlaceholder('spot')).toBe('예: 82150.5');
    expect(entryPricePlaceholder('futures')).toBe('예: 82150.5');
  });

  it('국내주식·코인 원화마켓은 종전 예시를 그대로 쓴다', () => {
    expect(entryPricePlaceholder('stock')).toBe('예: 70000');
    expect(entryPricePlaceholder('crypto')).toBe('예: 91000000');
  });

  it('국내 선물·옵션은 지수 포인트', () => {
    expect(entryPricePlaceholder('kr_futures')).toBe('예: 385.20');
    expect(entryPricePlaceholder('kr_options')).toBe('예: 385.20');
  });

  it('모르는 자산군은 국내주식 예시(종전 기본값과 같다)', () => {
    expect(entryPricePlaceholder(undefined)).toBe('예: 70000');
  });
});

describe('entryValueIsPrice — 지표 파라미터에 통화를 붙이지 않는다', () => {
  it('가격 진입만 참이다', () => {
    expect(entryValueIsPrice('price_below')).toBe(true);
    expect(entryValueIsPrice('price_above')).toBe(true);
  });

  it('RSI 임계·장기 MA 기간은 가격이 아니다', () => {
    expect(entryValueIsPrice('rsi_below')).toBe(false);
    expect(entryValueIsPrice('ma_cross_up')).toBe(false);
  });

  it('값 칸이 없는 진입·조건검색식도 거짓', () => {
    expect(entryValueIsPrice('market')).toBe(false);
    expect(entryValueIsPrice('macd_cross_up')).toBe(false);
    expect(entryValueIsPrice('bb_lower')).toBe(false);
    expect(entryValueIsPrice('finq_condition')).toBe(false);
    expect(entryValueIsPrice(undefined)).toBe(false);
  });
});
