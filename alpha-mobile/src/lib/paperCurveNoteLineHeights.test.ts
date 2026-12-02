import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import {
  PAPER_CURVE_AXIS_LINE_HEIGHTS, PAPER_CURVE_EMPTY_LINE_HEIGHTS,
} from './paperCurveNoteLineHeights';

/**
 * ★모의투자 「자산 추이」 곡선의 안내 줄 셋이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 셋이 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가 낮아도
 *      고칠 결함이 0건이다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **130% 에서** 한글 줄상자(1.3) 아래였는가 ·
 *      ★115% 는 아직 지켰는가★ — 안 깨지는 배율을 깨졌다고 적지 않기 위해 같이 잰다(§178).
 *   ⑶ 고친 뒤 130%·145% 에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **컴포넌트가 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 320·296 이 거짓이 되므로
 *      시험이 먼저 깨져야 한다. 이 컴포넌트를 부르는 자리는 **한 곳뿐**이다.
 *   ⑹ ★두 벌을 합치지 않았는가★ 320 과 296 은 **셈이 다르다** — `box.paddingHorizontal`
 *      이 바뀌면 296 쪽만 움직인다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★깨지는 배율은 130% 부터다★ 115% 는 셋 다 아직 1.3 을 지킨다 — 따로 잰다. */
const SCALES = [1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;
/** 셋의 글자 크기 — 전부 `FontSize.xxs` 10 이다. */
const FONT_SIZE = 10;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const CURVE = ['src', 'ui', 'PaperPerformanceCurve.tsx'].join('/');
const SCREEN = ['app', 'paper-performance.tsx'].join('/');
const LIB_MODULE = 'paperCurveNoteLineHeights';

/** ⑴ 곡선을 그린 회 — 폭 320px. */
const AXIS_SLOTS = ['axisNote', 'partialNote'] as const;
/** ⑵ 곡선을 못 그린 회 — 폭 296px. */
const EMPTY_SLOTS = ['emptySub'] as const;

const WIRE: Record<string, string> = {
  axisNote: 'axisNoteLH',
  partialNote: 'partialNoteLH',
  emptySub: 'emptySubLH',
};

/** 같은 스타일을 쓰는 JSX 자리의 수 — `emptySub` 만 셋이다. */
const USES: Record<string, number> = { axisNote: 1, partialNote: 1, emptySub: 3 };

const BASE = {
  ...PAPER_CURVE_AXIS_LINE_HEIGHTS,
  ...PAPER_CURVE_EMPTY_LINE_HEIGHTS,
} as Record<string, number>;

/**
 * ★폭 320px 실측★ `.ai-team/measure-wrap-lines.py 320 10 …`(word·char 가 같았다).
 * 360 − ScrollView `padding: Spacing.lg`(12)×2 − `card` `padding: Spacing.md`(8)×2 = 320.
 */
const WRAP_320 = {
  /** 44자 「가로축은 실제 조회 시각입니다. 점 사이가 멀면 …」 */
  axisNote: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 44자 「노란 빈 점 3개 — … 낙폭으로 읽지 마세요.」(N 한 자리) */
  partialNoteOneDigit: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 45자 같은 문장의 N 두 자리 — ★N 이 커져도 줄 수는 안 늘었다★ */
  partialNoteTwoDigit: { 100: 1, 115: 2, 130: 2, 145: 2 },
} as const;

/**
 * ★폭 296px 실측★ `.ai-team/measure-wrap-lines.py 296 10 …`(word·char 가 같았다).
 * 320 − `box` `paddingHorizontal: Spacing.lg`(12)×2 = 296.
 */
const WRAP_296 = {
  /** 37자 「계좌를 조회할 때마다 시점이 쌓입니다. …」(기록 0회) */
  emptySubNoPoints: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 40자 「추이를 그리려면 시간이 더 필요합니다. …」(조회 1회) */
  emptySubOnePoint: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /**
   * 34자 「9/29 14:32 · 1,024만원 · 일부 종목 평가 누락」 — 네 배율 다 **1줄**.
   * ★시각·금액이 계좌에서 오는 값이라 길이가 회마다 다르다(§178)★ 달러 계좌의
   * `moneyText` 가 더 길어지는 회는 **재지 않았다** — 그 회는 고칠 자리가 오히려 는다.
   */
  emptySubOnePointData: { 100: 1, 115: 1, 130: 1, 145: 1 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('셋은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('`axisNote` 는 115% 부터 두 줄이 된다 — 320px 에서 잰 수다', () => {
    expect(WRAP_320.axisNote[100]).toBe(1);
    expect(WRAP_320.axisNote[115]).toBe(2);
    expect(WRAP_320.axisNote[130]).toBe(2);
    expect(WRAP_320.axisNote[145]).toBe(2);
  });

  it('`partialNote` 는 N 이 한 자리든 두 자리든 115% 부터 두 줄이다', () => {
    for (const w of [WRAP_320.partialNoteOneDigit, WRAP_320.partialNoteTwoDigit]) {
      expect(w[100]).toBe(1);
      expect(w[115]).toBe(2);
      expect(w[145]).toBe(2);
    }
  });

  it('`emptySub` 의 정본 문장 둘은 115% 부터 두 줄이다 — 296px 에서 잰 수다', () => {
    for (const w of [WRAP_296.emptySubNoPoints, WRAP_296.emptySubOnePoint]) {
      expect(w[100]).toBe(1);
      expect(w[115]).toBe(2);
      expect(w[130]).toBe(2);
      expect(w[145]).toBe(2);
    }
  });

  it('★줄 높이가 깨지는 130%·145% 에서는 넷 다 두 줄이다 — 고칠 것이 0건인 회가 아니다★', () => {
    for (const w of [
      WRAP_320.axisNote, WRAP_320.partialNoteOneDigit, WRAP_320.partialNoteTwoDigit,
      WRAP_296.emptySubNoPoints, WRAP_296.emptySubOnePoint,
    ]) {
      expect(w[130]).toBeGreaterThan(1);
      expect(w[145]).toBeGreaterThan(1);
    }
  });

  it('데이터 줄은 네 배율 다 한 줄이다 — 그래도 같은 줄 높이를 쓴다(§178)', () => {
    // 같은 스타일이라 갈라 놓으면 한 상자 안에 두 줄 높이가 섞인다.
    for (const n of Object.values(WRAP_296.emptySubOnePointData)) expect(n).toBe(1);
  });

  it('이 컴포넌트에 `numberOfLines` 는 0건이다 — 넷 다 안 잘리고 아래로 늘어난다', () => {
    expect(src(CURVE)).not.toContain('numberOfLines');
  });
});

describe('고치기 전 줄 높이는 ★130% 에서★ 한글 줄상자보다 좁았다', () => {
  it('115% 는 셋 다 아직 1.3 을 지켰다 — 안 깨진 배율을 깨졌다고 적지 않는다(§178)', () => {
    for (const slot of [...AXIS_SLOTS, ...EMPTY_SLOTS]) {
      expect(BASE[slot] / (FONT_SIZE * SCALE_115)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    expect(BASE.axisNote / (FONT_SIZE * SCALE_115)).toBeCloseTo(1.3043, 3);
    expect(BASE.emptySub / (FONT_SIZE * SCALE_115)).toBeCloseTo(1.3913, 3);
  });

  for (const slot of [...AXIS_SLOTS, ...EMPTY_SLOTS]) {
    it(`${slot} — 적어 둔 값 그대로면 130% 환산비가 1.3 아래로 떨어진다`, () => {
      expect(BASE[slot] / (FONT_SIZE * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    });

    it(`${slot} — 145% 에서도 1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)`, () => {
      expect(BASE[slot] / (FONT_SIZE * SCALE_145)).toBeGreaterThan(1);
    });
  }

  it('★띠가 둘이다★ 축 두 줄은 밑수 1.5000 · 빈 곡선 사유는 1.6000 이다', () => {
    for (const slot of AXIS_SLOTS) expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.5, 4);
    expect(BASE.emptySub / FONT_SIZE).toBeCloseTo(1.6, 4);
    expect(BASE.axisNote / (FONT_SIZE * SCALE_130)).toBeCloseTo(1.1538, 3);
    expect(BASE.emptySub / (FONT_SIZE * SCALE_130)).toBeCloseTo(1.2308, 3);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of [...AXIS_SLOTS, ...EMPTY_SLOTS]) {
    const base = BASE[slot];

    for (const scale of SCALES) {
      it(`${slot} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(base, scale) / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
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
  }
});

describe('그 계산을 컴포넌트가 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('컴포넌트가 배율을 시스템에서 읽고 두 벌을 다 들여온다', () => {
    const code = src(CURVE);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain('PAPER_CURVE_AXIS_LINE_HEIGHTS');
    expect(code).toContain('PAPER_CURVE_EMPTY_LINE_HEIGHTS');
    // ★함수 컴포넌트가 하나다★ 세 자리가 같은 `fontScale` 을 쓴다.
    expect((code.match(/const \{ fontScale \} = useWindowDimensions\(\);/g) ?? []).length).toBe(1);
  });

  for (const slot of AXIS_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(CURVE)).toContain(
        `lineHeight: scaledLineHeight(PAPER_CURVE_AXIS_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of EMPTY_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(CURVE)).toContain(
        `lineHeight: scaledLineHeight(PAPER_CURVE_EMPTY_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of [...AXIS_SLOTS, ...EMPTY_SLOTS]) {
    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(CURVE);
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      expect(uses).toBe(USES[slot]);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    });
  }

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(CURVE);
    for (const slot of [...AXIS_SLOTS, ...EMPTY_SLOTS]) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('★이 컴포넌트에 남은 `lineHeight` 가 0건이다★ 새 자리가 생기면 여기가 먼저 깨진다', () => {
    const code = src(CURVE);
    expect((code.match(/^ {2}\w+: \{[^}]*lineHeight/gm) ?? []).length).toBe(0);
  });

  it('`styles.empty` 와 SVG 눈금은 0줄 건드리지 않았다 — 원래 `lineHeight` 가 없다', () => {
    const code = src(CURVE);
    const decl = code.match(/\n {2}empty: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    expect(code).toContain('fontSize={9}');
  });
});

describe('★폭 320·296 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('이 컴포넌트를 부르는 자리는 한 곳뿐이다 — 그래서 조상이 하나다', () => {
    const screen = src(SCREEN);
    expect((screen.match(/<PaperPerformanceCurve/g) ?? []).length).toBe(1);
    expect(screen).toContain('width={chartW}');
  });

  it('그 화면의 바깥 폭은 `padding: Spacing.lg`(12) 다 — 360 − 24 = 336', () => {
    expect(src(SCREEN)).toContain(
      'contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 48 }}',
    );
  });

  it('`card` 의 `padding: Spacing.md`(8) 가 320 을 만든다 — 테두리는 0 이다', () => {
    const decl = src(SCREEN).match(/\n {2}card: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: Spacing.md');
    expect(decl![0]).not.toContain('borderWidth');
  });

  it('화면이 넘기는 `chartW` 가 같은 셈이다 — 360 − 12×2 − 8×2 = 320', () => {
    expect(src(SCREEN)).toContain(
      'const chartW = Math.max(width - Spacing.lg * 2 - Spacing.md * 2, 240);',
    );
  });

  it('★곡선을 그린 회의 뿌리에는 `style` 이 없다 — 320 이 그대로 내려온다★', () => {
    // `<View>` 뒤에 바로 `<Svg width={width}` 가 오는 갈래다. 여백이 붙으면 320 이 거짓이 된다.
    const code = src(CURVE);
    expect(code).toMatch(/return \(\r?\n {4}<View>\r?\n {6}<Svg width=\{width\} height=\{height\}>/);
  });

  it('★못 그린 회는 320 이 아니라 296 이다 — `box.paddingHorizontal`(12)★', () => {
    const decl = src(CURVE).match(/\n {2}box: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: Spacing.lg');
    // 그 상자는 폭을 prop 으로 못 박는다 — 320 이 들어온다.
    expect(src(CURVE)).toContain('style={[styles.box, { width, minHeight: height }]}');
  });

  it('★두 벌을 합치지 않았다 — 셈이 다르다★', () => {
    // `box.paddingHorizontal` 이 바뀌면 296 쪽만 움직인다. 합치면 한쪽 실측이 거짓이 된다.
    expect(Object.keys(PAPER_CURVE_AXIS_LINE_HEIGHTS).sort()).toEqual(['axisNote', 'partialNote']);
    expect(Object.keys(PAPER_CURVE_EMPTY_LINE_HEIGHTS)).toEqual(['emptySub']);
  });

  it('`Spacing.lg` 12 · `Spacing.md` 8 · `FontSize.xxs` 10 이다 — 바뀌면 320·296 이 다 거짓이 된다', () => {
    const colors = src(['constants', 'colors.ts'].join('/'));
    expect(colors).toMatch(/lg:\s+12,/);
    expect(colors).toMatch(/md:\s+8,/);
    expect(colors).toMatch(/xxs:\s+10,/);
  });
});
