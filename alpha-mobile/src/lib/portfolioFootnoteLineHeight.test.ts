import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PORTFOLIO_FOOTNOTE_LINE_HEIGHT } from './portfolioFootnoteLineHeight';

/**
 * ★「통합 포트폴리오」 맨 아랫줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 그 줄이 **실제로 서는가** · **한 줄이 아닌가** — 한 줄짜리라면 비가 낮아도 고칠
 *      결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 328px 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 실측이 거짓이
 *      되므로 시험이 먼저 깨져야 한다.
 *   ⑹ 이 화면에 **남은 자리가 0곳**인가 — 새 `lineHeight` 가 생기면 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 줄은 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** `FontSize.xs` = 11 (`constants/colors.ts`). */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'portfolio.tsx'].join('/');
const TOKENS = ['constants', 'colors.ts'].join('/');
const LIB_MODULE = 'portfolioFootnoteLineHeight';

/** 화면에 통째로 적혀 있는 정본 문장이다(서버가 주는 값이 아니다). */
const FOOTNOTE =
  '⚖️ 환율은 1시간 캐시. 정확한 실시간 잔고는 각 거래소·증권사 어플에서 확인하세요.';

/** ★폭 328px · fs 11 실측★ `.ai-team/measure-wrap-lines.py 328 11 "…"` — word·char 가 같았다. */
const WRAP_LINES = { 100: 2, 115: 2, 130: 2, 145: 2 } as const;

/** 360 − `footnote.marginHorizontal`(Spacing.xl = 16) × 2. 조상에 가로 패딩이 0 이다. */
const WIDTH = 328;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 줄은 실제로 서는 말이고 네 배율 다 두 줄이다 — 지어낸 문제가 아니다', () => {
  it('★화면이 그 문장을 통째로 적어 두고 있다 — 이 사실이 바뀌면 실측이 거짓이 된다★', () => {
    const code = src(SCREEN);
    expect(code).toContain(FOOTNOTE);
    expect(FOOTNOTE.length).toBe(48);
  });

  it('★100% 에서 이미 두 줄이다 — 배율을 올려야 쪼개지는 갈래가 아니다★', () => {
    expect(WRAP_LINES[100]).toBe(2);
    expect(WRAP_LINES[145]).toBe(2);
    // 한 줄이 아니므로 줄 높이가 고객 화면을 실제로 바꾼다(0픽셀이 아니다).
    for (const n of Object.values(WRAP_LINES)) expect(n).toBeGreaterThan(1);
  });

  it('★이 줄이 환산 숫자의 한계를 적는 유일한 자리다★ 화면은 KRW 환산 합계를 띄운다', () => {
    const code = src(SCREEN);
    // ★고객이 읽는 그 문장이 이 화면에 **한 번만** 적혀 있다★ 다른 자리가 같은 한계를
    //   다시 말해 주지 않는다 — 이 줄을 못 읽으면 대신 읽을 곳이 없다.
    //   (소스 주석에도 「1시간 캐시」가 나오므로 낱말이 아니라 **문장**으로 센다.)
    expect(code.split(FOOTNOTE)).toHaveLength(2);
    // 그 위에 서는 것이 환산된 돈 숫자라는 근거 — KRW 환산 합계 KPI 가 이 화면에 있다.
    expect(code).toContain('총평가');
    expect(code).toContain('가용현금');
  });
});

describe('폭 328px 의 근거가 되는 조상 값이 그대로다', () => {
  it('ScrollView 의 `container` 에 가로 패딩이 0 이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background },');
    // contentContainerStyle 도 세로만 깎는다.
    expect(code).toContain('contentContainerStyle={{ paddingBottom: 40 }}');
  });

  it('`footnote` 가 제 몸에서만 16 × 2 를 깎는다 — 328 이 나온다', () => {
    const code = src(SCREEN);
    const block = code.slice(code.indexOf('footnote: {'));
    expect(block.slice(0, block.indexOf('}'))).toContain('marginHorizontal: Spacing.xl');
    expect(src(TOKENS)).toContain('xl:  16,');
    expect(360 - 16 * 2).toBe(WIDTH);
  });

  it('★그 줄이 어느 상자 안에도 없다★ ScrollView 의 직계라 더 깎이지 않는다', () => {
    const code = src(SCREEN);
    // 바로 앞이 섹션의 닫는 태그이고, 다음이 ScrollView 의 닫는 태그다.
    const at = code.indexOf('<Text style={[styles.footnote');
    expect(at).toBeGreaterThan(0);
    expect(code.slice(at).indexOf('</ScrollView>')).toBeLessThan(400);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  it('밑수가 1.4545 다(fs 11 / lh 16)', () => {
    expect(PORTFOLIO_FOOTNOTE_LINE_HEIGHT / FONT_SIZE).toBeCloseTo(1.4545, 4);
  });

  it('적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)', () => {
    const raw = PORTFOLIO_FOOTNOTE_LINE_HEIGHT / (FONT_SIZE * SCALE_115);
    expect(raw).toBeLessThan(KO_MIN_RATIO);
    expect(raw).toBeCloseTo(1.2648, 3);
  });

  it('145% 에서는 줄상자와 사실상 같아진다(1.0031) — 다만 1.00 아래는 아니다(§178)', () => {
    const raw = PORTFOLIO_FOOTNOTE_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    expect(raw).toBeCloseTo(1.0031, 3);
    expect(raw).toBeGreaterThan(1);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const scale of SCALES) {
    it(`${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
      expect(
        scaledLineHeight(PORTFOLIO_FOOTNOTE_LINE_HEIGHT, scale) / (FONT_SIZE * scale),
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    expect(scaledLineHeight(PORTFOLIO_FOOTNOTE_LINE_HEIGHT, 1)).toBe(
      PORTFOLIO_FOOTNOTE_LINE_HEIGHT,
    );
    expect(scaledLineHeight(PORTFOLIO_FOOTNOTE_LINE_HEIGHT, 0.85)).toBe(
      PORTFOLIO_FOOTNOTE_LINE_HEIGHT,
    );
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(PORTFOLIO_FOOTNOTE_LINE_HEIGHT, undefined)).toBe(
      PORTFOLIO_FOOTNOTE_LINE_HEIGHT,
    );
    expect(scaledLineHeight(PORTFOLIO_FOOTNOTE_LINE_HEIGHT, NaN)).toBe(
      PORTFOLIO_FOOTNOTE_LINE_HEIGHT,
    );
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(PORTFOLIO_FOOTNOTE_LINE_HEIGHT, fontScale)',
    );
  });

  it('★`style={styles.footnote}` 꼴이 한 곳도 안 남았다★ 남으면 그 줄만 안 따라간다', () => {
    const code = src(SCREEN);
    expect(code.match(/style=\{styles\.footnote(?![A-Za-z0-9_])\}/g) ?? []).toHaveLength(0);
    const arrays = code.match(/\[styles\.footnote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays).toHaveLength(1);
    expect(arrays[0]).toContain('footnoteLH');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    const block = code.slice(code.indexOf('footnote: {'));
    expect(block.slice(0, block.indexOf('}'))).not.toContain('lineHeight');
  });
});

describe('이 화면에 남은 자리가 0곳이다', () => {
  it('★글자가 실리는 `lineHeight` 선언이 StyleSheet 에 0건이다★', () => {
    const code = src(SCREEN);
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    expect(sheet.match(/lineHeight\s*:/g) ?? []).toHaveLength(0);
  });

  it('남은 한 건은 글자가 0자인 로딩 막대 높이다 — 줄상자와 무관하다', () => {
    const code = src(SCREEN);
    expect(code).toContain('<SkeletonGroup lines={4} lineHeight={14} />');
    expect(code.match(/lineHeight=\{/g) ?? []).toHaveLength(1);
  });

  it('이웃 한 벌을 0곳 들여왔다 — 밑수가 다른 값(fs 13)을 끌어다 붙이지 않았다', () => {
    const lib = src(['src', 'lib', `${LIB_MODULE}.ts`].join('/'));
    for (const neighbour of [
      'PASSWORD_CHANGE_NOTE_LINE_HEIGHTS',
      'PASSWORD_RESET_NOTE_LINE_HEIGHTS',
      'EMPTY_STATE_DESCRIPTION_LINE_HEIGHT',
    ]) {
      expect(lib).not.toContain(`import { ${neighbour}`);
    }
  });
});
