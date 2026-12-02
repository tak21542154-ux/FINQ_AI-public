// [전량] 버튼 판정 (조각 ㋿¹⁹⁵′ᶜ²)
//
// ★이 파일이 지키는 것★ 백엔드가 `order_quantity` 를 통째로 갈아끼우므로
// (`alpha-backend/app/api/routes/order.py:164`) '전량' 은 **미체결이 아니라 주문량**이다.
// 미체결로 채우면 부분체결 주문의 남은 물량이 조용히 줄어든다 — 아래 첫 테스트가 그 자리다.

import { describe, it, expect } from 'vitest';
import { allQtyFill, allQtyNote, ALLQTY_NOT_MEASURED, ALLQTY_NO_QUANTITY } from './allQtyFill';
import { pendingRowFor } from './pendingOrdersView';
import { pendingListState, PENDING_EMPTY_NOTE } from './pendingOrdersView';
import { CANCEL_NOT_IN_LIST } from './cancelPendingOrder';
import { MODIFY_NEED_ORDER_NO, MODIFY_NOTHING_PENDING } from './modifyPendingOrder';

const ROW = {
  order_number: 'A1',
  stock_code: '000390',
  stock_name: '삼화페인트',
  order_type: 'buy',
  order_price: 71500,
  order_quantity: 10,
  executed_quantity: 0,
};

/** 조회에 성공해서 줄을 손에 쥔 상태. */
const listed = (rows: unknown[]) =>
  pendingListState({ loading: false, loaded: true, error: null, raw: rows });

describe('allQtyFill — 무엇을 채우는가', () => {
  it('★전량은 미체결이 아니라 주문량이다 — 부분체결 주문을 쪼그라뜨리지 않는다★', () => {
    // 주문량 10 · 체결 3 · 미체결 7. 백로그가 적어 둔 처방대로 7 을 채우면
    // 서버가 order_quantity 를 7 로 갈아끼우고 체결 3 은 그대로라 미체결이 4 가 된다.
    const r = allQtyFill({
      orderNo: 'A1',
      list: listed([{ ...ROW, order_quantity: 10, executed_quantity: 3 }]),
    });
    expect(r.kind).toBe('ready');
    if (r.kind !== 'ready') return;
    expect(r.qty).toBe('10');
    expect(r.qty).not.toBe('7');
  });

  it('체결이 없으면 주문량 그대로 채우고, 덧붙일 말이 없다', () => {
    const r = allQtyFill({ orderNo: 'A1', list: listed([ROW]) });
    expect(r).toEqual({ kind: 'ready', qty: '10', note: null });
  });

  it('부분체결이면 표의 「미체결」 칸과 채운 값이 다르다고 말한다', () => {
    const r = allQtyFill({
      orderNo: 'A1',
      list: listed([{ ...ROW, order_quantity: 10, executed_quantity: 3 }]),
    });
    if (r.kind !== 'ready') throw new Error('ready 여야 한다');
    expect(r.note).not.toBeNull();
    expect(r.note).toContain('10');
    expect(r.note).toContain('3');
    expect(r.note).toContain('7');
  });

  it('주문번호 앞뒤 공백은 무시한다', () => {
    const r = allQtyFill({ orderNo: '  A1 ', list: listed([ROW]) });
    expect(r.kind).toBe('ready');
  });
});

describe('allQtyFill — 모르는 수를 채우지 않는다 (§178)', () => {
  it('조회 전에는 채우지 않고 사유를 낸다', () => {
    const list = pendingListState({ loading: false, loaded: false, error: null, raw: null });
    expect(allQtyFill({ orderNo: 'A1', list })).toEqual({
      kind: 'blocked',
      note: ALLQTY_NOT_MEASURED,
    });
  });

  it('조회 중에도 채우지 않는다', () => {
    const list = pendingListState({ loading: true, loaded: false, error: null, raw: null });
    expect(allQtyFill({ orderNo: 'A1', list })).toEqual({
      kind: 'blocked',
      note: ALLQTY_NOT_MEASURED,
    });
  });

  it('조회에 실패했으면 채우지 않는다 — 낡은 표를 근거로 삼지 않는다', () => {
    const list = pendingListState({
      loading: false,
      loaded: true,
      error: new Error('boom'),
      raw: [ROW],
    });
    expect(allQtyFill({ orderNo: 'A1', list })).toEqual({
      kind: 'blocked',
      note: ALLQTY_NOT_MEASURED,
    });
  });

  it('서버가 주문량을 안 준 줄은 채우지 않는다', () => {
    const list = listed([{ ...ROW, order_quantity: null }]);
    expect(allQtyFill({ orderNo: 'A1', list })).toEqual({
      kind: 'blocked',
      note: ALLQTY_NO_QUANTITY,
    });
  });

  it('주문량이 1 이상 정수가 아니면 채우지 않는다 — 서버 스키마가 int 다', () => {
    for (const q of [0, -3, 2.5]) {
      const list = listed([{ ...ROW, order_quantity: q }]);
      expect(allQtyFill({ orderNo: 'A1', list })).toEqual({
        kind: 'blocked',
        note: ALLQTY_NO_QUANTITY,
      });
    }
  });
});

describe('allQtyFill — 막을 때 하는 말은 [취소]·[정정] 것을 재사용한다', () => {
  it('주문번호가 비었으면 채우는 방법을 적는다', () => {
    expect(allQtyFill({ orderNo: '   ', list: listed([ROW]) })).toEqual({
      kind: 'blocked',
      note: MODIFY_NEED_ORDER_NO,
    });
  });

  it('조회해서 0건이면 번호가 비었든 아니든 「정정할 주문이 없다」 고 한다', () => {
    const list = listed([]);
    expect(list.kind).toBe('empty');
    // 첫 문장은 종전 그대로고, 뒤에 「재 본 장부가 어디까지인가」가 붙었다(조각 ㋿¹⁹⁵ᵈ).
    if (list.kind === 'empty') expect(list.note).toContain(PENDING_EMPTY_NOTE);
    expect(allQtyFill({ orderNo: '', list }).kind).toBe('blocked');
    expect(allQtyFill({ orderNo: '', list })).toEqual({
      kind: 'blocked',
      note: MODIFY_NOTHING_PENDING,
    });
    expect(allQtyFill({ orderNo: 'A1', list })).toEqual({
      kind: 'blocked',
      note: MODIFY_NOTHING_PENDING,
    });
  });

  it('조회한 목록에 없는 번호는 [취소] 와 같은 말로 막는다', () => {
    expect(allQtyFill({ orderNo: 'ZZ', list: listed([ROW]) })).toEqual({
      kind: 'blocked',
      note: CANCEL_NOT_IN_LIST,
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 표 줄을 눌러 채운 회 (조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁷)
//
// 표 줄 `onPress` 는 `r.quantityValue` — [전량] 과 **글자 그대로 같은 값**을 채운다.
// 그러니 뒤따르는 위험도 같고, 하는 말도 같아야 한다.
describe('allQtyNote — 줄을 눌러 채운 회도 같은 사실을 말한다', () => {
  const rowOf = (raw: unknown) => {
    const row = pendingRowFor(listed([raw]), 'A1');
    if (!row) throw new Error('줄을 찾지 못했다');
    return row;
  };

  it('★같은 값을 채우니 같은 위험을 적는다 — 첫 낱말만 다르다★', () => {
    const row = rowOf({ ...ROW, order_quantity: 10, executed_quantity: 3 });
    const byButton = allQtyNote(row, 'allqty');
    const byRowTap = allQtyNote(row, 'rowtap');
    expect(byButton).not.toBeNull();
    expect(byRowTap).not.toBeNull();
    if (byButton === null || byRowTap === null) return;
    // 채워지는 값·체결·미체결과 「더 적게 보내면 미체결이 줄어든다」는 한 글자도 안 갈린다.
    expect(byRowTap.replace('표의 줄을 눌러', '[전량]')).toBe(byButton);
    expect(byRowTap).toContain('주문량 10 을 채웠습니다');
    expect(byRowTap).toContain('미체결은 7');
    expect(byRowTap).toContain('더 적게 보내면 남은 미체결이 줄어듭니다');
  });

  it('줄을 눌렀다는 사실을 [전량] 이라 잘못 적지 않는다', () => {
    const note = allQtyNote(rowOf({ ...ROW, executed_quantity: 3 }), 'rowtap');
    expect(note).not.toBeNull();
    if (note === null) return;
    expect(note.startsWith('표의 줄을 눌러')).toBe(true);
    expect(note).not.toContain('[전량]');
  });

  it('체결이 없으면 줄을 눌러도 덧붙일 말이 없다 — 없는 부분체결을 지어내지 않는다', () => {
    expect(allQtyNote(rowOf(ROW), 'rowtap')).toBeNull();
  });

  it('체결량을 못 읽은 줄은 0 으로 넘겨짚지 않고 침묵한다', () => {
    const row = rowOf({ ...ROW, executed_quantity: null });
    expect(row.executedValue).toBeNull();
    expect(allQtyNote(row, 'rowtap')).toBeNull();
  });

  it('무엇을 눌렀는지 안 적으면 종전대로 [전량] 이다 — 기존 호출부의 글자가 안 바뀐다', () => {
    const row = rowOf({ ...ROW, executed_quantity: 3 });
    expect(allQtyNote(row)).toBe(allQtyNote(row, 'allqty'));
  });
});
