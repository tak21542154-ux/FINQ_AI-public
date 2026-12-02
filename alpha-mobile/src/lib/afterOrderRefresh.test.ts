import { describe, it, expect } from 'vitest';
import {
  afterOrderRefresh,
  afterOrderNote,
  AFTER_ORDER_SKIP_MODIFY,
  AFTER_ORDER_SKIP_REJECTED,
  AFTER_ORDER_SKIP_NO_INSTANCE,
  AFTER_ORDER_SKIP_NOT_SENT,
  AFTER_ORDER_UNSETTLED_TAIL,
} from './afterOrderRefresh';

describe('afterOrderRefresh — 주문 직후 다시 재기', () => {
  it('매수가 접수되면 매수가능 금액을 다시 잰다', () => {
    const r = afterOrderRefresh({ outcome: 'accepted', side: 'buy', instanceId: 7 });
    expect(r.kind).toBe('remeasure');
    if (r.kind !== 'remeasure') return;
    expect(r.target).toBe('buy');
    expect(r.note).toContain('매수가능 금액');
  });

  it('매도가 접수되면 보유 수량을 다시 잰다', () => {
    const r = afterOrderRefresh({ outcome: 'accepted', side: 'sell', instanceId: 7 });
    expect(r.kind).toBe('remeasure');
    if (r.kind !== 'remeasure') return;
    expect(r.target).toBe('sell');
    expect(r.note).toContain('보유 수량');
  });

  it('★반영됐다고 단정하지 않는다★ 접수 갈래의 문장은 유보로 끝난다', () => {
    const note = afterOrderNote('accepted', 'buy');
    expect(note).toContain(AFTER_ORDER_UNSETTLED_TAIL);
    expect(note).not.toContain('반영되었습니다');
    expect(note).not.toContain('반영됐습니다');
  });

  it('★접수되지 않은 주문에는 다시 재지 않는다★ 나간 주문이 없다', () => {
    for (const side of ['buy', 'sell'] as const) {
      const r = afterOrderRefresh({ outcome: 'rejected', side, instanceId: 7 });
      expect(r).toEqual({ kind: 'skip', why: AFTER_ORDER_SKIP_REJECTED });
    }
  });

  it('접수됐는지 모르는 갈래에서도 다시 잰다 — 다만 무엇을 모르는지 적는다', () => {
    const r = afterOrderRefresh({ outcome: 'unknown', side: 'buy', instanceId: 7 });
    expect(r.kind).toBe('remeasure');
    if (r.kind !== 'remeasure') return;
    expect(r.note).toContain('접수됐는지 알 수 없어');
    expect(r.note).toContain('반영했는지도 알 수 없습니다');
  });

  it('정정/취소 탭에는 이 두 줄이 없다 — 두드리지 않는다', () => {
    const r = afterOrderRefresh({ outcome: 'accepted', side: 'modify', instanceId: 7 });
    expect(r).toEqual({ kind: 'skip', why: AFTER_ORDER_SKIP_MODIFY });
  });

  it('계좌가 없으면 물어볼 곳이 없다', () => {
    const r = afterOrderRefresh({ outcome: 'accepted', side: 'buy', instanceId: null });
    expect(r).toEqual({ kind: 'skip', why: AFTER_ORDER_SKIP_NO_INSTANCE });
  });

  it('접수되지 않은 주문은 계좌 유무보다 먼저 걸린다 — 사유가 섞이지 않는다', () => {
    const r = afterOrderRefresh({ outcome: 'rejected', side: 'buy', instanceId: null });
    expect(r).toEqual({ kind: 'skip', why: AFTER_ORDER_SKIP_REJECTED });
  });

  it('두 탭의 문장은 재는 값의 이름만 다르다 — 새 어휘를 만들지 않았다', () => {
    expect(afterOrderNote('accepted', 'buy').replace('매수가능 금액', 'X')).toBe(
      afterOrderNote('accepted', 'sell').replace('보유 수량', 'X'),
    );
    expect(afterOrderNote('unknown', 'buy').replace('매수가능 금액', 'X')).toBe(
      afterOrderNote('unknown', 'sell').replace('보유 수량', 'X'),
    );
  });
});

// ── 나간 주문이 «없는» 회 (2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽⁸⁾) ──────────────────
//
// `ok:true` 인데 어댑터가 밖으로 안 보낸 회다. 다시 재지 않는 것은 `rejected` 와 같지만
// **사유가 갈려야** 한다 — 「서버가 접수하지 않았다」와 「요청이 나가지 않았다」는
// 다른 사실이다.
describe('afterOrderRefresh — 밖으로 나가지 않은 주문', () => {
  it('다시 재지 않는다 — 나간 주문이 없으니 화면의 수가 낡지 않았다', () => {
    const r = afterOrderRefresh({ outcome: 'not_sent', side: 'buy', instanceId: 7 });
    expect(r).toEqual({ kind: 'skip', why: AFTER_ORDER_SKIP_NOT_SENT });
  });

  it('매도 탭도 같다', () => {
    const r = afterOrderRefresh({ outcome: 'not_sent', side: 'sell', instanceId: 7 });
    expect(r).toEqual({ kind: 'skip', why: AFTER_ORDER_SKIP_NOT_SENT });
  });

  it('«거절» 과 사유가 섞이지 않는다 — 두 사실이 다르다', () => {
    expect(AFTER_ORDER_SKIP_NOT_SENT).not.toBe(AFTER_ORDER_SKIP_REJECTED);
  });

  it('계좌가 없는 회보다 먼저 걸린다 — 사유가 섞이지 않는다', () => {
    const r = afterOrderRefresh({ outcome: 'not_sent', side: 'buy', instanceId: null });
    expect(r).toEqual({ kind: 'skip', why: AFTER_ORDER_SKIP_NOT_SENT });
  });
});
