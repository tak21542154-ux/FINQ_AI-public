import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { entrySwitchValue, type EntrySwitchSpec } from './entrySwitchValue';

/** `app/scheduled-new.tsx` 의 `ENTRY_TYPES` 와 **같은 표**(해당 두 칸만). */
const SPEC: Record<string, EntrySwitchSpec> = {
  price_below: { needsValue: true },
  price_above: { needsValue: true },
  rsi_below: { needsValue: true, valueDefault: '30' },
  macd_cross_up: { needsValue: false },
  ma_cross_up: { needsValue: true, valueDefault: '20' },
  bb_lower: { needsValue: false },
  market: { needsValue: false },
  finq_condition: { needsValue: false },
};

const sw = (prev: string, next: string) => entrySwitchValue(prev, next, SPEC[next]);

describe('entrySwitchValue — 지표 임계값이 진입가로 물려지지 않는다', () => {
  it('★이 조각의 결함★ RSI≤(30) → 가격이상 은 비운다 — 종전에는 진입가 30원이 됐다', () => {
    expect(sw('rsi_below', 'price_above')).toBe('');
  });

  it('★같은 결함의 다른 갈래★ RSI≤(30) → 가격이하 도 비운다', () => {
    expect(sw('rsi_below', 'price_below')).toBe('');
  });

  it('MA골든(20) → 가격이하·가격이상 도 비운다 — 진입가 20원이 됐다', () => {
    expect(sw('ma_cross_up', 'price_below')).toBe('');
    expect(sw('ma_cross_up', 'price_above')).toBe('');
  });

  it('가격 ↔ 가격 은 살린다(`null`) — 가격이하↔가격이상은 흔한 전환이고 같은 뜻이다', () => {
    expect(sw('price_below', 'price_above')).toBeNull();
    expect(sw('price_above', 'price_below')).toBeNull();
  });

  it('값을 쓰는 조건으로 가면 그 조건의 기본값을 채운다', () => {
    expect(sw('price_below', 'rsi_below')).toBe('30');
    expect(sw('price_below', 'ma_cross_up')).toBe('20');
    expect(sw('ma_cross_up', 'rsi_below')).toBe('30');
    expect(sw('rsi_below', 'ma_cross_up')).toBe('20');
  });

  it('값을 안 쓰는 조건으로 가면 비운다 — 남겨 두면 가격 조건으로 돌아갈 때 가격이 된다', () => {
    expect(sw('price_below', 'macd_cross_up')).toBe('');
    expect(sw('price_below', 'bb_lower')).toBe('');
    expect(sw('price_below', 'market')).toBe('');
    expect(sw('rsi_below', 'finq_condition')).toBe('');
  });

  it('같은 조건을 다시 눌러도 가격은 살고 지표는 기본값으로 되돌아간다', () => {
    expect(sw('price_below', 'price_below')).toBeNull();
    expect(sw('rsi_below', 'rsi_below')).toBe('30');
  });

  it('모르는 조건(표에 없는 값)은 비운다 — 남은 숫자를 가격으로 삼지 않는다', () => {
    expect(entrySwitchValue('rsi_below', 'who_knows', undefined)).toBe('');
    expect(entrySwitchValue('rsi_below', 'who_knows', null)).toBe('');
  });
});

describe('배선 — 화면이 이 판정을 실제로 쓴다', () => {
  const src = readFileSync(join(__dirname, '../../app/scheduled-new.tsx'), 'utf8');

  it('진입 조건 버튼이 `entrySwitchValue` 를 부른다', () => {
    expect(src).toContain("from '../src/lib/entrySwitchValue'");
    expect(src).toContain('entrySwitchValue(entryType, et.id, et)');
  });

  it('★종전 코드가 남아 있지 않다★ `if (et.valueDefault) setEntryValue(` 가 0건', () => {
    expect(src).not.toContain('if (et.valueDefault) setEntryValue(');
  });

  it('`null` 일 때만 값을 살린다 — 빈 문자열을 살리는 쪽으로 새지 않는다', () => {
    expect(src).toContain('if (nextValue !== null) setEntryValue(nextValue)');
  });

  it('`ENTRY_TYPES` 가 이 판정이 보는 두 칸을 그대로 갖고 있다', () => {
    expect(src).toContain("{ id: 'rsi_below', label: 'RSI≤', needsValue: true");
    expect(src).toContain("valueDefault: '30' }");
    expect(src).toContain("valueDefault: '20' }");
    expect(src).toContain("{ id: 'price_below', label: '가격이하', needsValue: true, valueLabel: '진입가' }");
  });
});
