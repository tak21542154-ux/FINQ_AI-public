import { describe, it, expect } from 'vitest';
import {
  orderConfirmCapacityWarning,
  CAPACITY_BUY_REJECT,
  CAPACITY_SELL_REJECT,
} from './orderConfirmCapacity';
import type { BuyableState } from './buyableCash';
import type { SellableState } from './sellableQty';
import { maxBuyableQty } from './buyMaxQtyFill';

const noBuy: BuyableState = { kind: 'idle', note: '아직' };
const noSell: SellableState = { kind: 'idle', note: '아직' };

function haveCash(cash: number, fieldNote: string | null = null): BuyableState {
  return {
    kind: 'have',
    note: `매수가능 ${cash}원`,
    cash,
    cashText: `${cash.toLocaleString('ko-KR')}원`,
    fieldNote,
    budgetWord: fieldNote === null ? '매수가능' : '증권사 잔고 (항목 미확인)',
  };
}

function haveQty(qty: number, orderable: number | null = null): SellableState {
  return {
    kind: 'have',
    note: `이 계좌 보유 ${qty}주`,
    qty,
    qtyText: `${qty.toLocaleString()}주`,
    orderable,
    orderableText: orderable === null ? null : `${orderable.toLocaleString()}주`,
  };
}

const base = { price: 10_000, isMarket: false, buyable: noBuy, sellable: noSell };

describe('orderConfirmCapacityWarning — 매수', () => {
  it('매수가능 금액으로 살 수 있는 주수를 넘으면 말한다', () => {
    const cash = 1_000_000;
    const max = maxBuyableQty(cash, 10_000);
    const w = orderConfirmCapacityWarning({
      ...base,
      side: 'buy',
      qty: max + 1,
      buyable: haveCash(cash),
    });
    expect(w).not.toBeNull();
    expect(w).toContain(`최대 ${max.toLocaleString()}주`);
    expect(w).toContain(CAPACITY_BUY_REJECT);
  });

  it('넘지 않으면 아무 말도 하지 않는다 — 종전 확인창 그대로', () => {
    const cash = 1_000_000;
    const max = maxBuyableQty(cash, 10_000);
    expect(
      orderConfirmCapacityWarning({ ...base, side: 'buy', qty: max, buyable: haveCash(cash) }),
    ).toBeNull();
  });

  it('한 주도 못 사는 회에는 [최대] 가 쓰는 그 문장을 그대로 쓴다', () => {
    const w = orderConfirmCapacityWarning({
      ...base,
      side: 'buy',
      qty: 1,
      buyable: haveCash(1_000),
    });
    expect(w).toContain('한 주도 살 수 없습니다');
  });

  it('시장가는 곱할 가격이 없어 견주지 않는다(§178)', () => {
    expect(
      orderConfirmCapacityWarning({
        ...base,
        side: 'buy',
        qty: 999_999,
        isMarket: true,
        buyable: haveCash(1_000),
      }),
    ).toBeNull();
  });

  it('주문가를 아직 안 쳤으면 견주지 않는다', () => {
    expect(
      orderConfirmCapacityWarning({
        ...base,
        side: 'buy',
        qty: 999_999,
        price: 0,
        buyable: haveCash(1_000),
      }),
    ).toBeNull();
  });

  it('매수가능 금액을 못 쟀으면 아무 말도 하지 않는다(겁주지 않는다)', () => {
    for (const st of [
      noBuy,
      { kind: 'loading', note: 'x' } as BuyableState,
      { kind: 'failed', note: 'x' } as BuyableState,
      { kind: 'unknown', note: 'x' } as BuyableState,
    ]) {
      expect(
        orderConfirmCapacityWarning({ ...base, side: 'buy', qty: 999_999, buyable: st }),
      ).toBeNull();
    }
  });

  it('숫자의 이름표를 못 받은 회에는 그 사정을 함께 적는다', () => {
    const w = orderConfirmCapacityWarning({
      ...base,
      side: 'buy',
      qty: 999_999,
      buyable: haveCash(1_000_000, '옛 브리지 사정'),
    });
    expect(w).toContain('옛 브리지 사정');
    expect(w).toContain('증권사 잔고 (항목 미확인)');
  });
});

describe('orderConfirmCapacityWarning — 매도', () => {
  it('보유보다 많으면 말한다', () => {
    const w = orderConfirmCapacityWarning({
      ...base,
      side: 'sell',
      qty: 101,
      sellable: haveQty(100),
    });
    expect(w).toContain('보유는 100주');
    expect(w).toContain('지금 수량은 101주');
    expect(w).toContain(CAPACITY_SELL_REJECT);
  });

  it('보유와 같으면 아무 말도 하지 않는다', () => {
    expect(
      orderConfirmCapacityWarning({ ...base, side: 'sell', qty: 100, sellable: haveQty(100) }),
    ).toBeNull();
  });

  it('매도가능이 총 보유보다 적으면 그쪽과 견준다([전량] 과 같은 갈래)', () => {
    const w = orderConfirmCapacityWarning({
      ...base,
      side: 'sell',
      qty: 50,
      sellable: haveQty(100, 30),
    });
    expect(w).toContain('매도가능은 30주');
    expect(w).toContain('보유 100주');
  });

  it('매도가능 칸을 못 받았으면 총 보유와 견준다 — 지어낸 수로 막지 않는다', () => {
    expect(
      orderConfirmCapacityWarning({ ...base, side: 'sell', qty: 90, sellable: haveQty(100, null) }),
    ).toBeNull();
  });

  it('보유를 못 쟀으면 아무 말도 하지 않는다', () => {
    for (const st of [
      noSell,
      { kind: 'loading', note: 'x' } as SellableState,
      { kind: 'failed', note: 'x' } as SellableState,
      { kind: 'none', note: 'x' } as SellableState,
    ]) {
      expect(
        orderConfirmCapacityWarning({ ...base, side: 'sell', qty: 999, sellable: st }),
      ).toBeNull();
    }
  });

  it('수량이 아직 없으면 견줄 것이 없다', () => {
    expect(
      orderConfirmCapacityWarning({ ...base, side: 'sell', qty: 0, sellable: haveQty(100) }),
    ).toBeNull();
    expect(
      orderConfirmCapacityWarning({ ...base, side: 'buy', qty: NaN, buyable: haveCash(10) }),
    ).toBeNull();
  });
});
