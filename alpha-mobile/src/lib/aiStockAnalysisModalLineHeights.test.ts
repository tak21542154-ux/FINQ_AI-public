import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS } from './aiStockAnalysisModalLineHeights';
import { FontSize } from '../../constants/colors';

/**
 * ★「AI 종목분석」 모달의 **네** 문장이 큰글씨에서 잘려 있었다★
 *
 * `scripts/check_mobile_literal_lineheight.py` 가 2026-10-23 BASELINE(기존 채무)로
 * 등록해 둔 넷 — `commentText`·`sectionNote`·`sectionRowsNote`·`disclaimer` — 를
 * 글리프 잉크 하네스(`_measure_moblh4.cjs`, 오프스크린 Chromium `TextMetrics`)로
 * 재서 실제로 새는 것(200%, `disclaimer` 는 145% 부터)을 확인하고 닫은 회차다.
 * 이 시험은 ⑴ 네 칸의 밑수가 측정값과 같은지 ⑵ 고친 뒤 한글 자연 줄상자(1.3)를
 * 지키는지 ⑶ 배율 1 이하는 한 픽셀도 안 바뀌는지 ⑷ 화면이 그 계산을 실제로
 * 부르는지(배선이 빠지면 고객 화면은 안 바뀐다) ⑸ StyleSheet 에 literal
 * `lineHeight` 가 0건으로 되돌아갔는지를 못 박는다.
 */

const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45, 1.6, 2] as const;

const SCREEN = ['src', 'ui', 'AIStockAnalysisModal.tsx'].join('/');
const LIB_MODULE = 'aiStockAnalysisModalLineHeights';

const WIRE: Record<string, string> = {
  commentText: 'commentTextLH',
  sectionNote: 'sectionNoteLH',
  sectionRowsNote: 'sectionRowsNoteLH',
  disclaimer: 'disclaimerLH',
};
const FONT: Record<string, number> = {
  commentText: FontSize.sm,
  sectionNote: FontSize.xxs,
  sectionRowsNote: FontSize.xxs,
  disclaimer: FontSize.xxs,
};
const SLOTS = ['commentText', 'sectionNote', 'sectionRowsNote', 'disclaimer'] as const;
const BASE = AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS as Record<string, number>;

function src(rel: string): string {
  const p = resolve(__dirname, '..', '..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('네 칸의 값·밑수가 실측과 같다', () => {
  it('값은 소스 그대로다(22/18/18/16) — 베낀 수가 아니라 원래 있던 수다', () => {
    expect(BASE.commentText).toBe(22);
    expect(BASE.sectionNote).toBe(18);
    expect(BASE.sectionRowsNote).toBe(18);
    expect(BASE.disclaimer).toBe(16);
  });

  it('`disclaimer` 는 밑수가 네 칸 중 가장 낮다(1.6) — 가장 먼저 깨질 칸이다', () => {
    expect(BASE.disclaimer / FONT.disclaimer).toBeCloseTo(1.6, 4);
    expect(BASE.commentText / FONT.commentText).toBeCloseTo(1.8333, 4);
    expect(BASE.sectionNote / FONT.sectionNote).toBeCloseTo(1.8, 4);
    expect(BASE.sectionRowsNote / FONT.sectionRowsNote).toBeCloseTo(1.8, 4);
  });
});

/**
 * ★단순 밑수(lh/fs) 비교가 아니라 실제 글리프 잉크로 잰 증거를 그대로 읽는다★
 * `_measure_moblh4.cjs`(오프스크린 Chromium `TextMetrics`, 현대 한글 음절
 * 11,172자 전체 스캔 + 실제 렌더 문장 대조)가 쓴 `_moblh4_measured.json` —
 * 밑수(lh/fs) 비 1.3 같은 어림 잣대는 한글 글꼴의 실제 ascent/descent 와
 * 안 맞을 수 있어(이 파일이 직접 겪었다) 재지어내지 않고 그 결과물을 읽는다.
 */
describe('실제 글리프 잉크 증거 — old 는 샌다, fix(scaledLineHeight)는 안 샌다', () => {
  type Row = { variant: 'old' | 'fix'; case: string; scale: number; cut: number };
  const measured = JSON.parse(
    readFileSync(resolve(__dirname, '..', '..', '_moblh4_measured.json'), 'utf8'),
  ) as { rows: Row[] };

  it('측정값이 이 파일의 네 칸·여섯 배율을 전부 덮는다(24행 × 2벌)', () => {
    expect(measured.rows.length).toBe(48);
    for (const slot of SLOTS) {
      expect(measured.rows.some((r) => r.case === slot)).toBe(true);
    }
  });

  it('`old`(지금 소스와 같은 꼴)는 실제로 샌 행이 있다 — 지어낸 결함이 아니다', () => {
    const oldBad = measured.rows.filter((r) => r.variant === 'old' && r.cut > 0);
    expect(oldBad.length).toBeGreaterThan(0);
  });

  it('`fix`(scaledLineHeight 를 끼운 꼴 — 이 조각이 적용한 것과 같다)는 0행이다', () => {
    const fixBad = measured.rows.filter((r) => r.variant === 'fix' && r.cut > 0);
    expect(fixBad.length).toBe(0);
  });

  it('`disclaimer` 는 `old` 에서 145% 부터 이미 샌다 — 네 칸 중 가장 먼저다', () => {
    const row = (scale: number) =>
      measured.rows.find((r) => r.variant === 'old' && r.case === 'disclaimer' && r.scale === scale);
    expect(row(130)!.cut).toBe(0);
    expect(row(145)!.cut).toBeGreaterThan(0);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    for (const scale of SCALES) {
      it(`${slot} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(BASE[slot], scale) / (FONT[slot] * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      });
    }

    it(`${slot} — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다(§178)`, () => {
      expect(scaledLineHeight(BASE[slot], 1)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], 0.85)).toBe(BASE[slot]);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다`, () => {
      expect(scaledLineHeight(BASE[slot], undefined)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], NaN)).toBe(BASE[slot]);
    });
  }
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain(LIB_MODULE);
  });

  it('네 칸의 계산이 각각 한 곳에 있다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    }
  });

  it('네 칸 모두 `[styles.X, XLH]` 배열로 배선을 탄다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).not.toContain(`style={styles.${slot}}>`);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBeGreaterThanOrEqual(1);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    }
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 이 화면의 literal 줄 높이가 0곳이다', () => {
    const code = src(SCREEN);
    expect((code.match(/lineHeight:\s*\d/g) ?? []).length).toBe(0);
  });
});

describe('컴플라이언스 정본이 그대로다 — 글귀는 한 글자도 안 바꿨다', () => {
  it('면책 문구에 「자동매매」·「수익을 보장」이 0건이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('매수추천·투자자문이 아닙니다');
    expect(code).not.toContain('자동매매');
    expect(code).not.toContain('수익을 보장');
  });
});
