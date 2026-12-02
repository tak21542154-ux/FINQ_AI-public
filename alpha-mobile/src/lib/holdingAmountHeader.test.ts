import { describe, it, expect } from 'vitest';
import {
  HOLDING_AMOUNT_HEADER_BUY,
  HOLDING_AMOUNT_HEADER_ENTRY,
  hasShortHolding,
  holdingAmountHeader,
} from './holdingAmountHeader';

describe('holdingAmountHeader — 숏이 섞인 표에서만 이름이 바뀐다', () => {
  it('숏이 없으면 고치기 전 글자 그대로다', () => {
    expect(holdingAmountHeader([{ stock_code: '005930', position_side: null }])).toBe('매입총액');
    expect(HOLDING_AMOUNT_HEADER_BUY).toBe('매입총액');
  });

  it('방향 필드가 아예 없는 줄(구버전 백엔드·주식·코인)도 종전 그대로다', () => {
    expect(holdingAmountHeader([{ stock_code: 'KRW-BTC' }, { stock_code: '000660' }])).toBe('매입총액');
  });

  it('롱만 있는 표도 종전 그대로다', () => {
    expect(holdingAmountHeader([{ position_side: 'long' }])).toBe('매입총액');
  });

  it('숏이 한 줄이라도 있으면 「진입총액」이다', () => {
    expect(holdingAmountHeader([{ position_side: 'long' }, { position_side: 'short' }])).toBe('진입총액');
    expect(HOLDING_AMOUNT_HEADER_ENTRY).toBe('진입총액');
  });

  it('백엔드가 쓰는 말 그대로 읽는다 — 대소문자·공백은 무시한다', () => {
    expect(holdingAmountHeader([{ position_side: ' SHORT ' }])).toBe('진입총액');
  });

  it('모르는 말은 숏이 아니다(§178 — 지어내지 않는다)', () => {
    expect(holdingAmountHeader([{ position_side: 'sell' }])).toBe('매입총액');
    expect(holdingAmountHeader([{ position_side: 123 }])).toBe('매입총액');
  });

  it('배열이 아니거나 비었으면 종전 그대로다 — 화면이 깨지지 않는다', () => {
    expect(holdingAmountHeader([])).toBe('매입총액');
    expect(holdingAmountHeader(null)).toBe('매입총액');
    expect(holdingAmountHeader(undefined)).toBe('매입총액');
    expect(holdingAmountHeader({ position_side: 'short' })).toBe('매입총액');
  });

  it('null 줄이 섞여도 터지지 않는다', () => {
    expect(hasShortHolding([null, undefined, { position_side: 'short' }])).toBe(true);
    expect(hasShortHolding([null, undefined])).toBe(false);
  });
});
