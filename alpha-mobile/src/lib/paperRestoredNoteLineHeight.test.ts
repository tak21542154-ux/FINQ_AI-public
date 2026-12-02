import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_RESTORED_NOTE_LINE_HEIGHTS } from './paperRestoredNoteLineHeight';
import { restoredPracticeMarketNote } from './lastPaperMarket';
import { PAPER_MARKETS, type PaperMarket } from '../api/client';

/**
 * ★큰글씨 고객이 「종목·수량도 새로 잡혔습니다」는 뒷줄을 붙은 채로 받는다★
 *
 * 모의투자(간편) 화면은 기기에 남아 있던 자산군 칸을 되살리고 그 사실을 한 상자로
 * 알린다. 그 문장이 말하는 것은 셋인데 **뒤로 갈수록 중요하다** :: ⑴ 어느 계좌를
 * 열었다 ⑵ **종목·수량도 이 자산군의 것으로 새로 잡혔다** ⑶ 다른 자산군은 위에서
 * 고른다. 뒷줄이 윗줄에 붙어 안 읽히면 고객은 ⑵ 를 놓치고 «직전에 넣어 둔 종목·수량이
 * 그대로 있겠지» 로 알아 주문 칸을 확인하지 않는다.
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 자산군 다섯이 **실제로 몇 줄이 되는가** — 글귀는 베끼지 않고
 *      `restoredPracticeMarketNote()` 를 **실제로 불러** 다섯을 다 받는다(§178).
 *   ⑵ 이름을 못 알아본 값에서는 **줄 자체가 안 선다** — 그 갈래는 결함 0건이다.
 *   ⑶ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 폰은 vitest 렌더 대상이 아니라 소스를
 *      읽는다. 소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/paper-account.tsx';
const STYLE = 'infoText';
/** ★그 이름을 쓰는 자리는 하나다★ 늘어나면 이 수가 먼저 깨져야 한다. */
const STYLE_USES = 1;
/**
 * ★이 자리는 이웃과 글자 크기가 다르다★ `FontSize.xxs` = **10**
 * (`constants/colors.ts`). 이웃 자리들은 `FontSize.xs` = 11 이다 — 베끼면 틀린다.
 */
const FONT_SIZE = 10;

/**
 * ★폭을 JSX 조상까지 훑어 세었다(추측 0건)★
 * 360 − ScrollView `contentContainerStyle.padding: Spacing.md`(8)×2
 *     − 카드 `padding: Spacing.md`(8)×2
 *     − `infoCard` `padding: Spacing.md`(8)×2 − `borderWidth: 1`×2 = **310px**.
 * 같은 화면의 `tickHint`(328px)·조회 실패 사유 상자(326px)와 **또 다르다**.
 */
const AVAIL_PX = 310;

/**
 * `.ai-team/measure-wrap-lines.py 310 10 …` 실측 — 자산군 다섯의 글자폭.
 * 가장 짧은 갈래(`국내주식`·`해외주식` 73자)와 가장 긴 갈래(`글로벌 현물`·
 * `글로벌 선물` 75자)를 같이 적는다 — 둘 다 네 배율에서 폭을 넘는다.
 */
const SHORTEST_PX = { at100: 525.0, at115: 652.0, at130: 706.0, at145: 759.0 } as const;
const LONGEST_PX = { at100: 536.0, at115: 666.0, at130: 721.0, at145: 775.0 } as const;
/** 실측 줄 수 — 어느 줄바꿈으로 세도 같았다(100% 둘 · 115% 부터 셋). */
const LONGEST_LINES = {
  at100: { word: 2, char: 2 },
  at115: { word: 3, char: 3 },
  at130: { word: 3, char: 3 },
  at145: { word: 3, char: 3 },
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

const MARKETS = Object.keys(PAPER_MARKETS) as PaperMarket[];

describe('글귀를 함수에서 받아 잰다 — 베껴 적은 수가 아니다', () => {
  it('자산군 다섯이 다 말을 한다 — 73~75자', () => {
    expect(MARKETS.length).toBe(5);
    for (const m of MARKETS) {
      const s = restoredPracticeMarketNote(m);
      expect(s, m).not.toBe('');
      expect(s.length, m).toBeGreaterThanOrEqual(73);
      expect(s.length, m).toBeLessThanOrEqual(75);
    }
  });

  it('다섯 다 «종목·수량도 새로 잡혔다» 가 뒤에 온다 — 붙으면 그것이 안 읽힌다', () => {
    for (const m of MARKETS) {
      const s = restoredPracticeMarketNote(m);
      const at = s.indexOf('종목·수량도 이 자산군의 것으로 새로 잡혔습니다');
      expect(at, m).toBeGreaterThan(0);
      // 앞머리(첫 문장)가 끝난 **뒤**에 온다 — 한 줄에 다 들어가는 말이 아니다.
      expect(at, m).toBeGreaterThan(s.indexOf('계좌를 열었습니다.'));
    }
  });

  it('«N» 에 자산군 이름이 들어가 길이가 갈린다 — 한 갈래만 재고 끝내지 않았다', () => {
    const lens = new Set(MARKETS.map((m) => restoredPracticeMarketNote(m).length));
    expect(lens.size).toBeGreaterThan(1);
    for (const m of MARKETS) {
      expect(restoredPracticeMarketNote(m), m).toContain(`«${PAPER_MARKETS[m].label}»`);
    }
  });

  it('이름을 못 알아본 값에는 줄 자체가 안 선다 — 그 갈래는 결함 0건이다(§178)', () => {
    expect(restoredPracticeMarketNote(null)).toBe('');
    // 프로토타입에 있는 이름도 통과하지 않는다 — 통과하면 문장에 `undefined` 가 박힌다.
    expect(restoredPracticeMarketNote('toString' as PaperMarket)).toBe('');
    expect(restoredPracticeMarketNote('nope' as PaperMarket)).toBe('');
  });
});

describe('다섯 갈래가 네 배율 다 여러 줄이다 — 붙을 자리가 실제로 있다', () => {
  it('가장 «짧은» 갈래도 100% 에서 이미 폭을 넘는다 — 기본 배율 고객도 두 줄을 본다', () => {
    expect(SHORTEST_PX.at100).toBeGreaterThan(AVAIL_PX);
    expect(LONGEST_LINES.at100.word).toBe(2);
  });

  it('가장 긴 갈래는 115% 부터 세 줄이다 — 붙는 이음매가 둘로 늘어난다', () => {
    expect(LONGEST_LINES.at115.word).toBe(3);
    expect(LONGEST_LINES.at145.word).toBe(3);
  });

  it('어느 줄바꿈으로 세도 같은 수가 나왔다 — 경계에 걸친 수가 아니다', () => {
    for (const [at, n] of Object.entries(LONGEST_LINES)) {
      expect(n.char, `@${at}`).toBe(n.word);
    }
  });

  it('네 배율 전부 폭을 넘는다 — 결함이 0건인 갈래가 없다', () => {
    for (const [at, px] of Object.entries(SHORTEST_PX)) {
      expect(px, `짧은@${at}`).toBeGreaterThan(AVAIL_PX);
    }
    for (const [at, px] of Object.entries(LONGEST_PX)) {
      expect(px, `긴@${at}`).toBeGreaterThan(AVAIL_PX);
    }
  });

  it('배율을 올리면 글자폭이 늘어난다 — 재본 수가 단조롭다', () => {
    expect(LONGEST_PX.at115).toBeGreaterThan(LONGEST_PX.at100);
    expect(LONGEST_PX.at130).toBeGreaterThan(LONGEST_PX.at115);
    expect(LONGEST_PX.at145).toBeGreaterThan(LONGEST_PX.at130);
  });

  it('폭은 이웃 자리를 베낀 수가 아니다 — `infoCard` 가 더 깎는다', () => {
    // `tickHint` 는 카드 직계라 328px 다. 여기는 상자 안이라 그보다 **작아야** 한다.
    expect(AVAIL_PX).toBeLessThan(328);
    expect(AVAIL_PX).toBe(360 - 8 * 2 - 8 * 2 - 8 * 2 - 1 * 2);
  });
});

describe('고치기 전 비가 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_RESTORED_NOTE_LINE_HEIGHTS).toEqual({ infoText: 16 });
  });

  it('이 자리는 이웃과 글자 크기가 다르다 — 셈을 베끼면 틀린다', () => {
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
    expect(styleBlock(src(SCREEN), STYLE)).toContain('fontSize: FontSize.xxs');
    // 이웃 자리들(fs 11 / lh 18 · 1.636)과 비가 다르다.
    expect(PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText / FONT_SIZE).toBeCloseTo(1.6, 3);
    expect(PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText / FONT_SIZE).not.toBeCloseTo(18 / 11, 3);
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    expect(PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText / FONT_SIZE).toBeGreaterThanOrEqual(
      KO_MIN_RATIO,
    );
  });

  it('115% 는 아직 넉넉했다 — 없던 배율까지 결함이라 적지 않는다(§178)', () => {
    expect(
      PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText / (FONT_SIZE * SCALE_115),
    ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('130% 부터 줄상자보다 좁아진다 — 145% 를 기다리지 않고 붙기 시작한다', () => {
    for (const scale of [SCALE_130, SCALE_145]) {
      const ratio = PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText / (FONT_SIZE * scale);
      expect(ratio, `@${scale}`).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 여기는 거기까지는 아니다(§178 · 본 대로만 적는다).
      expect(ratio, `@${scale}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    for (const scale of [SCALE_115, SCALE_130, SCALE_145]) {
      const fixed = scaledLineHeight(PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText, scale);
      expect(fixed / (FONT_SIZE * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('paperRestoredNoteLineHeight');
  });

  it('부르는 자리가 하나다 — 그 수를 못 박는다', () => {
    const code = src(SCREEN);
    expect(code.split(`styles.${STYLE}`).length - 1, STYLE).toBe(STYLE_USES);
  });

  it('그 하나가 배선되어 있다', () => {
    const code = src(SCREEN);
    const wired = code.split('PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText,').length - 1;
    expect(wired).toBe(STYLE_USES);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    expect(styleBlock(src(SCREEN), STYLE)).not.toContain('lineHeight');
  });

  it('글귀를 화면에 베껴 박지 않았다 — 함수가 준다', () => {
    const code = src(SCREEN);
    expect(code).toContain('restoredPracticeMarketNote(restoredMarket)');
    expect(code).not.toContain('마지막으로 연습한');
  });

  it('값이 빈 회는 줄을 안 세운다 — 그 게이트를 안 없앴다', () => {
    expect(src(SCREEN)).toContain("restoredNote !== ''");
  });

  it('같은 화면의 다른 여섯 벌을 건드리지 않았다', () => {
    const code = src(SCREEN);
    expect(code).toContain('PAPER_PENDING_LINE_HEIGHTS.tick,');
    expect(code).toContain('PAPER_LIQUIDATION_LINE_HEIGHTS.liq,');
    expect(code).toContain('PAPER_SETTLED_LINE_HEIGHTS.filled, fontScale)');
    expect(code).toContain('PAPER_ORDER_WARN_LINE_HEIGHTS.offTick,');
    expect(code).toContain('PAPER_ORDER_WARN_LINE_HEIGHTS.shortEntry,');
    expect(code).toContain('PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc,');
    expect(code).toContain('PAPER_TICK_HINT_LINE_HEIGHTS.tickHint,');
  });

  it('이웃 화면 `app/paper-performance.tsx` 는 이 한 벌을 쓰지 않는다 — 수가 다르다(§178)', () => {
    // 그 화면도 이제 배율만큼 키운다(`paperPerformanceInfoLineHeight`). 다만 폭
    // (318px)·글귀(`restoredMarketNote` 45~47자)·자리 수(둘)가 달라 **이 한 벌을
    // 들여오면 안 된다** — 들여오는 순간 위 머리주석의 수가 거짓이 된다.
    const code = src('app/paper-performance.tsx');
    expect(code).toContain('PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText');
    expect(code).not.toContain('PAPER_RESTORED_NOTE_LINE_HEIGHTS');
    expect(code).not.toContain('restoredPracticeMarketNote');
    expect(code.split('styles.infoText').length - 1).toBe(2);
  });
});
