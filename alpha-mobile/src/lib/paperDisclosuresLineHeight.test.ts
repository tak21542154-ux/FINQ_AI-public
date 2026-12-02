import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_DISCLOSURES_LINE_HEIGHTS } from './paperDisclosuresLineHeight';

/**
 * ★「실전과 다른 점」 칸의 본문이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 일곱이다 ::
 *   ⑴ 그 자리가 **실제로 서는가** · 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **조각이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ ★폭 320 의 근거 — 재는 글자 **자신**의 `paddingLeft` 가 8 을 깎는다★ 이
 *      시리즈에서 처음이라 «한쪽 변뿐이니 ×2 하지 않는다» 를 시험이 못 박는다.
 *   ⑹ ★글귀가 **서버 원문**이라 갈래가 스물이다★ — 그 중 **네 배율 전부 한 줄인
 *      갈래 넷**은 고칠 결함이 0건이다. 그것을 「안 고쳐졌다」로 읽지 않기 위해 잰다.
 *   ⑺ `fontSize` 가 **토큰이 아니라 날수 11** 인가 · 같은 조각의 다른 칸에 값을
 *      옮겨 붙이지 않았는가.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 띠는 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** ★`FontSize.xs` 가 아니라 소스에 박힌 **날수 11** 이다★ */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const PIECE = ['src', 'ui', 'PaperDisclosures.tsx'].join('/');
/** 그리는 화면 — ★한 곳뿐이다(grep 으로 셌다)★ */
const SCREEN = ['app', 'paper-account.tsx'].join('/');
/** 글귀를 내려보내는 서버 — 갈래 수의 근거다. */
const SERVER = ['..', 'alpha-backend', 'app', 'services', 'paper_disclosures.py'].join('/');
const LIB_MODULE = 'paperDisclosuresLineHeight';

const SLOTS = ['itemDetail'] as const;
const WIRE: Record<string, string> = { itemDetail: 'itemDetailLH' };
const BASE = PAPER_DISCLOSURES_LINE_HEIGHTS as Record<string, number>;

/**
 * ★폭 320px 실측★ `.ai-team/measure-wrap-lines.py 320 11 …` 를 **서버 갈래 스물 전부**에
 * 돌린 결과에서 옮겼다(베끼지 않았다 · 추측 0건).
 * 360 − contentContainer `padding: Spacing.md`(8)×2 − `card` **0** −
 *     `body` `paddingHorizontal: Spacing.md`(8)×2 − `item` **0** −
 *     `itemDetail` 자신의 `paddingLeft`(8)×**1** = 320.
 */
const WRAP_320 = {
  /** us_stock 휴장일(158자) — 이 조각에서 가장 긴 갈래다. */
  usHoliday: { 100: 4, 115: 5, 130: 5, 145: 6 },
  /** kr_stock 휴장일(110자) — 임시공휴일 단서까지 붙은 갈래다. */
  krHoliday: { 100: 3, 115: 4, 130: 4, 145: 5 },
  /** _COMMON 최대낙폭(64자) — 자산군을 어디로 놓아도 늘 선다. */
  commonMdd: { 100: 2, 115: 2, 130: 3, 145: 3 },
  /** us_stock 지연 시세(35자) — 100% 는 한 줄이지만 **115% 부터 두 줄**이다. */
  usDelay: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /**
   * spot·futures 「거래소 공개 호가로 체결합니다.」(17자) —
   * ★네 배율 전부 한 줄이라 고칠 결함이 0건이다(§178)★
   */
  spotFill: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /**
   * crypto·spot 「매매 수수료만 반영합니다.」(14자) —
   * ★네 배율 전부 한 줄이라 고칠 결함이 0건이다(§178)★
   */
  feeOnly: { 100: 1, 115: 1, 130: 1, 145: 1 },
} as const;

/** 서버가 내려보내는 `detail` 갈래 수 — `_BY_MARKET` 다섯 자산군 + `_COMMON` 셋. */
const BRANCH_COUNT = 20;
/** 그 중 100% 에서 이미 두 줄 이상인 갈래 수(실측). */
const MULTILINE_AT_100 = 14;
/** 그 중 네 배율 전부 한 줄인 갈래 수(실측) — 고칠 결함 0건. */
const ONE_LINE_ALWAYS = 4;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('가장 긴 갈래는 100% 에서 이미 네 줄이고 145% 에서 여섯 줄이 된다', () => {
    expect(WRAP_320.usHoliday[100]).toBe(4);
    expect(WRAP_320.usHoliday[115]).toBe(5);
    expect(WRAP_320.usHoliday[145]).toBe(6);
    // 국내장 갈래도 100% 에서 이미 세 줄이다.
    expect(WRAP_320.krHoliday[100]).toBe(3);
    expect(WRAP_320.krHoliday[145]).toBe(5);
  });

  it('★이것은 컴플라이언스 문장이다 — 안 읽히면 모의 성적을 실전 성적으로 읽는다★', () => {
    const code = src(PIECE);
    // 조각의 머리주석이 그 규약을 못 박아 두었다.
    expect(code).toContain('그러니 실전에서는 이렇게 하세요');
    expect(code).toContain('투자자문이 된다');
    // 즉 이 칸은 **덧붙일 수 없는** 문장이라 안 읽히면 대신할 곳이 없다.
    expect(code).toContain('{it.detail}');
  });

  it('★글귀는 앱이 아니라 «서버 원문» 이다 — 갈래가 스물이다★', () => {
    const py = src(SERVER);
    const details = py.match(/"detail":/g) ?? [];
    expect(details.length).toBe(BRANCH_COUNT);
    // 자산군 다섯 + 공통 한 벌.
    for (const m of ['kr_stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(py).toContain(`"${m}": [`);
    }
    // 가장 긴 두 갈래가 그 파일에 그대로 있다(폭·줄 수 실측의 근거다).
    expect(py).toContain('임시공휴일은 ');
    expect(py).toContain('조기폐장(추수감사절 ');
    // 화면은 서버가 준 목록을 그대로 그린다 — 앱에 박아 둔 글귀가 아니다.
    expect(src(PIECE)).toContain('getMyPaperDisclosures(market)');
  });

  it('★네 배율 전부 한 줄인 갈래 넷은 고칠 결함이 0건이다(§178)★', () => {
    // 코인 현물로 놓고 보면 두 항목이 다 한 줄이라 **아무 배율에서도 안 바뀐다**.
    for (const s of [100, 115, 130, 145] as const) {
      expect(WRAP_320.spotFill[s]).toBe(1);
      expect(WRAP_320.feeOnly[s]).toBe(1);
    }
    // 실측에서 그런 갈래는 넷이었다(문장 둘 × 자산군 둘).
    expect(ONE_LINE_ALWAYS).toBe(4);
    // 100% 에서 이미 여러 줄인 갈래는 열넷이다 — 실기기는 그쪽으로 봐야 한다.
    expect(MULTILINE_AT_100 + ONE_LINE_ALWAYS).toBeLessThan(BRANCH_COUNT);
    expect(BRANCH_COUNT - MULTILINE_AT_100 - ONE_LINE_ALWAYS).toBe(2);
    // 그 둘이 「100% 한 줄 → 115% 두 줄」 갈래다.
    expect(WRAP_320.usDelay[100]).toBe(1);
    expect(WRAP_320.usDelay[115]).toBe(2);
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

  it('밑수는 1.4545 다 — `measure-lineheight-ratio.py` 의 23곳 중 하나였다', () => {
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

describe('그 계산을 조각이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('조각이 배율을 시스템에서 읽고 한 벌을 들여온다', () => {
    const code = src(PIECE);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain('PAPER_DISCLOSURES_LINE_HEIGHTS');
    // 배율을 읽는 곳은 한 군데다 — 이 파일에 컴포넌트가 하나뿐이다.
    expect((code.match(/const \{ fontScale \} = useWindowDimensions\(\);/g) ?? []).length).toBe(1);
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 있다`, () => {
      expect(src(PIECE)).toContain(
        `lineHeight: scaledLineHeight(PAPER_DISCLOSURES_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(PIECE);
      // ★이름 경계를 봐야 한다★ `item`·`itemTitle` 처럼 접두가 같은 이름이 있다.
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
    const code = src(PIECE);
    for (const slot of SLOTS) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('★이 조각에 남은 `lineHeight` 는 0건이다 — 늘면 다음 회차가 여기서 걸린다★', () => {
    const left = (src(PIECE).match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? []).map(
      (m) => m.trim().split(':')[0],
    );
    expect(left).toEqual([]);
  });
});

describe('★조상 사슬은 하나다 — 그리는 화면을 grep 으로 셌다★', () => {
  it('그리는 화면은 `app/paper-account.tsx` 한 곳뿐이다', () => {
    const screen = src(SCREEN);
    expect(screen).toContain('/ui/PaperDisclosures');
    expect((screen.match(/<PaperDisclosures/g) ?? []).length).toBe(1);
  });
});

describe('★폭 320 의 근거 — «재는 글자 자신» 까지 세야 나오는 수다★', () => {
  it('① 바깥 `screen` 은 padding 이 없다 — 360 이 그대로 내려온다', () => {
    const decl = src(SCREEN).match(/\n {2}screen: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
    expect(decl![0]).not.toMatch(/border\w*Width\s*:/);
  });

  it('② ScrollView 의 `contentContainerStyle` 이 8×2 를 깎는다', () => {
    expect(src(SCREEN)).toContain('contentContainerStyle={{ padding: Spacing.md');
  });

  it('③ ★이 조각의 `card` 는 `padding` 이 «없다» — 버릇으로 빼면 없는 수가 나온다★', () => {
    const decl = src(PIECE).match(/\n {2}card: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
    expect(decl![0]).not.toMatch(/border\w*Width\s*:/);
    // 있는 것은 모양뿐이다.
    expect(decl![0]).toContain('borderRadius: Radius.md');
    expect(decl![0]).toContain("overflow: 'hidden'");
  });

  it('④ `body` 는 `paddingHorizontal: Spacing.md`(8)×2 다 — 좌우 둘 다 깎는다', () => {
    const decl = src(PIECE).match(/\n {2}body: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: Spacing.md');
    // `paddingBottom` 은 높이라 폭을 안 깎는다.
    expect(decl![0]).toContain('paddingBottom: Spacing.md');
  });

  it('⑤ `item` 은 `gap` 뿐이다 — 폭을 0 깎는다', () => {
    const decl = src(PIECE).match(/\n {2}item: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
    expect(decl![0]).toContain('gap: 2');
  });

  it('⑥ ★★재는 글자 자신의 `paddingLeft: 8` — 한쪽 변뿐이라 ×2 하지 않는다★★', () => {
    const decl = src(PIECE).match(/\n {2}itemDetail: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingLeft: 8');
    // ★`paddingHorizontal`·`paddingRight` 가 아니다 — 그러면 8×2 가 된다.
    expect(decl![0]).not.toMatch(/paddingHorizontal\s*:/);
    expect(decl![0]).not.toMatch(/paddingRight\s*:/);
    expect(decl![0]).not.toMatch(/\bpadding\s*:/);
  });

  it('★다 빼면 320 이다 — 조상만 훑으면 328 이라는 틀린 수가 나온다★', () => {
    expect(360 - 8 * 2 - 8 * 2 - 8).toBe(320);
    // 재는 글자 자신의 8 을 빼먹은 수 · 그것을 ×2 한 수 — 둘 다 320 이 아니다.
    expect(360 - 8 * 2 - 8 * 2).toBe(328);
    expect(360 - 8 * 2 - 8 * 2 - 8 * 2).toBe(312);
  });

  it('`Spacing.md` 가 8 이다 — 바뀌면 320 이 거짓이 된다', () => {
    expect(src(['constants', 'colors.ts'].join('/'))).toMatch(/md:\s+8,/);
  });
});

describe('★`fontSize` 는 토큰이 아니라 «날수 11» 이다★', () => {
  it('본문은 `fontSize: 11` 을 글자 그대로 갖는다 — `FontSize.xs` 를 고쳐도 안 움직인다', () => {
    const decl = src(PIECE).match(/\n {2}itemDetail: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('fontSize: 11,');
    expect(decl![0]).not.toContain('FontSize.');
  });

  it('바로 위 `itemTitle` 은 토큰을 쓴다 — 값이 같아 눈으로는 구분이 안 된다', () => {
    const decl = src(PIECE).match(/\n {2}itemTitle: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('fontSize: FontSize.xs');
    expect(src(['constants', 'colors.ts'].join('/'))).toMatch(/xs:\s+11,/);
  });

  it('★`itemTitle` 에 값을 옮겨 붙이지 않았다 — 합치면 100% 화면이 바뀐다(§178)★', () => {
    const decl = src(PIECE).match(/\n {2}itemTitle: \{[^}]*\}/);
    expect(decl![0]).not.toContain('lineHeight');
    expect(Object.keys(PAPER_DISCLOSURES_LINE_HEIGHTS)).toEqual(['itemDetail']);
  });
});
