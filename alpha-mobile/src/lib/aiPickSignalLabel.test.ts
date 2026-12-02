import { describe, it, expect } from 'vitest';
import { aiPickSignalLabel, AI_PICK_SIGNAL_PREFIX } from './aiPickSignalLabel';

describe('aiPickSignalLabel — PC와 같은 잣대인지(판정)', () => {
  it('점수가 있으면 「신호 NN」 — 100을 곱해 반올림한 정수다', () => {
    expect(aiPickSignalLabel(0.43)).toBe('신호 43');
    expect(aiPickSignalLabel(1)).toBe('신호 100');
    expect(aiPickSignalLabel(0.005)).toBe('신호 1');
  });

  it('★`%`를 한 글자도 적지 않는다★', () => {
    for (const s of [0.1, 0.43, 0.77, 1]) {
      expect(aiPickSignalLabel(s)).not.toContain('%');
    }
  });

  it('★모르면 침묵한다★ — 없음·숫자 아님·NaN·Infinity·음수는 빈 문자열', () => {
    expect(aiPickSignalLabel(undefined)).toBe('');
    expect(aiPickSignalLabel(null)).toBe('');
    expect(aiPickSignalLabel('0.43')).toBe('');
    expect(aiPickSignalLabel(Number.NaN)).toBe('');
    expect(aiPickSignalLabel(Number.POSITIVE_INFINITY)).toBe('');
    expect(aiPickSignalLabel(Number.NEGATIVE_INFINITY)).toBe('');
    expect(aiPickSignalLabel(-0.2)).toBe('');
  });

  it('★⟪잰 0⟫은 적는다 — 「신호 0」★', () => {
    expect(aiPickSignalLabel(0)).toBe('신호 0');
    expect(aiPickSignalLabel(0.004)).toBe('신호 0');
  });

  it('반올림 경계 — 0.435는 44, 0.434는 43', () => {
    expect(aiPickSignalLabel(0.435)).toBe('신호 44');
    expect(aiPickSignalLabel(0.434)).toBe('신호 43');
  });

  it('PC와 같은 접두어다', () => {
    expect(AI_PICK_SIGNAL_PREFIX).toBe('신호');
  });
});
