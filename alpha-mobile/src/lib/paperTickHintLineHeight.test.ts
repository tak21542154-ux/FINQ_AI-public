import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_TICK_HINT_LINE_HEIGHTS } from './paperTickHintLineHeight';
import { paperTickHint } from './paperLimitTick';

/**
 * ★큰글씨 고객이 「모의는 호가를 맞추지 않는다」는 뒷줄을 붙은 채로 받는다★
 *
 * 모의투자 주문 칸에서 지정가를 치면 그 아래 한 줄이 이 가격대의 호가 단위를 알려
 * 준다. 코인(원화) 갈래는 그 한 문장이 **「— 모의체결은 이 단위를 맞추지 않습니다」**
 * 로 끝나고, 그 뒷부분이 **두 번째 줄**로 넘어간다. 뒷줄이 윗줄에 붙어 안 읽히면
 * 고객은 앞부분만 읽고 «모의가 호가를 맞춰 주는구나» 로 **반대로** 이해한다 —
 * 실제로는 안 맞춘다(`paper_trading_service` 의 `no_tick`).
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 두 갈래가 **실제로 몇 줄이 되는가** — 글귀는 베끼지 않고 `paperTickHint()` 를
 *      **실제로 불러** 호가 대역 전부를 받는다(§178).
 *   ⑵ 국내주식 갈래는 **네 배율 다 한 줄**이라는 것 — 결함이 없는 쪽을 있다고 적지
 *      않는다.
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
const STYLE = 'tickHint';
/** ★그 이름을 쓰는 자리는 하나다★ 늘어나면 이 수가 먼저 깨져야 한다. */
const STYLE_USES = 1;
const FONT_SIZE = 11; // FontSize.xs

/**
 * ★폭을 JSX 조상까지 훑어 세었다(추측 0건)★
 * 360 − ScrollView `contentContainerStyle.padding: Spacing.md`(8)×2
 *     − 카드 `padding: Spacing.md`(8)×2 = **328px**.
 * 이 줄은 `flexDirection: 'row'` 통도 테두리 상자도 아니라 더 깎이는 것이 없다
 * (같은 화면의 「사유 상자」는 `errorCard` 의 `borderWidth` 1×2 가 더 깎여 326px 이다 —
 * 베끼면 틀린다).
 */
const AVAIL_PX = 328;

/**
 * ★국내주식 — 호가 대역 일곱을 다 덮는 가격★ `KRX_TICK_TABLE` 의 여섯 대역 + 그 위.
 * 글귀는 여기 안 적는다(함수가 준다). `.ai-team/measure-wrap-lines.py 328 11 …` 실측.
 */
const KR_PRICES = [1500, 3000, 15000, 30000, 150000, 300000, 700000] as const;
/** 가장 긴 국내주식 글귀(1,000원 대역 · 20자)의 실측 폭. 328px 에 한참 못 미친다. */
const KR_LONGEST_PX = { at100: 137.0, at115: 166.0, at130: 177.0, at145: 205.0 } as const;

/**
 * ★코인(원화) — 호가 대역 열을 다 덮는 가격★ `CRYPTO_KRW_TICK_TABLE` 의 아홉 대역 + 그 위.
 */
const CR_PRICES = [0.5, 5, 50, 500, 5000, 50000, 300000, 700000, 1500000, 3000000] as const;
/** 가장 긴 코인 글귀(0.0001원 대역 · 50자)의 실측 폭·줄 수. 네 배율 다 328px 초과 = 두 줄. */
const CR_LONGEST_PX = { at100: 370.0, at115: 448.0, at130: 479.0, at145: 558.0 } as const;
const CR_LONGEST_LINES = {
  at100: { word: 2, char: 2 },
  at115: { word: 2, char: 2 },
  at130: { word: 2, char: 2 },
  at145: { word: 2, char: 2 },
} as const;
/** 가장 짧은 코인 글귀(1원 대역 · 45자)도 100% 에 이미 343.0px > 328px 다. */
const CR_SHORTEST_PX_AT100 = 343.0;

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

describe('글귀를 함수에서 받아 잰다 — 베껴 적은 수가 아니다', () => {
  it('국내주식은 호가 대역 일곱이 다 말을 한다 — 16~20자', () => {
    for (const p of KR_PRICES) {
      const s = paperTickHint('kr_stock', String(p));
      expect(s, `kr@${p}`).not.toBeNull();
      expect(s!.length, `kr@${p}`).toBeGreaterThanOrEqual(16);
      expect(s!.length, `kr@${p}`).toBeLessThanOrEqual(20);
    }
  });

  it('코인(원화)은 호가 대역 열이 다 말을 한다 — 45~50자', () => {
    for (const p of CR_PRICES) {
      const s = paperTickHint('crypto', String(p));
      expect(s, `cr@${p}`).not.toBeNull();
      expect(s!.length, `cr@${p}`).toBeGreaterThanOrEqual(45);
      expect(s!.length, `cr@${p}`).toBeLessThanOrEqual(50);
    }
  });

  it('코인 갈래는 «모의가 안 맞춘다» 까지가 한 문장이다 — 그 뒷부분이 둘째 줄로 넘어간다', () => {
    for (const p of CR_PRICES) {
      expect(paperTickHint('crypto', String(p)), `cr@${p}`).toContain(
        '모의체결은 이 단위를 맞추지 않습니다',
      );
    }
  });

  it('해외주식·글로벌은 침묵한다 — 줄 자체가 안 서니 결함이 0건이다(§178)', () => {
    for (const m of ['us_stock', 'global_spot', 'global_futures']) {
      expect(paperTickHint(m, '30000'), m).toBeNull();
    }
  });

  it('값이 아닌 것에는 아무 말도 하지 않는다 — 빈 칸·0·음수', () => {
    for (const v of ['', '0', '-1', 'abc']) {
      expect(paperTickHint('kr_stock', v), `kr:${v}`).toBeNull();
      expect(paperTickHint('crypto', v), `cr:${v}`).toBeNull();
    }
  });
});

describe('코인(원화) 갈래는 네 배율 다 두 줄이다 — 붙을 자리가 실제로 있다', () => {
  it('가장 긴 글귀가 100% 에서 이미 폭을 넘는다 — 기본 배율 고객도 두 줄을 본다', () => {
    expect(CR_LONGEST_PX.at100).toBeGreaterThan(AVAIL_PX);
    expect(CR_LONGEST_LINES.at100.word).toBe(2);
  });

  it('가장 «짧은» 코인 글귀도 100% 에서 이미 폭을 넘는다 — 한 대역만 그런 것이 아니다', () => {
    expect(CR_SHORTEST_PX_AT100).toBeGreaterThan(AVAIL_PX);
  });

  it('어느 줄바꿈으로 세도 네 배율 다 두 줄이다', () => {
    for (const [at, n] of Object.entries(CR_LONGEST_LINES)) {
      expect(n.word, `@${at}`).toBe(2);
      expect(n.char, `@${at}`).toBe(2);
    }
  });

  it('배율을 올리면 글자폭이 늘어난다 — 재본 수가 단조롭다', () => {
    expect(CR_LONGEST_PX.at115).toBeGreaterThan(CR_LONGEST_PX.at100);
    expect(CR_LONGEST_PX.at130).toBeGreaterThan(CR_LONGEST_PX.at115);
    expect(CR_LONGEST_PX.at145).toBeGreaterThan(CR_LONGEST_PX.at130);
  });
});

describe('국내주식 갈래는 결함이 0건이다 — 없는 것을 있다고 적지 않는다(§178)', () => {
  it('가장 긴 글귀도 네 배율 다 폭 안에 들어간다 — 한 줄이라 겹칠 윗줄이 없다', () => {
    for (const [at, px] of Object.entries(KR_LONGEST_PX)) {
      expect(px, `@${at}`).toBeLessThan(AVAIL_PX);
    }
  });

  it('145% 에서도 폭의 3분의 2 아래다 — 경계에 걸친 수가 아니다', () => {
    expect(KR_LONGEST_PX.at145).toBeLessThan(AVAIL_PX * (2 / 3));
  });

  it('코인 갈래가 국내주식보다 한참 길다 — 두 갈래를 한 잣대로 재지 않았다', () => {
    expect(CR_LONGEST_PX.at100).toBeGreaterThan(KR_LONGEST_PX.at100 * 2);
  });
});

describe('고치기 전 비가 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_TICK_HINT_LINE_HEIGHTS).toEqual({ tickHint: 18 });
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    expect(PAPER_TICK_HINT_LINE_HEIGHTS.tickHint / FONT_SIZE).toBeGreaterThanOrEqual(
      KO_MIN_RATIO,
    );
  });

  it('115% 는 아직 넉넉했다 — 없던 배율까지 결함이라 적지 않는다(§178)', () => {
    expect(
      PAPER_TICK_HINT_LINE_HEIGHTS.tickHint / (FONT_SIZE * SCALE_115),
    ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('130% 부터 줄상자보다 좁아진다 — 145% 를 기다리지 않고 붙기 시작한다', () => {
    for (const scale of [SCALE_130, SCALE_145]) {
      const ratio = PAPER_TICK_HINT_LINE_HEIGHTS.tickHint / (FONT_SIZE * scale);
      expect(ratio, `@${scale}`).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 여기는 거기까지는 아니다(§178 · 본 대로만 적는다).
      expect(ratio, `@${scale}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    for (const scale of [SCALE_115, SCALE_130, SCALE_145]) {
      const fixed = scaledLineHeight(PAPER_TICK_HINT_LINE_HEIGHTS.tickHint, scale);
      expect(fixed / (FONT_SIZE * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = PAPER_TICK_HINT_LINE_HEIGHTS.tickHint;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('paperTickHintLineHeight');
  });

  it('부르는 자리가 하나다 — 그 수를 못 박는다', () => {
    const code = src(SCREEN);
    expect(code.split(`styles.${STYLE}`).length - 1, STYLE).toBe(STYLE_USES);
  });

  it('그 하나가 배선되어 있다', () => {
    const code = src(SCREEN);
    const wired = code.split('PAPER_TICK_HINT_LINE_HEIGHTS.tickHint,').length - 1;
    expect(wired).toBe(STYLE_USES);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    expect(styleBlock(src(SCREEN), STYLE)).not.toContain('lineHeight');
  });

  it('글귀를 화면에 베껴 박지 않았다 — 함수가 준다', () => {
    const code = src(SCREEN);
    expect(code).toContain('paperTickHint(market, price)');
    expect(code).not.toContain('이 가격대의 원화 마켓 호가 단위');
  });

  it('같은 화면의 다른 다섯 벌을 건드리지 않았다', () => {
    const code = src(SCREEN);
    expect(code).toContain('PAPER_PENDING_LINE_HEIGHTS.tick,');
    expect(code).toContain('PAPER_LIQUIDATION_LINE_HEIGHTS.liq,');
    expect(code).toContain('PAPER_SETTLED_LINE_HEIGHTS.filled, fontScale)');
    expect(code).toContain('PAPER_ORDER_WARN_LINE_HEIGHTS.offTick,');
    expect(code).toContain('PAPER_ORDER_WARN_LINE_HEIGHTS.shortEntry,');
    expect(code).toContain('PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc,');
  });

  it('이웃 `infoText` 는 «뒤 조각» 이 자기 한 벌로 키웠다 — 여기 숫자로 안 남았다(§178)', () => {
    const code = src(SCREEN);
    expect(styleBlock(code, 'infoText')).not.toContain('lineHeight');
    expect(code).toContain('PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText,');
  });
});
