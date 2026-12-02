import { describe, it, expect } from 'vitest';
import { orderAccountCash, type AccountCashEntry } from './orderAccountCash';
import {
  BUYABLE_SCOPE_NOTE,
  CASH_FIELD_ORDERABLE,
  CASH_FIELD_ORDERABLE_LABEL,
  CASH_FIELD_UNNAMED_LABEL,
} from './buyableCash';

const idle: AccountCashEntry = { loading: false, loaded: false, error: null, raw: null };
const have = (cash: number, extra: Record<string, unknown> = {}): AccountCashEntry => ({
  loading: false,
  loaded: true,
  error: null,
  raw: { available_cash: cash, ...extra },
});

describe('orderAccountCash', () => {
  it('매수 탭이 아니면 한 줄도 안 낸다 — 살 때의 근거이기 때문이다', () => {
    const r = orderAccountCash({ isBuy: false, byId: { 1: have(1000) } });
    expect(r.byId).toEqual({});
    expect(r.scopeNote).toBeNull();
  });

  it('두드리지 않은 계좌에는 아무 줄도 안 그린다 — 침묵은 「0원」이 아니다', () => {
    const r = orderAccountCash({ isBuy: true, byId: { 1: idle } });
    expect(r.byId[1]).toBeUndefined();
    expect(r.scopeNote).toBeNull();
  });

  it('금액을 읽은 계좌에 「매수가능 …원」을 적는다', () => {
    const r = orderAccountCash({
      isBuy: true,
      byId: { 7: have(12_345_678, { cash_field_expected: true, cash_field: CASH_FIELD_ORDERABLE }) },
    });
    expect(r.byId[7]).toEqual({
      text: `${CASH_FIELD_ORDERABLE_LABEL} 12,345,678원`,
      measured: true,
    });
    expect(r.scopeNote).toBe(BUYABLE_SCOPE_NOTE);
  });

  it('이름표를 확인하지 못한 회는 「매수가능」이라 부르지 않는다(안내줄과 같은 한 벌)', () => {
    const r = orderAccountCash({
      isBuy: true,
      byId: { 3: have(500, { cash_field_expected: true }) },
    });
    expect(r.byId[3].measured).toBe(true);
    expect(r.byId[3].text).toBe(`${CASH_FIELD_UNNAMED_LABEL} 500원`);
    expect(r.byId[3].text).not.toContain(CASH_FIELD_ORDERABLE_LABEL);
  });

  it('가동중이 아닌 계좌는 사유를 그대로 옮기고 「돈이 없다」로 바꾸지 않는다', () => {
    const r = orderAccountCash({
      isBuy: true,
      byId: { 9: { loading: false, loaded: true, error: null, raw: { reason: 'not_running' } } },
    });
    expect(r.byId[9].measured).toBe(false);
    expect(r.byId[9].text).toContain('가동중이 아니라');
    expect(r.byId[9].text).not.toContain('0원');
    // 고르개 한 줄에 문단을 넣지 않는다 — 범위 고지는 목록 맨 위 한 번뿐이다.
    expect(r.byId[9].text).not.toContain('\n');
    expect(r.byId[9].text).not.toBe(BUYABLE_SCOPE_NOTE);
    expect(r.scopeNote).toBe(BUYABLE_SCOPE_NOTE);
  });

  it('실패한 회는 낡은 수를 남기지 않고 실패했다고 적는다', () => {
    const r = orderAccountCash({
      isBuy: true,
      byId: { 4: { loading: false, loaded: true, error: new Error('boom'), raw: { available_cash: 999 } } },
    });
    expect(r.byId[4].measured).toBe(false);
    expect(r.byId[4].text).not.toContain('999');
  });

  it('도는 중이면 「불러오는 중」이라 적고 잰 값이라 하지 않는다', () => {
    const r = orderAccountCash({
      isBuy: true,
      byId: { 5: { loading: true, loaded: false, error: null, raw: null } },
    });
    expect(r.byId[5].measured).toBe(false);
    expect(r.byId[5].text).toContain('불러오는 중');
  });

  it('계좌마다 따로 판정한다 — 한 계좌가 실패해도 다른 계좌의 수는 그대로 선다', () => {
    const r = orderAccountCash({
      isBuy: true,
      byId: {
        1: have(1_000_000),
        2: { loading: false, loaded: true, error: null, raw: { reason: 'not_running' } },
        3: idle,
      },
    });
    expect(r.byId[1].measured).toBe(true);
    expect(r.byId[2].measured).toBe(false);
    expect(r.byId[3]).toBeUndefined();
  });

  it('빈 목록이면 범위 고지도 안 적는다 — 할 말이 없으면 안 적는다', () => {
    expect(orderAccountCash({ isBuy: true, byId: {} })).toEqual({ byId: {}, scopeNote: null });
  });
});
