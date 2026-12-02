// 조각 ᶜᵖⁿ-b⁶ᵃ³ˣ¹ᵇ — [전량] 이 막을 때의 말도 «아래 칸» 을 가리키는가.
//
// 앓던 병: 앞 회차(`d2135ed34`)가 [취소]·[정정] 둘만 고쳤다. 같은 화면에 나란히 선
// [전량] 은 **같은 상수**(`MODIFY_NOTHING_PENDING`·`CANCEL_NOT_IN_LIST`)를 뒷줄 없이
// 그대로 썼다 — 아래 「증권사 미체결 주문」 칸에 내 주문이 줄로 서 있는데 [취소] 는
// 그 칸을 가리키고 바로 옆 [전량] 은 「없습니다」 로 끝났다. 한 화면이 같은 사실을
// 두 가지로 말하면 고객은 둘 중 하나를 의심한다(§178).
//
// 새로 앓아선 안 되는 병:
//   ⑴ «저 칸에서 수량을 가져온다» 고 읽히는 것 — 아래 칸의 줄은 이 표의 주문량이 아니다.
//      그래서 붙이는 말은 [취소]·[정정] 것 **그대로**이고 새 문장을 짓지 않는다.
//   ⑵ «그 수를 모른다» 고 말하는 셋에까지 붙는 것 — 그 문장들은 이미 할 일을 품고 있다.
//   ⑶ 갈래(`kind`)가 이 값으로 바뀌는 것 — 채워지던 회는 그대로 채워져야 한다.

import { describe, it, expect } from 'vitest';
import {
  pendingListState,
  type PendingScopePanel,
} from './pendingOrdersView';
import { allQtyFill, ALLQTY_NOT_MEASURED, ALLQTY_NO_QUANTITY } from './allQtyFill';
import { cancelDecision, CANCEL_NOT_IN_LIST } from './cancelPendingOrder';
import { modifyDecision, MODIFY_NEED_ORDER_NO, MODIFY_NOTHING_PENDING } from './modifyPendingOrder';

const READY: PendingScopePanel = { kind: 'ready', title: '증권사 미체결 주문' };
const ASKING: PendingScopePanel = { kind: 'asking', title: '거래소 미체결 주문' };

/** 조회에 성공해서 0건 — 「없습니다」 를 말해도 되는 유일한 갈래. */
const emptyList = pendingListState({ loading: false, loaded: true, error: null, raw: [] });
const oneRow = pendingListState({
  loading: false,
  loaded: true,
  error: null,
  raw: [
    {
      order_number: 'A1',
      stock_code: '005930',
      stock_name: '삼성전자',
      order_type: 'buy',
      order_price: 71500,
      order_quantity: 10,
      executed_quantity: 0,
    },
  ],
});
/** 아직 한 번도 못 쟀다(조회 전). */
const notMeasured = pendingListState({ loading: false, loaded: false, error: null, raw: null });

const noteOf = (r: ReturnType<typeof allQtyFill>) => (r.kind === 'blocked' ? r.note : '');

describe('[전량] 이 막을 때 — 아래 칸을 가리킨다', () => {
  it('조회해서 0건인데 아래 칸에 줄이 섰다 — 「없습니다」 로 끝내지 않는다', () => {
    const r = allQtyFill({ orderNo: '', list: emptyList, panel: READY });
    expect(r.kind).toBe('blocked');
    expect(noteOf(r).startsWith(MODIFY_NOTHING_PENDING)).toBe(true);
    expect(noteOf(r)).toContain('「증권사 미체결 주문」');
  });

  it('목록엔 줄이 있는데 그 번호가 없다 — 같은 한 벌로 가리킨다', () => {
    const r = allQtyFill({ orderNo: 'ZZZ', list: oneRow, panel: READY });
    expect(noteOf(r).startsWith(CANCEL_NOT_IN_LIST)).toBe(true);
    expect(noteOf(r)).toContain('「증권사 미체결 주문」');
  });

  it('★세 버튼의 뒷줄이 같은 값이다★ 한 화면에서 갈라지면 안 된다', () => {
    const a = allQtyFill({ orderNo: 'ZZZ', list: oneRow, panel: READY });
    const c = cancelDecision({ orderNo: 'ZZZ', list: oneRow, panel: READY });
    const m = modifyDecision({
      orderNo: 'ZZZ',
      list: oneRow,
      qty: '10',
      price: '1000',
      isMarket: false,
      panel: READY,
    });
    expect(c.kind === 'blocked' && m.kind === 'blocked').toBe(true);
    expect(noteOf(a)).toBe(c.kind === 'blocked' ? c.note : '');
    expect(noteOf(a)).toBe(m.kind === 'blocked' ? m.note : '');
  });

  it('★거기서 수량을 가져오라고 하지 않는다★ 새 문장을 짓지 않았다', () => {
    const note = noteOf(allQtyFill({ orderNo: 'ZZZ', list: oneRow, panel: READY }));
    // 붙는 말은 [취소]·[정정] 것 그대로다 — 「수량」·「주문량」 을 저 칸에서 읽으라고
    // 새로 말하면, 그 값은 이 표가 [정정] 으로 보낼 주문량이 아니다.
    expect(note).toContain('취소·정정은 증권사·거래소 앱에서 해 주세요.');
    const afterFirstLine = note.split('\n').slice(1).join('\n');
    expect(afterFirstLine).not.toContain('수량');
  });

  it('아직 답을 기다리는 회에는 기다리라고만 한다 — 바깥 앱을 가리키지 않는다', () => {
    const note = noteOf(allQtyFill({ orderNo: 'ZZZ', list: oneRow, panel: ASKING }));
    expect(note).toContain('지금 조회하고 있습니다');
    expect(note).not.toContain('거래소 앱에서 해 주세요');
  });

  it('★가리킬 칸이 없으면 종전 문장 글자 그대로다★', () => {
    expect(allQtyFill({ orderNo: '', list: emptyList })).toEqual({
      kind: 'blocked',
      note: MODIFY_NOTHING_PENDING,
    });
    expect(allQtyFill({ orderNo: 'ZZZ', list: oneRow })).toEqual({
      kind: 'blocked',
      note: CANCEL_NOT_IN_LIST,
    });
    // 못 물어본 회(모의 계좌·키 없음·브리지·조회 실패)는 `null` 이다.
    expect(allQtyFill({ orderNo: 'ZZZ', list: oneRow, panel: null })).toEqual({
      kind: 'blocked',
      note: CANCEL_NOT_IN_LIST,
    });
  });
});

describe('«그 수를 모른다» 고 말하는 셋에는 안 붙는다', () => {
  it('번호를 안 넣었을 뿐인 회 — 할 일이 그 문장 안에 이미 있다', () => {
    expect(allQtyFill({ orderNo: '', list: oneRow, panel: READY })).toEqual({
      kind: 'blocked',
      note: MODIFY_NEED_ORDER_NO,
    });
  });

  it('아직 조회한 적이 없는 회 — [다시 조회] 를 가리킨다', () => {
    expect(allQtyFill({ orderNo: 'A1', list: notMeasured, panel: READY })).toEqual({
      kind: 'blocked',
      note: ALLQTY_NOT_MEASURED,
    });
  });

  it('줄은 이 장부에 있는데 주문량이 없는 회 — 장부 얘기가 아니다', () => {
    const noQty = pendingListState({
      loading: false,
      loaded: true,
      error: null,
      raw: [{ order_number: 'A1', stock_name: '삼성전자', order_type: 'buy' }],
    });
    expect(allQtyFill({ orderNo: 'A1', list: noQty, panel: READY })).toEqual({
      kind: 'blocked',
      note: ALLQTY_NO_QUANTITY,
    });
  });
});

describe('★갈래는 0줄도 바뀌지 않는다★', () => {
  it('채워지던 회는 그대로 채워진다 — panel 을 넣든 말든 같은 값이다', () => {
    const withPanel = allQtyFill({ orderNo: 'A1', list: oneRow, panel: READY });
    const without = allQtyFill({ orderNo: 'A1', list: oneRow });
    expect(withPanel).toEqual(without);
    expect(withPanel).toEqual({ kind: 'ready', qty: '10', note: null });
  });

  it('막히는 회의 갈래도 그대로다 — 바뀌는 것은 말뿐이다', () => {
    expect(allQtyFill({ orderNo: 'ZZZ', list: oneRow, panel: READY }).kind).toBe(
      allQtyFill({ orderNo: 'ZZZ', list: oneRow }).kind,
    );
  });
});
