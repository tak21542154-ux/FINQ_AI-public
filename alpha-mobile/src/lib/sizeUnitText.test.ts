import { describe, it, expect } from 'vitest';
import { sizeUnitText } from './sizeUnitText';
import { strategyRows } from './marketplace';

describe('sizeUnitText (폰)', () => {
  it("해외주식은 'usdt' 필드값이라도 USD 로 말한다 (폰 등록 화면과 같은 표기)", () => {
    expect(sizeUnitText('usdt', 'us_stock')).toBe('USD($)');
  });

  it('글로벌 현물·선물은 그대로 USDT', () => {
    expect(sizeUnitText('usdt', 'spot')).toBe('USDT');
    expect(sizeUnitText('usdt', 'futures')).toBe('USDT');
    expect(sizeUnitText('usdt')).toBe('USDT');
  });

  it('나머지 타입은 종전 표기 그대로', () => {
    expect(sizeUnitText('krw', 'stock')).toBe('원');
    expect(sizeUnitText('krw', 'crypto')).toBe('원');
    expect(sizeUnitText('shares', 'kr_futures')).toBe('계약');
    expect(sizeUnitText('percent_balance', 'stock')).toBe('% (잔고 비율)');
  });

  it('모르는 타입에는 단위를 지어내지 않는다', () => {
    expect(sizeUnitText(undefined)).toBe('');
    expect(sizeUnitText('gold_bar', 'us_stock')).toBe('');
  });
});

// 고객이 실제로 읽는 자리 — 전략마켓 상세(`app/marketplace-detail.tsx` 의 rows/clonedRows).
describe('strategyRows 1회 투입 단위', () => {
  const row = (assetClass: string) =>
    strategyRows({
      asset_class: assetClass,
      entry_size_type: 'usdt',
      entry_size_value: 100,
    }).find((r) => r.label === '1회 투입');

  it('미국주식 전략을 복제하기 직전에 USDT 라고 말하지 않는다', () => {
    expect(row('us_stock')?.value).toBe('100 USD($)');
  });

  it('코인 현물·선물 전략의 표기는 종전 그대로다', () => {
    expect(row('spot')?.value).toBe('100 USDT');
    expect(row('futures')?.value).toBe('100 USDT');
  });
});
