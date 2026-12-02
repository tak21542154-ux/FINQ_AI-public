/**
 * 인스턴스 주문 취소·정정 (WO-B5, 2026-10-28).
 *
 * 폰 주문은 `POST /api/instances/{id}/order` 로 나가 `Order` 표에 행이 없다. 표는
 * `GET /api/instances/{id}/open-orders`, 취소·정정은 `POST /api/instances/{id}/cancel|modify`.
 * 여기서 고정하는 것: 목록→옛 표 줄 변환, 취소·정정 body, 501 의 정직한 안내, `ok` 기본 실패.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

import {
  INSTANCE_PENDING_EMPTY_NOTE,
  InstanceOpenOrdersUnavailable,
  MANAGE_UNSUPPORTED_TEXT,
  cancelRequestFor,
  instanceOpenOrdersToPendingRaw,
  instancePendingState,
  isUnsupportedManageError,
  manageFailAlert,
  manageOutcome,
  modifyRequestFor,
  pendingRawFromOpenOrders,
} from './instanceOrderManage';
import { cancelDecision } from './cancelPendingOrder';
import { modifyDecision } from './modifyPendingOrder';
import { pendingListState, pendingRows } from './pendingOrdersView';

const ITEM = {
  order_id: '0000011111',
  order_no: '0000011111',
  symbol: '005930',
  side: 'buy',
  order_type: '',
  price: 70000,
  quantity: 10,
  remaining_quantity: 7,
  created_at: '',
  state: 'open',
};

describe('목록 → 옛 표 줄', () => {
  it('주문번호·종목·구분·수량을 표 줄 모양으로 옮기고 체결량은 주문량-남은수량이다', () => {
    const raw = instanceOpenOrdersToPendingRaw([ITEM]);
    const rows = pendingRows(raw);
    expect(rows).toHaveLength(1);
    expect(rows[0].orderNumber).toBe('0000011111');
    expect(rows[0].name).toBe('005930');
    expect(rows[0].side).toBe('매수');
    expect(rows[0].quantityValue).toBe(10);
    expect(rows[0].executedValue).toBe(3);
    expect(rows[0].unfilledValue).toBe(7);
  });

  it('코인의 bid/ask 는 매수/매도로 읽힌다', () => {
    const rows = pendingRows(instanceOpenOrdersToPendingRaw([
      { ...ITEM, order_no: undefined, order_id: 'U1', side: 'ask' },
    ]));
    expect(rows[0].side).toBe('매도');
    expect(rows[0].orderNumber).toBe('U1');
  });

  it('남은수량을 못 읽으면 체결량도 지어내지 않는다(null)', () => {
    const rows = pendingRows(instanceOpenOrdersToPendingRaw([
      { ...ITEM, remaining_quantity: Number.NaN },
    ]));
    expect(rows[0].executedValue).toBeNull();
  });

  it('items 가 null(물어보지 못했다)이면 «0건» 이 아니라 던진다', () => {
    expect(() => pendingRawFromOpenOrders({ items: null }, '사유')).toThrow(InstanceOpenOrdersUnavailable);
    expect(() => pendingRawFromOpenOrders(null, '사유')).toThrow(InstanceOpenOrdersUnavailable);
    expect(pendingRawFromOpenOrders({ items: [] }, '사유')).toEqual([]);
  });
});

describe('표 상태의 말', () => {
  it('조회해서 0건이면 옛 «이 장부만 조회» 고지가 아니라 계좌 기준으로 말한다', () => {
    const base = pendingListState({ loading: false, loaded: true, error: null, raw: [] });
    const st = instancePendingState(base, null);
    expect(st.kind).toBe('empty');
    expect(st.kind === 'empty' && st.queried).toBe(true);
    expect(st.kind === 'empty' && st.note).toBe(INSTANCE_PENDING_EMPTY_NOTE);
    expect(INSTANCE_PENDING_EMPTY_NOTE).not.toContain('장부만 조회');
  });

  it('조회 못 한 회는 failed 이고 사유를 싣고 «없다고 단정하지 않는다»', () => {
    const err = new InstanceOpenOrdersUnavailable('모의 계좌라 거래소에 걸린 주문이 없습니다.');
    const base = pendingListState({ loading: false, loaded: false, error: err, raw: null });
    const st = instancePendingState(base, err);
    expect(st.kind).toBe('failed');
    expect(st.kind === 'failed' && st.note).toContain('모의 계좌');
    expect(st.kind === 'failed' && st.note).toContain('단정하지 않습니다');
  });

  it('줄이 있으면 그대로 둔다', () => {
    const base = pendingListState({
      loading: false, loaded: true, error: null, raw: instanceOpenOrdersToPendingRaw([ITEM]),
    });
    expect(instancePendingState(base, null)).toBe(base);
  });

  it('취소 판정이 그 줄을 찾아 ready 를 낸다(옛 판정 함수가 그대로 돈다)', () => {
    const list = pendingListState({
      loading: false, loaded: true, error: null, raw: instanceOpenOrdersToPendingRaw([ITEM]),
    });
    const d = cancelDecision({ orderNo: '0000011111', list, panel: null });
    expect(d.kind).toBe('ready');
    // 목록에 없는 번호는 «꼬리» 없이 막는다(증권사 앱으로 보내지 않는다).
    const miss = cancelDecision({ orderNo: '999', list, panel: null });
    expect(miss.kind).toBe('blocked');
    expect(miss.kind === 'blocked' && miss.note).not.toContain('증권사·거래소 앱에서 해 주세요');
  });
});

describe('취소·정정 body', () => {
  const list = pendingListState({
    loading: false, loaded: true, error: null, raw: instanceOpenOrdersToPendingRaw([ITEM]),
  });
  const row = list.kind === 'rows' ? list.rows[0] : null;

  it('취소 body 는 번호·종목·구분·미체결 잔량을 싣는다', () => {
    expect(cancelRequestFor('0000011111', row)).toEqual({
      order_no: '0000011111', symbol: '005930', side: 'buy', qty: 7,
    });
  });

  it('줄을 모르면 번호만 보낸다(모르는 값을 지어내지 않는다)', () => {
    expect(cancelRequestFor('1', null)).toEqual({ order_no: '1' });
  });

  it('정정 수량은 체결분을 뺀 잔량 기준이다(주문량 10·체결 3 → 10 으로 정정 = 잔량 7)', () => {
    const d = modifyDecision({
      orderNo: '0000011111', list, qty: '10', price: '69000', isMarket: false, panel: null,
    });
    expect(d.kind).toBe('ready');
    if (d.kind !== 'ready') return;
    expect(modifyRequestFor(d.body, row)).toEqual({
      order_no: '0000011111', symbol: '005930', qty: 7, price: 69000, side: 'buy',
    });
  });

  it('종목을 모르면 정정은 보내지 않는다(null)', () => {
    expect(modifyRequestFor({ order_number: '1', new_price: 1, new_quantity: 1 }, null)).toBeNull();
  });
});

describe('결과를 정직하게 읽는다', () => {
  it('ok 가 true 가 아니면 성공이 아니다(기본 실패)', () => {
    expect(manageOutcome({}, 'cancel').ok).toBe(false);
    expect(manageOutcome(null, 'cancel').ok).toBe(false);
    expect(manageOutcome({ ok: 'yes' }, 'cancel').ok).toBe(false);
    expect(manageOutcome({ ok: true }, 'cancel').ok).toBe(true);
  });

  it('브로커 원문을 그대로 싣는다', () => {
    const o = manageOutcome({ ok: false, message: '원주문이 존재하지 않습니다.' }, 'cancel');
    expect(o.text).toBe('원주문이 존재하지 않습니다.');
    expect(o.title).toBe('취소하지 못했습니다');
  });

  it('접수 불명은 «실패» 라고 못 박지 않는다', () => {
    const o = manageOutcome({ ok: false, unconfirmed: true, message: '확인해 주세요' }, 'cancel');
    expect(o.title).toContain('확인하지 못했습니다');
    expect(o.title).not.toContain('취소하지 못했습니다');
  });

  it('정정 성공은 새 주문번호를 알려 준다', () => {
    const o = manageOutcome({ ok: true, new_order_no: '0000099999' }, 'modify');
    expect(o.text).toContain('0000099999');
  });
});

describe('501 — 이 계좌 종류는 앱에서 미지원', () => {
  it('API Error: 501 을 알아본다(다른 코드는 아니다)', () => {
    expect(isUnsupportedManageError(new Error('API Error: 501 — 어쩌구'))).toBe(true);
    expect(isUnsupportedManageError(new Error('API Error: 500 — x'))).toBe(false);
    expect(isUnsupportedManageError(new Error('API Error: 5010'))).toBe(false);
    expect(isUnsupportedManageError('API Error: 501')).toBe(true);
    expect(isUnsupportedManageError(null)).toBe(false);
  });

  it('취소 501 은 정직한 안내 문장을 쓴다', () => {
    expect(MANAGE_UNSUPPORTED_TEXT).toBe(
      '이 계좌 종류는 앱에서 취소를 아직 지원하지 않습니다 — 증권사 앱에서 취소해 주세요',
    );
    const a = manageFailAlert(new Error('API Error: 501 — 이 계좌는'), 'cancel');
    expect(a.text).toBe(MANAGE_UNSUPPORTED_TEXT);
  });

  it('그 밖의 서버 사유는 그대로 싣는다', () => {
    const a = manageFailAlert(new Error('API Error: 503 — 플랫폼 긴급 정지 중(전체 자산군)'), 'cancel');
    expect(a.text).toContain('플랫폼 긴급 정지 중');
  });
});

describe('배선 — order.tsx 와 client.ts', () => {
  const order = readFileSync(join(__dirname, '../../app/order.tsx'), 'utf-8');
  const client = readFileSync(join(__dirname, '../api/client.ts'), 'utf-8');

  it('client 가 새 두 라우트를 부른다', () => {
    expect(client).toContain('`/api/instances/${id}/cancel`');
    expect(client).toContain('`/api/instances/${id}/modify`');
  });

  it('인스턴스 모드에서 취소·정정은 새 라우트를, 표는 open-orders 를 쓴다', () => {
    expect(order).toContain('api.cancelInstanceOrder(instanceTargetId');
    expect(order).toContain('api.modifyInstanceOrder(instanceTargetId');
    expect(order).toContain('fetchInstanceOpenOrders(instanceTargetId)');
    // 옛 Order 표 경로는 «인스턴스 모드가 아닐 때» 만 남는다.
    expect(order).toContain('if (instanceTargetId === null) return api.getPending();');
  });
});
