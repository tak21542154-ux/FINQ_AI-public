import { describe, expect, it } from 'vitest';
import {
  DCA_DROP_MAX_PCT,
  DCA_DROP_MIN_PCT,
  DCA_MULTIPLIER_MAX,
  DCA_MULTIPLIER_MIN,
  dcaEntryBlocks,
  dcaEntryNote,
  dcaEntryVerdict,
} from './dcaEntry';

/**
 * 폼이 실제로 만드는 값과 같은 자리에서 본다 —
 * `dca_drop_pct: dcaEnabled ? Number(dcaDropPct) || 0 : 0` ·
 * `dca_multiplier: dcaEnabled ? Number(dcaMultiplier) || 1 : 1`
 * (`app/scheduled-new.tsx:771~772`) 뒤 `JSON.stringify` 가 실어 보내는 값.
 */
function whatGetsSent(enabled: boolean, dropPct: string, multiplier: string) {
  const body = {
    dca_drop_pct: enabled ? Number(dropPct) || 0 : 0,
    dca_multiplier: enabled ? Number(multiplier) || 1 : 1,
  };
  return JSON.parse(JSON.stringify(body));
}

/** 백엔드 `Field(ge=0, le=50)` · `Field(ge=1, le=10)` 가 받아 주는가. */
function serverAccepts(sent: { dca_drop_pct: number; dca_multiplier: number }): boolean {
  return (
    sent.dca_drop_pct >= 0 &&
    sent.dca_drop_pct <= 50 &&
    sent.dca_multiplier >= 1 &&
    sent.dca_multiplier <= 10
  );
}

describe('dcaEntryVerdict — 차수 물타기 두 칸이 실제로 등록되는 값인가', () => {
  it('토글이 꺼져 있으면 칸의 내용과 무관하게 정상이다(0·1 이 실린다)', () => {
    for (const v of ['', '.', '-5', '0', '999', '60']) {
      const r = dcaEntryVerdict({ enabled: false, dropPct: v, multiplier: v });
      expect(r.kind).toBe('off');
      expect(r.ok).toBe(true);
      expect(r.note).toBeNull();
      expect(whatGetsSent(false, v, v)).toEqual({ dca_drop_pct: 0, dca_multiplier: 1 });
    }
  });

  it('기본값(5% · ×2)은 침묵한다 — 범위 안에 넣은 고객은 한 픽셀도 안 바뀐다', () => {
    const r = dcaEntryVerdict({ enabled: true, dropPct: '5', multiplier: '2' });
    expect(r.kind).toBe('runs');
    expect(r.ok).toBe(true);
    expect(r.note).toBeNull();
    expect(serverAccepts(whatGetsSent(true, '5', '2'))).toBe(true);
  });

  it('경계값(0·50 · 1·10)은 그대로 통과한다', () => {
    for (const [d, m] of [
      [String(DCA_DROP_MIN_PCT), String(DCA_MULTIPLIER_MIN)],
      [String(DCA_DROP_MAX_PCT), String(DCA_MULTIPLIER_MAX)],
    ]) {
      const r = dcaEntryVerdict({ enabled: true, dropPct: d, multiplier: m });
      expect(r.ok).toBe(true);
      expect(serverAccepts(whatGetsSent(true, d, m))).toBe(true);
    }
  });

  it('하락 트리거 60 은 «지금 실리는 값» 을 그대로 말하고 막는다', () => {
    const r = dcaEntryVerdict({ enabled: true, dropPct: '60', multiplier: '2' });
    expect(r.kind).toBe('out_of_range');
    expect(r.ok).toBe(false);
    expect(r.field).toBe('하락 트리거');
    expect(r.note).toContain('0~50%');
    expect(r.note).toContain('60%');
    expect(serverAccepts(whatGetsSent(true, '60', '2'))).toBe(false);
  });

  it('차수 배수 20 도 같은 자리에서 막는다', () => {
    const r = dcaEntryVerdict({ enabled: true, dropPct: '5', multiplier: '20' });
    expect(r.kind).toBe('out_of_range');
    expect(r.field).toBe('차수 배수');
    expect(r.note).toContain('1~10배');
    expect(r.note).toContain('20배');
    expect(serverAccepts(whatGetsSent(true, '5', '20'))).toBe(false);
  });

  it('차수 배수 0.5 는 하한(1)에 걸린다 — `|| 1` 이 안 메우는 값이다', () => {
    const sent = whatGetsSent(true, '5', '0.5');
    expect(sent.dca_multiplier).toBe(0.5);
    expect(serverAccepts(sent)).toBe(false);
    expect(dcaEntryVerdict({ enabled: true, dropPct: '5', multiplier: '0.5' }).kind).toBe('out_of_range');
  });

  it('부호를 같이 적은 -5 는 서버가 거절한다 — 그때만 «- 는 화면 표시» 를 말한다', () => {
    const r = dcaEntryVerdict({ enabled: true, dropPct: '-5', multiplier: '2' });
    expect(r.kind).toBe('out_of_range');
    expect(r.field).toBe('하락 트리거');
    expect(r.note).toContain('화면 표시');
    expect(serverAccepts(whatGetsSent(true, '-5', '2'))).toBe(false);

    const over = dcaEntryVerdict({ enabled: true, dropPct: '60', multiplier: '2' });
    expect(over.note).not.toContain('화면 표시');
  });

  it('빈칸·공백·숫자아님·0 은 여기서 말하지 않는다 — 폼이 0·1 을 싣고 서버가 받는다', () => {
    for (const v of ['', '  ', '.', 'abc', '0', '1,5']) {
      const r = dcaEntryVerdict({ enabled: true, dropPct: v, multiplier: v });
      expect(r.ok).toBe(true);
      expect(r.note).toBeNull();
      expect(serverAccepts(whatGetsSent(true, v, v))).toBe(true);
    }
  });

  it('두 칸이 같이 틀리면 화면 순서대로 하락 트리거만 말한다', () => {
    const r = dcaEntryVerdict({ enabled: true, dropPct: '60', multiplier: '20' });
    expect(r.field).toBe('하락 트리거');
    expect(r.note).not.toContain('차수 배수»');
  });

  it('값을 몰래 깎아 보내지 않는다(§178) — 판정은 말만 하고 폼 값은 그대로다', () => {
    const sent = whatGetsSent(true, '60', '20');
    expect(sent).toEqual({ dca_drop_pct: 60, dca_multiplier: 20 });
  });

  it('금액·손익을 한 글자도 말하지 않는다', () => {
    for (const [d, m] of [['60', '2'], ['-5', '2'], ['5', '20']]) {
      const note = dcaEntryNote({ enabled: true, dropPct: d, multiplier: m }) ?? '';
      expect(note).not.toMatch(/원|수익|손실|₩|달러/);
    }
  });

  it('dcaEntryBlocks 는 말할 때만 막는다', () => {
    expect(dcaEntryBlocks({ enabled: true, dropPct: '5', multiplier: '2' })).toBe(false);
    expect(dcaEntryBlocks({ enabled: false, dropPct: '60', multiplier: '20' })).toBe(false);
    expect(dcaEntryBlocks({ enabled: true, dropPct: '60', multiplier: '2' })).toBe(true);
    expect(dcaEntryBlocks({ enabled: true, dropPct: '5', multiplier: '20' })).toBe(true);
  });

  it('숫자 타입으로 들어와도 문자열과 같게 본다(applyFields 가 채우는 길)', () => {
    expect(dcaEntryVerdict({ enabled: true, dropPct: 60, multiplier: 2 }).kind).toBe('out_of_range');
    expect(dcaEntryVerdict({ enabled: true, dropPct: 5, multiplier: 2 }).kind).toBe('runs');
    expect(dcaEntryVerdict({ enabled: true, dropPct: null, multiplier: undefined }).kind).toBe('runs');
  });
});
