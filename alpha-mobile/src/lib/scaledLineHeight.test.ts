import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';

/**
 * ★큰글씨 고객의 빈 상태 안내가 붙어서 잘린다★
 *
 * `src/ui/EmptyState.tsx` 의 설명 줄은 `fontSize: 13 · lineHeight: 20`(비 1.54) 이었다.
 * RN 은 `fontSize` 만 시스템 글씨 배율로 키우고 `lineHeight` 는 안 키우므로 145% 에서
 * 글자는 18.85 인데 줄 높이는 20 그대로 — 비가 **1.06** 으로 떨어진다.
 *
 * 이 파일이 재는 것은 둘이다 ::
 *   ⑴ 줄 높이를 배율만큼 키우는 계산이 맞는가(그리고 모르는 회에 안 지어내는가)
 *   ⑵ **그 계산을 EmptyState 가 실제로 부르는가** — 함수만 맞고 배선이 빠지면
 *      고객 화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      블록을 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */
const EMPTY_STATE = resolve(__dirname, '../ui/EmptyState.tsx');

function emptyStateSrc(): string {
  if (!existsSync(EMPTY_STATE)) throw new Error(`EmptyState 소스를 못 찾았다: ${EMPTY_STATE}`);
  return readFileSync(EMPTY_STATE, 'utf8');
}

describe('scaledLineHeight — 줄 높이를 글씨 배율만큼 같이 키운다', () => {
  it('145% 에서 비(1.54)가 지켜진다 — 20 이 아니라 29 다', () => {
    expect(scaledLineHeight(20, 1.45)).toBe(29);
    // 고친 뒤의 비 : 29 / (13 * 1.45) = 1.538… — 고치기 전 1.06 과 다르다.
    expect(29 / (13 * 1.45)).toBeGreaterThan(1.5);
    expect(20 / (13 * 1.45)).toBeLessThan(1.1);
  });

  it('배율 1(기본)에서는 한 픽셀도 안 바뀐다 — 지금 고객 화면을 안 건드린다', () => {
    expect(scaledLineHeight(20, 1)).toBe(20);
  });

  it('작은 글씨(배율 1 미만)에서도 안 줄인다 — 그쪽엔 고칠 결함이 없다', () => {
    expect(scaledLineHeight(20, 0.85)).toBe(20);
    expect(scaledLineHeight(20, 0.5)).toBe(20);
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 돌려준다(§178 — 모르면 안 키운다)', () => {
    expect(scaledLineHeight(20, undefined)).toBe(20);
    expect(scaledLineHeight(20, null)).toBe(20);
    expect(scaledLineHeight(20, Number.NaN)).toBe(20);
    expect(scaledLineHeight(20, Number.POSITIVE_INFINITY)).toBe(20);
    expect(scaledLineHeight(20, 0)).toBe(20);
    expect(scaledLineHeight(20, -2)).toBe(20);
  });

  it('줄 높이가 수가 아니면 그대로 돌려준다', () => {
    expect(scaledLineHeight(Number.NaN, 1.45)).toBeNaN();
    expect(scaledLineHeight(undefined as unknown as number, 1.45)).toBeUndefined();
  });

  it('더 큰 접근성 배율(2.0 · 3.1)에서도 비가 그대로다', () => {
    expect(scaledLineHeight(20, 2)).toBe(40);
    expect(scaledLineHeight(20, 3.1)).toBe(62);
  });
});

describe('EmptyState 가 그 계산을 실제로 부른다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('설명 줄이 `scaledLineHeight(...)` 로 줄 높이를 덮어쓴다', () => {
    const src = emptyStateSrc();
    expect(src).toContain("from '../lib/scaledLineHeight'");
    expect(src).toContain('scaledLineHeight(EMPTY_STATE_DESCRIPTION_LINE_HEIGHT, fontScale)');
  });

  it('배율을 시스템에서 읽는다 — 고객이 설정을 바꾸면 다시 그려야 한다', () => {
    const src = emptyStateSrc();
    expect(src).toContain('useWindowDimensions');
    expect(src).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('줄 높이 기준값이 한 곳에만 적혀 있다 — 스타일과 배선이 갈리면 안 된다', () => {
    const src = emptyStateSrc();
    expect(src).toContain('export const EMPTY_STATE_DESCRIPTION_LINE_HEIGHT = 20;');
    // StyleSheet 안에 숫자로 다시 적어 두면 두 값이 갈린다.
    expect(src).not.toMatch(/lineHeight:\s*\d/);
  });
});
