import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PREVIEW_CHART_NOTE_LINE_HEIGHT } from './previewChartNoteLineHeight';
import { PORTFOLIO_FOOTNOTE_LINE_HEIGHT } from './portfolioFootnoteLineHeight';
import {
  PAPER_CURVE_AXIS_LINE_HEIGHTS,
  PAPER_CURVE_EMPTY_LINE_HEIGHTS,
} from './paperCurveNoteLineHeights';

/**
 * ★큰글씨 고객이 «종가선이 임계가에 닿지 않아도 진입할 수 있다» 를 붙은 채로 받는다★
 *
 * 예약매매 [30일 미리보기]의 종가 선 그래프 아래 한 줄은, 그 그림이 **말하지 않는
 * 것**을 말하는 유일한 자리다. 판정은 일중 고·저로 하는데 그림에는 종가밖에 없으므로,
 * 이 줄이 안 읽히면 고객은 선과 임계가 점선을 눈으로 견주어 멀쩡한 결과를 **버그로
 * 읽고 조건을 고친다**.
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⓐ 글귀를 지어내지 않았다 — 컴포넌트 소스에서 네 갈래를 그대로 확인한다.
 *   ⓑ ★폭을 컴포넌트 자신이 정한다★ — 조상 패딩을 빼는 셈이 여기서는 틀린 셈이다.
 *   ⓒ 그 줄이 **실제로 여러 줄이 되는가** — 갈래·배율마다 따로(한 줄이면 결함 0건).
 *   ⓓ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⓔ **컴포넌트가 그 계산을 부르는가** — 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *   ⓕ 이 컴포넌트의 `lineHeight` 가 이제 **0건**인가 — 새 자리가 생기면 여기가 깨진다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

const CHART = 'src/ui/PreviewPriceChart.tsx';
const CALLER = 'app/scheduled-new.tsx';
const STYLE = 'note';
/** 그 이름을 쓰는 자리는 **하나**다 — 늘어나면 이 수가 먼저 깨져야 한다. */
const STYLE_USES = 1;
/** 이 자리는 `FontSize` 토큰을 안 쓰고 숫자 10 을 그대로 적는다. */
const FONT_SIZE = 10;

/**
 * ★폭은 조상이 아니라 컴포넌트 ★자신★ 이 정한다★
 * 뿌리가 `onLayout` 으로 **제가 놓인 자리**를 재고 `W = width ?? slotW` 다.
 * 부르는 자리가 `width` 를 안 넘기므로 360dp 기기에서 카드 안쪽 **306px** 이 그대로 온다.
 */
const AVAIL_PX = 306;
/** 같은 화면의 카드 안쪽 — 이제 이 컴포넌트의 폭과 **같은 수**다. */
const CARD_INNER_PX = 306;
/** 종전 셈(`window.width - 32`) — 카드보다 22px 넓어 오른쪽 가격 눈금이 밖으로 나갔다. */
const OLD_AVAIL_PX = 328;

/** 네 갈래 글귀 — 컴포넌트가 조건으로 이어 붙이는 그대로다. */
const HEAD =
  '거래일 · 선은 종가이고 점은 시뮬레이션 체결가입니다. 진입·청산 판정은 일중 고·저로 하므로 종가선이 임계가에 닿지 않아도 진입할 수 있습니다.';
const HOLD_TAIL = ' 색이 진한 구간이 보유 기간입니다.';
const THR_TAIL = ' 임계가는 이 기간 값 범위 밖이라 선을 그리지 않았습니다.';
const TEXT_BASE = `30${HEAD}`;
const TEXT_HOLD = `${TEXT_BASE}${HOLD_TAIL}`;
const TEXT_ALL = `${TEXT_HOLD}${THR_TAIL}`;
/** 거래일 수가 한 자리인 회 — 기본 꼴보다 한 글자 짧다. */
const TEXT_SHORT = `2${HEAD}`;

/** `.ai-team/measure-wrap-lines.py 328 10 …` 실측(글자폭). */
const PX_BASE = { at100: 587.0, at115: 728.0, at130: 791.0, at145: 849.0 } as const;
const PX_HOLD = { at100: 725.0, at115: 900.0, at130: 977.0, at145: 1049.0 } as const;
const PX_ALL = { at100: 952.0, at115: 1183.0, at130: 1283.0, at145: 1378.0 } as const;
const PX_SHORT = { at100: 582.0, at115: 722.0, at130: 784.0, at145: 842.0 } as const;

/**
 * 실측 줄 수 — `.ai-team/measure-wrap-lines.py 306 10 …` 를 다시 돌린 값이다(폭이 328 →
 * 306 으로 바뀌었으므로 328 때 수를 그대로 두면 틀린다).
 * ★§178 — word 와 char 가 갈리는 칸이 둘 있다★ 306px 에서는 보유 갈래 115%(word 4 ·
 * char 3)와 전체 갈래 115%(word 5 · char 4)가 서로 다르다. 안드로이드 실제 줄바꿈은 그
 * 둘 사이라 **작은 쪽(char)** 을 적는다 — 「적어도 이만큼」이 이 파일이 재는 것이다.
 */
const LINES_BASE = { at100: 2, at115: 3, at130: 3, at145: 3 } as const;
const LINES_HOLD = { at100: 3, at115: 3, at130: 4, at145: 4 } as const;
const LINES_ALL = { at100: 4, at115: 4, at130: 5, at145: 5 } as const;
const LINES_SHORT = { at100: 2, at115: 3, at130: 3, at145: 3 } as const;
/** 위 둘의 word 쪽 수 — 갈리는 칸이 있다는 사실 자체를 못 박는다. */
const LINES_WORD_115 = { hold: 4, all: 5 } as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** `name: { … }` 블록을 중괄호를 세어 잘라 온다. */
function styleBlock(code: string, name: string): string {
  const at = code.indexOf(`${name}: {`);
  if (at < 0) throw new Error(`${name} 스타일 블록을 못 찾았다`);
  let i = code.indexOf('{', at);
  let depth = 0;
  for (; i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    else if (code[i] === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(at, i + 1);
    }
  }
  throw new Error(`${name} 블록이 닫히는 곳을 못 찾았다`);
}

describe('글귀를 지어내지 않았다 — 컴포넌트 소스에서 네 갈래를 확인한다', () => {
  it('머리 문장과 두 꼬리가 소스에 그대로 있다', () => {
    const code = src(CHART);
    expect(code).toContain('거래일 · 선은 종가이고 점은 시뮬레이션 체결가입니다.');
    expect(code).toContain('고·저로 하므로 종가선이 임계가에 닿지 않아도 진입할 수 있습니다.');
    expect(code).toContain(HOLD_TAIL.trimStart());
    expect(code).toContain(THR_TAIL.trimStart());
  });

  it('두 꼬리는 조건으로만 붙는다 — 그래서 갈래가 넷이다', () => {
    const code = src(CHART);
    expect(code).toContain("{holdLine !== '' ?");
    expect(code).toContain('{thr !== null && !thrInView');
  });

  it('★이 줄이 없으면 «판정은 종가가 아니다» 를 말하는 자리가 0곳이 된다★', () => {
    const code = src(CHART);
    // 그리는 몸통에서 「일중」을 적는 곳은 이 한 줄뿐이다(머리주석은 고객이 못 본다).
    const body = code.slice(code.indexOf('export default function'));
    expect(body.split('일중').length - 1).toBe(1);
    // 그림에 일중 고·저가 없다는 사실도 머리주석이 못 박는다.
    expect(code).toContain('종가밖에 없다');
  });

  it('네 갈래의 글자 수가 서로 다르다 — 한 갈래만 재면 틀린다', () => {
    expect(TEXT_BASE.length).toBe(83);
    expect(TEXT_HOLD.length).toBe(103);
    expect(TEXT_ALL.length).toBe(136);
    expect(TEXT_SHORT.length).toBe(82);
  });
});

describe('★폭을 컴포넌트 자신이 정한다 — 조상 패딩을 빼는 셈이 여기서는 틀린 셈이다★', () => {
  it('★뿌리가 제가 놓인 자리를 잰다 — 창 폭에서 조상 여백을 짐작해 빼지 않는다★', () => {
    const code = src(CHART);
    expect(code).toContain('const W = width ?? slotW;');
    expect(code).toContain('onLayout={onLayout}');
    expect(code).toContain('setSlotW((prev) => (prev === w ? prev : w));');
    // 창 폭을 읽던 자리가 **0곳**이다 — 남아 있으면 22px 이 되살아난다.
    // (`useWindowDimensions` 는 배율용이라 그대로 있다 — 폭으로는 안 쓴다.)
    expect(code).not.toContain('Dimensions.get(');
  });

  it('잰 폭이 없는 첫 프레임에는 안 그린다 — 틀린 폭으로 한 번 그렸다 고치지 않는다', () => {
    const code = src(CHART);
    expect(code).toContain('if (W <= 40) return <View onLayout={onLayout} />;');
  });

  it('뿌리에 폭을 박지 않는다 — 박으면 화면이 좁아져도 안 줄어든다', () => {
    const code = src(CHART);
    expect(code).toContain('<View style={width === undefined ? undefined : { width }}');
    expect(code).not.toContain('<View style={{ width: W }}>');
  });

  it('부르는 자리가 `width` 를 넘기지 않는다 — 넘기기 시작하면 이 수가 먼저 깨진다', () => {
    const call = src(CALLER);
    const at = call.indexOf('<PreviewPriceChart');
    expect(at).toBeGreaterThan(-1);
    const tag = call.slice(at, call.indexOf('/>', at));
    expect(tag).not.toContain('width=');
  });

  it('이 줄 자신은 가로 여백이 없다 — 328 에서 더 깎이지 않는다', () => {
    const block = styleBlock(src(CHART), STYLE);
    expect(block).toContain('paddingTop: 6');
    expect(block).not.toContain('paddingHorizontal');
    expect(block).not.toContain('marginHorizontal');
    expect(block).not.toContain('borderWidth');
  });

  it('★이제 컴포넌트 폭이 카드 안쪽과 같다 — 오른쪽 가격 눈금이 카드 안에 선다★', () => {
    const call = src(CALLER);
    expect(call).toContain('paddingHorizontal: 14');
    const card = styleBlock(call, 'previewCard');
    expect(card).toContain('padding: 12');
    expect(card).toContain('borderWidth: 1');
    // 360dp :: 화면 14 × 2 + 카드 (12 + 테두리 1) × 2 = 54 를 깎은 306 이 그림의 자리다.
    expect(CARD_INNER_PX).toBe(360 - 14 * 2 - (12 + 1) * 2);
    expect(AVAIL_PX).toBe(CARD_INNER_PX);
    // 종전 셈은 16 × 2 만 깎아 22px 을 넘었다 — 그 수가 이 항목이 고친 것이다.
    expect(OLD_AVAIL_PX).toBe(360 - 32);
    expect(OLD_AVAIL_PX - CARD_INNER_PX).toBe(22);
  });

  it('★눈금 글자가 서는 x 가 폭 안쪽이다 — 폭이 맞아야 이 셈이 뜻을 가진다★', () => {
    const code = src(CHART);
    // 눈금은 `PAD_L + innerW + 4` 에 서고 `innerW = W - PAD_L - padR` 다 — 즉 W 안이다.
    expect(code).toContain('x={PAD_L + innerW + 4}');
    expect(code).toContain('const innerW = Math.max(W - PAD_L - padR, 1);');
    expect(code).toContain('const padR = axisPadRight(tickLabels, W);');
  });

  it('이웃 한 벌들을 베낀 값이 아니다 — 이 이름이 그 벌에 0곳 있다', () => {
    expect(PAPER_CURVE_AXIS_LINE_HEIGHTS).not.toHaveProperty(STYLE);
    expect(PAPER_CURVE_EMPTY_LINE_HEIGHTS).not.toHaveProperty(STYLE);
    // 포트폴리오 맨 아랫줄도 328px 이지만 fs 11 자리라 밑수가 다르다.
    expect(PORTFOLIO_FOOTNOTE_LINE_HEIGHT).not.toBe(PREVIEW_CHART_NOTE_LINE_HEIGHT);
  });
});

describe('여러 줄이 되는가를 네 갈래 각각 쟀다 — 한 줄이면 고칠 결함이 0건이다', () => {
  it('네 갈래 다 기본 배율에서 이미 폭을 넘는다 — 「배율을 올려야 쪼개지는」 자리가 아니다', () => {
    for (const px of [PX_BASE, PX_HOLD, PX_ALL, PX_SHORT]) {
      expect(px.at100).toBeGreaterThan(AVAIL_PX);
    }
    for (const lines of [LINES_BASE, LINES_HOLD, LINES_ALL, LINES_SHORT]) {
      expect(lines.at100).toBeGreaterThanOrEqual(2);
    }
  });

  it('줄 높이가 깨지는 130%·145% 에서 네 갈래 다 여러 줄이다', () => {
    for (const lines of [LINES_BASE, LINES_HOLD, LINES_ALL, LINES_SHORT]) {
      expect(lines.at130).toBeGreaterThanOrEqual(2);
      expect(lines.at145).toBeGreaterThanOrEqual(2);
    }
  });

  it('꼬리가 붙는 갈래는 줄이 더 늘어난다 — 가장 긴 갈래가 145% 에 다섯 줄이다', () => {
    expect(LINES_HOLD.at145).toBeGreaterThan(LINES_BASE.at145);
    expect(LINES_ALL.at145).toBeGreaterThan(LINES_HOLD.at145);
    expect(LINES_ALL.at145).toBe(5);
  });

  it('★word 와 char 가 갈리는 칸이 둘이다 — 작은 쪽을 적었다(§178)★', () => {
    expect(LINES_WORD_115.hold).toBe(LINES_HOLD.at115 + 1);
    expect(LINES_WORD_115.all).toBe(LINES_ALL.at115 + 1);
  });

  it('거래일이 한 자리인 회도 같은 갈림이다 — 한 글자 차이로 줄 수가 안 바뀐다', () => {
    expect(LINES_SHORT).toEqual(LINES_BASE);
    expect(PX_SHORT.at100).toBeLessThan(PX_BASE.at100);
  });

  it('글자폭이 배율과 같이 커진다 — 재는 방향이 맞다', () => {
    for (const px of [PX_BASE, PX_HOLD, PX_ALL, PX_SHORT]) {
      expect(px.at100).toBeLessThan(px.at115);
      expect(px.at115).toBeLessThan(px.at130);
      expect(px.at130).toBeLessThan(px.at145);
    }
  });

  it('줄 수가 폭 셈과 어긋나지 않는다 — 글자폭을 폭으로 나눈 수보다 작지 않다', () => {
    const pairs = [
      [PX_BASE, LINES_BASE],
      [PX_HOLD, LINES_HOLD],
      [PX_ALL, LINES_ALL],
      [PX_SHORT, LINES_SHORT],
    ] as const;
    for (const [px, lines] of pairs) {
      for (const k of ['at100', 'at115', 'at130', 'at145'] as const) {
        expect(lines[k], k).toBeGreaterThanOrEqual(Math.ceil(px[k] / AVAIL_PX));
      }
    }
  });
});

describe('고치기 전 비가 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PREVIEW_CHART_NOTE_LINE_HEIGHT).toBe(15);
  });

  it('글자 크기가 10 이라 밑수가 정확히 1.5000 이다', () => {
    expect(styleBlock(src(CHART), STYLE)).toContain('fontSize: 10');
    expect(PREVIEW_CHART_NOTE_LINE_HEIGHT / FONT_SIZE).toBeCloseTo(1.5, 6);
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    expect(PREVIEW_CHART_NOTE_LINE_HEIGHT / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('★115% 는 1.3043 으로 아직 1.3 을 지킨다 — 그 배율에서 붙는다고 적지 않았다(§178)★', () => {
    const ratio = PREVIEW_CHART_NOTE_LINE_HEIGHT / (FONT_SIZE * SCALE_115);
    expect(ratio).toBeCloseTo(1.3043, 3);
    expect(ratio).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('130% 부터 줄상자보다 좁아진다 — 145% 를 기다리지 않고 붙기 시작한다', () => {
    for (const scale of [SCALE_130, SCALE_145]) {
      const ratio = PREVIEW_CHART_NOTE_LINE_HEIGHT / (FONT_SIZE * scale);
      expect(ratio, `@${scale}`).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 여기는 거기까지는 아니다(본 대로만 적는다 §178).
      expect(ratio, `@${scale}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('145% 환산비가 1.0345 다 — 「잘린다」가 아니라 「붙는다」로 적은 근거', () => {
    expect(PREVIEW_CHART_NOTE_LINE_HEIGHT / (FONT_SIZE * SCALE_145)).toBeCloseTo(1.0345, 3);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    for (const scale of [SCALE_115, SCALE_130, SCALE_145]) {
      const fixed = scaledLineHeight(PREVIEW_CHART_NOTE_LINE_HEIGHT, scale);
      expect(fixed / (FONT_SIZE * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    expect(scaledLineHeight(PREVIEW_CHART_NOTE_LINE_HEIGHT, 1)).toBe(
      PREVIEW_CHART_NOTE_LINE_HEIGHT,
    );
    expect(scaledLineHeight(PREVIEW_CHART_NOTE_LINE_HEIGHT, 0.85)).toBe(
      PREVIEW_CHART_NOTE_LINE_HEIGHT,
    );
  });
});

describe('그 계산을 컴포넌트가 부른다 — 배선을 빠뜨리면 줄이 그대로 붙는다', () => {
  it('컴포넌트가 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(CHART);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('previewChartNoteLineHeight');
  });

  it('★훅 넷이 전부 이른 반환보다 위다 — 훅은 조건 뒤에 올 수 없다★', () => {
    const code = src(CHART);
    const returnAt = code.indexOf('if (!usable) return null;');
    expect(returnAt).toBeGreaterThan(-1);
    for (const hook of ['React.useState(0)', 'React.useCallback(', 'useWindowDimensions()']) {
      const at = code.indexOf(hook);
      expect(at, hook).toBeGreaterThan(-1);
      expect(at, hook).toBeLessThan(returnAt);
    }
  });

  it('부르는 자리가 하나고 그 하나가 배선되어 있다', () => {
    const code = src(CHART);
    expect(code.split(`styles.${STYLE},`).length - 1).toBe(STYLE_USES);
    expect(code.split('PREVIEW_CHART_NOTE_LINE_HEIGHT, fontScale').length - 1).toBe(STYLE_USES);
  });

  it('★이 컴포넌트의 StyleSheet 에 `lineHeight` 가 0건이다 — 새 자리가 생기면 여기가 깨진다★', () => {
    const code = src(CHART);
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    expect(sheet).not.toContain('lineHeight');
  });

  it('줄을 잘라 숨기지 않는다 — `numberOfLines` 가 0건이라 아래로 늘어난다', () => {
    expect(src(CHART)).not.toContain('numberOfLines');
  });

  it('배율과 같이 커지던 이웃 둘은 0줄 건드리지 않았다', () => {
    const code = src(CHART);
    // 날짜 줄과 SVG 눈금에는 `lineHeight` 가 애초에 없어 RN 기본값으로 같이 커진다.
    expect(code).toContain('dateText: { color: Colors.textMuted, fontSize: 9 }');
    expect(code).toContain('fontSize={9}');
  });
});
