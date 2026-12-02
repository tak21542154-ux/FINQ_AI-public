import { describe, expect, it } from 'vitest';
import {
  HOLD_LINE_MAX_PCT,
  HOLD_LINE_MIN_PCT,
  holdLineEntryBlocks,
  holdLineEntryNote,
  holdLineEntryVerdict,
} from './holdLineEntry';

/**
 * 폼이 실제로 만드는 값과 같은 자리에서 본다 —
 * `hold_line_pct: holdLineEnabled ? Number(holdLinePct) : null`
 * (`app/scheduled-new.tsx:324`) 뒤 `JSON.stringify` 가 실어 보내는 값.
 */
function whatGetsSent(enabled: boolean, holdLinePct: string): unknown {
  const body = { hold_line_pct: enabled ? Number(holdLinePct) : null };
  return JSON.parse(JSON.stringify(body)).hold_line_pct;
}

describe('holdLineEntryVerdict — 보유선 칸이 실제로 등록되는 값인가', () => {
  it('토글이 꺼져 있으면 칸의 내용과 무관하게 정상이다(값을 안 보낸다)', () => {
    for (const v of ['', '.', '-5', '0', '999', '10']) {
      const r = holdLineEntryVerdict({ enabled: false, holdLinePct: v });
      expect(r.kind).toBe('off');
      expect(r.ok).toBe(true);
      expect(r.note).toBeNull();
      expect(whatGetsSent(false, v)).toBeNull();
    }
  });

  it('폼 기본값(10)은 그대로 등록된다 — 제대로 넣은 고객은 아무것도 안 바뀐다', () => {
    const r = holdLineEntryVerdict({ enabled: true, holdLinePct: '10' });
    expect(r.kind).toBe('runs');
    expect(r.ok).toBe(true);
    expect(r.note).toBeNull();
    expect(whatGetsSent(true, '10')).toBe(10);
  });

  it('백엔드 경계값(0.1·90)은 등록된다', () => {
    for (const v of [String(HOLD_LINE_MIN_PCT), String(HOLD_LINE_MAX_PCT), '0.5', '89.9']) {
      expect(holdLineEntryVerdict({ enabled: true, holdLinePct: v }).kind).toBe('runs');
    }
  });

  it('칸을 지우면 0 이 실려 서버가 거부한다 — 등록 전에 말한다', () => {
    expect(whatGetsSent(true, '')).toBe(0); // Number('') === 0
    const r = holdLineEntryVerdict({ enabled: true, holdLinePct: '' });
    expect(r.kind).toBe('empty');
    expect(r.ok).toBe(false);
    expect(r.note).toContain('비어 있');
    expect(holdLineEntryVerdict({ enabled: true, holdLinePct: '   ' }).kind).toBe('empty');
    expect(holdLineEntryVerdict({ enabled: true, holdLinePct: null }).kind).toBe('empty');
  });

  it('★숫자로 안 읽히면 조용히 보유선 없이 등록된다★ — 이걸 막는다', () => {
    // 숫자키패드로 닿는 입력이다. NaN 은 JSON 에서 null 이 되어 등록이 **성공**한다.
    expect(whatGetsSent(true, '.')).toBeNull();
    const r = holdLineEntryVerdict({ enabled: true, holdLinePct: '.' });
    expect(r.kind).toBe('not_number');
    expect(r.ok).toBe(false);
    expect(r.note).toContain('보유선 없이');
    for (const v of ['.', '..', '1.2.3', 'abc', '-']) {
      expect(whatGetsSent(true, v)).toBeNull();
      expect(holdLineEntryVerdict({ enabled: true, holdLinePct: v }).kind).toBe('not_number');
    }
  });

  it('0·음수·0.1 미만·90 초과는 서버가 422 로 거부한다 — 등록 전에 말한다', () => {
    for (const v of ['0', '-5', '0.05', '95', '100']) {
      const r = holdLineEntryVerdict({ enabled: true, holdLinePct: v });
      expect(r.kind).toBe('out_of_range');
      expect(r.ok).toBe(false);
      expect(r.note).toContain(`${HOLD_LINE_MIN_PCT}~${HOLD_LINE_MAX_PCT}%`);
    }
  });

  it('막는 경우에만 고지가 있고, 고지가 있으면 반드시 막는다', () => {
    const cases: Array<[boolean, string]> = [
      [false, ''], [false, '.'], [true, '10'], [true, '0.1'], [true, '90'],
      [true, ''], [true, '.'], [true, '0'], [true, '-5'], [true, '95'],
    ];
    for (const [enabled, holdLinePct] of cases) {
      const r = holdLineEntryVerdict({ enabled, holdLinePct });
      expect(holdLineEntryBlocks({ enabled, holdLinePct })).toBe(!r.ok);
      expect(holdLineEntryNote({ enabled, holdLinePct })).toBe(r.note);
      expect(r.note === null).toBe(r.ok);
    }
  });

  it('고지에 금액·수익 표현을 쓰지 않는다(컴플라이언스)', () => {
    for (const v of ['', '.', '0', '-5', '95']) {
      const note = holdLineEntryNote({ enabled: true, holdLinePct: v }) ?? '';
      for (const banned of ['원', '수익', '보장', '자동매매', '손실']) {
        expect(note).not.toContain(banned);
      }
    }
  });
});
