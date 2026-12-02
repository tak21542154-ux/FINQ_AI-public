import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  previewDcaNote,
  sentDcaMaxTiers,
  sentDcaDropPct,
  sentDcaMultiplier,
} from './previewDcaNote';

// 조각 ᵈʳᵛ-ᵖʳᵛʰⁿᵈᶜᵃ — 폰 30일 미리보기가 차수 물타기를 아예 모른 채 돌린 성적이라는
// 사실을 결과 상자가 0글자로 두었다. 이 시험은 ⟪언제 적고 언제 침묵하는가⟫ 를 못박는다.

const on = (maxTiers: string, dropPct: string, multiplier = '1') => ({
  enabled: true,
  maxTiers,
  dropPct,
  multiplier,
});

describe('sentDca* — 폼 payload 와 같은 한 벌', () => {
  it('최대 차수는 1~10 으로만 다듬고 반올림하지 않는다', () => {
    expect(sentDcaMaxTiers('3')).toBe(3);
    expect(sentDcaMaxTiers('0')).toBe(1);
    expect(sentDcaMaxTiers('-5')).toBe(1);
    expect(sentDcaMaxTiers('99')).toBe(10);
    expect(sentDcaMaxTiers('')).toBe(1);
    expect(sentDcaMaxTiers('abc')).toBe(1);
    expect(sentDcaMaxTiers('3.5')).toBe(3.5);
  });
  it('하락 트리거·배수는 상·하한을 다듬지 않는다 — payload 에도 없다', () => {
    expect(sentDcaDropPct('5')).toBe(5);
    expect(sentDcaDropPct('')).toBe(0);
    expect(sentDcaDropPct('-5')).toBe(-5);
    expect(sentDcaDropPct('60')).toBe(60);
    expect(sentDcaMultiplier('2')).toBe(2);
    expect(sentDcaMultiplier('')).toBe(1);
    expect(sentDcaMultiplier('20')).toBe(20);
  });
});

describe('previewDcaNote — 침묵해야 하는 회', () => {
  it('토글이 꺼져 있으면 0픽셀', () => {
    expect(previewDcaNote({ enabled: false, maxTiers: '3', dropPct: '5' })).toBeNull();
  });
  it('부르는 쪽이 칸을 안 넘기면 0픽셀 — 모르면 침묵한다', () => {
    expect(previewDcaNote({ enabled: true, dropPct: '5' })).toBeNull();
    expect(previewDcaNote({ enabled: true, maxTiers: null, dropPct: '5' })).toBeNull();
    expect(previewDcaNote({ enabled: true, maxTiers: '3' })).toBeNull();
    expect(previewDcaNote({ enabled: true, maxTiers: '3', dropPct: null })).toBeNull();
  });
  it('1차수만이면 실엔진도 물타기를 안 한다 — 침묵', () => {
    expect(previewDcaNote(on('1', '5'))).toBeNull();
    expect(previewDcaNote(on('0', '5'))).toBeNull();
    expect(previewDcaNote(on('', '5'))).toBeNull();
  });
  it('하락 트리거가 0 이하면 실엔진이 2차 이후를 평가조차 않는다 — 침묵', () => {
    expect(previewDcaNote(on('3', '0'))).toBeNull();
    expect(previewDcaNote(on('3', ''))).toBeNull();
    expect(previewDcaNote(on('3', '-5'))).toBeNull();
  });
  it('정수가 아닌 차수는 등록 자체가 422 다 — 비교할 전략이 없으니 침묵', () => {
    expect(previewDcaNote(on('3.5', '5'))).toBeNull();
  });
});

describe('previewDcaNote — 적어야 하는 회', () => {
  it('3차·하락 5%·2배수를 켜면 그 세 수를 그대로 적는다', () => {
    const note = previewDcaNote(on('3', '5', '2'));
    expect(note).toContain('최대 3차 · 하락 -5% 마다 · 2배수');
    expect(note).toContain('차수 물타기를 아예 모릅니다');
    expect(note).toContain('1차만 산 것으로 치고');
    expect(note).toContain('5% 아래로 내려가면');
    expect(note).toContain('평단');
    expect(note).toContain('등록될 전략의 것이 아닙니다');
  });
  it('배수가 1보다 크면 투입금이 커지는 사실을 한 문장 더 적는다', () => {
    expect(previewDcaNote(on('2', '3', '2'))).toContain('2배로 커져');
  });
  it('배수가 1이면 그 문장은 0글자다 — 없는 사실을 적지 않는다', () => {
    const note = previewDcaNote(on('2', '3', '1'));
    expect(note).not.toContain('배로 커져');
    expect(note).toContain('최대 2차 · 하락 -3% 마다 · 1배수');
  });
  it('배수를 안 넘기면 1배수로 본다 — payload 기본값과 같다', () => {
    expect(previewDcaNote({ enabled: true, maxTiers: '2', dropPct: '3' })).toContain('1배수');
  });
  it('차수가 10을 넘으면 실리는 수(10)를 적는다', () => {
    expect(previewDcaNote(on('99', '5'))).toContain('최대 10차');
  });
  it('소수 하락 트리거도 그대로 적는다', () => {
    expect(previewDcaNote(on('3', '2.5'))).toContain('하락 -2.5% 마다');
  });
  it('금액·수익률을 한 글자도 말하지 않는다', () => {
    const note = previewDcaNote(on('3', '5', '2')) ?? '';
    expect(note).not.toContain('원');
    expect(note).not.toContain('달러');
    expect(note).not.toContain('수익률');
  });
  it('마크다운 별표를 쓰지 않는다 — 이 화면은 그릴 자리가 0곳이다', () => {
    expect(previewDcaNote(on('3', '5', '2'))).not.toContain('**');
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 상자가 영원히 0픽셀이다', () => {
  const FORM = 'app/scheduled-new.tsx';
  const src = (): string => {
    const p = resolve(__dirname, '../..', FORM);
    if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
    return readFileSync(p, 'utf8');
  };

  it('등록 폼이 이 판정을 들여온다', () => {
    expect(src()).toContain("from '../src/lib/previewDcaNote'");
  });

  it('미리보기가 ⟪토글과 세 칸⟫ 을 다 넘긴다 — 하나라도 빠지면 침묵한다', () => {
    const code = src();
    expect(code).toContain('dcaMismatchNote: previewDcaNote({');
    expect(code).toContain('enabled: dcaEnabled,');
    expect(code).toContain('maxTiers: dcaMaxTiers,');
    expect(code).toContain('dropPct: dcaDropPct,');
    expect(code).toContain('multiplier: dcaMultiplier,');
  });

  it('결과 상자가 그 줄을 ★그린다★ — 형제 고지와 같은 스타일 한 벌이다', () => {
    const code = src();
    expect(code).toContain('{!!preview.dcaMismatchNote && (');
    // 새 스타일·새 줄높이를 짓지 않았다 — 145% 에서 형제와 같이 늘어난다.
    expect(code).toContain('styles.previewMismatch, exitGateLH]}>⚠️ {preview.dcaMismatchNote}');
  });

  it('형제 두 줄을 지우지 않았다 — 셋 다 참인 회에는 셋이 다 뜬다', () => {
    const code = src();
    expect(code).toContain('{!!preview.exitMismatchNote && (');
    expect(code).toContain('{!!preview.recursiveMismatchNote && (');
  });

  it('폼이 싣는 값과 같은 식이다 — payload 쪽 세 줄을 못박는다', () => {
    const code = src();
    expect(code).toContain('dca_max_tiers: dcaMaxTiersForSubmit,');
    expect(code).toContain('dca_drop_pct: dcaEnabled ? Number(dcaDropPct) || 0 : 0,');
    expect(code).toContain('dca_multiplier: dcaEnabled ? Number(dcaMultiplier) || 1 : 1,');
  });
});
