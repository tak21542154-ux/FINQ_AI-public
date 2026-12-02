// 조각 ⓟ¹ — 폰 [정정] 을 «보내기 직전에» 다시 재는 관문.
// 이 관문이 앓아선 안 되는 병은 셋이다:
//   ① 재 보지도 않고 막는 것(§178 — 못 잰 회에는 서버가 판정하게 둔다)
//   ② 달라진 것을 못 보고 옛 값을 실계좌로 보내는 것
//   ③ 달라졌다고 «새 값으로 대신» 고쳐 보내는 것(고객이 본 것과 다른 주문이 나간다)

import { describe, it, expect } from 'vitest';
import { modifyRecheck, MODIFY_RECHECK_GONE, MODIFY_RECHECK_TAIL } from './modifyRecheck';
import { pendingListState, pendingRowFor, type PendingListState } from './pendingOrdersView';
import type { ModifyBody } from './modifyPendingOrder';

const RAW = {
  order_number: 'ORD000123456789',
  stock_code: '005930',
  stock_name: '삼성전자',
  order_type: 'sell',
  order_price: 71500,
  order_quantity: 10,
  executed_quantity: 3,
};

/** 실제 화면이 쓰는 그 함수로 상태를 만든다 — 테스트가 자기만의 모양을 짓지 않는다. */
const listWith = (over: Record<string, unknown> = {}): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [{ ...RAW, ...over }] });
const listEmpty = (): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [] });
const listFailed = (): PendingListState =>
  pendingListState({ loading: false, loaded: false, error: new Error('x'), raw: null });

const rowOf = (list: PendingListState) => pendingRowFor(list, RAW.order_number) ?? null;

const BODY: ModifyBody = {
  order_number: RAW.order_number,
  new_price: 71000,
  new_quantity: 10,
};

describe('modifyRecheck — 못 잰 회에는 막지 않는다(§178)', () => {
  it('다시 재지 못했으면(after=null) 그대로 보낸다', () => {
    expect(modifyRecheck({ before: rowOf(listWith()), body: BODY, after: null })).toEqual({
      kind: 'send',
    });
  });

  it('다시 재려다 실패했으면(조회 실패) 그대로 보낸다 — 서버가 404 로 판정한다', () => {
    expect(modifyRecheck({ before: rowOf(listWith()), body: BODY, after: listFailed() }).kind).toBe(
      'send',
    );
  });

  it('아무것도 안 달라졌으면 보낸다', () => {
    expect(modifyRecheck({ before: rowOf(listWith()), body: BODY, after: listWith() })).toEqual({
      kind: 'send',
    });
  });
});

describe('modifyRecheck — 그 사이 달라졌으면 보내지 않는다', () => {
  it('목록에서 사라졌으면(전량 체결·취소) 막고, 이유를 하나로 단정하지 않는다', () => {
    const r = modifyRecheck({ before: rowOf(listWith()), body: BODY, after: listEmpty() });
    expect(r).toEqual({ kind: 'stop', note: MODIFY_RECHECK_GONE });
    expect(MODIFY_RECHECK_GONE).toContain('전량 체결됐거나 취소된');
    expect(MODIFY_RECHECK_GONE).toContain('정정을 보내지 않았습니다');
  });

  it('체결량이 늘었으면 막고, 전 → 후를 적는다', () => {
    const r = modifyRecheck({
      before: rowOf(listWith()),
      body: BODY,
      after: listWith({ executed_quantity: 6 }),
    });
    expect(r.kind).toBe('stop');
    if (r.kind !== 'stop') return;
    expect(r.note).toContain('체결량 3 → 6');
    expect(r.note).toContain('미체결 7 → 4');
    expect(r.note).toContain(MODIFY_RECHECK_TAIL);
  });

  it('주문량·가격이 달라졌으면(다른 창에서 이미 정정됐다) 막는다', () => {
    const r = modifyRecheck({
      before: rowOf(listWith()),
      body: BODY,
      after: listWith({ order_quantity: 8, order_price: 71200 }),
    });
    expect(r.kind).toBe('stop');
    if (r.kind !== 'stop') return;
    expect(r.note).toContain('주문량 10 → 8');
    expect(r.note).toContain('가격 71,500 → 71,200');
  });

  it('★새 값으로 대신 고쳐 보내지 않는다★ 결과에는 보낼 값이 아예 없다', () => {
    const r = modifyRecheck({
      before: rowOf(listWith()),
      body: BODY,
      after: listWith({ executed_quantity: 6 }),
    });
    expect(r).not.toHaveProperty('body');
  });
});

describe('modifyRecheck — 견줄 「전」 이 없어도 이것만은 막는다', () => {
  it('이미 체결된 양보다 적은 주문량이면 막는다(서버가 대조하지 않는다)', () => {
    const r = modifyRecheck({
      before: null,
      body: { ...BODY, new_quantity: 4 },
      after: listWith({ executed_quantity: 6 }),
    });
    expect(r.kind).toBe('stop');
    if (r.kind !== 'stop') return;
    expect(r.note).toContain('이미 6주가 체결됐습니다');
    expect(r.note).toContain('4주로는 정정할 수 없습니다');
  });

  it('전 값이 없고 체결량도 안 넘으면 달라졌다고 말하지 않는다(지어내지 않는다)', () => {
    expect(modifyRecheck({ before: null, body: BODY, after: listWith() })).toEqual({ kind: 'send' });
  });

  it('체결량 칸이 아예 없는 응답이면 「하나도 안 붙었다」로 치지 않는다', () => {
    const after = pendingListState({
      loading: false,
      loaded: true,
      error: null,
      raw: [{ ...RAW, executed_quantity: undefined }],
    });
    expect(modifyRecheck({ before: null, body: { ...BODY, new_quantity: 1 }, after }).kind).toBe(
      'send',
    );
  });
});
