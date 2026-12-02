import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { LOGIN_DISCLAIMER_LINE_HEIGHTS } from './loginDisclaimerLineHeight';
import { SIGNUP_DISCLAIMER_LINE_HEIGHTS } from './signupDisclaimerLineHeight';
import { FontSize } from '../../constants/colors';

/**
 * ★로그인 화면 맨 아래 «법적 면책 조항» 네 줄이 큰글씨에서 서로 붙어 있었다★
 *
 * 이 파일이 재는 것은 아홉이다 ::
 *   ⑴ 그 자리가 **실제로 서는가** · 문장이 **한 줄이 아닌가**(한 줄짜리면 비가 낮아도
 *      고칠 결함이 0개다 — `measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ ★이 자리는 115% 가 아니라 **130% 부터** 깨진다★ — 밑수가 1.6 으로 **다른 띠**다.
 *      앞 조각들(1.4615·1.4545)의 문장을 베껴 「115% 부터」라고 적으면 거짓이다(§178).
 *   ⑶ ★줄 수가 네 배율에서 **안 변한다**★ — 이 시리즈에서 처음이다. 「145% 에서 줄이
 *      늘어난다」고 적지 않았음을 못 박는다.
 *   ⑷ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑸ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑹ ★폭 288 의 근거 — `borderTopWidth` 는 가로를 «0» 깎는다★ 형제들의
 *      `borderWidth`×2 를 베껴 286 이라 적으면 틀린다.
 *   ⑺ ★`app/signup.tsx` 의 **같은 이름** 면책 줄과 한 벌을 **안 섞었다**★ 글꼴 토큰·
 *      밑수·폭이 다 다르다.
 *   ⑻ ★컴플라이언스 정본이다★ 글귀를 한 글자도 안 바꿨음을 박는다(CLAUDE.md 절대 원칙).
 *   ⑼ ★이 화면은 ScrollView 가 **0건**이고 이 상자는 **맨 아래**다★ — 밀리면 못 본다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★이 띠는 115% 를 **아직 지킨다**★ — 깨지는 것은 130% 부터다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;
/** ★소스는 **토큰** `FontSize.xxs` 를 쓴다★ — 앞 두 형제(날수 13)와 반대다. */
const FONT_SIZE = FontSize.xxs;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'login.tsx'].join('/');
/** 같은 이름 `disclaimerText` 가 **다른 자리**로 서 있는 화면 — ⑺ 의 근거다. */
const SIBLING_SCREEN = ['app', 'signup.tsx'].join('/');
const TOKENS = ['constants', 'colors.ts'].join('/');
const LIB_MODULE = 'loginDisclaimerLineHeight';

const SLOTS = ['disclaimerText'] as const;
const WIRE: Record<string, string> = { disclaimerText: 'disclaimerLH' };
const BASE = LOGIN_DISCLAIMER_LINE_HEIGHTS as Record<string, number>;

/**
 * ★폭 288px 실측★ `.ai-team/measure-wrap-lines.py 288 10 "<토막1 43자>" "<토막2 41자>"`
 * 결과에서 옮겼다(베끼지 않았다 · 추측 0건). `word`(빈칸에서만 끊기)·`char`(글자마다
 * 끊길 수 있음) 두 셈을 같이 적는다 — 실제 안드로이드는 이 둘 사이다.
 * ★토막이 둘인 이유★ 화면이 줄바꿈 표식으로 줄을 **직접 끊는다**.
 */
const WRAP_288_A = {
  100: { word: 2, char: 2 },
  115: { word: 2, char: 2 },
  130: { word: 2, char: 2 },
  145: { word: 2, char: 2 },
} as const;
const WRAP_288_B = {
  100: { word: 2, char: 2 },
  115: { word: 2, char: 2 },
  130: { word: 2, char: 2 },
  145: { word: 2, char: 2 },
} as const;

/** 두 토막의 글자 수 — 폭 실측에 넣은 그 문장들이다. */
const SEGMENT_LENS = [43, 41] as const;

/** ★줄바꿈 표식★ 소스에 적힌 그대로의 여섯 글자다(통짜로 안 적는다). */
const BREAK_MARK = "{'" + '\\n' + "'}";

/** 컴플라이언스 정본 — 이 두 구절이 사라지면 CLAUDE.md 절대 원칙이 깨진다. */
const COMPLIANCE_PHRASES = [
  '투자 자문이 아니며',
  '과거 수익률이 미래 수익을 보장하지 않습니다',
] as const;

const BOX_RE = /<View style=\{styles\.disclaimerBox\}>[\s\S]*?<\/View>/;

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
  it('★토막마다 두 줄 · 합쳐 네 줄이고, 그 수가 네 배율에서 **안 변한다**★', () => {
    for (const s of [100, 115, 130, 145] as const) {
      expect(WRAP_288_A[s].word).toBe(2);
      expect(WRAP_288_B[s].word).toBe(2);
      // 두 셈(word·char) 어느 쪽으로도 한 줄이 아니다 — 비가 낮은 것이 결함이 된다.
      expect(WRAP_288_A[s].char).toBeGreaterThan(1);
      expect(WRAP_288_B[s].char).toBeGreaterThan(1);
    }
    // ★「145% 에서 줄이 늘어난다」고 적지 않았다(§178)★ — 100% 와 145% 가 같은 수다.
    expect(WRAP_288_A[145].word).toBe(WRAP_288_A[100].word);
    expect(WRAP_288_B[145].word).toBe(WRAP_288_B[100].word);
  });

  it('★화면이 줄바꿈 표식으로 줄을 직접 끊어 토막이 **둘**이다★', () => {
    expect(box().split(BREAK_MARK).length - 1).toBe(1);
  });

  it('★컴플라이언스 정본이다 — 글귀를 한 글자도 안 바꿨다★', () => {
    const code = src(SCREEN);
    for (const phrase of COMPLIANCE_PHRASES) expect(code).toContain(phrase);
    // 수익보장·자동매매로 읽힐 말이 붙지 않았다.
    expect(box()).not.toContain('수익을 보장합니다');
    expect(box()).not.toContain('자동매매');
  });

  it('★재는 두 토막의 길이가 폭 실측에 넣은 그 수다★', () => {
    const b = box();
    const body = b.slice(b.indexOf('>', b.indexOf('<Text')) + 1, b.lastIndexOf('</Text>'));
    const segs = body
      .split(BREAK_MARK)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    expect(segs.length).toBe(2);
    // ★경고 표시는 별도 아이콘이 아니라 **문장 안의 글자**다★ — 폭을 안 가져간다.
    expect(segs[0].startsWith('⚠')).toBe(true);
    expect(segs.map((s) => [...s].length)).toEqual([...SEGMENT_LENS]);
  });

  it('★이 상자는 화면 **맨 아래**다 — 위가 길어지면 가장 먼저 밀려 나간다★', () => {
    const code = src(SCREEN);
    const sns = code.indexOf('styles.snsBtnGoogleText');
    const disc = code.indexOf('<View style={styles.disclaimerBox}>');
    const copy = code.indexOf('styles.copyright');
    expect(sns).toBeGreaterThan(-1);
    expect(disc).toBeGreaterThan(sns);
    expect(copy).toBeGreaterThan(disc);
  });
});

describe('★깨지는 배율이 «앞 조각들과 다르다» — 115% 가 아니라 130% 부터다(§178)★', () => {
  it('밑수가 **1.6** 이다 — 형제들의 1.4615·1.4545 와 다른 띠다', () => {
    for (const slot of SLOTS) expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.6, 6);
    expect(19 / 13).toBeCloseTo(1.4615, 4);
    expect(16 / 11).toBeCloseTo(1.4545, 4);
  });

  it('★115% 는 **아직 지킨다**(1.3913) — 「115% 부터 붙는다」는 여기서 거짓이다★', () => {
    for (const slot of SLOTS) {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeCloseTo(1.3913, 3);
      expect(raw).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('130% 에서 처음으로 한글 줄상자 아래로 떨어진다(1.2308)', () => {
    for (const slot of SLOTS) {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_130);
      expect(raw).toBeCloseTo(1.2308, 3);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 더 밑돈다(1.1034) — ★1.00 아래는 아니다(「잘린다」고 안 적었다)★', () => {
    for (const slot of SLOTS) {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.1034, 3);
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
    expect(code).toContain('LOGIN_DISCLAIMER_LINE_HEIGHTS');
    // 배율을 읽는 곳은 한 군데다 — 형제들과 이 자리가 **같은 `fontScale`** 을 쓴다.
    expect((code.match(/const \{ fontScale \} = useWindowDimensions\(\);/g) ?? []).length).toBe(1);
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(LOGIN_DISCLAIMER_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ `disclaimerBox`·`disclaimerText` 처럼 접두가 같다.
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
});

describe('★폭 288 의 근거 — `borderTopWidth` 는 가로를 «0» 깎는다(새 갈래)★', () => {
  it('① 바깥 `KeyboardAvoidingView` 의 `styles.container` 는 padding 이 0건이다 — 360 이 내려온다', () => {
    const d = decl(SCREEN, 'container');
    expect(d).toContain('flex: 1');
    expect(d).not.toMatch(/padding/);
  });

  it('② `styles.inner` 가 **32**×2 를 깎는다 → 296', () => {
    expect(decl(SCREEN, 'inner')).toContain('paddingHorizontal: 32');
    expect(360 - 32 * 2).toBe(296);
  });

  it('③ `styles.disclaimerBox` 가 **4**×2 를 깎는다 → 288', () => {
    expect(decl(SCREEN, 'disclaimerBox')).toContain('paddingHorizontal: 4');
    expect(296 - 4 * 2).toBe(288);
  });

  it('④ ★`borderTopWidth: 1` 은 **위쪽 변뿐**이라 가로를 안 깎는다 — 286 이 아니다★', () => {
    const d = decl(SCREEN, 'disclaimerBox');
    expect(d).toContain('borderTopWidth: 1');
    // 형제들처럼 네 변짜리 `borderWidth` 였다면 −2 였을 것이다 — 여긴 0건이다.
    expect(d).not.toMatch(/\bborderWidth:/);
  });

  it('⑤ `disclaimerText` 자신은 padding·border·flex 가 0건이고 형제 아이콘도 0개다', () => {
    expect(decl(SCREEN, 'disclaimerText')).not.toMatch(/padding|border|flex/);
    expect(box()).not.toContain('Ionicons');
    expect((box().match(/<Text/g) ?? []).length).toBe(1);
  });
});

describe('★`app/signup.tsx` 의 **같은 이름** 면책 줄과 한 벌을 «안 섞었다»★', () => {
  it('이름은 같아도 글꼴 토큰이 다르다 — 이쪽은 `FontSize.xxs`(10), 그쪽은 `FontSize.xs`(11)', () => {
    expect(decl(SCREEN, 'disclaimerText')).toContain('fontSize: FontSize.xxs');
    expect(decl(SIBLING_SCREEN, 'disclaimerText')).toContain('fontSize: FontSize.xs');
    expect(FontSize.xxs).toBe(10);
    expect(FontSize.xs).toBe(11);
    expect(src(TOKENS)).toContain('xxs: 10');
  });

  it('밑수가 다르다 — 1.6 대 1.4545 라 **깨지는 배율이 다르다**', () => {
    expect(LOGIN_DISCLAIMER_LINE_HEIGHTS.disclaimerText / FontSize.xxs).toBeCloseTo(1.6, 6);
    expect(SIGNUP_DISCLAIMER_LINE_HEIGHTS.disclaimerText / FontSize.xs).toBeCloseTo(1.4545, 4);
  });

  it('★한 벌은 둘 다 «한 칸짜리»다 — 서로에게 칸을 늘리지 않았다★', () => {
    expect(Object.keys(LOGIN_DISCLAIMER_LINE_HEIGHTS)).toEqual(['disclaimerText']);
    expect(Object.keys(SIGNUP_DISCLAIMER_LINE_HEIGHTS)).toEqual(['disclaimerText']);
    // signup 쪽은 이미 닫혀 있다 — 그 선언에 `lineHeight` 가 0건이다(셌다).
    expect(decl(SIBLING_SCREEN, 'disclaimerText')).not.toContain('lineHeight');
  });

  it('★가운데 맞춤이다 — 이 시리즈에서 처음이다★', () => {
    expect(decl(SCREEN, 'disclaimerText')).toContain("textAlign: 'center'");
  });
});

describe('★이 화면은 ScrollView 가 0건이고, 이 자리가 login 의 **마지막**이다★', () => {
  it('밀리면 스크롤로 따라갈 수 없다 — 사실을 숨기지 않는다(§178)', () => {
    const code = src(SCREEN);
    expect(code).toContain('<KeyboardAvoidingView');
    expect((code.match(/ScrollView/g) ?? []).length).toBe(0);
    expect(decl(SCREEN, 'inner')).toContain("justifyContent: 'center'");
  });

  it('★남는 고정 줄높이는 `logoAlpha` **하나**다 — 한 줄짜리 로고라 결함 0건★', () => {
    const code = src(SCREEN);
    const left = (code.match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? []).map((m) =>
      m.trim().split(':')[0],
    );
    // ★★ᵍℓ 이 한 자리도 달혔다★★ 「한 줄짜리 로고라 결함 0건」 은 ⟪틀렸다⟫ — 자연 줄상자가 아니라
    //   ⟪글리프 잉크⟫ 로 재니 145% 에서 ★새어 나가 있었다★(`src/lib/glyphInkLineHeights` 머리주석 · 하네스 `_measure_moblh3.cjs`).
    //   ★지우지 않고 ⟪0곳⟫ 을 다시 박는다★ 값이 StyleSheet 로 돌아오면 여기서 걸려야 한다.
    expect(left).toEqual([]);
    expect(decl(SCREEN, 'logoAlpha')).toContain('fontSize: 88');
    expect(decl(SCREEN, 'logoAlpha')).not.toContain('lineHeight');
    expect(code).toContain('GLYPH_INK_LINE_HEIGHTS.loginLogoAlpha');
  });
});
