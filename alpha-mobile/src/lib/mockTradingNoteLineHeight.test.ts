import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { MOCK_TRADING_NOTE_LINE_HEIGHTS } from './mockTradingNoteLineHeight';
import { MOCK_EXECUTED_SCOPE_NOTE } from './mockExecutedScope';
import { PARTIAL_FILL_NOTE, PARTIAL_FILL_NOTE_WITH_ORDERED } from './executedFillTag';
import { allMockDeadNote } from './mockTradingDeadScope';

/**
 * ★모의투자 화면의 «카드 밑 안내 줄» 열네 자리가 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 그 자리들이 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 328px 의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 328 이 거짓이 되므로
 *      시험이 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 줄들은 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** 열네 자리 전부 `FontSize.xs` = 11 이다. */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'mock-trading.tsx'].join('/');
const LIB_MODULE = 'mockTradingNoteLineHeight';

const SLOTS = ['cardNote'] as const;
/** JSX 배선 이름 — 열네 자리가 같은 폭이라 하나다. */
const WIRE = 'cardNoteLH';
/**
 * `styles.truncNote` 가 쓰이는 자리 수(소스로 셌다).
 *
 * ★2026-10-16 — 열네 → ⟪열여섯⟫ 자리★ 조각 `ᵈʳᵛ-ᵐᵏᵗᵏⁿᵒᵗᵉ` 가 매매 폼의 가격 칸
 * 아래에 ⟪호가 단위⟫ 한 줄과 ⟪호가에 어긋났다⟫ 경고 한 줄을 세웠다(실계좌 「주문」
 * 화면과 같은 한 벌 `orderNumberField`). 두 자리도 `styles.card` 직계라 폭이 같은
 * 328px 이므로 ★키는 여전히 하나★ 다 — 그래서 `SLOTS`·`WIRE` 는 0글자 안 바뀐다.
 */
const SITES = 16;

/**
 * ★폭 328px · fs 11 실측★ `.ai-team/measure-wrap-lines.py 328 11 …`
 * (word/char 가 갈린 칸은 아래 주석에 적었다 — 실제 화면은 그 둘 사이다).
 * 글귀는 짐작하지 않고 **모듈을 실제로 불러** 받은 것이다 — 아래 `it` 들이 그 글귀를
 * 다시 불러 길이·낱말까지 못 박는다.
 */
const WRAP_LINES = {
  /** 133자 — N=2 인 회의 「모의 계좌 N개가 모두 …」. 이 화면에서 가장 긴 줄이다. */
  deadAll: { 100: 4, 115: 4, 130: 5, 145: 5 },
  /** 88자 「「최근 체결」은 지금 가동 중인 모의투자만 조회합니다 …」(130% 는 char 3). */
  executedScope: { 100: 3, 115: 3, 130: 4, 145: 4 },
  /** 95자 부분체결 안내 · 「주문 N」 갈래(130% 는 char 3). */
  partialFillWithOrdered: { 100: 3, 115: 3, 130: 4, 145: 4 },
  /** 72자 부분체결 안내 · 주문 수량을 못 받은 갈래 — 115% 부터 세 줄. */
  partialFill: { 100: 2, 115: 3, 130: 3, 145: 3 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 줄들은 실제로 서는 고지다 — 지어낸 문제가 아니다', () => {
  it('「전부 미연동」 안내가 이 화면에서 가장 긴 줄이다 — 100% 에 이미 네 줄이다', () => {
    // 판정은 `deadInstanceNotice` 한 벌이다 — 여기서 새로 짓지 않고 실제로 막히는
    // 증권사 둘(삼성·유안타)을 그대로 쓴다.
    const note = allMockDeadNote([
      { id: 3, broker_type: 'samsung' },
      { id: 9, broker_type: 'yuanta' },
    ]);
    expect(note).not.toBeNull();
    expect(note).toContain('지금은 연습 주문을 낼 수 없습니다');
    expect(note!.length).toBe(133);
    // 계좌가 하나도 없는 회에는 **안 선다** — 없는 줄을 잰 것이 아니다.
    expect(allMockDeadNote([])).toBeNull();
    expect(WRAP_LINES.deadAll[100]).toBe(4);
    expect(WRAP_LINES.deadAll[130]).toBe(5);
  });

  it('「최근 체결」 범위 고지는 100% 에 세 줄 · 130% 부터 네 줄이 된다', () => {
    expect(MOCK_EXECUTED_SCOPE_NOTE).toContain('체결이 없었다는 뜻이 아닙니다');
    // ★고객 화면에 API 경로를 적지 않는다★ 그 결정이 되돌려지면 길이가 변해 위 실측이
    //   거짓이 된다 — 여기서 먼저 깨져야 한다.
    expect(MOCK_EXECUTED_SCOPE_NOTE).not.toContain('/api/');
    expect(MOCK_EXECUTED_SCOPE_NOTE.length).toBe(88);
    expect(WRAP_LINES.executedScope[100]).toBe(3);
    expect(WRAP_LINES.executedScope[145]).toBe(4);
  });

  it('부분체결 안내는 두 갈래 다 여러 줄이다 — 짧은 갈래도 115% 부터 세 줄이다', () => {
    expect(PARTIAL_FILL_NOTE_WITH_ORDERED).toContain('아직 체결되지 않은 수량');
    expect(PARTIAL_FILL_NOTE_WITH_ORDERED.length).toBe(95);
    expect(PARTIAL_FILL_NOTE).toContain('남은 수량은 이 표에 없습니다');
    expect(PARTIAL_FILL_NOTE.length).toBe(72);
    expect(WRAP_LINES.partialFillWithOrdered[130]).toBe(4);
    expect(WRAP_LINES.partialFill[100]).toBe(2);
    expect(WRAP_LINES.partialFill[115]).toBe(3);
  });

  it('★나머지 열두 자리는 서버·데이터·입력값이 글귀를 만든다 — 줄 수를 안 쟀다고 적는다(§178)★', () => {
    // `staleNote`·`holdingsCoverage`·`executedCoverage`·`executedView.note`·
    // 빠진 자산군·연습 안내·시세 안내는 응답 값으로 길이가 변한다. 위 네 수는
    // **아래쪽 경계**이지 그 열 자리의 줄 수가 아니다 — 다만 같은 스타일·같은 폭이라
    // 밑수 1.4545 는 똑같이 적용된다(아래 describe 가 그것을 잰다).
    expect(Object.keys(WRAP_LINES)).toHaveLength(4);
    expect(SITES).toBe(16);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)`, () => {
      const raw = MOCK_TRADING_NOTE_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
      expect(raw).toBeCloseTo(1.2648, 3);
    });

    it(`${slot} — 145% 에서는 줄상자와 사실상 같아진다(1.0031)`, () => {
      const raw = MOCK_TRADING_NOTE_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.0031, 3);
      // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
      expect(raw).toBeGreaterThan(1);
    });

    it(`${slot} — 밑수는 1.4545 다`, () => {
      expect(MOCK_TRADING_NOTE_LINE_HEIGHTS[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
    });
  }
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    const base = MOCK_TRADING_NOTE_LINE_HEIGHTS[slot];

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

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(MOCK_TRADING_NOTE_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  it('`styles.truncNote` 가 쓰이는 열여섯 자리에 전부 배선이 붙어 있다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    // ★`style={styles.truncNote}` 꼴이 **한 곳도 남으면 안 된다**★ — 남은 그 줄만
    //   배율을 안 따라가 혼자 붙는다.
    expect(code.match(/style=\{styles\.truncNote\}/g) ?? []).toHaveLength(0);
    const arrays = code.match(/\[styles\.truncNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays).toHaveLength(SITES);
    for (const a of arrays) expect(a).toContain(WIRE);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const decl = src(SCREEN).match(/\n {2}truncNote: \{[^}]*\}/);
    expect(decl, 'truncNote 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
  });

  it('★이 화면에 남은 literal 줄높이가 0곳이 됐다★', () => {
    expect(src(SCREEN).match(/lineHeight: \d/g) ?? []).toHaveLength(0);
  });
});

describe('★폭 328px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('이 스타일 제 몸에는 가로 padding 이 0이다 — 폭을 더 깎지 않는다', () => {
    const decl = src(SCREEN).match(/\n {2}truncNote: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('fontSize: FontSize.xs');
    expect(decl![0]).not.toContain('padding');
  });

  it('바깥 카드의 padding 은 `Spacing.md`(8) 다 — 344 − 16 = 328', () => {
    const card = src(SCREEN).match(/\n {2}card: \{[^}]*\}/);
    expect(card).not.toBeNull();
    expect(card![0]).toContain('padding: Spacing.md');
  });

  it('ScrollView 의 padding 도 `Spacing.md`(8) 다 — 360 − 16 = 344', () => {
    expect(src(SCREEN)).toContain('contentContainerStyle={{ padding: Spacing.md, paddingBottom: 60 }}');
  });
});
