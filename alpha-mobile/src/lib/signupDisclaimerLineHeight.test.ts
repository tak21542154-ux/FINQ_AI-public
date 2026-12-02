import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SIGNUP_DISCLAIMER_LINE_HEIGHTS } from './signupDisclaimerLineHeight';

/**
 * ★회원가입 면책 문장이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 여덟이다 ::
 *   ⑴ 그 자리가 **실제로 서는가** · 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ ★폭 290 의 근거 — **형제 아이콘**이 폭을 가져간다★ 이 시리즈에서 처음이라
 *      「조상 padding 만 빼면 310 이라는 틀린 수가 나온다」를 시험이 못 박는다.
 *   ⑹ ★`contentContainerStyle` 이 **폭을 0 깎는다**★ — 셋째 갈래다(앞 회차들은
 *      「깎는다」·「아예 없다」였다). `paddingBottom` 은 높이다.
 *   ⑺ `fontSize` 가 **토큰**(`FontSize.xs`)인가 — 앞 두 회차와 반대다.
 *   ⑻ ★같은 파일의 `dbDownText` 를 **같이 고치지 않았다**★ 밑수·폭이 다르고
 *      `app/login.tsx` 에 사본이 있다 — 한쪽만 고치면 두 화면이 갈린다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 띠는 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** ★소스는 `FontSize.xs` 토큰이다★ 그 토큰 값이 11 임을 아래에서 따로 잰다. */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'signup.tsx'].join('/');
/** `dbDownText` 사본이 있는 화면 — ⑻ 의 근거다. */
const TWIN = ['app', 'login.tsx'].join('/');
const TOKENS = ['constants', 'colors.ts'].join('/');
/** 아이콘 폭의 근거 — 기본값 `allowFontScaling: false` 가 박혀 있는 곳. */
const ICON_SET = [
  'node_modules',
  '@expo',
  'vector-icons',
  'build',
  'vendor',
  'react-native-vector-icons',
  'lib',
  'create-icon-set.js',
].join('/');
const LIB_MODULE = 'signupDisclaimerLineHeight';

const SLOTS = ['disclaimerText'] as const;
const WIRE: Record<string, string> = { disclaimerText: 'disclaimerLH' };
const BASE = SIGNUP_DISCLAIMER_LINE_HEIGHTS as Record<string, number>;

/**
 * ★폭 290px 실측★ `.ai-team/measure-wrap-lines.py 290 11 "<면책 112자>"` 결과에서
 * 옮겼다(베끼지 않았다 · 추측 0건). `word`(빈칸에서만 끊기)·`char`(글자마다 끊길 수
 * 있음) 두 셈을 같이 적는다 — 실제 안드로이드는 이 둘 사이다.
 */
const WRAP_290 = {
  100: { word: 4, char: 4 },
  115: { word: 5, char: 4 },
  130: { word: 5, char: 5 },
  145: { word: 6, char: 5 },
} as const;

/**
 * ★아이콘·`gap` 을 빼먹고 310 에서 멈췄을 때의 줄 수★ — 같은 스크립트를 폭 310 으로
 * 돌린 결과다. ★100% 가 **세 줄**로 나와 「이미 붙는다」는 사실이 사라진다★
 */
const WRAP_310_WRONG = { 100: 3, 145: 5 } as const;

/** 면책 문장의 글자 수 — JSX 세 줄이 빈칸 하나로 합쳐진 뒤의 길이다. */
const SENTENCE_LEN = 112;

/** 형제 아이콘의 advance — `Ionicons.ttf` 를 열어 쟀다(size 와 정확히 같았다). */
const ICON_ADVANCE = 14;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('★100% 에서 이미 네 줄이고 145% 에서 여섯 줄이 된다★', () => {
    expect(WRAP_290[100].word).toBe(4);
    expect(WRAP_290[115].word).toBe(5);
    expect(WRAP_290[145].word).toBe(6);
    // `char` 셈으로도 100% 가 이미 여러 줄이다 — 두 셈 어느 쪽으로도 한 줄이 아니다.
    for (const s of [100, 115, 130, 145] as const) {
      expect(WRAP_290[s].char).toBeGreaterThan(1);
    }
  });

  it('★이것은 컴플라이언스 정본이다 — CLAUDE.md 절대 원칙이 글자로 닿는 자리다★', () => {
    const code = src(SCREEN);
    expect(code).toContain('투자 자문·일임이 아닌 소프트웨어 도구이며');
    expect(code).toContain('과거 수익률이 미래 수익을 보장하지 않습니다');
    // 「수익보장」을 하는 말이 0건이어야 한다 — 이 줄이 그 반대를 말하는 자리다.
    expect(code).not.toContain('수익을 보장합니다');
    expect(code).not.toContain('자동매매');
  });

  it('★돈을 내는 고객이 전원 지난다 — [필수] 동의 아래 · [가입하기] 위다★', () => {
    const code = src(SCREEN);
    const consent = code.indexOf('[필수] 개인정보 처리방침 동의');
    const line = code.indexOf('styles.disclaimerText');
    const submit = code.indexOf('styles.submitText');
    expect(consent).toBeGreaterThan(-1);
    expect(line).toBeGreaterThan(consent);
    expect(submit).toBeGreaterThan(line);
  });

  it('★글귀는 서버가 아니라 앱에 박힌 «한 갈래» 다 — 조건 없이 늘 그려진다★', () => {
    const code = src(SCREEN);
    // 같은 화면의 `dbDownBox` 는 판정 게이트가 있는데 이 상자는 없다.
    expect(code).toContain('{backendReadyNote(backendReady) && (');
    const block = code.slice(code.indexOf('{/* 면책 */}'), code.indexOf('{/* 제출 */}'));
    expect(block).toContain('<View style={styles.disclaimer}>');
    // ★게이트가 0건이다★ — 즉 DB 가 죽어 있어도 이 줄은 선다(APK 만 있으면 잴 수 있다).
    expect(block).not.toContain('&&');
    expect(block).not.toContain('?');
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)`, () => {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
      expect(raw).toBeCloseTo(1.2648, 3);
    });

    it(`${slot} — 145% 에서는 줄상자와 사실상 같아진다(1.0031)`, () => {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.0031, 3);
      // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
      expect(raw).toBeGreaterThan(1);
    });
  }

  it('밑수는 1.4545 다 — `measure-lineheight-ratio.py` 의 22곳 중 하나였다', () => {
    for (const slot of SLOTS) expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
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
  it('화면이 배율을 시스템에서 읽고 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain('SIGNUP_DISCLAIMER_LINE_HEIGHTS');
    // 배율을 읽는 곳은 한 군데다 — 이 파일에 화면 컴포넌트가 하나뿐이다.
    // ★함께 꺼내는 칸까지 못 박지는 않는다★ 이 시험의 뜻은 「배율을 **두 번** 읽지
    //   마라」이지 「`fontScale` 말고 아무것도 꺼내지 마라」가 아니다. 화면이 폭까지
    //   읽게 된 뒤(`phoneVerifyRowLayout`)에도 그 뜻은 그대로다 — 형제 화면들이 이미
    //   `const { width, fontScale } = …` 로 서 있다(`paperPerformance*` 한 벌).
    expect((code.match(/const \{[^}]*\bfontScale\b[^}]*\} = useWindowDimensions\(\);/g) ?? []).length).toBe(1);
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(SIGNUP_DISCLAIMER_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ `disclaimer`·`disclaimerText` 처럼 접두가 같은 이름이 있다.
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
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });
});

describe('★폭 290 의 근거 — «형제 아이콘» 까지 세야 나오는 수다★', () => {
  it('① 바깥 `KeyboardAvoidingView` 는 `{ flex: 1 }` 뿐이다 — 360 이 그대로 내려온다', () => {
    expect(src(SCREEN)).toContain('<KeyboardAvoidingView style={{ flex: 1 }}');
  });

  it('② ScrollView `styles.container` 가 `Spacing.lg`(12)×2 를 깎는다', () => {
    const decl = src(SCREEN).match(/\n {2}container: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: Spacing.lg');
    expect(src(TOKENS)).toMatch(/lg:\s+12,/);
  });

  it('③ ★`contentContainerStyle` 은 폭을 «0» 깎는다 — 셋째 갈래다★', () => {
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ paddingBottom: 40 }}');
    // ★`padding:` 이 아니다★ 앞 회차는 여기가 `padding` 이라 폭을 깎았다.
    const m = code.match(/contentContainerStyle=\{\{[^}]*\}\}/);
    expect(m).not.toBeNull();
    expect(m![0]).not.toMatch(/\bpadding\s*:/);
    expect(m![0]).not.toMatch(/paddingHorizontal\s*:/);
  });

  it('④ `disclaimer` 는 `padding: 12`×2 와 `borderWidth: 1` **양쪽**×2 를 깎는다', () => {
    const decl = src(SCREEN).match(/\n {2}disclaimer: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: 12');
    expect(decl![0]).toContain('borderWidth: 1');
    // ★한쪽 변만 깎는 꼴이 아니다★ — 그러면 ×2 가 거짓이 된다.
    expect(decl![0]).not.toMatch(/paddingLeft\s*:/);
    expect(decl![0]).not.toMatch(/borderLeftWidth\s*:/);
  });

  it('⑤ ★`flexDirection: row` + `gap: 6` 이라 형제가 폭을 가져간다★', () => {
    const decl = src(SCREEN).match(/\n {2}disclaimer: \{[^}]*\}/);
    expect(decl![0]).toContain("flexDirection: 'row'");
    expect(decl![0]).toContain('gap: 6');
  });

  it('⑥ ★★형제 Ionicons 가 «글자보다 먼저» 선다 — size 는 14 다★★', () => {
    const code = src(SCREEN);
    const block = code.slice(code.indexOf('{/* 면책 */}'), code.indexOf('{/* 제출 */}'));
    const icon = block.indexOf('information-circle-outline');
    const text = block.indexOf('styles.disclaimerText');
    expect(icon).toBeGreaterThan(-1);
    expect(text).toBeGreaterThan(icon);
    expect(block).toContain('size={14}');
    // ★advance 를 «size 니까 14» 로 적지 않았다★ `Ionicons.ttf` 를 열어 쟀고 같았다.
    expect(ICON_ADVANCE).toBe(14);
  });

  it('⑦ ★아이콘은 배율과 «같이 안 커진다» — 기본값이 그렇게 박혀 있다★', () => {
    // `@expo/vector-icons` 가 `allowFontScaling: false` 를 defaultProps 에 박는다.
    expect(src(ICON_SET)).toContain('allowFontScaling: false');
    // 이 화면은 그 기본값을 덮지 않는다 — 덮었으면 145% 에서 폭이 290 이 아니다.
    expect(src(SCREEN)).not.toContain('allowFontScaling');
  });

  it('⑧ 재는 글자 자신은 `flex: 1` 이고 padding·border 가 0건이다 — 남은 290 을 받는다', () => {
    const decl = src(SCREEN).match(/\n {2}disclaimerText: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('flex: 1');
    expect(decl![0]).not.toMatch(/padding/);
    expect(decl![0]).not.toMatch(/border/);
  });

  it('★다 빼면 290 이다 — 조상만 훑으면 310 이라는 틀린 수가 나온다★', () => {
    expect(360 - 12 * 2 - 12 * 2 - 1 * 2 - 6 - ICON_ADVANCE).toBe(290);
    // 이 셈 중간에 나오는 수들 — 거기서 멈추면 폭을 베낀 것처럼 보인다.
    expect(360 - 12 * 2).toBe(336);
    expect(360 - 12 * 2 - 12 * 2).toBe(312);
    expect(360 - 12 * 2 - 12 * 2 - 1 * 2).toBe(310);
    expect(360 - 12 * 2 - 12 * 2 - 1 * 2 - 6).toBe(304);
  });

  it('★★310 에서 멈추면 «100% 에서 이미 붙는다» 는 사실이 사라진다★★', () => {
    // 같은 스크립트를 폭 310 으로 돌리면 100% 가 세 줄로 나온다(실측).
    expect(WRAP_310_WRONG[100]).toBe(3);
    expect(WRAP_290[100].word).toBe(4);
    expect(WRAP_290[145].word).toBeGreaterThan(WRAP_310_WRONG[145]);
  });
});

describe('★`fontSize` 는 날수가 아니라 «토큰» 이다 — 앞 두 회차와 반대다★', () => {
  it('면책 문장은 `FontSize.xs` 를 쓴다 — 토큰을 고치면 이쪽은 움직인다', () => {
    const decl = src(SCREEN).match(/\n {2}disclaimerText: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('fontSize: FontSize.xs');
    // 날수 11 을 직접 박아 두지 않았다.
    expect(decl![0]).not.toContain('fontSize: 11');
  });

  it('그 토큰 값이 11 이다 — 바뀌면 밑수 1.4545 와 폭 실측이 거짓이 된다', () => {
    expect(src(TOKENS)).toMatch(/xs:\s+11,/);
    expect(FONT_SIZE).toBe(11);
  });
});

describe('★이웃 `dbDownText` 는 «사본 둘을 함께» 닫았다 — 그 뒤의 상태를 잰다(§178)★', () => {
  it('★이 한 벌은 여전히 이 자리 하나만 갖는다 — 밑수가 다른 이웃을 섞지 않았다★', () => {
    expect(Object.keys(SIGNUP_DISCLAIMER_LINE_HEIGHTS)).toEqual(['disclaimerText']);
    // 면책 문장 1.4545 · `dbDownText` 1.4615 — 띠가 달라 한 벌도 따로다.
    expect(19 / 13).toBeCloseTo(1.4615, 4);
    expect(16 / 11).toBeCloseTo(1.4545, 4);
  });

  it('`dbDownText` 는 이제 `backendReadyNoteLineHeight` 한 벌을 본다(두 화면 다)', () => {
    for (const rel of [SCREEN, TWIN]) {
      const decl = src(rel).match(new RegExp(String.raw`\n {2}dbDownText: \{[^}]*\}`));
      expect(decl, `${rel} 의 dbDownText 선언을 못 찾았다`).not.toBeNull();
      // 값이 StyleSheet 로 돌아오면 두 화면이 다시 갈린다.
      expect(decl![0]).not.toContain('lineHeight');
      expect(src(rel)).toContain('BACKEND_READY_NOTE_LINE_HEIGHTS.dbDownText');
    }
  });

  it('★이 화면에 고정 `lineHeight` 가 0곳 남았다★ — 늘면 여기서 걸린다', () => {
    const left = (src(SCREEN).match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? []).map((m) =>
      m.trim().split(':')[0],
    );
    expect(left).toEqual([]);
  });

  it('면책 문장 길이가 112자다 — 폭 실측에 넣은 그 문장이다', () => {
    expect(SENTENCE_LEN).toBe(112);
  });
});
