import { describe, it, expect } from 'vitest';
import {
  ORDER_KINDS,
  orderKindLabel,
  orderKindIsMarket,
  orderKindOptions,
  pickOrderKind,
} from './orderKindChoice';

describe('orderKindLabel — 라벨은 전송값에서 파생된다', () => {
  it('★이 회차가 고친 병★ 시장가로 나갈 주문을 「지정가」라고 부르지 않는다', () => {
    expect(orderKindLabel(true)).toBe('시장가');
  });

  it('지정가는 지정가다', () => {
    expect(orderKindLabel(false)).toBe('지정가');
  });

  it('전송값과 라벨은 왕복해도 어긋나지 않는다', () => {
    for (const kind of ORDER_KINDS) {
      expect(orderKindLabel(orderKindIsMarket(kind))).toBe(kind);
    }
  });
});

describe('orderKindOptions — 지금 켜진 것이 목록에서 보인다', () => {
  it('시장가일 때 시장가에 표시가 남는다', () => {
    const opts = orderKindOptions(true);
    expect(opts.map((o) => o.kind)).toEqual(['지정가', '시장가']);
    expect(opts.find((o) => o.kind === '시장가')).toMatchObject({
      current: true,
      label: '시장가 (현재)',
    });
    expect(opts.find((o) => o.kind === '지정가')).toMatchObject({
      current: false,
      label: '지정가',
    });
  });

  it('지정가일 때는 지정가에 표시가 남는다', () => {
    const opts = orderKindOptions(false);
    expect(opts.filter((o) => o.current).map((o) => o.kind)).toEqual(['지정가']);
    expect(opts.find((o) => o.kind === '지정가')?.label).toBe('지정가 (현재)');
  });

  it('현재 표시는 언제나 한 개다 — 둘 다 켜져 보이면 안 된다', () => {
    for (const isMarket of [true, false]) {
      expect(orderKindOptions(isMarket).filter((o) => o.current)).toHaveLength(1);
    }
  });
});

describe('pickOrderKind — 무엇이 바뀌고 무엇을 말하는가', () => {
  it('같은 것을 다시 고르면 아무것도 바뀌지 않고 말도 없다', () => {
    expect(pickOrderKind({ kind: '지정가', isMarket: false, price: '71500' })).toEqual({
      isMarket: false,
      changed: false,
      note: null,
    });
    expect(pickOrderKind({ kind: '시장가', isMarket: true, price: '' })).toEqual({
      isMarket: true,
      changed: false,
      note: null,
    });
  });

  it('지정가 → 시장가: 친 가격이 있으면 그 값이 안 쓰인다고 말한다', () => {
    const r = pickOrderKind({ kind: '시장가', isMarket: false, price: '71500' });
    expect(r.isMarket).toBe(true);
    expect(r.changed).toBe(true);
    expect(r.note).toContain('71,500원');
    expect(r.note).toContain('주문에 쓰이지 않고');
  });

  it('★§178★ 가격 칸이 비었으면 쓰이지 않을 값이 없으므로 말을 만들지 않는다', () => {
    expect(pickOrderKind({ kind: '시장가', isMarket: false, price: '' }).note).toBeNull();
    expect(pickOrderKind({ kind: '시장가', isMarket: false, price: '   ' }).note).toBeNull();
  });

  it('0·음수·글자는 가격이 아니다 — 없는 값을 안내에 싣지 않는다', () => {
    for (const price of ['0', '-100', 'abc', 'NaN']) {
      const r = pickOrderKind({ kind: '시장가', isMarket: false, price });
      expect(r.isMarket).toBe(true);
      expect(r.note).toBeNull();
    }
  });

  it('시장가 → 지정가: 가격이 비어도 여기서 말하지 않는다(orderBlockReason 이 막는다)', () => {
    expect(pickOrderKind({ kind: '지정가', isMarket: true, price: '' })).toEqual({
      isMarket: false,
      changed: true,
      note: null,
    });
  });

  it('시장가 → 지정가는 방금 친 가격을 근거로 잔소리하지 않는다', () => {
    expect(pickOrderKind({ kind: '지정가', isMarket: true, price: '71500' }).note).toBeNull();
  });

  it('소수 가격도 자리를 반올림하지 않고 그대로 말한다', () => {
    const r = pickOrderKind({ kind: '시장가', isMarket: false, price: '1234.56' });
    expect(r.note).toContain('1,234.56원');
  });
});
