import { describe, it, expect } from 'vitest';
import { orderConfirmAmounts } from './orderConfirmAmounts';

const buy = { side: 'buy' as const, qty: 10, price: 10550, isMarket: false };

describe('orderConfirmAmounts — 지정가 갈래는 종전 그대로', () => {
  it('친 가격을 그대로 곱한다(그 숫자가 실제로 주문에 실린다)', () => {
    const r = orderConfirmAmounts(buy);
    expect(r.priceRow).toEqual({ label: '주문가', value: '10,550원' });
    expect(r.amountRows[0]).toEqual({ label: '주문 금액', value: '105,500원' });
    expect(r.amountRows[1]).toEqual({ label: '수수료 (0.015%)', value: '16원', muted: true });
    expect(r.totalRow).toEqual({ label: '총 매수금액', value: '105,516원' });
    expect(r.note).toBeNull();
  });

  it('매도는 거래세 줄이 붙고 실수령액을 낸다', () => {
    const r = orderConfirmAmounts({ ...buy, side: 'sell' });
    expect(r.amountRows.map((x) => x.label)).toEqual([
      '주문 금액',
      '수수료 (0.015%)',
      '거래세 (0.23%)',
    ]);
    expect(r.totalRow?.label).toBe('실수령액');
    // 105,500 - 16 - 243
    expect(r.totalRow?.value).toBe('105,241원');
  });

  it('시장가 실시세가 있어도 지정가 갈래는 그것을 쓰지 않는다', () => {
    const r = orderConfirmAmounts({ ...buy, quote: 99999 });
    expect(r.priceRow.value).toBe('10,550원');
  });

  it('가격을 안 쳤으면 금액을 만들지 않는다 — 0원을 내지 않는다', () => {
    const r = orderConfirmAmounts({ ...buy, price: 0 });
    expect(r.priceRow.value).toBe('-');
    expect(r.amountRows).toEqual([]);
    expect(r.totalRow).toBeNull();
    expect(r.note).toContain('주문가를 아직 입력하지 않아');
  });
});

describe('orderConfirmAmounts — 시장가는 친 숫자를 곱하지 않는다', () => {
  it('실시세로 곱하고, 친 숫자는 무시한다', () => {
    const r = orderConfirmAmounts({ ...buy, isMarket: true, price: 10550, quote: 12000 });
    expect(r.priceRow).toEqual({ label: '예상 가격 (현재가)', value: '12,000원' });
    expect(r.amountRows[0]).toEqual({ label: '예상 주문 금액', value: '120,000원' });
    expect(r.totalRow?.label).toBe('예상 총 매수금액');
    expect(r.note).toContain('체결 가격이 시장에서 정해집니다');
  });

  it('★종전 결함★ 가격 칸이 빈 채 시장가면 「0원」이 아니라 사유를 낸다', () => {
    const r = orderConfirmAmounts({ ...buy, isMarket: true, price: 0, quote: null });
    expect(r.priceRow).toEqual({ label: '예상 가격', value: '-' });
    expect(r.amountRows).toEqual([]);
    expect(r.totalRow).toBeNull();
    expect(r.note).toContain('현재가를 아직 받지 못했습니다');
    // 0원이라는 말이 어디에도 없어야 한다.
    expect(JSON.stringify(r)).not.toContain('0원');
  });

  it('친 숫자가 있어도 실시세가 없으면 금액을 만들지 않는다', () => {
    const r = orderConfirmAmounts({ ...buy, isMarket: true, price: 10550, quote: null });
    expect(r.amountRows).toEqual([]);
    expect(r.totalRow).toBeNull();
  });

  it('실시세가 0·음수·NaN 이면 못 잰 것으로 본다', () => {
    for (const q of [0, -1, Number.NaN, undefined]) {
      const r = orderConfirmAmounts({ ...buy, isMarket: true, quote: q as number | null });
      expect(r.totalRow).toBeNull();
    }
  });

  it('시장가 매도도 거래세 줄에 「예상」이 붙는다', () => {
    const r = orderConfirmAmounts({ ...buy, side: 'sell', isMarket: true, quote: 12000 });
    expect(r.amountRows.map((x) => x.label)).toEqual([
      '예상 주문 금액',
      '예상 수수료 (0.015%)',
      '예상 거래세 (0.23%)',
    ]);
    expect(r.totalRow?.label).toBe('예상 실수령액');
  });
});

describe('orderConfirmAmounts — 수량', () => {
  it('수량이 0이면 가격은 말하되 금액은 만들지 않는다', () => {
    const r = orderConfirmAmounts({ ...buy, qty: 0 });
    expect(r.priceRow.value).toBe('10,550원');
    expect(r.amountRows).toEqual([]);
    expect(r.note).toContain('수량을 아직 정하지 않아');
  });
});

// ── 곱한 값이 실시간이 아닐 때 (조각 ㉠-8′) ──────────────────────────────────
// 국내주식 호가가 막히면 시세 탭이 일봉 오늘 행의 종가로 현재가를 대신 채운다.
// 그 값을 곱해 놓고 라벨에 「(현재가)」라고 달면 지연된 값을 지금 값이라 말하는 것이다.
describe('orderConfirmAmounts — 대체된 값을 「현재가」라고 단정하지 않는다', () => {
  const market = { side: 'buy' as const, qty: 10, price: 0, isMarket: true, quote: 71900 };

  it('일봉 종가를 곱한 회차는 라벨과 문단이 둘 다 그렇게 적는다', () => {
    const r = orderConfirmAmounts({ ...market, quoteDelayed: true });
    expect(r.priceRow).toEqual({ label: '예상 가격 (일봉 종가)', value: '71,900원' });
    expect(r.note).toContain('일봉 종가');
    expect(r.note).not.toContain('현재가 기준');
    // 금액 계산은 한 줄도 안 바뀐다 — 바뀐 것은 그 수의 출처를 말하는 방식뿐이다.
    expect(r.amountRows[0]).toEqual({ label: '예상 주문 금액', value: '719,000원' });
    expect(r.totalRow).toEqual({ label: '예상 총 매수금액', value: '719,108원' });
  });

  it('실시세 회차는 종전 그대로다', () => {
    const r = orderConfirmAmounts(market);
    expect(r.priceRow.label).toBe('예상 가격 (현재가)');
    expect(r.note).toContain('현재가 기준');
    expect(r.note).not.toContain('일봉');
  });

  it('지정가는 고객이 친 숫자를 곱하므로 이 단서가 붙지 않는다', () => {
    const r = orderConfirmAmounts({ side: 'buy', qty: 10, price: 10550, isMarket: false, quoteDelayed: true });
    expect(r.priceRow.label).toBe('주문가');
    expect(r.note).toBeNull();
  });

  it('곱할 값이 아예 없으면 출처를 말할 것도 없다 — 0원을 만들지 않는다', () => {
    const r = orderConfirmAmounts({ ...market, quote: null, quoteDelayed: true });
    expect(r.priceRow).toEqual({ label: '예상 가격', value: '-' });
    expect(r.amountRows).toEqual([]);
    expect(r.totalRow).toBeNull();
  });
});
