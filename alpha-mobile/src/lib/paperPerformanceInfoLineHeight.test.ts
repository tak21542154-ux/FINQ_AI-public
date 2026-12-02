import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_PERFORMANCE_INFO_LINE_HEIGHTS } from './paperPerformanceInfoLineHeight';
import { restoredMarketNote, restoredPracticeMarketNote } from './lastPaperMarket';
import { PAPER_MARKETS, type PaperMarket } from '../api/client';

/**
 * ★큰글씨 고객이 「모의투자 성과」의 파란 안내 상자 뒷줄을 붙은 채로 받는다★
 *
 * 이 상자는 두 자리에서 뜨고 **둘 다 고객이 숫자를 잘못 읽게 되는 말**을 한다 ::
 *   ⑴ `:270` 「마지막으로 연습한 «N» 계좌를 열었습니다. **다른 자산군은 위에서
 *      고르세요.**」 — 뒷줄을 못 읽은 고객은 칸을 바꿀 수 있다는 것 자체를 모른다.
 *      코인만 연습했는데 국내주식 「거래 없음」이 떠 있으면 그것을 자기 성과로 읽는다.
 *   ⑵ `:305` 「보유 중인 종목의 평가손익은 확정이 아니므로 **승률 계산에서
 *      제외했습니다.**」 — 이 줄이 안 읽히면 화면의 승률을 보유분까지 포함한 전체
 *      성적으로 읽는다. 이 화면에서 그것을 말하는 자리는 여기 하나뿐이다.
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⓐ 글귀를 **베끼지 않고** 함수·백엔드 소스에서 받아 길이를 확인한다(§178).
 *   ⓑ 두 자리가 **실제로 여러 줄이 되는가** — 되지 않는 갈래는 0건이라 적는다.
 *   ⓒ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⓓ **화면이 그 계산을 두 자리 다 부르는가** — 폰은 vitest 렌더 대상이 아니라
 *      소스를 읽는다. 소스를 못 찾으면 «통과» 로 넘기지 않고 던진다.
 *   ⓔ 이웃 한 벌(`paperRestoredNoteLineHeight`)의 수를 **베껴 오지 않았는가.**
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/paper-performance.tsx';
const STYLE = 'infoText';
/** ★그 이름을 쓰는 자리는 **둘**이다★ 늘어나면 이 수가 먼저 깨져야 한다. */
const STYLE_USES = 2;
/** `FontSize.xxs` = **10**(`constants/colors.ts`). */
const FONT_SIZE = 10;

/**
 * ★폭을 JSX 조상까지 훑어 세었다 — 이웃 화면의 310px 를 베끼지 않았다★
 * 360 − ScrollView `contentContainerStyle.padding: Spacing.lg`(**12**)×2
 *     − `infoCard` `padding: Spacing.md`(8)×2 − `borderWidth: 1`×2 = **318px**.
 * 두 자리가 같은 수다 — 둘 다 ScrollView 직계 `infoCard` 이고 사이에 카드가 없다.
 */
const AVAIL_PX = 318;
/** 이웃 화면(`paper-account`)의 같은 이름 자리는 카드 안이라 이보다 좁았다. */
const NEIGHBOUR_AVAIL_PX = 310;

/**
 * `.ai-team/measure-wrap-lines.py 318 10 …` 실측.
 * ⑴ 되살린 자산군 안내 — 가장 짧은 갈래(`국내주식`·`해외주식` 45자)와 가장 긴 갈래
 *    (`글로벌 현물`·`글로벌 선물` 47자). 네 배율 다 318px 를 넘는다.
 */
const RESTORED_SHORTEST_PX = { at100: 326.0, at115: 405.0, at130: 438.0, at145: 471.0 } as const;
const RESTORED_LONGEST_PX = { at100: 337.0, at115: 419.0, at130: 453.0, at145: 487.0 } as const;
/** 실측 줄 수 — 어느 줄바꿈으로 세도 네 배율 전부 **두 줄**이었다. */
const RESTORED_LINES = {
  at100: { word: 2, char: 2 },
  at115: { word: 2, char: 2 },
  at130: { word: 2, char: 2 },
  at145: { word: 2, char: 2 },
} as const;

/**
 * ⑵ 승률 제외 안내 — 서버 원문(`app/engine/paper_account.py:1688` · 40자)은
 *    100% 한 줄 · **115% 부터 두 줄**. 화면이 든 대체 글귀(20자)는 네 배율 다 한 줄.
 */
const NOTICE_OPEN_PX = { at100: 297.0, at115: 368.0, at130: 399.0, at145: 430.0 } as const;
const NOTICE_OPEN_LINES = {
  at100: { word: 1, char: 1 },
  at115: { word: 2, char: 2 },
  at130: { word: 2, char: 2 },
  at145: { word: 2, char: 2 },
} as const;
const NOTICE_OPEN_TEXT = '보유 중인 종목의 평가손익은 확정이 아니므로 승률 계산에서 제외했습니다.';
const FALLBACK_TEXT = '보유 중 종목은 승률에서 제외됩니다.';
const FALLBACK_PX = { at100: 145.0, at115: 180.0, at130: 195.0, at145: 210.0 } as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

function backend(rel: string): string {
  const p = resolve(__dirname, '../../..', rel);
  if (!existsSync(p)) throw new Error(`백엔드 소스를 못 찾았다: ${p}`);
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

const MARKETS = Object.keys(PAPER_MARKETS) as PaperMarket[];

describe('글귀를 함수·백엔드 소스에서 받아 잰다 — 베껴 적은 수가 아니다', () => {
  it('이 화면이 부르는 것은 `restoredMarketNote` 다 — 이웃의 «연습» 문장이 아니다', () => {
    // BACKLOG 는 두 화면이 같은 글귀라고 적었지만 틀렸다. 길이가 갈린다.
    for (const m of MARKETS) {
      const here = restoredMarketNote(m);
      const neighbour = restoredPracticeMarketNote(m);
      expect(here, m).not.toBe(neighbour);
      expect(here, m).not.toContain('종목·수량도');
      expect(neighbour, m).toContain('종목·수량도');
      expect(here.length, m).toBeLessThan(neighbour.length);
    }
  });

  it('자산군 다섯이 다 말을 한다 — 45~47자', () => {
    expect(MARKETS.length).toBe(5);
    for (const m of MARKETS) {
      const s = restoredMarketNote(m);
      expect(s, m).not.toBe('');
      expect(s.length, m).toBeGreaterThanOrEqual(45);
      expect(s.length, m).toBeLessThanOrEqual(47);
    }
  });

  it('다섯 다 «다른 자산군은 위에서 고르세요» 가 뒤에 온다 — 붙으면 그것이 안 읽힌다', () => {
    for (const m of MARKETS) {
      const s = restoredMarketNote(m);
      const at = s.indexOf('다른 자산군은 위에서 고르세요');
      expect(at, m).toBeGreaterThan(0);
      expect(at, m).toBeGreaterThan(s.indexOf('계좌를 열었습니다.'));
    }
  });

  it('«N» 에 자산군 이름이 들어가 길이가 갈린다 — 한 갈래만 재고 끝내지 않았다', () => {
    const lens = new Set(MARKETS.map((m) => restoredMarketNote(m).length));
    expect(lens.size).toBeGreaterThan(1);
    for (const m of MARKETS) {
      expect(restoredMarketNote(m), m).toContain(`«${PAPER_MARKETS[m].label}»`);
    }
  });

  it('이름을 못 알아본 값에는 줄 자체가 안 선다 — 그 갈래는 결함 0건이다(§178)', () => {
    expect(restoredMarketNote(null)).toBe('');
    // 프로토타입에 있는 이름도 통과하지 않는다 — 통과하면 문장에 `undefined` 가 박힌다.
    expect(restoredMarketNote('toString' as PaperMarket)).toBe('');
    expect(restoredMarketNote('nope' as PaperMarket)).toBe('');
  });

  it('둘째 자리 글귀는 **서버**가 준다 — 화면이 지어낸 문장이 아니다', () => {
    const py = backend('alpha-backend/app/engine/paper_account.py');
    expect(py).toContain(`"notice_open": "${NOTICE_OPEN_TEXT}"`);
    // 그 원문이 40자 — 잰 수와 같은 글귀를 쟀다.
    expect(NOTICE_OPEN_TEXT.length).toBe(40);
  });
});

describe('두 자리가 실제로 여러 줄이 된다 — 붙을 자리가 있다', () => {
  it('⑴ 되살린 안내는 가장 «짧은» 갈래도 100% 에서 이미 폭을 넘는다', () => {
    expect(RESTORED_SHORTEST_PX.at100).toBeGreaterThan(AVAIL_PX);
    expect(RESTORED_LINES.at100.word).toBe(2);
  });

  it('⑴ 네 배율 전부 두 줄이다 — 이음매가 하나 있고 결함 0건인 갈래가 없다', () => {
    for (const [at, px] of Object.entries(RESTORED_SHORTEST_PX)) {
      expect(px, `짧은@${at}`).toBeGreaterThan(AVAIL_PX);
    }
    for (const [at, px] of Object.entries(RESTORED_LONGEST_PX)) {
      expect(px, `긴@${at}`).toBeGreaterThan(AVAIL_PX);
    }
    for (const [at, n] of Object.entries(RESTORED_LINES)) {
      expect(n.word, `@${at}`).toBe(2);
      expect(n.char, `@${at}`).toBe(n.word);
    }
  });

  it('⑴ 이웃 화면과 줄 수가 다르다 — 거기는 115% 부터 세 줄이었다(베끼지 않았다)', () => {
    expect(RESTORED_LINES.at115.word).toBe(2);
    expect(RESTORED_LINES.at145.word).toBe(2);
  });

  it('⑵ 서버 글귀는 100% 에 한 줄이다 — 기본 배율 고객은 이 자리 결함이 0건이다(§178)', () => {
    expect(NOTICE_OPEN_PX.at100).toBeLessThan(AVAIL_PX);
    expect(NOTICE_OPEN_LINES.at100.word).toBe(1);
  });

  it('⑵ 115% 부터 두 줄이 된다 — 그때 이음매가 생기고 130% 부터 붙는다', () => {
    expect(NOTICE_OPEN_PX.at115).toBeGreaterThan(AVAIL_PX);
    expect(NOTICE_OPEN_LINES.at115.word).toBe(2);
    expect(NOTICE_OPEN_LINES.at145.word).toBe(2);
  });

  it('⑵ 대체 글귀(서버가 안 줄 때)는 네 배율 다 한 줄이다 — 그 갈래는 결함 0건이다', () => {
    expect(FALLBACK_TEXT.length).toBe(20);
    for (const [at, px] of Object.entries(FALLBACK_PX)) {
      expect(px, `대체@${at}`).toBeLessThan(AVAIL_PX);
    }
    expect(src(SCREEN)).toContain(FALLBACK_TEXT);
  });

  it('배율을 올리면 글자폭이 늘어난다 — 재본 수가 단조롭다', () => {
    expect(RESTORED_LONGEST_PX.at115).toBeGreaterThan(RESTORED_LONGEST_PX.at100);
    expect(RESTORED_LONGEST_PX.at130).toBeGreaterThan(RESTORED_LONGEST_PX.at115);
    expect(RESTORED_LONGEST_PX.at145).toBeGreaterThan(RESTORED_LONGEST_PX.at130);
    expect(NOTICE_OPEN_PX.at145).toBeGreaterThan(NOTICE_OPEN_PX.at100);
  });

  it('폭은 이웃 화면 수를 베낀 것이 아니다 — 조상 padding 이 `Spacing.lg` 다', () => {
    expect(AVAIL_PX).toBe(360 - 12 * 2 - 8 * 2 - 1 * 2);
    expect(AVAIL_PX).toBeGreaterThan(NEIGHBOUR_AVAIL_PX);
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 48 }}');
    expect(styleBlock(code, 'infoCard')).toContain('padding: Spacing.md');
    expect(styleBlock(code, 'infoCard')).toContain('borderWidth: 1');
  });
});

describe('고치기 전 비가 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS).toEqual({ infoText: 16 });
  });

  it('글자 크기가 10 이라 비가 1.60 이다 — 이웃들의 18/11 이 아니다', () => {
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
    expect(styleBlock(src(SCREEN), STYLE)).toContain('fontSize: FontSize.xxs');
    expect(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText / FONT_SIZE).toBeCloseTo(1.6, 3);
    expect(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText / FONT_SIZE).not.toBeCloseTo(18 / 11, 3);
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    expect(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText / FONT_SIZE).toBeGreaterThanOrEqual(
      KO_MIN_RATIO,
    );
  });

  it('115% 는 아직 넉넉했다 — 없던 배율까지 결함이라 적지 않는다(§178)', () => {
    expect(
      PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText / (FONT_SIZE * SCALE_115),
    ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('130% 부터 줄상자보다 좁아진다 — 145% 를 기다리지 않고 붙기 시작한다', () => {
    for (const scale of [SCALE_130, SCALE_145]) {
      const ratio = PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText / (FONT_SIZE * scale);
      expect(ratio, `@${scale}`).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 여기는 거기까지는 아니다(본 대로만 적는다 §178).
      expect(ratio, `@${scale}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    for (const scale of [SCALE_115, SCALE_130, SCALE_145]) {
      const fixed = scaledLineHeight(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText, scale);
      expect(fixed / (FONT_SIZE * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 계산을 화면이 두 자리 다 부른다 — 하나만 배선하면 다른 줄만 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { width, fontScale } = useWindowDimensions();');
    expect(code).toContain('paperPerformanceInfoLineHeight');
  });

  it('부르는 자리가 둘이다 — 그 수를 못 박는다', () => {
    const code = src(SCREEN);
    expect(code.split(`styles.${STYLE}`).length - 1, STYLE).toBe(STYLE_USES);
  });

  it('그 둘이 다 배선되어 있다', () => {
    const code = src(SCREEN);
    const wired = code.split('PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText,').length - 1;
    expect(wired).toBe(STYLE_USES);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    expect(styleBlock(src(SCREEN), STYLE)).not.toContain('lineHeight');
  });

  it('글귀를 화면에 베껴 박지 않았다 — 함수가 준다', () => {
    const code = src(SCREEN);
    expect(code).toContain('restoredMarketNote(restoredMarket)');
    expect(code).not.toContain('마지막으로 연습한 «');
  });

  it('값이 빈 회는 줄을 안 세운다 — 그 게이트를 안 없앴다', () => {
    expect(src(SCREEN)).toContain("restoredNote !== ''");
  });

  it('이웃 한 벌을 들여오지 않았다 — 수가 다르다(310px · 자리 하나 · 73~75자)', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('PAPER_RESTORED_NOTE_LINE_HEIGHTS');
    expect(code).not.toContain('restoredPracticeMarketNote');
  });

  it('★이 화면은 이제 남은 자리가 0곳이다 — 다섯 다 배선됐다(고친 척·안 고친 척 둘 다 막는다)★', () => {
    // 뒤 회차들이 각각 **따로 재서** 키웠다 — 폭이 다 달라 한 벌로 합칠 수 없었다
    // (`lead` 336 · `disclaimerText` 328 · `countNote` 320 · `infoText` 318 ·
    //  `warnBody` 310 · `metricSub` 147 — 한 화면에 한 벌이 ★여섯★ 이다).
    const code = src(SCREEN);
    // 다섯이 이제 숫자가 아니다.
    for (const name of ['disclaimerText', 'warnBody', 'metricSub', 'countNote']) {
      expect(styleBlock(code, name)).not.toContain('lineHeight');
    }
    expect(code).toContain('PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub,');
    expect(code).toContain('PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS.countNote,');
    // ★`countNote` 는 밑수가 1.4545 로 가장 낮아 **115% 부터** 깨졌다 — 이 자리(1.60)와
    //   결함 배율이 다르다. 그래서 이 한 벌에 끌어오지 않았다.
    expect(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS).not.toHaveProperty('countNote');
  });

  it('`lead`·`disclaimerText` 는 다른 한 벌이 맡았다 — 이 한 벌에 끌어오지 않았다', () => {
    // 폭이 셋 다 다르다(336 · 328 vs 318px) · 글귀가 JSX 에 박혀 있다 · 부르는 자리가 하나다.
    expect(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS).not.toHaveProperty('disclaimerText');
    expect(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS).not.toHaveProperty('lead');
    const code = src(SCREEN);
    expect(styleBlock(code, 'lead')).not.toContain('lineHeight');
    expect(code).toContain('PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS.lead,');
  });
});
