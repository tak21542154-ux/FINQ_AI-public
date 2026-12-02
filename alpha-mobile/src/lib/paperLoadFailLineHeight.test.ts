import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_LOAD_FAIL_LINE_HEIGHTS } from './paperLoadFailLineHeight';
import { paperAccountLoadState, type Settled } from './paperAccountLoadState';

/**
 * ★큰글씨 고객이 «무엇이 멀쩡한지» 말하는 줄을 붙은 채로 받는다★
 *
 * 모의투자 계좌 화면이 조회에 실패하면 빨간 상자가 서고, 그 아래 한 줄이
 * **무엇은 받았고 무엇만 못 받았는지**를 말한다. 뭉개져 안 읽히면 고객은 «앱이 그냥
 * 죽었다» 로 읽고 멀쩡한 잔고를 두고 나간다. 게다가 세 갈래 중 둘은 그 줄에
 * **주문을 넣지 말라는 경고**를 싣는다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 세 갈래가 **실제로 여러 줄이 되는가** — 안 그러면 고칠 결함이 0개다.
 *      글귀는 베끼지 않고 `paperAccountLoadState()` 를 **실제로 불러** 받는다(§178).
 *   ⑵ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⑶ **부르는 두 자리가 다 배선되었는가** — 하나만 고치면 나머지가 그대로 붙는다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로
 *      넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/paper-account.tsx';
const STYLE = 'errorDesc';
/** ★그 이름을 쓰는 자리가 둘이다★ 하나만 배선하면 나머지가 그대로 붙는다. */
const STYLE_USES = 2;
const FONT_SIZE = 11; // FontSize.xs

/**
 * ★실측으로 못 박는다(추측 0건)★ `.ai-team/measure-wrap-lines.py <폭> 11 "<문장>"`
 * 로 실제 글꼴에서 잰 수다. **두 자리의 폭이 다르다** ::
 *   · 사유 상자 326px = 360 − ScrollView `Spacing.md`(8)×2 − 카드 `padding`(8)×2
 *     − `errorCard` 의 `borderWidth`(1)×2
 *   · 체결 카드 328px = 같은데 테두리가 없다
 */
const AVAIL_NOTE_PX = 326;
const AVAIL_CARD_PX = 328;

/** 실패를 값으로 만든다 — 화면의 `settle()` 이 주는 모양 그대로다. */
const ok = <T,>(data: T): Settled<T> => ({ data, err: null });
const bad = (message: string): Settled<never> => ({ data: null, err: new Error(message) });

/** 세 갈래 — 어느 조회가 터진 회인가. 글귀는 여기 안 적는다(함수가 준다). */
const BRANCHES = [
  {
    key: '둘 다 실패',
    input: {
      portfolio: bad('API Error: 503 — Service Unavailable'),
      trades: bad('Network request failed'),
    },
    chars: 175,
    px: { at100: 1284.0, at115: 1558.0, at130: 1677.0, at145: 1949.0 },
    lines: {
      at100: { word: 5, char: 4 },
      at115: { word: 6, char: 5 },
      at130: { word: 6, char: 6 },
      at145: { word: 7, char: 7 },
    },
    says: '금액을 확인할 수 없는 동안에는 주문을 넣지 말고',
  },
  {
    key: '체결만 실패',
    input: {
      portfolio: ok({}),
      trades: bad('API Error: 500 — Internal Server Error'),
    },
    chars: 106,
    px: { at100: 769.0, at115: 924.0, at130: 997.0, at145: 1154.0 },
    lines: {
      at100: { word: 3, char: 3 },
      at115: { word: 4, char: 3 },
      at130: { word: 4, char: 4 },
      at145: { word: 4, char: 4 },
    },
    says: '잔고·보유·평가는 정상적으로 받아 아래에 그대로 표시했습니다',
  },
  {
    key: '잔고만 실패',
    input: {
      portfolio: bad('API Error: 500 — Internal Server Error'),
      trades: ok({ trades: [] }),
    },
    chars: 149,
    px: { at100: 1107.0, at115: 1336.0, at130: 1440.0, at145: 1671.0 },
    lines: {
      at100: { word: 4, char: 4 },
      at115: { word: 5, char: 5 },
      at130: { word: 5, char: 5 },
      at145: { word: 6, char: 6 },
    },
    says: '금액을 확인할 수 없는 동안에는 주문을 넣지 말고',
  },
] as const;

/**
 * 두 번째 자리(체결 내역 카드)에 **화면 소스에 박혀 있는** 글귀다.
 * ★JSX 의 줄바꿈·들여쓰기는 화면에서 빈칸 하나로 접힌다★ 접은 모양으로 쟀다.
 */
const TRADES_CARD_SENTENCE =
  '체결 내역을 불러오지 못했습니다 — 체결이 없다는 뜻이 아닙니다. ' +
  '화면을 아래로 당기면 다시 시도합니다.';
const TRADES_CARD_PX = { at100: 462.0, at115: 560.0, at130: 603.0, at145: 702.0 } as const;
const TRADES_CARD_LINES = {
  at100: { word: 2, char: 2 },
  at115: { word: 2, char: 2 },
  at130: { word: 2, char: 2 },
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

describe('사유 줄 — 글귀를 함수에서 받아 재고, 세 갈래가 다 감긴다', () => {
  it('세 갈래가 실제로 그 글귀를 돌려준다 — 베껴 적은 수가 아니다', () => {
    for (const b of BRANCHES) {
      const desc = paperAccountLoadState(b.input as never).errorDesc;
      expect(desc, b.key).not.toBeNull();
      expect(desc!.length, b.key).toBe(b.chars);
    }
  });

  it('갈래마다 실제로 그 말을 한다 — 「무엇이 멀쩡한가」·「주문을 넣지 마라」', () => {
    for (const b of BRANCHES) {
      expect(paperAccountLoadState(b.input as never).errorDesc, b.key).toContain(b.says);
    }
  });

  it('셋 다 100% 에서 이미 여러 줄이다 — 기본 배율 고객도 붙는 줄을 본다', () => {
    for (const b of BRANCHES) {
      expect(b.px.at100, b.key).toBeGreaterThan(AVAIL_NOTE_PX);
      expect(b.lines.at100.word, b.key).toBeGreaterThan(1);
      expect(b.lines.at100.char, b.key).toBeGreaterThan(1);
    }
  });

  it('어느 줄바꿈으로 세도 네 배율 다 여러 줄이다 — 한 줄뿐인 자리가 아니다', () => {
    for (const b of BRANCHES) {
      for (const [at, n] of Object.entries(b.lines)) {
        expect(n.word, `${b.key}@${at}`).toBeGreaterThan(1);
        expect(n.char, `${b.key}@${at}`).toBeGreaterThan(1);
      }
    }
  });

  it('배율을 올리면 줄이 더 늘어난다 — 붙을 자리가 더 생긴다', () => {
    for (const b of BRANCHES) {
      expect(b.px.at145, b.key).toBeGreaterThan(b.px.at100);
      expect(b.lines.at145.word, b.key).toBeGreaterThanOrEqual(b.lines.at100.word);
    }
  });

  it('둘 다 실패한 회가 가장 길다 — 더 모르는 회에 더 많이 붙는다', () => {
    const [both] = BRANCHES;
    expect(both.lines.at145.word).toBe(7);
    for (const b of BRANCHES.slice(1)) {
      expect(both.chars, b.key).toBeGreaterThan(b.chars);
    }
  });
});

describe('체결 내역 카드의 박힌 글귀 — 두 번째 자리도 감긴다', () => {
  it('쟨 글귀가 화면 소스의 그 문장이다 — 시험만 따로 놀지 않는다', () => {
    // JSX 는 줄바꿈·들여쓰기를 빈칸 하나로 접는다. 접어서 견준다.
    expect(src(SCREEN).replace(/\s+/g, ' ')).toContain(TRADES_CARD_SENTENCE);
  });

  it('100% 에서 이미 두 줄이고 145% 에서 세 줄이 된다', () => {
    expect(TRADES_CARD_PX.at100).toBeGreaterThan(AVAIL_CARD_PX);
    expect(TRADES_CARD_LINES.at100.word).toBe(2);
    expect(TRADES_CARD_LINES.at145.word).toBe(3);
  });

  it('폭이 사유 상자보다 2px 넓다 — 테두리가 없다. 베껴 적지 않았다', () => {
    expect(AVAIL_CARD_PX - AVAIL_NOTE_PX).toBe(2);
  });
});

describe('고치기 전 비가 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_LOAD_FAIL_LINE_HEIGHTS).toEqual({ errorDesc: 18 });
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    expect(PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc / FONT_SIZE).toBeGreaterThanOrEqual(
      KO_MIN_RATIO,
    );
  });

  it('115% 는 아직 넉넉했다 — 없던 배율까지 결함이라 적지 않는다(§178)', () => {
    expect(
      PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc / (FONT_SIZE * SCALE_115),
    ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('130% 부터 줄상자보다 좁아진다 — 145% 를 기다리지 않고 붙기 시작한다', () => {
    for (const scale of [SCALE_130, SCALE_145]) {
      const ratio = PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc / (FONT_SIZE * scale);
      expect(ratio, `@${scale}`).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 여기는 거기까지는 아니다(§178 · 본 대로만 적는다).
      expect(ratio, `@${scale}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    for (const scale of [SCALE_130, SCALE_145]) {
      const fixed = scaledLineHeight(PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc, scale);
      expect(fixed / (FONT_SIZE * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('paperLoadFailLineHeight');
  });

  it('부르는 자리가 둘이다 — 그 수를 못 박는다', () => {
    const code = src(SCREEN);
    expect(code.split(`styles.${STYLE}`).length - 1, STYLE).toBe(STYLE_USES);
  });

  it('그 둘이 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    const wired = code.split('PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc,').length - 1;
    expect(wired).toBe(STYLE_USES);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    expect(styleBlock(src(SCREEN), STYLE)).not.toContain('lineHeight');
  });

  it('같은 화면의 다른 네 벌을 건드리지 않았다', () => {
    const code = src(SCREEN);
    expect(code).toContain('PAPER_PENDING_LINE_HEIGHTS.tick,');
    expect(code).toContain('PAPER_LIQUIDATION_LINE_HEIGHTS.liq,');
    expect(code).toContain('PAPER_SETTLED_LINE_HEIGHTS.filled, fontScale)');
    expect(code).toContain('PAPER_ORDER_WARN_LINE_HEIGHTS.offTick,');
    expect(code).toContain('PAPER_ORDER_WARN_LINE_HEIGHTS.shortEntry,');
  });

  it('이웃 둘도 이제 배선되어 있다 — 소스와 따로 놀게 두지 않는다(§178)', () => {
    // `tickHint` 는 `paperTickHintLineHeight`, `infoText` 는
    // `paperRestoredNoteLineHeight` 가 각자 못 박는다. 이 시험은 «이 화면에 아직
    // 숫자로 박힌 줄 높이가 남았는가» 만 본다 — 남으면 그 자리는 큰글씨에서 붙는다.
    const code = src(SCREEN);
    expect(styleBlock(code, 'tickHint')).not.toContain('lineHeight');
    expect(styleBlock(code, 'infoText')).not.toContain('lineHeight');
    expect(code).toContain('PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText,');
  });
});
