import { describe, it, expect } from 'vitest';
import { filledQtyNoteText, filledQtyNoteTextFor } from './filledQtyNote';
import { stepQty, sanitizeQtyInput } from './orderNumberField';

const NOTE = '[최대] 매수가능 10,000,000원 · 주문가 1,000원 기준 9,970주를 채웠습니다.';

describe('filledQtyNoteText', () => {
  it('버튼을 안 눌렀으면 아무 말도 안 한다', () => {
    expect(filledQtyNoteText(null, '3')).toBeNull();
  });

  it('채운 수가 그대로 있으면 그때 한 말을 그대로 낸다', () => {
    expect(filledQtyNoteText({ qty: '9970', note: NOTE }, '9970')).toBe(NOTE);
  });

  it('★[-] 로 수량을 줄이면 그 문장은 사라진다 — 3주를 9,970주라 설명하지 않는다★', () => {
    const filled = { qty: '9970', note: NOTE };
    expect(filledQtyNoteText(filled, stepQty('9970', -1))).toBeNull();
  });

  it('[+] 로 늘려도 사라진다', () => {
    expect(filledQtyNoteText({ qty: '9970', note: NOTE }, stepQty('9970', 1))).toBeNull();
  });

  it('손으로 다른 수를 치면 사라진다', () => {
    expect(filledQtyNoteText({ qty: '9970', note: NOTE }, sanitizeQtyInput('12'))).toBeNull();
  });

  it('수량 칸을 비우면 사라진다 — 빈 칸에 대해 주수를 설명하지 않는다', () => {
    expect(filledQtyNoteText({ qty: '9970', note: NOTE }, '')).toBeNull();
  });

  it('같은 수를 다시 치면 문장도 돌아온다 — 참인 말을 숨기지 않는다', () => {
    const filled = { qty: '9970', note: NOTE };
    const edited = stepQty('9970', -1);
    expect(filledQtyNoteText(filled, edited)).toBeNull();
    expect(filledQtyNoteText(filled, stepQty(edited, 1))).toBe(NOTE);
  });

  it('채운 수가 1주라도 규칙은 같다 — 매도 [전량]·정정 [전량] 도 이 한 벌을 쓴다', () => {
    const sellNote = '이 계좌 보유 1주를 채웠습니다.';
    expect(filledQtyNoteText({ qty: '1', note: sellNote }, '1')).toBe(sellNote);
    expect(filledQtyNoteText({ qty: '1', note: sellNote }, '2')).toBeNull();
  });
});

// 정정/취소 탭 — 주문번호까지 함께 견준다 (조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁷)
describe('filledQtyNoteTextFor', () => {
  const NOTE2 = '표의 줄을 눌러 이 주문의 주문량 10 을 채웠습니다.';
  const filled = { qty: '10', note: NOTE2, orderNo: 'A1' };

  it('안 눌렀으면 아무 말도 안 한다', () => {
    expect(filledQtyNoteTextFor(null, '10', 'A1')).toBeNull();
  });

  it('같은 주문·같은 수량이면 그때 한 말을 그대로 낸다', () => {
    expect(filledQtyNoteTextFor(filled, '10', 'A1')).toBe(NOTE2);
  });

  it('★다른 주문으로 옮겨 가면 사라진다 — 남의 주문량을 설명하지 않는다★', () => {
    expect(filledQtyNoteTextFor(filled, '10', 'B2')).toBeNull();
  });

  it('수량을 고치면 사라진다 — 수량 규칙은 `filledQtyNoteText` 와 같다', () => {
    expect(filledQtyNoteTextFor(filled, stepQty('10', -1), 'A1')).toBeNull();
  });

  it('주문번호 칸의 앞뒤 공백은 담아 둘 때와 같은 잣대로 다듬어 견준다', () => {
    expect(filledQtyNoteTextFor(filled, '10', '  A1 ')).toBe(NOTE2);
  });

  it('주문번호와 수량이 그때와 같아지면 문장도 돌아온다', () => {
    const edited = stepQty('10', 1);
    expect(filledQtyNoteTextFor(filled, edited, 'A1')).toBeNull();
    expect(filledQtyNoteTextFor(filled, stepQty(edited, -1), 'A1')).toBe(NOTE2);
  });
});
