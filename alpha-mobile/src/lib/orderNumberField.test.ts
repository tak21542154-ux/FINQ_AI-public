import { describe, it, expect } from 'vitest';
import {
  sanitizeQtyInput,
  sanitizePriceInput,
  stepQty,
  stepPriceByTick,
  priceTickHint,
  priceOffTickWarning,
  pricePlaceholder,
} from './orderNumberField';

describe('sanitizeQtyInput', () => {
  it('숫자만 남긴다', () => {
    expect(sanitizeQtyInput('12a3주')).toBe('123');
    expect(sanitizeQtyInput('1,000')).toBe('1000');
  });
  it('빈 칸을 0 으로 바꾸지 않는다', () => {
    expect(sanitizeQtyInput('')).toBe('');
    expect(sanitizeQtyInput('주')).toBe('');
  });
  it('앞자리 0 을 지운다', () => {
    expect(sanitizeQtyInput('007')).toBe('7');
    expect(sanitizeQtyInput('0')).toBe('0');
  });
  it('소수점은 수량이 아니다', () => {
    expect(sanitizeQtyInput('1.5')).toBe('15');
  });
});

describe('sanitizePriceInput', () => {
  it('숫자와 소수점 한 개만 남긴다', () => {
    expect(sanitizePriceInput('10,550원')).toBe('10550');
    expect(sanitizePriceInput('1.2.3')).toBe('1.23');
  });
  it('치는 중인 소수점을 지우지 않는다', () => {
    expect(sanitizePriceInput('12.')).toBe('12.');
    expect(sanitizePriceInput('.')).toBe('.');
  });
  it('빈 칸을 0 으로 바꾸지 않는다', () => {
    expect(sanitizePriceInput('')).toBe('');
  });
  it('앞자리 0 을 지운다', () => {
    expect(sanitizePriceInput('0010550')).toBe('10550');
    expect(sanitizePriceInput('0.5')).toBe('0.5');
  });
});

describe('stepQty', () => {
  it('올리고 내린다', () => {
    expect(stepQty('10', 1)).toBe('11');
    expect(stepQty('10', -1)).toBe('9');
  });
  it('바닥은 1 주다', () => {
    expect(stepQty('1', -1)).toBe('1');
  });
  it('빈 칸에서 내리면 숫자를 지어내지 않는다', () => {
    expect(stepQty('', -1)).toBe('');
  });
  it('빈 칸에서 올리면 1 주다', () => {
    expect(stepQty('', 1)).toBe('1');
  });
});

describe('stepPriceByTick — ★이 회차가 고친 병★ 한 걸음은 ±10원이 아니라 호가 한 칸이다', () => {
  it('종전 ±10원 고정이 호가 열 칸을 뛰던 구간(2,000원 미만 = 1원)', () => {
    expect(stepPriceByTick('1500', 1)).toBe('1501');
    expect(stepPriceByTick('1500', -1)).toBe('1499');
  });
  it('종전 ±10원이 한 칸의 1/10 이라 눌러도 호가가 안 바뀌던 구간(50,000~200,000 = 100원)', () => {
    expect(stepPriceByTick('70000', 1)).toBe('70100');
    expect(stepPriceByTick('70000', -1)).toBe('69900');
  });
  it('대역 경계에서 칸을 건너뛰지 않는다 — 20,000원 한 칸 아래는 19,990원이다', () => {
    expect(stepPriceByTick('20000', -1)).toBe('19990');
    expect(stepPriceByTick('20000', 1)).toBe('20050');
  });
  it('어긋난 값은 가는 방향의 가장 가까운 호가에 «붙이기만» 한다(두 걸음 가지 않는다)', () => {
    expect(stepPriceByTick('70155', 1)).toBe('70200');
    expect(stepPriceByTick('70155', -1)).toBe('70100');
  });
  it('빈 칸에서 내리면 0 을 지어내지 않는다', () => {
    expect(stepPriceByTick('', -1)).toBe('');
    expect(stepPriceByTick('.', -1)).toBe('');
  });
  it('빈 칸에서 올리면 가장 낮은 대역의 한 칸(1원)이다 — 10원을 지어내지 않는다', () => {
    expect(stepPriceByTick('', 1)).toBe('1');
  });
  it('소수 시세가 칸에 있어도 원 단위 호가로 걷는다 — ★PC 와 똑같이 판정한다★', () => {
    expect(stepPriceByTick('70150.7', 1)).toBe('70200');
    // ★ⓡ-1ᵇ¹ᵃ′ 로 닫았다 — 옛 계약(1499)을 뒤집는다★ 종전에는 소수를 «먼저 원 단위로
    // 내린» 뒤 한 칸 더 움직여, 1500.5 에서 [-] 를 누르면 가장 가까운 호가인 1500 을
    // 지나쳐 1499 로 갔다. 소수는 호가 위의 값이 아니므로 «가는 방향의 가장 가까운
    // 호가에 붙이는 것» 이 한 걸음이다. PC `krxTick.stepKrxPrice` 와 한 줄까지 같은
    // 함수라 두 기기가 함께 바뀐다.
    expect(stepPriceByTick('1500.5', -1)).toBe('1500');
    expect(stepPriceByTick('1500.5', 1)).toBe('1501');
  });
  it('바닥 아래로 내려가지 않는다', () => {
    expect(stepPriceByTick('1', -1)).toBe('1');
    expect(stepPriceByTick('0', 1)).toBe('1');
  });
});

describe('priceTickHint / priceOffTickWarning', () => {
  it('이 가격대의 호가 단위를 말한다', () => {
    expect(priceTickHint('70000', false)).toBe('이 가격대의 호가 단위: 100원');
    expect(priceTickHint('1500', false)).toBe('이 가격대의 호가 단위: 1원');
  });
  it('시장가면 아무 말도 하지 않는다 — 그 숫자는 주문에 안 쓰인다', () => {
    expect(priceTickHint('70000', true)).toBeNull();
    expect(priceOffTickWarning('70010', true)).toBeNull();
  });
  it('빈 칸에서는 아무 말도 하지 않는다', () => {
    expect(priceTickHint('', false)).toBeNull();
    expect(priceOffTickWarning('', false)).toBeNull();
  });
  it('호가에 맞으면 경고하지 않는다', () => {
    expect(priceOffTickWarning('70100', false)).toBeNull();
  });
  it('어긋나면 가까운 호가를 «둘 다» 적는다 — 한쪽으로 유도하지 않는다', () => {
    const w = priceOffTickWarning('70010', false);
    expect(w).toContain('70,000원 또는 70,100원');
    expect(w).toContain('반려될 수 있습니다');
  });
});

describe('pricePlaceholder', () => {
  it('시세를 못 받았으면 칸 안에서도 그렇게 말한다', () => {
    expect(pricePlaceholder(false)).toBe('시세 없음');
    expect(pricePlaceholder(true)).toBe('가격');
  });
});
