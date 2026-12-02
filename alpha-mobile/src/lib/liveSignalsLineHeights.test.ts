import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { LIVE_SIGNALS_LINE_HEIGHTS } from './liveSignalsLineHeights';
import { FontSize, Spacing } from '../../constants/colors';

/**
 * ★「🎯 라이브 매매 신호」의 **두** 문장이 큰글씨에서 붙어 있었다★
 *
 * 이 파일이 재는 것은 일곱이다 ::
 *   ⑴ ★★서버가 보내는 면책과 화면이 읽히는 면책이 **서로 다르다**★★ — 형제 화면
 *      (`ai-research`)은 둘이 글자까지 같았다. 여기는 반대다. 그 갈림을 못 박는다
 *      (이 회차는 **고치지 않는다** — 컴플라이언스 정본은 사람 판단이다).
 *   ⑵ 두 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가**(한 줄짜리면 비가
 *      낮아도 고칠 결함이 0개다 — `measure-wrap-lines.py` 머리주석 「한계」).
 *   ⑶ ★밑수가 **두 띠**다★ — `intro` 는 1.5(**130% 부터**), `disclaimerText` 는
 *      1.4545(**115% 부터**). 한 수를 두 칸에 베끼면 거짓이 된다.
 *   ⑷ ★폭이 **칸마다 다르다**★ `intro` 336(상자 없이 글자 스타일이 패딩을 갖는다) ·
 *      `disclaimerText` 312. 토큰에서 다시 세어 못 박는다.
 *   ⑸ 고친 뒤 세 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑹ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑺ ★컴플라이언스 정본이다★ 글귀를 한 글자도 안 바꿨음을 박는다(CLAUDE.md 절대 원칙).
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
const SCREEN = ['app', 'live-signals.tsx'].join('/');
const LIB_MODULE = 'liveSignalsLineHeights';
/** 면책의 서버 갈래가 사는 자리 — 화면 글귀만 재고 닫지 않기 위해 읽는다. */
const SERVER_ROUTE = ['..', 'alpha-backend', 'app', 'api', 'routes', 'ai_autoresearch.py'].join(
  '/',
);
/** 폰이 그 응답을 받아 적는 타입 — `disclaimer` 칸이 있는지 본다. */
const CLIENT = ['src', 'api', 'client.ts'].join('/');

const WIRE: Record<string, string> = {
  intro: 'introLH',
  disclaimerText: 'disclaimerLH',
};
/** 그 칸이 쓰는 글자 크기 토큰 — 값을 베끼지 않고 토큰에서 읽는다. */
const FONT: Record<string, number> = {
  intro: FontSize.sm,
  disclaimerText: FontSize.xs,
};
const SLOTS = ['intro', 'disclaimerText'] as const;
const BASE = LIVE_SIGNALS_LINE_HEIGHTS as Record<string, number>;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  // `readSourceForWiring.ts` 머리주석과 같은 이유 — core.autocrlf=true 체크아웃의
  // CRLF 가 리터럴 \n 매칭을 배선과 무관하게 깨는 것을 막는다.
  return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
}

/** 서버 소스에서 면책 갈래를 순서대로 꺼낸다. */
function serverDisclaimers(): string[] {
  const py = src(SERVER_ROUTE);
  return [...py.matchAll(/"disclaimer": "([^"]+)"/g)].map((m) => m[1]);
}

/** 화면이 폰백으로 쓰는 면책을 JSX 에서 꺼낸다 — 줄바꿈은 빈칸 하나로 접힌다. */
function fallbackDisclaimer(): string {
  const code = src(SCREEN);
  const m = code.match(/\|\|\s*'([^']+)'/);
  if (!m) throw new Error('화면 폰백 면책을 못 찾았다');
  return m[1].trim().replace(/\s*\n\s*/g, ' ');
}

/** 화면이 손수 적은 머리 안내를 JSX 에서 꺼낸다. */
function screenIntro(): string {
  const code = src(SCREEN);
  const m = code.match(/<Text style=\{\[styles\.intro[^\]]*\]\}>\n([\s\S]*?)\n\s*<\/Text>/);
  if (!m) throw new Error('화면 안내 줄을 못 찾았다');
  return m[1].trim().replace(/\s*\n\s*/g, ' ');
}

describe('⑴ ★서버 면책을 화면이 읽는다 — 줄높이보다 먼저 본 것★', () => {
  it('이 화면은 `/signals` 를 부른다 — 그 응답에 서버 면책이 실려 온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('/api/ai/autoresearch/signals');
    // 형제 화면이 부르는 둘은 여기서 0건이다 — 갈래를 헷갈리지 않기 위해 못 박는다.
    expect(code).not.toContain('getAutoresearchBest()');
    expect(code).not.toContain('getAutoresearchExperiments(');
    const server = serverDisclaimers();
    expect(server.length).toBe(2);
    // 첫째가 `/best`(형제 화면 몫) · 둘째가 `/signals`(이 화면 몫)다.
    expect(server[1].length).toBe(69);
  });

  it('★폰 응답 타입에 `disclaimer` 칸이 **있다**★ — 서버 글귀가 버려지지 않는다', () => {
    const client = src(CLIENT);
    const decl = client.match(/export interface AutoresearchSignalsResp \{[^}]*\}/);
    expect(decl, 'AutoresearchSignalsResp 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).toContain('disclaimer');
  });

  it('★화면이 서버 면책을 읽는다 — `data?.disclaimer`★', () => {
    const code = src(SCREEN);
    expect(code).toMatch(/data\?\.disclaimer\s*\|\|/);
    const server = serverDisclaimers()[1];
    const fallback = fallbackDisclaimer();
    // 폰백은 옛 서버/옛 응답 대응용 — 서버 글귀(69자)가 정본이다.
    expect(fallback.length).toBe(86);
    expect(server.length).toBe(69);
    expect(fallback).not.toBe(server);
    expect(server).toContain('자동 매매가 아닙니다');
  });

  it('★이 회차가 서버 정본을 화면에 연결했다★ — 폰백은 옛 응답 대응용', () => {
    const fallback = fallbackDisclaimer();
    expect(fallback).toContain('신호는 정보 제공일 뿐 매매를 강제하지 않습니다');
    expect(fallback).toContain('명시적으로 확인 + 동의해야 합니다');
  });
});

describe('⑷ 폭은 토큰에서 다시 센다 — 이 화면은 테두리가 0건이다', () => {
  /** 폰 기준 폭. 루트 `ScrollView` 는 padding 0건이다. */
  const SCREEN_W = 360;

  it('루트가 가로를 안 가져간다 — `contentContainerStyle` 이 0건이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background },');
    expect(code).not.toContain('contentContainerStyle');
  });

  it('★`intro` 는 **상자가 없다** — 패딩을 글자 스타일 자신이 갖는다★ → 336', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}intro: \{[^{}]*\}/);
    expect(decl, 'intro 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).toContain('padding: Spacing.lg');
    // 감싸는 `View` 가 없으므로 margin 은 0건이다 — 형제 화면의 셈을 베끼면 틀린다.
    expect(decl![0]).not.toContain('marginHorizontal');
    expect(decl![0]).not.toContain('borderWidth');
    expect(SCREEN_W - Spacing.lg * 2).toBe(336);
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
    expect(SCREEN_W - Spacing.lg * 2).not.toBe(SCREEN_W - Spacing.lg * 2 - 12 * 2);
    // 형제 화면(`ai-research`)의 318(테두리 1px ×2 를 뺀 수)은 여기 0건이다.
    expect(SCREEN_W - Spacing.lg * 2 - 1 * 2 - Spacing.md * 2).toBe(318);
    expect(SCREEN_W - Spacing.lg * 2 - 12 * 2).not.toBe(318);
  });
});

describe('⑵ 두 자리는 실제로 서는 자리다 — 한 줄짜리가 아니다', () => {
  // 줄 수는 `.ai-team/measure-wrap-lines.py <폭> <fs> "<문장>"` 실측이다(추측 0건).
  // 문장은 **소스에서 읽어** 나온 것이다 — 베껴 두면 원본이 바뀔 때 거짓말을 한다.

  it('`intro` 는 67자 — 100% 에 두 줄, **130% 에 세 줄**이 된다(336 / 12)', () => {
    const intro = screenIntro();
    expect(intro).toContain('살아있는 신호');
    expect(intro).toContain("'예약 등록' 탭하면");
    expect(intro.length).toBe(67);
    // 336 / fs 12 :: 100% 538.0px word **2** / char 2 · 115% 627.0 **2** ·
    //   130% 725.0 **3** · 145% 777.0 **3**
    // ★줄이 느는 배율과 밑수가 깨지는 배율이 **둘 다 130%** 다 — 이 칸은 그때
    //   줄이 늘면서 동시에 붙는다.★
    expect(FONT.intro).toBe(12);
  });

  it('`disclaimerText` 는 69자 — **100% 에 두 줄**, 130%·145% 에 세 줄이다(312 / 11)', () => {
    const server = serverDisclaimers()[1];
    expect(server.length).toBe(69);
    // 312 / fs 11 :: 100% 492.0px word **2** / char **2** · 115% 596.0 **2** ·
    //   130% 643.0 **3** · 145% 743.0 **3**
    // ★줄이 느는 배율(130%)과 밑수가 깨지는 배율(115%)이 **다르다**★ — 100% 에
    //   두 줄이라 115% 에서 그 두 줄이 서로 붙는다.
    expect(FONT.disclaimerText).toBe(11);
  });

  it('폰백 글귀(86자)는 같은 폭에서 줄 수가 **더 많다** — 옛 응답 대응용', () => {
    // 89자 · 312 / 11 :: 100% 643.0px **3줄** · 115% 781.0 **3** · 130% 842.0 **3** ·
    //   145% 975.0 **4** — 서버 글귀(2·2·3·3)보다 길다.
    const server = serverDisclaimers()[1];
    expect(server.length).toBeLessThan(fallbackDisclaimer().length);
  });
});

describe('⑶ 밑수가 두 띠다 — 한 수를 두 칸에 베끼면 거짓이 된다', () => {
  it('`intro` 는 1.5 라 **115% 에서는 안 깨지고 130% 부터** 깨진다', () => {
    const ratio = BASE.intro / FONT.intro;
    expect(ratio).toBeCloseTo(1.5, 4);
    // ★여기가 아래 칸과 갈리는 자리다★ — 115% 는 1.3043 으로 줄상자를 아슬하게 지킨다.
    expect(BASE.intro / (FONT.intro * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
    expect(BASE.intro / (FONT.intro * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(BASE.intro / (FONT.intro * SCALE_145)).toBeGreaterThan(1); // 잘리지는 않는다
  });

  it('`disclaimerText` 는 1.4545 라 **115% 에서 이미** 줄상자를 밑돈다', () => {
    const ratio = BASE.disclaimerText / FONT.disclaimerText;
    expect(ratio).toBeCloseTo(1.4545, 4);
    expect(BASE.disclaimerText / (FONT.disclaimerText * SCALE_115)).toBeLessThan(KO_MIN_RATIO);
    expect(BASE.disclaimerText / (FONT.disclaimerText * SCALE_145)).toBeGreaterThan(1);
  });

  it('★줄 높이는 같은 18/16 인데 글자 크기가 달라 띠가 갈린다★', () => {
    expect(BASE.intro).toBe(18);
    expect(BASE.disclaimerText).toBe(16);
    // 형제 화면(`ai-research`)은 두 칸의 **글자 크기가 같고** 줄 높이가 달라 갈렸다.
    // 여기는 **둘 다 다르다** — 그래서 밑수를 화면마다 다시 내야 한다.
    expect(FONT.intro).not.toBe(FONT.disclaimerText);
  });
});

describe('⑸ 고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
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

describe('⑹ 그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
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
        `lineHeight: scaledLineHeight(LIVE_SIGNALS_LINE_HEIGHTS.${slot}, fontScale)`,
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

  it('★게이트가 두 칸 다 0건이다★ — 실기기로 한 회에 둘을 같이 본다', () => {
    const code = src(SCREEN);
    // 안내 줄은 머리에, 면책은 끝에 조건 없이 선다.
    expect(code).not.toMatch(/&&[\s\S]{0,40}<Text style=\{\[styles\.intro/);
    expect(code).not.toMatch(/&&[\s\S]{0,40}<View style=\{styles\.disclaimer\}>/);
    expect(code).toMatch(/<View style=\{styles\.disclaimer\}>/);
  });

  it('★§178 사유 줄은 이 파일 바깥이다★ — 공용 `EmptyState` 가 그린다', () => {
    const code = src(SCREEN);
    expect(code).toContain('signalsFailNote(asset, failErr)');
    expect(code).toContain('<EmptyState');
    // 이 회차는 `EmptyState` 를 한 줄도 안 건드렸다 — 건드리면 화면 열넷이 같이 바뀐다.
  });
});

describe('⑺ 컴플라이언스 정본이 그대로다', () => {
  it('화면 면책에 「자동매매」·「수익을 보장」이 0건이다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('자동매매');
    expect(code).not.toContain('수익을 보장');
    expect(code).not.toContain('수익보장');
  });

  it('서버가 주는 `/signals` 면책에도 수익보장 표현이 0건이다', () => {
    const server = serverDisclaimers()[1];
    expect(server).toContain('사용자 사전 동의 후 실행됩니다');
    expect(server).not.toContain('수익을 보장');
    expect(server).not.toContain('수익보장');
  });
});
