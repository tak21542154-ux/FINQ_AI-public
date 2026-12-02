import { describe, it, expect } from 'vitest';
import {
  PARTIAL_FILL_TAG,
  PARTIAL_FILL_NOTE,
  PARTIAL_FILL_NOTE_WITH_ORDERED,
  executedOrderQty,
  executedQtyText,
  hasOrderedQty,
  orderedQtyText,
  partialFillNote,
  isPartialFill,
  executedFillTag,
  hasPartialFill,
} from './executedFillTag';

describe('executedFillTag — 부분체결만 표시한다', () => {
  it('라우트가 내는 PARTIAL 을 부분체결로 센다', () => {
    expect(isPartialFill('PARTIAL')).toBe(true);
    expect(executedFillTag('PARTIAL')).toBe(PARTIAL_FILL_TAG);
  });

  it('broker 가 적는 한글 "부분체결" 도 같은 판정이다', () => {
    expect(isPartialFill('부분체결')).toBe(true);
    expect(executedFillTag('부분체결')).toBe(PARTIAL_FILL_TAG);
  });

  it('앞뒤 공백·소문자를 받아도 같다', () => {
    expect(executedFillTag(' partial ')).toBe(PARTIAL_FILL_TAG);
    expect(executedFillTag(' 부분체결 ')).toBe(PARTIAL_FILL_TAG);
  });

  it('전량 체결 줄에는 아무것도 붙이지 않는다 — 고치기 전과 같은 픽셀이다', () => {
    expect(executedFillTag('EXECUTED')).toBeNull();
    expect(executedFillTag('체결')).toBeNull();
  });

  it('★status 가 없으면 「전량」이라고 하지 않는다 — 모르는 것이다★', () => {
    expect(executedFillTag(undefined)).toBeNull();
    expect(executedFillTag(null)).toBeNull();
    expect(executedFillTag('')).toBeNull();
    expect(executedFillTag(3)).toBeNull();
    expect(executedFillTag({})).toBeNull();
  });

  it('모르는 말도 태그 없이 지나간다(취소·거부 같은 말이 새로 와도 조용하다)', () => {
    expect(executedFillTag('취소')).toBeNull();
    expect(executedFillTag('PENDING')).toBeNull();
  });
});

describe('hasPartialFill — 안내를 낼지', () => {
  it('부분체결 줄이 하나라도 있으면 낸다', () => {
    expect(hasPartialFill([{ status: 'EXECUTED' }, { status: 'PARTIAL' }])).toBe(true);
  });

  it('전량 체결만 있으면 안 낸다', () => {
    expect(hasPartialFill([{ status: 'EXECUTED' }, { status: '체결' }])).toBe(false);
  });

  it('status 칸이 아예 없는 응답(구버전 서버)에는 안 낸다', () => {
    expect(hasPartialFill([{ order_number: '1' }, { order_number: '2' }])).toBe(false);
  });

  it('빈 표·배열이 아닌 값에는 안 낸다', () => {
    expect(hasPartialFill([])).toBe(false);
    expect(hasPartialFill(null)).toBe(false);
    expect(hasPartialFill(undefined)).toBe(false);
  });

  it('줄이 null 이어도 터지지 않는다', () => {
    expect(hasPartialFill([null, undefined, { status: 'PARTIAL' }])).toBe(true);
  });

  it('★그리는 줄만 세라 — 잘라낸 뒤의 배열을 넘기면 안내도 함께 사라진다★', () => {
    const rows = [{ status: 'EXECUTED' }, { status: 'EXECUTED' }, { status: 'PARTIAL' }];
    expect(hasPartialFill(rows)).toBe(true);
    expect(hasPartialFill(rows.slice(0, 2))).toBe(false);
  });
});

describe('문구', () => {
  it('태그는 두 글자다 — 좁은 셀에 들어가야 한다', () => {
    expect(PARTIAL_FILL_TAG).toBe('부분');
  });

  it('안내는 수량 칸이 무엇인지 밝힌다(주문 수량은 응답에 없다)', () => {
    expect(PARTIAL_FILL_NOTE).toContain('일부만 체결');
    expect(PARTIAL_FILL_NOTE).toContain('실제로 체결된 수량');
    expect(PARTIAL_FILL_NOTE).toContain('남은 수량은 이 표에 없습니다');
  });
});

// ── 주문 수량(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³) ──────────────────────────────────────────────
describe('executedOrderQty / orderedQtyText', () => {
  const row = (o: Record<string, unknown>) => ({
    status: 'PARTIAL', executed_quantity: 3, order_quantity: 10, ...o,
  });

  it('부분체결 줄에서 낸 주문 수량을 낸다', () => {
    expect(executedOrderQty(row({}))).toBe(10);
    expect(orderedQtyText(row({}))).toBe('주문 10');
  });

  it('전량 체결 줄에는 붙지 않는다 — 같은 수라 잡음만 는다', () => {
    expect(executedOrderQty(row({ status: 'EXECUTED', executed_quantity: 10 }))).toBeNull();
    expect(orderedQtyText(row({ status: 'EXECUTED', executed_quantity: 10 }))).toBeNull();
  });

  it('★모르면 말하지 않는다★ 칸이 없는 구버전 서버 · null · 0 이하', () => {
    expect(executedOrderQty(row({ order_quantity: undefined }))).toBeNull();
    expect(executedOrderQty(row({ order_quantity: null }))).toBeNull();
    // ★소수는 더 이상 '모르는 것' 이 아니다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)★ 종전에는 라우트가
    //   소수를 안 실어 줘 여기서도 버렸다. 이제 두 칸이 함께 `float` 다.
    expect(executedOrderQty(row({ order_quantity: 10.5 }))).toBe(10.5);
    expect(executedOrderQty(row({ order_quantity: 0 }))).toBeNull();
    expect(executedOrderQty(row({ order_quantity: -3 }))).toBeNull();
    expect(executedOrderQty(row({ order_quantity: '10' }))).toBeNull();
    expect(executedOrderQty(row({ order_quantity: NaN }))).toBeNull();
    expect(executedOrderQty(null)).toBeNull();
    expect(executedOrderQty(undefined)).toBeNull();
  });

  it('★어긋난 수는 보여주지 않는다★ 주문 ≤ 체결인데 부분이라 적힌 줄', () => {
    expect(executedOrderQty(row({ order_quantity: 3 }))).toBeNull();
    expect(executedOrderQty(row({ order_quantity: 2 }))).toBeNull();
    expect(executedOrderQty(row({ executed_quantity: undefined }))).toBeNull();
  });

  it('천 단위는 구분해 찍는다', () => {
    expect(orderedQtyText(row({ executed_quantity: 300, order_quantity: 1200 }))).toBe('주문 1,200');
  });
});

describe('partialFillNote', () => {
  const partialWith = { status: 'PARTIAL', executed_quantity: 3, order_quantity: 10 };
  const partialWithout = { status: '부분체결', executed_quantity: 3 };
  const full = { status: 'EXECUTED', executed_quantity: 10 };

  it('부분체결이 없으면 아무 말도 하지 않는다', () => {
    expect(partialFillNote([full])).toBeNull();
    expect(partialFillNote([])).toBeNull();
    expect(partialFillNote(null)).toBeNull();
  });

  it('주문 수량이 전부 실렸으면 차이로 잔량을 읽으라고 말한다', () => {
    const note = partialFillNote([full, partialWith]);
    expect(note).toBe(PARTIAL_FILL_NOTE_WITH_ORDERED);
    expect(note).toContain('차이가 아직 체결되지 않은 수량');
  });

  it('★섞이면 약한 쪽으로 말한다★ 없는 칸을 찾게 하지 않는다', () => {
    expect(partialFillNote([partialWith, partialWithout])).toBe(PARTIAL_FILL_NOTE);
    expect(partialFillNote([partialWithout])).toBe(PARTIAL_FILL_NOTE);
  });

  it('hasOrderedQty 는 그리는 줄만 센다', () => {
    expect(hasOrderedQty([partialWith])).toBe(true);
    expect(hasOrderedQty([partialWithout, full])).toBe(false);
    expect(hasOrderedQty('nope')).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ — 소수 수량이 0 으로 지워지던 자리
// ─────────────────────────────────────────────────────────────────────────────

describe('executedQtyText — 소수 수량을 0 으로 지우지 않는다', () => {
  it('★이 한 줄이 고객이 잃던 것이다★ 코인 0.5 체결이 「0」 이 아니다', () => {
    expect(executedQtyText(0.5)).toBe('0.5');
    expect(executedQtyText(0.0001)).toBe('0.0001');
  });

  it('선물 부분체결(실측 6.99451991)이 6 으로 깎이지 않는다', () => {
    expect(executedQtyText(6.99451991)).toBe('6.99451991');
  });

  it('★정수 줄은 글자 한 자도 안 바뀐다★ 종전 표기 그대로다', () => {
    expect(executedQtyText(3)).toBe('3');
    expect(executedQtyText(1200)).toBe('1,200');
    expect(executedQtyText(0)).toBe('0');
  });

  it('네 자리를 넘는 소수도 정수부만 자리를 나눈다', () => {
    expect(executedQtyText(1234.5)).toBe('1,234.5');
  });

  it('사토시보다 잔 수도 0 으로 적지 않는다', () => {
    // 8자리로 반올림하면 0 이 되는 값이다. 0 이라고 적으면 이 조각이 없애는
    // 바로 그 거짓을 다시 만드는 것이다.
    expect(executedQtyText(1e-9)).not.toBe('0');
  });

  it('★모르는 것과 0 은 다르다(§178)★ 값이 없으면 빈 문자열이다', () => {
    expect(executedQtyText(undefined)).toBe('');
    expect(executedQtyText(null)).toBe('');
    expect(executedQtyText('0.5')).toBe('');
    expect(executedQtyText(NaN)).toBe('');
    expect(executedQtyText(Infinity)).toBe('');
  });
});

describe('주문 수량 — 소수도 이제 침묵하지 않는다', () => {
  const coinRow = { status: 'PARTIAL', executed_quantity: 0.5, order_quantity: 1.25 };

  it('★종전에는 정수가 아니라는 이유로 버렸다★ 이제 낸 수량을 말한다', () => {
    expect(executedOrderQty(coinRow)).toBe(1.25);
    expect(orderedQtyText(coinRow)).toBe('주문 1.25');
  });

  it('체결보다 크지 않은 소수 주문 수량은 종전대로 말하지 않는다', () => {
    // 두 장부가 어긋난 줄이다 — 빼면 잔량이 0·음수가 된다.
    expect(executedOrderQty({ status: 'PARTIAL', executed_quantity: 1.25, order_quantity: 1.25 })).toBeNull();
    expect(executedOrderQty({ status: 'PARTIAL', executed_quantity: 2, order_quantity: 1.25 })).toBeNull();
  });

  it('소수 줄만 있는 화면도 잔량을 뺄 수 있다고 말한다', () => {
    expect(partialFillNote([coinRow])).toBe(PARTIAL_FILL_NOTE_WITH_ORDERED);
    expect(hasOrderedQty([coinRow])).toBe(true);
  });
});
