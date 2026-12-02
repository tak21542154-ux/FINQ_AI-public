// 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴ — 계좌 「보유종목」 수량 줄.
// 못박는 것: ① 정수 국내주식 줄은 고치기 전과 같다 ② 소수를 0 으로 지우지 않는다
// ③ 자산군을 모르면 단위를 안 붙인다 ④ 수가 없으면 단위만 남지 않는다.
import { describe, it, expect } from 'vitest';
import { holdingQtyText } from './holdingQtyText';

describe('holdingQtyText', () => {
  it('자산군이 stock 이면 종전 그대로 「주」다', () => {
    expect(holdingQtyText({ quantity: 3, asset_class: 'stock' })).toBe('3주');
    expect(holdingQtyText({ quantity: 1200, asset_class: 'us_stock' })).toBe('1,200주');
  });

  it('코인 소수 보유를 0 으로 지우지 않고, 단위도 「개」다', () => {
    expect(holdingQtyText({ quantity: 0.5, asset_class: 'crypto' })).toBe('0.5개');
    expect(holdingQtyText({ quantity: 0.0001, asset_class: 'crypto' })).toBe('0.0001개');
  });

  it('파생은 「계약」이다', () => {
    expect(holdingQtyText({ quantity: 2, asset_class: 'kr_futures' })).toBe('2계약');
    expect(holdingQtyText({ quantity: 1, asset_class: 'kr_options' })).toBe('1계약');
  });

  it('자산군을 모르는 줄(DB 장부)에는 단위를 안 붙인다 — 「주」로 단정하지 않는다', () => {
    expect(holdingQtyText({ quantity: 3 })).toBe('3');
    expect(holdingQtyText({ quantity: 3, asset_class: null })).toBe('3');
    expect(holdingQtyText({ quantity: 0.5, asset_class: '' })).toBe('0.5');
  });

  it('수가 없으면 빈 문자열 — 단위 한 글자만 떠 있지 않는다', () => {
    expect(holdingQtyText({ asset_class: 'crypto' })).toBe('');
    expect(holdingQtyText({ quantity: null, asset_class: 'crypto' })).toBe('');
    expect(holdingQtyText({ quantity: '3', asset_class: 'stock' })).toBe('');
    expect(holdingQtyText(undefined)).toBe('');
  });

  it('체결 내역과 같은 한 벌을 쓴다 — 큰 수의 천단위 구분이 같다', () => {
    expect(holdingQtyText({ quantity: 1234.5, asset_class: 'crypto' })).toBe('1,234.5개');
  });
});
