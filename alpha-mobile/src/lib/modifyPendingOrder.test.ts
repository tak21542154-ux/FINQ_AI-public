// 조각 ㋿¹⁹⁵′ᶜ — 폰 정정/취소 탭 [정정].
// 이 버튼이 앓던 병은 "누를 수 없던 것" 이고, 새로 앓아선 안 되는 병은
// "엉뚱한 주문을 고치는 것"·"재 보지도 않고 막는 것"·"바뀌는 값을 안 보여 주고 보내는 것" 이다.

import { describe, it, expect } from 'vitest';
import {
  modifyDecision,
  modifyConfirmText,
  modifyDoneText,
  modifyFailText,
  MODIFY_NEED_ORDER_NO,
  MODIFY_NOTHING_PENDING,
  MODIFY_NEEDS_LIMIT,
  MODIFY_BAD_QTY,
  MODIFY_BAD_PRICE,
  MODIFY_NO_CHANGE,
  MODIFY_DONE_FALLBACK,
  MODIFY_FAIL_FALLBACK,
  MODIFY_ROUTE,
} from './modifyPendingOrder';
import { CANCEL_NOT_IN_LIST } from './cancelPendingOrder';
import { pendingListState, type PendingListState } from './pendingOrdersView';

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
const listWithRows = (over: Record<string, unknown> = {}): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [{ ...RAW, ...over }] });
const listEmpty = (): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [] });
const listIdle = (): PendingListState =>
  pendingListState({ loading: false, loaded: false, error: null, raw: null });
const listLoading = (): PendingListState =>
  pendingListState({ loading: true, loaded: false, error: null, raw: null });
const listFailed = (): PendingListState =>
  pendingListState({
    loading: false,
    loaded: false,
    error: new Error('API Error: 503 — 점검 중'),
    raw: null,
  });

/** 기본 입력 — 지금 주문(71,500 × 10)에서 가격만 바꾼 값이다. */
const OK = { orderNo: 'ORD000123456789', qty: '10', price: '72000', isMarket: false };

describe('modifyDecision — 무엇을 어떻게 바꿀지', () => {
  it('주문번호가 비면 막고, 채우는 방법을 알려 준다', () => {
    const d = modifyDecision({ ...OK, orderNo: '', list: listWithRows() });
    expect(d).toEqual({ kind: 'blocked', note: MODIFY_NEED_ORDER_NO });
  });

  it('조회해서 0건인데 번호까지 비었으면 "채우라" 대신 "정정할 주문이 없다" 고 한다', () => {
    const d = modifyDecision({ ...OK, orderNo: '  ', list: listEmpty() });
    expect(d).toEqual({ kind: 'blocked', note: MODIFY_NOTHING_PENDING });
  });

  it('표에 있는 주문번호에 바뀐 값이면 두드려도 된다', () => {
    const d = modifyDecision({ ...OK, list: listWithRows() });
    expect(d.kind).toBe('ready');
    if (d.kind !== 'ready') return;
    // 백엔드 `OrderModify` 이름 그대로다 — 여기가 틀려서 422 가 났던 자리다.
    expect(d.body).toEqual({
      order_number: 'ORD000123456789',
      new_price: 72000,
      new_quantity: 10,
    });
  });

  it('조회에 성공한 목록에 없는 번호는 막는다 — 엉뚱한 주문을 고치지 않는다', () => {
    const d = modifyDecision({ ...OK, orderNo: 'ORD999', list: listWithRows() });
    expect(d).toEqual({ kind: 'blocked', note: CANCEL_NOT_IN_LIST });
  });

  it('조회 전·조회 중·조회 실패에는 막지 않는다 — 재 본 적 없는 것으로 없다고 하지 않는다', () => {
    for (const list of [listIdle(), listLoading(), listFailed()]) {
      expect(modifyDecision({ ...OK, list }).kind).toBe('ready');
    }
  });

  it('시장가로는 정정할 수 없다 — 서버가 new_price 를 필수로 받는다', () => {
    const d = modifyDecision({ ...OK, isMarket: true, list: listWithRows() });
    expect(d).toEqual({ kind: 'blocked', note: MODIFY_NEEDS_LIMIT });
  });

  it('수량이 0·음수·소수·글자면 막는다(서버 스키마가 int 다)', () => {
    for (const qty of ['0', '-1', '1.5', '', '  ', '열주']) {
      expect(modifyDecision({ ...OK, qty, list: listWithRows() })).toEqual({
        kind: 'blocked',
        note: MODIFY_BAD_QTY,
      });
    }
  });

  it('가격이 0·음수·글자면 막는다', () => {
    for (const price of ['0', '-100', '', '만원']) {
      expect(modifyDecision({ ...OK, price, list: listWithRows() })).toEqual({
        kind: 'blocked',
        note: MODIFY_BAD_PRICE,
      });
    }
  });

  it('지금 주문과 가격·수량이 똑같으면 막는다', () => {
    const d = modifyDecision({ ...OK, qty: '10', price: '71500', list: listWithRows() });
    expect(d).toEqual({ kind: 'blocked', note: MODIFY_NO_CHANGE });
  });

  it('한쪽만 같으면 막지 않는다 — 나머지 한쪽은 진짜로 바뀐다', () => {
    expect(modifyDecision({ ...OK, qty: '7', price: '71500', list: listWithRows() }).kind).toBe(
      'ready',
    );
  });

  it('지금 값을 못 읽었으면 "같다" 고 단정하지 않는다', () => {
    // 시장가 주문이라 `order_price` 가 비어 온 줄. 같은지 알 수 없으니 막지 않는다.
    const list = listWithRows({ order_price: null });
    expect(modifyDecision({ ...OK, qty: '10', price: '71500', list }).kind).toBe('ready');
  });

  it('이미 체결된 수량보다 적게 줄이면 막는다 — 서버는 대조하지 않는다', () => {
    const d = modifyDecision({ ...OK, qty: '2', list: listWithRows() }); // 체결 3주
    expect(d.kind).toBe('blocked');
    if (d.kind !== 'blocked') return;
    expect(d.note).toContain('3');
  });

  it('체결량과 같은 수량은 막지 않는다(전량 체결로 맞추는 정정은 말이 된다)', () => {
    expect(modifyDecision({ ...OK, qty: '3', list: listWithRows() }).kind).toBe('ready');
  });

  it('체결량을 못 읽었으면 그것으로 막지 않는다', () => {
    const list = listWithRows({ executed_quantity: null });
    expect(modifyDecision({ ...OK, qty: '1', list }).kind).toBe('ready');
  });
});

describe('modifyConfirmText — 무엇이 얼마에서 얼마로', () => {
  it('표가 만든 문자열을 그대로 옮기고 전 → 후를 보여 준다', () => {
    const d = modifyDecision({ ...OK, qty: '7', list: listWithRows() });
    expect(d.kind).toBe('ready');
    if (d.kind !== 'ready') return;
    expect(d.confirm).toContain('매도 삼성전자');
    expect(d.confirm).toContain('ORD000123456789');
    // 표의 「주문가」 열과 **같은 글자**여야 한다.
    expect(d.confirm).toContain('71,500 → 72,000');
    expect(d.confirm).toContain('10 → 7');
  });

  it('줄을 못 찾았으면 지금 값을 지어내지 않는다', () => {
    const t = modifyConfirmText(
      { order_number: 'ORD1', new_price: 1000, new_quantity: 2 },
      null,
    );
    expect(t).toContain('ORD1');
    expect(t).toContain('1,000');
    expect(t).toContain('조회하지 못해');
    expect(t).not.toContain('→');
  });

  it('조회 실패 상태에서 두드릴 때도 전 값을 지어내지 않는다', () => {
    const d = modifyDecision({ ...OK, list: listFailed() });
    expect(d.kind).toBe('ready');
    if (d.kind !== 'ready') return;
    expect(d.confirm).not.toContain('→');
  });
});

describe('modifyDoneText / modifyFailText — 서버가 한 말을 그대로 싣는다', () => {
  it('서버 message 를 그대로 쓴다', () => {
    expect(modifyDoneText({ message: '주문이 정정되었습니다.' })).toBe('주문이 정정되었습니다.');
  });

  it('서버가 아무 말도 안 했을 때만 대체 문구를 쓴다', () => {
    expect(modifyDoneText(null)).toBe(MODIFY_DONE_FALLBACK);
    expect(modifyDoneText({ message: '   ' })).toBe(MODIFY_DONE_FALLBACK);
  });

  it('실패 사유와 함께 어느 라우트가 막혔는지 적는다', () => {
    const t = modifyFailText(new Error('API Error: 400 — [Step 3] 1회 주문 한도 초과'));
    expect(t).toContain('한도 초과');
    expect(t).toContain(MODIFY_ROUTE.path);
  });

  it('사유를 한 마디도 못 얻으면 대체 문구를 쓴다', () => {
    expect(modifyFailText({})).toContain(MODIFY_FAIL_FALLBACK);
  });
});
