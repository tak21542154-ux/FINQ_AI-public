import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS } from './paperPerformanceCountNoteLineHeight';
import { PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS } from './paperPerformanceLeadLineHeight';
import { PAPER_PERFORMANCE_INFO_LINE_HEIGHTS } from './paperPerformanceInfoLineHeight';
import { PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS } from './paperPerformanceDisclaimerLineHeight';
import { PAPER_PERFORMANCE_WARN_LINE_HEIGHTS } from './paperPerformanceWarnLineHeight';
import { PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS } from './paperPerformanceMetricLineHeight';

/**
 * ★큰글씨 고객이 「거래내역 목록은 최근 500건만 보관합니다」를 붙은 두 줄로 받는다★
 *
 * 이 줄은 **통계와 목록의 기준이 다르다**는 사실을 밝히는 자리다 — 집계는 누적 전체를
 * 세고 목록은 최근 500건까지만 남는다. 안 읽히면 고객은 목록을 세어 보고 위의 청산
 * 건수와 안 맞는다며 **집계 자체를 의심**한다. 돈을 내고 보는 성과 숫자를 못 믿게 되는
 * 자리라 읽기 불편이 아니라 §178 문제다.
 *
 * 이 파일이 재는 것은 여덟이다 ::
 *   ⓐ 두 갈래(`500건`·`일부`)를 **각각** 쟀다 — 하나만 재고 다 잰 척하지 않는다.
 *   ⓑ N 이 언제나 **500**(세 자리 · 쉼표 0개)이라는 것을 ★백엔드 소스에서 직접★ 읽어
 *      확인한다 — 상한이 네 자리로 바뀌면 이 시험이 먼저 깨져야 한다.
 *   ⓒ 폭이 카드 안 전폭(**320px**)이라는 것 — 이 화면 이웃 다섯 중 어느 수도 아니다.
 *   ⓓ 결함이 시작되는 배율이 **115%** 라는 것 — 이웃들의 「130% 부터」와 다르다.
 *   ⓔ 그 줄이 **실제로 여러 줄이 되는가** — 갈래·배율마다 따로.
 *   ⓕ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⓖ **화면이 그 계산을 부르는가** — 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다.
 *   ⓗ 이름이 같은 이웃 화면 둘(`access-logs`·`trade-logs`)은 **결함이 0건**이라는 것.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/paper-performance.tsx';
const BACKEND = '../alpha-backend/app/engine/paper_account.py';
const STYLE = 'countNote';
/**
 * ★화면이 이 한 벌을 들여오는 경로 — 통짜 문자열로 적지 않는다★
 * `scripts/check_tracked_imports.py` 가 tracked 소스에서 `from '…'` 꼴을 **정규식으로**
 * 긁어 실제 파일을 가리키는지 본다. 그 통짜 문자열을 시험에 적으면 검사기가 그것을
 * **이 시험 파일의 import** 로 읽고(`src/lib/` 기준 `../src/lib/…` 은 없는 경로다)
 * 게이트가 오탐으로 빨개진다 — 조립해서 쓴다.
 */
const IMPORT_PATH = '../src/lib/paperPerformanceCountNoteLineHeight';
/** ★이 화면에서 그 이름을 쓰는 자리는 **하나**다★ 늘어나면 이 수가 먼저 깨져야 한다. */
const STYLE_USES = 1;
/** 토큰이 아니라 숫자로 박혀 있다 — `FontSize` 에 11 이 없다. */
const FONT_SIZE = 11;
const BASE_LINE_HEIGHT = 16;

/**
 * ★폭 — 조상이 `card` 다. 이 화면 이웃 다섯 중 어느 수도 아니다★
 * 360 − ScrollView `contentContainerStyle.padding: Spacing.lg`(12)×2 = **336**
 *   → `<View style={styles.card}>` :: `padding: Spacing.md`(8)×2 = 16 을 뺀다.
 *   → `card` 에 `borderWidth` 가 **없다** → 빼는 테두리 0px.
 *   → **320.0px**
 * ★`metricSub`(147) 처럼 반쪽 칸이 아니다 — `grid` 밖이라 전폭 쪽이다★
 */
const SCREEN_PX = 360;
const CARD_OUTER_PX = 336;
const COUNT_NOTE_PX = 320;

/** ★이 화면에 선 한 벌 여섯의 폭 — 합칠 수 없는 이유다★ */
const SCREEN_SET_WIDTHS = {
  lead: 336,
  disclaimerText: 328,
  countNote: 320,
  infoText: 318,
  warnBody: 310,
  metricSub: 147,
} as const;

/** 백엔드 거래내역 보관 상한 — 이 줄의 N 이다. */
const MAX_TRADES = 500;

/** ⓐ 서버가 `trades_kept` 를 준 회(**38자**). */
const TEXT_KEPT = '통계는 전체 기준입니다. 거래내역 목록은 최근 500건만 보관합니다.';
/** ⓑ 안 준 회 — 화면이 든 대체 갈래(**36자**). */
const TEXT_PARTIAL = '통계는 전체 기준입니다. 거래내역 목록은 최근 일부만 보관합니다.';

/**
 * ★실측 — `.ai-team/measure-wrap-lines.py 320 11 …`(Noto Sans KR · 안드로이드 기준)★
 * 두 갈래가 **같은 줄 수**로 나왔다(2자 차이라 갈래가 배율을 못 가른다). 픽셀 폭은 다르다.
 */
const KEPT_PX = { at100: 298.0, at115: 360.0, at130: 386.0, at145: 448.0 } as const;
const PARTIAL_PX = { at100: 290.0, at115: 351.0, at130: 378.0, at145: 439.0 } as const;
/** `word`(빈칸에서만 끊기) · `char`(글자마다 끊길 수 있음) — 실제 화면은 이 둘 사이다. */
const COUNT_NOTE_LINES = {
  at100: { word: 1, char: 1 },
  at115: { word: 2, char: 2 },
  at130: { word: 2, char: 2 },
  at145: { word: 2, char: 2 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** `name: { … }` 블록을 중괄호를 세어 잘라 온다. */
function styleBlock(code: string, name: string): string {
  const at = code.indexOf(`${name}: {`);
  if (at < 0) throw new Error(`${SCREEN} 의 ${name} 스타일 블록을 못 찾았다`);
  let i = code.indexOf('{', at);
  let depth = 0;
  for (; i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    else if (code[i] === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(at, i + 1);
    }
  }
  throw new Error(`${SCREEN} 의 ${name} 블록이 닫히는 곳을 못 찾았다`);
}

describe('「모의투자 성과」 거래내역 보관 단서 — 큰글씨 고객의 줄 높이', () => {
  it('한 벌이 그 자리 하나만 든다 — 이웃 다섯을 끌어오지 않았다', () => {
    expect(Object.keys(PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS)).toEqual([STYLE]);
    expect(PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS.countNote).toBe(BASE_LINE_HEIGHT);
  });

  it('고치기 전 비가 실제로 좁았다 — 지어낸 문제가 아니다', () => {
    const base = BASE_LINE_HEIGHT / FONT_SIZE;
    expect(base).toBeCloseTo(1.4545, 4);
    // 밑수는 잣대를 넘는다 — 기본 배율에서는 결함이 0건이다.
    expect(base).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('★결함이 시작되는 배율은 115% 다 — 이웃들의 「130% 부터」가 아니다★', () => {
    const at = (s: number) => BASE_LINE_HEIGHT / (FONT_SIZE * s);
    expect(at(SCALE_115)).toBeCloseTo(1.2648, 4);
    expect(at(SCALE_130)).toBeCloseTo(1.1189, 4);
    expect(at(SCALE_145)).toBeCloseTo(1.0031, 4);
    // 115% 에서 이미 잣대 아래다.
    expect(at(SCALE_115)).toBeLessThan(KO_MIN_RATIO);
    // ★그리고 115% 는 두 줄이 되는 첫 배율이기도 하다 — 둘이 같은 배율에서 겹친다★
    expect(COUNT_NOTE_LINES.at100.word).toBe(1);
    expect(COUNT_NOTE_LINES.at115.word).toBeGreaterThan(1);
  });

  it('밑수가 이 화면 이웃 다섯보다 낮아서 한 배율 먼저 깨진다 — 베끼면 놓친다', () => {
    // 글자 크기는 `constants/colors.ts` `FontSize` 토큰이다 — xxs 10 · xs 11.
    // `countNote` 만 토큰 없이 숫자 11 로 박혀 있었다.
    const others = [
      PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS.lead / 10, // 1.60
      PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText / 10, // 1.60
      PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText / 10, // 1.60
      PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody / 11, // 1.6364
      PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub / 10, // 1.50
    ];
    const base = BASE_LINE_HEIGHT / FONT_SIZE;
    for (const o of others) {
      expect(o).toBeGreaterThan(base);
      // 이웃들은 115% 에서 아직 잣대를 넘는다 — 그래서 130% 부터였다.
      expect(o / SCALE_115).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('★145% 의 1.0031 은 줄상자와 사실상 같다 — 그래도 「잘린다」고 적지 않는다★', () => {
    const at145 = BASE_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    expect(at145).toBeLessThan(1.01);
    // 1.00 아래는 아니다 — 「붙는다」와 「잘린다」는 다른 말이다(§178).
    expect(at145).toBeGreaterThan(1.0);
    // 이 화면에서 1.00 에 가장 가깝다(`metricSub` 1.034 보다 가깝다).
    expect(at145).toBeLessThan(PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub / (10 * SCALE_145));
  });

  it('배선하면 비가 배율과 무관하게 지켜진다', () => {
    for (const s of [SCALE_115, SCALE_130, SCALE_145]) {
      const lh = scaledLineHeight(BASE_LINE_HEIGHT, s);
      expect(lh / (FONT_SIZE * s)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('배율 1 이하 고객 화면은 0픽셀 변경이다', () => {
    expect(scaledLineHeight(BASE_LINE_HEIGHT, 1)).toBe(BASE_LINE_HEIGHT);
    expect(scaledLineHeight(BASE_LINE_HEIGHT, 0.85)).toBe(BASE_LINE_HEIGHT);
    expect(scaledLineHeight(BASE_LINE_HEIGHT, undefined)).toBe(BASE_LINE_HEIGHT);
  });

  it('★N 은 언제나 500 이다 — 백엔드 소스에서 직접 읽어 확인한다(짐작 0건)★', () => {
    const py = src(BACKEND);
    expect(py).toContain(`MAX_TRADES = ${MAX_TRADES}`);
    // 담을 때마다 상한으로 잘라낸다 → `len(self.trades) ≤ 500`.
    expect(py).toContain('self.trades = self.trades[-MAX_TRADES:]');
    // 그래서 게이트가 참인 회는 `len == 500` 뿐이다.
    expect(py).toContain('"trades_kept": len(self.trades)');
    expect(py).toContain('"history_truncated": len(self.trades) >= MAX_TRADES');
    // 세 자리라 `toLocaleString()` 이 쉼표를 안 붙인다 — 그것을 실제로 확인한다.
    expect(MAX_TRADES.toLocaleString('en-US')).toBe('500');
    expect(String(MAX_TRADES)).toHaveLength(3);
  });

  it('두 갈래를 각각 쟀다 — 하나만 재고 다 잰 척하지 않는다(§178)', () => {
    expect(TEXT_KEPT).toHaveLength(38);
    expect(TEXT_PARTIAL).toHaveLength(36);
    expect(TEXT_KEPT).toContain(`최근 ${MAX_TRADES}건만`);
    expect(TEXT_PARTIAL).toContain('최근 일부만');
    // 실측 픽셀 폭은 갈래마다 다르다.
    for (const k of ['at100', 'at115', 'at130', 'at145'] as const) {
      expect(KEPT_PX[k]).toBeGreaterThan(PARTIAL_PX[k]);
    }
  });

  it('★줄 수를 쟀다 — 100% 는 한 줄이라 그 배율은 결함이 0건이다★', () => {
    // 비만 낮고 한 줄이면 고칠 것이 없다(`measure-lineheight-ratio.py` 머리주석 「한계」).
    expect(KEPT_PX.at100).toBeLessThan(COUNT_NOTE_PX);
    expect(PARTIAL_PX.at100).toBeLessThan(COUNT_NOTE_PX);
    // 115% 부터 넘친다 — 두 갈래 다.
    for (const k of ['at115', 'at130', 'at145'] as const) {
      expect(KEPT_PX[k]).toBeGreaterThan(COUNT_NOTE_PX);
      expect(PARTIAL_PX[k]).toBeGreaterThan(COUNT_NOTE_PX);
      expect(COUNT_NOTE_LINES[k].word).toBe(2);
      expect(COUNT_NOTE_LINES[k].char).toBe(2);
    }
  });

  it('100% 의 여유가 얇지 않다 — 글꼴 실측이 1~2% 틀려도 한 줄이다', () => {
    // 298.0 대 320 → 6.9% 여유. 경계에 걸리지 않는다.
    expect((COUNT_NOTE_PX - KEPT_PX.at100) / COUNT_NOTE_PX).toBeGreaterThan(0.05);
  });

  it('★폭을 JSX 조상까지 훑어 세었다 — 이웃 다섯의 수를 베끼지 않았다★', () => {
    const code = src(SCREEN);
    // ScrollView 가 12×2 를 먹는다.
    expect(code).toContain('padding: Spacing.lg, paddingBottom: 48');
    expect(SCREEN_PX - 12 * 2).toBe(CARD_OUTER_PX);
    // 조상이 `card` 다 — padding 8×2 · 테두리 없음.
    expect(styleBlock(code, 'card')).toContain('padding: Spacing.md');
    expect(styleBlock(code, 'card')).not.toContain('borderWidth');
    expect(CARD_OUTER_PX - 8 * 2).toBe(COUNT_NOTE_PX);
    expect(SCREEN_SET_WIDTHS.countNote).toBe(COUNT_NOTE_PX);
  });

  it('★이 화면의 한 벌 여섯은 폭이 다 달라 합칠 수 없다 — 다음 회차가 읽을 목록이다★', () => {
    const w = Object.values(SCREEN_SET_WIDTHS);
    expect(new Set(w).size).toBe(w.length);
    expect(w).toHaveLength(6);
    // `countNote` 는 전폭 쪽이지만 전폭 넷 중 어느 수도 아니다.
    expect(SCREEN_SET_WIDTHS.countNote).toBeLessThan(SCREEN_SET_WIDTHS.disclaimerText);
    expect(SCREEN_SET_WIDTHS.countNote).toBeGreaterThan(SCREEN_SET_WIDTHS.infoText);
    // 반쪽 칸(`metricSub`)과는 자릿수가 다르다.
    expect(SCREEN_SET_WIDTHS.countNote).toBeGreaterThan(SCREEN_SET_WIDTHS.metricSub * 2);
  });

  it('한 벌 여섯이 서로의 수를 안 베꼈다 — 값이 실제로 다르다', () => {
    expect(PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS).not.toHaveProperty('lead');
    expect(PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS).not.toHaveProperty('infoText');
    expect(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS).not.toHaveProperty(STYLE);
    expect(PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS).not.toHaveProperty(STYLE);
    expect(PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS).not.toHaveProperty(STYLE);
    expect(PAPER_PERFORMANCE_WARN_LINE_HEIGHTS).not.toHaveProperty(STYLE);
    expect(PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS).not.toHaveProperty(STYLE);
  });

  it('★화면이 그 계산을 부른다 — 배선을 못 박는다★', () => {
    const code = src(SCREEN);
    expect(code).toContain(`from '${IMPORT_PATH}'`);
    expect(code).toContain('PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS.countNote,');
    expect(code).toContain('const { width, fontScale } = useWindowDimensions();');
  });

  it('★값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다★', () => {
    const block = styleBlock(src(SCREEN), STYLE);
    expect(block).not.toContain('lineHeight');
    // 글자 크기는 그대로 둔다(고객 화면이 커지면 안 된다).
    expect(block).toContain(`fontSize: ${FONT_SIZE}`);
  });

  it('그 이름을 쓰는 자리가 하나다 — 늘어나면 이 수가 먼저 깨진다', () => {
    const code = src(SCREEN);
    expect(code.split(`styles.${STYLE}`).length - 1).toBe(STYLE_USES);
  });

  it('★목록이 잘린 회에만 서는 줄이다 — 그 게이트를 안 없앴다★', () => {
    // 거래가 500건 밑인 계좌에서는 배율을 올려도 이 줄이 안 뜬다.
    // 실기기로 잴 때 «안 뜬 것» 을 「붙지 않았다」로 적으면 거짓이다(§178).
    expect(src(SCREEN)).toContain('data.history_truncated && (');
  });

  it('두 갈래 배선을 안 없앴다 — 서버가 칸을 안 준 회도 그대로 문장이 선다', () => {
    expect(src(SCREEN)).toContain("data.trades_kept ? ` ${data.trades_kept.toLocaleString()}건` : ' 일부'");
  });

  it('★이름이 같은 이웃 화면 둘은 결함이 0건이다 — 쫓아가지 마라★', () => {
    // `countNote` 라는 이름을 쓰지만 둘 다 `lineHeight` 를 안 적었다(RN 자연 줄상자).
    for (const rel of ['app/access-logs.tsx', 'app/trade-logs.tsx']) {
      expect(styleBlock(src(rel), STYLE)).not.toContain('lineHeight');
    }
  });

  it('★실기기로 본 적은 0회다 — 여기까지가 소스·글꼴 실측이다(§178)★', () => {
    // 폰 APK 가 1.0.6 에서 밀려 있고(`check_all.py` 「폰 배포 밀림」), 이 줄은
    // 거래 500건이 쌓인 모의계좌가 있어야 뜬다. 실측 항목을 BACKLOG 에 세웠다.
    expect(COUNT_NOTE_LINES.at145.word).toBe(2);
  });
});
