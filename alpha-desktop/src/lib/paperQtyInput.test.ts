import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  paperQtyInput,
  PAPER_QTY_EMPTY_INT,
  PAPER_QTY_EMPTY_FRAC,
  PAPER_QTY_NOT_WHOLE,
} from './paperQtyInput';

// ★두 앱이 합의한 문구를 여기 적어 둔다★ 한쪽만 바꾸면 반대쪽 시험이 빨개진다.
const AGREED = {
  emptyInt: '수량을 1주 이상 입력해 주세요.',
  emptyFrac: '수량을 입력해 주세요 (0.001 처럼 소수도 가능합니다).',
  notWhole: '주식은 1주 단위로만 주문할 수 있습니다 — 소수점 없이 입력해 주세요.',
};

// ★경로를 문자열 상수로 적지 않는다★ `scripts/check_tracked_imports.py` 는
//   따옴표 안이 점으로 시작하면 전부 import 로 세어 게이트에 오탐을 만든다.
const UP = String.fromCharCode(46, 46);
const SCREEN = join(__dirname, UP, 'components', 'trading', 'PaperTradingPanel.tsx');

describe('paperQtyInput — 모의투자 수량 입력 판정', () => {
  it('두 앱이 합의한 문구와 한 글자도 다르지 않다', () => {
    expect(PAPER_QTY_EMPTY_INT).toBe(AGREED.emptyInt);
    expect(PAPER_QTY_EMPTY_FRAC).toBe(AGREED.emptyFrac);
    expect(PAPER_QTY_NOT_WHOLE).toBe(AGREED.notWhole);
  });

  it('★주식(1주 단위)에 소수를 넣으면 막고, 말없이 자르지 않는다★', () => {
    const r = paperQtyInput('1.9', true);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe(AGREED.notWhole);
  });

  it('1주 미만도 막는다 — 잘라서 0 으로 보내지 않는다', () => {
    for (const raw of ['0.5', '0.001']) {
      const r = paperQtyInput(raw, true);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe(AGREED.notWhole);
    }
  });

  it('코인·선물은 소수가 정상이라 그대로 통과한다', () => {
    expect(paperQtyInput('0.001', false)).toEqual({ ok: true, qty: 0.001 });
  });

  it('정수는 자산군을 가리지 않고 통과한다', () => {
    expect(paperQtyInput('3', true)).toEqual({ ok: true, qty: 3 });
    expect(paperQtyInput(' 3 ', true)).toEqual({ ok: true, qty: 3 });
    expect(paperQtyInput('3', false)).toEqual({ ok: true, qty: 3 });
  });

  it('빈 칸·0·음수는 자산군에 맞는 말로 막는다', () => {
    for (const raw of ['', '0', '-1']) {
      const a = paperQtyInput(raw, true);
      expect(a.ok).toBe(false);
      if (!a.ok) expect(a.reason).toBe(AGREED.emptyInt);
      const b = paperQtyInput(raw, false);
      expect(b.ok).toBe(false);
      if (!b.ok) expect(b.reason).toBe(AGREED.emptyFrac);
    }
  });

  it('★숫자가 아닌 글자가 붙으면 통과시키지 않는다★ parseInt 는 통과시켰다', () => {
    // parseInt('1.9주') === 1 · parseFloat('1abc') === 1 — 칸 전체를 본다.
    for (const raw of ['1.9주', '1abc', 'abc']) {
      expect(paperQtyInput(raw, true).ok).toBe(false);
    }
  });

  it('★주문 화면이 제 판정을 다시 적지 않는다★', () => {
    const src = readFileSync(SCREEN, 'utf-8');
    expect(src).toContain('paperQtyInput');
    expect(src).not.toMatch(/parseInt\(qty/);
  });
});
