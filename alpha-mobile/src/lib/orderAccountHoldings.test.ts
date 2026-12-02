import { describe, expect, it } from 'vitest';
import { orderAccountHoldings } from './orderAccountHoldings';
import { SELLABLE_SCOPE_NOTE } from './sellableQty';

const OK = { loading: false, loaded: true, error: null };

function row(over: Record<string, unknown> = {}) {
  return {
    stock_code: '005930',
    quantity: 10,
    source: 'instance',
    instance_id: 1,
    asset_class: 'stock',
    ...over,
  };
}

describe('orderAccountHoldings — 재 보지 못했으면 아무 말도 하지 않는다', () => {
  it('아직 안 두드렸으면 침묵', () => {
    const r = orderAccountHoldings({ ...OK, loaded: false, raw: [row()], code: '005930' });
    expect(r.byId).toEqual({});
    expect(r.scopeNote).toBeNull();
  });

  it('도는 중이면 침묵(예전 응답이 남아 있어도)', () => {
    const r = orderAccountHoldings({ ...OK, loading: true, raw: [row()], code: '005930' });
    expect(r.byId).toEqual({});
    expect(r.scopeNote).toBeNull();
  });

  it('실패했으면 침묵 — 낡은 응답으로 보유를 말하지 않는다', () => {
    const r = orderAccountHoldings({ ...OK, error: new Error('네트워크'), raw: [row()], code: '005930' });
    expect(r.byId).toEqual({});
    expect(r.scopeNote).toBeNull();
  });

  it('종목이 없으면 침묵', () => {
    const r = orderAccountHoldings({ ...OK, raw: [row()], code: '   ' });
    expect(r.byId).toEqual({});
  });

  it('배열이 아닌 응답에도 깨지지 않는다', () => {
    expect(orderAccountHoldings({ ...OK, raw: { detail: 'nope' }, code: '005930' }).byId).toEqual({});
    expect(orderAccountHoldings({ ...OK, raw: null, code: '005930' }).byId).toEqual({});
  });
});

describe('orderAccountHoldings — 잰 계좌만 말한다', () => {
  it('그 종목을 든 계좌에만 줄이 붙는다', () => {
    const r = orderAccountHoldings({
      ...OK,
      code: '005930',
      raw: [row({ instance_id: 7, quantity: 12 }), row({ instance_id: 9, stock_code: '000660' })],
    });
    expect(r.byId[7]).toBe('이 종목 12주 보유');
    // 다른 종목만 든 계좌에는 아무 줄도 없다 — 「0주」라고 하지 않는다.
    expect(r.byId[9]).toBeUndefined();
    expect(r.scopeNote).toBe(SELLABLE_SCOPE_NOTE);
  });

  it('한 계좌에 줄이 여러 개면 더한다', () => {
    const r = orderAccountHoldings({
      ...OK,
      code: '005930',
      raw: [row({ instance_id: 3, quantity: 4 }), row({ instance_id: 3, quantity: 6 })],
    });
    expect(r.byId[3]).toBe('이 종목 10주 보유');
  });

  it('종목 코드는 공백·대소문자를 가리지 않는다', () => {
    const r = orderAccountHoldings({
      ...OK,
      code: 'krw-btc',
      raw: [row({ instance_id: 5, stock_code: ' KRW-BTC ', quantity: 0.5, asset_class: 'crypto' })],
    });
    expect(r.byId[5]).toContain('0.5');
  });

  it('자산군이 섞이면 단위를 붙이지 않는다(넘겨짚지 않는다)', () => {
    const r = orderAccountHoldings({
      ...OK,
      code: '005930',
      raw: [
        row({ instance_id: 2, quantity: 1, asset_class: 'stock' }),
        row({ instance_id: 2, quantity: 1, asset_class: 'crypto' }),
      ],
    });
    expect(r.byId[2]).toBe('이 종목 2 보유');
  });
});

describe('orderAccountHoldings — 근거 없는 줄은 계좌에 갖다 붙이지 않는다', () => {
  it("source='account'(DB 누적 장부)는 세지 않는다", () => {
    const r = orderAccountHoldings({
      ...OK,
      code: '005930',
      raw: [row({ source: 'account', instance_id: null, asset_class: null })],
    });
    expect(r.byId).toEqual({});
    expect(r.scopeNote).toBeNull();
  });

  it('instance_id 가 숫자가 아니면 세지 않는다', () => {
    const r = orderAccountHoldings({
      ...OK,
      code: '005930',
      raw: [row({ instance_id: '7' })],
    });
    expect(r.byId).toEqual({});
  });

  it('수를 못 읽은 줄만 온 계좌는 「보유」라고 적지 않는다', () => {
    const r = orderAccountHoldings({
      ...OK,
      code: '005930',
      raw: [row({ instance_id: 4, quantity: null })],
    });
    expect(r.byId[4]).toBeUndefined();
    expect(r.scopeNote).toBeNull();
  });

  it('잰 계좌가 하나도 없으면 범위 문장도 적지 않는다', () => {
    const r = orderAccountHoldings({ ...OK, code: '005930', raw: [] });
    expect(r).toEqual({ byId: {}, scopeNote: null });
  });
});
