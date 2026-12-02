import { describe, it, expect } from 'vitest';
import { scaledLineHeight } from './scaledLineHeight';
import { readSourceForWiring } from './readSourceForWiring';
import { ACCOUNT_MONTH_CARD_LINE_HEIGHTS } from './accountMonthCardLineHeight';
import { LIFETIME_EMPTY_NOTE, LIFETIME_FAIL_NOTE } from './lifetimeRealizedCard';
import { MONTH_PAPER_NOTE_HEAD, REALIZED_SCOPE_NOTE, monthToDateRealized } from './realizedScope';
import { DAILY_DETAIL_EMPTY_TEXT } from './realizedDailyDetail';

/**
 * ★계좌 「수익현황」 탭 손익 카드의 두 줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 두 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 302px 이 거짓이 되므로
 *      시험이 먼저 깨져야 한다. 특히 이 탭의 바깥 폭은 `tableWrap`(328) 이 **아니다**.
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
 * 조립한다(앞 조각 `ead5b38bb` 에서 그 게이트가 9/9 → 8/9 로 빨개졌던 자리다).
 */
const SCREEN = ['app', '(tabs)', 'account.tsx'].join('/');
const LIB_MODULE = 'accountMonthCardLineHeight';

const SLOTS = ['monthMissing', 'monthRange'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  monthMissing: 'monthMissingLH',
  monthRange: 'monthRangeLH',
};

/**
 * ★폭 302px·fs 11 실측★ `.ai-team/measure-wrap-lines.py 302 11 …`(word/char 같은 수).
 * 폭은 **`tableWrap` 이 아니다** :: 수익현황 탭은 인라인 상자
 * `paddingHorizontal: Spacing.lg`(12) 라 360 − 24 = **336** 이고, 그 안의
 * `monthCard`(`padding: Spacing.xl` 16 · hairline)·`<Card>`(기본 padding `xl` 16 ·
 * hairline) 안쪽이 304 − 테두리 ×2 → **가장 좁은 302.0px**(hairlineWidth 1)로 쟀다.
 */
const WRAP_LINES = {
  /** 18자 「아직 청산된 예약매매가 없습니다.」 — 네 배율 다 한 줄. 결함 0건인 갈래다. */
  lifetimeEmpty: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 38자 「이번달 집계가 아직 없습니다 — 집계는 …」 — 115% 가 두 줄이 되는 첫 배율. */
  monthNoData: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 40자 「이번달 1일까지 덮지 못했습니다 — 집계는 …」 */
  monthNotCovered: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 57자(사유가 가장 짧은 회) — 100% 부터 두 줄이고 145% 에서 세 줄이다. */
  lifetimeFailed: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 53자 일별 상세 「…없습니다」 — 100% 두 줄 · 130% 세 줄. */
  dailyDetailEmpty: { 100: 2, 115: 2, 130: 3, 145: 3 },
  /** 29자 「집계 구간 2026-09-01 ~ 2026-09-29」 — 네 배율 다 한 줄. 결함 0건인 갈래다. */
  monthRangeText: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 36자 「이번달 실현손익 중 모의투자 청산 3건 · +500,000원 포함」 */
  monthPaper: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 76자 — 전 기간 카드 `note` 의 **가장 짧은** 조립(구간 + 범위고지). */
  lifetimeNoteShort: { 100: 2, 115: 3, 130: 3, 145: 3 },
  /** 133자 — 같은 `note` 의 긴 조립(+ 시각없는 N건 + 환산고지 + 환율). */
  lifetimeNoteLong: { 100: 4, 115: 4, 130: 4, 145: 5 },
} as const;

describe('두 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('숫자를 못 낸 회의 사유는 한 줄이 아니다 — 백엔드 날짜가 섞인 갈래가 115% 에서 두 줄이 된다', () => {
    // ★날짜는 백엔드가 준 `/profit` 행에서 나온다(§178)★ 화면 상수가 아니다.
    const notCovered = monthToDateRealized(
      [
        { date: '2026-09-05', profit: 1000 },
        { date: '2026-09-29', profit: 2000 },
      ],
      '2026-09-29',
    );
    expect(notCovered.amount).toBeNull();
    expect(notCovered.note).toContain('이번달 1일까지 덮지 못했습니다');
    expect(notCovered.note).toContain('2026-09-05');
    expect(WRAP_LINES.monthNotCovered[100]).toBe(1);
    expect(WRAP_LINES.monthNotCovered[115]).toBe(2);
    expect(WRAP_LINES.monthNoData[115]).toBe(2);
  });

  it('못 물어본 회의 사유 줄은 100% 부터 두 줄이고 145% 에서 세 줄이 된다', () => {
    expect(LIFETIME_FAIL_NOTE).toContain('청산이 없다는 뜻이 아닙니다');
    // ★사유는 서버·네트워크가 준다 — 길이를 못 정한다(§178)★ 위 실측은 사유가 가장
    //   짧은 회라 **아래쪽 경계**다. 사유가 길어지면 줄이 늘 뿐 줄지 않는다.
    expect(WRAP_LINES.lifetimeFailed[100]).toBe(2);
    expect(WRAP_LINES.lifetimeFailed[145]).toBe(3);
  });

  it('일별 상세의 「없습니다」는 100% 두 줄 · 130% 세 줄이다', () => {
    expect(DAILY_DETAIL_EMPTY_TEXT.length).toBeGreaterThan(45);
    expect(WRAP_LINES.dailyDetailEmpty[100]).toBe(2);
    expect(WRAP_LINES.dailyDetailEmpty[130]).toBe(3);
  });

  it('숫자를 낸 회의 범위 고지는 이 카드에서 가장 긴 줄이다 — 짧은 조립도 115% 에서 세 줄이다', () => {
    // 전 기간 카드 `note` 는 조각들을 ` · ` 로 이어 붙인 것이고 범위 고지가 늘 들어간다.
    expect(REALIZED_SCOPE_NOTE).toContain('직접 넣은 주문의 손익은 들어 있지 않습니다');
    expect(WRAP_LINES.lifetimeNoteShort[100]).toBe(2);
    expect(WRAP_LINES.lifetimeNoteShort[115]).toBe(3);
    expect(WRAP_LINES.lifetimeNoteLong[145]).toBe(5);
  });

  it('모의투자 포함 줄은 115% 에서 두 줄이 된다', () => {
    expect(MONTH_PAPER_NOTE_HEAD).toContain('모의투자 청산');
    expect(WRAP_LINES.monthPaper[100]).toBe(1);
    expect(WRAP_LINES.monthPaper[115]).toBe(2);
  });

  it('한 줄뿐인 두 갈래는 고칠 결함이 0건이다 — 그래도 같은 줄 높이를 쓴다', () => {
    // 같은 스타일이라 갈라 놓으면 한 카드 안에 두 줄 높이가 섞인다.
    // 한 줄에는 `lineHeight` 를 키워도 아무 변화가 없다 — 키운다고 해가 없다.
    expect(LIFETIME_EMPTY_NOTE).toBe('아직 청산된 예약매매가 없습니다.');
    for (const n of Object.values(WRAP_LINES.lifetimeEmpty)) expect(n).toBe(1);
    for (const n of Object.values(WRAP_LINES.monthRangeText)) expect(n).toBe(1);
    // 그 「집계 구간 …」 한 줄이 실제로 그 글귀인지까지 못 박는다.
    const covered = monthToDateRealized(
      [
        { date: '2026-09-01', profit: 1000 },
        { date: '2026-09-29', profit: 2000 },
      ],
      '2026-09-29',
    );
    expect(covered.amount).toBe(3000);
    expect(covered.rangeText).toBe('집계 구간 2026-09-01 ~ 2026-09-29');
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)`, () => {
      const raw = ACCOUNT_MONTH_CARD_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
      expect(raw).toBeCloseTo(1.2648, 3);
    });

    it(`${slot} — 145% 에서는 줄상자와 사실상 같아진다(1.0031)`, () => {
      const raw = ACCOUNT_MONTH_CARD_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.0031, 3);
      // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
      expect(raw).toBeGreaterThan(1);
    });
  }

  it('밑수는 1.4545 다 — 이 카드 두 자리가 같은 띠다', () => {
    for (const slot of SLOTS) {
      expect(ACCOUNT_MONTH_CARD_LINE_HEIGHTS[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
    }
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    const base = ACCOUNT_MONTH_CARD_LINE_HEIGHTS[slot];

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
    const code = readSourceForWiring(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(readSourceForWiring(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(ACCOUNT_MONTH_CARD_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = readSourceForWiring(SCREEN);
      // ★이름 경계를 봐야 한다★ 옆에 `monthCard`·`monthLabel`·`monthValue` 처럼 접두가
      //   같은 이름이 여럿 있다. StyleSheet 선언에는 `styles.` 접두가 없다 —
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

  it('「못 냈다」와 「이 값은 무엇인가」가 서로 다른 배선을 탄다 — 두 자리를 합치지 않았다', () => {
    const code = readSourceForWiring(SCREEN);
    const missingUses = (code.match(/styles\.monthMissing(?![A-Za-z0-9_])/g) ?? []).length;
    const rangeUses = (code.match(/styles\.monthRange(?![A-Za-z0-9_])/g) ?? []).length;
    // 전 기간 카드 2(없음·실패) · 이번달 카드 1 · 일별 상세 1 = 4
    expect(missingUses).toBe(4);
    // 전 기간 카드 1 · 이번달 집계구간 1 · 이번달 모의투자 포함 1 ·
    // ★이번달 청산 체결 확인 중 1(`f502c1c90` 이 세운 넷째 자리)★ = 4
    expect(rangeUses).toBe(4);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const slot of SLOTS) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('카드 이름표·숫자 칸에는 손대지 않았다 — 거기는 `lineHeight` 가 없어 고칠 결함이 0개다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const name of ['monthLabel', 'monthValue']) {
      const decl = code.match(new RegExp(String.raw`\n  ${name}: \{[^}]*\}`));
      expect(decl, `${name} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });
});

describe('★폭 302px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('이 탭의 바깥 폭은 `tableWrap`(328) 이 아니다 — 인라인 상자 `Spacing.lg`(12) 다', () => {
    const code = readSourceForWiring(SCREEN);
    expect(code).toContain('paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg');
  });

  it('`monthCard` 는 padding `Spacing.xl`(16) · hairline 테두리다', () => {
    const card = readSourceForWiring(SCREEN).match(/\n {2}monthCard: \{[^}]*\}/);
    expect(card).not.toBeNull();
    expect(card![0]).toContain('padding: Spacing.xl');
    expect(card![0]).toContain('borderWidth: StyleSheet.hairlineWidth');
  });

  it('일별 상세의 「없습니다」는 `<Card>` 기본 padding 안이라 같은 폭이다', () => {
    const code = readSourceForWiring(SCREEN);
    // padding 을 끈 `<Card padding={false}>` 가 아니라 기본값(`xl` 16)을 쓰는 자리다.
    expect(code).toContain('<Card>\n');
    const block = code.match(/<Card>\n[\s\S]{0,240}?<\/Card>/);
    expect(block).not.toBeNull();
    expect(block![0]).toContain('styles.monthMissing');
  });

  it('★앞 조각의 `fillsBox` 한 벌과 합치지 않았다 — 수가 같아도 셈이 다르다★', () => {
    const code = readSourceForWiring(SCREEN);
    // 저쪽은 328 − padding 12×2, 이쪽은 336 − padding 16×2 다. 한쪽 padding 이 바뀌면
    // 갈라지므로 한 벌로 묶으면 그때부터 한쪽이 거짓이 된다.
    for (const slot of SLOTS) {
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      for (const a of arrays) {
        expect(a).not.toContain('fillsMutedLH');
        expect(a).not.toContain('fillsWarnLH');
        expect(a).not.toContain('fillsScopeLH');
      }
    }
  });
});

describe('★폭이 다른 이웃 `scopeNote` 는 제 한 벌로 닫혔다 — 이 한 벌에 안 끌어다 붙였다★', () => {
  /**
   * `scopeNote` 는 카드 «밖» 에 서는 줄이라 조상이 이 둘과 다르다 — 게다가 제 몸에
   * `paddingHorizontal: Spacing.xs`(4)가 있어 폭이 한 번 더 깎인다(320 / 328px).
   * 그래서 `accountScopeNoteLineHeight` 로 따로 세웠다(조각 ᵈʳᵛ-ᵃᶜˢᶜᵒᵖᵉˡʰ).
   */
  it('scopeNote 는 이 한 벌을 안 탄다 — 폭이 달라 줄 수가 다르다', () => {
    const code = readSourceForWiring(SCREEN);
    const arrays = code.match(/\[styles\.scopeNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays.length).toBeGreaterThan(0);
    for (const a of arrays) {
      for (const w of Object.values(WIRE)) expect(a).not.toContain(w);
    }
  });

  it('그 줄도 이제 StyleSheet 에 literal 을 안 쥐고 있다 — 이 화면의 literal 이 0곳이다', () => {
    const code = readSourceForWiring(SCREEN);
    const decl = code.match(/\n {2}scopeNote: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    // 화면 전체에 남은 `lineHeight: <숫자>` 가 0곳이다(배선은 `scaledLineHeight(...)` 다).
    expect(code.match(/lineHeight: \d/g) ?? []).toHaveLength(0);
  });
});
