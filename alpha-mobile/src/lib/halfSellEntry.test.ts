import { describe, expect, it } from 'vitest';
import {
  HALF_SELL_MAX_PCT,
  HALF_SELL_MIN_PCT,
  halfSellEntryBlocks,
  halfSellEntryNote,
  halfSellEntryVerdict,
} from './halfSellEntry';

/**
 * 폼이 실제로 만드는 값과 같은 자리에서 본다 —
 * `half_sell_pct: halfSellEnabled ? Number(halfSellPct) : null`
 * (`app/scheduled-new.tsx:332`) 뒤 `JSON.stringify` 가 실어 보내는 값.
 */
function whatGetsSent(enabled: boolean, halfSellPct: string): unknown {
  const body = { half_sell_pct: enabled ? Number(halfSellPct) : null };
  return JSON.parse(JSON.stringify(body)).half_sell_pct;
}

describe('halfSellEntryVerdict — 절반익절 칸이 실제로 등록되는 값인가', () => {
  it('토글이 꺼져 있으면 칸의 내용과 무관하게 정상이다(값을 안 보낸다)', () => {
    for (const v of ['', '.', '-5', '0', '999', '1.0']) {
      const r = halfSellEntryVerdict({ enabled: false, halfSellPct: v });
      expect(r.kind).toBe('off');
      expect(r.ok).toBe(true);
      expect(r.note).toBeNull();
      expect(whatGetsSent(false, v)).toBeNull();
    }
  });

  it('폼 기본값(1.0)은 그대로 등록된다 — 제대로 넣은 고객은 아무것도 안 바뀐다', () => {
    const r = halfSellEntryVerdict({ enabled: true, halfSellPct: '1.0' });
    expect(r.kind).toBe('runs');
    expect(r.ok).toBe(true);
    expect(r.note).toBeNull();
    expect(whatGetsSent(true, '1.0')).toBe(1);
  });

  it('백엔드 경계값(0.1·100)은 등록된다 — 보유선(90)과 상한이 다르다', () => {
    for (const v of [String(HALF_SELL_MIN_PCT), String(HALF_SELL_MAX_PCT), '5', '99.9']) {
      expect(halfSellEntryVerdict({ enabled: true, halfSellPct: v }).kind).toBe('runs');
    }
    // 보유선은 90 초과가 거부지만 절반익절은 100 까지 등록된다.
    expect(halfSellEntryVerdict({ enabled: true, halfSellPct: '95' }).kind).toBe('runs');
  });

  it('칸을 지우면 0 이 실려 서버가 거부한다 — 등록 전에 말한다', () => {
    expect(whatGetsSent(true, '')).toBe(0); // Number('') === 0
    const r = halfSellEntryVerdict({ enabled: true, halfSellPct: '' });
    expect(r.kind).toBe('empty');
    expect(r.ok).toBe(false);
    expect(r.note).toContain('비어 있');
    expect(halfSellEntryVerdict({ enabled: true, halfSellPct: '   ' }).kind).toBe('empty');
    expect(halfSellEntryVerdict({ enabled: true, halfSellPct: null }).kind).toBe('empty');
  });

  it('★숫자로 안 읽히면 조용히 절반익절 없이 등록된다★ — 이걸 막는다', () => {
    // 숫자키패드로 닿는 입력이다. NaN 은 JSON 에서 null 이 되어 등록이 **성공**한다.
    for (const v of ['.', '1,5', '1.2.3']) {
      expect(whatGetsSent(true, v)).toBeNull();
      const r = halfSellEntryVerdict({ enabled: true, halfSellPct: v });
      expect(r.kind).toBe('not_number');
      expect(r.ok).toBe(false);
      expect(r.note).toContain('전량');
    }
  });

  it('범위 밖(0·음수·0.1 미만·100 초과)은 서버가 거부한다 — 등록 전에 말한다', () => {
    for (const v of ['0', '-3', '0.05', '100.1', '500']) {
      const r = halfSellEntryVerdict({ enabled: true, halfSellPct: v });
      expect(r.kind).toBe('out_of_range');
      expect(r.ok).toBe(false);
      expect(r.note).toContain(`${HALF_SELL_MIN_PCT}~${HALF_SELL_MAX_PCT}%`);
    }
  });

  it('등록을 막는 것은 잘못된 값뿐이다', () => {
    expect(halfSellEntryBlocks({ enabled: true, halfSellPct: '1.0' })).toBe(false);
    expect(halfSellEntryBlocks({ enabled: false, halfSellPct: '.' })).toBe(false);
    expect(halfSellEntryBlocks({ enabled: true, halfSellPct: '.' })).toBe(true);
    expect(halfSellEntryBlocks({ enabled: true, halfSellPct: '' })).toBe(true);
    expect(halfSellEntryBlocks({ enabled: true, halfSellPct: '0' })).toBe(true);
  });

  it('고지는 판정과 같은 것을 말한다', () => {
    expect(halfSellEntryNote({ enabled: true, halfSellPct: '1.0' })).toBeNull();
    expect(halfSellEntryNote({ enabled: true, halfSellPct: '.' })).toBe(
      halfSellEntryVerdict({ enabled: true, halfSellPct: '.' }).note,
    );
  });

  it('금액·손익을 말하지 않는다(§178 — 수익 표현 금지)', () => {
    for (const v of ['', '.', '0', '500']) {
      const note = halfSellEntryNote({ enabled: true, halfSellPct: v }) ?? '';
      expect(note).not.toMatch(/수익|원|보장|이익금/);
    }
  });
});
