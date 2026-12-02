// 조각 ⓟ¹ᶜ — 폰 [취소] 를 «묻기 직전에» 다시 재는 관문.
// 이 관문이 앓아선 안 되는 병은 넷이다:
//   ① 재 보지도 않고 막는 것(§178 — 못 잰 회에는 서버가 판정하게 둔다)
//   ② 취소를 붙들어 두는 것(그 사이 남은 미체결이 더 체결된다 — 막으려던 바로 그 일)
//   ③ 부분체결이 났는데 「주문량 100 을 취소합니다」라고 그대로 적는 것
//   ④ 못 읽은 수를 0 으로 치거나 지어내는 것

import { describe, it, expect } from 'vitest';
import {
  cancelRecheck,
  cancelFilledNote,
  cancelRecheckConfirmText,
  CANCEL_RECHECK_GONE,
  CANCEL_RECHECK_UNMEASURED,
} from './cancelRecheck';
import { pendingListState, pendingRowFor, type PendingListState } from './pendingOrdersView';
import { cancelConfirmText } from './cancelPendingOrder';

const RAW = {
  order_number: 'ORD000123456789',
  stock_code: '005930',
  stock_name: '삼성전자',
  order_type: 'buy',
  order_price: 71500,
  order_quantity: 100,
  executed_quantity: 80,
};

/** 실제 화면이 쓰는 그 함수로 상태를 만든다 — 테스트가 자기만의 모양을 짓지 않는다. */
const listWith = (over: Record<string, unknown> = {}): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [{ ...RAW, ...over }] });
const listEmpty = (): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [] });
const listFailed = (): PendingListState =>
  pendingListState({ loading: false, loaded: false, error: new Error('x'), raw: null });

const rowOf = (list: PendingListState) => pendingRowFor(list, RAW.order_number)!;

const FALLBACK = '매수 삼성전자 · 주문량 100 (주문번호 ORD000123456789)\n이 주문을 취소합니다.';
const ask = (after: PendingListState | null) =>
  cancelRecheck({ orderNumber: RAW.order_number, fallbackConfirm: FALLBACK, after });

describe('cancelRecheck — 못 잰 회에는 막지 않는다(§178)', () => {
  it('다시 재지 못했으면(after=null) 그래도 묻는다 — 옛 문구를 그대로 쓴다', () => {
    const r = ask(null);
    expect(r.kind).toBe('ask');
    if (r.kind !== 'ask') return;
    expect(r.confirm).toContain(FALLBACK);
  });

  it('다시 못 쟀다는 사실을 확인창 맨 위에 적는다 — 방금 잰 값인 척하지 않는다', () => {
    const r = ask(null);
    if (r.kind !== 'ask') return;
    expect(r.confirm.startsWith(CANCEL_RECHECK_UNMEASURED)).toBe(true);
  });

  it('다시 재려다 조회가 실패했어도 묻는다(막지 않는다)', () => {
    const r = ask(listFailed());
    expect(r.kind).toBe('ask');
    if (r.kind !== 'ask') return;
    expect(r.confirm).toContain(CANCEL_RECHECK_UNMEASURED);
  });

  it('못 잰 회에 새 숫자를 지어내지 않는다 — 옛 문구 밖의 수를 더하지 않는다', () => {
    const r = ask(listFailed());
    if (r.kind !== 'ask') return;
    expect(r.confirm).toBe(`${CANCEL_RECHECK_UNMEASURED}\n\n${FALLBACK}`);
  });
});

describe('cancelRecheck — 이미 목록에 없으면 묻지 않는다', () => {
  it('조회에 성공했는데 그 줄이 없으면 stop 이다 — 404 를 밟기 전에 말한다', () => {
    const r = cancelRecheck({
      orderNumber: RAW.order_number,
      fallbackConfirm: FALLBACK,
      after: listWith({ order_number: 'ORD999999999999' }),
    });
    expect(r).toEqual({ kind: 'stop', note: CANCEL_RECHECK_GONE });
  });

  it('0건으로 돌아왔어도 stop 이다', () => {
    expect(ask(listEmpty())).toEqual({ kind: 'stop', note: CANCEL_RECHECK_GONE });
  });

  it('사라진 이유를 하나로 단정하지 않는다 — 체결·취소 둘 다 적는다', () => {
    expect(CANCEL_RECHECK_GONE).toContain('전량 체결됐거나');
    expect(CANCEL_RECHECK_GONE).toContain('이미 취소된');
  });
});

describe('cancelRecheck — 다시 잰 값으로 묻는다', () => {
  it('그 줄이 그대로 있으면 방금 잰 값으로 확인창을 만든다', () => {
    const r = ask(listWith());
    expect(r.kind).toBe('ask');
    if (r.kind !== 'ask') return;
    expect(r.confirm).toBe(cancelRecheckConfirmText(RAW.order_number, rowOf(listWith())));
  });

  it('그 사이 값이 달라졌으면 새 값이 확인창에 뜬다 — 옛 문구를 안 쓴다', () => {
    const r = ask(listWith({ order_quantity: 40 }));
    if (r.kind !== 'ask') return;
    expect(r.confirm).toContain('주문량 40');
    expect(r.confirm).not.toContain('주문량 100');
  });

  it('막지 않는다 — 값이 달라져도 kind 는 ask 다(취소를 붙들면 그 사이 체결된다)', () => {
    expect(ask(listWith({ order_quantity: 40, executed_quantity: 39 })).kind).toBe('ask');
  });
});

describe('cancelFilledNote — 부분체결일 때 실제로 무슨 일이 나는지', () => {
  it('체결분은 남고 미체결만 취소된다는 것을 수와 함께 적는다', () => {
    const note = cancelFilledNote(rowOf(listWith()));
    expect(note).toContain('이미 80주가 체결됐습니다');
    expect(note).toContain('체결된 80주는 그대로 남고, 미체결 20주만 취소됩니다');
  });

  it('하나도 안 붙은 주문에는 아무 말도 하지 않는다', () => {
    expect(cancelFilledNote(rowOf(listWith({ executed_quantity: 0 })))).toBeNull();
  });

  it('체결량 칸이 없는 응답을 0 으로 치지 않는다 — 말을 지어내지 않는다(§178)', () => {
    const row = rowOf(listWith({ executed_quantity: null }));
    expect(row.executedValue).toBeNull();
    expect(cancelFilledNote(row)).toBeNull();
  });

  it('미체결을 못 읽으면 그 수는 안 적는다 — 체결분만 말한다', () => {
    const row = { ...rowOf(listWith()), unfilledValue: null };
    const note = cancelFilledNote(row);
    expect(note).toContain('이미 80주가 체결됐습니다');
    expect(note).toContain('남은 미체결 수량만 취소됩니다');
    expect(note).not.toContain('미체결 20주');
  });

  it('천 단위 구분은 표와 같은 한 벌을 쓴다', () => {
    const note = cancelFilledNote(rowOf(listWith({ order_quantity: 3000, executed_quantity: 1200 })));
    expect(note).toContain('1,200주');
    expect(note).toContain('1,800주');
  });
});

describe('cancelRecheckConfirmText — 문구 규칙을 새로 짓지 않는다', () => {
  it('앞머리는 `cancelConfirmText` 한 벌 그대로다', () => {
    const row = rowOf(listWith());
    const text = cancelRecheckConfirmText(RAW.order_number, row);
    expect(text.startsWith(cancelConfirmText(RAW.order_number, row))).toBe(true);
  });

  it('부분체결이 아니면 한 글자도 더하지 않는다', () => {
    const row = rowOf(listWith({ executed_quantity: 0 }));
    expect(cancelRecheckConfirmText(RAW.order_number, row)).toBe(
      cancelConfirmText(RAW.order_number, row),
    );
  });
});
