import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_STATS_LINE_HEIGHTS } from './paperStatsLineHeights';
import {
  PAPER_ACCURACY_FALLBACK_NOTE,
  PAPER_ACCURACY_FEW_PAIRS_NOTE,
  PAPER_ACCURACY_UNMATCHED_NOTE,
} from './paperAccuracyNote';
import { PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS } from './paperTradingDisclaimerLineHeight';
import { FontSize, Spacing } from '../../constants/colors';

/**
 * ★「📊 모의투자 상세 통계」의 **두** 문장이 큰글씨에서 붙어 있었다★
 *
 * 이 파일이 재는 것은 아홉이다 ::
 *   ⑴ 두 자리가 **실제로 서는가** · 문장이 **한 줄이 아닌가**(한 줄짜리면 비가 낮아도
 *      고칠 결함이 0개다 — `measure-wrap-lines.py` 머리주석 「한계」).
 *   ⑵ ★이 자리도 **115% 부터** 깨진다★ — 밑수 1.4545 다.
 *   ⑶ ★줄 수가 145% 에서 **안 는다**★(2 → 3 → 3 → 3) — 형제 `paper-trading`(78자)은
 *      145% 에서 **네 줄**이다. 그쪽 수를 베껴 적으면 거짓이다(§178).
 *   ⑷ 고친 뒤 세 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑸ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑹ ★폭이 **칸마다 다르다**★ — `disclaimerText` 312 · `errorDesc` 320. 한 수를 두
 *      칸에 베끼면 틀린다.
 *   ⑺ ★이 상자에는 **게이트가 있다**★ — 형제 화면의 「게이트 0건」을 베끼면 거짓이다.
 *   ⑻ ★이 화면의 고정 줄높이가 이제 **0건**이다★ — 마지막 하나 `accNoteText` 를
 *      닫았다. ★그 칸은 밑수가 **1.5** 라 **130% 부터** 깨진다 — 위 두 칸의
 *      「115% 부터」를 베끼면 거짓이다★. 그리고 ★붙박이 글귀만 보면 결함이 0건으로
 *      보이지만 **서버가 주는 두 갈래는 115% 부터 두 줄**★ 이라, 서버 소스를 읽어
 *      그 갈래가 정확히 둘임을 못 박는다(지어내지 않았다).
 *   ⑼ ★컴플라이언스 정본이다★ 글귀를 한 글자도 안 바꿨음을 박는다(CLAUDE.md 절대 원칙).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★이 띠는 **115% 에서 이미** 밑돈다★ */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;
/** 두 칸 다 **토큰** `FontSize.xs` 를 쓴다. */
const FONT_SIZE = FontSize.xs;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'paper-stats.tsx'].join('/');
/** 같은 밑수·같은 이름의 **형제** 화면 — 한 벌을 섞지 않았다는 근거다. */
const SIBLING = ['app', 'paper-trading.tsx'].join('/');
const LOAD_STATE = ['src', 'lib', 'paperStatsLoadState.ts'].join('/');
const TOKENS = ['constants', 'colors.ts'].join('/');
const LIB_MODULE = 'paperStatsLineHeights';

const SLOTS = ['disclaimerText', 'errorDesc'] as const;
const WIRE: Record<string, string> = { disclaimerText: 'disclaimerLH', errorDesc: 'errorDescLH' };
const BASE = PAPER_STATS_LINE_HEIGHTS as Record<string, number>;

/**
 * ★폭 실측★ `.ai-team/measure-wrap-lines.py <폭> 11 "<문장>"` 결과에서 옮겼다
 * (형제 화면의 수를 베끼지 않았다 · 추측 0건). `word`(빈칸에서만 끊기)·`char`(글자마다
 * 끊길 수 있음) 두 셈을 같이 적는다 — 실제 안드로이드는 이 둘 사이다.
 */
const WIDTH = { disclaimerText: 312, errorDesc: 320 } as const;

/** `disclaimerText` — 68자 한 토막 · 폭 312. ★145% 에서 줄이 **안 는다**★ */
const WRAP_DISCLAIMER = {
  100: { word: 2, char: 2 },
  115: { word: 3, char: 3 },
  130: { word: 3, char: 3 },
  145: { word: 3, char: 3 },
} as const;

/** `errorDesc` — 둘 다 실패한 회(61자 · 사유 꼬리 빈 회) · 폭 320. */
const WRAP_ERROR_ALL = {
  100: { word: 2, char: 2 },
  115: { word: 2, char: 2 },
  130: { word: 3, char: 2 },
  145: { word: 3, char: 3 },
} as const;

/** `errorDesc` — 한쪽만 실패한 회(108자) · 폭 320. ★이쪽이 145% 에서 다섯 줄이다★ */
const WRAP_ERROR_PARTIAL = {
  100: { word: 3, char: 3 },
  115: { word: 4, char: 4 },
  130: { word: 4, char: 4 },
  145: { word: 5, char: 5 },
} as const;

/** 재는 한 토막의 글자 수 — 폭 실측에 넣은 그 문장이다(⚠️ 는 두 코드포인트다). */
const SEGMENT_LEN = 68;

/** ⑶ `accNoteText` — fs `FontSize.sm`(12) / lh 18 → 밑수 **1.5**(위 두 칸과 다른 띠). */
const ACC_FONT_SIZE = FontSize.sm;
const ACC_SLOT = 'accNoteText';
/** 서버 `note` 를 만드는 파이썬 — 갈래가 정확히 둘임을 여기서 센다. */
const ACC_SERVER = '../alpha-backend/app/ai/autoresearch/signal_accuracy.py';

/**
 * ★`accNoteText` 의 세 갈래 글귀 — `.ai-team/measure-wrap-lines.py 320 12 "…"` 실측★
 * ⓐ 는 **붙박이**(서버가 `note` 를 빠뜨린 회에만 뜬다) · ⓑⓒ 가 서버가 실제로 주는 둘이다.
 * ★ⓐ 만 보면 결함이 0건으로 보인다 — 그것이 직전 회차가 이 칸을 안 고친 이유였다.★
 */
const ACC_WRAP = {
  builtin: { 100: 1, 115: 1, 130: 1, 145: 1 },
  fewPairs: { 100: 1, 115: 2, 130: 2, 145: 2 },
  allOpen: { 100: 1, 115: 2, 130: 2, 145: 2 },
} as const;

/**
 * 서버가 `pairs_count: 0` 과 함께 던지는 두 글귀 — 파이썬 소스에서 그대로 옮겼다.
 *
 * ★둘째 글귀는 손으로 안 적는다(2026-10-02 조각 ᵈʳᵛ-ᵖᵃᵖᵃᶜᶜˢⁱᵈᵉ)★ 종전에는
 * 「**BUY → SELL** 페어가 …」 였고 그 영문 두 낱말이 고객 글자였다. 이제 폰·서버가
 * 같은 글귀를 쓰고, 정본은 `src/lib/paperAccuracyNote` 한 곳이다 — 여기서 그 상수를
 * 받아 오므로 한쪽만 고치면 **이 파일이 아니라** `paperAccuracyNote.test.ts` 가 먼저
 * 빨강이 된다(서버 소스 대조가 거기 있다).
 */
const ACC_SERVER_NOTES = [
  PAPER_ACCURACY_FEW_PAIRS_NOTE,
  PAPER_ACCURACY_UNMATCHED_NOTE,
] as const;

/**
 * 붙박이 — ★화면은 이제 글귀를 손으로 안 적는다★ 상수를 싣는다(같은 조각).
 * 그래서 아래 시험은 화면 소스에서 **글귀** 대신 **상수 이름**을 찾는다.
 */
const ACC_BUILTIN = PAPER_ACCURACY_FALLBACK_NOTE;

/** ★줄바꿈 표식★ 소스에 적힌 그대로의 여섯 글자다(통짜로 안 적는다). */
const BREAK_MARK = "{'" + '\\n' + "'}";

/** 컴플라이언스 정본 — 이 구절들이 사라지면 CLAUDE.md 절대 원칙이 깨진다. */
const COMPLIANCE_PHRASES = ['가상 자본', '실제 매매 결과가 아닙니다'] as const;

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

describe('이 줄들은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('★`disclaimerText` 는 100% 에서 **이미** 두 줄이다★', () => {
    for (const s of [100, 115, 130, 145] as const) {
      expect(WRAP_DISCLAIMER[s].word).toBeGreaterThan(1);
      expect(WRAP_DISCLAIMER[s].char).toBeGreaterThan(1);
    }
  });

  it('★145% 에서 줄이 **안 는다** — 형제 `paper-trading`(네 줄)을 베끼면 거짓이다★', () => {
    expect(WRAP_DISCLAIMER[145].word).toBe(3);
    expect(WRAP_DISCLAIMER[145].word).toBe(WRAP_DISCLAIMER[130].word);
    expect(WRAP_DISCLAIMER[145].word).toBe(WRAP_DISCLAIMER[115].word);
    // 그래도 100% → 115% 에서는 한 줄 는다 — 결함은 실재한다.
    expect(WRAP_DISCLAIMER[115].word).toBeGreaterThan(WRAP_DISCLAIMER[100].word);
  });

  it('★`errorDesc` 는 **회마다 글귀가 달라** 두 갈래를 다 쟀다★', () => {
    for (const s of [100, 115, 130, 145] as const) {
      expect(WRAP_ERROR_ALL[s].word).toBeGreaterThan(1);
      expect(WRAP_ERROR_PARTIAL[s].word).toBeGreaterThan(1);
      // 한쪽만 실패한 회가 항상 더 길다(108자 > 61자).
      expect(WRAP_ERROR_PARTIAL[s].word).toBeGreaterThan(WRAP_ERROR_ALL[s].word);
    }
    // ★이쪽은 145% 에서 **다섯 줄**까지 간다 — 이 화면에서 가장 긴 자리다★
    expect(WRAP_ERROR_PARTIAL[145].word).toBe(5);
  });

  it('★두 갈래 문장이 소스에 실제로 있다 — 지어내지 않았다★', () => {
    const state = src(LOAD_STATE);
    expect(state).toContain('누적 통계와 신호 정확도를 모두 받지 못했습니다.');
    expect(state).toContain('값이 0 이거나 기록이 없다는 뜻이 아닙니다.');
    // ★사유 꼬리가 붙으면 **더 길어진다**★ — 서버가 던진 말이라 길이를 모른다(§178).
    expect(state).toContain('reasonTail');
  });

  it('★줄바꿈 표식이 **0건**이라 면책 토막이 «하나»다★', () => {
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
    expect(b).not.toContain('수익을 보장');
    expect(b).not.toContain('자동매매');
  });

  it('★§178 — 이 화면은 못 받은 회를 «예시 성과»로 안 메운다★', () => {
    // 제거됐다는 기록이 **주석에만** 남아 있고 실제 코드에서 부르는 자리는 0곳이다.
    const lines = src(SCREEN).split('\n');
    const mentions = lines.filter((l) => l.includes('buildDemo'));
    expect(mentions.length).toBeGreaterThan(0);
    for (const l of mentions) expect(l.trim().startsWith('//')).toBe(true);
  });
});

describe('★깨지는 배율 — 두 칸 다 **115% 부터**다★', () => {
  it('밑수가 **1.4545** 다 — 형제 `paper-trading` 과 **같은 띠**다', () => {
    for (const slot of SLOTS) expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
    expect(PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS.disclaimerText / FontSize.xs).toBeCloseTo(
      1.4545,
      4,
    );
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
    expect(code).toContain('PAPER_STATS_LINE_HEIGHTS');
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
        `lineHeight: scaledLineHeight(PAPER_STATS_LINE_HEIGHTS.${slot}, fontScale)`,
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
});

describe('★폭이 **칸마다 다르다** — 한 수를 두 칸에 베끼면 틀린다★', () => {
  it('① 루트 `ScrollView` 의 `styles.container` 는 padding 이 0건이다 — 360 이 내려온다', () => {
    const d = decl(SCREEN, 'container');
    expect(d).toContain('flex: 1');
    expect(d).not.toMatch(/padding/);
    // `contentContainerStyle` 로 더 깎는 자리도 0건이다.
    expect(src(SCREEN)).not.toContain('contentContainerStyle');
  });

  it('② `styles.disclaimer` :: 360 − `Spacing.lg`(12)×2 − `padding: 12`×2 = **312**', () => {
    const d = decl(SCREEN, 'disclaimer');
    expect(d).toContain('marginHorizontal: Spacing.lg');
    expect(d).toContain('padding: 12');
    expect(Spacing.lg).toBe(12);
    expect(src(TOKENS)).toContain('lg:  12');
    expect(360 - 12 * 2 - 12 * 2).toBe(WIDTH.disclaimerText);
  });

  it('③ `styles.errorBox` :: 360 − `Spacing.lg`(12)×2 − `Spacing.md`(8)×2 = **320**', () => {
    const d = decl(SCREEN, 'errorBox');
    expect(d).toContain('marginHorizontal: Spacing.lg');
    expect(d).toContain('padding: Spacing.md');
    expect(Spacing.md).toBe(8);
    expect(src(TOKENS)).toContain('md:  8');
    expect(360 - 12 * 2 - 8 * 2).toBe(WIDTH.errorDesc);
    // ★두 칸의 폭이 **서로 다르다**★ — 한 수를 베끼면 틀린다.
    expect(WIDTH.errorDesc).not.toBe(WIDTH.disclaimerText);
  });

  it('④ ★두 상자 다 `border*Width` 가 0건이다 — login/signup 을 베껴 깎으면 틀린다★', () => {
    for (const name of ['disclaimer', 'errorBox']) {
      const d = decl(SCREEN, name);
      expect(d).not.toMatch(/\bborder(Top|Bottom|Left|Right)?Width:/);
      // 있는 것은 모서리 둥글기뿐이다 — 가로를 0 깎는다.
      expect(d).toContain('borderRadius');
    }
  });

  it('⑤ 두 글줄 자신은 padding·border·flex 가 0건이고 형제 아이콘도 0개다', () => {
    for (const slot of SLOTS) expect(decl(SCREEN, slot)).not.toMatch(/padding|border|flex/);
    expect(box()).not.toContain('Ionicons');
  });

  it('⑥ ★가운데 맞춤이 아니다★ — 같은 화면의 `accNoteText` 는 가운데다', () => {
    for (const slot of SLOTS) expect(decl(SCREEN, slot)).not.toContain('textAlign');
    expect(decl(SCREEN, 'accNoteText')).toContain("textAlign: 'center'");
  });
});

describe('★이 상자에는 **게이트가 있다** — 형제 화면의 「게이트 0건」을 베끼면 거짓이다★', () => {
  it('둘 다 못 받은 회에는 면책 상자가 **아예 안 선다**', () => {
    const code = src(SCREEN);
    const gate = code.indexOf('{(stats || accuracy) && (');
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(code.indexOf('<View style={styles.disclaimer}>'));
    // ★형제 화면의 면책 상자는 게이트가 0건이다★ — 같은 말을 옮겨 적으면 거짓이다.
    expect(src(SIBLING)).not.toContain('{(stats || accuracy) && (');
  });

  it('★그 회에 고객이 읽는 것은 `errorDesc` 쪽이다 — 그래서 같이 고쳤다★', () => {
    const code = src(SCREEN);
    expect(code.indexOf('{loadError && (')).toBeLessThan(code.indexOf('{(stats || accuracy) && ('));
    expect(code).toContain('[styles.errorDesc, errorDescLH]');
  });
});

describe('★⑶ `accNoteText` — 붙박이만 보면 결함 0건, **서버가 주는 글귀는 두 줄**이다★', () => {
  it('★이 화면의 고정 줄높이가 이제 **0건**이다 — 남은 칸이 없다★', () => {
    const left = (src(SCREEN).match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? []).map((m) =>
      m.trim().split(':')[0],
    );
    expect(left).toEqual([]);
  });

  it('폭 **320** :: 360 − `accNoteBox` `padding: 20` ×2 — ★`errorDesc` 와 셈이 다르다★', () => {
    const d = decl(SCREEN, 'accNoteBox');
    expect(d).toContain('padding: 20');
    // ★margin 이 0건이다★ — `errorBox`(margin 12 + padding 8)의 셈을 베끼면 틀린다.
    expect(d).not.toMatch(/margin/);
    expect(d).not.toMatch(/border(Top|Bottom|Left|Right)?Width:/);
    expect(360 - 20 * 2).toBe(WIDTH.errorDesc);
  });

  it('★밑수가 **1.5** 다 — 위 두 칸(1.4545)과 **다른 띠**다★', () => {
    expect(decl(SCREEN, ACC_SLOT)).toContain('fontSize: FontSize.sm');
    expect(ACC_FONT_SIZE).toBe(12);
    expect(BASE[ACC_SLOT] / ACC_FONT_SIZE).toBeCloseTo(1.5, 6);
    // 옆 칸에서 값을 베껴 오지 않았다.
    expect(BASE[ACC_SLOT]).not.toBe(BASE.errorDesc);
  });

  it('★**130% 부터** 깨진다 — 115% 는 아직 1.3 위다(위 두 칸을 베끼면 거짓)★', () => {
    const at = (sc: number) => BASE[ACC_SLOT] / (ACC_FONT_SIZE * sc);
    expect(at(SCALE_115)).toBeCloseTo(1.3043, 3);
    expect(at(SCALE_115)).toBeGreaterThan(KO_MIN_RATIO); // ★안 깨진다★
    expect(at(SCALE_130)).toBeCloseTo(1.1538, 3);
    expect(at(SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(at(SCALE_145)).toBeCloseTo(1.0345, 3);
    expect(at(SCALE_145)).toBeGreaterThan(1); // 1.00 아래는 아니다
    // ★같은 배율에서 위 두 칸은 **이미** 밑돈다 — 두 띠가 정말 다르다.
    expect(BASE.errorDesc / (FONT_SIZE * SCALE_115)).toBeLessThan(KO_MIN_RATIO);
  });

  it('★붙박이(ⓐ)는 네 배율 다 **한 줄**이다 — 이것만 보면 고칠 것이 0건으로 보인다★', () => {
    for (const sc of [100, 115, 130, 145] as const) expect(ACC_WRAP.builtin[sc]).toBe(1);
    // ★화면은 글귀를 손으로 안 적는다★ — `paperAccuracyNote` 의 상수를 싣는다.
    expect(src(SCREEN)).toContain('accuracy.note || PAPER_ACCURACY_FALLBACK_NOTE');
    expect(ACC_BUILTIN).toBe('매수 → 매도 매칭 페어가 충분치 않습니다.');
  });

  it('★서버가 주는 두 갈래(ⓑⓒ)는 **115% 부터 두 줄**이다 — 실재하는 결함이다★', () => {
    for (const w of [ACC_WRAP.fewPairs, ACC_WRAP.allOpen]) {
      expect(w[100]).toBe(1);
      for (const sc of [115, 130, 145] as const) expect(w[sc]).toBe(2);
    }
    // ★줄이 느는 배율(115%)과 밑수가 깨지는 배율(130%)이 **다르다**★ — 둘 다 맞아야
    // 실제로 붙는다. 그래서 130%·145% 에서만 고객 화면이 바뀐다.
    expect(ACC_WRAP.fewPairs[115]).toBeGreaterThan(ACC_WRAP.fewPairs[100]);
    expect(BASE[ACC_SLOT] / (ACC_FONT_SIZE * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('★그 두 갈래가 **서버 소스에 실제로 있다** — 지어내지 않았다★', () => {
    const py = src(ACC_SERVER);
    for (const note of ACC_SERVER_NOTES) expect(py).toContain(note);
    // ★`pairs_count: 0` 을 내는 갈래가 **정확히 둘**이고 둘 다 `note` 를 채운다★ —
    //   즉 붙박이는 서버가 `note` 를 빠뜨린 회에만 뜬다.
    expect((py.match(/"pairs_count": 0,/g) ?? []).length).toBe(ACC_SERVER_NOTES.length);
    // 나머지 한 갈래(`pairs_count` > 0)의 `note` 는 이 자리에 **안 온다** — 페어가
    //   있는 회는 격자를 그린다. 그 문장을 여기 줄 수로 세면 틀린다.
    expect(py).toContain('Phase 2 — backtest');
    expect(src(SCREEN)).toContain('accuracy.pairs_count === 0 ?');
  });

  it('★글귀를 한 글자도 안 바꿨다 — 그리는 높이만 바꿨다★', () => {
    const py = src(ACC_SERVER);
    for (const note of ACC_SERVER_NOTES) {
      expect(note).not.toContain('자동매매');
      expect(note).not.toContain('수익을 보장');
      expect(py).toContain(note);
    }
  });

  it('★가운데 맞춤이다 — 위 두 칸(왼쪽 맞춤)과 뭉치는 꼴이 다르다★', () => {
    expect(decl(SCREEN, ACC_SLOT)).toContain("textAlign: 'center'");
    for (const slot of SLOTS) expect(decl(SCREEN, slot)).not.toContain('textAlign');
  });

  it('화면이 그 계산을 실제로 부르고, 쓰이는 자리가 한 곳뿐이다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      `lineHeight: scaledLineHeight(PAPER_STATS_LINE_HEIGHTS.${ACC_SLOT}, fontScale)`,
    );
    const uses = (code.match(new RegExp(String.raw`styles\.${ACC_SLOT}(?![A-Za-z0-9_])`, 'g')) ?? [])
      .length;
    expect(uses).toBe(1);
    expect(code).toContain(`[styles.${ACC_SLOT}, accNoteLH]`);
    expect(decl(SCREEN, ACC_SLOT)).not.toContain('lineHeight');
  });

  it('고친 뒤 세 배율에서 줄상자를 지키고, 배율 1 이하는 한 픽셀도 안 바꾼다', () => {
    for (const scale of SCALES) {
      expect(
        scaledLineHeight(BASE[ACC_SLOT], scale) / (ACC_FONT_SIZE * scale),
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    expect(scaledLineHeight(BASE[ACC_SLOT], 1)).toBe(BASE[ACC_SLOT]);
    expect(scaledLineHeight(BASE[ACC_SLOT], 0.85)).toBe(BASE[ACC_SLOT]);
    expect(scaledLineHeight(BASE[ACC_SLOT], undefined)).toBe(BASE[ACC_SLOT]);
    expect(scaledLineHeight(BASE[ACC_SLOT], NaN)).toBe(BASE[ACC_SLOT]);
  });

  it('★⑵ 와 ⑶ 은 **같은 회에 같이 못 뜬다** — 게이트가 서로 배타다★', () => {
    const code = src(SCREEN);
    // ⑶ 은 `accuracy` 가 **있는** 회, ⑵ 는 통계를 **못 받은** 회다.
    expect(code).toContain('{accuracy && (');
    expect(code.indexOf('{accuracy && (')).toBeLessThan(code.indexOf('accuracy.pairs_count === 0'));
    expect(code).toContain('[styles.errorDesc, errorDescLH]');
  });
});

describe('★형제 `paper-trading` 과 한 벌을 «안 섞었다»★', () => {
  it('두 한 벌이 서로 다른 칸을 갖는다', () => {
    expect(Object.keys(PAPER_STATS_LINE_HEIGHTS)).toEqual([
      'disclaimerText',
      'errorDesc',
      ACC_SLOT,
    ]);
    expect(Object.keys(PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS)).toEqual(['disclaimerText']);
    // ★형제 한 벌에는 이 칸이 **없다**★ — 같은 이름을 거기 늘리면 띠(1.5 vs 1.4545)가
    //   섞여 한쪽이 조용히 틀린다.
    expect(PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS).not.toHaveProperty(ACC_SLOT);
  });

  it('★밑수·폭이 같아도 **글귀가 다르다** — 한 수에 묶으면 한쪽이 조용히 틀린다★', () => {
    const sib = src(SIBLING).match(BOX_RE);
    if (!sib) throw new Error('형제 면책 상자를 못 찾았다');
    expect(sib[0].replace(/\s+/g, ' ').trim()).not.toBe(box().replace(/\s+/g, ' ').trim());
  });

  it('★형제 화면의 줄 수(145% 네 줄)를 여기 옮겨 적지 않았다★', () => {
    expect(WRAP_DISCLAIMER[145].word).toBe(3);
    expect(WRAP_DISCLAIMER[145].word).not.toBe(4);
  });
});
