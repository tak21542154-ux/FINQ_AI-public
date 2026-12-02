import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ROUND_KEYS, normalizeRounds, roundSellValues, withRoundSellValues,
  roundSellHasValues, filledRoundKeys,
} from './systemRoundDraft';
import { DEFAULT_SETTINGS, type RoundSellSettings } from '../store/settings';

/**
 * ★조각 `ᵈʳᵛ-ᵖʰⁿʳⁿᵈᵏᵉᵉᵖ` — 폰 「회차별 매도전략」 열 벌이 ⟪처음으로 각각 남는다⟫★
 *
 * 재는 것은 넷이다 ::
 *   ⑴ 회차를 옮길 때 적던 값이 남고, 새 회차의 값이 꺼내지는가.
 *   ⑵ ★저장이 나머지 아홉을 되돌리지 않는가★ — 이것이 고객의 값을 지우던 그 줄이다.
 *   ⑶ 안 적은 고객이 0픽셀인가(점도 안 서고 줄도 안 뜬다).
 *   ⑷ ★화면이 그것을 실제로 쓰는가★ — 배선이 빠지면 고객 화면은 한 픽셀도 안 바뀐다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로
 *      넘기지 않고 던진다(§178).
 */

const SCREEN = 'app/(tabs)/system.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

const filled = (targetPct: string): RoundSellSettings => ({
  ...DEFAULT_SETTINGS.rounds['1차'],
  targetPct,
});

describe('⑴ 회차를 옮겨도 적던 값이 남는다', () => {
  it('넣어 둔 회차는 그 값이 그대로 꺼내진다', () => {
    const d = withRoundSellValues(DEFAULT_SETTINGS.rounds, '2차', filled('7'));
    expect(roundSellValues(d, '2차').targetPct).toBe('7');
  });

  it('★다른 회차는 한 글자도 안 바뀐다★', () => {
    const d = withRoundSellValues(DEFAULT_SETTINGS.rounds, '2차', filled('7'));
    expect(roundSellValues(d, '1차').targetPct).toBe('');
    expect(roundSellValues(d, '3차')).toEqual(DEFAULT_SETTINGS.rounds['3차']);
  });

  it('원본 record 를 ⟪그 자리에서⟫ 고치지 않는다', () => {
    const before = JSON.stringify(DEFAULT_SETTINGS.rounds['2차']);
    withRoundSellValues(DEFAULT_SETTINGS.rounds, '2차', filled('7'));
    expect(JSON.stringify(DEFAULT_SETTINGS.rounds['2차'])).toBe(before);
  });

  it('1차→2차→1차 로 돌아와도 1차에 적던 값이 살아 있다(=[적용] 전에도)', () => {
    let d = normalizeRounds(DEFAULT_SETTINGS.rounds);
    d = withRoundSellValues(d, '1차', filled('3'));   // 1차를 적다가 2차를 누른다
    d = withRoundSellValues(d, '2차', filled('9'));   // 2차를 적다가 1차로 돌아온다
    expect(roundSellValues(d, '1차').targetPct).toBe('3');
    expect(roundSellValues(d, '2차').targetPct).toBe('9');
  });
});

describe('⑵ 저장이 나머지 아홉을 되돌리지 않는다 — 고객 값을 지우던 그 줄', () => {
  it('★종전 꼴(`...DEFAULT_SETTINGS.rounds` 를 깔기)은 ⟪적어 둔 값을 지운다⟫★', () => {
    const saved = withRoundSellValues(DEFAULT_SETTINGS.rounds, '1차', filled('3'));
    // 종전 저장 객체를 그대로 재현한다 — 2차를 고른 채 [적용] 을 누른 회.
    const old: Record<string, RoundSellSettings> =
      { ...DEFAULT_SETTINGS.rounds, ['2차']: filled('9') };
    expect(old['1차'].targetPct).toBe('');            // ← 1차가 사라졌다(결함)
    // 지금 꼴은 지우지 않는다.
    const now = withRoundSellValues(saved, '2차', filled('9'));
    expect(now['1차'].targetPct).toBe('3');
    expect(now['2차'].targetPct).toBe('9');
  });

  it('저장본에 칸이 빠져 있어도(옛 저장본) 빠진 칸만 기본값으로 채운다', () => {
    const partial = { '1차': { targetPct: '5' } as unknown as RoundSellSettings };
    const v = roundSellValues(partial, '1차');
    expect(v.targetPct).toBe('5');
    expect(v.holdMode).toBe(DEFAULT_SETTINGS.rounds['1차'].holdMode);
  });

  it('`normalizeRounds` 는 열 칸을 다 세우고 적어 둔 값을 ⟪덮지 않는다⟫', () => {
    const only2 = { '2차': filled('9') };
    const all = normalizeRounds(only2);
    expect(Object.keys(all)).toHaveLength(ROUND_KEYS.length);
    expect(all['2차'].targetPct).toBe('9');
    expect(all['5차']).toEqual(DEFAULT_SETTINGS.rounds['5차']);
  });

  it('회차 이름이 저장소와 격자에서 갈리지 않는다(10칸)', () => {
    expect(ROUND_KEYS).toEqual(Object.keys(DEFAULT_SETTINGS.rounds));
    expect(ROUND_KEYS).toHaveLength(10);
    expect(ROUND_KEYS[0]).toBe('1차');
  });
});

describe('⑶ 안 적은 고객은 0픽셀이다', () => {
  it('기본값 그대로인 회차에는 점이 안 선다', () => {
    for (const k of ROUND_KEYS) {
      expect(roundSellHasValues(DEFAULT_SETTINGS.rounds, k), k).toBe(false);
    }
    expect(filledRoundKeys(DEFAULT_SETTINGS.rounds)).toEqual([]);
    expect(filledRoundKeys(null)).toEqual([]);
  });

  it('한 글자라도 적으면 그 회차에만 점이 선다', () => {
    const d = withRoundSellValues(DEFAULT_SETTINGS.rounds, '3차', filled('2'));
    expect(roundSellHasValues(d, '3차')).toBe(true);
    expect(roundSellHasValues(d, '1차')).toBe(false);
    expect(filledRoundKeys(d)).toEqual(['3차']);
  });

  it('적어 둔 회차는 ⟪격자 순서 그대로⟫ 적힌다(10차가 2차보다 앞에 서지 않는다)', () => {
    let d = normalizeRounds(DEFAULT_SETTINGS.rounds);
    d = withRoundSellValues(d, '10차', filled('1'));
    d = withRoundSellValues(d, '2차', filled('2'));
    expect(filledRoundKeys(d)).toEqual(['2차', '10차']);
  });

  it('적었다가 지워 기본값과 같아지면 점도 사라진다', () => {
    let d = withRoundSellValues(DEFAULT_SETTINGS.rounds, '4차', filled('2'));
    d = withRoundSellValues(d, '4차', DEFAULT_SETTINGS.rounds['4차']);
    expect(roundSellHasValues(d, '4차')).toBe(false);
  });
});

describe('⑷ 화면이 그것을 실제로 쓴다', () => {
  const code = src(SCREEN);

  it('★고객 값을 지우던 그 줄이 화면에서 사라졌다★', () => {
    expect(code).not.toContain('...DEFAULT_SETTINGS.rounds,');
    expect(code).toContain('const rounds = withRoundSellValues(roundsDraft, activeRound, currentRoundValues())');
  });

  it('격자를 누르면 ⟪값을 옮기는 손잡이⟫ 가 불린다(종전엔 `setActiveRound` 만 불렀다)', () => {
    expect(code).toContain('onPress={() => onSelectRound(r)}');
    expect(code).not.toContain('onPress={() => setActiveRound(r)}');
  });

  it('다시 열 때 ★열 벌을 다 읽는다★ — 1차 한 벌만 읽지 않는다', () => {
    expect(code).toContain('normalizeRounds(s.rounds)');
    expect(code).not.toContain("s.rounds['1차']");
  });

  it('격자 칸은 적어 둔 회차를 점으로 말하고, 아래 한 줄이 그 회차를 센다', () => {
    expect(code).toContain('roundSellHasValues(roundsDraft, r)');
    expect(code).toContain('filledRoundKeys(roundsDraft).length > 0');
  });

  it('회차 이름을 화면에서 ⟪다시 적지⟫ 않는다(격자와 저장소가 갈리지 않는다)', () => {
    expect(code).toContain('ROUND_KEYS.map((r) => (');
    expect(code).not.toContain("const ROUNDS = ['1차'");
  });
});
