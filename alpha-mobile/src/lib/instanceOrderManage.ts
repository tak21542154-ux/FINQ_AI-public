// 폰 「주문 > 정정/취소」 탭 — 인스턴스 주문의 미체결 조회·취소·정정 (WO-B5, 2026-10-28)
//
// ★왜 이 파일이 생겼나★ 폰이 내는 주문은 `POST /api/instances/{id}/order` 로 나가는데 그 경로는
// DB `Order` 표에 행을 남기지 않는다. 표(`/api/account/pending`)·취소(`/api/order/cancel`)·
// 정정(`/api/order/modify`)은 그 `Order` 표만 봐서, 앱에서 낸 지정가를 앱에서 지울 수 없었다.
// 이제 표는 `GET /api/instances/{id}/open-orders`, 취소·정정은 `POST /api/instances/{id}/cancel|modify`
// 를 쓴다(서버: `routes/instances.py` 끝 · `services/instance_order_manage.py`).
//
// ★기존 판정(`cancelDecision`·`modifyDecision`·`pendingListState` …)을 그대로 쓴다★
// 미체결 목록을 옛 `Order` 줄 모양(`RawPendingOrder`)으로 옮겨 넣으면 번호 판정·재조회·확인창이
// 한 글자도 안 바뀐다. 여기서는 옮기는 일과 새 라우트의 결과를 정직하게 읽는 일만 한다.
//
// ★§178★ 서버가 `ok:true` 를 말한 회만 성공이다. 501(이 계좌 종류는 취소 미지원)은 증권사 앱으로
// 보내고, 접수 여부를 모르는 회(`unconfirmed`·통신 끊김)는 「실패」로 못 박지 않는다.

import type { InstanceOpenOrder } from '../api/client';
import type { PendingListState, PendingRow, RawPendingOrder } from './pendingOrdersView';
import { PENDING_EMPTY_NOTE } from './pendingOrdersView';
import type { ModifyBody } from './modifyPendingOrder';
import { apiErrorText } from './apiErrorText';
import { ORDER_SENT_UNKNOWN_TITLE, orderSentUnknownText } from './orderSendReach';

/** 서버가 501 을 줄 때 고객에게 하는 말. */
export const MANAGE_UNSUPPORTED_TEXT =
  '이 계좌 종류는 앱에서 취소를 아직 지원하지 않습니다 — 증권사 앱에서 취소해 주세요';

/** 정정이 501 일 때(코인·ccxt 등 정정 자체가 없는 연결). */
export const MODIFY_UNSUPPORTED_TEXT =
  '이 계좌 종류는 앱에서 정정을 아직 지원하지 않습니다 — 취소 후 다시 주문하거나 증권사 앱에서 정정해 주세요';

/** 표 0건일 때 — 이제 이 표는 «이 계좌의 증권사·거래소에 걸린 주문» 이다. */
export const INSTANCE_PENDING_EMPTY_NOTE = `${PENDING_EMPTY_NOTE}\n선택한 계좌의 증권사·거래소에 걸려 있는 주문 기준입니다.`;

/** 조회 못 한 회의 꼬리. 사유 문장은 아래 칸이 적는다. */
export const INSTANCE_PENDING_UNAVAILABLE_TAIL = '미체결 주문이 없다고 단정하지 않습니다.';

/** 목록이 «물어보지 못했다»(`items: null`)로 왔을 때 던지는 값 — 사유 문장을 담는다. */
export class InstanceOpenOrdersUnavailable extends Error {
  readonly note: string;
  constructor(note: string) {
    super(note);
    this.name = 'InstanceOpenOrdersUnavailable';
    this.note = note;
  }
}

function finite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** 서버 side(`bid`/`ask`/`buy`/`sell`)를 표가 읽는 어휘로. 모르면 받은 말 그대로. */
function sideOf(side: unknown): string {
  const s = typeof side === 'string' ? side.trim().toLowerCase() : '';
  if (s === 'bid' || s === 'buy') return 'buy';
  if (s === 'ask' || s === 'sell') return 'sell';
  return typeof side === 'string' ? side : '';
}

/**
 * 인스턴스 미체결 줄 → 옛 표 줄 모양.
 * 체결량은 `주문량 - 남은수량` 으로 **셀 수 있을 때만** 채운다(못 세면 null — 0 으로 치지 않는다).
 */
export function instanceOpenOrdersToPendingRaw(items: InstanceOpenOrder[]): RawPendingOrder[] {
  return items.map((i) => {
    const qty = finite(i.quantity);
    const left = finite(i.remaining_quantity);
    return {
      order_number: i.order_no ?? i.order_id,
      stock_code: i.symbol,
      stock_name: i.symbol,
      order_type: sideOf(i.side),
      order_price: finite(i.price),
      order_quantity: qty,
      executed_quantity: qty !== null && left !== null ? Math.max(0, qty - left) : null,
    };
  });
}

/**
 * 표를 채울 한 벌 — `resp.items` 가 배열일 때만 줄이다. `null`(물어보지 못했다)은 던진다.
 * ★`[]` 와 `null` 을 뭉치지 않는다★ 던진 쪽은 표가 「조회 실패」 갈래로 선다 — 취소는 막지 않는다.
 */
export function pendingRawFromOpenOrders(
  resp: { items: InstanceOpenOrder[] | null } | null,
  unavailableNote: string,
): RawPendingOrder[] {
  if (!resp || !Array.isArray(resp.items)) throw new InstanceOpenOrdersUnavailable(unavailableNote);
  return instanceOpenOrdersToPendingRaw(resp.items);
}

/**
 * 인스턴스 모드의 표 상태. 기본 판정은 `pendingListState` 가 한 것을 받아, 말만 바꾼다
 * (옛 「이 표는 Order 장부만 조회합니다」 고지는 이제 거짓이다).
 */
export function instancePendingState(base: PendingListState, error: unknown): PendingListState {
  if (error instanceof InstanceOpenOrdersUnavailable) {
    return { kind: 'failed', note: `${error.note}\n${INSTANCE_PENDING_UNAVAILABLE_TAIL}` };
  }
  if (base.kind === 'empty' && base.queried) return { ...base, note: INSTANCE_PENDING_EMPTY_NOTE };
  return base;
}

/** 계좌 줄 꼬리 — 인스턴스 모드에서는 이 탭도 고른 계좌를 쓴다. */
export const INSTANCE_TAB_SUFFIX_MODIFY = ' 의 미체결 주문을 조회·정정·취소합니다';

/** 서버 `POST /{id}/cancel` body. */
export interface InstanceCancelRequest {
  order_no: string;
  symbol?: string;
  side?: 'buy' | 'sell';
  qty?: number;
}

/** 서버 `POST /{id}/modify` body. */
export interface InstanceModifyRequest {
  order_no: string;
  symbol: string;
  side?: 'buy' | 'sell';
  qty: number;
  price: number;
}

function rowSide(row: PendingRow | null | undefined): 'buy' | 'sell' | undefined {
  if (!row) return undefined;
  if (row.side === '매수') return 'buy';
  if (row.side === '매도') return 'sell';
  return undefined;
}

function rowSymbol(row: PendingRow | null | undefined): string | undefined {
  return row && row.name && row.name !== '-' ? row.name : undefined;
}

/** 취소 body — 줄을 아는 만큼만 싣는다(모르는 값을 지어내지 않는다). */
export function cancelRequestFor(orderNumber: string, row: PendingRow | null | undefined): InstanceCancelRequest {
  const req: InstanceCancelRequest = { order_no: orderNumber };
  const symbol = rowSymbol(row);
  if (symbol) req.symbol = symbol;
  const side = rowSide(row);
  if (side) req.side = side;
  if (row && row.unfilledValue !== null && row.unfilledValue > 0) req.qty = row.unfilledValue;
  return req;
}

/**
 * 정정 body. ★화면의 «수량» 은 체결분을 포함한 주문량이다(`allQtyNote`)★ 증권사 정정 수량은
 * **미체결 잔량 기준**이므로 체결된 만큼을 빼서 보낸다. 줄(종목)을 모르면 `null` — 보내지 않는다.
 */
export function modifyRequestFor(body: ModifyBody, row: PendingRow | null | undefined): InstanceModifyRequest | null {
  const symbol = rowSymbol(row);
  if (!symbol) return null;
  const executed = row && row.executedValue !== null ? row.executedValue : 0;
  const qty = body.new_quantity - executed;
  if (!(qty > 0)) return null;
  const req: InstanceModifyRequest = {
    order_no: body.order_number,
    symbol,
    qty,
    price: body.new_price,
  };
  const side = rowSide(row);
  if (side) req.side = side;
  return req;
}

export type ManageKind = 'cancel' | 'modify';

const TITLE: Record<ManageKind, string> = { cancel: '주문 취소', modify: '주문 정정' };
const FAIL_TITLE: Record<ManageKind, string> = { cancel: '취소하지 못했습니다', modify: '정정하지 못했습니다' };
const UNCONFIRMED_TITLE: Record<ManageKind, string> = {
  cancel: '취소 접수 여부를 확인하지 못했습니다',
  modify: '정정 접수 여부를 확인하지 못했습니다',
};

export interface ManageOutcome {
  ok: boolean;
  title: string;
  text: string;
}

/**
 * 서버가 **답을 준** 회의 결과. `ok === true` 만 성공이다(§178) — 기본은 실패.
 * 브로커 원문(`message`)은 그대로 싣는다.
 */
export function manageOutcome(data: unknown, kind: ManageKind): ManageOutcome {
  const d = (data && typeof data === 'object' ? data : {}) as {
    ok?: unknown; message?: unknown; unconfirmed?: unknown; new_order_no?: unknown;
  };
  const msg = typeof d.message === 'string' ? d.message.trim() : '';
  if (d.ok === true) {
    const done = kind === 'cancel' ? '취소 요청이 처리되었습니다.' : '정정 요청이 처리되었습니다.';
    const next = typeof d.new_order_no === 'string' && d.new_order_no
      ? `\n새 주문번호 ${d.new_order_no} (정정하면 번호가 바뀔 수 있습니다)`
      : '';
    return { ok: true, title: TITLE[kind], text: `${msg || done}${next}` };
  }
  if (d.unconfirmed === true) {
    return { ok: false, title: UNCONFIRMED_TITLE[kind], text: msg || '미체결 목록을 다시 조회해 확인해 주세요.' };
  }
  return { ok: false, title: FAIL_TITLE[kind], text: msg || `주문을 ${kind === 'cancel' ? '취소' : '정정'}하지 못했습니다.` };
}

/** `API Error: 501 — …` 인가. 서버가 «이 연결은 미지원» 이라고 답한 회다. */
export function isUnsupportedManageError(err: unknown): boolean {
  const m = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return /^API Error:\s*501\b/.test(m);
}

/**
 * 던져진 회의 알림. 501 은 증권사 앱으로 보내고, 통신이 끊긴 회는 「실패」로 못 박지 않는다
 * (취소가 이미 처리됐을 수 있다 — `orderSendReach` 한 벌).
 */
export function manageFailAlert(err: unknown, kind: ManageKind): { title: string; text: string } {
  if (isUnsupportedManageError(err)) {
    return {
      title: FAIL_TITLE[kind],
      text: kind === 'cancel' ? MANAGE_UNSUPPORTED_TEXT : MODIFY_UNSUPPORTED_TEXT,
    };
  }
  const unknown = orderSentUnknownText(err, kind);
  if (unknown !== null) return { title: ORDER_SENT_UNKNOWN_TITLE[kind], text: unknown };
  return { title: FAIL_TITLE[kind], text: apiErrorText(err, `주문을 ${kind === 'cancel' ? '취소' : '정정'}하지 못했습니다.`) };
}
