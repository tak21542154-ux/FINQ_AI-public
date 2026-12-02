import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SESSION_EXPIRED_NOTICE_LINE_HEIGHTS } from './sessionExpiredNoticeLineHeight';
import { BACKEND_READY_NOTE_LINE_HEIGHTS } from './backendReadyNoteLineHeight';
import { SESSION_EXPIRED_NOTICE, sessionExpiredNotice } from './sessionExpiryRedirect';

/**
 * ★세션 만료 안내가 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 여덟이다 ::
 *   ⑴ 그 자리가 **실제로 서는가** · 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ ★글귀 갈래가 «전부 꺼내 보니» **하나**였다★ — BACKLOG 는 「갈래마다 재라」고
 *      적었는데 소스는 상수 하나 아니면 `null` 이다. 세어서 못 박는다(§178).
 *   ⑶ 고치기 전 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4615).
 *   ⑷ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑸ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑹ ★폭 270 의 근거 — 형제 `dbDownBox` 와 선언을 «대조해» 얻었다★ 베끼지 않았다.
 *   ⑺ ★한 벌을 형제 한 벌에 **섞지 않았다**★ 사본 수가 다르다(하나 대 둘).
 *   ⑻ ★이 화면은 ScrollView 가 **0건**이다★ — 밀리면 버튼을 못 누른다는 사실을 박는다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 띠는 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** ★소스는 **날수 13** 이다★ `FontSize.base` 토큰도 13 이지만 쓰지 않는다. */
const FONT_SIZE = 13;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'login.tsx'].join('/');
/** `expiredText` 가 **0건**이어야 하는 화면 — ⑺ 의 근거다. */
const SIBLING_SCREEN = ['app', 'signup.tsx'].join('/');
const TOKENS = ['constants', 'colors.ts'].join('/');
const LIB_MODULE = 'sessionExpiredNoticeLineHeight';

const SLOTS = ['expiredText'] as const;
const WIRE: Record<string, string> = { expiredText: 'expiredLH' };
const BASE = SESSION_EXPIRED_NOTICE_LINE_HEIGHTS as Record<string, number>;

/**
 * ★폭 270px 실측★ `.ai-team/measure-wrap-lines.py 270 13 "<만료 42자>"` 결과에서
 * 옮겼다(베끼지 않았다 · 추측 0건). `word`(빈칸에서만 끊기)·`char`(글자마다 끊길 수
 * 있음) 두 셈을 같이 적는다 — 실제 안드로이드는 이 둘 사이다.
 */
const WRAP_270 = {
  100: { word: 2, char: 2 },
  115: { word: 2, char: 2 },
  130: { word: 3, char: 3 },
  145: { word: 3, char: 3 },
} as const;

/**
 * ★형제 `dbDownText` 의 줄 수 — **폭이 같아도 이 수가 아니다**★
 * 같은 폭 270 에 93자를 넣은 결과다(앞 조각이 쟀다). 베끼면 틀린다는 증거로 둔다.
 */
const WRAP_SIBLING_270 = { 100: 4, 130: 5 } as const;

/** 만료 안내 문장의 글자 수 — 폭 실측에 넣은 그 문장이다. */
const SENTENCE_LEN = 42;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('★100% 에서 이미 두 줄이고 130% 부터 세 줄이 된다★', () => {
    expect(WRAP_270[100].word).toBe(2);
    expect(WRAP_270[115].word).toBe(2);
    expect(WRAP_270[130].word).toBe(3);
    // 두 셈(word·char) 어느 쪽으로도 한 줄이 아니다 — 비가 낮은 것이 결함이 된다.
    for (const s of [100, 115, 130, 145] as const) {
      expect(WRAP_270[s].char).toBeGreaterThan(1);
    }
  });

  it('★재는 문장이 그 상수 «그대로» 다 — 화면이 앞머리를 한 글자도 안 붙인다★', () => {
    expect(SESSION_EXPIRED_NOTICE.length).toBe(SENTENCE_LEN);
    const code = src(SCREEN);
    // 형제는 「🔴 지금은 로그인할 수 없습니다 — 」를 앞에 붙이는데 이쪽은 단독이다.
    expect(code).toContain('>{expiredNotice}</Text>');
    expect(code).toContain('🔴 지금은 로그인할 수 없습니다 —');
  });

  it('★이 문장의 일은 «계정 문제가 아니다» 를 알리는 것이다(§178)★', () => {
    // 아는 것만 말한다 — 비밀번호가 틀렸다거나 서버가 죽었다고 하지 않는다.
    expect(SESSION_EXPIRED_NOTICE).toContain('로그인 유지 기간이 지나');
    expect(SESSION_EXPIRED_NOTICE).toContain('다시 로그인해 주세요');
    expect(SESSION_EXPIRED_NOTICE).not.toContain('비밀번호');
    expect(SESSION_EXPIRED_NOTICE).not.toContain('오류');
  });

  it('★로그인 화면 맨 위 상자다 — 형제 DB 상자보다 «먼저» 선다★', () => {
    const code = src(SCREEN);
    const expired = code.indexOf('styles.expiredText');
    const dbDown = code.indexOf('styles.dbDownText');
    expect(expired).toBeGreaterThan(-1);
    expect(dbDown).toBeGreaterThan(expired);
  });
});

describe('★글귀 갈래를 «전부 꺼내» 보니 **하나**였다 — 세어서 적는다(§178)★', () => {
  it('돌려주는 것은 그 상수 아니면 `null` 이다 — 고를 「가장 긴 갈래」가 없다', () => {
    expect(sessionExpiredNotice({ expired: '1' })).toBe(SESSION_EXPIRED_NOTICE);
    // 만료로 온 회가 아니면 아무 말도 안 한다 → 상자가 아예 안 뜬다.
    expect(sessionExpiredNotice({})).toBeNull();
    expect(sessionExpiredNotice(null)).toBeNull();
    expect(sessionExpiredNotice({ expired: '0' })).toBeNull();
  });

  it('★리다이렉트 칸(`next`)은 글귀를 «안 가른다»★ — 그래서 길이가 늘 42자다', () => {
    for (const next of ['/(tabs)', '/community', undefined]) {
      const got = sessionExpiredNotice({ expired: '1', next });
      expect(got).toBe(SESSION_EXPIRED_NOTICE);
      expect(got!.length).toBe(SENTENCE_LEN);
    }
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2709)`, () => {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
      expect(raw).toBeCloseTo(1.2709, 3);
    });

    it(`${slot} — 145% 에서는 줄상자와 사실상 같아진다(1.0080)`, () => {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.008, 3);
      // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
      expect(raw).toBeGreaterThan(1);
    });
  }

  it('★밑수는 1.4615 다 — `measure-lineheight-ratio.py` 의 「1.4545 띠 22곳」에 **없다**★', () => {
    for (const slot of SLOTS) expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.4615, 4);
    // 그 목록의 띠(16/11)와 다른 수다 — 목록만 보고 「고칠 것이 없다」고 읽으면 틀린다.
    expect(16 / 11).toBeCloseTo(1.4545, 4);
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
    expect(code).toContain('SESSION_EXPIRED_NOTICE_LINE_HEIGHTS');
    // 배율을 읽는 곳은 한 군데다 — 형제와 이 자리가 **같은 `fontScale`** 을 쓴다.
    expect((code.match(/const \{ fontScale \} = useWindowDimensions\(\);/g) ?? []).length).toBe(1);
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(SESSION_EXPIRED_NOTICE_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ `expiredBox`·`expiredText` 처럼 접두가 같은 이름이 있다.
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

describe('★폭 270 의 근거 — 형제 선언과 «대조해» 얻었다(베끼지 않았다)★', () => {
  it('① 바깥 `KeyboardAvoidingView` 의 `styles.container` 는 padding 이 0건이다 — 360 이 내려온다', () => {
    const decl = src(SCREEN).match(/\n {2}container: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('flex: 1');
    expect(decl![0]).not.toMatch(/padding/);
  });

  it('② ★`styles.inner` 가 **32**×2 를 깎는다 — signup 의 `Spacing.lg`(12) 가 아니다★', () => {
    const decl = src(SCREEN).match(/\n {2}inner: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: 32');
    // signup 쪽은 토큰 12 라 폭이 310 이다 — 두 화면을 같은 수로 적으면 틀린다.
    expect(src(TOKENS)).toMatch(/lg:\s+12,/);
    expect(src(SIBLING_SCREEN)).toContain('paddingHorizontal: Spacing.lg');
  });

  it('③ `styles.formArea` 의 `gap: 12` 는 **세로**라 폭을 0 깎는다', () => {
    const decl = src(SCREEN).match(/\n {2}formArea: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('gap: 12');
    // 가로로 늘어놓는 상자가 아니다 — `row` 면 형제가 폭을 가져간다.
    expect(decl![0]).not.toContain("flexDirection: 'row'");
  });

  it('④ `expiredBox` 가 `paddingHorizontal: 12`×2 와 `borderWidth: 1` **양쪽**×2 를 깎는다', () => {
    const decl = src(SCREEN).match(/\n {2}expiredBox: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: 12');
    expect(decl![0]).toContain('borderWidth: 1');
    // ★한쪽 변만 깎는 꼴이 아니다★ — 그러면 ×2 가 거짓이 된다.
    expect(decl![0]).not.toMatch(/paddingLeft\s*:/);
    expect(decl![0]).not.toMatch(/borderLeftWidth\s*:/);
  });

  it('⑤ ★★형제 `dbDownBox` 와 «색 말고는 같다» 를 선언을 열어 대조했다★★', () => {
    const code = src(SCREEN);
    const mine = code.match(/\n {2}expiredBox: \{[^}]*\}/)![0];
    const twin = code.match(/\n {2}dbDownBox: \{[^}]*\}/)![0];
    // 폭을 가르는 네 값이 글자까지 같다 — 그래서 270 이 그대로 맞는다.
    for (const key of [
      'borderWidth: 1',
      'borderRadius: 10',
      'paddingVertical: 10',
      'paddingHorizontal: 12',
    ]) {
      expect(mine, `expiredBox 에 ${key} 가 없다`).toContain(key);
      expect(twin, `dbDownBox 에 ${key} 가 없다`).toContain(key);
    }
    // 다른 것은 색뿐이다 — 색은 폭을 안 가른다.
    expect(mine).toContain("backgroundColor: 'rgba(255,193,7,0.12)'");
    expect(twin).toContain('backgroundColor: Colors.errorBg');
  });

  it('⑥ 재는 글자 자신은 padding·border·flex 가 0건이다 — 남은 270 을 받는다', () => {
    const decl = src(SCREEN).match(/\n {2}expiredText: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toMatch(/padding/);
    expect(decl![0]).not.toMatch(/border/);
    expect(decl![0]).not.toMatch(/flex/);
  });

  it('⑦ 형제 아이콘이 0개다 — 상자 안에 `<Text>` 하나뿐이다', () => {
    const code = src(SCREEN);
    const block = code.slice(
      code.indexOf('<View style={styles.expiredBox}>'),
      code.indexOf('{backendReadyNote(backendReady) && ('),
    );
    expect(block).toContain('styles.expiredText');
    expect(block).not.toContain('Ionicons');
    expect((block.match(/<Text/g) ?? []).length).toBe(1);
  });

  it('★다 빼면 270 이다 — 셈 중간의 수(296·272)를 폭으로 적으면 틀린다★', () => {
    expect(360 - 32 * 2 - 12 * 2 - 1 * 2).toBe(270);
    expect(360 - 32 * 2).toBe(296);
    expect(360 - 32 * 2 - 12 * 2).toBe(272);
    // signup 쪽 폭(310)을 이 화면에 적으면 틀린다 — 조상 사슬이 다르다.
    expect(360 - 12 * 2 - 12 * 2 - 1 * 2).toBe(310);
  });

  it('★★폭이 같아도 형제의 줄 수를 «베끼면 틀린다» — 42자 대 93자다★★', () => {
    expect(WRAP_270[100].word).toBe(2);
    expect(WRAP_SIBLING_270[100]).toBe(4);
    expect(WRAP_270[130].word).toBeLessThan(WRAP_SIBLING_270[130]);
  });
});

describe('★`fontSize` 는 토큰이 아니라 «날수 13» 이다★', () => {
  it('소스가 `fontSize: 13` 을 그대로 적어 두었다 — 토큰을 고쳐도 안 움직인다', () => {
    const decl = src(SCREEN).match(/\n {2}expiredText: \{[^}]*\}/);
    expect(decl![0]).toContain('fontSize: 13');
    expect(decl![0]).not.toContain('fontSize: FontSize');
  });

  it('`FontSize.base` 도 13 이지만 이 자리는 그것을 «안 본다»', () => {
    expect(src(TOKENS)).toMatch(/base:\s*13,/);
    expect(FONT_SIZE).toBe(13);
  });
});

describe('★한 벌을 형제 한 벌에 «섞지 않았다» — 사본 수가 다르다★', () => {
  it('이 한 벌은 이 자리 하나만 갖는다', () => {
    expect(Object.keys(SESSION_EXPIRED_NOTICE_LINE_HEIGHTS)).toEqual(['expiredText']);
  });

  it('형제 한 벌에 `expiredText` 칸을 늘리지 않았다 — 그쪽은 두 화면이 같이 본다', () => {
    expect(Object.keys(BACKEND_READY_NOTE_LINE_HEIGHTS)).toEqual(['dbDownText']);
    // 값은 같지만(19) 한 벌이 따로다 — 글귀 갈래가 다르면 줄 수도 따로 재야 한다.
    expect(BACKEND_READY_NOTE_LINE_HEIGHTS.dbDownText).toBe(
      SESSION_EXPIRED_NOTICE_LINE_HEIGHTS.expiredText,
    );
  });

  it('★사본이 하나다 — `app/signup.tsx` 에 `expiredText` 가 **0건**이다(셌다)★', () => {
    const sibling = src(SIBLING_SCREEN);
    expect((sibling.match(/expiredText/g) ?? []).length).toBe(0);
    // 그 화면은 만료 안내 자체를 안 그린다 — 만료로 밀려 오는 곳이 로그인 화면이다.
    expect((sibling.match(/sessionExpiredNotice/g) ?? []).length).toBe(0);
  });

  it('형제 `dbDownText` 는 여전히 제 한 벌을 본다 — 이 조각이 안 건드렸다', () => {
    const code = src(SCREEN);
    expect(code).toContain('BACKEND_READY_NOTE_LINE_HEIGHTS.dbDownText');
    const decl = code.match(/\n {2}dbDownText: \{[^}]*\}/);
    expect(decl![0]).not.toContain('lineHeight');
  });
});

describe('★이 화면은 ScrollView 가 «0건» 이다 — 밀리면 버튼을 못 누른다(§178)★', () => {
  it('`KeyboardAvoidingView` → `View` `inner` 이고 ScrollView 가 없다', () => {
    const code = src(SCREEN);
    expect(code).toContain('<KeyboardAvoidingView');
    expect((code.match(/ScrollView/g) ?? []).length).toBe(0);
    const decl = code.match(/\n {2}inner: \{[^}]*\}/);
    expect(decl![0]).toContain("justifyContent: 'center'");
  });

  it('★signup 은 ScrollView 라 사정이 다르다 — 두 화면을 같은 말로 적지 마라★', () => {
    expect(src(SIBLING_SCREEN)).toContain('ScrollView');
  });

  it('★이 화면에 남은 고정 줄높이는 **하나**다 — 뒤 회차가 면책 줄을 닫았다★', () => {
    const left = (src(SCREEN).match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? []).map((m) =>
      m.trim().split(':')[0],
    );
    // ★지우지 않고 「뒤 회차가 닫았다」로 다시 박는다★ 값이 StyleSheet 로 돌아오면
    //   그 자리가 다시 배율을 안 따라가는 것이므로 여기서 계속 걸려야 한다.
    // ★★ᵍℓ 이 한 자리도 달혔다★★ 「한 줄짜리 로고라 결함 0건」 은 ⟪틀렸다⟫ — 자연 줄상자가 아니라
    //   ⟪글리프 잉크⟫ 로 재니 145% 에서 ★새어 나가 있었다★(`src/lib/glyphInkLineHeights` 머리주석 · 하네스 `_measure_moblh3.cjs`).
    //   ★지우지 않고 ⟪0곳⟫ 을 다시 박는다★ 값이 StyleSheet 로 돌아오면 여기서 걸려야 한다.
    expect(left).toEqual([]);
    const code = src(SCREEN);
    // `logoAlpha` — 한 줄짜리 로고 「α」다(여러 줄이 될 일이 0건).
    const logo = code.match(/\n {2}logoAlpha: \{[^}]*\}/)![0];
    expect(logo).toContain('fontSize: 88');
    expect(logo).not.toContain('lineHeight');
    expect(code).toContain('GLYPH_INK_LINE_HEIGHTS.loginLogoAlpha');
    // `disclaimerText` — 다른 띠(lh 16 / fs 10 → 밑수 **1.6**)라 115% 가 아니라
    //   **130% 부터** 깨지는 자리였다. ★뒤 회차가 따로 재어 한 벌로 닫았다★
    //   (`loginDisclaimerLineHeight`) — 이제 StyleSheet 에 값이 0건이어야 한다.
    const disc = code.match(/\n {2}disclaimerText: \{[^}]*\}/)![0];
    expect(disc).not.toContain('lineHeight');
    expect(disc).toContain('fontSize: FontSize.xxs');
    expect(code).toContain('LOGIN_DISCLAIMER_LINE_HEIGHTS.disclaimerText');
  });
});
