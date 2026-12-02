import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { ACCOUNT_FILLS_BOX_LINE_HEIGHTS } from './accountFillsBoxLineHeight';
import {
  INSTANCE_FILLS_EMPTY,
  INSTANCE_FILLS_LIMIT,
  INSTANCE_FILLS_SCOPE_NOTE,
  instanceFillsReasonNote,
  instanceFillsThrownNote,
} from './instanceFills';

/**
 * ★계좌 「체결」 탭 «전략·봇 체결» 칸 세 줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 세 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가 —
 *      이 시리즈가 되풀이해 온 「130% 부터」가 아니다(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 같은 화면에 **폭이 다른 이웃**이 남아 있다 — 이 한 벌에 끌어다 붙이지 않았음을
 *      못 박는다. `monthMissing`·`monthRange` 는 뒤 조각이 «자기 폭의 한 벌»
 *      (`accountMonthCardLineHeight` · 336 − 16×2)로 따로 고쳤고, 아직 안 고친 이웃은
 *      `scopeNote` 하나다. 셋 다 이 한 벌(328 − 12×2)을 타면 안 된다는 것은 그대로다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 띠는 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** 세 자리의 글자 크기 — 셋 다 `FontSize.xs` = 11 이다. */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다(앞 조각
 * `ead5b38bb` 에서 게이트가 9/9 → 8/9 로 빨개졌다). 그래서 조각으로 조립한다.
 */
const SCREEN = ['app', '(tabs)', 'account.tsx'].join('/');
const LIB_MODULE = 'accountFillsBoxLineHeight';

const SLOTS = ['fillsMuted', 'fillsWarn', 'fillsScope'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  fillsMuted: 'fillsMutedLH',
  fillsWarn: 'fillsWarnLH',
  fillsScope: 'fillsScopeLH',
};

/**
 * ★폭 302px·fs 11 실측★ `.ai-team/measure-wrap-lines.py 302 11 …`(word/char 같은 수).
 * 폭은 360 − `tableWrap` 16×2 = 328 − `fillsBox` padding 12×2 = 304 − hairline 테두리 ×2
 * 이고, **가장 좁은 302.0px**(hairlineWidth 1 · 밀도 1)로 쟀다.
 */
const WRAP_LINES = {
  /** 63자 — 이 칸에서 가장 긴 줄. 기본 배율부터 두 줄이다. */
  scopeNote: { 100: 2, 115: 2, 130: 3, 145: 3 },
  /** 36자(사유 없는 회) — 115% 가 «두 줄이 되는 첫 배율»이기도 하다. */
  warnNoReason: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 75자(사유가 붙은 회) */
  warnWithReason: { 100: 2, 115: 2, 130: 3, 145: 3 },
  /** 27자 — 145% 에서만 두 줄이다. */
  empty: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 5자 — 네 배율 다 한 줄. 여기는 고칠 결함이 0건이다. */
  loading: { 100: 1, 115: 1, 130: 1, 145: 1 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('세 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('꼬리말은 한 줄이 아니다 — 기본 배율부터 두 줄이다', () => {
    expect(WRAP_LINES.scopeNote[100]).toBeGreaterThan(1);
    expect(INSTANCE_FILLS_SCOPE_NOTE.length).toBeGreaterThan(55);
    // 이 줄이 말하는 것이 «이중주문을 막는 사실» 임을 못 박는다 — 글귀가 사라지면 깨진다.
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain('손으로 낸 주문은 이 칸에 없습니다');
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain(`${INSTANCE_FILLS_LIMIT}건까지 봅니다`);
  });

  it('못 물어본 회의 사유 줄은 115% 에서 두 줄이 된다 — 사유가 붙으면 100% 부터 두 줄이다', () => {
    const noReason = instanceFillsReasonNote(null);
    expect(noReason.length).toBeGreaterThan(30);
    expect(noReason).toContain('체결이 없다는 뜻이 아닙니다');
    expect(WRAP_LINES.warnNoReason[100]).toBe(1);
    expect(WRAP_LINES.warnNoReason[115]).toBe(2);
    // ★사유는 서버·네트워크가 준다 — 길이를 못 정한다(§178)★ 그래서 붙은 회도 쟀다.
    const withReason = instanceFillsThrownNote(
      new Error('API Error: 500 — Internal Server Error'),
    );
    expect(withReason.length).toBeGreaterThan(noReason.length);
    expect(WRAP_LINES.warnWithReason[100]).toBe(2);
    expect(WRAP_LINES.warnWithReason[130]).toBe(3);
  });

  it('「없다」 줄은 145% 에서 두 줄이 된다', () => {
    expect(INSTANCE_FILLS_EMPTY).toContain(`${INSTANCE_FILLS_LIMIT}건 안에`);
    expect(WRAP_LINES.empty[130]).toBe(1);
    expect(WRAP_LINES.empty[145]).toBe(2);
  });

  it('「조회 중…」 은 네 배율 다 한 줄이라 고칠 결함이 0건이다 — 그래도 같은 줄 높이를 쓴다', () => {
    // 같은 상자·같은 스타일(`fillsMuted`)이라 갈라 놓으면 한 칸에 두 줄 높이가 섞인다.
    // 한 줄에는 `lineHeight` 를 키워도 아무 변화가 없다 — 키운다고 해가 없다.
    for (const n of Object.values(WRAP_LINES.loading)) expect(n).toBe(1);
    expect(src(SCREEN)).toContain('조회 중…');
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)`, () => {
      const raw = ACCOUNT_FILLS_BOX_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
      expect(raw).toBeCloseTo(1.2648, 3);
    });

    it(`${slot} — 145% 에서는 줄상자와 사실상 같아진다(1.0031)`, () => {
      const raw = ACCOUNT_FILLS_BOX_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.0031, 3);
      // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
      expect(raw).toBeGreaterThan(1);
    });
  }

  it('밑수는 1.4545 다 — 이 화면 세 자리가 같은 띠다', () => {
    for (const slot of SLOTS) {
      expect(ACCOUNT_FILLS_BOX_LINE_HEIGHTS[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
    }
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    const base = ACCOUNT_FILLS_BOX_LINE_HEIGHTS[slot];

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
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain(LIB_MODULE);
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(ACCOUNT_FILLS_BOX_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ 옆에 `fillsBox`·`fillsHead`·`fillsTitle`·`fillsCount`
      //   처럼 접두가 같은 이름이 여럿 있다. StyleSheet 선언에는 `styles.` 접두가 없다 —
      //   여기 세는 것은 JSX 사용 자리뿐이다.
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      expect(uses).toBeGreaterThan(0);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    });
  }

  it('「없다」·「조회 중」과 「못 물어봤다」가 서로 다른 배선을 탄다 — 두 자리를 합치지 않았다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{instFills.note}');
    const mutedUses = (code.match(/styles\.fillsMuted(?![A-Za-z0-9_])/g) ?? []).length;
    const warnUses = (code.match(/styles\.fillsWarn(?![A-Za-z0-9_])/g) ?? []).length;
    const scopeUses = (code.match(/styles\.fillsScope(?![A-Za-z0-9_])/g) ?? []).length;
    expect(mutedUses).toBe(2); // 「조회 중…」 · 「없다」
    expect(warnUses).toBe(1);
    expect(scopeUses).toBe(1);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('칸 제목·건수·표 칸에는 손대지 않았다 — 거기는 `lineHeight` 가 없어 고칠 결함이 0개다', () => {
    const code = src(SCREEN);
    for (const name of ['fillsTitle', 'fillsCount', 'fillSide']) {
      const decl = code.match(new RegExp(String.raw`\n  ${name}: \{[^}]*\}`));
      expect(decl, `${name} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });
});

describe('★같은 화면에 폭이 다른 이웃이 남았다 — 이 한 벌에 끌어다 붙이지 않았다★', () => {
  /**
   * 「한 화면에 한 벌」이 아니라 **「한 폭에 한 벌」**이다 ::
   *   · 이 한 벌(302px) :: `fillsBox` 안 — `fillsMuted`·`fillsWarn`·`fillsScope`.
   *     셈은 360 − `tableWrap` **16**×2 = 328 − `fillsBox` padding **12**×2.
   *   · `monthMissing`·`monthRange` :: **뒤 조각이 따로 고쳤다**
   *     (`accountMonthCardLineHeight`). 수는 똑같이 302px 이지만 셈이 다르다 ::
   *     수익현황 탭은 인라인 상자 `Spacing.lg`(12) 라 360 − **12**×2 = 336 −
   *     `monthCard` padding **16**×2. 그래서 합치지 않았다 — 한쪽 padding 이
   *     바뀌면 갈라진다.
   *   · `scopeNote` :: 아직 안 고쳤다. 카드 «밖» 이라 조상이 또 다르다.
   * 다음 회차는 폭을 **베끼지 말고 조상까지 다시 세라**.
   */
  const NEIGHBOURS = ['scopeNote', 'monthMissing', 'monthRange'] as const;

  for (const name of NEIGHBOURS) {
    it(`${name} 은 이 한 벌을 안 탄다 — 폭이 달라 줄 수가 다르다`, () => {
      const code = src(SCREEN);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${name}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      for (const a of arrays) {
        for (const w of Object.values(WIRE)) expect(a).not.toContain(w);
      }
    });
  }

  it('이 한 벌 셋은 모두 같은 상자(`fillsBox`) 안이다 — 폭이 하나다', () => {
    const code = src(SCREEN);
    const box = code.match(/\n {2}fillsBox: \{[^}]*\}/);
    expect(box).not.toBeNull();
    // 폭 계산의 근거 — 이 둘이 바뀌면 302px 이 거짓이 되므로 시험이 먼저 깨진다.
    expect(box![0]).toContain('padding: Spacing.lg');
    expect(box![0]).toContain('borderWidth: StyleSheet.hairlineWidth');
    const wrap = code.match(/\n {2}tableWrap: \{[^}]*\}/);
    expect(wrap).not.toBeNull();
    expect(wrap![0]).toContain('paddingHorizontal: Spacing.xl');
  });
});
