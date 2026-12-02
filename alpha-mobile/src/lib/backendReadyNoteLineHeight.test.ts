import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { BACKEND_READY_NOTE_LINE_HEIGHTS } from './backendReadyNoteLineHeight';
import { BACKEND_DB_DOWN_NOTE } from './backendReadyNote';

/**
 * ★DB 가 죽은 회의 「지금은 로그인/가입할 수 없습니다」 상자가 큰글씨에서 붙어 있었다★
 *
 * ★★이 시리즈에서 처음으로 «사본이 둘» 이다★★ 그래서 이 파일은 앞 회차들과 달리
 * **두 화면을 나란히** 잰다 — 한쪽만 고치면 큰글씨 고객이 보는 두 화면이 갈린다.
 *
 * 이 파일이 재는 것은 아홉이다 ::
 *   ⑴ 그 자리가 실제로 서는가 · 문장이 **한 줄이 아닌가**(두 화면 따로).
 *   ⑵ 고치기 전 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4615).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **두 화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 안 바뀐다.
 *   ⑸ ★★두 화면이 **같은 한 벌**을 본다★★ — 칸이 하나뿐이고 둘 다 같은 이름을 부른다.
 *   ⑹ ★폭이 두 화면에서 **다르다**★ signup **310** · login **270**.
 *      login 은 `inner` 의 `paddingHorizontal: 32` 라 조상 사슬이 아예 다르다.
 *   ⑺ `fontSize` 가 **날수 13** 인가 — 앞 회차(`FontSize.xs` 토큰)와 반대다.
 *   ⑻ 글귀가 **한 벌**인가 — 뒤에 붙는 본문이 두 화면에서 글자까지 같은가.
 *   ⑼ ★같이 안 고친 자리★ login 의 `expiredText` 는 밑수가 같아도 **다른 갈래**다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 띠도 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** ★소스가 **날수 13** 을 그대로 적어 두었다★ `FontSize.base` 토큰이 아니다. */
const FONT_SIZE = 13;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다.
 */
const SIGNUP = ['app', 'signup.tsx'].join('/');
const LOGIN = ['app', 'login.tsx'].join('/');
const TOKENS = ['constants', 'colors.ts'].join('/');
const LIB_MODULE = 'backendReadyNoteLineHeight';
const SET_NAME = 'BACKEND_READY_NOTE_LINE_HEIGHTS';

/** 두 화면 — ★같은 이름·같은 배선 이름을 쓴다★ */
const SCREENS = [
  { name: 'signup', rel: SIGNUP, width: 310, prefix: '🔴 지금은 가입할 수 없습니다 — ' },
  { name: 'login', rel: LOGIN, width: 270, prefix: '🔴 지금은 로그인할 수 없습니다 — ' },
] as const;

const SLOT = 'dbDownText';
/** 두 화면이 같은 배선 이름을 쓴다 — 한 벌이라는 것이 읽는 사람 눈에도 보이게. */
const WIRE = 'dbDownLH';
const BASE = BACKEND_READY_NOTE_LINE_HEIGHTS.dbDownText;

/**
 * ★줄 수 실측★ `.ai-team/measure-wrap-lines.py <폭> 13 "<문장>"` 결과에서 옮겼다
 * (두 화면을 **따로** 돌렸다 · 베끼지 않았다 · 추측 0건). `word`(빈칸에서만 끊기)·
 * `char`(글자마다 끊길 수 있음) 두 셈을 같이 적는다 — 실제 안드로이드는 이 둘 사이다.
 */
const WRAP = {
  /** 폭 310 · 92자 */
  signup: {
    100: { word: 3, char: 3 },
    115: { word: 4, char: 4 },
    130: { word: 4, char: 4 },
    145: { word: 5, char: 5 },
  },
  /** 폭 **270** · 93자 — ★100% 에 이미 네 줄이다★ */
  login: {
    100: { word: 4, char: 4 },
    115: { word: 4, char: 4 },
    130: { word: 5, char: 5 },
    145: { word: 5, char: 5 },
  },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 상자는 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('★두 화면 다 여러 줄이다 — login 은 100% 에서 이미 네 줄★', () => {
    expect(WRAP.login[100].word).toBe(4);
    expect(WRAP.signup[100].word).toBe(3);
    // 붙기 시작하는 115% 에서는 두 화면 다 네 줄이다.
    expect(WRAP.signup[115].word).toBe(4);
    expect(WRAP.login[115].word).toBe(4);
    for (const s of [100, 115, 130, 145] as const) {
      expect(WRAP.signup[s].char).toBeGreaterThan(1);
      expect(WRAP.login[s].char).toBeGreaterThan(1);
    }
  });

  it('★이 문장의 일은 «고객님 설정 문제가 아니다» 를 알리는 것이다★', () => {
    expect(BACKEND_DB_DOWN_NOTE).toContain('고객님 설정 문제가 아닙니다');
    expect(BACKEND_DB_DOWN_NOTE).toContain('잠시 후 다시 시도해 주시고');
    // §178 — 안 끝난 일을 끝났다고 말하지 않는다.
    expect(BACKEND_DB_DOWN_NOTE).toContain('끝내지 못했습니다');
  });

  it('★DB 가 죽은 회에만 뜬다 — 두 화면 다 같은 판정 게이트다★', () => {
    for (const s of SCREENS) {
      expect(src(s.rel)).toContain('{backendReadyNote(backendReady) && (');
    }
  });

  it('★글귀 본문은 두 화면에서 «글자까지» 같다 — 앞머리만 다르다★', () => {
    for (const s of SCREENS) {
      const code = src(s.rel);
      expect(code).toContain(s.prefix + '{backendReadyNote(backendReady)}');
    }
    // 앞머리가 다르므로 문장 길이도 다르다 — 줄 수를 따로 잰 이유다.
    expect(SCREENS[0].prefix).not.toBe(SCREENS[1].prefix);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  it('밑수는 **1.4615** 다 — 「1.4545 띠 22곳」 목록에는 **없는** 자리다', () => {
    expect(BASE / FONT_SIZE).toBeCloseTo(1.4615, 4);
    expect(BASE / FONT_SIZE).not.toBeCloseTo(1.4545, 4);
  });

  it('적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2709)', () => {
    const raw = BASE / (FONT_SIZE * SCALE_115);
    expect(raw).toBeLessThan(KO_MIN_RATIO);
    expect(raw).toBeCloseTo(1.2709, 3);
  });

  it('145% 에서는 줄상자와 사실상 같아진다(1.0080)', () => {
    const raw = BASE / (FONT_SIZE * SCALE_145);
    expect(raw).toBeCloseTo(1.008, 3);
    // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
    expect(raw).toBeGreaterThan(1);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const scale of SCALES) {
    it(`${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
      expect(scaledLineHeight(BASE, scale) / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    expect(scaledLineHeight(BASE, 1)).toBe(BASE);
    expect(scaledLineHeight(BASE, 0.85)).toBe(BASE);
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(BASE, undefined)).toBe(BASE);
    expect(scaledLineHeight(BASE, NaN)).toBe(BASE);
  });
});

describe('★★두 화면이 «같은 한 벌» 을 본다 — 사본이 둘이라 이게 핵심이다★★', () => {
  it('한 벌에 칸이 하나뿐이다 — 늘리려면 두 화면의 폭·줄 수를 따로 재고 적어라', () => {
    expect(Object.keys(BACKEND_READY_NOTE_LINE_HEIGHTS)).toEqual([SLOT]);
    expect(BASE).toBe(19);
  });

  for (const s of SCREENS) {
    it(`${s.name} — 한 벌을 들여오고 배율을 시스템에서 읽는다`, () => {
      const code = src(s.rel);
      expect(code).toContain(LIB_MODULE);
      expect(code).toContain(SET_NAME);
      expect(code).toContain('useWindowDimensions');
      // ★함께 꺼내는 칸까지 못 박지는 않는다★ 뜻은 「배율을 **두 번** 읽지 마라」이지
      //   「`fontScale` 말고 아무것도 꺼내지 마라」가 아니다. signup 은 큰글씨에서
      //   인증 버튼 줄을 내리려고 폭까지 읽는다(`phoneVerifyRowLayout`).
      expect(
        (code.match(/const \{[^}]*\bfontScale\b[^}]*\} = useWindowDimensions\(\);/g) ?? []).length,
      ).toBe(1);
    });

    it(`${s.name} — 줄 높이를 배율만큼 키우는 계산이 있다`, () => {
      expect(src(s.rel)).toContain(
        `lineHeight: scaledLineHeight(${SET_NAME}.${SLOT}, fontScale)`,
      );
    });

    it(`${s.name} — `+`${SLOT} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다`, () => {
      const code = src(s.rel);
      // ★이름 경계를 봐야 한다★ `dbDownBox`·`dbDownText` 처럼 접두가 같은 이름이 있다.
      const uses = (code.match(new RegExp(String.raw`styles\.${SLOT}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      expect(uses).toBe(1);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${SLOT}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE);
    });

    it(`${s.name} — 값을 StyleSheet 에 다시 적지 않았다`, () => {
      const decl = src(s.rel).match(new RegExp(String.raw`\n {2}${SLOT}: \{[^}]*\}`));
      expect(decl, `${s.name} 의 ${SLOT} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    });
  }

  it('★두 화면이 «같은 이름» 을 부른다 — 이름이 갈리면 한 벌이 아니다★', () => {
    const a = src(SIGNUP);
    const b = src(LOGIN);
    const call = `lineHeight: scaledLineHeight(${SET_NAME}.${SLOT}, fontScale)`;
    expect(a).toContain(call);
    expect(b).toContain(call);
    // 배선 이름까지 같다 — 읽는 사람이 한 벌임을 바로 본다.
    expect(a).toContain(`const ${WIRE} = {`);
    expect(b).toContain(`const ${WIRE} = {`);
  });
});

describe('★폭이 두 화면에서 «다르다» — 같은 값일 거라고 적지 않았다(§178)★', () => {
  it('signup ① ScrollView `container` 가 `Spacing.lg`(12)×2 를 깎는다 → 336', () => {
    const decl = src(SIGNUP).match(/\n {2}container: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: Spacing.lg');
    expect(src(TOKENS)).toMatch(/lg:\s+12,/);
  });

  it('signup ② `contentContainerStyle` 은 폭을 «0» 깎는다(`paddingBottom` 은 높이다)', () => {
    const m = src(SIGNUP).match(/contentContainerStyle=\{\{[^}]*\}\}/);
    expect(m).not.toBeNull();
    expect(m![0]).toContain('paddingBottom: 40');
    expect(m![0]).not.toMatch(/paddingHorizontal\s*:/);
  });

  it('★login ① 조상이 아예 다르다 — `inner` 가 `paddingHorizontal: 32`×2 를 깎는다★', () => {
    const code = src(LOGIN);
    const inner = code.match(/\n {2}inner: \{[^}]*\}/);
    expect(inner).not.toBeNull();
    expect(inner![0]).toContain('paddingHorizontal: 32');
    // ★signup 처럼 12 가 아니다 — 여기서 40px 이 갈린다★
    expect(inner![0]).not.toContain('paddingHorizontal: Spacing.lg');
    // 바깥 `container` 는 padding 0건이라 360 이 그대로 내려온다.
    const outer = code.match(/\n {2}container: \{[^}]*\}/);
    expect(outer).not.toBeNull();
    expect(outer![0]).not.toMatch(/padding/);
  });

  it('★login ② `formArea` 의 `gap: 12` 는 세로다 — 폭을 «0» 깎는다★', () => {
    const decl = src(LOGIN).match(/\n {2}formArea: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('gap: 12');
    // `flexDirection: 'row'` 가 0건이라 기본 세로다 — 형제가 폭을 안 가져간다.
    expect(decl![0]).not.toContain("flexDirection: 'row'");
  });

  for (const s of SCREENS) {
    it(`${s.name} ③ \`dbDownBox\` 가 \`paddingHorizontal: 12\`×2 와 \`borderWidth: 1\`×2 를 깎는다`, () => {
      const decl = src(s.rel).match(/\n {2}dbDownBox: \{[^}]*\}/);
      expect(decl).not.toBeNull();
      expect(decl![0]).toContain('paddingHorizontal: 12');
      expect(decl![0]).toContain('borderWidth: 1');
      // ★한쪽 변만 깎는 꼴이 아니다★ — 그러면 ×2 가 거짓이 된다.
      expect(decl![0]).not.toMatch(/paddingLeft\s*:/);
      expect(decl![0]).not.toMatch(/borderLeftWidth\s*:/);
    });

    it(`${s.name} ④ 재는 글자 자신은 padding·border·flex 가 0건이다`, () => {
      const decl = src(s.rel).match(new RegExp(String.raw`\n {2}${SLOT}: \{[^}]*\}`));
      expect(decl![0]).not.toMatch(/padding/);
      expect(decl![0]).not.toMatch(/border/);
      expect(decl![0]).not.toMatch(/flex/);
    });

    it(`${s.name} ⑤ ★형제 아이콘이 0개다★ — 바로 위 면책 상자(290)와 폭이 다른 이유다`, () => {
      const code = src(s.rel);
      const open = code.indexOf('<View style={styles.dbDownBox}>');
      expect(open).toBeGreaterThan(-1);
      const block = code.slice(open, code.indexOf('</View>', open));
      expect(block).not.toContain('<Ionicons');
      expect(block).toContain(`styles.${SLOT}`);
    });
  }

  it('★다 빼면 signup 310 · login **270** 이다 — 40px 이 갈린다★', () => {
    expect(360 - 12 * 2 - 12 * 2 - 1 * 2).toBe(310);
    expect(360 - 32 * 2 - 12 * 2 - 1 * 2).toBe(270);
    expect(310 - 270).toBe(40);
    // 셈 중간에 나오는 수들 — 거기서 멈추면 폭을 베낀 것처럼 보인다.
    expect(360 - 12 * 2).toBe(336);
    expect(360 - 32 * 2).toBe(296);
    expect(360 - 32 * 2 - 12 * 2).toBe(272);
  });

  it('★좁은 login 이 더 일찍 줄이 는다 — 폭을 따로 잰 것이 실제로 달랐다★', () => {
    expect(WRAP.login[100].word).toBeGreaterThan(WRAP.signup[100].word);
    expect(WRAP.login[130].word).toBeGreaterThan(WRAP.signup[130].word);
  });
});

describe('★`fontSize` 는 토큰이 아니라 «날수 13» 이다 — 앞 회차와 반대다★', () => {
  for (const s of SCREENS) {
    it(`${s.name} — 소스가 \`fontSize: 13\` 을 그대로 적어 두었다`, () => {
      const decl = src(s.rel).match(new RegExp(String.raw`\n {2}${SLOT}: \{[^}]*\}`));
      expect(decl![0]).toContain('fontSize: 13');
      // ★토큰을 고쳐도 이쪽은 안 움직인다★ — 그래서 날수를 밑수 계산에 그대로 썼다.
      expect(decl![0]).not.toContain('fontSize: FontSize.');
    });
  }

  it('`FontSize.base` 도 13 이지만 소스는 그 토큰을 안 쓴다', () => {
    expect(src(TOKENS)).toMatch(/base:13,/);
    expect(FONT_SIZE).toBe(13);
  });
});

describe('★이 조각이 안 고친 자리 · 그 뒤 달라진 자리(§178)★', () => {
  it('★login 의 `expiredText` 는 **뒤 회차가 닫았다** — 이제 제 한 벌을 본다★', () => {
    // ★이 조각은 이 자리를 손대지 않았고(밑수는 같으나 글귀 갈래가 다르다),
    //   뒤 회차가 `sessionExpiredNoticeLineHeight` 한 벌을 세워 닫았다.
    //   ★한 벌은 여전히 **둘**이다 — 사본 수가 다르다(하나 대 둘).★
    const decl = src(LOGIN).match(/\n {2}expiredText: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('fontSize: 13');
    // 값이 StyleSheet 로 돌아오면 그 자리가 다시 배율을 안 따라가는 것이다.
    expect(decl![0]).not.toContain('lineHeight');
    // 밑수는 여전히 같다(19/13) — 그래도 한 벌은 따로다.
    expect(19 / 13).toBeCloseTo(BASE / FONT_SIZE, 6);
    expect(src(LOGIN)).toContain('sessionExpiredNotice');
    expect(src(LOGIN)).toContain('SESSION_EXPIRED_NOTICE_LINE_HEIGHTS.expiredText');
    // ★이 한 벌에 `expiredText` 칸을 늘리지 않았다★ 여긴 두 화면이 같이 보는 자리다.
    expect(Object.keys(BACKEND_READY_NOTE_LINE_HEIGHTS)).toEqual(['dbDownText']);
  });

  it('★두 화면에 남은 고정 `lineHeight` 목록 — 늘면 여기서 걸린다★', () => {
    const left = (rel: string) =>
      (src(rel).match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? []).map((m) => m.trim().split(':')[0]);
    // signup 은 이제 0곳이다 — 이 조각이 마지막 하나를 닫았다.
    expect(left(SIGNUP)).toEqual([]);
    // ★login 은 셋이었는데 뒤 회차가 `expiredText`·`disclaimerText` 를 차례로 닫아
    //   **하나**로 줄었다★ 세어 보고 적었다(짐작 0건) — 남은 하나는 아래에서 왜
    //   안 집었는지를 잰다. ★지우지 않고 다시 박는다★ 값이 StyleSheet 로 돌아오면
    //   그 자리가 다시 배율을 안 따라가는 것이므로 여기서 계속 걸려야 한다.
    // ★★ᵍℓ 이 한 자리도 달혔다★★ 「한 줄짜리 로고라 결함 0건」 은 ⟪틀렸다⟫ — 자연 줄상자가 아니라
    //   ⟪글리프 잉크⟫ 로 재니 145% 에서 ★새어 나가 있었다★(`src/lib/glyphInkLineHeights` 머리주석 · 하네스 `_measure_moblh3.cjs`).
    //   ★지우지 않고 ⟪0곳⟫ 을 다시 박는다★ 값이 StyleSheet 로 돌아오면 여기서 걸려야 한다.
    expect(left(LOGIN)).toEqual([]);
  });

  it('★login 에 남은 하나를 왜 안 집었는지 — 나머지는 뒤 회차가 차례로 닫았다★', () => {
    const code = src(LOGIN);
    // ⓐ `logoAlpha` 는 **한 줄짜리 로고 「α」** 다 — 비가 낮아도 고칠 결함이 0건이다
    //   (`measure-lineheight-ratio.py` 머리주석 「한계」 · 그 스크립트도 이 자리를
    //    「145% 환산비 1.00 아래 3건」 중 하나로 찍었지만 결함 0건으로 적었다).
    const logo = code.match(/\n {2}logoAlpha: \{[^}]*\}/);
    expect(logo![0]).toContain('fontSize: 88');
    expect(logo![0]).not.toContain('lineHeight');
    expect(code).toContain('GLYPH_INK_LINE_HEIGHTS.loginLogoAlpha');
    // ⓑ `disclaimerText` 는 **다른 띠**(fs `FontSize.xxs` 10 / lh 16 → 1.6)이고
    //   글귀도 다르며 `{'\\n'}` 으로 **줄을 직접 끊는다** — 줄 수를 따로 재야 한다.
    const disc = code.match(/\n {2}disclaimerText: \{[^}]*\}/);
    expect(disc![0]).toContain('fontSize: FontSize.xxs');
    // ★그래서 따로 잰 뒤 한 벌(`loginDisclaimerLineHeight`)로 **닫았다**★
    //   밑수가 1.6 이라 115% 가 아니라 **130% 부터** 깨지는 자리였다.
    expect(disc![0]).not.toContain('lineHeight');
    expect(code).toContain('LOGIN_DISCLAIMER_LINE_HEIGHTS.disclaimerText');
    expect(16 / 10).toBeCloseTo(1.6, 6);
    expect(16 / 10).toBeGreaterThan(BASE / FONT_SIZE);
    // ⓒ `expiredText` 도 목록에 없다 — 뒤 회차가 닫았다(바로 위 항목).
  });
});
