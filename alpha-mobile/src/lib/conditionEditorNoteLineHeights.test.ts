import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CONDITION_EDITOR_NOTE_LINE_HEIGHTS } from './conditionEditorNoteLineHeights';
import { ACCESS_LOGS_NOTE_LINE_HEIGHTS } from './accessLogsNoteLineHeights';

/**
 * ★고객이 «내 조건식이 왜 저장이 안 됐나»를 읽는 세 줄★
 *
 * `src/ui/ConditionEditorModal.tsx` 의 `noticeText`(프리셋 복제 회의 「원본은 수정되지
 * 않습니다」) · `hint`(「훑는 종목은 시장 전체가 아닙니다」 — §178 범위 고지) ·
 * `errorText`(저장·삭제가 막힌 회의 서버 사유)다.
 *
 * 이 파일이 재는 것은 아홉이다 ::
 *   ⑴ 고치기 전 비가 **실제로** 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ ★붙기 시작하는 배율이 갈린다★ — `hint` 만 **115%** 에서 1.3 아래이고 나머지 둘은
 *      **130%** 부터다. 같은 화면이라고 한 수로 합치지 않았다(§178)
 *   ⑶ 100% 는 안 좁았다 — 없던 문제를 만들지 않는다
 *   ⑷ ★`hint` 의 145% 는 정확히 **1.000**★ — 1.00 «아래»가 아니다. 「잘린다」로 적지
 *      않으려고 그 경계를 수로 못 박는다(§178)
 *   ⑸ 고친 뒤 네 배율이 100% 와 같은 비를 지키는가
 *   ⑹ 배율 1 이하에서 **한 픽셀도 안 바뀐다**
 *   ⑺ **화면이 그 값을 실제로 `<Text>` 에 먹이는가** — 셈만 하고 안 먹이면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 *   ⑻ ★훅이 이른 반환 아래로 내려가지 않았는가★ — 이 화면은 지금 이른 반환이 0건이라
 *      안전하다. 누가 나중에 하나 넣으면 이 시험이 먼저 깨진다.
 *   ⑼ 같은 화면에서 **안 고친** 자리가 왜 0건인가 — 이웃 스타일들에는 맨 `lineHeight` 가
 *      애초에 없다(RN 기본값이라 배율과 같이 큰다). 닫은 범위를 부풀리지 않는다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;

const SCREEN = ['src', 'ui', 'ConditionEditorModal.tsx'];

/** RN 은 `fontSize` 를 배율로 곱해 그린다(정수로 반올림된다). */
const drawn = (fs: number, scale: number): number => Math.round(fs * scale);

/** 세 칸의 `fontSize` — `hint` 만 `FontSize.xxs`(10)이고 둘은 `FontSize.xs`(11)다. */
const FS = {
  noticeText: 11,
  hint: 10,
  errorText: 11,
} as const;

type Key = keyof typeof FS;
const KEYS: Key[] = ['noticeText', 'hint', 'errorText'];

function src(parts: string[]): string {
  const p = resolve(__dirname, '../..', ...parts);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('조건식 편집기 안내 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.noticeText).toBe(17);
    expect(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.hint).toBe(15);
    expect(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.errorText).toBe(17);
  });

  it('★고치기 전★ 셋 다 130%·145% 에서 줄상자보다 좁았다', () => {
    for (const k of KEYS) {
      const lh = CONDITION_EDITOR_NOTE_LINE_HEIGHTS[k];
      expect(lh / drawn(FS[k], 1.3), `130% ${k}`).toBeLessThan(KO_MIN_RATIO);
      expect(lh / drawn(FS[k], 1.45), `145% ${k}`).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('★100% 는 안 좁았다★ 없던 문제를 만들지 않는다(§178)', () => {
    for (const k of KEYS) {
      expect(CONDITION_EDITOR_NOTE_LINE_HEIGHTS[k] / drawn(FS[k], 1.0), `100% ${k}`)
        .toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('★붙기 시작하는 배율이 갈린다★ `hint` 만 115% 에서 이미 1.3 아래다', () => {
    const at115 = (k: Key) => CONDITION_EDITOR_NOTE_LINE_HEIGHTS[k] / drawn(FS[k], 1.15);
    // `hint` 는 fs 10 이라 115% 에 12 로 반올림된다 — 15/12 = 1.25.
    expect(at115('hint')).toBeCloseTo(1.25, 5);
    expect(at115('hint')).toBeLessThan(KO_MIN_RATIO);
    // 나머지 둘은 아직 1.3 위다. 115% 고객 화면에서 `hint` 만 붙는 것이 검산이다.
    for (const k of ['noticeText', 'errorText'] as Key[]) {
      expect(at115(k), `115% ${k}`).toBeGreaterThan(KO_MIN_RATIO);
    }
    // ★그 둘은 1.3 «바로 위» 다(17/13 = 1.3077)★ 기기 글꼴이 1~2% 두꺼우면 115% 에서도
    //   닿을 수 있는 쪽이라, 「115% 는 멀쩡하다」고 뭉개지 않는다.
    for (const k of ['noticeText', 'errorText'] as Key[]) {
      expect(at115(k) - KO_MIN_RATIO, `115% ${k}`).toBeLessThan(0.01);
    }
  });

  it('★`hint` 의 145% 는 정확히 1.000 이다★ — 1.00 «아래»가 아니라 여유가 0이다(§178)', () => {
    // 줄 높이 15 와 그려지는 글자 크기 round(10 × 1.45) = 15 가 같아진다.
    expect(drawn(FS.hint, 1.45)).toBe(15);
    expect(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.hint / drawn(FS.hint, 1.45)).toBe(1);
    // 나머지 둘은 1.00 위다(17/16 = 1.0625) — 셋 다 «잘린다» 가 아니라 «붙는다» 쪽이다.
    for (const k of ['noticeText', 'errorText'] as Key[]) {
      expect(CONDITION_EDITOR_NOTE_LINE_HEIGHTS[k] / drawn(FS[k], 1.45), `145% ${k}`)
        .toBeGreaterThan(1.0);
    }
  });

  it('★고친 뒤★ 네 배율 다 100% 와 같은 비를 지킨다', () => {
    for (const k of KEYS) {
      const lh = CONDITION_EDITOR_NOTE_LINE_HEIGHTS[k];
      const base = lh / FS[k];
      for (const scale of [1.0, 1.15, 1.3, 1.45]) {
        const ratio = scaledLineHeight(lh, scale) / drawn(FS[k], scale);
        // ★고친 뒤에는 네 배율이 다 1.3 위다★ — 이것이 고객 화면에서 달라지는 것이다.
        expect(ratio, `${scale} ${k}`).toBeGreaterThan(KO_MIN_RATIO);
        // 반올림이 두 번(글자·줄) 걸려 100% 비와 정확히 같지는 않다. 6% 안이다.
        expect(Math.abs(ratio - base) / base, `${scale} ${k}`).toBeLessThan(0.06);
      }
    }
  });

  it('★편차가 `hint` 에서 가장 크다 — 그 까닭을 수로 적어 둔다(§178)★', () => {
    // `hint` 의 `fontSize` 10 은 이 앱의 **가장 작은 토큰**(`FontSize.xxs`)이다. 반올림
    // 한 픽셀이 글자 크기의 10% 라, 배율마다 비가 이웃 둘보다 크게 흔들린다 ::
    //   115% — 줄 round(15 × 1.15) = 17 · 글자 round(10 × 1.15) = 12 → 1.4167(편차 5.56%)
    // 「6% 안」이 넉넉해서가 아니라 **이 자리 하나** 때문임을 못 박는다.
    const dev = (k: Key, scale: number) => {
      const lh = CONDITION_EDITOR_NOTE_LINE_HEIGHTS[k];
      return Math.abs(scaledLineHeight(lh, scale) / drawn(FS[k], scale) - lh / FS[k]) / (lh / FS[k]);
    };
    expect(dev('hint', 1.15)).toBeGreaterThan(0.05);
    // 그래도 1.3 바닥에서는 한참 위다 — 「6% 흔들려서 다시 붙는다」가 아니다.
    expect(scaledLineHeight(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.hint, 1.15) / drawn(FS.hint, 1.15))
      .toBeGreaterThan(1.4);
    // fs 11 인 이웃 둘은 네 배율 다 2% 안이다.
    for (const k of ['noticeText', 'errorText'] as Key[]) {
      for (const scale of [1.15, 1.3, 1.45]) {
        expect(dev(k, scale), `${scale} ${k}`).toBeLessThan(0.02);
      }
    }
  });

  it('★배율을 안 쓰는 고객 화면은 한 픽셀도 안 바뀐다★', () => {
    for (const k of KEYS) {
      const lh = CONDITION_EDITOR_NOTE_LINE_HEIGHTS[k];
      expect(scaledLineHeight(lh, 1)).toBe(lh);
      expect(scaledLineHeight(lh, 0.85)).toBe(lh);
      // 배율을 못 읽은 회도 적어 둔 값 그대로다 — 모르는 채 키우지 않는다.
      expect(scaledLineHeight(lh, undefined as unknown as number)).toBe(lh);
    }
  });

  it('★형제 화면(접속 기록)의 한 벌을 같이 쓰지 않는다★ 폭도 글귀도 게이트도 다르다', () => {
    // 값이 17 로 겹치는 칸이 있는 것은 우연이다 — 한 상수를 같이 쓰지 않는다는 것이 요점이다.
    expect(CONDITION_EDITOR_NOTE_LINE_HEIGHTS).not.toBe(ACCESS_LOGS_NOTE_LINE_HEIGHTS);
    // 접속 기록에만 있는 `intro`·`staleNote`·`moreNote` 칸이 이 벌로 새어 들어오면 안 된다.
    expect(Object.keys(CONDITION_EDITOR_NOTE_LINE_HEIGHTS))
      .toEqual(['noticeText', 'hint', 'errorText']);
  });
});

describe('화면이 그 값을 실제로 먹인다 — 셈만 하면 고객 화면은 안 바뀐다', () => {
  const code = src(SCREEN);

  it('한 벌을 읽어 배율을 먹인 값을 만든다', () => {
    // ★경로 문자열을 통짜로 적지 않는다★ `check_all.py` 의 「import 누락」 갈래가 시험 안의
    // 경로 낱말을 **이 파일 기준으로** 풀어 보고 깨진 import 로 센다(이웃 시험도 같다).
    expect(code).toContain('CONDITION_EDITOR_NOTE_LINE_HEIGHTS');
    expect(code).toContain('conditionEditorNoteLineHeights');
    expect(code).toContain('useWindowDimensions');
    for (const k of KEYS) {
      expect(code, k).toContain(`scaledLineHeight(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.${k}, fontScale)`);
    }
  });

  it('★배율을 읽는 훅 위에 이른 반환이 0건이다★ 하나라도 끼면 훅 규칙을 깬다', () => {
    const hook = code.indexOf('useWindowDimensions()');
    const body = code.indexOf('export default function ConditionEditorModal');
    expect(body).toBeGreaterThan(0);
    expect(hook).toBeGreaterThan(body);
    // 이 화면은 `<Modal visible={visible}>` 로 감추지 이른 반환으로 감추지 않는다 —
    // 그래서 훅이 회마다 같은 개수로 불린다. 그 사실을 못 박는다.
    expect(code.slice(body, hook)).not.toContain('return null');
    expect(code).not.toContain('if (!visible) return');
  });

  it('세 자리가 «프리셋 복제 고지»·«범위 고지»·«막힌 사유» 다', () => {
    expect(code).toContain('<Text style={[styles.noticeText, { lineHeight: noticeLh }]}>');
    expect(code).toContain('<Text style={[styles.hint, { lineHeight: hintLh }]}>');
    expect(code).toContain(
      '<Text style={[styles.errorText, { lineHeight: errorLh }]}>{error || localError}</Text>',
    );
  });

  it('배율을 안 먹인 맨 스타일로 그리는 자리가 0곳이다', () => {
    for (const style of KEYS) {
      expect(code.includes(`style={styles.${style}}`), style).toBe(false);
    }
  });

  /** StyleSheet 의 스타일 선언을 이름으로 집어 온다. 못 찾으면 던진다. */
  const styleLine = (name: string): string => {
    const at = code.indexOf(`\n  ${name}: {`);
    if (at < 0) throw new Error(`스타일을 못 찾았다: ${name}`);
    return code.slice(at, code.indexOf('},', at));
  };

  it('★StyleSheet 에 그 줄 높이를 다시 적지 않았다★ 두 곳에 적으면 갈린다', () => {
    for (const style of KEYS) {
      expect(styleLine(style), style).toContain('fontSize');
      expect(styleLine(style).includes('lineHeight: 1'), style).toBe(false);
    }
  });

  /**
   * ★고칠 결함이 0개인 자리를 «고쳤다» 고 적지 않는다(§178)★
   * 같은 화면의 이웃 줄들에는 맨 `lineHeight` 가 **애초에 0건**이다 — RN 기본값으로
   * 그려지고, 기본값은 배율과 같이 커지므로 이 병이 없다.
   */
  it('이웃 줄들에는 맨 `lineHeight` 가 애초에 0건이다 — 안 고친 것이 아니라 고칠 것이 없었다', () => {
    for (const style of [
      'headerTitle', 'label', 'subLabel', 'chipText', 'ruleTitle', 'paramLabel',
      'addBtnText', 'ruleCount',
    ]) {
      expect(styleLine(style), style).toContain('fontSize');
      expect(styleLine(style), style).not.toContain('lineHeight');
    }
  });

  it('★이 화면의 StyleSheet 에 남은 맨 줄높이가 0건이다★ 새 자리가 생기면 먼저 깨진다', () => {
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    expect(sheet.match(/lineHeight: *\d/g) ?? []).toHaveLength(0);
  });
});
