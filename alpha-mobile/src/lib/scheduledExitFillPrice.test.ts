/**
 * 「청산가」 한 칸 — 순수 시험 + PC 한 벌과의 **글자 대조** (2026-10-16 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ ㊀)
 *
 * ★무엇을 지키나★ ⑴ 값이 없으면 0픽셀 ⑵ 접수만 된 회에만 「약 」·꼬리말이 붙는다
 * ⑶ 구버전 서버(`undefined`)는 종전 꼴 ⑷ 쓰는 글자가 ★이미 있는 두 글자★ 다
 * ⑸ 판정이 ★PC 사본과 같다★ (PC 소스를 읽어 견준다 — 한쪽만 바뀌면 여기가 빨강이다).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ENTRY_FILL_PENDING_AT_PREFIX,
  ENTRY_FILL_PRICE_ONLY_HINT,
} from './entryFillPending';
import {
  EXIT_FILL_PRICE_LABEL,
  exitFillPriceHint,
  exitFillPricePending,
  exitFillPricePrefix,
  exitFillPriceShown,
} from './scheduledExitFillPrice';

const PC_LIB = resolve(__dirname, '../../../alpha-desktop/src/lib/scheduledExitFillPrice.ts');

describe('청산가 — 그릴지 말지', () => {
  it('값이 0 이하·숫자가 아니면 0픽셀이다 — 「—」 로 덮지 않는다', () => {
    expect(exitFillPriceShown(0)).toBe(false);
    expect(exitFillPriceShown(-1)).toBe(false);
    expect(exitFillPriceShown(null)).toBe(false);
    expect(exitFillPriceShown(undefined)).toBe(false);
    expect(exitFillPriceShown(Number.NaN)).toBe(false);
    expect(exitFillPriceShown(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('값이 있으면 그린다', () => {
    expect(exitFillPriceShown(73500)).toBe(true);
    expect(exitFillPriceShown(0.00012)).toBe(true);
  });
});

describe('청산가 — 확정 전 가정값인가', () => {
  it('접수만 된 회(false)에만 참이다', () => {
    expect(exitFillPricePending({ exitFillConfirmed: false, exitFillPrice: 73500 })).toBe(true);
  });

  it('확정된 회는 거짓이다', () => {
    expect(exitFillPricePending({ exitFillConfirmed: true, exitFillPrice: 73500 })).toBe(false);
  });

  it('구버전 서버(undefined)는 거짓이다 — 모르면 종전 꼴을 지킨다(§178)', () => {
    expect(exitFillPricePending({ exitFillPrice: 73500 })).toBe(false);
  });

  it('값이 없으면 거짓이다 — 「약 —」 이 생길 자리를 막는다', () => {
    expect(exitFillPricePending({ exitFillConfirmed: false, exitFillPrice: 0 })).toBe(false);
    expect(exitFillPricePending({ exitFillConfirmed: false, exitFillPrice: null })).toBe(false);
  });
});

describe('청산가 — 붙는 글자는 ⟪이미 있는 것⟫ 이다', () => {
  it('접수만 된 회에 「약 」 이 앞에 붙는다', () => {
    expect(exitFillPricePrefix({ exitFillConfirmed: false, exitFillPrice: 73500 }))
      .toBe(ENTRY_FILL_PENDING_AT_PREFIX);
    expect(ENTRY_FILL_PENDING_AT_PREFIX).toBe('약 ');
  });

  it('접수만 된 회에 꼬리말이 뒤에 붙는다 — 폰에는 hover 가 없다', () => {
    expect(exitFillPriceHint({ exitFillConfirmed: false, exitFillPrice: 73500 }))
      .toBe(ENTRY_FILL_PRICE_ONLY_HINT);
    expect(ENTRY_FILL_PRICE_ONLY_HINT).toBe(' (체결가 확인 중)');
  });

  it('확정된 회·모르는 회·값 없는 회는 두 글자 다 0픽셀이다', () => {
    for (const opts of [
      { exitFillConfirmed: true, exitFillPrice: 73500 },
      { exitFillPrice: 73500 },
      { exitFillConfirmed: false, exitFillPrice: 0 },
    ]) {
      expect(exitFillPricePrefix(opts)).toBe('');
      expect(exitFillPriceHint(opts)).toBe('');
    }
  });

  it('칸 이름은 PC 두 화면과 같은 글자다', () => {
    expect(EXIT_FILL_PRICE_LABEL).toBe('청산가');
  });
});

describe('PC 한 벌과의 대조 — 판정이 갈라지면 여기가 빨강이다', () => {
  it('PC 사본이 그 자리에 있다', () => {
    expect(existsSync(PC_LIB)).toBe(true);
  });

  it('PC 도 ⟪값 > 0 · 유한수⟫ 로 그릴지를 가른다', () => {
    const pc = readFileSync(PC_LIB, 'utf8');
    expect(pc).toContain('Number.isFinite(exitFillPrice)');
    expect(pc).toContain('exitFillPrice > 0');
  });

  it('PC 도 ⟪`exitFillConfirmed === false`⟫ 하나만 가정값으로 센다', () => {
    const pc = readFileSync(PC_LIB, 'utf8');
    expect(pc).toContain('opts.exitFillConfirmed === false');
  });

  it('PC 칸 이름도 「청산가」 다', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/components/trading/StrategyRunList.tsx'),
      'utf8',
    );
    expect(pc).toContain('>청산가<');
  });
});
