import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { MY_AUDIT_LINE_HEIGHTS } from './myAuditLineHeights';
import { auditSummaryState, auditStaleDecision, AUDIT_STALE_TAIL } from './auditSummaryState';
import { FontSize, Spacing } from '../../constants/colors';

/**
 * ★「📋 실주문 감사 로그」의 **세** 문장이 큰글씨에서 붙어 있었다★
 *
 * 이 파일이 재는 것은 여덟이다 ::
 *   ⑴ 세 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가**(한 줄짜리면 비가
 *      낮아도 고칠 결함이 0개다 — `measure-wrap-lines.py` 머리주석 「한계」).
 *   ⑵ ★밑수가 **두 띠**다★ — `summaryNote`·`disclaimerText` 는 1.4545(115% 부터),
 *      `intro` 는 1.5(**130% 부터**). 한 수를 세 칸에 베끼면 거짓이 된다.
 *   ⑶ ★★«줄이 느는 배율»과 «밑수가 깨지는 배율»이 **칸마다 따로**다★★
 *      `intro` :: 줄은 **145%** 에 늘고(3→4) 밑수는 **130%** 부터 깨진다.
 *      `summaryNote` ⓐ :: 줄도 밑수도 **115%** 다.
 *      `disclaimerText` :: 줄은 **안 늘고**(네 배율 다 3) 밑수만 115% 부터 깨진다.
 *   ⑷ 고친 뒤 세 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑸ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑹ ★폭이 **칸마다 다르다**★ — `intro` 336 · `summaryNote` 336(**셈이 다르다**) ·
 *      `disclaimerText` 312. 토큰에서 다시 세어 못 박는다.
 *   ⑺ ★게이트★ `intro`·`disclaimerText` 는 **0건**, `summaryNote` 의 ⓐⓑ 는 **같은
 *      회에 같이 못 뜬다**. 실기기로 잴 때 한 회에 셋을 다 볼 수 없다.
 *   ⑻ ★컴플라이언스 정본이다★ 글귀를 한 글자도 안 바꿨음을 박는다(CLAUDE.md 절대 원칙).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'my-audit.tsx'].join('/');
const LIB_MODULE = 'myAuditLineHeights';

const WIRE: Record<string, string> = {
  intro: 'introLH',
  summaryNote: 'summaryNoteLH',
  disclaimerText: 'disclaimerLH',
};
/** 그 칸이 쓰는 글자 크기 토큰 — 값을 베끼지 않고 토큰에서 읽는다. */
const FONT: Record<string, number> = {
  intro: FontSize.sm,
  summaryNote: FontSize.xs,
  disclaimerText: FontSize.xs,
};
const SLOTS = ['intro', 'summaryNote', 'disclaimerText'] as const;
const BASE = MY_AUDIT_LINE_HEIGHTS as Record<string, number>;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('폭은 토큰에서 다시 센다 — 수만 같고 셈이 다른 칸이 있다', () => {
  /** 폰 기준 폭. 루트 `ScrollView` 는 padding 0건이다. */
  const SCREEN_W = 360;

  it('`intro` 는 네 변 padding 이라 336 이다', () => {
    expect(SCREEN_W - Spacing.lg * 2).toBe(336);
  });

  it('`summaryNote` 도 336 이지만 **셈이 다르다** — paddingHorizontal 뿐이다', () => {
    const code = src(SCREEN);
    expect(code).toMatch(/\n {2}summaryNote: \{[\s\S]*?paddingHorizontal: Spacing\.lg,/);
    // 세로만 미는 margin 이라 가로를 한 픽셀도 안 가져간다.
    expect(code).toMatch(/\n {2}summaryNote: \{[\s\S]*?marginTop: Spacing\.sm,/);
    // 담는 줄(`summaryNoteRow`)은 `gap` 뿐 — padding 0건이라 폭이 안 줄어든다.
    expect(code).toContain('summaryNoteRow: { gap: Spacing.sm },');
    expect(SCREEN_W - Spacing.lg * 2).toBe(336);
  });

  it('`disclaimerText` 는 margin + padding 이라 312 로 **더 좁다**', () => {
    const code = src(SCREEN);
    expect(code).toMatch(/\n {2}disclaimer: \{[\s\S]*?marginHorizontal: Spacing\.lg,/);
    expect(code).toMatch(/\n {2}disclaimer: \{[\s\S]*?padding: 12,/);
    expect(SCREEN_W - Spacing.lg * 2 - 12 * 2).toBe(312);
  });

  it('세 상자 다 테두리가 0건이다 — 가로를 한 픽셀도 안 가져간다', () => {
    const code = src(SCREEN);
    for (const decl of ['intro', 'summaryNote', 'disclaimer']) {
      const m = code.match(
        new RegExp(String.raw`\n {2}${decl}: \{[^{}]*\}`),
      );
      expect(m, `${decl} 선언을 못 찾았다`).not.toBeNull();
      expect(m![0]).not.toContain('borderWidth');
      expect(m![0]).not.toContain('borderTopWidth');
      expect(m![0]).not.toContain('borderLeftWidth');
    }
  });
});

describe('세 자리는 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  // 줄 수는 `.ai-team/measure-wrap-lines.py <폭> <fs> "<문장>"` 실측이다(추측 0건).
  // 문장은 **함수를 실제로 불러**·**소스에서 읽어** 나온 것이다 — 베껴 두면
  // 원본이 바뀔 때 이 시험이 거짓말을 하게 된다(§178).

  it('⑴ `intro` 는 100% 에 **이미 세 줄**이고 145% 에 네 줄이다(336 / 12)', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      '모든 ScheduledStrategy 실주문 결과 (성공 / 실패 / 오류) 가 변경 불가능 (append-only) 로 영구 보관됩니다.',
    );
    expect(code).toContain('자본시장법 §6 compliance 증빙용.');
    // 100% 718.0px · 115% 840.0 · 130% 954.0 · 145% 1053.0 — 3·3·3·**4**줄.
    expect(FONT.intro).toBe(12);
  });

  it('⑵ⓐ 조회 실패 사유 줄은 115% 부터 두 줄이다(336 / 11)', () => {
    const s = auditSummaryState({ loadError: true, items: [], limit: 200 });
    expect(s.kind).toBe('unknown');
    const reason = s.kind === 'unknown' ? s.reason : '';
    expect(reason).toContain('0 건이라는 뜻이 아닙니다');
    // 「⚠️ 」가 앞에 붙어 41자 :: 100% 313.0px **1줄** · 115% 380.0 **2** ·
    //   130% 408.0 **2** · 145% 476.0 **2** (word·char 네 배율 전부 같다).
    expect(`⚠️ ${reason}`.length).toBe(41);
  });

  it('⑵ⓒ 상한 알림 두 갈래는 **100% 에 이미 두 줄**이다', () => {
    const items = Array.from({ length: 200 }, () => ({ action: 'BUY', result: 'SUCCESS' }));
    const s = auditSummaryState({ loadError: false, items, limit: 200 });
    expect(s.kind).toBe('counts');
    const note = s.kind === 'counts' ? s.note : null;
    expect(note).not.toBeNull();
    // 48자 / 50자 :: 네 배율 전부 **2줄** — 115% 부터 곧장 붙는다.
    expect(note!.length).toBeGreaterThan(40);
    expect(note!).toContain('그보다 더 있을 수 있');
  });

  it('⑵ⓑ 앞 목록을 남긴 회의 줄은 **ⓐ 보다 짧을 수 없다**(§178 — 길이를 아는 척 안 한다)', () => {
    const d = auditStaleDecision({
      failText: '',
      loadedQuery: '7|',
      currentQuery: '7|',
      loadedCount: 3,
    });
    expect(d.keep).toBe(true);
    // 사유를 못 읽은 회에도 꼬리는 붙는다 — 서버 사유가 붙으면 더 길어진다.
    expect(d.note).toBe(AUDIT_STALE_TAIL);
  });

  it('⑶ `disclaimerText` 는 100% 에 이미 두~세 줄이다 — **145% 에서 줄이 안 는다**(312 / 11)', () => {
    const code = src(SCREEN);
    expect(code).toContain('⚠️ 본 감사 로그는 변경 / 삭제 불가능하며 영구 보관됩니다.');
    expect(code).toContain('자본시장법 §6 사용자 사전 동의 시스템 트레이딩 증빙 자료로 사용됩니다.');
    // 77자 :: 100% 597.0px word **3** / char **2** · 115% 725.0 **3** ·
    //   130% 781.0 **3** · 145% 908.0 **3** — 줄은 안 늘지만 밑수가 115% 부터 깨진다.
    expect(FONT.disclaimerText).toBe(11);
  });
});

describe('밑수가 두 띠다 — 한 수를 세 칸에 베끼면 거짓이 된다', () => {
  it('`summaryNote`·`disclaimerText` 는 1.4545 라 **115% 에서 이미** 줄상자를 밑돈다', () => {
    for (const slot of ['summaryNote', 'disclaimerText'] as const) {
      const ratio = BASE[slot] / FONT[slot];
      expect(ratio).toBeCloseTo(1.4545, 4);
      expect(BASE[slot] / (FONT[slot] * SCALE_115)).toBeLessThan(KO_MIN_RATIO);
      expect(BASE[slot] / (FONT[slot] * SCALE_145)).toBeGreaterThan(1); // 잘리지는 않는다
    }
  });

  it('`intro` 는 1.5 라 **115% 에서는 안 깨지고 130% 부터** 깨진다', () => {
    const ratio = BASE.intro / FONT.intro;
    expect(ratio).toBeCloseTo(1.5, 6);
    // ★여기가 위 두 칸과 갈리는 자리다★
    expect(BASE.intro / (FONT.intro * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
    expect(BASE.intro / (FONT.intro * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(BASE.intro / (FONT.intro * SCALE_145)).toBeGreaterThan(1);
  });

  it('두 띠의 값이 실제로 다르다 — 한 이름으로 묶지 않은 근거다', () => {
    expect(BASE.intro).toBe(18);
    expect(BASE.summaryNote).toBe(16);
    expect(BASE.disclaimerText).toBe(16);
    expect(BASE.intro).not.toBe(BASE.summaryNote);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    for (const scale of SCALES) {
      it(`${slot} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(BASE[slot], scale) / (FONT[slot] * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      });
    }

    it(`${slot} — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다`, () => {
      expect(scaledLineHeight(BASE[slot], 1)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], 0.85)).toBe(BASE[slot]);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)`, () => {
      expect(scaledLineHeight(BASE[slot], undefined)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], NaN)).toBe(BASE[slot]);
    });
  }
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain(LIB_MODULE);
  });

  it('세 칸의 계산이 각각 한 곳에 있다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(MY_AUDIT_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    }
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).not.toContain(`style={styles.${slot}}`);
      expect(code).not.toContain(`? styles.${slot} :`);
      expect(code).not.toContain(`: styles.${slot}}`);
    }
  });

  it('`summaryNote` 는 **세 갈래 전부**에 배선이 붙어 있다', () => {
    const code = src(SCREEN);
    // ★이름 경계를 봐야 한다★ 옆에 `styles.summaryNoteRow` 가 있다.
    const uses = (code.match(/styles\.summaryNote(?![A-Za-z0-9_])/g) ?? []).length;
    expect(uses).toBe(3);
    const arrays = code.match(/\[styles\.summaryNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays.length).toBe(uses);
    for (const a of arrays) expect(a).toContain(WIRE.summaryNote);
  });

  it('`intro`·`disclaimerText` 는 한 자리씩이고 둘 다 배선을 탄다', () => {
    const code = src(SCREEN);
    for (const slot of ['intro', 'disclaimerText'] as const) {
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(1);
      expect(arrays[0]).toContain(WIRE[slot]);
    }
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 이 화면의 literal 줄 높이가 **0곳**이다', () => {
    const code = src(SCREEN);
    expect((code.match(/lineHeight: \d/g) ?? []).length).toBe(0);
  });

  it('세 자리가 그리는 값은 종전 그대로다 — 문구를 한 글자도 안 바꿨다', () => {
    const code = src(SCREEN);
    expect(code).toContain('⚠️ {staleNote}');
    expect(code).toContain('⚠️ {summary.reason}');
    expect(code).toContain('{summary.note}');
  });

  it('⑺ `summaryNote` 의 ⓐ 와 ⓑ 는 **같은 회에 같이 못 뜬다** — 화면의 게이트가 그렇다', () => {
    const code = src(SCREEN);
    expect(code).toContain('loadError: loadError && staleNote === null');
    // 그 배타를 함수로도 못 박는다 :: 앞 목록을 남긴 회는 `unknown` 이 아니다.
    const kept = auditSummaryState({
      loadError: false,
      items: [{ action: 'BUY', result: 'SUCCESS' }],
      limit: 200,
    });
    expect(kept.kind).toBe('counts');
  });

  it('⑺ `intro`·`disclaimerText` 에는 게이트가 **0건**이다 — 목록이 0건인 회에도 선다', () => {
    const code = src(SCREEN);
    expect(code).toContain('<Text style={[styles.intro, introLH]}>');
    expect(code).toContain('<Text style={[styles.disclaimerText, disclaimerLH]}>');
    // 면책 상자는 조건 없이 ScrollView 끝에 선다.
    expect(code).toMatch(/<View style=\{styles\.disclaimer\}>/);
  });

  it('⑻ 컴플라이언스 정본이 그대로다 — 「자동매매」·「수익을 보장」이 0건이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('시스템 트레이딩 증빙 자료');
    expect(code).not.toContain('자동매매');
    expect(code).not.toContain('수익을 보장');
  });
});
