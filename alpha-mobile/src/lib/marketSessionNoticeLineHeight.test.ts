import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { MARKET_SESSION_NOTICE_LINE_HEIGHTS } from './marketSessionNoticeLineHeight';
import { SESSION_CAVEAT_LINE_HEIGHTS } from './sessionCaveatLineHeight';

/**
 * ★주문 폼 안 「장 마감」 상자의 본문이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 일곱이다 ::
 *   ⑴ 그 자리가 **실제로 서는가** · 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **조각이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ ★폭 314 의 근거가 되는 **조상 세 겹**이 그대로인가★ — 하나라도 바뀌면 314 가
 *      거짓이 된다. 이 시리즈에서 세 겹은 이번이 처음이다.
 *   ⑹ ★★조상 사슬이 «하나» 인가★★ BACKLOG `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁸⁸` ⓒ 는 「두 화면이 그린다」로
 *      적었는데 **틀렸다** — `market.tsx` 는 주석에서만 이름을 부른다.
 *   ⑺ `fontSize` 가 **토큰이 아니라 날수 11** 인가 · 같은 상자의 다른 갈래에 값을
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
const PIECE = ['src', 'ui', 'MarketSessionNotice.tsx'].join('/');
/** 그리는 화면 — ★한 곳뿐이다★ */
const SCREEN = ['app', 'paper-account.tsx'].join('/');
/** 그리지 **않는** 화면 — 주석에서만 이름을 부른다(BACKLOG 정정). */
const NOT_SCREEN = ['app', '(tabs)', 'market.tsx'].join('/');
const LIB_MODULE = 'marketSessionNoticeLineHeight';

const SLOTS = ['closedBody'] as const;
const WIRE: Record<string, string> = { closedBody: 'closedBodyLH' };
const BASE = MARKET_SESSION_NOTICE_LINE_HEIGHTS as Record<string, number>;

/**
 * ★폭 314px 실측★ `.ai-team/measure-wrap-lines.py 314 11 …`.
 * 360 − contentContainer `padding: Spacing.md`(8)×2 − card `padding: Spacing.md`(8)×2
 *     − closed `padding: Spacing.sm`(6)×2 − closed `borderWidth`(1)×**2** = 314.
 */
const WRAP_314 = {
  /**
   * 57자 본문 — 「시장가는 장중에만 체결됩니다. 지정가로 넣으면 …」.
   * ★100% 에서 이미 두 줄이다★ 130% 는 word 3 / char 2 로 갈려 낮은 쪽(2)을 적는다.
   */
  closedBody: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /**
   * 31자 지연 갈래 — 「개장 시각이 지났습니다 — …」. 130% 부터 두 줄인데
   * ★`lineHeight` 를 StyleSheet 에 **아예 안 적은** 자리라 이 띠가 아니다★
   * (배율과 같이 커진다 — 고칠 결함 0건 · §178).
   */
  countdownStale: { 100: 1, 115: 1, 130: 2, 145: 2 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('본문은 100% 에서 이미 두 줄이고 145% 에서 세 줄이 된다', () => {
    expect(WRAP_314.closedBody[100]).toBe(2);
    expect(WRAP_314.closedBody[115]).toBe(2);
    expect(WRAP_314.closedBody[145]).toBe(3);
  });

  it('★그 본문은 «주문이 체결되는가» 를 말하는 줄이다 — 돈이 오가는 길이다★', () => {
    const code = src(PIECE);
    expect(code).toContain('시장가는 장중에만 체결됩니다');
    expect(code).toContain('예약주문으로 접수되어');
    // 그 상자는 **주문 폼 안**에 선다 — 수량을 넣기 직전에 읽는 줄이다.
    const screen = src(SCREEN);
    const at = screen.indexOf('<MarketSessionNotice');
    expect(at).toBeGreaterThan(0);
    // 바로 위가 매수/매도 세그먼트다.
    expect(screen.slice(0, at)).toContain("'sell'] as const");
  });

  it('★지연 갈래(`countdownStale`)는 두 줄이 되지만 고칠 결함이 0건이다(§178)★', () => {
    // 130% 부터 두 줄인데 `lineHeight` 를 StyleSheet 에 안 적어 배율과 같이 커진다.
    expect(WRAP_314.countdownStale[130]).toBe(2);
    const decl = src(PIECE).match(/\n {2}countdownStale: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    // ★실기기에서 이 줄이 안 바뀌는 것이 정상이다★ — 「안 고쳐졌다」로 읽지 마라.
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

  it('밑수는 1.4545 다 — `measure-lineheight-ratio.py` 의 24곳 중 하나였다', () => {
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
    expect(code).toContain('MARKET_SESSION_NOTICE_LINE_HEIGHTS');
    // 배율을 읽는 곳은 한 군데다 — 이 파일에 컴포넌트가 하나뿐이다.
    expect((code.match(/const \{ fontScale \} = useWindowDimensions\(\);/g) ?? []).length).toBe(1);
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 있다`, () => {
      expect(src(PIECE)).toContain(
        `lineHeight: scaledLineHeight(MARKET_SESSION_NOTICE_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(PIECE);
      // ★이름 경계를 봐야 한다★ `closed`·`closedTitle` 처럼 접두가 같은 이름이 있다.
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

describe('★조상 사슬은 «하나» 다 — BACKLOG 가 «둘» 이라 적은 것은 틀렸다(§178)★', () => {
  it('그리는 화면은 `app/paper-account.tsx` 한 곳뿐이다', () => {
    const screen = src(SCREEN);
    expect(screen).toContain('/ui/MarketSessionNotice');
    expect((screen.match(/<MarketSessionNotice/g) ?? []).length).toBe(1);
  });

  it('★`app/(tabs)/market.tsx` 는 이 조각을 그리지 않는다 — 주석에서만 이름을 부른다★', () => {
    const other = src(NOT_SCREEN);
    // JSX 가 0건이고 `import` 도 0건이다.
    expect(other).not.toContain('<MarketSessionNotice');
    expect(other).not.toMatch(/import\s[^\n]*MarketSessionNotice/);
    // 이름이 나오는 자리는 주석 한 줄뿐이다(`ui/MarketSessionNotice` 규약을 가리킨다).
    const hits = other.match(/MarketSessionNotice/g) ?? [];
    expect(hits.length).toBe(1);
  });
});

describe('★폭 314 의 근거 — 조상 «세 겹» 이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('① 바깥 `screen` 은 padding 이 없다 — 360 이 그대로 내려온다', () => {
    const decl = src(SCREEN).match(/\n {2}screen: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
    expect(decl![0]).not.toMatch(/border\w*Width\s*:/);
  });

  it('② ★ScrollView 의 `contentContainerStyle` 이 «실제로» 폭을 깎는다 — 8×2★', () => {
    // ★`venues` 와 다른 점이다★ 그쪽은 `contentContainerStyle` 이 아예 없어 360 이
    //   그대로 내려왔다. 여기 이 8 을 빼면 330 이라는 없는 수가 나온다.
    expect(src(SCREEN)).toContain('contentContainerStyle={{ padding: Spacing.md');
  });

  it('③ 주문 카드 `card` 는 `padding: Spacing.md`(8)×2 이고 테두리가 없다', () => {
    const decl = src(SCREEN).match(/\n {2}card: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: Spacing.md');
    // ★`errorCard` 가 따로 `borderWidth: 1` 을 갖지만 주문 카드에는 안 붙는다★
    expect(decl![0]).not.toMatch(/border\w*Width\s*:/);
  });

  it('④ 이 조각의 `closed` 는 `padding: Spacing.sm`(6)×2 «와» `borderWidth: 1`(양쪽 ×2) 이다', () => {
    const decl = src(PIECE).match(/\n {2}closed: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: Spacing.sm');
    // ★앞 회차의 새 사실 — `border` 를 찾은 뒤 «어느 변인지» 까지 본다★
    //   여기는 `borderWidth` 라 **진짜 양쪽**이다(`borderLeftWidth` 가 아니다).
    expect(decl![0]).toMatch(/\bborderWidth: 1,/);
    expect(decl![0]).not.toMatch(/border(Left|Right|Top|Bottom)Width\s*:/);
  });

  it('★네 겹을 다 빼면 314 다 — 한 번 «없는 수» 였던 값이 여기서는 실측이다★', () => {
    // `venuesLineHeight` 는 314 를 「`borderLeftWidth: 3` 을 ×2 하면 나오는 없는 수」로
    // 적었다. 그 말은 **그 회차의 셈**에서만 맞다 — 여기 314 는 전혀 다른 셈이다.
    expect(360 - 8 * 2 - 8 * 2 - 6 * 2 - 1 * 2).toBe(314);
  });

  it('`Spacing.md` 가 8 · `Spacing.sm` 이 6 이다 — 바뀌면 314 가 거짓이 된다', () => {
    const colors = src(['constants', 'colors.ts'].join('/'));
    expect(colors).toMatch(/md:\s+8,/);
    expect(colors).toMatch(/sm:\s+6,/);
  });
});

describe('★`fontSize` 는 토큰이 아니라 «날수 11» 이다★', () => {
  it('본문은 `fontSize: 11` 을 글자 그대로 갖는다 — `FontSize.xs` 를 고쳐도 안 움직인다', () => {
    const decl = src(PIECE).match(/\n {2}closedBody: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('fontSize: 11,');
    expect(decl![0]).not.toContain('FontSize.');
  });

  it('같은 상자의 `closedTitle` 은 토큰을 쓴다 — 값이 같아 눈으로는 구분이 안 된다', () => {
    const decl = src(PIECE).match(/\n {2}closedTitle: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('fontSize: FontSize.xs');
    expect(src(['constants', 'colors.ts'].join('/'))).toMatch(/xs:\s+11,/);
  });
});

describe('★`SESSION_CAVEAT_LINE_HEIGHTS` 에 합치지 않았다 — 이 조각은 그 네 자리가 아니다★', () => {
  it('네 자리는 `order`·`market`·`movers`·`venues` 이고 이 조각은 없다', () => {
    expect(Object.keys(SESSION_CAVEAT_LINE_HEIGHTS).sort()).toEqual([
      'market', 'movers', 'order', 'venues',
    ]);
  });

  it('이 조각의 `caveat` 는 `lineHeight` 를 아예 안 적었다 — 합치면 100% 화면이 바뀐다', () => {
    const decl = src(PIECE).match(/\n {2}caveat: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    // 같은 `session.caveat` 를 그리지만 여기는 적어 둔 값이 없다 — 고칠 결함이 0건이다.
    expect(src(PIECE)).toContain('styles.caveat');
  });

  it('한 벌은 한 자리뿐이다 — 늘리려면 그 자리의 폭·줄 수를 따로 재라', () => {
    expect(Object.keys(MARKET_SESSION_NOTICE_LINE_HEIGHTS)).toEqual(['closedBody']);
  });
});
