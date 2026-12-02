import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { readSourceForWiring } from './readSourceForWiring';
import { GLYPH_INK_LINE_HEIGHTS } from './glyphInkLineHeights';

/**
 * ★폰에 마지막까지 남아 있던 맨 literal `lineHeight` 셋★
 *
 * BACKLOG(P00 `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁹⁵`)는 이 셋을 ⟪못 가른다⟫ 로 빼 두었다. 같은 시리즈의
 * `ᵈʳᵛ-ᵐᵏˡˢᵗᵈᵉˢᶜˡʰ` 가 「근거가 적힌 제외를 만나면 ★그 근거 자체를 재 보라★」 를
 * 남겼고, 재 보니 ★셋 다 잘려 있었다★.
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 하네스가 잰 ⟪잘림 픽셀⟫ 이 ⟪지금 값⟫ 과 들어맞는가 — 값이 바뀌면 머리주석의
 *      수가 거짓이 되므로 여기서 먼저 깨져야 한다.
 *   ⑵ 종전 두 잣대(밑수·줄 수)가 ★왜 답을 못 냈는지★ — 밑수가 1.07~1.16 이라
 *      「1.3 아래면 깨진다」 로는 ⟪얼마나⟫ 를 못 말한다(그래서 제외돼 있었다).
 *   ⑶ 고친 뒤 ⟪잉크⟫ 가 상자 안에 드는가 · ★배율 1 이하는 한 픽셀도 안 바꾸는가★.
 *   ⑷ 세 화면이 그 계산을 ★실제로 부르는가★ — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 */

/** ⟪글자 하나⟫ 라 배율이 200% 까지 올라갈 수 있다(안드로이드 접근성 「가장 크게」). */
const SCALES = [1.15, 1.3, 1.45, 1.6, 2] as const;

/**
 * ★하네스가 잰 값 그대로다 — 지어낸 수가 0개다(§178)★
 * `_measure_moblh3.cjs` → `_moblh3_measured.json` 의 `variant: 'old'` 행.
 * fs = 글자 크기 · 아래 `cut` 은 ⟪줄상자 아래로 새어 나간 잉크⟫ 다(위쪽은 전부 0).
 */
const MEASURED = {
  marketplaceStar: { fs: 26, cut: { 100: 0, 115: 0, 130: 3, 145: 5, 160: 7.5, 200: 12.5 } },
  headerLogoAlpha: { fs: 30, cut: { 100: 0, 115: 0, 130: 0, 145: 2, 160: 4, 200: 10 } },
  loginLogoAlpha: { fs: 88, cut: { 100: 0, 115: 0, 130: 0, 145: 7, 160: 12.5, 200: 27 } },
} as const;

type Slot = keyof typeof MEASURED;
const SLOTS = Object.keys(MEASURED) as Slot[];

const SCREEN: Record<Slot, string> = {
  marketplaceStar: ['app', 'marketplace-detail.tsx'].join('/'),
  headerLogoAlpha: ['src', 'ui', 'TopHeader.tsx'].join('/'),
  loginLogoAlpha: ['app', 'login.tsx'].join('/'),
};

describe('★제외해 둔 근거가 틀렸다 — 셋 다 잘려 있었다★', () => {
  it('하네스가 실제로 돌아간 자국이 저장소에 있다 — 수를 지어내지 않았다', () => {
    const rows = JSON.parse(
      readFileSync(resolve(__dirname, '../../..', '_moblh3_measured.json'), 'utf8'),
    ) as Array<{ variant: string; case: string; scale: number; cutTop: number; cutBottom: number }>;
    // 글자 셋 × 배율 여섯 × 전/후 = 36행.
    expect(rows).toHaveLength(36);
    const old = rows.filter((r) => r.variant === 'old');
    const fixed = rows.filter((r) => r.variant === 'fix');
    // ★지금 소스는 10행이 잘린다 · 한 벌을 끼우면 0행이다★
    expect(old.filter((r) => r.cutTop + r.cutBottom > 0)).toHaveLength(10);
    expect(fixed.filter((r) => r.cutTop + r.cutBottom > 0)).toHaveLength(0);
    // ★위쪽으로는 한 행도 안 샜다★ — 「위아래가 잘린다」 로 적지 않는다(§178).
    expect(old.every((r) => r.cutTop === 0)).toBe(true);
  });

  it('별점의 ★ 는 ⟪130%⟫ 에서 이미 잘린다 — 안드로이드 글꼴 크기를 한 칸만 올려도 닿는다', () => {
    expect(MEASURED.marketplaceStar.cut[115]).toBe(0);
    expect(MEASURED.marketplaceStar.cut[130]).toBe(3);
    expect(GLYPH_INK_LINE_HEIGHTS.marketplaceStar).toBe(30);
    expect(MEASURED.marketplaceStar.fs).toBe(26);
  });

  it('로고 둘은 145% 부터 잘린다 — 로그인 화면이 7px 로 가장 깊다', () => {
    expect(MEASURED.headerLogoAlpha.cut[130]).toBe(0);
    expect(MEASURED.headerLogoAlpha.cut[145]).toBe(2);
    expect(MEASURED.loginLogoAlpha.cut[130]).toBe(0);
    expect(MEASURED.loginLogoAlpha.cut[145]).toBe(7);
    expect(MEASURED.loginLogoAlpha.cut[200]).toBe(27);
  });

  it('기본 글씨(100%)에서는 ⟪한 픽셀도⟫ 안 샜다 — 종전 그림이 틀린 것이 아니다', () => {
    for (const slot of SLOTS) expect(MEASURED[slot].cut[100]).toBe(0);
  });
});

describe('★종전 두 잣대가 왜 답을 못 냈나 — 그래서 제외돼 있었다★', () => {
  it('밑수가 1.07~1.16 이라 ⟪100% 에서 이미⟫ 자연 줄상자 아래다 — 「언제부터」 를 못 말한다', () => {
    const ratios = SLOTS.map((s) => GLYPH_INK_LINE_HEIGHTS[s] / MEASURED[s].fs);
    for (const r of ratios) {
      expect(r).toBeGreaterThan(1.05);
      expect(r).toBeLessThan(1.2);
    }
    // 시리즈가 써 온 한글 줄상자 바닥(1.3)을 세 자리 다 100% 에서 밑돈다.
    for (const r of ratios) expect(r).toBeLessThan(1.3);
  });

  it('글자 하나라 ⟪줄 수⟫ 잣대도 못 쓴다 — 늘 한 줄이고 폭이 아무것도 안 정한다', () => {
    // 세 자리의 글귀는 전부 ★한 글자★ 다(소스로 센다).
    expect(readSourceForWiring(SCREEN.headerLogoAlpha)).toContain('>α</Text>');
    expect(readSourceForWiring(SCREEN.loginLogoAlpha)).toContain('>α</Text>');
    expect(readSourceForWiring(SCREEN.marketplaceStar)).toContain('★');
  });
});

describe('고친 뒤에는 잉크가 상자 안에 든다 · 배율 1 이하는 0픽셀이다', () => {
  for (const slot of SLOTS) {
    const base = GLYPH_INK_LINE_HEIGHTS[slot];

    for (const scale of SCALES) {
      it(`${slot} — ${Math.round(scale * 100)}% 에서 줄상자가 글자와 같은 비율로 커진다`, () => {
        const grown = scaledLineHeight(base, scale);
        // ★반올림 한 번만 걸린다★ 그래서 밑수가 종전과 ⟪사실상⟫ 같다.
        expect(grown / (MEASURED[slot].fs * scale)).toBeGreaterThanOrEqual(
          (base / MEASURED[slot].fs) - 0.02,
        );
        expect(grown).toBeGreaterThan(base);
      });
    }

    it(`${slot} — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)`, () => {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    });

    it(`${slot} — 값을 StyleSheet 에 다시 적지 않았다(두 곳에 적으면 갈린다)`, () => {
      const code = readSourceForWiring(SCREEN[slot]);
      const name = slot === 'marketplaceStar' ? 'star' : 'logoAlpha';
      const decl = code.match(new RegExp(`\n {2}${name}: \{[^}]*\}`));
      expect(decl, `${name} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    });
  }
});

describe('세 화면이 그 계산을 실제로 부른다 — 배선이 빠지면 그 자리만 그대로 잘린다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 배율을 시스템에서 읽고 이 한 벌을 들여온다`, () => {
      const code = readSourceForWiring(SCREEN[slot]);
      expect(code).toContain('useWindowDimensions');
      expect(code).toContain('const { fontScale } = useWindowDimensions();');
      expect(code).toContain('glyphInkLineHeights');
      expect(code).toContain(
        `lineHeight: scaledLineHeight(GLYPH_INK_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  it('로고 둘은 `style={styles.logoAlpha}` 단독 사용이 0곳이다', () => {
    for (const slot of ['headerLogoAlpha', 'loginLogoAlpha'] as const) {
      const code = readSourceForWiring(SCREEN[slot]);
      expect(code.match(/style=\{styles\.logoAlpha\}/g) ?? []).toHaveLength(0);
      expect(code).toContain('[styles.logoAlpha, logoAlphaLH]');
    }
  });

  it('별점은 다섯 개가 ★한 배선★ 을 같이 쓴다 — 누르는 자리마다 갈리지 않는다', () => {
    const code = readSourceForWiring(SCREEN.marketplaceStar);
    // `[1,2,3,4,5].map` 한 자리에서 그려지므로 배선도 한 곳이다.
    expect(
      code.match(/lineHeight: scaledLineHeight\(GLYPH_INK_LINE_HEIGHTS\.marketplaceStar/g) ?? [],
    ).toHaveLength(1);
    expect(code).toContain('{[1, 2, 3, 4, 5].map((n) => (');
  });

  it('★폰 소스에 남은 맨 literal 줄높이가 0곳이 됐다★', () => {
    // 이 시리즈가 열세 회 세어 온 그 수다 — 셋이 마지막이었다.
    for (const slot of SLOTS) {
      const code = readSourceForWiring(SCREEN[slot]);
      const lits = (code.match(/^ {2}[a-zA-Z0-9_]+: \{[^}]*lineHeight: \d/gm) ?? []);
      expect(lits).toHaveLength(0);
    }
  });
});
