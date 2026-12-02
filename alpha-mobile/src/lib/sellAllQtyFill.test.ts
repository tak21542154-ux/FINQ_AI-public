import { describe, it, expect } from 'vitest';
import { sellableState, SELLABLE_SCOPE_NOTE, type SellableState } from './sellableQty';
import {
  sellAllQtyFill,
  SELL_ALLQTY_CANNOT,
  sellAllQtyEmptyNote,
  sellAllQtyFractionNote,
  sellAllQtyAllLockedNote,
} from './sellAllQtyFill';

const base = { loading: false, loaded: true, error: null, raw: [], code: '005930', instanceId: 7 };
const mine = (over: Record<string, unknown> = {}) => ({
  stock_code: '005930',
  quantity: 3,
  source: 'instance',
  instance_id: 7,
  asset_class: 'stock',
  ...over,
});
/** 화면이 넘기는 것과 **같은 경로**로 상태를 만든다 — 손으로 지어낸 상태로만 재면 안 된다. */
const stateFrom = (over: Record<string, unknown> = {}): SellableState =>
  sellableState({ ...base, ...over } as Parameters<typeof sellableState>[0]);

describe('sellAllQtyFill — 재지 못한 수는 채우지 않는다(§178)', () => {
  it('계좌를 안 골랐으면 막고, 사유는 그 상태가 이미 말한 것을 그대로 쓴다', () => {
    const s = stateFrom({ instanceId: null });
    const r = sellAllQtyFill(s);
    expect(r.kind).toBe('blocked');
    expect(r.note).toBe(`${SELL_ALLQTY_CANNOT}\n${s.note}`);
  });
  it('조회 전에는 막는다', () => {
    const r = sellAllQtyFill(stateFrom({ loaded: false }));
    expect(r.kind).toBe('blocked');
  });
  it('읽는 중에는 막는다 — 없다고 말하지 않는다', () => {
    const r = sellAllQtyFill(stateFrom({ loading: true }));
    expect(r.kind).toBe('blocked');
    expect(r.note).toContain(SELL_ALLQTY_CANNOT);
  });
  it('조회에 실패했으면 막고 사유·라우트가 그대로 남는다', () => {
    const s = stateFrom({ error: new Error('boom') });
    const r = sellAllQtyFill(s);
    expect(r.kind).toBe('blocked');
    expect(r.note).toContain('/api/account/holdings');
  });
  it('이 계좌 줄이 없으면 막고, 재 본 범위를 함께 말한다', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [] }));
    expect(r.kind).toBe('blocked');
    expect(r.note).toContain(SELLABLE_SCOPE_NOTE);
  });
  it('다른 계좌·누적 장부의 보유는 이 주문으로 팔 수 있는 수가 아니라 안 채운다', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ source: 'account', instance_id: null })] }));
    expect(r.kind).toBe('blocked');
  });
});

describe('sellAllQtyFill — 실제로 읽었을 때', () => {
  it('이 계좌 보유를 그대로 채운다', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ quantity: 12 })] }));
    expect(r).toMatchObject({ kind: 'ready', qty: '12' });
  });
  it('여러 줄이면 합쳐서 채운다', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ quantity: 4 }), mine({ quantity: 6 })] }));
    expect(r).toMatchObject({ kind: 'ready', qty: '10' });
  });
  it('채운 안내는 안내줄이 만든 그 문자열(수+단위)을 그대로 옮긴다', () => {
    const s = stateFrom({ raw: [mine({ quantity: 12 })] });
    const r = sellAllQtyFill(s);
    if (s.kind !== 'have' || r.kind !== 'ready') throw new Error('전제가 깨졌다');
    expect(s.qtyText).toBe('12주');
    expect(r.note).toContain(s.qtyText);
    expect(r.note).toContain(SELLABLE_SCOPE_NOTE);
  });
  it('자산군을 모르는 줄에는 단위를 안 붙인다 — 채우는 수는 그대로다', () => {
    const s = stateFrom({ raw: [mine({ quantity: 12, asset_class: null })] });
    const r = sellAllQtyFill(s);
    if (s.kind !== 'have') throw new Error('전제가 깨졌다');
    expect(s.qtyText).toBe('12');
    expect(r).toMatchObject({ kind: 'ready', qty: '12' });
  });
});

describe('sellAllQtyFill — 잘라서 채우지 않는다', () => {
  it('소수 보유는 막는다 (0.5 를 채우면 0 이 나간다)', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ quantity: 0.5 })] }));
    expect(r).toEqual({ kind: 'blocked', note: sellAllQtyFractionNote(0.5) });
  });
  it('부분 소수도 막는다 (6.99451991 → 6 은 재 본 수가 아니다)', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ quantity: 6.99451991 })] }));
    expect(r.kind).toBe('blocked');
    expect(r.note).toContain('6.99451991');
  });
  it('0 이면 채울 수량이 없다고 말한다', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ quantity: 0 })] }));
    expect(r).toEqual({ kind: 'blocked', note: sellAllQtyEmptyNote(0) });
  });
  it('음수(공매도 잔고 등)도 채우지 않는다', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ quantity: -3 })] }));
    expect(r.kind).toBe('blocked');
  });
});

describe('sellAllQtyFill — 전량은 총 보유가 아니라 팔 수 있는 몫이다(조각 ㋿¹⁹³′ᵃ³‴)', () => {
  it('묶인 수량이 있으면 매도가능을 채운다 — 총 보유를 채우면 증권사가 거절한다', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ quantity: 10, orderable_quantity: 4 })] }));
    expect(r).toMatchObject({ kind: 'ready', qty: '4' });
    expect(r.note).toContain('매도가능 4주');
    expect(r.note).toContain('보유 10주 중 나머지는 이미 주문에 묶여 있습니다');
  });
  it('묶인 것이 없으면 종전 그대로 총 보유를 채우고 문구도 그대로다', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ quantity: 10, orderable_quantity: 10 })] }));
    expect(r).toMatchObject({ kind: 'ready', qty: '10' });
    expect(r.note).toContain('[전량] 이 계좌의 보유 10주 를 수량 칸에 채웠습니다.');
  });
  it('서버가 매도가능을 안 주면 종전 그대로다 — 지어낸 수로 고객을 막지 않는다', () => {
    const r = sellAllQtyFill(stateFrom({ raw: [mine({ quantity: 10 })] }));
    expect(r).toMatchObject({ kind: 'ready', qty: '10' });
    expect(r.note).toContain('[전량] 이 계좌의 보유 10주 를 수량 칸에 채웠습니다.');
  });
  it('전부 묶였으면 막되 보유가 없다고는 말하지 않는다', () => {
    const s = stateFrom({ raw: [mine({ quantity: 10, orderable_quantity: 0 })] });
    const r = sellAllQtyFill(s);
    expect(r.kind).toBe('blocked');
    expect(r.note).toBe(sellAllQtyAllLockedNote('10주'));
    expect(r.note).not.toContain('보유가 없');
  });
  it('매도가능이 정수가 아니면 잘라서 채우지 않는다', () => {
    const r = sellAllQtyFill(
      stateFrom({
        code: 'KRW-BTC',
        raw: [
          mine({ stock_code: 'KRW-BTC', quantity: 1.5, orderable_quantity: 0.5, asset_class: 'crypto' }),
        ],
      }),
    );
    expect(r.kind).toBe('blocked');
    expect(r.note).toBe(sellAllQtyFractionNote(0.5));
  });
});
