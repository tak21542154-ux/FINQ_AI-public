import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SUPPORT_LIST_NOTE_LINE_HEIGHTS } from './supportListNoteLineHeights';
import { SUPPORT_EMPTY_LINE_HEIGHT } from './supportEmptyLineHeight';

/**
 * ★낡은 목록을 지금 것으로 오해하게 만드는 줄★
 *
 * `app/support.tsx` 의 `stale` 두 자리(낡음 사유 · 딥링크 실패 사유)와 `reaskedNote`
 * 한 자리(카드 안 「되물어 기다리는 중」)다.
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 고치기 전 **130%** 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 115% 의 두 수가 **다르다** — `reasked`(1.308)는 1.3 바로 위, `stale`(1.385)는 여유
 *      가 있다. 같은 화면·같은 `fontSize` 라고 한 수로 합치지 않았다(§178)
 *   ⑶ 「잘린다」가 아니라 「붙는다」인가(§178)
 *   ⑷ **화면이 그 값을 실제로 `<Text>` 에 먹이는가** — 셈만 하고 안 먹이면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 배율 1 이하에서 **한 픽셀도 안 바뀐다** — 안 쓰는 고객 화면을 건드리지 않는다
 *   ⑹ `moreNote` 는 **한 줄뿐인데도 깎이던** 자리다 — 「네 배율 다 1줄이니 고칠 결함이
 *      0개」라던 종전 잣대가 수로 틀렸음을 이 파일이 수로 못 박는다. 1줄이라는 셈은
 *      맞았고(그 단정도 남긴다), 틀린 것은 «1줄이면 0픽셀» 쪽이다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;

const SCREEN = 'app/support.tsx';
/** `stale` · `reaskedNote` · `moreNote` 셋 다 `FontSize.xs` 다. */
const FS_XS = 11;

/**
 * fs 11 의 **자연 줄상자**(`_measure_spmore.cjs` · Chromium · Noto Sans KR · 폭 344·200 두 번).
 * ★표를 베껴 적은 것이 아니라 잰 수다★ 자연 줄상자는 폭에 안 흔들린다(대조를 두 폭으로 쟀다).
 * 이 수가 바뀌는 날(글꼴 교체 등) 아래 시험이 먼저 빨강이 되어 다음 회차가 값을 다시 잰다.
 */
const NATURAL_LINE_BOX_11: Record<string, number> = { '1': 16, '1.15': 19, '1.3': 21, '1.45': 24 };

/** RN 은 `fontSize` 를 배율로 곱해 그린다(정수로 반올림된다). */
const drawnFontSize = (scale: number): number => Math.round(FS_XS * scale);

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('목록 사유 줄 높이 — 고치기 전에 130% 에서 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale).toBe(18);
    expect(SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked).toBe(17);
  });

  it('★고치기 전★ 두 벌 다 130%·145% 에서 줄상자보다 좁았다', () => {
    for (const lh of [SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale, SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked]) {
      expect(lh / drawnFontSize(1.3), `130% lh ${lh}`).toBeLessThan(KO_MIN_RATIO);
      expect(lh / drawnFontSize(1.45), `145% lh ${lh}`).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('★100% 는 안 좁았다★ 없던 문제를 만들지 않는다(§178)', () => {
    for (const lh of [SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale, SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked]) {
      expect(lh / drawnFontSize(1.0), `100% lh ${lh}`).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('★115% 의 두 수가 다르다★ `reasked` 만 1.3 바로 위다 — 한 수로 합치지 않았다', () => {
    const staleRatio = SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale / drawnFontSize(1.15);
    const reaskedRatio = SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked / drawnFontSize(1.15);
    // 둘 다 115% 에서는 아직 1.3 위다 — 더 낮은 배율도 붙는 것처럼 적지 않는다.
    expect(staleRatio).toBeGreaterThan(KO_MIN_RATIO);
    expect(reaskedRatio).toBeGreaterThan(KO_MIN_RATIO);
    // 그러나 `reasked` 는 여유가 훨씬 적다(1.308 대 1.385) — 그 차이가 칸을 둘로 둔 까닭이다.
    expect(reaskedRatio).toBeLessThan(staleRatio);
    expect(reaskedRatio - KO_MIN_RATIO).toBeLessThan(0.02);
  });

  it('★«잘린다» 가 아니라 «붙는다» 다(§178)★ 145% 비가 둘 다 1.00 위다', () => {
    for (const lh of [SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale, SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked]) {
      expect(lh / drawnFontSize(1.45), `145% lh ${lh}`).toBeGreaterThan(1.0);
    }
  });

  it('★고친 뒤★ 네 배율 다 100% 와 같은 비를 지킨다', () => {
    for (const lh of [SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale, SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked]) {
      const base = lh / FS_XS;
      for (const scale of [1.0, 1.15, 1.3, 1.45]) {
        const ratio = scaledLineHeight(lh, scale) / drawnFontSize(scale);
        expect(ratio, `${scale} lh ${lh}`).toBeGreaterThan(KO_MIN_RATIO);
        // 반올림 두 번(글자·줄) 때문에 정확히 같지는 않다 — 5% 안이면 비가 지켜진 것이다.
        expect(Math.abs(ratio - base) / base, `${scale} lh ${lh}`).toBeLessThan(0.05);
      }
    }
  });

  it('★배율을 안 쓰는 고객 화면은 한 픽셀도 안 바뀐다★', () => {
    for (const lh of [SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale, SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked]) {
      expect(scaledLineHeight(lh, 1)).toBe(lh);
      expect(scaledLineHeight(lh, 0.85)).toBe(lh);
      // 배율을 못 읽은 회도 적어 둔 값 그대로다 — 모르는 채 키우지 않는다.
      expect(scaledLineHeight(lh, undefined as unknown as number)).toBe(lh);
    }
  });

  it('★빈 자리 안내와 같은 수를 베끼지 않았다★ 폭도 글귀도 다른 자리다', () => {
    // `empty` 는 fs 12/lh 20 이다 — 이 벌(11/18·11/17)과 값이 겹치지 않는다.
    expect(SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale).not.toBe(SUPPORT_EMPTY_LINE_HEIGHT);
    expect(SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked).not.toBe(SUPPORT_EMPTY_LINE_HEIGHT);
  });
});

describe('화면이 그 값을 실제로 먹인다 — 셈만 하면 고객 화면은 안 바뀐다', () => {
  const code = src(SCREEN);

  it('한 벌을 읽어 배율을 먹인 값을 만든다', () => {
    // ★경로 문자열을 여기 적지 않는다★ `check_all.py` 의 「import 누락」 갈래가 시험 안의
    // 경로 낱말을 **이 파일 기준으로** 풀어 보고 깨진 import 로 센다(이웃 시험도 같다).
    // 배선은 아래 두 단정과 `tsc` 가 못 박는다 — 안 읽고는 이 식이 서지 않는다.
    expect(code).toContain('SUPPORT_LIST_NOTE_LINE_HEIGHTS');
    expect(code).toContain('supportListNoteLineHeights');
    expect(code).toContain('scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale, fontScale)');
    expect(code).toContain('scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.reasked, fontScale)');
  });

  it('세 자리가 «낡음 사유»·«딥링크 실패»·«되물어 기다리는 줄» 이다', () => {
    expect(code).toContain('{stale && <Text style={[styles.stale, { lineHeight: staleLh }]}>{stale}</Text>}');
    expect(code).toContain('{linkNote && <Text style={[styles.stale, { lineHeight: staleLh }]}>{linkNote}</Text>}');
    expect(code).toContain('<Text style={[styles.reaskedNote, { lineHeight: reaskedLh }]}>{answered.title}</Text>');
  });

  it('배율을 안 먹인 맨 스타일로 그리는 자리가 0곳이다', () => {
    expect(code.includes('style={styles.stale}')).toBe(false);
    expect(code.includes('style={styles.reaskedNote}')).toBe(false);
  });

  /** StyleSheet 의 한 줄짜리 스타일 선언을 이름으로 집어 온다. 못 찾으면 빈 줄이다. */
  const styleLine = (name: string): string =>
    code.split('\n').find((l) => l.trimStart().startsWith(`${name}: {`)) ?? '';

  it('★StyleSheet 에 그 줄 높이를 다시 적지 않았다★ 두 곳에 적으면 갈린다', () => {
    for (const style of ['stale', 'reaskedNote']) {
      expect(styleLine(style), style).toContain('fontSize');
      expect(styleLine(style), style).not.toContain('lineHeight');
    }
  });

  it('★`moreNote` 도 이제 배율 먹인 값으로 그린다★ 맨 `lineHeight` 가 0곳이다', () => {
    expect(code).toContain('scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.moreNote, fontScale)');
    expect(code).toContain('<Text style={[styles.moreNote, { lineHeight: moreNoteLh }]}>{more.note}</Text>');
    expect(code.includes('style={styles.moreNote}')).toBe(false);
    expect(styleLine('moreNote'), 'moreNote').toContain('fontSize');
    expect(styleLine('moreNote'), 'moreNote').not.toContain('lineHeight');
    // 한 줄임을 아는 근거가 글귀 쪽에 있다 — 가운데 정렬된 셈 한 줄이다(그 사실은 그대로다).
    expect(styleLine('moreNote')).toContain("textAlign: 'center'");
  });
});

/**
 * ★종전 잣대가 수로 틀렸던 자리 — 「한 줄뿐이면 0픽셀」★
 *
 * `moreNote` 는 「네 배율 다 1줄이라 붙을 이웃 줄이 없다 → 고칠 결함이 0개」로 적혀 있었다.
 * **1줄이라는 셈은 맞았다.** 틀린 것은 그 다음 한 걸음이다 — lh 가 자연 줄상자보다 좁으면
 * 줄이 하나뿐이어도 **그 한 줄 자체가 위아래로 깎인다**(조각 `ᵈʳᵛ-ᵖʷᶜʰᵈᵒⁿᵉˡʰ`·
 * `ᵈʳᵛ-ᶜⁿˢᵖᵉⁿᵈ` 가 보인 그대로). 이 묶음이 그 깎임을 **픽셀 수로** 못 박는다.
 */
describe('「62건 중 50건 보는 중」 — 한 줄뿐인데 그 한 줄이 깎여 있었다', () => {
  const MORE = SUPPORT_LIST_NOTE_LINE_HEIGHTS.moreNote;

  it('★고치기 전 깎임 깊이★ 115% −1px · 130% −3px · 145% −6px 였다', () => {
    const short = (scale: string) => NATURAL_LINE_BOX_11[scale] - MORE;
    expect(short('1.15'), '115%').toBe(1);
    expect(short('1.3'), '130%').toBe(3);
    expect(short('1.45'), '145%').toBe(6);
  });

  it('★100% 는 안 깎였다★ 없던 문제를 만들지 않는다(§178) — 2px 여유였다', () => {
    expect(MORE - NATURAL_LINE_BOX_11['1']).toBe(2);
  });

  it('★고친 뒤 네 배율 다 깎임 0px★ — 남는 깎임을 0 이라고 «적는» 것이 아니라 센다', () => {
    for (const scale of [1, 1.15, 1.3, 1.45]) {
      const shipped = scaledLineHeight(MORE, scale);
      const natural = NATURAL_LINE_BOX_11[String(scale)];
      expect(natural, `표에 ${scale} 가 없다`).toBeTypeOf('number');
      expect(natural - shipped, `${scale} lh ${shipped} vs 줄상자 ${natural}`).toBeLessThanOrEqual(0);
    }
  });

  it('고친 뒤 값이 `18·21·23·26` 이다 — 밑수 1.6364 를 네 배율에 그대로 실었다', () => {
    expect([1, 1.15, 1.3, 1.45].map((s) => scaledLineHeight(MORE, s))).toEqual([18, 21, 23, 26]);
  });

  it('★배율을 안 쓰는 고객 화면은 한 픽셀도 안 바뀐다★', () => {
    expect(scaledLineHeight(MORE, 1)).toBe(MORE);
    expect(scaledLineHeight(MORE, 0.85)).toBe(MORE);
    expect(scaledLineHeight(MORE, undefined as unknown as number)).toBe(MORE);
  });

  it('★`stale` 과 값이 같아도 한 칸으로 묶지 않았다★ 결함의 종류가 다르다', () => {
    // 지금은 둘 다 18 이다. 그래도 칸이 둘이어야 한다 — 한쪽 글귀가 길어져 수가 갈리는 날
    // 서로 끌려가면 안 되는 자리다. 이 단정은 «칸이 둘이다» 를 보는 것이지 값을 보는 것이 아니다.
    expect(Object.keys(SUPPORT_LIST_NOTE_LINE_HEIGHTS)).toContain('moreNote');
    expect(Object.keys(SUPPORT_LIST_NOTE_LINE_HEIGHTS)).toContain('stale');
    expect(Object.keys(SUPPORT_LIST_NOTE_LINE_HEIGHTS).length).toBe(3);
  });
});
