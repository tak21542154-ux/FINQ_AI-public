import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { AI_RESEARCH_LINE_HEIGHTS } from './aiResearchLineHeights';
import { aiResearchLoadState } from './aiResearchLoadState';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import { FontSize, Spacing } from '../../constants/colors';

/**
 * ★「🔬 AI 매매 연구실」의 **두** 문장이 큰글씨에서 붙어 있었다★
 *
 * 이 파일이 재는 것은 여덟이다 ::
 *   ⑴ 두 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가**(한 줄짜리면 비가
 *      낮아도 고칠 결함이 0개다 — `measure-wrap-lines.py` 머리주석 「한계」).
 *   ⑵ ★밑수가 **두 띠**다★ — `noticeDesc` 는 1.6364(**130% 부터**),
 *      `disclaimerText` 는 1.4545(**115% 부터**). 한 수를 두 칸에 베끼면 거짓이 된다.
 *   ⑶ ★★면책의 **서버 갈래**가 붙박이와 같은 글귀인가★★ — 글귀가
 *      `{best?.disclaimer || '<붙박이>'}` 꼴이라 붙박이만 재면 틀릴 수 있는 자리다.
 *      서버 소스를 열어 **글자까지 같은지** 못 박는다(다르게 바뀌면 이 시험이 깨진다).
 *   ⑷ 고친 뒤 세 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑸ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑹ ★폭이 **칸마다 다르다** — 이 화면은 **테두리가 있다**★ `noticeDesc` 318(1px ×2 를
 *      뺀 수다) · `disclaimerText` 312(테두리 0건). 토큰에서 다시 세어 못 박는다.
 *   ⑺ ★게이트★ `noticeDesc` 는 **못 받은 회에만**, 면책은 **0건**(언제나 선다).
 *      실기기로 잴 때 둘을 한 회에 보려면 조회가 실패해야 한다.
 *   ⑻ ★컴플라이언스 정본이다★ 글귀를 한 글자도 안 바꿨음을 박는다(CLAUDE.md 절대 원칙).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'ai-research.tsx'].join('/');
const LIB_MODULE = 'aiResearchLineHeights';
/** 면책 글귀의 서버 갈래가 사는 자리 — 붙박이만 재고 닫지 않기 위해 읽는다. */
const SERVER_ROUTE = ['..', 'alpha-backend', 'app', 'api', 'routes', 'ai_autoresearch.py'].join(
  '/',
);

const WIRE: Record<string, string> = {
  noticeDesc: 'noticeDescLH',
  disclaimerText: 'disclaimerLH',
};
/** 그 칸이 쓰는 글자 크기 토큰 — 값을 베끼지 않고 토큰에서 읽는다. */
const FONT: Record<string, number> = {
  noticeDesc: FontSize.xs,
  disclaimerText: FontSize.xs,
};
const SLOTS = ['noticeDesc', 'disclaimerText'] as const;
const BASE = AI_RESEARCH_LINE_HEIGHTS as Record<string, number>;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 서버 소스에서 면책 갈래를 순서대로 꺼낸다. */
function serverDisclaimers(): string[] {
  const py = src(SERVER_ROUTE);
  return [...py.matchAll(/"disclaimer": "([^"]+)"/g)].map((m) => m[1]);
}

/** 못 받은 회의 사유 상자를 **함수를 실제로 불러** 얻는다 — 문장을 베끼지 않는다. */
function noticeOf(bestErr: unknown, expErr: unknown) {
  return aiResearchLoadState<{ x: 1 }, { y: 1 }>({
    best: bestErr === null ? { data: { x: 1 }, err: null } : { data: null, err: bestErr },
    experiments:
      expErr === null ? { data: { items: [] }, err: null } : { data: null, err: expErr },
  });
}

describe('폭은 토큰에서 다시 센다 — 이 화면은 테두리가 폭을 가져간다', () => {
  /** 폰 기준 폭. 루트 `ScrollView` 는 padding 0건이다. */
  const SCREEN_W = 360;

  it('루트가 가로를 안 가져간다 — `contentContainerStyle` 이 0건이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background },');
    expect(code).not.toContain('contentContainerStyle');
  });

  it('`noticeDesc` 는 **테두리 1px ×2 를 빼야** 318 이다', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}noticeCard: \{[^{}]*\}/);
    expect(decl, 'noticeCard 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).toContain('marginHorizontal: Spacing.lg,');
    expect(decl![0]).toContain('padding: Spacing.md,');
    // ★여기가 형제 화면(`my-audit`)과 갈리는 자리다★ — 저쪽은 테두리가 0건이었다.
    expect(decl![0]).toContain('borderWidth: 1,');
    expect(SCREEN_W - Spacing.lg * 2 - 1 * 2 - Spacing.md * 2).toBe(318);
    // 테두리를 안 뺐으면 320 이 되어 줄 수가 어긋난다 — 두 수가 다름을 못 박는다.
    expect(SCREEN_W - Spacing.lg * 2 - Spacing.md * 2).toBe(320);
  });

  it('`noticeDesc` 의 `marginTop` 은 세로만 미므로 가로 −0 이다', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}noticeDesc: \{[^{}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('marginTop: Spacing.xs,');
    expect(decl![0]).not.toContain('marginHorizontal');
  });

  it('`disclaimerText` 는 margin + padding 이라 312 이고 **테두리가 0건**이다', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}disclaimer: \{[^{}]*\}/);
    expect(decl, 'disclaimer 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).toContain('marginHorizontal: Spacing.lg,');
    expect(decl![0]).toContain('padding: 12,');
    expect(decl![0]).not.toContain('borderWidth');
    expect(SCREEN_W - Spacing.lg * 2 - 12 * 2).toBe(312);
  });

  it('두 폭이 실제로 다르다 — 한 수를 두 칸에 베끼지 않은 근거다', () => {
    const notice = SCREEN_W - Spacing.lg * 2 - 1 * 2 - Spacing.md * 2;
    const disclaimer = SCREEN_W - Spacing.lg * 2 - 12 * 2;
    expect(notice).not.toBe(disclaimer);
  });
});

describe('두 자리는 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  // 줄 수는 `.ai-team/measure-wrap-lines.py <폭> <fs> "<문장>"` 실측이다(추측 0건).
  // 문장은 **함수를 실제로 불러**·**소스에서 읽어** 나온 것이다 — 베껴 두면
  // 원본이 바뀔 때 이 시험이 거짓말을 하게 된다(§178).

  it('⑴ⓐ 둘 다 못 받은 회의 사유 줄은 100% 에 **이미 세 줄**이다(318 / 11)', () => {
    const st = noticeOf(new Error('boom'), new Error('boom'));
    expect(st.allFailed).toBe(true);
    expect(st.errorDesc).toContain('예시 성과로 대체하지 않습니다');
    // 실재하는 갈래 — 사유를 한 마디도 못 읽은 회(자리표시자 9자) 89자 ::
    //   100% 693.0px **3줄** · 115% 840.0 **3** · 130% 903.0 **3** · 145% 1051.0 **4**
    const ph = noticeOf({ nope: true }, { nope: true });
    expect(ph.errorDesc).toContain('알 수 없는 오류');
    expect(ph.errorDesc!.length).toBe(89);
  });

  it('⑴ⓑ 실험 이력만 못 받은 회는 **115% 에서 벌써 네 줄**이 된다', () => {
    const st = noticeOf(null, { nope: true });
    expect(st.partial).toBe(true);
    expect(st.experimentsFailed).toBe(true);
    expect(st.errorDesc).toContain('실험이 없다는 뜻이 아닙니다');
    // 104자 :: 100% 823.0px **3줄** · 115% 997.0 **4** · 130% 1073.0 **4** ·
    //   145% 1248.0 **5**
    expect(st.errorDesc!.length).toBe(104);
  });

  it('⑴ⓒ 챔피언만 못 받은 회도 100% 에 세 줄, 115% 에 네 줄이다', () => {
    const st = noticeOf({ nope: true }, null);
    expect(st.bestFailed).toBe(true);
    expect(st.errorDesc).toContain('챔피언이 없다는 뜻이 아닙니다');
    // 108자 :: 100% 855.0px **3줄** · 115% 1036.0 **4** · 130% 1115.0 **4** ·
    //   145% 1297.0 **5**
    expect(st.errorDesc!.length).toBe(108);
  });

  it('⑴ ★자리표시자가 아래끝이 **아니다** — 실제 서버 사유가 더 짧을 수도 있다(§178)★', () => {
    const ph = noticeOf({ nope: true }, { nope: true }).errorDesc!;
    // `apiErrorText` 가 `API Error: <코드> — ` 접두사를 걷어내므로 사유가 짧은 회가
    // 실재한다. ★그러니 89자를 「아래끝」으로 적으면 거짓이다.★
    const shorter = noticeOf(new Error('API Error: 500 — 초과'), new Error('x')).errorDesc!;
    expect(shorter.length).toBeLessThan(ph.length);
    // 서버에 닿지도 못한 회는 반대로 **훨씬 길다**(63자가 사유로 들어온다).
    const longer = noticeOf(new Error(NETWORK_FAIL_TEXT), new Error(NETWORK_FAIL_TEXT)).errorDesc!;
    expect(NETWORK_FAIL_TEXT.length).toBe(63);
    expect(longer.length).toBe(143);
    // 100% 1123.0px **4줄** · 115% 1361.0 **5** · 130% 1464.0 word **6** ·
    //   145% 1704.0 word **7**
  });

  it('⑴ ★아래끝은 «사유를 0자로 지운 뼈대»다 — 그래도 100% 에 이미 세 줄이다★', () => {
    const PLACEHOLDER = '알 수 없는 오류';
    const bare = (d: string) => d.replace(PLACEHOLDER, '').length;
    // 뼈대 80 / 95 / 99자 — 어떤 사유가 와도 이보다 짧아질 수 없다.
    expect(bare(noticeOf({ nope: true }, { nope: true }).errorDesc!)).toBe(80);
    expect(bare(noticeOf(null, { nope: true }).errorDesc!)).toBe(95);
    expect(bare(noticeOf({ nope: true }, null).errorDesc!)).toBe(99);
    // ⓐ 뼈대 80자 실측 :: 100% 627.0px word **3** / char **2** · 115% 759.0 **3** ·
    //   130% 816.0 **3** · 145% 949.0 **4** — 한 줄짜리 자리가 아니다.
  });

  it('⑶ 면책은 **서버 갈래와 붙박이가 글자까지 같다** — 붙박이만 재고 닫지 않았다', () => {
    const code = src(SCREEN);
    const fallback = code.match(/best\?\.disclaimer \|\| '([^']+)'/);
    expect(fallback, '면책 붙박이를 못 찾았다').not.toBeNull();
    const server = serverDisclaimers();
    // `/best` 가 첫 갈래다. `/signals` 면책(둘째)은 이 화면이 안 쓴다.
    expect(server.length).toBe(2);
    expect(server[0]).toBe(fallback![1]);
    expect(server[0].length).toBe(79);
    // 「⚠️ 」가 앞에 붙어 82자 :: 100% 616.0px word **3** / char **2** ·
    //   115% 742.0 **3** · 130% 800.0 **3** · 145% 923.0 **4**
    expect(`⚠️ ${server[0]}`.length).toBe(82);
    expect(FONT.disclaimerText).toBe(11);
  });

  it('⑶ 이 화면은 `/signals` 를 안 부른다 — 그 면책 길이를 여기 적으면 거짓이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('getAutoresearchBest()');
    expect(code).toContain('getAutoresearchExperiments(');
    expect(code).not.toContain('getAutoresearchSignals');
    const server = serverDisclaimers();
    expect(server[1].length).toBe(69);
    expect(server[1].length).not.toBe(server[0].length);
  });
});

describe('밑수가 두 띠다 — 한 수를 두 칸에 베끼면 거짓이 된다', () => {
  it('`noticeDesc` 는 1.6364 라 **115% 에서는 안 깨지고 130% 부터** 깨진다', () => {
    const ratio = BASE.noticeDesc / FONT.noticeDesc;
    expect(ratio).toBeCloseTo(1.6364, 4);
    // ★여기가 아래 칸과 갈리는 자리다★
    expect(BASE.noticeDesc / (FONT.noticeDesc * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
    expect(BASE.noticeDesc / (FONT.noticeDesc * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(BASE.noticeDesc / (FONT.noticeDesc * SCALE_145)).toBeGreaterThan(1); // 잘리지는 않는다
  });

  it('`disclaimerText` 는 1.4545 라 **115% 에서 이미** 줄상자를 밑돈다', () => {
    const ratio = BASE.disclaimerText / FONT.disclaimerText;
    expect(ratio).toBeCloseTo(1.4545, 4);
    expect(BASE.disclaimerText / (FONT.disclaimerText * SCALE_115)).toBeLessThan(KO_MIN_RATIO);
    expect(BASE.disclaimerText / (FONT.disclaimerText * SCALE_145)).toBeGreaterThan(1);
  });

  it('두 띠의 값이 실제로 다르다 — 한 이름으로 묶지 않은 근거다', () => {
    expect(BASE.noticeDesc).toBe(18);
    expect(BASE.disclaimerText).toBe(16);
    expect(BASE.noticeDesc).not.toBe(BASE.disclaimerText);
    // 글자 크기는 같은데 줄 높이가 다르다 — 그래서 깨지는 배율이 갈린다.
    expect(FONT.noticeDesc).toBe(FONT.disclaimerText);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    for (const scale of SCALES) {
      it(`${slot} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(BASE[slot], scale) / (FONT[slot] * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      });
    }

    it(`${slot} — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다`, () => {
      expect(scaledLineHeight(BASE[slot], 1)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], 0.85)).toBe(BASE[slot]);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)`, () => {
      expect(scaledLineHeight(BASE[slot], undefined)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], NaN)).toBe(BASE[slot]);
    });
  }
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain(LIB_MODULE);
  });

  it('두 칸의 계산이 각각 한 곳에 있다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(AI_RESEARCH_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    }
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).not.toContain(`style={styles.${slot}}`);
      expect(code).not.toContain(`? styles.${slot} :`);
      expect(code).not.toContain(`: styles.${slot}}`);
    }
  });

  it('두 칸은 한 자리씩이고 둘 다 배선을 탄다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(1);
      expect(arrays[0]).toContain(WIRE[slot]);
    }
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 이 화면의 literal 줄 높이가 **0곳**이다', () => {
    const code = src(SCREEN);
    expect((code.match(/lineHeight: \d/g) ?? []).length).toBe(0);
  });

  it('⑺ `noticeDesc` 는 **못 받은 회에만** 선다 — 둘 다 성공이면 상자가 없다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{loadNote && (');
    const ok = noticeOf(null, null);
    expect(ok.errorTitle).toBeNull();
    expect(ok.errorDesc).toBeNull();
  });

  it('⑺ 면책에는 게이트가 **0건**이다 — 실험이 0건인 회에도 선다', () => {
    const code = src(SCREEN);
    expect(code).toMatch(/<View style=\{styles\.disclaimer\}>/);
    // 면책 상자 앞에 `&&` 조건이 붙지 않았음을 본다.
    expect(code).not.toMatch(/&&[\s\S]{0,40}<View style=\{styles\.disclaimer\}>/);
  });
});

describe('⑻ 컴플라이언스 정본이 그대로다', () => {
  it('면책 글귀를 한 글자도 안 바꿨다 — 「자동매매」·「수익을 보장」이 0건이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('투자자문·매수추천이 아닙니다');
    expect(code).toContain('사용자 사전 동의(ScheduledStrategy)를 통해서만 가능합니다');
    expect(code).not.toContain('자동매매');
    expect(code).not.toContain('수익을 보장');
  });

  it('서버가 주는 면책도 같은 정본이다 — 수익보장 표현이 0건이다', () => {
    const [best] = serverDisclaimers();
    expect(best).toContain('투자자문·매수추천이 아닙니다');
    expect(best).not.toContain('수익을 보장');
    expect(best).not.toContain('수익보장');
  });
});
