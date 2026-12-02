import { describe, it, expect } from 'vitest';
import {
  PENDING_NO_AUTO_REFRESH,
  measuredClockText,
  openOrdersMeasuredNote,
  pendingMeasuredNote,
} from './pendingMeasuredAt';
import {
  OPEN_ORDERS_AUTO_REFRESH_HINT,
  OPEN_ORDERS_REFRESH_MS,
} from './openOrdersAutoRefresh';
import type { CoinOpenOrdersState } from './coinOpenOrders';
import type { PendingListState } from './pendingOrdersView';

/** 2026-09-10 14:32 (폰 로컬 시각). Date 로 만들어 시간대에 안 매이게 한다. */
const AT_1432 = new Date(2026, 8, 10, 14, 32, 7).getTime();
const AT_0905 = new Date(2026, 8, 10, 9, 5, 0).getTime();

const rows: PendingListState = { kind: 'rows', rows: [] as never[] };
const emptyQueried: PendingListState = { kind: 'empty', note: '없습니다', queried: true };
const emptyNotQueried: PendingListState = { kind: 'empty', note: '아직', queried: false };
const loading: PendingListState = { kind: 'loading', note: '재는 중' };
const failed: PendingListState = { kind: 'failed', note: '못 받았습니다' };

describe('measuredClockText — 지어낸 시각을 적지 않는다', () => {
  it('두 자리로 맞춘다', () => {
    expect(measuredClockText(AT_1432)).toBe('14:32');
    expect(measuredClockText(AT_0905)).toBe('09:05');
  });

  it('못 읽는 값이면 null 이다', () => {
    expect(measuredClockText(null)).toBeNull();
    expect(measuredClockText(0)).toBeNull();
    expect(measuredClockText(-1)).toBeNull();
    expect(measuredClockText(Number.NaN)).toBeNull();
    expect(measuredClockText(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('pendingMeasuredNote — 잰 회에만 말한다(§178)', () => {
  it('줄이 있으면 언제 받은 것인지와 「스스로 갱신되지 않는다」를 함께 적는다', () => {
    const note = pendingMeasuredNote(rows, AT_1432);
    expect(note).toContain('14:32');
    expect(note).toContain(PENDING_NO_AUTO_REFRESH);
  });

  it('★조회해서 0건인 회에도 적는다★ — 낡으면 가장 위험한 문장이 그것이다', () => {
    expect(pendingMeasuredNote(emptyQueried, AT_1432)).toContain('14:32');
  });

  it('아직 조회한 적이 없으면 아무 말도 안 한다 — 받은 목록이 아니다', () => {
    expect(pendingMeasuredNote(emptyNotQueried, AT_1432)).toBeNull();
  });

  it('재는 중에는 아무 말도 안 한다', () => {
    expect(pendingMeasuredNote(loading, AT_1432)).toBeNull();
  });

  it('★조회에 실패한 회에 「받았다」를 붙이지 않는다★', () => {
    expect(pendingMeasuredNote(failed, AT_1432)).toBeNull();
  });

  it('시각을 못 쥐었으면 줄이 있어도 아무 말도 안 한다', () => {
    expect(pendingMeasuredNote(rows, null)).toBeNull();
  });

  it('「다시 조회」 로 새로 받으라고까지 말한다 — 막고 끝내지 않는다', () => {
    expect(pendingMeasuredNote(rows, AT_1432)).toContain('[다시 조회]');
  });
});

// ── 「증권사·거래소 미체결 주문」 칸(조각 ᶜᵖⁿ-b⁶ᵃ³) ──────────────────────────
const ooRows: CoinOpenOrdersState = {
  kind: 'list',
  rows: [
    {
      order_id: 'A1', symbol: 'BTC/KRW', side: 'bid', order_type: 'limit',
      price: 100, quantity: 1, remaining_quantity: 1,
      created_at: '2026-09-18T05:00:00Z', state: 'wait',
    },
  ],
};
const ooEmpty: CoinOpenOrdersState = { kind: 'list', rows: [] };
const ooLoading: CoinOpenOrdersState = { kind: 'loading' };
const ooUnknown: CoinOpenOrdersState = {
  kind: 'unknown',
  note: '이 증권사 연결에는 미체결 조회가 없어 확인하지 못했습니다 — 증권사 앱에서 보세요.',
};

describe('openOrdersMeasuredNote — 물어본 회에만 말한다(§178)', () => {
  it('줄이 있으면 언제 받은 목록인지 적는다', () => {
    const note = openOrdersMeasuredNote(ooRows, AT_1432);
    expect(note).toContain('14:32');
    expect(note).toContain('받은 목록');
  });

  it('★0건에도 적는다 — 낡은 「없습니다」가 이중주문을 부른다★', () => {
    const note = openOrdersMeasuredNote(ooEmpty, AT_0905);
    expect(note).toContain('09:05');
  });

  it('★못 물어본 회에 「받았다」를 붙이지 않는다★', () => {
    expect(openOrdersMeasuredNote(ooUnknown, AT_1432)).toBeNull();
  });

  it('재는 중에는 아무 말도 안 한다', () => {
    expect(openOrdersMeasuredNote(ooLoading, AT_1432)).toBeNull();
  });

  it('시각을 못 쥐었으면 줄이 있어도 아무 말도 안 한다', () => {
    expect(openOrdersMeasuredNote(ooRows, null)).toBeNull();
    expect(openOrdersMeasuredNote(ooRows, 0)).toBeNull();
    expect(openOrdersMeasuredNote(ooRows, Number.NaN)).toBeNull();
  });

  it('★이 칸은 스스로 다시 받는다고 말한다 — 그리고 그 수는 실제 주기에서 나온다★', () => {
    const note = openOrdersMeasuredNote(ooRows, AT_1432);
    expect(note).toContain(OPEN_ORDERS_AUTO_REFRESH_HINT);
    // 글자에 적힌 수와 타이머에 들어가는 수가 어긋나면 화면이 없는 주기를 말한다(§178).
    expect(OPEN_ORDERS_AUTO_REFRESH_HINT).toContain(`${OPEN_ORDERS_REFRESH_MS / 1000}초`);
  });

  it('★없는 버튼을 가리키지 않는다★ 이 칸에는 [다시 조회] 가 없다', () => {
    expect(openOrdersMeasuredNote(ooRows, AT_1432)).not.toContain('[다시 조회]');
  });

  it('★위 표의 뒷문장을 그대로 두 번 적지 않는다★ 그 표는 여전히 스스로 갱신되지 않는다', () => {
    expect(openOrdersMeasuredNote(ooRows, AT_1432)).not.toContain(PENDING_NO_AUTO_REFRESH);
    // 위 표의 고지는 한 글자도 안 바뀐다 — [취소]·[정정]·[전량] 이 걸린 표라 얼려 뒀다.
    expect(pendingMeasuredNote(rows, AT_1432)).toContain(PENDING_NO_AUTO_REFRESH);
  });
});
