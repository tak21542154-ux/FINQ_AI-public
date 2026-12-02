// 조각 ᶜᵖⁿ-b⁶ᵃ³ˣ¹ — [취소]·[정정] 이 막을 때의 말이 «아래 칸» 을 가리키는가.
//
// 앓던 병: 아래 「증권사 미체결 주문」 칸에 내 주문이 줄로 서 있는데, [취소] 를 누르면
// 「조회된 미체결 주문이 없습니다. 취소할 주문이 없습니다.」 로 끝났다. 그 말은 이 장부
// 기준으로만 참이라 고객은 방금 본 줄을 두고 «없다» 를 읽었다(§178).
//
// 새로 앓아선 안 되는 병:
//   ⑴ 못 물어본 회(모의 계좌·키 없음·브리지·조회 실패)에 아래 칸을 가리키는 것 —
//      거기 서 있는 것은 «사유 문장» 이라 고객을 빈손으로 보낸다.
//   ⑵ 「여기서 취소된다」 고 말하는 것 — 그 칸은 조회 전용이다.
//   ⑶ 갈래(`kind`)가 이 값으로 바뀌는 것 — [취소]·[정정]·[전량] 이 그 위에 서 있다.

import { describe, it, expect } from 'vitest';
import {
  pendingActionScopeTail,
  withPendingActionScope,
  pendingListState,
  pendingScopePanelFor,
  type PendingScopePanel,
} from './pendingOrdersView';
import {
  cancelDecision,
  CANCEL_NOTHING_PENDING,
  CANCEL_NOT_IN_LIST,
  CANCEL_NEED_ORDER_NO,
} from './cancelPendingOrder';
import { modifyDecision, MODIFY_NOTHING_PENDING, MODIFY_NEED_ORDER_NO } from './modifyPendingOrder';

const READY: PendingScopePanel = { kind: 'ready', title: '증권사 미체결 주문' };
const ASKING: PendingScopePanel = { kind: 'asking', title: '거래소 미체결 주문' };

/** 조회에 성공해서 0건 — 「없습니다」 를 말해도 되는 유일한 갈래. */
const emptyList = pendingListState({ loading: false, loaded: true, error: null, raw: [] });
const oneRow = pendingListState({
  loading: false,
  loaded: true,
  error: null,
  raw: [{ order_number: 'A1', stock_name: '삼성전자', order_type: 'buy', order_quantity: 10 }],
});

describe('pendingActionScopeTail — 무엇을 가리키는가', () => {
  it('칸이 서 있으면 그 제목으로 가리킨다', () => {
    const tail = pendingActionScopeTail(READY);
    expect(tail).not.toBeNull();
    expect(tail).toContain('「증권사 미체결 주문」');
  });

  it('제목은 받아서 적는다 — 코인이면 「거래소」 다', () => {
    expect(pendingActionScopeTail({ kind: 'ready', title: '거래소 미체결 주문' })).toContain(
      '「거래소 미체결 주문」',
    );
  });

  it('★거기서 취소된다고 말하지 않는다★ 그 칸은 조회 전용이다', () => {
    const tail = pendingActionScopeTail(READY)!;
    // 실제로 취소·정정할 수 있는 곳을 같이 말해야 고객이 갇히지 않는다.
    expect(tail).toContain('증권사·거래소 앱');
  });

  it('아직 답을 기다리는 회에는 «기다리라» 고만 한다 — 있다고 하지 않는다', () => {
    const tail = pendingActionScopeTail(ASKING)!;
    expect(tail).toContain('지금 조회하고 있습니다');
    expect(tail).not.toContain('증권사·거래소 앱');
  });

  it('★못 물어본 회에는 한 글자도 붙지 않는다★', () => {
    expect(pendingActionScopeTail(null)).toBeNull();
    expect(pendingActionScopeTail(undefined)).toBeNull();
    // 제목이 빈 문자열인 값도 가리킬 것이 없는 것과 같다.
    expect(pendingActionScopeTail({ kind: 'ready', title: '   ' })).toBeNull();
  });

  it('모의 계좌·조회 실패는 `pendingScopePanelFor` 가 이미 null 로 만든다', () => {
    expect(pendingActionScopeTail(pendingScopePanelFor({ kind: 'unknown', note: '모의' } as never, 'stock'))).toBeNull();
    expect(pendingActionScopeTail(pendingScopePanelFor(null, 'stock'))).toBeNull();
  });

  it('withPendingActionScope — 붙일 것이 없으면 받은 말 그대로다', () => {
    expect(withPendingActionScope('원문', null)).toBe('원문');
    expect(withPendingActionScope('원문', READY)).toBe(`원문\n${pendingActionScopeTail(READY)}`);
  });
});

describe('[취소] — 막는 말이 아래 칸을 가리킨다', () => {
  it('조회해서 0건인데 아래 칸에 줄이 섰다 — 「없습니다」 로 끝내지 않는다', () => {
    const d = cancelDecision({ orderNo: '', list: emptyList, panel: READY });
    expect(d.kind).toBe('blocked');
    expect(d.kind === 'blocked' && d.note.startsWith(CANCEL_NOTHING_PENDING)).toBe(true);
    expect(d.kind === 'blocked' && d.note).toContain('「증권사 미체결 주문」');
  });

  it('목록에 없는 번호일 때도 같다', () => {
    const d = cancelDecision({ orderNo: 'ZZZ', list: oneRow, panel: READY });
    expect(d.kind === 'blocked' && d.note.startsWith(CANCEL_NOT_IN_LIST)).toBe(true);
    expect(d.kind === 'blocked' && d.note).toContain('「증권사 미체결 주문」');
  });

  it('★가리킬 칸이 없으면 종전 문장 글자 그대로다★', () => {
    expect(cancelDecision({ orderNo: '', list: emptyList })).toEqual({
      kind: 'blocked',
      note: CANCEL_NOTHING_PENDING,
    });
    expect(cancelDecision({ orderNo: 'ZZZ', list: oneRow })).toEqual({
      kind: 'blocked',
      note: CANCEL_NOT_IN_LIST,
    });
  });

  it('번호 칸이 빈 것은 이 장부와 무관하다 — 그 말에는 안 붙는다', () => {
    const d = cancelDecision({ orderNo: '', list: oneRow, panel: READY });
    expect(d).toEqual({ kind: 'blocked', note: CANCEL_NEED_ORDER_NO });
  });

  it('★갈래는 0줄도 바뀌지 않는다★ 누를 수 있던 것은 그대로 누른다', () => {
    const withPanel = cancelDecision({ orderNo: 'A1', list: oneRow, panel: READY });
    const without = cancelDecision({ orderNo: 'A1', list: oneRow });
    expect(withPanel).toEqual(without);
    expect(withPanel.kind).toBe('ready');
  });
});

describe('[정정] — [취소] 와 같은 한 벌을 쓴다', () => {
  const base = { qty: '10', price: '1000', isMarket: false };

  it('조회해서 0건인데 아래 칸에 줄이 섰다', () => {
    const d = modifyDecision({ orderNo: '', list: emptyList, ...base, panel: READY });
    expect(d.kind === 'blocked' && d.note.startsWith(MODIFY_NOTHING_PENDING)).toBe(true);
    expect(d.kind === 'blocked' && d.note).toContain('「증권사 미체결 주문」');
  });

  it('두 버튼이 붙이는 뒷줄은 **같은 값**이다', () => {
    const c = cancelDecision({ orderNo: 'ZZZ', list: oneRow, panel: READY });
    const m = modifyDecision({ orderNo: 'ZZZ', list: oneRow, ...base, panel: READY });
    expect(c.kind === 'blocked' && m.kind === 'blocked' && c.note === m.note).toBe(true);
  });

  it('★가리킬 칸이 없으면 종전 문장 글자 그대로다★', () => {
    expect(modifyDecision({ orderNo: '', list: emptyList, ...base })).toEqual({
      kind: 'blocked',
      note: MODIFY_NOTHING_PENDING,
    });
    expect(modifyDecision({ orderNo: '', list: oneRow, ...base })).toEqual({
      kind: 'blocked',
      note: MODIFY_NEED_ORDER_NO,
    });
  });

  it('★갈래는 0줄도 바뀌지 않는다★', () => {
    const withPanel = modifyDecision({ orderNo: 'A1', list: oneRow, ...base, panel: READY });
    const without = modifyDecision({ orderNo: 'A1', list: oneRow, ...base });
    expect(withPanel).toEqual(without);
  });
});
