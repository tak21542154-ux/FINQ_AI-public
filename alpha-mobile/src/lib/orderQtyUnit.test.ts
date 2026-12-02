import { describe, it, expect } from 'vitest';
import {
  QTY_UNIT_BUTTON,
  QTY_UNIT_SENT,
  QTY_UNIT_AMOUNT_NOTE,
  PRICE_UNIT_TEXT,
  qtyUnitActive,
  qtyUnitAvailable,
  pressQtyUnit,
} from './orderQtyUnit';

describe('orderQtyUnit — 버튼 글자', () => {
  it('화면이 쓰던 글자 그대로다 — [주]·[가]', () => {
    expect(QTY_UNIT_BUTTON['주']).toBe('주');
    expect(QTY_UNIT_BUTTON['금액']).toBe('가');
  });
});

describe('orderQtyUnit — 어느 쪽이 켜져 있나', () => {
  it('이 폼이 전송하는 단위는 주다 (백엔드가 quantity 만 받는다)', () => {
    expect(QTY_UNIT_SENT).toBe('주');
  });

  it('[주] 만 살아 있는 색이다', () => {
    expect(qtyUnitActive('주')).toBe(true);
    expect(qtyUnitActive('금액')).toBe(false);
  });

  it('낼 수 있는 단위도 주 하나뿐이다', () => {
    expect(qtyUnitAvailable('주')).toBe(true);
    expect(qtyUnitAvailable('금액')).toBe(false);
  });
});

describe('orderQtyUnit — 눌렀을 때', () => {
  it('[주] 는 이미 켜진 단위라 바뀌지도, 말하지도 않는다', () => {
    const r = pressQtyUnit('주');
    expect(r.changed).toBe(false);
    expect(r.unit).toBe('주');
    expect(r.note).toBeNull();
  });

  it('★[가] 를 눌러도 단위가 바뀌지 않는다★ 바뀐 척하면 수량 칸에 금액을 치게 된다', () => {
    const r = pressQtyUnit('금액');
    expect(r.changed).toBe(false);
    expect(r.unit).toBe('주');
  });

  it('[가] 는 죽어 있지 않다 — 왜 못 쓰는지와 대신 무엇을 할지 말한다', () => {
    const r = pressQtyUnit('금액');
    expect(r.note).toBe(QTY_UNIT_AMOUNT_NOTE);
    expect(r.note).toContain('아직 제공하지 않습니다');
    expect(r.note).toContain('주 단위로 입력');
  });

  it('안내가 수량을 지어내지 않는다 — 숫자가 한 글자도 없다', () => {
    expect(QTY_UNIT_AMOUNT_NOTE).not.toMatch(/[0-9]/);
  });
});

describe('orderQtyUnit — 가격 단위', () => {
  it('국내주식 전용 폼이라 통화는 원 하나다 (고를 것이 없으니 버튼이 아니다)', () => {
    expect(PRICE_UNIT_TEXT).toBe('원');
  });
});
