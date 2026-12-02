import { describe, it, expect } from 'vitest';
import {
  openOrdersLeftNote,
  CRYPTO_STOP_ORDERS_LEFT_TITLE,
  SCHEDULED_CANCEL_ORDERS_LEFT_TITLE,
} from './openOrdersLeft';

describe('openOrdersLeftNote', () => {
  it('서버가 준 문장을 그대로 꺼낸다', () => {
    expect(
      openOrdersLeftNote({
        ok: true,
        open_orders_note: '중지했지만 미체결 주문 2건을 취소하지 못했습니다 — 거래소에 그대로 남아 있습니다. 거래소에서 직접 취소해 주세요.',
      }),
    ).toContain('2건');
  });

  it('할 말이 없으면(null) 아무것도 띄우지 않는다 — 전부 취소된 회다', () => {
    expect(openOrdersLeftNote({ ok: true, open_orders_note: null })).toBeNull();
  });

  it('칸이 아예 없는 옛 서버는 종전과 같다 — 없는 칸을 지어내지 않는다', () => {
    expect(openOrdersLeftNote({ ok: true, status: 'stopped' })).toBeNull();
  });

  it('[시작] 응답에는 그 칸이 없다 — 부르는 쪽이 갈래를 나눌 필요가 없다', () => {
    expect(openOrdersLeftNote({ ok: true, status: 'running' })).toBeNull();
  });

  it('빈 문자열·공백은 문장이 아니다', () => {
    expect(openOrdersLeftNote({ open_orders_note: '   ' })).toBeNull();
  });

  it('문자열이 아닌 값은 받지 않는다', () => {
    expect(openOrdersLeftNote({ open_orders_note: 3 })).toBeNull();
    expect(openOrdersLeftNote(null)).toBeNull();
    expect(openOrdersLeftNote('중지 완료')).toBeNull();
    expect(openOrdersLeftNote(undefined)).toBeNull();
  });

  it('제목은 «실패» 가 아니다 — 중지 자체는 됐다', () => {
    expect(CRYPTO_STOP_ORDERS_LEFT_TITLE).toBe('전략은 중지됐습니다');
    expect(CRYPTO_STOP_ORDERS_LEFT_TITLE).not.toContain('실패');
  });
});

// ── 예약매매 [취소] 응답 — 같은 칸을 같은 규칙으로 읽는다 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ) ──
describe('예약매매 취소 응답', () => {
  it('취소 응답의 open_orders_note 도 같은 함수가 꺼낸다', () => {
    expect(
      openOrdersLeftNote({
        id: 12,
        status: 'cancelled',
        unsettled_orders: { checked: true, acked: 2, submitting: 0, error: null },
        open_orders_note: '전략은 취소됐지만 증권사에 낸 주문 2건이 아직 체결되지 않았습니다.',
      }),
    ).toBe('전략은 취소됐지만 증권사에 낸 주문 2건이 아직 체결되지 않았습니다.');
  });

  it('미확정 주문이 0건이면 서버가 칸을 안 주고, 화면은 아무 말도 하지 않는다', () => {
    expect(
      openOrdersLeftNote({
        id: 12,
        status: 'cancelled',
        unsettled_orders: { checked: true, acked: 0, submitting: 0, error: null },
      }),
    ).toBeNull();
  });

  it('제목은 중지와 취소가 갈린다 — 둘 다 「실패」가 아니다', () => {
    expect(SCHEDULED_CANCEL_ORDERS_LEFT_TITLE).not.toBe(CRYPTO_STOP_ORDERS_LEFT_TITLE);
    expect(SCHEDULED_CANCEL_ORDERS_LEFT_TITLE).not.toContain('실패');
  });
});
