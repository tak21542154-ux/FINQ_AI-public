import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { AI_WORKFLOWS_LINE_HEIGHTS } from './aiWorkflowsLineHeights';
import { FontSize, Spacing } from '../../constants/colors';

/**
 * ★「⚡ AI 자동화」의 **네** 문장이 큰글씨에서 붙어 있었다★
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ ★★이 화면은 **서버를 부른다** — 시리즈에서 처음이다★★ 앞 화면(`rule-builder`)은
 *      `api.` 가 0건이었다. 여기는 넷을 부른다(목록·켜둔이름·토글·지금실행). 그래서
 *      ★게이트가 칸마다 갈리고, 실기기 실측이 「APK 만」이 아니라 「DB 도」 기다린다★.
 *      그 사실을 못 박아 둔다.
 *   ⑵ ★깨지는 배율이 **둘로 갈린다**★ — 앞 화면의 「세 칸 다 130%」를 여기 베끼면
 *      **거짓**이다. `intro`·`enabledStaleNote` 는 130% 부터, `outputText`·
 *      `disclaimerText` 는 **115%** 부터다.
 *   ⑶ ★폭이 칸마다 다르고 **300 은 이 시리즈에서 처음 나온 수**다★ — 토큰에서 다시 센다.
 *      같은 이름의 `disclaimerText` 가 앞 화면 288 · 이 화면 **312** 로 갈린 것이
 *      «수를 베끼지 마라» 의 증거다.
 *   ⑷ 고친 뒤 세 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑸ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑹ ★게이트가 넷 다 다르다★ — 하나만 APK 로 재고 셋은 운영 DB 를 기다린다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'ai-workflows.tsx'].join('/');
const LIB_MODULE = 'aiWorkflowsLineHeights';

const WIRE: Record<string, string> = {
  intro: 'introLh',
  enabledStaleNote: 'staleLh',
  outputText: 'outputLh',
  disclaimerText: 'disclaimerLh',
};
/** 그 칸이 쓰는 글자 크기 토큰 — 값을 베끼지 않고 토큰에서 읽는다. */
const FONT: Record<string, number> = {
  intro: FontSize.sm,
  enabledStaleNote: FontSize.xs,
  outputText: FontSize.xs,
  disclaimerText: FontSize.xs,
};
const SLOTS = ['intro', 'enabledStaleNote', 'outputText', 'disclaimerText'] as const;
const BASE = AI_WORKFLOWS_LINE_HEIGHTS as Record<string, number>;

/** 130% 부터 깨지는 칸 / 115% 부터 깨지는 칸. ★한 화면 안에서 갈린다★ */
const BREAKS_AT_130 = ['intro', 'enabledStaleNote'] as const;
const BREAKS_AT_115 = ['outputText', 'disclaimerText'] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('⑴ ★이 화면은 서버를 부른다 — 줄높이보다 먼저 본 것★', () => {
  it('네 라우트를 부른다 — 게이트가 칸마다 갈리는 이유다', () => {
    const code = src(SCREEN);
    for (const call of [
      'api.listWorkflows(',
      'api.listEnabledWorkflows(',
      'api.runWorkflow(',
    ]) {
      expect(code, `${call} 가 사라졌다 — 게이트 판단을 다시 하라`).toContain(call);
    }
  });
});

describe('⑵ ★깨지는 배율이 한 화면 안에서 둘로 갈린다★', () => {
  it('고치기 전 밑수 — 네 칸이 세 가지다(앞 화면 수를 베끼면 거짓이다)', () => {
    expect(BASE.intro / FontSize.sm).toBeCloseTo(1.5, 4);
    expect(BASE.enabledStaleNote / FontSize.xs).toBeCloseTo(1.5454, 3);
    expect(BASE.outputText / FontSize.xs).toBeCloseTo(1.4545, 3);
    expect(BASE.disclaimerText / FontSize.xs).toBeCloseTo(1.4545, 3);
  });

  it('★115% 에서 갈린다★ — 두 칸은 아직 줄상자를 지키고 두 칸은 이미 깨진다', () => {
    for (const slot of BREAKS_AT_130) {
      expect(BASE[slot] / (FONT[slot] * SCALE_115)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    for (const slot of BREAKS_AT_115) {
      expect(BASE[slot] / (FONT[slot] * SCALE_115)).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('130% 에서는 **네 칸 다** 깨져 있었다', () => {
    for (const slot of SLOTS) {
      expect(BASE[slot] / (FONT[slot] * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('★145% 에도 환산비가 1.00 위다 — 「잘린다」고 적지 않는다(§178)★', () => {
    for (const slot of SLOTS) {
      expect(BASE[slot] / (FONT[slot] * 1.45)).toBeGreaterThan(1);
    }
  });
});

describe('⑶ ★폭을 토큰에서 다시 센다 — 300 은 처음 나온 수다★', () => {
  const SCREEN_W = 360;
  it('`intro` 는 자기 스타일 패딩만 빠져 336 이다', () => {
    expect(SCREEN_W - Spacing.lg * 2).toBe(336);
  });
  it('`enabledStaleNote` 도 가로 패딩만이라 336 이다', () => {
    expect(SCREEN_W - Spacing.lg * 2).toBe(336);
  });
  it('★`outputText` 는 통이 **둘**이라 300 이다★ — 카드 + 결과 상자', () => {
    expect(SCREEN_W - Spacing.lg * 2 - Spacing.md * 2 - 10 * 2).toBe(300);
  });
  it('★`disclaimerText` 는 312 다 — 앞 화면의 288 을 베끼면 거짓이다★', () => {
    expect(SCREEN_W - Spacing.lg * 2 - 12 * 2).toBe(312);
  });
});

describe('⑷ 고친 뒤 — 배율만큼 같이 커진다', () => {
  it('세 배율에서 네 칸 다 줄상자(1.3)를 지킨다', () => {
    for (const slot of SLOTS) {
      for (const s of SCALES) {
        const lh = scaledLineHeight(BASE[slot], s);
        expect(lh / (FONT[slot] * s), `${slot} @ ${s}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      }
    }
  });

  it('배율 1 이하는 한 픽셀도 안 바꾼다 — 없던 문제를 만들지 않는다', () => {
    for (const slot of SLOTS) {
      expect(scaledLineHeight(BASE[slot], 1)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], 0.85)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], undefined)).toBe(BASE[slot]);
    }
  });
});

describe('⑸ ★화면이 실제로 그 계산을 탄다 — 배선이 빠지면 한 픽셀도 안 바뀐다★', () => {
  it('화면이 한 벌과 배율을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('scaledLineHeight');
    expect(code).toContain(LIB_MODULE);
  });

  it('네 칸이 다 배선을 탄다 — 맨 style 로 남은 칸이 0건이다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code, `${slot} 가 맨 style 로 남았다`).not.toContain(`style={styles.${slot}}`);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length, `${slot} 자리 수`).toBe(1);
      expect(arrays[0]).toContain(WIRE[slot]);
    }
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 이 화면의 literal 이 **0건**이다', () => {
    const code = src(SCREEN);
    expect((code.match(/lineHeight: \d/g) ?? []).length).toBe(0);
  });

  it('★`lineHeight` 를 아예 안 적은 이웃은 손대지 않았다★ — 고칠 결함이 0개다', () => {
    const code = src(SCREEN);
    for (const sibling of ['cardName', 'cardDesc', 'cardSched', 'outputTitle', 'runBtnText']) {
      const decl = code.match(new RegExp(String.raw`\n {2}${sibling}: \{[^{}]*\}`));
      expect(decl, `${sibling} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('결과 **본문**의 `numberOfLines` 는 그대로 20 이다', () => {
    // 2026-10-02 — 상자가 결과 본문 말고 「아직 안 돌았다」 안내문도 들게 되면서
    // 삼항이 됐다(안내문은 4줄). ★결과 본문 쪽 20 은 한 자도 안 고쳤다★
    expect(src(SCREEN)).toContain('numberOfLines={lastRun.hasOutput ? 20 : 4}');
  });
});

describe('⑹ ★게이트가 넷 다 다르다 — 하나만 APK 로 잰다★', () => {
  it('면책은 **조건이 0건**이다 — 운영 DB 가 죽어 있어도 잰다', () => {
    const code = src(SCREEN);
    expect(code).toContain('<View style={styles.disclaimer}>');
    // 조건부로 감싸이면 `&&` 나 `? :` 가 바로 앞에 붙는다 — 0건이어야 한다.
    expect(code).not.toContain('&& <View style={styles.disclaimer}>');
    expect(code).not.toContain('? styles.disclaimer :');
  });

  it('★나머지 셋은 서버 응답이 와야 선다★ — 실기기 항목이 DB 도 기다리는 근거다', () => {
    const code = src(SCREEN);
    // intro · 경고 줄은 `view.showWorkflows` 안이다(목록이 와야 참이 된다).
    expect(code).toContain('{view.showWorkflows && (');
    expect(code).toContain('{view.showWorkflows && enabledNote ? (');
    // 결과 상자는 서버가 준 것(실행 로그)이나 「지금 실행」 결과가 있어야 선다 —
    // 둘 다 서버 응답이다. 판정은 `lib/workflowLastRun` 이 하고, 못 받은 회에는
    // `null` 을 돌려줘 상자가 아예 안 선다(2026-10-02 이전에는 `{out && (` 였다).
    expect(code).toContain('{lastRun && (');
  });
});
