import { describe, it, expect } from 'vitest';
import { executedQtyUnit, executedQtyWithUnit } from './executedQtyUnit';

describe('executedQtyUnit — 서버가 말한 자산군만 단위가 된다', () => {
  it('국내주식·해외주식은 「주」다', () => {
    expect(executedQtyUnit('stock')).toBe('주');
    expect(executedQtyUnit('us_stock')).toBe('주');
  });

  it('국내 선물·옵션은 「계약」이다', () => {
    expect(executedQtyUnit('kr_futures')).toBe('계약');
    expect(executedQtyUnit('kr_options')).toBe('계약');
  });

  it('코인(현물·선물)은 「개」다 — 이 조각이 없애는 거짓이 여기였다', () => {
    expect(executedQtyUnit('crypto')).toBe('개');
    expect(executedQtyUnit('spot')).toBe('개');
    expect(executedQtyUnit('futures')).toBe('개');
  });

  it('대소문자·공백은 서버가 흘리는 대로 와도 같은 단위다', () => {
    expect(executedQtyUnit(' Crypto ')).toBe('개');
    expect(executedQtyUnit('STOCK')).toBe('주');
  });

  it('★모르면 단위를 지어내지 않는다(§178)★ DB 장부 줄은 자산군이 없다', () => {
    expect(executedQtyUnit(null)).toBe('');
    expect(executedQtyUnit(undefined)).toBe('');
    expect(executedQtyUnit('')).toBe('');
    expect(executedQtyUnit('   ')).toBe('');
    expect(executedQtyUnit(3)).toBe('');
    expect(executedQtyUnit({ asset_class: 'stock' })).toBe('');
  });
});

describe('executedQtyWithUnit', () => {
  it('국내주식 정수 줄은 고치기 전과 글자가 같다', () => {
    expect(executedQtyWithUnit('3', 'stock')).toBe('3주');
    expect(executedQtyWithUnit('1,200', 'stock')).toBe('1,200주');
  });

  it('코인 소수 체결은 「0.5개」다 — 「0.5주」가 아니다', () => {
    expect(executedQtyWithUnit('0.5', 'crypto')).toBe('0.5개');
    expect(executedQtyWithUnit('6.99451991', 'futures')).toBe('6.99451991개');
  });

  it('자산군을 모르는 줄은 수만 적는다', () => {
    expect(executedQtyWithUnit('0.5', null)).toBe('0.5');
    expect(executedQtyWithUnit('3', undefined)).toBe('3');
  });

  it('★수가 없으면 단위만 남지 않는다★ 「개」 한 글자가 떠 있으면 안 된다', () => {
    expect(executedQtyWithUnit('', 'crypto')).toBe('');
    expect(executedQtyWithUnit('', null)).toBe('');
  });
});
