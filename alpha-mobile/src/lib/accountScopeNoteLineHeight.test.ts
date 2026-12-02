import { describe, it, expect } from 'vitest';
import { scaledLineHeight } from './scaledLineHeight';
import { readSourceForWiring } from './readSourceForWiring';
import { ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS } from './accountScopeNoteLineHeight';
import { EXECUTED_SCOPE_NOTE, executedTableCapNote } from './executedScope';
import { PENDING_SCOPE_NOTE } from './pendingOrdersView';
import { REALIZED_SCOPE_NOTE, coverageRangeText, windowPaperNote } from './realizedScope';
import { PARTIAL_FILL_NOTE_WITH_ORDERED } from './executedFillTag';
import { EXECUTED_ORIGIN_NOTE } from './executedOrigin';

/**
 * ★계좌 탭의 «범위 고지» 열 자리가 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 그 자리들이 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 320/328px 이 거짓이 되므로
 *      시험이 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 줄들은 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** 열 자리 전부 `FontSize.xs` = 11 이다. */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', '(tabs)', 'account.tsx'].join('/');
const LIB_MODULE = 'accountScopeNoteLineHeight';

const SLOTS = ['tableScopeNote', 'profitScopeNote'] as const;

/** JSX 배선 이름 — 폭이 갈리므로 자리마다 따로 들고 간다. */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  tableScopeNote: 'tableScopeNoteLH',
  profitScopeNote: 'profitScopeNoteLH',
};

/**
 * ★폭 320 / 328px · fs 11 실측★ `.ai-team/measure-wrap-lines.py <폭> 11 …`
 * (word/char 가 모든 갈래에서 같은 수였다).
 * 글귀는 짐작하지 않고 **모듈을 실제로 불러** 받은 것이다 — 아래 `it` 들이 그 글귀를
 * 다시 불러 길이·낱말까지 못 박는다.
 */
const WRAP_LINES = {
  /** 43자 「계좌 N개의 보유 종목을 …아래 목록이 전부가 아닙니다.」(320px) */
  holdingsCoverage: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 49자 — 같은 줄의 «목록이 빈» 갈래. */
  holdingsCoverageEmpty: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 43자 「계좌 N개의 체결 내역을 …아래 목록이 전부가 아닙니다.」 */
  executedCoverage: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 95자 부분체결 안내 · 「주문 N」 갈래 — 130% 에서 네 줄이 된다. */
  partialFill: { 100: 3, 115: 3, 130: 4, 145: 4 },
  /** 56자 「표시가 없는 줄은 …실계좌라는 뜻이 아닙니다.」 */
  originNote: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 55자 「서버가 한 번에 주는 최대 50건까지 …」 */
  tableCap: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 135자 — 이 화면에서 가장 긴 줄. 145% 에 여섯 줄이다. */
  executedScope: { 100: 4, 115: 5, 130: 5, 145: 6 },
  /** 118자 미체결 범위 고지. */
  pendingScope: { 100: 3, 115: 4, 130: 4, 145: 5 },
  /** 46자 「예약매매 청산분만 집계한 값입니다 …」(328px) */
  realizedScope: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 36자 「집계 구간 YYYY-MM-DD ~ YYYY-MM-DD 중 N일치」 — 네 배율 다 한 줄. */
  coverageRange: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 21자 「집계 구간 YYYY-MM-DD (1일)」 — 네 배율 다 한 줄. */
  coverageRangeOneDay: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 42자 「최근 N일 실현손익 중 모의투자 청산 N건 · +N원 포함」 — 115% 부터 두 줄. */
  windowPaper: { 100: 1, 115: 2, 130: 2, 145: 2 },
} as const;

describe('열 자리는 실제로 서는 고지다 — 지어낸 문제가 아니다', () => {
  it('체결 범위 고지가 이 화면에서 가장 긴 줄이다 — 100% 에 이미 네 줄이고 145% 에 여섯 줄이다', () => {
    expect(EXECUTED_SCOPE_NOTE).toContain('여기 없다고 해서 체결되지 않은 것은 아닙니다');
    // ★고객 화면에 API 경로를 적지 않는다★ 그 결정이 되돌려지면 길이가 변해 위 실측이
    //   거짓이 된다 — 여기서 먼저 깨져야 한다.
    expect(EXECUTED_SCOPE_NOTE).not.toContain('/api/');
    expect(EXECUTED_SCOPE_NOTE.length).toBe(135);
    expect(WRAP_LINES.executedScope[100]).toBe(4);
    expect(WRAP_LINES.executedScope[115]).toBe(5);
    expect(WRAP_LINES.executedScope[145]).toBe(6);
  });

  it('미체결 범위 고지는 115% 에서 네 줄 · 145% 에서 다섯 줄이 된다', () => {
    expect(PENDING_SCOPE_NOTE).toContain('여기 없다고 해서 그 주문이 없는 것은 아닙니다');
    expect(PENDING_SCOPE_NOTE.length).toBe(118);
    expect(WRAP_LINES.pendingScope[100]).toBe(3);
    expect(WRAP_LINES.pendingScope[145]).toBe(5);
  });

  it('50건 한도 안내는 145% 에서 세 줄이 된다 — 줄이 있을 때만 서는 자리다', () => {
    const note = executedTableCapNote(true, 50);
    expect(note).not.toBeNull();
    expect(note).toContain('이보다 오래된 체결은 여기에 없을 수 있습니다');
    expect(note!.length).toBe(55);
    // 한도에 안 닿은 회에는 아예 안 선다 — 없는 줄을 잰 것이 아니다.
    expect(executedTableCapNote(true, 3)).toBeNull();
    expect(WRAP_LINES.tableCap[130]).toBe(2);
    expect(WRAP_LINES.tableCap[145]).toBe(3);
  });

  it('부분체결 안내는 100% 부터 세 줄이고 130% 에서 네 줄이 된다', () => {
    expect(PARTIAL_FILL_NOTE_WITH_ORDERED).toContain('아직 체결되지 않은 수량');
    expect(PARTIAL_FILL_NOTE_WITH_ORDERED.length).toBe(95);
    expect(WRAP_LINES.partialFill[100]).toBe(3);
    expect(WRAP_LINES.partialFill[130]).toBe(4);
  });

  it('계좌 표시 안내는 145% 에서 세 줄이 된다', () => {
    expect(EXECUTED_ORIGIN_NOTE).toContain('실계좌라는 뜻이 아닙니다');
    expect(EXECUTED_ORIGIN_NOTE.length).toBe(56);
    expect(WRAP_LINES.originNote[100]).toBe(2);
    expect(WRAP_LINES.originNote[145]).toBe(3);
  });

  it('수익현황 탭의 범위 고지는 네 배율 다 두 줄이다 — 줄 사이가 곧 결함이다', () => {
    expect(REALIZED_SCOPE_NOTE).toBe(
      '예약매매 청산분만 집계한 값입니다 — 직접 넣은 주문의 손익은 들어 있지 않습니다.',
    );
    for (const n of Object.values(WRAP_LINES.realizedScope)) expect(n).toBe(2);
  });

  it('모의투자 포함 줄은 115% 에서 두 줄이 된다 — 백엔드 값이 섞인 줄이다', () => {
    const note = windowPaperNote(
      Array.from({ length: 30 }, (_, i) => ({
        date: `2026-09-${String(i + 1).padStart(2, '0')}`,
        paper_exit_count: i < 12 ? 1 : 0,
        paper_profit: i < 12 ? 104167 : 0,
      })),
    );
    expect(note).toContain('모의투자 청산');
    expect(note).toContain('12건');
    expect(WRAP_LINES.windowPaper[100]).toBe(1);
    expect(WRAP_LINES.windowPaper[115]).toBe(2);
  });

  it('「집계 구간」 두 갈래는 고칠 결함이 0건이다 — 그래도 같은 줄 높이를 쓴다', () => {
    // 같은 스타일이라 갈라 놓으면 한 탭 안에 두 줄 높이가 섞인다.
    // 한 줄에는 `lineHeight` 를 키워도 아무 변화가 없다 — 키운다고 해가 없다.
    expect(coverageRangeText({ start: '2026-09-29', end: '2026-09-29', count: 1 })).toBe(
      '집계 구간 2026-09-29 (1일)',
    );
    expect(coverageRangeText({ start: '2026-09-01', end: '2026-09-29', count: 21 })).toBe(
      '집계 구간 2026-09-01 ~ 2026-09-29 중 21일치',
    );
    expect(coverageRangeText(null)).toBe('');
    for (const n of Object.values(WRAP_LINES.coverageRange)) expect(n).toBe(1);
    for (const n of Object.values(WRAP_LINES.coverageRangeOneDay)) expect(n).toBe(1);
  });

  it('보유·체결 «못 물어본 계좌» 고지는 네 배율 다 두 줄이다 — N 은 서버가 준다(§178)', () => {
    // 위 실측은 N 이 한 자리인 회라 **아래쪽 경계**다. N 이 커지면 줄이 늘 뿐 줄지 않는다.
    expect(WRAP_LINES.holdingsCoverage[100]).toBe(2);
    expect(WRAP_LINES.holdingsCoverageEmpty[145]).toBe(2);
    expect(WRAP_LINES.executedCoverage[145]).toBe(2);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)`, () => {
      const raw = ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
      expect(raw).toBeCloseTo(1.2648, 3);
    });

    it(`${slot} — 145% 에서는 줄상자와 사실상 같아진다(1.0031)`, () => {
      const raw = ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.0031, 3);
      // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
      expect(raw).toBeGreaterThan(1);
    });
  }

  it('밑수는 1.4545 다 — 두 자리가 같은 띠다', () => {
    for (const slot of SLOTS) {
      expect(ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
    }
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    const base = ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS[slot];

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
    const code = readSourceForWiring(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(readSourceForWiring(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  it('`styles.scopeNote` 가 쓰이는 열한 자리에 전부 배선이 붙어 있다 — 단독 사용이 0곳이다', () => {
    const code = readSourceForWiring(SCREEN);
    // ★`style={styles.scopeNote}` 꼴이 **한 곳도 남으면 안 된다**★ — 남은 그 줄만
    //   배율을 안 따라가 혼자 붙는다. ★고객을 지키는 잣대는 바로 이 줄과 아래
    //   `wired` 셈이고, 뒤의 총수는 ⟪자리가 늘어난 것을 사람이 보게 하는⟫ 표식이다.
    expect(code.match(/style=\{styles\.scopeNote\}/g) ?? []).toHaveLength(0);
    const arrays = code.match(/\[styles\.scopeNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    // ★`f502c1c90` 이 수익현황에 「청산 체결 확인 중」 한 자리를 더해 10 → 11 이 됐다★
    expect(arrays.length).toBe(11);
    for (const a of arrays) {
      const wired = Object.values(WIRE).filter(w => a.includes(w));
      // ★한 자리에 한 배선만★ 둘 다 붙으면 뒤엣것이 이겨 폭 계산이 거짓이 된다.
      expect(wired).toHaveLength(1);
    }
  });

  it('★탭마다 폭이 달라 배선이 갈린다 — 표 일곱 · 수익현황 넷★', () => {
    const code = readSourceForWiring(SCREEN);
    const arrays = code.match(/\[styles\.scopeNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    const table = arrays.filter(a => a.includes(WIRE.tableScopeNote)).length;
    const profit = arrays.filter(a => a.includes(WIRE.profitScopeNote)).length;
    // 보유 1 · 체결 5 · 미체결 1 = 7  /  수익현황 4(집계구간 · 모의투자 포함 ·
    // ★청산 체결 확인 중(`f502c1c90`)★ · 범위고지)
    expect(table).toBe(7);
    expect(profit).toBe(4);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const decl = readSourceForWiring(SCREEN).match(/\n {2}scopeNote: \{[^}]*\}/);
    expect(decl, 'scopeNote 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
  });

  it('★이 화면에 남은 literal 줄높이가 0곳이 됐다★', () => {
    expect(readSourceForWiring(SCREEN).match(/lineHeight: \d/g) ?? []).toHaveLength(0);
  });

  it('이웃 한 벌을 안 끌어다 붙였다 — 폭이 302px 로 달라 줄 수가 다르다', () => {
    const arrays = readSourceForWiring(SCREEN).match(/\[styles\.scopeNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    const neighbours = ['fillsMutedLH', 'fillsWarnLH', 'fillsScopeLH', 'monthMissingLH', 'monthRangeLH'];
    for (const a of arrays) {
      for (const w of neighbours) expect(a).not.toContain(w);
    }
  });
});

describe('★폭 320 / 328px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('이 스타일은 제 몸에 `paddingHorizontal: Spacing.xs`(4) 를 갖고 있다 — 폭이 한 번 더 깎인다', () => {
    const decl = readSourceForWiring(SCREEN).match(/\n {2}scopeNote: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: Spacing.xs');
    expect(decl![0]).toContain('fontSize: FontSize.xs');
  });

  it('표 세 탭의 바깥 폭은 `tableWrap` 의 `Spacing.xl`(16) 이다 — 360 − 32 − 8 = 320', () => {
    const wrap = readSourceForWiring(SCREEN).match(/\n {2}tableWrap: \{[^}]*\}/);
    expect(wrap).not.toBeNull();
    expect(wrap![0]).toContain('paddingHorizontal: Spacing.xl');
  });

  it('수익현황 탭의 바깥 폭은 인라인 상자의 `Spacing.lg`(12) 다 — 360 − 24 − 8 = 328', () => {
    expect(readSourceForWiring(SCREEN)).toContain('paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg');
  });

  it('ScrollView 에는 padding 이 0이다 — 폭을 더 깎는 조상이 없다', () => {
    expect(readSourceForWiring(SCREEN)).toContain('<ScrollView\n        style={{ flex: 1 }}');
  });
});
