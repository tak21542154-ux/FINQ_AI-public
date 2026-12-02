import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import {
  VENUES_CARD_LINE_HEIGHTS, VENUES_DISCLAIMER_LINE_HEIGHTS, VENUES_INTRO_LINE_HEIGHT,
} from './venuesLineHeight';
import { SESSION_CAVEAT_LINE_HEIGHTS } from './sessionCaveatLineHeight';

/**
 * ★「거래소 정보」 두 줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 일곱이다 ::
 *   ⑴ 두 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 317·312 가 거짓이 된다.
 *   ⑹ ★두 벌을 합치지 않았는가★ 317 과 312 는 **셈이 다르다**.
 *   ⑺ ★이 파일에 **이미 고친 다른 한 벌**(`holidayCaveat`)이 있고, 거기 합치지
 *      않았는가★ — 이 시리즈에서 그런 파일은 이번이 처음이다.
 *
 * ★2026-09-30 — 그때 «폭·줄 수를 안 쟀다» 며 남겨 둔 `intro` 를 재서 닫았다★ 그래서
 * 여덟째가 붙는다 ::
 *   ⑻ ⓒ **336px** 한 벌(`intro` · fs 12 / lh 20 · 밑수 **1.6667**)이 위 두 벌과
 *      **셈도 밑수도 다른데** 합쳐지지 않았는가 · 두 잣대(비 1.3 · 실측 자연 줄상자)가
 *      **둘 다 130% 를 짚는가** · 그 문장이 **네 배율 다 여러 줄**인가.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 띠는 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** 두 자리의 글자 크기 — 둘 다 `FontSize.xs` = 11 이다. */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'venues.tsx'].join('/');
const LIB_MODULE = 'venuesLineHeight';

/** ⓐ 카드 안 운영 설명 — 폭 317px. */
const CARD_SLOTS = ['cardDesc'] as const;
/** ⓑ 맨 아래 고지 상자 — 폭 312px. */
const DISCLAIMER_SLOTS = ['disclaimerText'] as const;

const WIRE: Record<string, string> = {
  cardDesc: 'cardDescLH',
  disclaimerText: 'disclaimerTextLH',
};

const BASE = {
  ...VENUES_CARD_LINE_HEIGHTS,
  ...VENUES_DISCLAIMER_LINE_HEIGHTS,
} as Record<string, number>;

/**
 * ★폭 317px 실측★ `.ai-team/measure-wrap-lines.py 317 11 …`(word/char 같은 수).
 * 360 − `marginHorizontal: Spacing.lg`(12)×2 − `padding: Spacing.md`(8)×2
 *     − `borderLeftWidth`(**3** · 한 변뿐이라 ×2 하지 않는다) = 317.
 * 글귀는 **서버 원문**이다(`alpha-backend/app/core/venues.py` 의 `description` 셋).
 */
const WRAP_317 = {
  /** 37자 NXT — 「대체거래소 ATS — 08:00 ~ 20:00 KST (확장 시간)」. 145% 에서 두 줄. */
  nxt: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 25자 KRX — 「정규 시장 — 09:00 ~ 15:30 KST」. 네 배율 다 한 줄(결함 0건). */
  krx: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 27자 SOR — 「가격/유동성 우위에 따라 KRX/NXT 자동 선택」. 네 배율 다 한 줄(결함 0건). */
  sor: { 100: 1, 115: 1, 130: 1, 145: 1 },
} as const;

/**
 * ★폭 312px 실측★ `.ai-team/measure-wrap-lines.py 312 11 …`(word/char 같은 수).
 * 336 − `padding: 12`×2 = 312. ★테두리가 없다★ — 카드 쪽(317)과 셈이 다르다.
 */
const WRAP_312 = {
  /** 90자 수수료·라우팅 고지 — 이 화면에서 가장 긴 줄. 100% 에서 이미 세 줄이다. */
  disclaimer: { 100: 3, 115: 3, 130: 3, 145: 4 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('두 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('고지(`disclaimerText`)는 100% 에서 이미 세 줄이고 145% 에서 네 줄이 된다 — 가장 긴 줄', () => {
    expect(WRAP_312.disclaimer[100]).toBe(3);
    expect(WRAP_312.disclaimer[130]).toBe(3);
    expect(WRAP_312.disclaimer[145]).toBe(4);
  });

  it('★그 고지는 바로 위에 찍히는 「수수료 N bps」 를 «추정치» 라고 말하는 줄이다★', () => {
    const code = src(SCREEN);
    // 화면이 수수료를 **수로** 찍는다 — 그래서 이 단서가 안 읽히면 그 수를 믿는다.
    expect(code).toContain('bps');
    expect(code).toContain('fee_taker_bps');
    // 고지 글귀를 베끼지 않고 화면 소스에서 확인한다.
    expect(code).toContain('위 값은 평균 추정치입니다');
    expect(code).toContain('SOR 정책에 따라 결정됩니다');
  });

  it('★카드 설명(`cardDesc`)은 «언제 열려 있는가» 다 — 계좌 연결 설명이 아니다(§178)★', () => {
    // BACKLOG `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁸⁷` ⓐ 는 이 칸을 「거래소·증권사를 어떻게 연결하는가」로
    // 적었으나 소스를 열어 보니 **틀렸다**. 값은 서버 `core/venues.py` 의 운영 설명이다.
    // 갈래 셋 중 **하나만** 고칠 결함이 있다 — 근거를 부풀리지 않기 위해 못 박는다.
    expect(WRAP_317.nxt[145]).toBe(2);
    for (const n of Object.values(WRAP_317.krx)) expect(n).toBe(1);
    for (const n of Object.values(WRAP_317.sor)) expect(n).toBe(1);
  });

  it('한 줄뿐인 갈래는 고칠 결함이 0건이다 — 그래도 같은 줄 높이를 쓴다', () => {
    // 같은 스타일이라 갈라 놓으면 한 카드 안에 두 줄 높이가 섞인다.
    // ★실기기에서 KRX·SOR 카드가 안 바뀌는 것이 정상이다★(§178).
    expect(WRAP_317.krx[145] + WRAP_317.sor[145]).toBe(2);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  for (const slot of [...CARD_SLOTS, ...DISCLAIMER_SLOTS]) {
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

  it('밑수는 1.4545 다 — 두 자리가 같은 띠다', () => {
    for (const slot of [...CARD_SLOTS, ...DISCLAIMER_SLOTS]) {
      expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
    }
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of [...CARD_SLOTS, ...DISCLAIMER_SLOTS]) {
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
  it('화면이 배율을 시스템에서 읽고 두 벌을 다 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain('VENUES_CARD_LINE_HEIGHTS');
    expect(code).toContain('VENUES_DISCLAIMER_LINE_HEIGHTS');
    expect(code).toContain('VENUES_INTRO_LINE_HEIGHT');
    // ★배율을 읽는 곳은 한 군데다★ 두 자리가 다 `VenuesScreen` 본체에 있다
    //   (`MetaCell` 은 이 띠를 안 쓴다) — 조각이 둘이던 앞 회차와 다르다.
    expect((code.match(/const \{ fontScale \} = useWindowDimensions\(\);/g) ?? []).length).toBe(1);
  });

  for (const slot of CARD_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(VENUES_CARD_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of DISCLAIMER_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(VENUES_DISCLAIMER_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of [...CARD_SLOTS, ...DISCLAIMER_SLOTS]) {
    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ `card`·`cardHead`·`cardSub`·`cardTitle` 처럼 접두가
      //   같은 이름이 여럿 있다. 여기 세는 것은 JSX 사용 자리(`styles.` 접두)뿐이다.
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
    for (const slot of [...CARD_SLOTS, ...DISCLAIMER_SLOTS]) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('★이 화면 StyleSheet 에 남은 맨 `lineHeight` 가 0건이 됐다★', () => {
    const code = src(SCREEN);
    // 앞 회차는 `intro` 하나를 남겼다(폭·줄 수를 안 쟀으니 · §178). 이번에 재서 닫았다.
    // 이 목록이 늘면 다음 회차가 여기서 먼저 걸린다.
    const left = (code.match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? []).map(
      (m) => m.trim().split(':')[0],
    );
    expect(left).toEqual([]);
  });
});

describe('★폭 317·312 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('바깥 `container` 는 padding 이 없고 ScrollView 에 contentContainerStyle 도 없다 — 360 이 그대로 내려온다', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}container: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
    expect(decl![0]).not.toContain('borderWidth');
    expect(code).not.toContain('contentContainerStyle');
  });

  it('두 상자 다 `marginHorizontal: Spacing.lg`(12) 라 336 에서 출발한다 — 360 − 24', () => {
    const code = src(SCREEN);
    for (const box of ['card', 'disclaimer']) {
      const decl = code.match(new RegExp(String.raw`\n  ${box}: \{[^}]*\}`));
      expect(decl, `${box} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).toContain('marginHorizontal: Spacing.lg');
    }
  });

  it('★ⓐ `card` 는 `padding: Spacing.md`(8) «와» `borderLeftWidth: 3` 이 둘 다 깎아 317 이다★', () => {
    const decl = src(SCREEN).match(/\n {2}card: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: Spacing.md');
    // ★★한 변뿐인 테두리다 — ×2 하면 314 라는 없는 수가 나온다★★
    expect(decl![0]).toContain('borderLeftWidth: 3');
    expect(decl![0]).not.toMatch(/\bborderWidth\s*:/);
    expect(decl![0]).not.toMatch(/\bborderRightWidth\s*:/);
    expect(360 - 12 * 2 - 8 * 2 - 3).toBe(317);
  });

  it('★ⓑ `disclaimer` 는 테두리가 없고 padding 이 «날수 12» 라 312 다★', () => {
    const decl = src(SCREEN).match(/\n {2}disclaimer: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    // `Spacing.lg` 토큰이 아니라 소스에 박힌 12 다 — 토큰을 고쳐도 이쪽은 안 움직인다.
    expect(decl![0]).toContain('padding: 12,');
    expect(decl![0]).not.toMatch(/border\w*Width\s*:/);
    expect(360 - 12 * 2 - 12 * 2).toBe(312);
  });

  it('★두 벌을 합치지 않았다 — 수가 같아도 셈이 다르다★', () => {
    // 같은 값(16)이지만 `card` 의 `padding`·`borderLeftWidth` 가 바뀌면 317 만 움직인다.
    expect(Object.keys(VENUES_CARD_LINE_HEIGHTS)).toEqual(['cardDesc']);
    expect(Object.keys(VENUES_DISCLAIMER_LINE_HEIGHTS)).toEqual(['disclaimerText']);
  });

  it('★이 파일에 이미 있던 한 벌(`holidayCaveat`)에 합치지 않았다 — 밑수가 다르다★', () => {
    // `sessionCaveatLineHeight.venues` 는 기준값 14 · fs `FontSize.xxs` 10(밑수 1.4).
    // 이번 두 자리는 16 / 11(밑수 1.4545) 이다 — 합치면 한쪽 실측이 거짓이 된다.
    expect(SESSION_CAVEAT_LINE_HEIGHTS.venues).toBe(14);
    expect(SESSION_CAVEAT_LINE_HEIGHTS.venues / 10).not.toBeCloseTo(16 / 11, 4);
    const decl = src(SCREEN).match(/\n {2}holidayCaveat: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('fontSize: FontSize.xxs');
    expect(decl![0]).not.toContain('lineHeight');
  });

  it('`Spacing.lg` 가 12 · `Spacing.md` 가 8 이다 — 바뀌면 317 이 거짓이 된다', () => {
    const colors = src(['constants', 'colors.ts'].join('/'));
    expect(colors).toMatch(/lg:\s+12,/);
    expect(colors).toMatch(/md:\s+8,/);
  });

  it('`FontSize.xs` 가 11 이다 — 두 자리가 이 값을 쓴다', () => {
    expect(src(['constants', 'colors.ts'].join('/'))).toMatch(/xs:\s+11,/);
    const code = src(SCREEN);
    for (const slot of [...CARD_SLOTS, ...DISCLAIMER_SLOTS]) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl![0]).toContain('fontSize: FontSize.xs');
    }
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * ⓒ 2026-09-30 — 화면 맨 위 안내 줄(`intro`) · 폭 336px · 밑수 1.6667
 * ──────────────────────────────────────────────────────────────────────────── */

/** `intro` 의 글자 크기 — `FontSize.sm` = 12(위 두 자리의 11 과 다르다). */
const INTRO_FONT_SIZE = 12;

/**
 * ★실측 자연 줄상자★ `_measure_vnintro.cjs`(Electron · Noto Sans KR · 폭 336px ·
 * `line-height: normal` 의 높이 ÷ 줄 수). lh 20 은 고정이므로 이 수보다 작아지는
 * 배율부터 줄끼리 붙는다.
 */
const NATURAL_LINE_BOX = { 100: 17, 115: 20, 130: 22, 145: 25 } as const;

/**
 * ★폭 336px 줄 수 실측★ 같은 하네스. 글귀는 `app/venues.tsx` 원문 그대로다
 * (JSX 의 줄바꿈+들여쓰기는 빈칸 하나로 접힌다).
 */
const WRAP_336 = {
  /** 두 문장 합쳐 155자 — 화면에 실제로 서는 꼴. */
  intro: { 100: 3, 115: 3, 130: 4, 145: 4 },
  /** 앞 문장만 100자 — 「거래소가 둘이다」. */
  sent1: { 100: 2, 115: 2, 130: 3, 145: 3 },
  /** 뒤 문장만 55자 — 「NXT 는 08:00~20:00 확장 시간」. 가장 짧은 꼴이다. */
  sent2: { 100: 1, 115: 2, 130: 2, 145: 2 },
} as const;

describe('ⓒ 맨 위 안내 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('★네 배율 다 여러 줄이다 — «한 줄이라 결함 0건» 인 갈래가 하나도 없다★', () => {
    for (const n of Object.values(WRAP_336.intro)) expect(n).toBeGreaterThan(1);
    expect(WRAP_336.intro[100]).toBe(3);
    expect(WRAP_336.intro[145]).toBe(4);
    // 가장 짧은 뒷문장조차 115% 부터 두 줄이다.
    expect(WRAP_336.sent2[100]).toBe(1);
    expect(WRAP_336.sent2[115]).toBe(2);
  });

  it('★이 두 문장이 «거래소가 둘이다»·«NXT 확장 시간» 을 말하는 화면의 유일한 자리다★', () => {
    const code = src(SCREEN);
    // 글귀를 베끼지 않고 화면 소스에서 그대로 확인한다 — 한 글자도 안 바꿨다.
    expect(code).toContain('2개의 거래소가 운영됩니다');
    expect(code).toContain('08:00~20:00 확장 시간');
    expect(code).toContain('낮은 수수료가 강점입니다');
    // 아래 카드는 거래소를 하나씩 따로 그릴 뿐 «둘이 왜 나란히 있는가» 는 안 적는다.
    expect((code.match(/2개의 거래소가 운영됩니다/g) ?? []).length).toBe(1);
  });
});

describe('ⓒ 고치기 전 — 두 잣대를 «처음부터 같이» 적었고 둘이 같은 답을 냈다', () => {
  it('밑수는 1.6667 이다 — 위 두 벌(1.4545)과 다른 띠다', () => {
    expect(VENUES_INTRO_LINE_HEIGHT / INTRO_FONT_SIZE).toBeCloseTo(1.6667, 4);
    expect(VENUES_INTRO_LINE_HEIGHT / INTRO_FONT_SIZE).not.toBeCloseTo(16 / 11, 4);
  });

  it('ⓐ 비(1.3) 잣대 — 115% 는 아직 위(1.4493)고 **130% 부터** 밑돈다', () => {
    const r = (s: number) => VENUES_INTRO_LINE_HEIGHT / (INTRO_FONT_SIZE * s);
    expect(r(1.15)).toBeCloseTo(1.4493, 3);
    expect(r(1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(r(1.3)).toBeCloseTo(1.2821, 3);
    expect(r(1.3)).toBeLessThan(KO_MIN_RATIO);
    expect(r(1.45)).toBeCloseTo(1.1494, 3);
  });

  it('ⓑ 실측 잣대 — 자연 줄상자와 견주면 역시 **130% 부터** 좁다', () => {
    expect(VENUES_INTRO_LINE_HEIGHT).toBeGreaterThanOrEqual(NATURAL_LINE_BOX[100]);
    expect(VENUES_INTRO_LINE_HEIGHT).toBeGreaterThanOrEqual(NATURAL_LINE_BOX[115]);
    expect(VENUES_INTRO_LINE_HEIGHT).toBeLessThan(NATURAL_LINE_BOX[130]);
    expect(VENUES_INTRO_LINE_HEIGHT).toBeLessThan(NATURAL_LINE_BOX[145]);
  });

  it('★115% 의 여유가 «정확히 0» 인 턱걸이다 — 일반화하면 거짓이다(§178)★', () => {
    // 자연 줄상자가 lh 와 **같은** 20 이다. 실기기가 이 하네스보다 1px 이라도
    // 빡빡하면 115% 고객은 이미 붙어 있는 것이다 — 모르는 것을 단정하지 않는다.
    expect(NATURAL_LINE_BOX[115]).toBe(VENUES_INTRO_LINE_HEIGHT);
  });

  it('★★같은 밑수를 세 번째 폭에서 돌렸는데 줄상자가 또 같았다 — 폭과 무관하다★★', () => {
    // `ᵈʳᵛ-ᵈᵉˡᵃᶜᶜᵗˡʰ` 287px · `ᵈʳᵛ-ᶜᵖˡᵇᵘᵉˡʰ` 277·279px · 이 자리 336px.
    // 폭이 59px 넓어졌는데도 배율별 자연 줄상자가 17·20·22·25 로 똑같았다.
    expect(Object.values(NATURAL_LINE_BOX)).toEqual([17, 20, 22, 25]);
  });
});

describe('ⓒ 고친 뒤에는 배율이 올라도 두 잣대를 다 지킨다', () => {
  for (const scale of SCALES) {
    it(`intro — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
      expect(
        scaledLineHeight(VENUES_INTRO_LINE_HEIGHT, scale) / (INTRO_FONT_SIZE * scale),
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });
  }

  it('intro — 실측 자연 줄상자도 네 배율에서 다 넘어선다', () => {
    for (const [pct, box] of Object.entries(NATURAL_LINE_BOX)) {
      const scale = Number(pct) / 100;
      expect(scaledLineHeight(VENUES_INTRO_LINE_HEIGHT, scale)).toBeGreaterThanOrEqual(box);
    }
  });

  it('intro — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    expect(scaledLineHeight(VENUES_INTRO_LINE_HEIGHT, 1)).toBe(VENUES_INTRO_LINE_HEIGHT);
    expect(scaledLineHeight(VENUES_INTRO_LINE_HEIGHT, 0.85)).toBe(VENUES_INTRO_LINE_HEIGHT);
  });

  it('intro — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(VENUES_INTRO_LINE_HEIGHT, undefined)).toBe(VENUES_INTRO_LINE_HEIGHT);
    expect(scaledLineHeight(VENUES_INTRO_LINE_HEIGHT, NaN)).toBe(VENUES_INTRO_LINE_HEIGHT);
  });
});

describe('ⓒ 그 계산을 화면이 실제로 부른다 · 폭 336 의 근거', () => {
  it('intro 의 줄 높이를 배율만큼 키우는 계산이 있다', () => {
    expect(src(SCREEN)).toContain(
      'lineHeight: scaledLineHeight(VENUES_INTRO_LINE_HEIGHT, fontScale)',
    );
  });

  it('intro 가 쓰이는 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    const uses = (code.match(/styles\.intro(?![A-Za-z0-9_])/g) ?? []).length;
    expect(uses).toBe(1);
    const arrays = code.match(/\[styles\.intro(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays.length).toBe(uses);
    for (const a of arrays) expect(a).toContain('introLH');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const decl = src(SCREEN).match(/\n {2}intro: \{[^}]*\}/);
    expect(decl, 'intro 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
  });

  it('★셈이 앞 두 벌과 다르다 — intro 는 바깥 여백이 0건이고 «자신의» padding 만 깎는다★', () => {
    const decl = src(SCREEN).match(/\n {2}intro: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    // 자신이 `padding: Spacing.lg`(12) 를 가진다 — `card`·`disclaimer` 와 달리
    // `marginHorizontal` 이 **없다**. 그래서 360 − 12×2 = 336 이다.
    expect(decl![0]).toContain('padding: Spacing.lg');
    expect(decl![0]).not.toContain('marginHorizontal');
    expect(decl![0]).not.toMatch(/border\w*Width\s*:/);
    expect(360 - 12 * 2).toBe(336);
  });

  it('★수가 같아도 셈이 다르면 한 벌로 묶지 않는다 — 세 벌이 따로 있다★', () => {
    // `card` 의 padding 이 바뀌면 317 만, `intro` 의 padding 이 바뀌면 336 만 움직인다.
    expect(Object.keys(VENUES_CARD_LINE_HEIGHTS)).not.toContain('intro');
    expect(Object.keys(VENUES_DISCLAIMER_LINE_HEIGHTS)).not.toContain('intro');
    expect(typeof VENUES_INTRO_LINE_HEIGHT).toBe('number');
  });

  it('`FontSize.sm` 이 12 다 — 바뀌면 밑수 1.6667 이 거짓이 된다', () => {
    expect(src(['constants', 'colors.ts'].join('/'))).toMatch(/sm:\s+12,/);
    const decl = src(SCREEN).match(/\n {2}intro: \{[^}]*\}/);
    expect(decl![0]).toContain('fontSize: FontSize.sm');
  });
});
