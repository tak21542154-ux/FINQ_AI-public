import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import {
  MY_LICENSE_PLAN_NOTE_LINE_HEIGHTS, MY_LICENSE_EXPIRY_NOTE_LINE_HEIGHTS,
  MY_LICENSE_LIVE_WARN_LINE_HEIGHTS, MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS,
  MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS,
} from './myLicenseLineHeight';
import { mockOnlyAssetsNote } from './licenseAssetAccess';
import { licensePurchaseGuide, PURCHASE_HEADLINE } from './licensePurchaseGuide';
import {
  expiryNoticeText,
  EXPIRY_NOTICE_POINTS,
  EXPIRY_NOTICE_CHANNELS,
} from './licenseExpiryNotice';
import {
  planCompareFailText, liveUpgradeHint,
  LIVE_UPGRADE_UNKNOWN_TEXT, LIVE_UPGRADE_NONE_TEXT,
} from './planCompare';

/**
 * ★「내 라이선스」 두 줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 두 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 328·318 이 거짓이 된다.
 *   ⑹ ★두 벌을 합치지 않았는가★ 328 과 318 은 **셈이 다르다** — `note` 의 `padding`
 *      이나 `borderWidth` 가 바뀌면 318 쪽만 움직인다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 띠는 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** ⓐⓑ 두 자리의 글자 크기 — 둘 다 `FontSize.xs` = 11 이다. */
const FONT_SIZE = 11;
/** ★ⓒ 는 띠가 다르다★ 경고 상자는 `FontSize.sm` = 12 다 — 밑수가 1.5 로 갈린다. */
const WARN_FONT_SIZE = 12;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'my-license.tsx'].join('/');
const LIB_MODULE = 'myLicenseLineHeight';

/** ⓐ 등급 표 둘레 — 폭 328px. */
const PLAN_SLOTS = ['tierMuted'] as const;
/** ⓑ 맨 아래 만료 안내 상자 — 폭 318px. */
const EXPIRY_SLOTS = ['note'] as const;

/** ⓒ 「모의투자만 가능합니다」 경고 상자 — 폭 284px. */
const WARN_SLOTS = ['warnText'] as const;

const WIRE: Record<string, string> = {
  tierMuted: 'tierMutedLH',
  note: 'noteLH',
  warnText: 'warnLH',
};

const BASE = {
  ...MY_LICENSE_PLAN_NOTE_LINE_HEIGHTS,
  ...MY_LICENSE_EXPIRY_NOTE_LINE_HEIGHTS,
} as Record<string, number>;

/**
 * ★폭 328px 실측★ `.ai-team/measure-wrap-lines.py 328 11 …`.
 * 360 − ScrollView `padding: Spacing.lg`(12)×2 − `paddingHorizontal: Spacing.xs`(4)×2 = 328.
 */
const WRAP_328 = {
  /** 41자 서버 `limits_note` — 네 배율 다 두 줄. */
  limitsNote: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 32자 서버 `note`(결제 방식) — 145% 에서 두 줄이 된다. */
  paymentNote: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 51자 읽기 실패 — 사유가 긴 회. 네 배율 다 두 줄. */
  failLong: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 33자 읽기 실패 — 사유를 못 읽은 회(아래쪽 경계). 130% 가 두 줄이 되는 첫 배율. */
  failShort: { 100: 1, 115: 1, 130: 2, 145: 2 },
  /** 27자 「등급별 요금·한도를 서버가 알려 주지 않았습니다.」 */
  serverSilent: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 18자 「등급별 요금·한도를 불러오는 중…」 — 네 배율 다 한 줄(결함 0건인 갈래). */
  loading: { 100: 1, 115: 1, 130: 1, 145: 1 },
} as const;

/**
 * ★폭 318px 실측★ `.ai-team/measure-wrap-lines.py 318 11 …`.
 * 336 − `padding: Spacing.md`(8)×2 − `borderWidth`(1)×2 = 318.
 * ★테두리가 폭을 깎은 것은 이 시리즈에서 처음이다★ 앞 조각의 수와 어느 것도 안 맞는다.
 */
const WRAP_318 = {
  /**
   * 122자 만료 안내 — 이 화면에서 가장 긴 줄.
   *
   * ★2026-10-02 재측정★ 종전 100자(3 / 3 / 4 / 4)에서 채널 셋(앱 「알림」·푸시·
   * 메일)과 실제 푸시 토글(「시스템 알림」)을 적어 122자가 됐다 ::
   * `measure-wrap-lines.py 318 11` → 864 / 1057 / 1133 / 1322px.
   * ★100% 는 종전과 같은 세 줄이고 115%·145% 에서 한 줄 늘었다★ — 이 줄은
   * `my-license.tsx:432` ScrollView 의 **맨 마지막 요소**라 밀려나는 칸이 0개다.
   */
  expiryNotice: { 100: 3, 115: 4, 130: 4, 145: 5 },
} as const;

/**
 * ★폭 284px 실측★ `.ai-team/measure-wrap-lines.py 284 12 …`.
 * 336 − `warnBox` `padding: Spacing.lg`(12)×2 − `borderWidth`(1)×2 = 310
 * → 그 안이 `flexDirection: 'row', gap: 8` 이고 첫 칸이 `Ionicons size={18}` 이다
 * → 310 − 18 − 8 = **284**.
 * ★형제 아이콘이 폭을 깎은 것은 이 시리즈에서 처음이다★ 328·318 과 셈이 다르다.
 */
const WRAP_284 = {
  /** 19자 「현재 등급은 모의투자만 가능합니다.」 — 네 배율 다 한 줄(결함 0건인 갈래). */
  mockOnlyHead: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 23자 「실계좌를 쓸 수 있는 등급을 확인하는 중…」 — 145% 에서 두 줄이 된다. */
  hintLoading: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 88자 `LIVE_UPGRADE_UNKNOWN_TEXT` — 이 상자에서 가장 긴 갈래(145% 는 word 5 · char 4). */
  hintUnknown: { 100: 3, 115: 4, 130: 4, 145: 4 },
  /** 58자 `LIVE_UPGRADE_NONE_TEXT` — 115% 가 세 줄이 되는 첫 배율. */
  hintNone: { 100: 2, 115: 3, 130: 3, 145: 3 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('두 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('만료 안내(`note`)는 100% 에서 이미 세 줄이고 115% 에서 네 줄이 된다 — 이 화면에서 가장 긴 줄', () => {
    // ★글귀를 베끼지 않는다★ 화면이 그리는 그 함수에서 직접 받아 길이를 잰다.
    const text = expiryNoticeText();
    expect(text.length).toBe(122);
    // 시점 셋 + 채널 셋이라 122자다 — 백엔드가 어느 쪽을 늘리면 이 줄이 길어진다(§178).
    expect(EXPIRY_NOTICE_POINTS.length).toBe(3);
    for (const p of EXPIRY_NOTICE_POINTS) expect(text).toContain(p);
    expect(EXPIRY_NOTICE_CHANNELS.length).toBe(3);
    for (const c of EXPIRY_NOTICE_CHANNELS) expect(text).toContain(c);
    // ★알림을 «못 받는» 조건이 이 줄 안에 있다★ 안 읽히면 반드시 온다고 믿는다.
    expect(text).toContain('등록되어 있어야');
    expect(WRAP_318.expiryNotice[100]).toBe(3);
    expect(WRAP_318.expiryNotice[115]).toBe(4);
    expect(WRAP_318.expiryNotice[130]).toBe(4);
    expect(WRAP_318.expiryNotice[145]).toBe(5);
  });

  it('표를 못 읽은 사유(`tierMuted`)는 서버·네트워크 사유를 이어 붙인 것이라 길이가 안 정해진다', () => {
    // ★사유를 못 읽은 회가 아래쪽 경계다★ 그 회조차 130% 에서 두 줄이 된다.
    const short = planCompareFailText(new Error(''));
    expect(short).toContain('등급별 한도를 불러오지 못했습니다');
    expect(WRAP_328.failShort[115]).toBe(1);
    expect(WRAP_328.failShort[130]).toBe(2);
    // 사유가 긴 회는 100% 에서 이미 두 줄이다.
    for (const n of Object.values(WRAP_328.failLong)) expect(n).toBe(2);
  });

  it('서버가 준 두 단서(`limits_note`·`note`)도 같은 자리에 선다', () => {
    // 한도 단서는 네 배율 다 두 줄, 결제 방식은 145% 에서 두 줄이 된다.
    for (const n of Object.values(WRAP_328.limitsNote)) expect(n).toBe(2);
    expect(WRAP_328.paymentNote[130]).toBe(1);
    expect(WRAP_328.paymentNote[145]).toBe(2);
    expect(WRAP_328.serverSilent[145]).toBe(2);
  });

  it('한 줄뿐인 갈래는 고칠 결함이 0건이다 — 그래도 같은 줄 높이를 쓴다', () => {
    // 같은 스타일이라 갈라 놓으면 한 화면 안에 두 줄 높이가 섞인다.
    for (const n of Object.values(WRAP_328.loading)) expect(n).toBe(1);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  for (const slot of [...PLAN_SLOTS, ...EXPIRY_SLOTS]) {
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
    for (const slot of [...PLAN_SLOTS, ...EXPIRY_SLOTS]) {
      expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
    }
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of [...PLAN_SLOTS, ...EXPIRY_SLOTS]) {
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
    expect(code).toContain('MY_LICENSE_PLAN_NOTE_LINE_HEIGHTS');
    expect(code).toContain('MY_LICENSE_EXPIRY_NOTE_LINE_HEIGHTS');
    // ★세 컴포넌트가 따로 읽는다★ 화면 본체 · 등급 비교 표 · 「어떻게 사나」 안내 칸.
    //   안내 칸(`PurchaseGuideBox`)은 빈상태에서도 서야 해서 별개 함수 컴포넌트다.
    expect((code.match(/const \{ fontScale \} = useWindowDimensions\(\);/g) ?? []).length).toBe(3);
  });

  for (const slot of PLAN_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 두 컴포넌트에 다 있다`, () => {
      const calc = `lineHeight: scaledLineHeight(MY_LICENSE_PLAN_NOTE_LINE_HEIGHTS.${slot}, fontScale)`;
      // ★표 조각이 빠지면 서버가 준 단서 둘만 붙은 채 남는다★ 그래서 둘을 다 센다.
      expect(src(SCREEN).split(calc).length - 1).toBe(2);
    });
  }

  for (const slot of EXPIRY_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(MY_LICENSE_EXPIRY_NOTE_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of [...PLAN_SLOTS, ...EXPIRY_SLOTS]) {
    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ `tierTable`·`tierRow`·`tierCell` 처럼 접두가 같은
      //   이름이 여럿 있다. 여기 세는 것은 JSX 사용 자리(`styles.` 접두)뿐이다.
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      expect(uses).toBeGreaterThan(0);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    });
  }

  it('★`tierMuted` 가 서는 자리는 다섯이다 — 하나라도 빠지면 그 갈래만 붙는다★', () => {
    const code = src(SCREEN);
    // 본체 셋(불러오는 중 · 실패 사유 · 서버가 안 준 회) + 표 조각 둘(한도 단서 · 결제 방식).
    expect((code.match(/styles\.tierMuted(?![A-Za-z0-9_])/g) ?? []).length).toBe(5);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const slot of [...PLAN_SLOTS, ...EXPIRY_SLOTS]) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('★이 화면 StyleSheet 에 남은 맨 `lineHeight` 가 0건이다★ — ⓓⓔ 로 마지막 둘이 들어왔다', () => {
    const code = src(SCREEN);
    // 종전에는 `assetMockNote`(fs 12 / lh 19) · `upgradeHint`(fs 11 / lh 18) 둘이 남아
    // 있었다. 이 목록이 다시 늘면(누가 새 맨 값을 적으면) 여기서 먼저 걸린다.
    const left = (code.match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? []).map(
      (m) => m.trim().split(':')[0],
    );
    expect(left).toEqual([]);
    // ★다섯 자리 다 StyleSheet 에는 값이 없다★ 두 곳에 적으면 갈린다.
    expect(code).toContain('warnText: { color: Colors.textPrimary, fontSize: FontSize.sm, flex: 1 }');
    expect(code).toContain('upgradeHint: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 6 }');
  });
});

describe('★폭 328·318 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('바깥 `container` 는 padding 이 없어 360 이 그대로 내려온다', () => {
    const decl = src(SCREEN).match(/\n {2}container: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
    expect(decl![0]).not.toContain('borderWidth');
  });

  it('ScrollView 의 `padding: Spacing.lg`(12) 가 336 을 만든다 — 360 − 24', () => {
    expect(src(SCREEN)).toContain(
      'contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 80 }}',
    );
  });

  it('ⓐ `tierMuted` 의 `paddingHorizontal: Spacing.xs`(4) 가 328 을 만든다 — 테두리가 없다', () => {
    const decl = src(SCREEN).match(/\n {2}tierMuted: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: Spacing.xs');
    expect(decl![0]).not.toContain('borderWidth');
  });

  it('★ⓑ `note` 는 328 이 아니라 318 이다 — `padding` 8 «과» `borderWidth` 1 이 둘 다 깎는다★', () => {
    const decl = src(SCREEN).match(/\n {2}note: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: Spacing.md');
    expect(decl![0]).toContain('borderWidth: 1');
  });

  it('★두 벌을 합치지 않았다 — 수가 같아도 셈이 다르다★', () => {
    // 같은 값(16)이지만 `note` 의 `padding`·`borderWidth` 가 바뀌면 318 쪽만 움직인다.
    // 합치면 그 순간 한쪽 폭 실측이 거짓이 된다.
    expect(Object.keys(MY_LICENSE_PLAN_NOTE_LINE_HEIGHTS)).toEqual(['tierMuted']);
    expect(Object.keys(MY_LICENSE_EXPIRY_NOTE_LINE_HEIGHTS)).toEqual(['note']);
  });

  it('`Spacing.lg` 가 12 · `Spacing.xs` 가 4 · `Spacing.md` 가 8 이다 — 바뀌면 328·318 이 거짓이 된다', () => {
    const colors = src(['constants', 'colors.ts'].join('/'));
    expect(colors).toMatch(/lg:\s+12,/);
    expect(colors).toMatch(/xs:\s+4,/);
    expect(colors).toMatch(/md:\s+8,/);
  });

  it('`FontSize.xs` 가 11 이다 — 두 자리가 이 값을 쓴다', () => {
    expect(src(['constants', 'colors.ts'].join('/'))).toMatch(/xs:\s+11,/);
    const code = src(SCREEN);
    for (const slot of [...PLAN_SLOTS, ...EXPIRY_SLOTS]) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl![0]).toContain('fontSize: FontSize.xs');
    }
  });
});

/**
 * ★ⓒ 「모의투자만 가능합니다」 경고 상자 — 폭 284px · fs 12 / lh 18(밑수 1.5)★
 *
 * 이 상자는 «지금 낸 돈으로는 **실계좌 주문이 한 건도 안 나간다** · 무엇을 더 사야
 * 한다» 를 말하는 유일한 자리다(`lic.limits.mock_only` 갈래에서만 선다). 둘째 줄이
 * 사야 할 등급의 **이름과 값**을 적으며, 서버가 안 알려 준 회에는 이름을 지어내지
 * 않고 «어디에 문의하라» 로 바뀐다(§178) — 그 갈래가 이 상자에서 가장 긴 줄이다.
 */
describe('★ⓒ 경고 상자는 ⓐⓑ 와 띠가 다르다 — 합치면 한쪽 실측이 거짓이 된다★', () => {
  it('밑수가 1.5 다 — ⓐⓑ 의 1.4545 와 다르다', () => {
    expect(MY_LICENSE_LIVE_WARN_LINE_HEIGHTS.warnText / WARN_FONT_SIZE).toBeCloseTo(1.5, 4);
    expect(BASE.tierMuted / FONT_SIZE).not.toBeCloseTo(1.5, 4);
  });

  it('세 벌을 합치지 않았다 — 조상이 바뀌면 284 만 움직이는 자리가 있다', () => {
    expect(Object.keys(MY_LICENSE_LIVE_WARN_LINE_HEIGHTS)).toEqual(['warnText']);
    // 값(18)이 ⓐⓑ(16)와 달라 우연히 겹치지도 않는다.
    expect(MY_LICENSE_LIVE_WARN_LINE_HEIGHTS.warnText).not.toBe(BASE.tierMuted);
  });
});

describe('ⓒ 두 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('둘째 줄은 서버가 등급을 안 알려 준 회에 88자가 되어 100% 에서 이미 세 줄이다', () => {
    // ★글귀를 베끼지 않는다★ 화면이 그리는 그 함수에서 직접 받아 길이를 잰다.
    const unknown = liveUpgradeHint(null);
    expect(unknown.kind).toBe('unknown');
    expect(unknown.text).toBe(LIVE_UPGRADE_UNKNOWN_TEXT);
    expect(unknown.text.length).toBe(88);
    // ★이름을 지어내지 않는다(§178)★ 대신 갈 곳을 적는다 — 그래서 줄이 길다.
    expect(unknown.text).toContain('고객 지원');
    expect(WRAP_284.hintUnknown[100]).toBe(3);
    expect(WRAP_284.hintUnknown[115]).toBe(4);
    expect(WRAP_284.hintUnknown[145]).toBe(4);
  });

  it('실계좌가 되는 등급이 하나도 없는 회도 115% 부터 세 줄이다', () => {
    const none = liveUpgradeHint({ columns: [], rows: [{ key: 'live', label: '', cells: [] }] } as never);
    expect(none.kind).toBe('none');
    expect(none.text).toBe(LIVE_UPGRADE_NONE_TEXT);
    expect(none.text.length).toBe(58);
    expect(WRAP_284.hintNone[100]).toBe(2);
    expect(WRAP_284.hintNone[115]).toBe(3);
  });

  it('★`grades` 갈래는 줄 수를 안 적는다(§178)★ 서버가 준 이름·값이라 정본이 없다', () => {
    // 등급이 늘수록 길어질 뿐이라 이 고침이 모자라지지는 않는다.
    expect(Object.keys(WRAP_284)).not.toContain('hintGrades');
  });

  it('한 줄뿐인 첫 줄은 고칠 결함이 0건이다 — 그래도 같은 줄 높이를 쓴다', () => {
    // 같은 스타일이라 갈라 놓으면 한 상자 안에 두 줄 높이가 섞인다.
    for (const n of Object.values(WRAP_284.mockOnlyHead)) expect(n).toBe(1);
    expect(WRAP_284.hintLoading[130]).toBe(1);
    expect(WRAP_284.hintLoading[145]).toBe(2);
  });
});

describe('ⓒ — 고치기 전에는 130% 부터 한글 줄상자를 밑돌았다', () => {
  const base = MY_LICENSE_LIVE_WARN_LINE_HEIGHTS.warnText;

  it('115% 는 1.3043 — 줄상자를 아슬하게 지킨다(「밑돈다」고 적지 않는다 · §178)', () => {
    const raw = base / (WARN_FONT_SIZE * SCALE_115);
    expect(raw).toBeCloseTo(1.3043, 3);
    expect(raw).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('130% 는 1.1538 · 145% 는 1.0345 — 여기서 확실히 밑돈다', () => {
    expect(base / (WARN_FONT_SIZE * 1.3)).toBeCloseTo(1.1538, 3);
    const at145 = base / (WARN_FONT_SIZE * SCALE_145);
    expect(at145).toBeCloseTo(1.0345, 3);
    expect(at145).toBeLessThan(KO_MIN_RATIO);
    // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
    expect(at145).toBeGreaterThan(1);
  });

  for (const scale of SCALES) {
    it(`고친 뒤 ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
      expect(scaledLineHeight(base, scale) / (WARN_FONT_SIZE * scale)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다 — 100% 화면은 0픽셀이다', () => {
    expect(scaledLineHeight(base, 1)).toBe(base);
    expect(scaledLineHeight(base, 0.85)).toBe(base);
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(base, undefined)).toBe(base);
    expect(scaledLineHeight(base, NaN)).toBe(base);
  });
});

describe('ⓒ 배선 — 빠지면 경고 상자만 그대로 붙는다', () => {
  it('화면이 셋째 벌을 들여온다', () => {
    expect(src(SCREEN)).toContain('MY_LICENSE_LIVE_WARN_LINE_HEIGHTS');
  });

  for (const slot of WARN_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(MY_LICENSE_LIVE_WARN_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 이 쓰이는 세 자리에 다 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(SCREEN);
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      // ★세 자리다★ 「모의투자만 가능합니다」 줄 · 그 아래 둘째 줄 **두 갈래**
      //   (등급을 아는 회는 살 것의 이름 / ★권한표에 없는 등급인 회는 그 사유★ —
      //   2026-10-01 `ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ²` ㈒). 둘째 줄 두 갈래는 **같은 글씨·같은 폭**이라
      //   줄 높이도 같은 벌을 쓴다.
      expect(uses).toBe(3);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    });
  }

  it('★두 `Text` 에 `numberOfLines` 가 0건이다 — 잘리지 않고 늘어난다★', () => {
    const code = src(SCREEN);
    const box = code.slice(code.indexOf('styles.warnBox'), code.indexOf('업그레이드 CTA'));
    expect(box).toContain('styles.warnText');
    expect(box).not.toContain('numberOfLines');
  });
});

describe('★폭 284 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('`warnBox` 는 `padding: Spacing.lg`(12) «와» `borderWidth: 1` 이 둘 다 깎아 310 이 된다', () => {
    const decl = src(SCREEN).match(/\n {2}warnBox: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: Spacing.lg');
    expect(decl![0]).toContain('borderWidth: 1');
    // ★형제가 폭을 깎는다★ 가로 줄 + 사이 간격 8.
    expect(decl![0]).toContain("flexDirection: 'row'");
    expect(decl![0]).toContain('gap: 8');
  });

  it('첫 칸 아이콘이 18 이다 — 310 − 18 − 8 = 284', () => {
    expect(src(SCREEN)).toContain('<Ionicons name="warning-outline" size={18}');
  });

  it('`FontSize.sm` 이 12 다 — 이 자리가 이 값을 쓴다(ⓐⓑ 의 11 이 아니다)', () => {
    expect(src(['constants', 'colors.ts'].join('/'))).toMatch(/sm:\s+12,/);
    const decl = src(SCREEN).match(/\n {2}warnText: \{[^}]*\}/);
    expect(decl![0]).toContain('fontSize: FontSize.sm');
    expect(decl![0]).not.toContain('lineHeight');
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * ⓓ 「모의」 자산군 뜻풀이 한 줄 — 폭 336px · fs 12 / lh 19(밑수 1.5833)
 * ⓔ 「그래서 어디서 어떻게 사나」 세 줄 — 폭 336px · fs 11 / lh 18(밑수 1.6364)
 *
 * ★★이 두 벌이 «자 두 개»를 처음부터 같이 적는 첫 자리다★★
 * 앞 조각 `ᵈʳᵛ-ᵐᵏᵈᵗˡʰ` 가 비(1.3)와 실측 자연 줄상자가 **다른 답**을 낸다는 것을
 * 처음 확인했고, 다음 회차에 「자를 두 개 다 적어라」를 시켰다. 여기가 그것이다 —
 * 두 자가 **둘 다 한 배율 어긋난다**(비 130% · 실측 115%). 어느 쪽이 맞는지는
 * 실기기가 답한다(§178) — 그래서 두 수를 **일부러 나란히** 박아 둔다.
 * ──────────────────────────────────────────────────────────────────────────── */

/** ⓓ 의 글자 크기 — `FontSize.sm` = 12. ⓒ 와 같은 12 인데 **lh 가 19 라 밑수가 다르다**. */
const ASSET_NOTE_FONT_SIZE = 12;
/** ⓔ 의 글자 크기 — `FontSize.xs` = 11. ⓐⓑ 와 같은 11 인데 **lh 가 18 이라 밑수가 다르다**. */
const GUIDE_FONT_SIZE = 11;

const ASSET_NOTE_SLOTS = ['assetMockNote'] as const;
const GUIDE_SLOTS = ['upgradeHint'] as const;
const WIRE_DE: Record<string, string> = {
  assetMockNote: 'assetNoteLH',
  upgradeHint: 'hintLH',
};

/**
 * ★실측 자연 줄상자★ `_measure_mylicgd.cjs`(Electron · Noto Sans KR · 폭 336px).
 * 비(1.3)가 아니라 **실제로 재어 나온 한 줄의 높이**다. 두 자가 갈리면 갈린다고 적는다.
 * ★이 수는 Windows 글꼴을 Chromium 이 그린 값이다 — 안드로이드 실기기 값이 아니다(§178).★
 */
const NAT_LINE_BOX = {
  /** fs 11(ⓔ) :: 16 · 19 · 21 · 24 — lh 18 고정이라 **115% 에서 이미** 모자란다. */
  11: { 100: 16, 115: 19, 130: 21, 145: 24 },
  /** fs 12(ⓓ) :: 17 · 20 · 22 · 25 — lh 19 고정이라 **115% 에서 이미** 모자란다. */
  12: { 100: 17, 115: 20, 130: 22, 145: 25 },
} as const;

/** ★폭 336px 실측★ `.ai-team/measure-wrap-lines.py 336 12 …` — ⓓ 는 갈래가 하나다. */
const WRAP_336_SM = {
  /** 63자 `mockOnlyAssetsNote` — ★네 배율 다 여러 줄★(한 줄인 갈래가 0건이다). */
  mockNote: { 100: 2, 115: 2, 130: 3, 145: 3 },
} as const;

/** ★폭 336px 실측★ `.ai-team/measure-wrap-lines.py 336 11 …` — ⓔ 는 갈래가 셋이다. */
const WRAP_336_XS = {
  /** 24자 `PURCHASE_HEADLINE` — 네 배율 다 한 줄(결함 0건인 갈래). */
  headline: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 60자 `lines[0]` — ★이 칸에서 가장 긴 줄★ 145% 에서 세 줄이 된다. */
  line: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 18자 `phoneText`(2026-10-18 대표번호 010-4694-5203으로 교체 — 네 배율 다 한 줄, 결함 0건인 갈래). */
  phone: { 100: 1, 115: 1, 130: 1, 145: 1 },
} as const;

describe('ⓓⓔ 두 자리는 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('ⓓ 「모의」 뜻풀이는 63자 한 문장이라 ★네 배율 다 여러 줄★ — 한 줄인 갈래가 0건이다', () => {
    // ★글귀를 베끼지 않는다★ 화면이 그리는 그 함수에서 직접 받아 길이를 잰다.
    const note = mockOnlyAssetsNote(
      { asset_classes: ['stock'], asset_classes_mock: ['stock', 'futures'] },
      ['stock', 'futures'],
    );
    expect(note.length).toBe(63);
    // ★이 줄이 가르는 것 — 「모의」와 「🔒」가 어떻게 다른가★ 그 말이 둘 다 들어 있다.
    expect(note).toContain('지금 바로');
    expect(note).toContain('실계좌 매매는 등급을 올리셔야');
    expect(WRAP_336_SM.mockNote[100]).toBe(2);
    expect(WRAP_336_SM.mockNote[130]).toBe(3);
    for (const n of Object.values(WRAP_336_SM.mockNote)) expect(n).toBeGreaterThan(1);
  });

  it('ⓓ 「모의」가 한 칸도 없는 회에는 줄 자체가 안 선다 — 빈 문자열이다(§178)', () => {
    const none = mockOnlyAssetsNote(
      { asset_classes: ['stock'], asset_classes_mock: ['stock'] },
      ['stock'],
    );
    expect(none).toBe('');
    // 화면이 빈 문자열이면 안 그린다 — 그 조건이 소스에 그대로 있다.
    expect(src(SCREEN)).toContain('!!mockOnlyAssetsNote(lic.limits, LICENSE_ASSET_CLASSES)');
  });

  it('ⓔ 「어떻게 사나」 안내는 ★60자짜리 한 줄이 갈 곳 두 군데를 적는 유일한 줄★이다', () => {
    const guide = licensePurchaseGuide();
    expect(guide.headline).toBe(PURCHASE_HEADLINE);
    expect(guide.headline.length).toBe(24);
    // 이 화면은 서버 note 를 안 넘긴다 — 그래서 `lines` 가 정확히 하나다.
    expect(guide.lines.length).toBe(1);
    expect(guide.lines[0].length).toBe(60);
    // ★갈 곳이 둘이다★ 홈페이지 상담 «과» 폰 안의 게시판 — 브라우저를 못 여는 회의 길.
    expect(guide.lines[0]).toContain('1:1 상담');
    expect(guide.lines[0]).toContain('고객 지원');
    expect(guide.phoneText.length).toBe(18);
    expect(WRAP_336_XS.line[100]).toBe(2);
    expect(WRAP_336_XS.line[145]).toBe(3);
  });

  it('ⓔ 한 줄뿐인 두 갈래는 고칠 결함이 0건이다 — 그래도 같은 줄 높이를 쓴다', () => {
    // 같은 스타일이라 갈라 놓으면 한 칸 안에 두 줄 높이가 섞인다(§178).
    for (const n of Object.values(WRAP_336_XS.headline)) expect(n).toBe(1);
    for (const n of Object.values(WRAP_336_XS.phone)) expect(n).toBe(1);
  });

  it('ⓔ 서버 note 를 넘기는 회에는 줄이 하나 더 는다 — 이 화면은 안 넘긴다(§178)', () => {
    expect(licensePurchaseGuide('계좌이체 후 수동 연장입니다.').lines.length).toBe(2);
    // 같은 말이 위쪽 `tierMuted` 에 이미 그려지므로 인자 없이 부른다.
    expect(src(SCREEN)).toContain('const guide = licensePurchaseGuide();');
  });
});

describe('★ⓓⓔ — 자 두 개가 서로 다른 답을 낸다(갈린다고 적는다 · §178)★', () => {
  it('ⓓ 비(1.3) 잣대로는 130% 부터다 — 115% 는 1.3768 로 아직 위다', () => {
    const base = MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS.assetMockNote;
    expect(base / ASSET_NOTE_FONT_SIZE).toBeCloseTo(1.5833, 4);
    const at115 = base / (ASSET_NOTE_FONT_SIZE * SCALE_115);
    expect(at115).toBeCloseTo(1.3768, 3);
    expect(at115).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(base / (ASSET_NOTE_FONT_SIZE * 1.3)).toBeCloseTo(1.2179, 3);
    expect(base / (ASSET_NOTE_FONT_SIZE * SCALE_145)).toBeCloseTo(1.092, 3);
  });

  it('★ⓓ 실측 자연 줄상자로는 115% 부터다 — 한 배율 이르다(19 < 20)★', () => {
    const base = MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS.assetMockNote;
    expect(base).toBeGreaterThanOrEqual(NAT_LINE_BOX[12][100]); // 100% 는 17 — 멀쩡하다
    expect(base).toBeLessThan(NAT_LINE_BOX[12][115]); // ★115% 에서 이미 모자란다★
    expect(base).toBeLessThan(NAT_LINE_BOX[12][130]);
  });

  it('ⓔ 비(1.3) 잣대로는 130% 부터다 — 115% 는 1.4229 로 아직 위다', () => {
    const base = MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS.upgradeHint;
    expect(base / GUIDE_FONT_SIZE).toBeCloseTo(1.6364, 4);
    const at115 = base / (GUIDE_FONT_SIZE * SCALE_115);
    expect(at115).toBeCloseTo(1.4229, 3);
    expect(at115).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(base / (GUIDE_FONT_SIZE * 1.3)).toBeCloseTo(1.2587, 3);
    expect(base / (GUIDE_FONT_SIZE * SCALE_145)).toBeCloseTo(1.1285, 3);
  });

  it('★ⓔ 실측 자연 줄상자로는 115% 부터다 — 앞 회차의 「밑수 1.6 위면 130% 까지 버틴다」가 여기서 깨진다★', () => {
    const base = MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS.upgradeHint;
    // 밑수 1.6364 는 이 시리즈에서 가장 높은 축인데도 실측 자는 115% 를 짚는다.
    expect(base / GUIDE_FONT_SIZE).toBeGreaterThan(1.6);
    expect(base).toBeGreaterThanOrEqual(NAT_LINE_BOX[11][100]); // 100% 는 16
    expect(base).toBeLessThan(NAT_LINE_BOX[11][115]); // ★115% 에서 이미 모자란다★
  });

  it('★왜 갈리는지 — 실측 자연 줄상자의 비가 1.3 이 아니라 1.41~1.51 이다★', () => {
    // 여태 써 온 1.3 이 자연 줄상자보다 **낮다** — 그래서 비 잣대가 늘 한 칸 늦다.
    // ★그래도 「1.3 이 틀렸다」고 단정하지 않는다★ 안드로이드 실기기 값이 아니다(§178).
    for (const [fs, box] of [[11, NAT_LINE_BOX[11]], [12, NAT_LINE_BOX[12]]] as const) {
      for (const [scale, nat] of Object.entries(box)) {
        const ratio = nat / (fs * (Number(scale) / 100));
        expect(ratio).toBeGreaterThan(1.4);
        expect(ratio).toBeLessThan(1.52);
      }
    }
  });

  it('★고친 뒤에는 네 배율 다 «두 자 모두» 를 지킨다★ — 어느 쪽이 맞아도 모자라지 않는다', () => {
    const cases = [
      [MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS.assetMockNote, ASSET_NOTE_FONT_SIZE, NAT_LINE_BOX[12]],
      [MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS.upgradeHint, GUIDE_FONT_SIZE, NAT_LINE_BOX[11]],
    ] as const;
    for (const [base, fs, box] of cases) {
      for (const scale of SCALES) {
        const shipped = scaledLineHeight(base, scale);
        // ⒜ 비 잣대
        expect(shipped / (fs * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
        // ⒝ 실측 잣대
        // ★`1.15 * 100` 은 114.999… 다★ 반올림하지 않으면 칸을 못 찾아 undefined 가 된다.
        const nat = box[Math.round(scale * 100) as 115 | 130 | 145];
        expect(typeof nat).toBe('number');
        expect(shipped).toBeGreaterThanOrEqual(nat);
      }
      // 100% 화면은 한 픽셀도 안 움직인다.
      expect(scaledLineHeight(base, 1)).toBe(base);
      expect(scaledLineHeight(base, 0.85)).toBe(base);
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    }
  });

  it('다섯 벌을 합치지 않았다 — 값이 겹쳐도 셈·띠가 다르다', () => {
    expect(Object.keys(MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS)).toEqual(['assetMockNote']);
    expect(Object.keys(MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS)).toEqual(['upgradeHint']);
    // ⓒ 와 ⓔ 는 값이 둘 다 18 이지만 글자 크기가 12 vs 11 이라 **밑수가 다르다**.
    expect(MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS.upgradeHint).toBe(
      MY_LICENSE_LIVE_WARN_LINE_HEIGHTS.warnText,
    );
    expect(MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS.upgradeHint / GUIDE_FONT_SIZE).not.toBeCloseTo(
      MY_LICENSE_LIVE_WARN_LINE_HEIGHTS.warnText / WARN_FONT_SIZE,
      3,
    );
    // ⓓ 는 ⓒ 와 글자 크기가 같은 12 인데 값이 19 라 띠가 갈린다.
    expect(MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS.assetMockNote).not.toBe(
      MY_LICENSE_LIVE_WARN_LINE_HEIGHTS.warnText,
    );
  });
});

describe('ⓓⓔ 배선 — 빠지면 그 자리만 그대로 붙는다', () => {
  it('화면이 넷째·다섯째 벌을 다 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS');
    expect(code).toContain('MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS');
  });

  for (const slot of ASSET_NOTE_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of GUIDE_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of [...ASSET_NOTE_SLOTS, ...GUIDE_SLOTS]) {
    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(SCREEN);
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      expect(uses).toBeGreaterThan(0);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE_DE[slot]);
    });
  }

  it('★`upgradeHint` 가 서는 자리는 셋이다 — 하나라도 빠지면 그 줄만 붙는다★', () => {
    const code = src(SCREEN);
    // headline · lines.map · phoneText.
    expect((code.match(/styles\.upgradeHint(?![A-Za-z0-9_])/g) ?? []).length).toBe(3);
  });

  it('★`assetMockNote` 가 서는 자리는 하나다★', () => {
    expect((src(SCREEN).match(/styles\.assetMockNote(?![A-Za-z0-9_])/g) ?? []).length).toBe(1);
  });

  it('★안내 세 줄에 `numberOfLines` 가 0건이다 — 잘리지 않고 늘어난다★', () => {
    const code = src(SCREEN);
    const box = code.slice(code.indexOf('function PurchaseGuideBox'), code.indexOf('export default'));
    expect(box).toContain('styles.upgradeHint');
    expect(box).not.toContain('numberOfLines');
  });
});

describe('★ⓓⓔ 폭 336 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('ⓓ `assetMockNote` 자신에 가로 padding·테두리가 0건이다 — ScrollView 안쪽 336 이 그대로다', () => {
    const decl = src(SCREEN).match(/\n {2}assetMockNote: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
    expect(decl![0]).not.toContain('borderWidth');
    expect(decl![0]).toContain('fontSize: FontSize.sm');
    expect(decl![0]).not.toContain('lineHeight');
  });

  it('ⓔ `upgradeBox` 는 `marginTop` 만 있어 폭을 안 깎는다 — 본화면 쪽 336', () => {
    const decl = src(SCREEN).match(/\n {2}upgradeBox: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
    expect(decl![0]).not.toContain('borderWidth');
  });

  it('★ⓔ 는 셈이 둘인데 수가 336 으로 같다 — 우연이라 두 조상을 따로 박는다★', () => {
    const code = src(SCREEN);
    // ⅰ) 본화면 :: ScrollView 의 padding 12×2.
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 80 }}');
    // ⅱ) 빈상태 :: centered(padding 0) → failGuide 의 paddingHorizontal 12×2.
    const centered = code.match(/\n {2}centered: \{[^}]*\}/);
    expect(centered![0]).not.toContain('padding');
    const failGuide = code.match(/\n {2}failGuide: \{[^}]*\}/);
    expect(failGuide).not.toBeNull();
    expect(failGuide![0]).toContain('paddingHorizontal: Spacing.lg');
    expect(failGuide![0]).toContain("alignSelf: 'stretch'");
    // ★그 빈상태가 바로 «서버가 아픈 회»다★ 결제 창구가 가장 필요한 회에 이 줄이 선다.
    expect((code.match(/<PurchaseGuideBox \/>/g) ?? []).length).toBe(2);
  });

  it('`FontSize.sm` 12 · `FontSize.xs` 11 · `Spacing.lg` 12 — 바뀌면 336 과 두 밑수가 거짓이 된다', () => {
    const colors = src(['constants', 'colors.ts'].join('/'));
    expect(colors).toMatch(/sm:\s+12,/);
    expect(colors).toMatch(/xs:\s+11,/);
    expect(colors).toMatch(/lg:\s+12,/);
    const decl = src(SCREEN).match(/\n {2}upgradeHint: \{[^}]*\}/);
    expect(decl![0]).toContain('fontSize: FontSize.xs');
    expect(decl![0]).not.toContain('lineHeight');
  });
});
