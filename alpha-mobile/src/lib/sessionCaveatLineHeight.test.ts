import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SESSION_CAVEAT_LINE_HEIGHTS } from './sessionCaveatLineHeight';

/**
 * ★큰글씨 고객의 「휴장일은 반영되지 않을 수 있습니다」 단서가 잘린다★
 *
 * 이 단서는 **우리가 모르는 것을 말하는 문장**이다(§178). 잘린 정직 고지는 없는 고지보다
 * 나쁘다 — 고객은 「반영되지 않을 수 있습니다」를 못 읽은 채 「장 마감」만 믿는다.
 * 폰은 그 문장을 **네 화면**에서 적는데(주문 · 시세 · 등락 상위 · 거래소) 네 자리가
 * 전부 145% 에서 줄상자를 넘었다(`.ai-team/measure-lineheight-ratio.py` 로 셌다).
 *
 * 이 파일이 재는 것은 둘이다 ::
 *   ⑴ 네 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ **그 네 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/**
 * 네 자리 :: 키 · 소스 · 그 문장의 `fontSize` · StyleSheet 이름.
 * `fontSize` 는 소스에 적힌 값 그대로다(`constants/colors.ts` — `xxs` 10 · `xs` 11).
 */
const SITES = [
  { key: 'order', file: 'app/order.tsx', fontSize: 11, style: 'closedNoteCaveat' },
  { key: 'market', file: 'app/(tabs)/market.tsx', fontSize: 11, style: 'sessionCaveat' },
  { key: 'movers', file: 'app/(tabs)/info.tsx', fontSize: 11, style: 'noticeCaveat' },
  { key: 'venues', file: 'app/venues.tsx', fontSize: 10, style: 'holidayCaveat' },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('휴장일 단서의 네 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 넷이 한 곳으로 적혀 있다 — 화면마다 베끼면 갈린다', () => {
    expect(SESSION_CAVEAT_LINE_HEIGHTS).toEqual({
      order: 15,
      market: 15,
      movers: 15,
      venues: 14,
    });
  });

  it('배율 1(기본)에서는 넷 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      const lh = SESSION_CAVEAT_LINE_HEIGHTS[s.key];
      expect(lh / s.fontSize, s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 넷 다 줄 높이가 글자보다도 작아졌다 — 위아래가 잘리는 쪽이다', () => {
    for (const s of SITES) {
      const lh = SESSION_CAVEAT_LINE_HEIGHTS[s.key];
      expect(lh / (s.fontSize * SCALE_145), s.key).toBeLessThan(1);
    }
  });

  it('배율만큼 키우면 넷 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(SESSION_CAVEAT_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = SESSION_CAVEAT_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 계산을 네 화면이 실제로 부른다 — 배선이 빠지면 그 화면만 그대로 잘린다', () => {
  it('네 화면이 전부 배율을 시스템에서 읽는다', () => {
    for (const s of SITES) {
      const code = src(s.file);
      expect(code, s.file).toContain('useWindowDimensions');
      expect(code, s.file).toContain('const { fontScale } = useWindowDimensions();');
      expect(code, s.file).toContain('sessionCaveatLineHeight');
    }
  });

  it('네 자리가 전부 배선되어 있다 — 하나만 빠져도 그 화면의 단서는 그대로 잘린다', () => {
    for (const s of SITES) {
      expect(src(s.file), s.file).toContain(
        `scaledLineHeight(SESSION_CAVEAT_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    for (const s of SITES) {
      const code = src(s.file);
      // 정규식을 쓰지 않는다 — 그 이름의 StyleSheet 선언부터 블록이 닫히는 곳까지
      // 글자로 잘라 본다(JSX 의 `styles.<이름>` 쪽은 콜론이 없어 안 걸린다).
      const at = code.indexOf(`${s.style}: {`);
      if (at < 0) throw new Error(`${s.file} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${s.file} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      const block = code.slice(at, close);
      expect(block, `${s.file}:${s.style}`).not.toContain('lineHeight');
    }
  });
});
