import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS } from './paperPerformanceDisclaimerLineHeight';
import { PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS } from './paperPerformanceLeadLineHeight';
import { PAPER_PERFORMANCE_INFO_LINE_HEIGHTS } from './paperPerformanceInfoLineHeight';

/**
 * ★큰글씨 고객이 「모의투자 성과」 맨 아랫줄의 ★원금보장 부인★ 을 붙은 채로 받는다★
 *
 * 그 줄은 「모의투자 기록이며 실제 매매 결과가 아닙니다. 시스템 트레이딩 연습용이며
 * **수익·원금을 보장하지 않습니다.**」 한 문장이고, 뒷부분이 컴플라이언스 문장이다.
 * 그리고 그 문장이 **둘째 줄**로 밀린다 — 붙어서 안 읽히는 쪽이 하필 그것이다.
 * 바로 위 `lead` 는 「수익을」만 말한다 — **원금**까지 말하는 자리는 이 줄 하나다.
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⓐ 글귀를 **베끼지 않고** 화면 소스에서 받아 확인한다(§178).
 *   ⓑ 이 줄이 **실제로 두 줄이 되는가** — 되지 않으면 고칠 결함이 0건이다.
 *   ⓒ 둘째 줄에 오는 것이 **원금보장 부인 문장**인가.
 *   ⓓ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⓔ **화면이 그 계산을 부르는가** — 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/paper-performance.tsx';
const STYLE = 'disclaimerText';
/** ★그 이름을 쓰는 자리는 **하나**다★ 늘어나면 이 수가 먼저 깨져야 한다. */
const STYLE_USES = 1;
/** `FontSize.xxs` = **10**(`constants/colors.ts`). */
const FONT_SIZE = 10;

/**
 * ★폭을 JSX 조상까지 훑어 세었다 — `lead` 의 336px 를 베끼지 않았다★
 * 360 − ScrollView `padding: Spacing.lg`(**12**)×2 − 부모 `disclaimer` 의
 * `paddingHorizontal: Spacing.xs`(**4**)×2 = **328px**.
 */
const AVAIL_PX = 328;
/** 같은 화면 `lead` 는 부모 padding 이 없어 이보다 넓었다. */
const LEAD_AVAIL_PX = 336;
/** 같은 화면 파란 상자(`infoText`)는 카드 안이라 이보다 좁았다. */
const INFO_AVAIL_PX = 318;

/** 화면 JSX 에 박힌 글귀 — 아래 시험이 소스에서 이 문자열을 다시 확인한다. */
const DISCLAIMER_TEXT =
  '모의투자 기록이며 실제 매매 결과가 아닙니다. 시스템 트레이딩 연습용이며 수익·원금을 보장하지 않습니다.';
/** 앞부분 — 성격 고지. 이것만으로는 한 줄에 들어간다. */
const HEAD_TEXT = '모의투자 기록이며 실제 매매 결과가 아닙니다.';
/** 뒷부분 — 원금보장 부인이 여기 있다. */
const TAIL_TEXT = '시스템 트레이딩 연습용이며 수익·원금을 보장하지 않습니다.';
/** ★원금★ 보장 부인 — 이 줄이 안 읽히면 이 화면에서 그 말을 하는 자리가 0곳이 된다. */
const DISCLAIM_CORE = '수익·원금을 보장하지 않습니다.';

/** `.ai-team/measure-wrap-lines.py 328 10 …` 실측(글자폭). */
const TEXT_PX = { at100: 427.0, at115: 529.0, at130: 574.0, at145: 618.0 } as const;
/** 앞 문장만 쟀을 때 — 이것만으로는 한 줄에 들어간다(넘치는 몫은 전부 뒷 문장이다). */
const HEAD_ONLY_PX = 183.0;
/**
 * 실측 줄 수 — 어느 줄바꿈으로 세도 네 배율 전부 **두 줄**이었다.
 * ★항목이 적어 둔 「세 줄이 될 수 있다」는 예상은 틀렸다 — 재서 2줄로 고쳤다(§178).★
 */
const TEXT_LINES = {
  at100: { word: 2, char: 2 },
  at115: { word: 2, char: 2 },
  at130: { word: 2, char: 2 },
  at145: { word: 2, char: 2 },
} as const;
/** 실측 둘째 줄 — 네 배율 전부 원금보장 부인을 **통째로** 데려간다. */
const SECOND_LINE = {
  at100: '수익·원금을 보장하지 않습니다.',
  at115: '연습용이며 수익·원금을 보장하지 않습니다.',
  at130: '트레이딩 연습용이며 수익·원금을 보장하지 않습니다.',
  at145: '트레이딩 연습용이며 수익·원금을 보장하지 않습니다.',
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

describe('글귀를 화면 소스에서 받아 잰다 — 베껴 적은 수가 아니다', () => {
  it('화면이 그 한 문장을 JSX 에 박아 두고 있다 — 함수·서버가 아니다', () => {
    expect(src(SCREEN)).toContain(DISCLAIMER_TEXT);
  });

  it('그 문장의 뒷부분이 원금보장 부인이다 — 이 화면에서 «원금» 을 말하는 자리다', () => {
    expect(DISCLAIMER_TEXT).toBe(`${HEAD_TEXT} ${TAIL_TEXT}`);
    expect(TAIL_TEXT).toContain(DISCLAIM_CORE);
    expect(DISCLAIM_CORE).toContain('원금');
  });

  it('바로 위 `lead` 와 같은 말이 아니다 — 그 줄은 «원금» 을 말하지 않는다', () => {
    const lead =
      '간편 모의투자 계좌의 실현 성과입니다. 실제 주문은 나가지 않으며, 수익을 보장하지 않습니다.';
    expect(src(SCREEN)).toContain(lead);
    expect(lead).not.toContain('원금');
    expect(DISCLAIMER_TEXT).not.toBe(lead);
  });

  it('58자다 — 길이를 못 박아 글귀가 바뀌면 다시 재게 한다', () => {
    expect(DISCLAIMER_TEXT.length).toBe(58);
    expect(HEAD_TEXT.length).toBe(25);
    expect(TAIL_TEXT.length).toBe(32);
  });
});

describe('이 줄은 실제로 두 줄이 된다 — 한 줄이면 고칠 결함이 0건이다', () => {
  it('네 배율 다 폭을 넘는다', () => {
    for (const [k, px] of Object.entries(TEXT_PX)) {
      expect(px, k).toBeGreaterThan(AVAIL_PX);
    }
  });

  it('어느 줄바꿈으로 세도 두 줄이다 — 세 줄이 아니다(예상을 재서 고쳤다)', () => {
    for (const [k, v] of Object.entries(TEXT_LINES)) {
      expect(v.word, k).toBe(2);
      expect(v.char, k).toBe(2);
    }
    // 가장 넓은 145% 도 폭의 두 배(656px)를 안 넘는다 — 그래서 셋째 줄이 없다.
    expect(TEXT_PX.at145).toBeLessThan(AVAIL_PX * 2);
  });

  it('글자폭이 배율과 같이 커진다 — 재는 방향이 맞다', () => {
    expect(TEXT_PX.at100).toBeLessThan(TEXT_PX.at115);
    expect(TEXT_PX.at115).toBeLessThan(TEXT_PX.at130);
    expect(TEXT_PX.at130).toBeLessThan(TEXT_PX.at145);
  });

  it('폭은 같은 화면 이웃 두 한 벌의 수를 베낀 것이 아니다 — 부모가 8px 더 깎는다', () => {
    expect(AVAIL_PX).toBe(360 - 12 * 2 - 4 * 2);
    expect(AVAIL_PX).toBeLessThan(LEAD_AVAIL_PX);
    expect(AVAIL_PX).toBeGreaterThan(INFO_AVAIL_PX);
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 48 }}');
    // 부모가 `paddingHorizontal: Spacing.xs` 만 더 깎는다 — 테두리는 없다.
    expect(styleBlock(code, 'disclaimer')).toContain('paddingHorizontal: Spacing.xs');
    expect(styleBlock(code, 'disclaimer')).not.toContain('borderWidth');
    expect(src('constants/colors.ts')).toContain('xs:  4,');
    // 이 줄 자신은 padding·테두리를 안 쓴다 — 그래서 328px 에서 더 깎이지 않는다.
    expect(styleBlock(code, STYLE)).not.toContain('padding');
    expect(styleBlock(code, STYLE)).not.toContain('borderWidth');
  });
});

describe('둘째 줄에 오는 것이 하필 그 컴플라이언스 문장이다', () => {
  it('앞 문장만으로는 한 줄에 들어간다 — 넘치는 몫은 전부 뒷 문장에서 나온다', () => {
    expect(HEAD_ONLY_PX).toBeLessThan(AVAIL_PX);
    expect(TEXT_PX.at100 - AVAIL_PX).toBeGreaterThan(0);
  });

  it('네 배율 다 둘째 줄이 뒷 문장의 일부다', () => {
    for (const [k, line] of Object.entries(SECOND_LINE)) {
      expect(TAIL_TEXT, k).toContain(line);
    }
  });

  it('★네 배율 전부★ 둘째 줄이 «수익·원금을 보장하지 않습니다» 통째다 — 기본 배율에서도 그렇다', () => {
    for (const [k, line] of Object.entries(SECOND_LINE)) {
      expect(line, k).toContain(DISCLAIM_CORE);
    }
    expect(SECOND_LINE.at145).toBe(SECOND_LINE.at130);
  });
});

describe('고치기 전 비가 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS).toEqual({ disclaimerText: 16 });
  });

  it('같은 화면 이웃 두 한 벌과 섞이지 않았다 — 각자 재고 각자 적는다', () => {
    expect(PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS).not.toHaveProperty(STYLE);
    expect(PAPER_PERFORMANCE_INFO_LINE_HEIGHTS).not.toHaveProperty(STYLE);
    expect(PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS).not.toHaveProperty('lead');
    expect(PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS).not.toHaveProperty('infoText');
  });

  it('글자 크기가 10 이라 비가 1.60 이다 — `lead` 와 같은 비지만 폭이 다르다', () => {
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
    expect(styleBlock(src(SCREEN), STYLE)).toContain('fontSize: FontSize.xxs');
    expect(PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText / FONT_SIZE).toBeCloseTo(
      1.6,
      3,
    );
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    expect(
      PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText / FONT_SIZE,
    ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('115% 는 아직 넉넉했다 — 없던 배율까지 결함이라 적지 않는다(§178)', () => {
    expect(
      PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText / (FONT_SIZE * SCALE_115),
    ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('130% 부터 줄상자보다 좁아진다 — 145% 를 기다리지 않고 붙기 시작한다', () => {
    for (const scale of [SCALE_130, SCALE_145]) {
      const ratio =
        PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText / (FONT_SIZE * scale);
      expect(ratio, `@${scale}`).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 여기는 거기까지는 아니다(본 대로만 적는다 §178).
      expect(ratio, `@${scale}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    for (const scale of [SCALE_115, SCALE_130, SCALE_145]) {
      const fixed = scaledLineHeight(
        PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText,
        scale,
      );
      expect(fixed / (FONT_SIZE * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 계산을 화면이 부른다 — 배선을 빠뜨리면 줄이 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { width, fontScale } = useWindowDimensions();');
    expect(code).toContain('paperPerformanceDisclaimerLineHeight');
  });

  it('부르는 자리가 하나다 — 그 수를 못 박는다', () => {
    const code = src(SCREEN);
    expect(code.split(`styles.${STYLE},`).length - 1, STYLE).toBe(STYLE_USES);
  });

  it('그 하나가 배선되어 있다', () => {
    const code = src(SCREEN);
    const wired =
      code.split('PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText,').length - 1;
    expect(wired).toBe(STYLE_USES);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    expect(styleBlock(src(SCREEN), STYLE)).not.toContain('lineHeight');
  });

  it('같은 화면 이웃 배선을 건드리지 않았다 — `lead` 하나 · 파란 상자 둘은 그대로다', () => {
    const code = src(SCREEN);
    expect(code.split('PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS.lead,').length - 1).toBe(1);
    expect(code.split('PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText,').length - 1).toBe(2);
  });
});
