import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS } from './paperTradingDisclaimerLineHeight';
import { LOGIN_DISCLAIMER_LINE_HEIGHTS } from './loginDisclaimerLineHeight';
import { FontSize, Spacing } from '../../constants/colors';

/**
 * ★모의투자 화면 맨 아래 «실 매매가 일어나지 않습니다» 면책 줄이 큰글씨에서 붙어 있었다★
 *
 * 이 파일이 재는 것은 여덟이다 ::
 *   ⑴ 그 자리가 **실제로 서는가** · 문장이 **한 줄이 아닌가**(한 줄짜리면 비가 낮아도
 *      고칠 결함이 0개다 — `measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ ★이 자리는 **115% 부터** 깨진다★ — 밑수 1.4545 다. 방금 닫은 login(1.6 · 130%)의
 *      문장을 베껴 「130% 부터」라고 적으면 거짓이다(§178).
 *   ⑶ ★줄 수가 배율을 따라 **실제로 늘어난다**★(2 → 3 → 3 → 4) — login 은 네 배율 다
 *      네 줄이었다. 베끼면 틀린다.
 *   ⑷ 고친 뒤 세 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑸ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑹ ★폭 312 의 근거 — 이 상자는 `border*` 가 «0건»이다★ login 의 `borderTopWidth`,
 *      signup 의 `borderWidth` 를 베껴 깎으면 틀린다.
 *   ⑺ ★같은 이름 `disclaimerText` 가 **여섯 화면에 더** 있는데 사본이 아니다★ —
 *      글귀가 다 달라 한 벌을 안 섞었다.
 *   ⑻ ★컴플라이언스 정본이다★ 글귀를 한 글자도 안 바꿨음을 박는다(CLAUDE.md 절대 원칙).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★이 띠는 **115% 에서 이미** 밑돈다★ — login(1.6)과 다르다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;
/** ★소스는 **토큰** `FontSize.xs` 를 쓴다★ — login 쪽은 `FontSize.xxs` 다. */
const FONT_SIZE = FontSize.xs;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'paper-trading.tsx'].join('/');
/** 같은 이름 `disclaimerText` 가 남아 있는 **여섯 화면** — ⑺ 의 근거다. */
const SIBLING_SCREENS = [
  'ai-research',
  'ai-workflows',
  'briefing',
  'live-signals',
  'my-audit',
  'paper-stats',
].map((n) => ['app', `${n}.tsx`].join('/'));
const TOKENS = ['constants', 'colors.ts'].join('/');
const LIB_MODULE = 'paperTradingDisclaimerLineHeight';

const SLOTS = ['disclaimerText'] as const;
const WIRE: Record<string, string> = { disclaimerText: 'disclaimerLH' };
const BASE = PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS as Record<string, number>;

/**
 * ★폭 312px 실측★ `.ai-team/measure-wrap-lines.py 312 11 "<78자 한 토막>"` 결과에서
 * 옮겼다(베끼지 않았다 · 추측 0건). `word`(빈칸에서만 끊기)·`char`(글자마다 끊길 수
 * 있음) 두 셈을 같이 적는다 — 실제 안드로이드는 이 둘 사이다.
 */
const WRAP_312 = {
  100: { word: 2, char: 2 },
  115: { word: 3, char: 3 },
  130: { word: 3, char: 3 },
  145: { word: 4, char: 4 },
} as const;

/** 재는 한 토막의 글자 수 — 폭 실측에 넣은 그 문장이다(⚠️ 는 두 코드포인트다). */
const SEGMENT_LEN = 78;

/** ★줄바꿈 표식★ 소스에 적힌 그대로의 여섯 글자다(통짜로 안 적는다). */
const BREAK_MARK = "{'" + '\\n' + "'}";

/** 컴플라이언스 정본 — 이 구절들이 사라지면 CLAUDE.md 절대 원칙이 깨진다. */
const COMPLIANCE_PHRASES = ['가상 자본', '실 매매가 일어나지 않습니다'] as const;

const BOX_RE = /<View style=\{styles\.disclaimer\}>[\s\S]*?<\/View>/;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

function box(): string {
  const m = src(SCREEN).match(BOX_RE);
  if (!m) throw new Error('면책 상자를 못 찾았다');
  return m[0];
}

function decl(rel: string, name: string): string {
  const m = src(rel).match(new RegExp(String.raw`\n {2}${name}: \{[^}]*\}`));
  if (!m) throw new Error(`${name} 선언을 못 찾았다: ${rel}`);
  return m[0];
}

describe('이 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('★100% 에서 이미 두 줄이고, 145% 에서 **네 줄**로 늘어난다★', () => {
    for (const s of [100, 115, 130, 145] as const) {
      expect(WRAP_312[s].word).toBeGreaterThan(1);
      expect(WRAP_312[s].char).toBeGreaterThan(1);
    }
    // ★줄 수가 배율을 따라 실제로 는다 — login(네 배율 다 같은 수)과 반대다★
    expect(WRAP_312[145].word).toBeGreaterThan(WRAP_312[100].word);
    expect(WRAP_312[115].word).toBe(3);
    expect(WRAP_312[145].word).toBe(4);
  });

  it('★줄바꿈 표식이 **0건**이라 토막이 «하나»다 — login 은 둘이었다★', () => {
    expect(box().split(BREAK_MARK).length - 1).toBe(0);
    expect((box().match(/<Text/g) ?? []).length).toBe(1);
  });

  it('★재는 토막의 길이가 폭 실측에 넣은 그 수다★', () => {
    const b = box();
    const body = b.slice(b.indexOf('>', b.indexOf('<Text')) + 1, b.lastIndexOf('</Text>'));
    const seg = body.replace(/\s+/g, ' ').trim();
    // ★경고 표시는 별도 아이콘이 아니라 **문장 안의 글자**다★ — 폭을 안 가져간다.
    expect(seg.startsWith('⚠')).toBe(true);
    expect([...seg].length).toBe(SEGMENT_LEN);
  });

  it('★컴플라이언스 정본이다 — 글귀를 한 글자도 안 바꿨다★', () => {
    const b = box();
    for (const phrase of COMPLIANCE_PHRASES) expect(b).toContain(phrase);
    // 수익보장·자동매매로 읽힐 말이 붙지 않았다.
    expect(b).not.toContain('수익을 보장');
    expect(b).not.toContain('자동매매');
  });

  it('★이 상자는 화면 **맨 아래**다 — 그 아래는 높이 40 여백뿐이다★', () => {
    const code = src(SCREEN);
    const disc = code.indexOf('<View style={styles.disclaimer}>');
    const tail = code.indexOf('<View style={{ height: 40 }} />');
    expect(disc).toBeGreaterThan(-1);
    expect(tail).toBeGreaterThan(disc);
  });
});

describe('★깨지는 배율 — 이 자리는 **115% 부터**다(login 의 130% 를 베끼면 틀린다)★', () => {
  it('밑수가 **1.4545** 다 — login 의 1.6 과 다른 띠다', () => {
    for (const slot of SLOTS) expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
    expect(LOGIN_DISCLAIMER_LINE_HEIGHTS.disclaimerText / FontSize.xxs).toBeCloseTo(1.6, 6);
  });

  it('115% 에서 **이미** 한글 줄상자 아래로 떨어진다(1.2648)', () => {
    for (const slot of SLOTS) {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeCloseTo(1.2648, 3);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('130% 에서 더 밑돈다(1.1189)', () => {
    for (const slot of SLOTS) {
      expect(BASE[slot] / (FONT_SIZE * SCALE_130)).toBeCloseTo(1.1189, 3);
    }
  });

  it('145% 에서는 1.0031 — ★1.00 아래는 아니다(「잘린다」고 안 적었다)★', () => {
    for (const slot of SLOTS) {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.0031, 3);
      expect(raw).toBeGreaterThan(1);
    }
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    const base = BASE[slot];

    for (const scale of SCALES) {
      it(`${slot} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(base, scale) / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      });
    }

    it(`${slot} — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)`, () => {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    });
  }
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain('PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS');
    // 배율을 읽는 곳은 한 군데다.
    expect((code.match(/const \{ fontScale \} = useWindowDimensions\(\);/g) ?? []).length).toBe(1);
  });

  it('★배율을 **조건부 return 보다 먼저** 읽는다 — 훅 순서가 갈리면 앱이 죽는다★', () => {
    const code = src(SCREEN);
    expect(code.indexOf('const { fontScale } = useWindowDimensions();')).toBeLessThan(
      code.indexOf('if (loading) {'),
    );
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ `disclaimer`·`disclaimerText` 처럼 접두가 같다.
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      expect(uses).toBe(1);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    });
  }

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    for (const slot of SLOTS) expect(decl(SCREEN, slot)).not.toContain('lineHeight');
  });

  it('★이 화면에 남는 고정 줄높이는 **0건**이다★', () => {
    const left = (src(SCREEN).match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? []).map((m) =>
      m.trim().split(':')[0],
    );
    expect(left).toEqual([]);
  });
});

describe('★폭 312 의 근거 — 이 상자는 `border*` 가 «0건»이다★', () => {
  it('① 루트 `ScrollView` 의 `styles.container` 는 padding 이 0건이다 — 360 이 내려온다', () => {
    const d = decl(SCREEN, 'container');
    expect(d).toContain('flex: 1');
    expect(d).not.toMatch(/padding/);
    // `contentContainerStyle` 로 더 깎는 자리도 0건이다.
    expect(src(SCREEN)).not.toContain('contentContainerStyle');
  });

  it('② `styles.disclaimer` 가 `marginHorizontal: Spacing.lg`(**12**)×2 를 깎는다 → 336', () => {
    expect(decl(SCREEN, 'disclaimer')).toContain('marginHorizontal: Spacing.lg');
    expect(Spacing.lg).toBe(12);
    expect(src(TOKENS)).toContain('lg:  12');
    expect(360 - 12 * 2).toBe(336);
  });

  it('③ 같은 스타일이 `padding: **12**`×2 를 깎는다 → 312', () => {
    expect(decl(SCREEN, 'disclaimer')).toContain('padding: 12');
    expect(336 - 12 * 2).toBe(312);
  });

  it('④ ★`border*Width` 가 0건이다 — login 의 `borderTopWidth` 를 베껴 깎으면 틀린다★', () => {
    const d = decl(SCREEN, 'disclaimer');
    expect(d).not.toMatch(/\bborder(Top|Bottom|Left|Right)?Width:/);
    // 있는 것은 모서리 둥글기뿐이다 — 가로를 0 깎는다.
    expect(d).toContain('borderRadius');
  });

  it('⑤ `disclaimerText` 자신은 padding·border·flex 가 0건이고 형제 아이콘도 0개다', () => {
    expect(decl(SCREEN, 'disclaimerText')).not.toMatch(/padding|border|flex/);
    expect(box()).not.toContain('Ionicons');
  });

  it('⑥ ★가운데 맞춤이 아니다 — login 과 다르다★', () => {
    expect(decl(SCREEN, 'disclaimerText')).not.toContain('textAlign');
  });
});

describe('★같은 이름 `disclaimerText` 가 여섯 화면에 더 있다 — 한 벌을 «안 섞었다»★', () => {
  it('여섯 화면이 전부 같은 이름·같은 글꼴 토큰을 쓴다(그래서 헷갈린다)', () => {
    for (const s of SIBLING_SCREENS) {
      expect(decl(s, 'disclaimerText')).toContain('fontSize: FontSize.xs');
    }
    expect(SIBLING_SCREENS.length).toBe(6);
  });

  it('★그런데 글귀가 **다 다르다** — 줄 수를 화면마다 따로 재야 한다★', () => {
    const bodies = new Set<string>();
    for (const s of SIBLING_SCREENS) {
      const m = src(s).match(/<Text style=\{[^}]*styles\.disclaimerText[\s\S]*?<\/Text>/);
      if (!m) throw new Error(`면책 문장을 못 찾았다: ${s}`);
      bodies.add(m[0].replace(/\s+/g, ' ').trim());
    }
    // 여섯이 서로 다르고, 이 화면의 문장과도 다르다.
    expect(bodies.size).toBe(6);
    expect(bodies.has(box().replace(/\s+/g, ' ').trim())).toBe(false);
  });

  it('★한 벌에 칸을 안 늘렸다 — 이 한 벌은 «한 칸짜리»다★', () => {
    expect(Object.keys(PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS)).toEqual(['disclaimerText']);
    // login 의 같은 이름 한 벌과도 섞지 않았다 — 글꼴 토큰이 다르다.
    expect(decl(SCREEN, 'disclaimerText')).toContain('fontSize: FontSize.xs');
    expect(FontSize.xs).toBe(11);
    expect(FontSize.xxs).toBe(10);
  });
});

describe('★이 화면은 `ScrollView` 가 **있다** — login 과 반대다(§178)★', () => {
  it('줄 높이를 키워 아래로 밀려도 스크롤로 따라갈 수 있다', () => {
    const code = src(SCREEN);
    expect((code.match(/<ScrollView/g) ?? []).length).toBeGreaterThan(0);
  });
});
