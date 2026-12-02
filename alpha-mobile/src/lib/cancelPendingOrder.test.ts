// 조각 ㋿¹⁹⁵′ᵇ — 폰 정정/취소 탭 [취소].
// 이 버튼이 앓던 병은 "누를 수 없던 것" 이고, 새로 앓아선 안 되는 병은
// "엉뚱한 주문을 취소하는 것" 과 "재 보지도 않고 없다고 막는 것" 이다.

import { describe, it, expect } from 'vitest';
import {
  cancelDecision,
  cancelConfirmText,
  cancelDoneText,
  cancelFailText,
  CANCEL_NEED_ORDER_NO,
  CANCEL_NOTHING_PENDING,
  CANCEL_NOT_IN_LIST,
  CANCEL_DONE_FALLBACK,
  CANCEL_FAIL_FALLBACK,
  CANCEL_ROUTE,
} from './cancelPendingOrder';
import {
  pendingListState,
  PENDING_EMPTY_NOTE,
  PENDING_IDLE_NOTE,
  type PendingListState,
} from './pendingOrdersView';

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
const listWithRows = (): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [RAW] });
const listEmpty = (): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [] });
const listIdle = (): PendingListState =>
  pendingListState({ loading: false, loaded: false, error: null, raw: null });
const listLoading = (): PendingListState =>
  pendingListState({ loading: true, loaded: false, error: null, raw: null });
const listFailed = (): PendingListState =>
  pendingListState({ loading: false, loaded: false, error: new Error('API Error: 503 — 점검 중'), raw: null });

describe('cancelDecision — 무엇을 취소할지', () => {
  it('주문번호가 비면 막고, 채우는 방법을 알려 준다', () => {
    const d = cancelDecision({ orderNo: '', list: listWithRows() });
    expect(d).toEqual({ kind: 'blocked', note: CANCEL_NEED_ORDER_NO });
  });

  it('공백만 친 것도 빈 것으로 본다', () => {
    expect(cancelDecision({ orderNo: '   ', list: listIdle() }).kind).toBe('blocked');
  });

  it('표에 있는 주문번호면 두드려도 된다', () => {
    const d = cancelDecision({ orderNo: 'ORD000123456789', list: listWithRows() });
    expect(d.kind).toBe('ready');
    if (d.kind !== 'ready') return;
    expect(d.orderNumber).toBe('ORD000123456789');
  });

  it('앞뒤 공백은 다듬어서 보낸다 — 표에서 복사해 붙인 값이 막히면 안 된다', () => {
    const d = cancelDecision({ orderNo: '  ORD000123456789 ', list: listWithRows() });
    expect(d.kind).toBe('ready');
    if (d.kind !== 'ready') return;
    expect(d.orderNumber).toBe('ORD000123456789');
  });

  it('★조회에 성공한 목록에 없는 번호는 막는다 — 엉뚱한 주문을 취소하지 않는다★', () => {
    const d = cancelDecision({ orderNo: 'ORD999999999999', list: listWithRows() });
    expect(d).toEqual({ kind: 'blocked', note: CANCEL_NOT_IN_LIST });
  });

  it('조회해서 0건이면, 번호를 쳤어도 막고 0건이라고 말한다', () => {
    const l = listEmpty();
    // 첫 문장은 종전 그대로고, 뒤에 「재 본 장부가 어디까지인가」가 붙었다(조각 ㋿¹⁹⁵ᵈ).
    expect(l.kind === 'empty' ? l.note : '').toContain(PENDING_EMPTY_NOTE);
    const d = cancelDecision({ orderNo: 'ORD000123456789', list: listEmpty() });
    expect(d).toEqual({ kind: 'blocked', note: CANCEL_NOTHING_PENDING });
  });

  it('조회해서 0건인데 번호도 비었으면, 채우라고 하지 않고 0건이라고 말한다', () => {
    const d = cancelDecision({ orderNo: '', list: listEmpty() });
    expect(d).toEqual({ kind: 'blocked', note: CANCEL_NOTHING_PENDING });
  });

  it('★아직 조회하지 않았으면 막지 않는다 — 재 본 적 없는 것을 근거로 없다고 하지 않는다(§178)★', () => {
    const l = listIdle();
    expect(l.kind === 'empty' ? l.note : null).toBe(PENDING_IDLE_NOTE);
    const d = cancelDecision({ orderNo: 'ORD000123456789', list: listIdle() });
    expect(d.kind).toBe('ready');
  });

  it('조회 중·조회 실패에서도 막지 않는다 — 판정은 서버가 한다', () => {
    expect(cancelDecision({ orderNo: 'ORD1', list: listLoading() }).kind).toBe('ready');
    expect(cancelDecision({ orderNo: 'ORD1', list: listFailed() }).kind).toBe('ready');
  });
});

describe('cancelConfirmText — 확인창', () => {
  it('표가 만든 문자열을 그대로 옮긴다 — 표와 확인창의 숫자가 달라지면 안 된다', () => {
    const list = listWithRows();
    expect(list.kind).toBe('rows');
    if (list.kind !== 'rows') return;
    const row = list.rows[0];
    const t = cancelConfirmText('ORD000123456789', row);
    expect(t).toContain('매도'); // order_type: 'sell' → 표가 옮긴 말
    expect(t).toContain('삼성전자');
    expect(t).toContain(row.quantity); // '10'
    expect(t).toContain('ORD000123456789');
  });

  it('줄을 못 찾았으면 주문번호만 말한다 — 종목명을 지어내지 않는다', () => {
    const t = cancelConfirmText('ORD777', null);
    expect(t).toBe('주문번호 ORD777 주문을 취소합니다.');
  });

  it('막히지 않은 판정은 확인 문구를 함께 들고 온다', () => {
    const d = cancelDecision({ orderNo: 'ORD000123456789', list: listWithRows() });
    if (d.kind !== 'ready') throw new Error('ready 여야 한다');
    expect(d.confirm).toContain('삼성전자');
  });

  it('조회 전에는 확인 문구도 주문번호만 말한다', () => {
    const d = cancelDecision({ orderNo: 'ORD000123456789', list: listIdle() });
    if (d.kind !== 'ready') throw new Error('ready 여야 한다');
    expect(d.confirm).toBe('주문번호 ORD000123456789 주문을 취소합니다.');
  });
});

describe('cancelDoneText / cancelFailText — 결과', () => {
  it('서버가 한 말을 그대로 싣는다', () => {
    expect(cancelDoneText({ message: '주문이 취소되었습니다.', order_number: 'ORD1' })).toBe(
      '주문이 취소되었습니다.',
    );
  });

  it('서버가 아무 말도 안 했으면 지어내지 않고 기본 문구를 쓴다', () => {
    expect(cancelDoneText(null)).toBe(CANCEL_DONE_FALLBACK);
    expect(cancelDoneText({})).toBe(CANCEL_DONE_FALLBACK);
    expect(cancelDoneText({ message: '   ' })).toBe(CANCEL_DONE_FALLBACK);
  });

  it('실패는 서버 사유만 싣고 라우트를 덧붙인다 — `API Error: 404` 접두사는 뺀다', () => {
    const t = cancelFailText(new Error('API Error: 404 — 미체결 주문을 찾을 수 없습니다.'));
    expect(t).toContain('미체결 주문을 찾을 수 없습니다.');
    expect(t).not.toContain('API Error');
    expect(t).toContain(CANCEL_ROUTE.path);
  });

  it('사유를 한 마디도 못 얻으면 기본 문구 + 라우트', () => {
    const t = cancelFailText(new Error(''));
    expect(t).toContain(CANCEL_FAIL_FALLBACK);
    expect(t).toContain('/api/order/cancel');
  });
});
