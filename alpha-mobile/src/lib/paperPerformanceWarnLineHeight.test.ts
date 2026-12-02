import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_PERFORMANCE_WARN_LINE_HEIGHTS } from './paperPerformanceWarnLineHeight';
import { PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS } from './paperPerformanceLeadLineHeight';
import { PAPER_PERFORMANCE_INFO_LINE_HEIGHTS } from './paperPerformanceInfoLineHeight';
import { PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS } from './paperPerformanceDisclaimerLineHeight';

/**
 * ★큰글씨 고객이 「승률을 실력으로 읽지 마세요」의 ★이유★ 를 붙은 채로 받는다★
 *
 * 이 ⚠ 카드는 청산 표본이 적은 회에만 선다. 제목은 「읽지 마세요」라고만 하고,
 * **몇 건이 더 쌓여야 하는가**를 말하는 것은 본문 한 줄이다. 그 줄이 붙어서 안 읽히면
 * 고객은 바로 아래 뜬 승률·손익비를 **그대로 믿는다** — §178 문제다.
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⓐ 글귀를 **베끼지 않고** ★백엔드 소스★ 에서 받아 확인한다 — 화면에 없다(§178).
 *   ⓑ 갈래가 둘인 것과, 고객이 실제로 보는 쪽이 어느 쪽인지 못 박는다.
 *   ⓒ 그 줄이 **실제로 두 줄이 되는가** — 갈래·배율마다 따로. 한 줄이면 결함 0건이다.
 *   ⓓ 둘째 줄로 밀리는 것이 무엇인가.
 *   ⓔ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⓕ **화면이 그 계산을 부르는가** — 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/paper-performance.tsx';
const BACKEND = '../alpha-backend/app/engine/paper_account.py';
const STYLE = 'warnBody';
/** ★그 이름을 쓰는 자리는 **하나**다★ 늘어나면 이 수가 먼저 깨져야 한다. */
const STYLE_USES = 1;
/** `FontSize.xs` = **11**(`constants/colors.ts`). */
const FONT_SIZE = 11;

/**
 * ★폭을 JSX 조상까지 훑어 세었다 — 이웃 세 한 벌의 수를 베끼지 않았다★
 * 360 − ScrollView `padding: Spacing.lg`(**12**)×2
 *     − 조상 `warnCard` 의 `padding: Spacing.lg`(12) + `borderWidth: 1` ×2 = **310px**.
 */
const AVAIL_PX = 310;
/** 같은 화면 이웃 셋 — 네 수가 다 다르고 이 줄이 가장 좁다. */
const LEAD_AVAIL_PX = 336;
const DISCLAIMER_AVAIL_PX = 328;
const INFO_AVAIL_PX = 318;

/** 백엔드가 「충분하다」고 보는 청산 건수 — 이 수가 글귀 안에 그대로 들어간다. */
const MIN_TRADES = 10;
/**
 * ★고객이 실제로 보는 갈래★ — 서버 원문(`paper_account.py`).
 * N 은 0~9 라 **한 자리**다(카드가 서는 회 = `n_closed < 10`) → 길이가 안 흔들린다.
 */
const SERVER_TEXT = '청산 0건 — 10건 이상 쌓여야 승률·손익비를 의미 있게 볼 수 있습니다.';
/** 서버 원문을 백엔드 소스에서 다시 확인할 때 쓰는 두 토막(f-string 이 쪼개 놨다). */
const SERVER_HEAD = '건 이상 쌓여야 ';
const SERVER_TAIL = '승률·손익비를 의미 있게 볼 수 있습니다.';
/** 화면이 든 대체 글귀 — 서버가 그 칸을 안 줄 때만 선다. */
const FALLBACK_TEXT = '청산 건수가 적어 승률·손익비를 단정할 수 없습니다.';

/** `.ai-team/measure-wrap-lines.py 310 11 …` 실측(글자폭). */
const SERVER_PX = { at100: 309.0, at115: 375.0, at130: 401.0, at145: 469.0 } as const;
const FALLBACK_PX = { at100: 231.0, at115: 280.0, at130: 301.0, at145: 351.0 } as const;

/** 실측 줄 수 — word·char 두 줄바꿈이 갈래·배율 전부에서 같은 수였다. */
const SERVER_LINES = { at100: 1, at115: 2, at130: 2, at145: 2 } as const;
const FALLBACK_LINES = { at100: 1, at115: 1, at130: 1, at145: 2 } as const;

/** 서버 갈래의 실측 둘째 줄 — 배율마다 갈린다(100% 는 둘째 줄이 없다). */
const SERVER_SECOND_LINE = {
  at115: '수 있습니다.',
  at130: '있게 볼 수 있습니다.',
  at145: '의미 있게 볼 수 있습니다.',
} as const;
/** 첫 줄만 읽으면 말이 끊기는 자리(145% 실측 첫 줄). */
const SERVER_FIRST_LINE_145 = '청산 0건 — 10건 이상 쌓여야 승률·손익비를';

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

describe('글귀가 화면에 없다 — 서버 원문을 백엔드에서 받아 잰다(§178)', () => {
  it('화면은 서버 칸을 그리고, 못 받은 회의 대체 글귀만 들고 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain(`{data.notice || '${FALLBACK_TEXT}'}`);
    // 서버 원문은 화면에 **없다** — 여기서 재면 틀린다.
    expect(code).not.toContain(SERVER_TAIL);
  });

  it('서버 원문을 백엔드 소스에서 확인했다 — 지어낸 문장이 아니다', () => {
    const py = src(BACKEND);
    expect(py).toContain(SERVER_HEAD);
    expect(py).toContain(SERVER_TAIL);
    expect(py).toContain(`MIN_TRADES_FOR_STATS = ${MIN_TRADES}`);
  });

  it('★카드가 서는 회에는 서버 칸이 빈 적이 없다 — 고객이 보는 것은 서버 갈래다★', () => {
    const py = src(BACKEND);
    // 같은 백엔드가 두 칸을 같은 수로 가른다 :: reliable 은 >=, notice 는 그 반대.
    expect(py).toContain('"reliable": n_closed >= MIN_TRADES_FOR_STATS');
    expect(py).toContain('if n_closed >= MIN_TRADES_FOR_STATS');
    // 화면은 `!data.reliable` 인 회에만 이 카드를 세운다.
    expect(src(SCREEN)).toContain('{!data.reliable && (');
  });

  it('두 갈래의 글자 수가 다르다 — 대체 글귀만 재면 틀린다', () => {
    expect(SERVER_TEXT.length).toBe(42);
    expect(FALLBACK_TEXT.length).toBe(29);
    expect(SERVER_TEXT).not.toBe(FALLBACK_TEXT);
  });

  it('제목은 «왜» 를 말하지 않는다 — 그래서 이 본문이 안 읽히면 이유가 0곳이 된다', () => {
    const code = src(SCREEN);
    expect(code).toContain('승률을 실력으로 읽지 마세요');
    expect('승률을 실력으로 읽지 마세요').not.toContain(String(MIN_TRADES));
    // 「몇 건이 더 쌓여야 하는가」는 본문에만 있다.
    expect(SERVER_TEXT).toContain(`${MIN_TRADES}건 이상`);
  });
});

describe('두 줄이 되는가를 갈래마다 따로 쟀다 — 한 줄이면 고칠 결함이 0건이다', () => {
  it('서버 갈래는 115% 부터 폭을 넘는다', () => {
    expect(SERVER_PX.at100).toBeLessThanOrEqual(AVAIL_PX);
    for (const k of ['at115', 'at130', 'at145'] as const) {
      expect(SERVER_PX[k], k).toBeGreaterThan(AVAIL_PX);
      expect(SERVER_LINES[k], k).toBe(2);
    }
  });

  it('★서버 갈래 100% 는 1px 차이다 — «기본 배율은 1줄» 을 단정하지 않는다(§178)★', () => {
    expect(AVAIL_PX - SERVER_PX.at100).toBe(1);
    // 글꼴 실측이 기기와 1~2% 어긋나면 기본 배율에서도 2줄이 된다.
    expect(SERVER_PX.at100 * 1.01).toBeGreaterThan(AVAIL_PX);
  });

  it('대체 갈래는 145% 에서만 두 줄이 된다 — 130% 까지는 결함이 0건이다', () => {
    for (const k of ['at100', 'at115', 'at130'] as const) {
      expect(FALLBACK_PX[k], k).toBeLessThanOrEqual(AVAIL_PX);
      expect(FALLBACK_LINES[k], k).toBe(1);
    }
    expect(FALLBACK_PX.at145).toBeGreaterThan(AVAIL_PX);
    expect(FALLBACK_LINES.at145).toBe(2);
  });

  it('두 갈래 다 셋째 줄은 없다 — 폭의 두 배를 안 넘는다', () => {
    expect(SERVER_PX.at145).toBeLessThan(AVAIL_PX * 2);
    expect(FALLBACK_PX.at145).toBeLessThan(AVAIL_PX * 2);
  });

  it('글자폭이 배율과 같이 커진다 — 재는 방향이 맞다', () => {
    for (const px of [SERVER_PX, FALLBACK_PX]) {
      expect(px.at100).toBeLessThan(px.at115);
      expect(px.at115).toBeLessThan(px.at130);
      expect(px.at130).toBeLessThan(px.at145);
    }
  });

  it('★폭은 이웃 세 한 벌을 베낀 것이 아니다 — 이 화면에서 가장 좁은 자리다★', () => {
    expect(AVAIL_PX).toBe(360 - 12 * 2 - (12 + 1) * 2);
    expect(AVAIL_PX).toBeLessThan(INFO_AVAIL_PX);
    expect(AVAIL_PX).toBeLessThan(DISCLAIMER_AVAIL_PX);
    expect(AVAIL_PX).toBeLessThan(LEAD_AVAIL_PX);
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 48 }}');
    // 조상이 padding 과 **테두리**를 같이 깎는다 — `disclaimer` 와 다른 점이다.
    const card = styleBlock(code, 'warnCard');
    expect(card).toContain('padding: Spacing.lg');
    expect(card).toContain('borderWidth: 1');
    expect(card).not.toContain('paddingHorizontal');
    expect(src('constants/colors.ts')).toContain('lg:  12,');
    // 이 줄 자신은 padding·테두리를 안 쓴다 — 그래서 310px 에서 더 깎이지 않는다.
    expect(styleBlock(code, STYLE)).not.toContain('padding');
    expect(styleBlock(code, STYLE)).not.toContain('borderWidth');
  });
});

describe('둘째 줄로 밀리는 것은 문장의 결론이다', () => {
  it('셋 다 서버 원문의 꼬리다', () => {
    for (const [k, line] of Object.entries(SERVER_SECOND_LINE)) {
      expect(SERVER_TEXT, k).toContain(line);
      expect(SERVER_TEXT.endsWith(line), k).toBe(true);
    }
  });

  it('배율이 오를수록 더 많이 밀린다', () => {
    expect(SERVER_SECOND_LINE.at115.length).toBeLessThan(SERVER_SECOND_LINE.at130.length);
    expect(SERVER_SECOND_LINE.at130.length).toBeLessThan(SERVER_SECOND_LINE.at145.length);
  });

  it('★첫 줄만 읽으면 «10건 이상 쌓여야» 에서 말이 끊긴다★', () => {
    expect(SERVER_TEXT.startsWith(SERVER_FIRST_LINE_145)).toBe(true);
    expect(`${SERVER_FIRST_LINE_145}${SERVER_SECOND_LINE.at145}`.replace(/\s/g, '')).toBe(
      SERVER_TEXT.replace(/\s/g, ''),
    );
    // 서술어가 통째로 둘째 줄에 있다 — 첫 줄에는 「볼 수 있습니다」가 0글자다.
    expect(SERVER_FIRST_LINE_145).not.toContain('볼 수 있습니다');
  });
});

describe('고치기 전 비가 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_PERFORMANCE_WARN_LINE_HEIGHTS).toEqual({ warnBody: 18 });
  });

  it('같은 화면 이웃 세 한 벌과 섞이지 않았다 — 각자 재고 각자 적는다', () => {
    for (const set of [
      PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS,
      PAPER_PERFORMANCE_INFO_LINE_HEIGHTS,
      PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS,
    ]) {
      expect(set).not.toHaveProperty(STYLE);
    }
    for (const name of ['lead', 'infoText', 'disclaimerText']) {
      expect(PAPER_PERFORMANCE_WARN_LINE_HEIGHTS).not.toHaveProperty(name);
    }
  });

  it('글자 크기가 11 이라 비가 1.636 이다 — 이웃들(1.60)과 또 다르다', () => {
    expect(src('constants/colors.ts')).toContain('xs:  11,');
    expect(styleBlock(src(SCREEN), STYLE)).toContain('fontSize: FontSize.xs');
    expect(PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody / FONT_SIZE).toBeCloseTo(1.636, 3);
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    expect(PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody / FONT_SIZE).toBeGreaterThanOrEqual(
      KO_MIN_RATIO,
    );
  });

  it('★115% 는 두 줄이 되지만 비가 1.423 이라 아직 넉넉하다 — 결함이라 적지 않는다(§178)★', () => {
    const ratio = PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody / (FONT_SIZE * SCALE_115);
    expect(ratio).toBeCloseTo(1.423, 2);
    expect(ratio).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(SERVER_LINES.at115).toBe(2);
  });

  it('130% 부터 줄상자보다 좁아진다 — 145% 를 기다리지 않고 붙기 시작한다', () => {
    for (const scale of [SCALE_130, SCALE_145]) {
      const ratio = PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody / (FONT_SIZE * scale);
      expect(ratio, `@${scale}`).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 여기는 거기까지는 아니다(본 대로만 적는다 §178).
      expect(ratio, `@${scale}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    for (const scale of [SCALE_115, SCALE_130, SCALE_145]) {
      const fixed = scaledLineHeight(PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody, scale);
      expect(fixed / (FONT_SIZE * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 계산을 화면이 부른다 — 배선을 빠뜨리면 줄이 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { width, fontScale } = useWindowDimensions();');
    expect(code).toContain('paperPerformanceWarnLineHeight');
  });

  it('부르는 자리가 하나다 — 그 수를 못 박는다', () => {
    const code = src(SCREEN);
    expect(code.split(`styles.${STYLE},`).length - 1, STYLE).toBe(STYLE_USES);
  });

  it('그 하나가 배선되어 있다', () => {
    const code = src(SCREEN);
    const wired = code.split('PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody,').length - 1;
    expect(wired).toBe(STYLE_USES);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    expect(styleBlock(src(SCREEN), STYLE)).not.toContain('lineHeight');
  });

  it('같은 화면 이웃 배선을 건드리지 않았다 — `lead` 하나 · 파란 상자 둘 · 맨 아랫줄 하나', () => {
    const code = src(SCREEN);
    expect(code.split('PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS.lead,').length - 1).toBe(1);
    expect(code.split('PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText,').length - 1).toBe(2);
    expect(
      code.split('PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText,').length - 1,
    ).toBe(1);
  });
});
