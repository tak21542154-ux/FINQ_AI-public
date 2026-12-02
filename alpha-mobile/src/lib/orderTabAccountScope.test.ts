import { describe, it, expect } from 'vitest';
import {
  orderTabAccountScope,
  ORDER_TAB_SUFFIX_TRADE,
  ORDER_TAB_SUFFIX_MODIFY,
  ORDER_TAB_NOTE_MODIFY,
  PENDING_ACCOUNT_SCOPE_NOTE,
} from './orderTabAccountScope';

describe('orderTabAccountScope — 매수·매도 탭은 예전 그대로다', () => {
  it('매수 탭은 「로 주문이 나갑니다」 — 이 탭에서는 실제로 그 계좌로 나간다', () => {
    const r = orderTabAccountScope({ side: 'buy' });
    expect(r.accountSuffix).toBe(ORDER_TAB_SUFFIX_TRADE);
    expect(r.accountNote).toBeNull();
    expect(r.pendingScopeNote).toBeNull();
  });

  it('매도 탭도 같다', () => {
    const r = orderTabAccountScope({ side: 'sell' });
    expect(r.accountSuffix).toBe(ORDER_TAB_SUFFIX_TRADE);
    expect(r.accountNote).toBeNull();
  });

  it('매수·매도 탭에는 미체결 표가 없다 — 갈래를 넘겨도 표 고지는 안 나온다', () => {
    for (const side of ['buy', 'sell'] as const) {
      const r = orderTabAccountScope({ side, pendingKind: 'rows', pendingQueried: true });
      expect(r.pendingScopeNote).toBeNull();
    }
  });
});

describe('orderTabAccountScope — 정정/취소 탭은 계좌를 안 쓴다(§178)', () => {
  it('「나갑니다」라고 말하지 않는다 — 그 말은 이 탭에서 거짓이다', () => {
    const r = orderTabAccountScope({ side: 'modify' });
    expect(r.accountSuffix).toBe(ORDER_TAB_SUFFIX_MODIFY);
    expect(r.accountSuffix).not.toContain('주문이 나갑니다');
  });

  it('무엇이 [정정]·[취소] 를 가르는지 한 줄로 적는다', () => {
    const r = orderTabAccountScope({ side: 'modify' });
    expect(r.accountNote).toBe(ORDER_TAB_NOTE_MODIFY);
    expect(r.accountNote).toContain('주문번호');
  });

  it('계좌 줄 자체를 지우지는 않는다 — 지금 고른 계좌는 알아야 하고 여기서 바꿔도 된다', () => {
    const r = orderTabAccountScope({ side: 'modify' });
    expect(r.accountSuffix.trim().length).toBeGreaterThan(0);
  });
});

describe('orderTabAccountScope — 미체결 표 범위 고지', () => {
  it('줄이 서 있으면 적는다 — 그 줄들을 「이 계좌 것」으로 읽는 순간이다', () => {
    const r = orderTabAccountScope({ side: 'modify', pendingKind: 'rows' });
    expect(r.pendingScopeNote).toBe(PENDING_ACCOUNT_SCOPE_NOTE);
  });

  it('재 봤는데 0건일 때도 적는다 — 「계좌를 잘못 골라서 비었나」로 읽지 않게', () => {
    const r = orderTabAccountScope({
      side: 'modify',
      pendingKind: 'empty',
      pendingQueried: true,
    });
    expect(r.pendingScopeNote).toBe(PENDING_ACCOUNT_SCOPE_NOTE);
  });

  it('아직 조회한 적이 없으면 안 적는다 — 표에 「아직 조회하지 않았습니다」가 서 있다', () => {
    const r = orderTabAccountScope({
      side: 'modify',
      pendingKind: 'empty',
      pendingQueried: false,
    });
    expect(r.pendingScopeNote).toBeNull();
  });

  it('queried 를 안 넘기면 0건이어도 안 적는다 — 모르면 말하지 않는다', () => {
    const r = orderTabAccountScope({ side: 'modify', pendingKind: 'empty' });
    expect(r.pendingScopeNote).toBeNull();
  });

  it('조회 중·실패에는 겹쳐 말하지 않는다 — 표에 사유가 대신 서 있다', () => {
    for (const kind of ['loading', 'failed'] as const) {
      const r = orderTabAccountScope({ side: 'modify', pendingKind: kind });
      expect(r.pendingScopeNote).toBeNull();
    }
  });

  it('갈래를 아예 안 넘기면 안 적는다', () => {
    const r = orderTabAccountScope({ side: 'modify' });
    expect(r.pendingScopeNote).toBeNull();
  });

  it('「전부」라고 단정하지 않는다 — 장부 밖 주문이 있다는 꼬리 고지와 어긋나면 안 된다', () => {
    expect(PENDING_ACCOUNT_SCOPE_NOTE).not.toContain('전부');
    expect(PENDING_ACCOUNT_SCOPE_NOTE).toContain('계좌를 가리지 않습니다');
  });
});
