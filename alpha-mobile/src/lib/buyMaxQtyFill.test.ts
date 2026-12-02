import { describe, it, expect } from 'vitest';
import {
  BUY_MAXQTY_CANNOT,
  BUY_MAXQTY_MARKET_NOTE,
  BUY_MAXQTY_NO_PRICE_NOTE,
  BUY_MAXQTY_SCOPE_NOTE,
  buyMaxQtyFill,
  maxBuyableQty,
} from './buyMaxQtyFill';
import {
  CASH_FIELD_ORDERABLE,
  CASH_FIELD_UNNAMED_LABEL,
  CASH_FIELD_UNNAMED_NOTE,
  buyableState,
  cashFieldOtherNote,
  cashFieldQtyNote,
  krwText,
  type BuyableState,
} from './buyableCash';
import { TRADE_FEE_RATE, tradeFee } from './orderConfirmAmounts';

/** 화면이 실제로 만드는 것과 같은 경로로 `have` 를 만든다 — 손으로 지어내지 않는다. */
function have(cash: number, isMock = false): Extract<BuyableState, { kind: 'have' }> {
  const s = buyableState({
    loading: false,
    loaded: true,
    error: null,
    raw: { available_cash: cash, is_mock: isMock, reason: null },
    instanceId: 7,
  });
  if (s.kind !== 'have') throw new Error(`have 가 아니다: ${s.kind}`);
  return s;
}

describe('maxBuyableQty — 수수료까지 얹은 총액이 현금을 넘지 않는다', () => {
  it('딱 나누어떨어지는 금액에서도 수수료 때문에 한 주를 덜 산다', () => {
    // 100,000원 / 10,000원 = 10주지만 10주면 수수료 15원이 붙어 넘친다.
    expect(maxBuyableQty(100_000, 10_000)).toBe(9);
  });

  it('낸 주수의 총액(수수료 포함)은 항상 현금 이하다', () => {
    for (const [cash, price] of [
      [100_000, 10_000],
      [1_000_000, 7_130],
      [37_500, 1_250],
      [9_999_999, 62_400],
      [500_000, 1],
      [1_234_567, 999.5],
    ] as [number, number][]) {
      const q = maxBuyableQty(cash, price);
      const total = q * price + tradeFee(q * price);
      expect(total).toBeLessThanOrEqual(cash);
    }
  });

  it('한 주 더 사면 반드시 넘친다 — 살 수 있는데 덜 채우지 않는다', () => {
    for (const [cash, price] of [
      [100_000, 10_000],
      [1_000_000, 7_130],
      [37_500, 1_250],
      [9_999_999, 62_400],
      [1_234_567, 999.5],
    ] as [number, number][]) {
      const q = maxBuyableQty(cash, price) + 1;
      const total = q * price + tradeFee(q * price);
      expect(total).toBeGreaterThan(cash);
    }
  });

  it('가격이 현금보다 비싸면 0 이다', () => {
    expect(maxBuyableQty(5_000, 10_000)).toBe(0);
  });

  it('현금·가격이 0 이하거나 숫자가 아니면 0 이다', () => {
    expect(maxBuyableQty(0, 10_000)).toBe(0);
    expect(maxBuyableQty(-1, 10_000)).toBe(0);
    expect(maxBuyableQty(100_000, 0)).toBe(0);
    expect(maxBuyableQty(NaN, 10_000)).toBe(0);
    expect(maxBuyableQty(100_000, NaN)).toBe(0);
  });

  it('요율은 확인창과 같은 상수 한 벌을 쓴다', () => {
    expect(TRADE_FEE_RATE).toBe(0.00015);
    expect(tradeFee(100_000)).toBe(15);
  });
});

describe('buyMaxQtyFill — 못 채우면 왜 못 채우는지 말한다', () => {
  it('매수가능 금액을 못 읽었으면 채우지 않고 그 사유를 그대로 옮긴다', () => {
    const idle = buyableState({
      loading: false,
      loaded: false,
      error: null,
      raw: null,
      instanceId: null,
    });
    const r = buyMaxQtyFill({ state: idle, price: 10_000, isMarket: false });
    expect(r.kind).toBe('blocked');
    if (r.kind !== 'blocked') return;
    expect(r.note.startsWith(BUY_MAXQTY_CANNOT)).toBe(true);
    // 사유를 두 벌로 만들지 않는다 — 안내줄이 이미 말한 문장이 그대로 붙는다.
    expect(r.note).toContain(idle.note);
  });

  it('중지된 계좌(서버가 금액을 못 냄)도 채우지 않는다', () => {
    const unknown = buyableState({
      loading: false,
      loaded: true,
      error: null,
      raw: { available_cash: null, reason: 'not_running' },
      instanceId: 7,
    });
    expect(unknown.kind).toBe('unknown');
    const r = buyMaxQtyFill({ state: unknown, price: 10_000, isMarket: false });
    expect(r.kind).toBe('blocked');
  });

  it('시장가는 나눌 가격이 없어 채우지 않는다', () => {
    const r = buyMaxQtyFill({ state: have(1_000_000), price: 10_000, isMarket: true });
    expect(r).toEqual({ kind: 'blocked', note: BUY_MAXQTY_MARKET_NOTE });
  });

  it('지정가인데 가격 칸이 비어 있으면 채우지 않는다', () => {
    for (const price of [0, NaN, -100]) {
      const r = buyMaxQtyFill({ state: have(1_000_000), price, isMarket: false });
      expect(r).toEqual({ kind: 'blocked', note: BUY_MAXQTY_NO_PRICE_NOTE });
    }
  });

  it('한 주도 못 사면 채우지 않고 얼마짜리를 못 사는지 말한다', () => {
    const r = buyMaxQtyFill({ state: have(5_000), price: 10_000, isMarket: false });
    expect(r.kind).toBe('blocked');
    if (r.kind !== 'blocked') return;
    expect(r.note).toContain(krwText(5_000));
    expect(r.note).toContain(krwText(10_000));
  });

  it('읽었으면 주수를 채우고 근거 셋을 남긴다', () => {
    const state = have(1_000_000);
    const r = buyMaxQtyFill({ state, price: 7_130, isMarket: false });
    expect(r.kind).toBe('ready');
    if (r.kind !== 'ready') return;
    expect(r.qty).toBe(String(maxBuyableQty(1_000_000, 7_130)));
    // 채운 수 · 매수가능 금액 · 주문가가 모두 문장에 남는다.
    expect(r.note).toContain(`${r.qty}주`);
    expect(r.note).toContain(state.cashText);
    expect(r.note).toContain(krwText(7_130));
    expect(r.note).toContain('0.015%');
  });

  it('채운 값은 수량 칸이 받는 정수 문자열이다', () => {
    const r = buyMaxQtyFill({ state: have(1_234_567), price: 999.5, isMarket: false });
    expect(r.kind).toBe('ready');
    if (r.kind !== 'ready') return;
    expect(/^[0-9]+$/.test(r.qty)).toBe(true);
    expect(Number(r.qty)).toBe(maxBuyableQty(1_234_567, 999.5));
  });

  it('모의투자 계좌면 안내줄이 만든 그 금액 문자열을 그대로 옮긴다', () => {
    const state = have(1_000_000, true);
    expect(state.note).toContain('모의투자');
    const r = buyMaxQtyFill({ state, price: 10_000, isMarket: false });
    expect(r.kind).toBe('ready');
    if (r.kind !== 'ready') return;
    expect(r.note).toContain(state.cashText);
  });
});

/**
 * 이름표가 온/안 온 계좌를 화면과 **같은 경로**로 만든다.
 * `cash_field_expected: true` 는 키움 브리지 갈래다.
 */
function haveField(cash: number, field: string | null): Extract<BuyableState, { kind: 'have' }> {
  const s = buyableState({
    loading: false,
    loaded: true,
    error: null,
    raw: { available_cash: cash, reason: null, cash_field: field, cash_field_expected: true },
    instanceId: 7,
  });
  if (s.kind !== 'have') throw new Error(`have 가 아니다: ${s.kind}`);
  return s;
}

describe('[최대] 가 무엇을 기준으로 셌는지 자기 입으로 말한다 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ)', () => {
  it('★이름표가 없으면 채운 주수의 기준을 함께 낸다★ 그래도 채우기는 채운다', () => {
    const state = haveField(10_000_000, null);
    const r = buyMaxQtyFill({ state, price: 10_000, isMarket: false });
    expect(r.kind).toBe('ready');
    if (r.kind !== 'ready') return;
    // 주수는 종전과 **같다** — 우리는 진짜 주문가능금액을 모르므로 깎지 않는다(§178).
    expect(r.qty).toBe(String(maxBuyableQty(10_000_000, 10_000)));
    expect(r.note).toContain(CASH_FIELD_UNNAMED_NOTE);
    expect(r.note).toContain('이 수량은 위 「증권사 잔고 (항목 미확인)」 값을 기준으로 계산했습니다.');
    // 종전 문장(수수료 범위)도 그대로 있다.
    expect(r.note).toContain(BUY_MAXQTY_SCOPE_NOTE);
  });

  it('★이름을 확인하지 못한 값을 「매수가능」이라 부르지 않는다★', () => {
    const r = buyMaxQtyFill({ state: haveField(10_000_000, null), price: 10_000, isMarket: false });
    if (r.kind !== 'ready') throw new Error('ready 가 아니다');
    expect(r.note.startsWith(`[최대] ${CASH_FIELD_UNNAMED_LABEL} `)).toBe(true);
    expect(r.note).not.toContain('[최대] 매수가능');
  });

  it('모르는 이름이 오면 받은 이름을 그대로 옮긴다', () => {
    const r = buyMaxQtyFill({ state: haveField(10_000_000, '추정예탁자산'), price: 10_000, isMarket: false });
    if (r.kind !== 'ready') throw new Error('ready 가 아니다');
    expect(r.note).toContain(cashFieldOtherNote('추정예탁자산'));
  });

  it('★이름을 확인한 값이면 종전 문장이 한 글자도 안 바뀐다★', () => {
    const state = haveField(10_000_000, CASH_FIELD_ORDERABLE);
    const r = buyMaxQtyFill({ state, price: 10_000, isMarket: false });
    if (r.kind !== 'ready') throw new Error('ready 가 아니다');
    expect(r.note.startsWith('[최대] 매수가능 ')).toBe(true);
    expect(r.note.endsWith(BUY_MAXQTY_SCOPE_NOTE)).toBe(true);
    expect(cashFieldQtyNote(state.fieldNote)).toBeNull();
  });

  it('★이름표를 다루지 않는 증권사에는 이 말을 한 줄도 붙이지 않는다★', () => {
    const r = buyMaxQtyFill({ state: have(10_000_000), price: 10_000, isMarket: false });
    if (r.kind !== 'ready') throw new Error('ready 가 아니다');
    expect(r.note.endsWith(BUY_MAXQTY_SCOPE_NOTE)).toBe(true);
    expect(r.note).not.toContain('증권사 잔고 (항목 미확인)');
  });

  it('한 주도 못 사는 갈래도 안내줄과 같은 이름으로 부른다', () => {
    const r = buyMaxQtyFill({ state: haveField(5_000, null), price: 10_000, isMarket: false });
    expect(r.kind).toBe('blocked');
    if (r.kind !== 'blocked') return;
    expect(r.note.startsWith(`${CASH_FIELD_UNNAMED_LABEL} `)).toBe(true);
    expect(r.note).not.toContain('매수가능 5,000원');
  });

  it('시장가·가격없음 갈래는 이름표와 무관하게 종전 그대로다', () => {
    const state = haveField(10_000_000, null);
    expect(buyMaxQtyFill({ state, price: 10_000, isMarket: true })).toEqual({
      kind: 'blocked',
      note: BUY_MAXQTY_MARKET_NOTE,
    });
    expect(buyMaxQtyFill({ state, price: 0, isMarket: false })).toEqual({
      kind: 'blocked',
      note: BUY_MAXQTY_NO_PRICE_NOTE,
    });
  });
});
