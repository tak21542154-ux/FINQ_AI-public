/**
 * 「청산」 한 칸 — 순수 시험 + PC 한 벌과의 **글자 대조** (2026-10-16 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ ㊁)
 *
 * ★무엇을 지키나★ ⑴ 값이 없으면 0픽셀(「-」 로 덮지 않는다) ⑵ 읽히면 `09/30 15:30 KST` ·
 * 기기 시간대와 무관하다 ⑶ offset 이 없는 naive 값은 UTC 로 읽는다 ⑷ 날짜로 못 읽히면
 * **원문 그대로**(덮으면 언제 끝난 매매인지 영영 못 본다) ⑸ 꼴·폴백이 ★PC 와 같다★
 * (PC 소스를 읽어 견준다 — 한쪽만 바뀌면 여기가 빨강이다).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scheduledFailAtLabel } from './scheduledFailAt';
import { scheduledExpiresText } from './scheduledExpiresAt';
import { EXIT_FILLED_AT_LABEL, exitFilledAtText } from './scheduledExitFilledAt';

const PC_LIB = resolve(__dirname, '../../../alpha-desktop/src/lib/scheduledFailAt.ts');

function pcSrc(): string {
  if (!existsSync(PC_LIB)) throw new Error(`PC 소스를 못 찾았다: ${PC_LIB}`);
  return readFileSync(PC_LIB, 'utf8');
}

describe('청산 시각 — 모르면 침묵한다(§178)', () => {
  it('값이 없으면 빈 문자열이다 — 줄째 0픽셀', () => {
    expect(exitFilledAtText(null)).toBe('');
    expect(exitFilledAtText(undefined)).toBe('');
    expect(exitFilledAtText('')).toBe('');
    expect(exitFilledAtText('   ')).toBe('');
  });

  it('숫자·객체가 와도 빈 문자열이다 — 지어내지 않는다', () => {
    expect(exitFilledAtText(0 as unknown as string)).toBe('');
    expect(exitFilledAtText({} as unknown as string)).toBe('');
  });

  it('★「만료」 칸과 다른 한 자리★ 그 칸은 「-」 를 찍지만 이 줄은 0픽셀이다', () => {
    // 아직 청산 전인 전략에 「-」 를 찍으면 ⟪모른다⟫ 로 읽힌다 — PC 두 화면의 규약이다.
    expect(scheduledExpiresText(null)).toBe('-');
    expect(exitFilledAtText(null)).toBe('');
  });
});

describe('청산 시각 — KST 로 못 박는다', () => {
  it('offset 이 붙은 값을 KST 로 옮긴다', () => {
    // 2026-09-30T06:30:00Z = 2026-09-30 15:30 KST
    expect(exitFilledAtText('2026-09-30T06:30:00+00:00')).toBe('09/30 15:30 KST');
  });

  it('offset 이 없는 naive 값은 UTC 로 읽는다 — 컬럼이 `TIMESTAMP` 라 그렇게 온다', () => {
    expect(exitFilledAtText('2026-09-30T06:30:00')).toBe('09/30 15:30 KST');
    expect(exitFilledAtText('2026-09-30 06:30:00')).toBe('09/30 15:30 KST');
  });

  it('자정을 넘겨도 날짜가 같이 넘어간다', () => {
    // 2026-09-30T15:30:00Z = 2026-10-01 00:30 KST
    expect(exitFilledAtText('2026-09-30T15:30:00Z')).toBe('10/01 00:30 KST');
  });

  it('꼴을 이 파일 안에서 다시 짓지 않는다 — `scheduledFailAtLabel` 과 같은 글자다', () => {
    const iso = '2026-09-30T06:30:00Z';
    expect(exitFilledAtText(iso)).toBe(scheduledFailAtLabel(iso));
  });
});

describe('청산 시각 — 못 읽히면 원문 그대로', () => {
  it('날짜가 아닌 글자는 덮지 않는다', () => {
    expect(exitFilledAtText('언젠가')).toBe('언젠가');
    expect(exitFilledAtText('not-a-date')).toBe('not-a-date');
  });

  it('앞뒤 공백은 떼고 원문을 남긴다', () => {
    expect(exitFilledAtText('  언젠가  ')).toBe('언젠가');
  });

  it('★같은 카드의 「만료」 칸과 폴백이 같다★ 두 줄이 다른 꼴로 찍히지 않는다', () => {
    expect(exitFilledAtText('언젠가')).toBe(scheduledExpiresText('언젠가'));
    expect(exitFilledAtText('2026-09-30T06:30:00Z'))
      .toBe(scheduledExpiresText('2026-09-30T06:30:00Z'));
  });
});

describe('청산 시각 — PC 한 벌과 대조한다', () => {
  it('칸 이름이 PC 두 화면과 같은 글자다 — 새 낱말 0개', () => {
    expect(EXIT_FILLED_AT_LABEL).toBe('청산');
    const list = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/components/trading/StrategyRunList.tsx'),
      'utf8',
    );
    expect(list).toContain('>청산<');
  });

  it('PC 가 쓰는 함수가 그대로 있다 — 이름이 바뀌면 여기가 빨강이다', () => {
    expect(pcSrc()).toContain('export function scheduledExitFilledAtLabel');
  });

  it('PC 도 ⟪없으면 빈 문자열 · 못 읽히면 원문⟫ 폴백을 쓴다(`kstStampOrRaw`)', () => {
    const pc = pcSrc();
    const i = pc.indexOf('export function scheduledExitFilledAtLabel');
    expect(i).toBeGreaterThan(0);
    expect(pc.slice(i, pc.indexOf('}', i))).toContain('kstStampOrRaw');
    // 그 폴백의 본문이 이 파일의 판정과 같은 둘이다.
    const k = pc.indexOf('function kstStampOrRaw');
    const bodySrc = pc.slice(k, pc.indexOf('\n}', k));
    expect(bodySrc).toContain("if (!raw) return ''");
    expect(bodySrc).toContain('|| raw');
  });
});
