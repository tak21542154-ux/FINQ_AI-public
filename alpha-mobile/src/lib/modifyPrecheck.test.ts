// 조각 ⓟ¹ᶜ′ — 폰 [정정] 을 «묻기 직전에» 다시 재는 관문.
// 이 관문이 앓아선 안 되는 병은 다섯이다:
//   ① 재 보지도 않고 막는 것(§178 — 못 잰 회에는 옛 문구로 묻고 서버가 판정하게 둔다)
//   ② 다시 재려다 알던 '전' 값까지 잃는 것(줄을 못 쟀는데 「조회하지 못했습니다」로 덮기)
//   ③ 부분체결이 났는데 확인창이 낡은 '전' 값을 그대로 적는 것
//   ④ 물을 일이 아닌 회(사라진 주문·이미 더 체결됨)를 확인창 뒤로 미루는 것
//   ⑤ 재측정이 **보내는 값**을 바꾸는 것 — 고객이 본 것과 다른 주문이 나가면 안 된다

import { describe, it, expect } from 'vitest';
import {
  modifyPrecheck,
  MODIFY_PRECHECK_UNMEASURED,
  MODIFY_PRECHECK_TAIL,
} from './modifyPrecheck';
import { pendingListState, type PendingListState } from './pendingOrdersView';
import { modifyDecision, MODIFY_NO_CHANGE } from './modifyPendingOrder';
import { CANCEL_NOT_IN_LIST } from './cancelPendingOrder';

const RAW = {
  order_number: 'ORD000123456789',
  stock_code: '005930',
  stock_name: '삼성전자',
  order_type: 'buy',
  order_price: 71500,
  order_quantity: 100,
  executed_quantity: 0,
};

/** 실제 화면이 쓰는 그 함수로 상태를 만든다 — 테스트가 자기만의 모양을 짓지 않는다. */
const listWith = (over: Record<string, unknown> = {}): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [{ ...RAW, ...over }] });
const listEmpty = (): PendingListState =>
  pendingListState({ loading: false, loaded: true, error: null, raw: [] });
const listFailed = (): PendingListState =>
  pendingListState({ loading: false, loaded: false, error: new Error('x'), raw: null });

/** 화면이 넘기는 그대로 — 표만 갈아 끼운다. */
const FIELDS = { orderNo: RAW.order_number, qty: '60', price: '71000', isMarket: false };

const fallbackOf = (list: PendingListState): string => {
  const d = modifyDecision({ ...FIELDS, list });
  if (d.kind !== 'ready') throw new Error('fixture: ready 여야 한다');
  return d.confirm;
};

const FALLBACK = fallbackOf(listWith());

describe('modifyPrecheck — 다시 재지 못한 회(§178)', () => {
  it('목록을 아예 못 받았으면 막지 않고, 낡았을 수 있다는 사실만 앞에 적는다', () => {
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after: null });
    expect(r.kind).toBe('ask');
    if (r.kind !== 'ask') return;
    expect(r.confirm).toBe(`${MODIFY_PRECHECK_UNMEASURED}\n\n${FALLBACK}`);
  });

  it('조회가 실패한 상태를 받았으면 같은 말을 한다(못 잰 것은 못 잰 것이다)', () => {
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after: listFailed() });
    expect(r.kind).toBe('ask');
    if (r.kind !== 'ask') return;
    expect(r.confirm).toContain(MODIFY_PRECHECK_UNMEASURED);
    expect(r.confirm).toContain(FALLBACK);
  });

  it('못 잰 회에 «전» 값을 지우지 않는다 — 알던 숫자를 그대로 들고 묻는다', () => {
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after: listFailed() });
    if (r.kind !== 'ask') throw new Error('ask 여야 한다');
    expect(r.confirm).toContain('71,500');
    expect(r.confirm).not.toContain('조회하지 못해');
  });
});

describe('modifyPrecheck — 지금 값으로 묻는다', () => {
  it('그 사이 부분체결이 났으면 확인창이 방금 잰 값을 적는다', () => {
    const after = listWith({ executed_quantity: 40 });
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after });
    expect(r.kind).toBe('ask');
    if (r.kind !== 'ask') return;
    // 확인창 문구는 `modifyDecision` 한 벌이 만든다 — 여기서 새 규칙을 짓지 않는다.
    expect(r.confirm).toBe(fallbackOf(after));
    expect(r.confirm).not.toContain(MODIFY_PRECHECK_UNMEASURED);
  });

  it('그 사이 가격이 바뀌었으면 바뀐 값이 «전» 으로 적힌다', () => {
    const after = listWith({ order_price: 70800 });
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after });
    if (r.kind !== 'ask') throw new Error('ask 여야 한다');
    expect(r.confirm).toContain('70,800');
    expect(r.confirm).not.toContain('71,500');
  });

  it('아무것도 안 바뀌었으면 옛 문구와 같은 말을 한다(공연히 달라 보이지 않는다)', () => {
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after: listWith() });
    if (r.kind !== 'ask') throw new Error('ask 여야 한다');
    expect(r.confirm).toBe(FALLBACK);
  });
});

describe('modifyPrecheck — 물을 일이 아닌 회는 확인창 뒤로 미루지 않는다', () => {
  it('목록에서 사라졌으면 묻지 않는다(서버 404 를 확인창 뒤에 보게 하지 않는다)', () => {
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after: listEmpty() });
    expect(r.kind).toBe('stop');
    if (r.kind !== 'stop') return;
    expect(r.note).toContain(MODIFY_PRECHECK_TAIL);
  });

  it('이미 정정하려는 수량보다 많이 체결됐으면 묻지 않고 그 수를 적는다', () => {
    const after = listWith({ executed_quantity: 80 });
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after });
    expect(r.kind).toBe('stop');
    if (r.kind !== 'stop') return;
    expect(r.note).toContain('80');
    expect(r.note).toContain(MODIFY_PRECHECK_TAIL);
  });

  it('그 사이 값이 같아졌으면 묻지 않는다(보내 봐야 그대로다)', () => {
    const after = listWith({ order_price: 71000, order_quantity: 60 });
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after });
    expect(r.kind).toBe('stop');
    if (r.kind !== 'stop') return;
    expect(r.note).toContain(MODIFY_NO_CHANGE);
  });

  it('막는 사유는 [정정] 버튼 위에 적히던 그 말 한 벌 그대로다', () => {
    const after = listWith({ executed_quantity: 80 });
    const blocked = modifyDecision({ ...FIELDS, list: after });
    if (blocked.kind !== 'blocked') throw new Error('fixture: blocked 여야 한다');
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after });
    if (r.kind !== 'stop') throw new Error('stop 이어야 한다');
    expect(r.note).toBe(`${blocked.note}\n${MODIFY_PRECHECK_TAIL}`);
  });

  it('다시 누르라고 하지 않는다 — 정정할 주문이 아예 없어진 회도 여기로 온다', () => {
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after: listEmpty() });
    if (r.kind !== 'stop') throw new Error('stop 이어야 한다');
    expect(r.note).not.toContain('다시 눌러');
  });
});

describe('modifyPrecheck — 보내는 값은 바뀌지 않는다', () => {
  it('표가 어떻게 바뀌어도 `modifyDecision` 의 body 는 칸에서만 나온다', () => {
    const bodies = [listWith(), listWith({ executed_quantity: 40 }), listWith({ order_price: 70800 })].map(
      (list) => {
        const d = modifyDecision({ ...FIELDS, list });
        if (d.kind !== 'ready') throw new Error('fixture: ready 여야 한다');
        return d.body;
      },
    );
    for (const b of bodies) {
      expect(b).toEqual({ order_number: RAW.order_number, new_price: 71000, new_quantity: 60 });
    }
  });

  it('주문번호에 붙은 공백을 화면과 같은 규칙으로 턴다(엉뚱한 줄을 「없다」고 하지 않는다)', () => {
    const fields = { ...FIELDS, orderNo: `  ${RAW.order_number}  ` };
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields, after: listWith() });
    expect(r.kind).toBe('ask');
  });
});

/** 이 관문이 만들지 않는 값들 — 다른 한 벌에서 그대로 가져다 쓴다는 사실을 못박는다. */
describe('modifyPrecheck — 문구를 새로 짓지 않는다', () => {
  it('사라진 주문의 사유는 [취소] 와 같은 문장이다', () => {
    const after = pendingListState({
      loading: false,
      loaded: true,
      error: null,
      raw: [{ ...RAW, order_number: 'ORD999' }],
    });
    const r = modifyPrecheck({ fallbackConfirm: FALLBACK, fields: FIELDS, after });
    if (r.kind !== 'stop') throw new Error('stop 이어야 한다');
    expect(r.note).toBe(`${CANCEL_NOT_IN_LIST}
${MODIFY_PRECHECK_TAIL}`);
  });
});
