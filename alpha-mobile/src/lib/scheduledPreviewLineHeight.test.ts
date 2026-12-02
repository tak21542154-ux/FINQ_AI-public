import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_PREVIEW_LINE_HEIGHTS } from './scheduledPreviewLineHeight';
import { SCHEDULED_EXIT_GATE_LINE_HEIGHT } from './scheduledExitGateLineHeight';
import { SCHEDULED_NO_ORDER_LINE_HEIGHT } from './scheduledNoOrderLineHeight';

/**
 * ★큰글씨 고객이 「이 +2.86% 가 무엇으로 계산된 숫자인가」를 줄끼리 붙어 읽다 만다★
 *
 * [30일 미리보기] 결과 상자(`previewCard`)는 고객이 [전략 등록] 을 누르기 직전에 읽는
 * 자리다 — 돈이 실제로 나가는 판단을 여기서 한다. 그런데 그 숫자의 한계를 말하는 줄은
 * `previewNote` 한 자리뿐이고(실제 일봉 몇 봉·어느 구간·지표는 종가 판정·앞 몇 봉은
 * 「안 재봄」·슬리피지·세금·수수료 미반영), 미리보기를 못 낸 회에는 같은 자리가
 * **왜 못 냈는지와 다음 행동**을 말한다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장들이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **화면이 실제로
 *      내는 고정 문장**을 소스에서 그대로 읽어 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 결과 줄(`previewLine`·`previewMiss`)의 글자 크기. */
const RESULT_FONT_SIZE = 12;
/** ⚠️ 고지(`previewNote`)의 글자 크기 — 결과 줄보다 작다. */
const NOTE_FONT_SIZE = 10;

const FORM = 'app/scheduled-new.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('미리보기 결과 상자의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult).toBe(18);
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewNote).toBe(15);
  });

  it('배율 1 에서는 두 자리 다 한글 줄상자 1.3 을 넘는다 — 그래서 여태 안 보였다', () => {
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult / RESULT_FONT_SIZE).toBeCloseTo(1.5, 4);
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewNote / NOTE_FONT_SIZE).toBeCloseTo(1.5, 4);
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult / RESULT_FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewNote / NOTE_FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('145% 에서 환산비가 1.034 까지 떨어졌다 — 줄상자가 사실상 안 남는다', () => {
    const resultRatio = SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult / (RESULT_FONT_SIZE * SCALE_145);
    const noteRatio = SCHEDULED_PREVIEW_LINE_HEIGHTS.previewNote / (NOTE_FONT_SIZE * SCALE_145);
    expect(resultRatio).toBeLessThan(1.04);
    expect(resultRatio).toBeGreaterThan(1.03);
    // 비가 같으므로 두 자리의 환산비도 같다 — 그래도 값은 따로 들고 간다(글자 크기가 다르다).
    expect(noteRatio).toBeCloseTo(resultRatio, 6);
  });

  it('115% 는 아직 넉넉하고 116% 부터 1.3 아래다 — 경계를 양쪽에서 못 박는다', () => {
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult / (RESULT_FONT_SIZE * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult / (RESULT_FONT_SIZE * 1.16)).toBeLessThan(KO_MIN_RATIO);
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewNote / (NOTE_FONT_SIZE * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewNote / (NOTE_FONT_SIZE * 1.16)).toBeLessThan(KO_MIN_RATIO);
  });

  it('고친 뒤에는 배율이 올라도 비가 그대로다 — 붙지 않는다', () => {
    for (const scale of [1, 1.15, 1.3, 1.45]) {
      const result = scaledLineHeight(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult, scale);
      const note = scaledLineHeight(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewNote, scale);
      expect(result / (RESULT_FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
      expect(note / (NOTE_FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 없던 문제를 만들지 않는다', () => {
    for (const key of ['previewResult', 'previewNote'] as const) {
      const base = SCHEDULED_PREVIEW_LINE_HEIGHTS[key];
      expect(scaledLineHeight(base, 1)).toBe(base);
      // 작은 글씨(배율 1 아래)에도 한 픽셀도 안 줄인다.
      expect(scaledLineHeight(base, 0.85)).toBe(base);
      // 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178).
      expect(scaledLineHeight(base, undefined)).toBe(base);
    }
  });
});

describe('한 줄뿐인 자리가 아니다 — 화면이 내는 그 문장으로 잰다', () => {
  /**
   * ★글이 서는 안쪽 폭 306px★ 360dp − `container` paddingHorizontal 14×2 −
   * `previewCard` padding 12×2 − borderWidth 1×2. 세 자리 모두 같은 상자 안이다.
   * 글꼴 실측(`measure-wrap-lines.py` · Noto Sans KR)은 이랬다 ::
   *   · `previewMiss`(37자) 100% 319px 2줄 · 145% 458px 2줄
   *   · `previewLine` 청산 줄(36자) 100% 231px 1줄 · 130% 308px 2줄 · 145% 340px 2줄
   *   · `previewNote` 결과 고지(101자) 100% 644px 3줄 · 145% 930px 4줄
   */
  const INNER_PX = 306;

  it('「진입 조건 미달성」은 배율 1 에서 이미 두 줄이다 — 100% 글자폭 319px 이 306px 를 넘는다', () => {
    // 화면이 내는 고정 문장을 소스에서 그대로 읽는다(글귀를 지어내지 않는다).
    const code = src(FORM);
    const MISS_TEXT = '진입 조건 미달성 — 이 기간에 조건이 한 번도 걸리지 않았습니다.';
    expect(code).toContain(MISS_TEXT);
    expect(MISS_TEXT.length).toBe(37);
    // 글꼴 실측값을 수로 못 박는다(폰은 vitest 렌더 대상이 아니다).
    const MEASURED_100_PX = 319;
    expect(MEASURED_100_PX).toBeGreaterThan(INNER_PX);
    expect(Math.ceil(MEASURED_100_PX / INNER_PX)).toBe(2);
  });

  it('청산 줄은 130% 부터 두 줄이 된다 — 큰글씨에서만 붙는 자리가 생긴다', () => {
    const MEASURED_100_PX = 231;
    const MEASURED_130_PX = 308;
    expect(MEASURED_100_PX).toBeLessThan(INNER_PX);
    expect(MEASURED_130_PX).toBeGreaterThan(INNER_PX);
  });

  it('결과 고지는 100% 세 줄 · 145% 네 줄이다 — 붙는 자리가 셋 생긴다', () => {
    const MEASURED_100_PX = 644;
    const MEASURED_145_PX = 930;
    expect(Math.ceil(MEASURED_100_PX / INNER_PX)).toBe(3);
    expect(Math.ceil(MEASURED_145_PX / INNER_PX)).toBe(4);
    expect(MEASURED_145_PX).toBeGreaterThan(INNER_PX * 3);
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('등록 폼이 lib 를 읽어 배율을 곱한다', () => {
    const code = src(FORM);
    // ★import 경로를 글자 그대로 쓰지 않는다★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 안의 문자열까지 진짜 import 로 읽어 깨진 경로로 센다. 이름으로 본다.
    expect(code).toContain('SCHEDULED_PREVIEW_LINE_HEIGHTS }');
    expect(code).toContain('scheduledPreviewLineHeight');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult, fontScale)',
    );
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewNote, fontScale)',
    );
  });

  it('세 자리를 그리는 그 `Text` 에 전부 붙었다 — 한 자리라도 빠지면 그 줄만 붙는다', () => {
    const code = src(FORM);
    expect(code).toContain('<Text style={[styles.previewMiss, previewResultLH]}>');
    expect(code).toContain('<Text style={[styles.previewNote, previewNoteLH]}>');
    // 진입·청산·손익·미청산 네 줄이 모두 `previewLine` 이다 — 하나도 안 남겼다.
    const wired = code.split('style={[styles.previewLine, previewResultLH]}').length - 1;
    expect(wired).toBe(4);
    expect(code).not.toContain('style={styles.previewLine}');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(FORM);
    for (const [name, fontSize, color] of [
      ['previewLine', 'fontSize: 12', 'Colors.textSecondary'],
      ['previewMiss', 'fontSize: 12', 'Colors.textSecondary'],
      ['previewNote', 'fontSize: 10', 'Colors.textMuted'],
    ] as const) {
      const at = code.indexOf(`\n  ${name}: {`);
      expect(at).toBeGreaterThan(-1);
      const block = code.slice(at, code.indexOf('},', at));
      expect(block.includes('lineHeight')).toBe(false);
      // 글자 크기·색은 한 글자도 안 바뀌었다 — 커지는 것은 줄 높이뿐이다.
      expect(block).toContain(fontSize);
      expect(block).toContain(color);
    }
  });

  it('상자 안쪽 폭의 근거가 그대로다 — 폭이 바뀌면 위 줄 수를 다시 세어야 한다', () => {
    const code = src(FORM);
    expect(code).toContain(
      'container: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: 14 }',
    );
    const at = code.indexOf('\n  previewCard: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block).toContain('padding: 12');
    expect(block).toContain('borderWidth: 1');
  });

  it('미리보기 숫자를 그리는 규약이 그대로다 — 이 조각은 줄 높이만 건드렸다', () => {
    const code = src(FORM);
    // 진입이 안 걸린 회에는 숫자를 하나도 그리지 않는다(§178).
    expect(code).toContain('{!preview.data.entry_hit ? (');
    // 사유는 두 갈래 모두에 붙는다 — 상자 밖으로 옮기지 않았다.
    expect(code).toContain('{!!preview.data.note && (');
  });
});

describe('근거가 다른 값을 한 이름에 묶지 않았다', () => {
  it('같은 상자의 `previewMismatch` 는 청산 게이트 한 벌 몫이다 — fs 11 / lh 16 이다', () => {
    expect(SCHEDULED_EXIT_GATE_LINE_HEIGHT).toBe(16);
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult).not.toBe(SCHEDULED_EXIT_GATE_LINE_HEIGHT);
    const code = src(FORM);
    expect(code).toContain('<Text style={[styles.previewMismatch, exitGateLH]}>');
  });

  it('lib 가 다른 lib 를 읽지 않는다 — 머리주석만 이웃을 부른다', () => {
    const lib = src('src/lib/scheduledPreviewLineHeight.ts');
    expect(lib).not.toContain('import');
    expect(lib).toContain('export const SCHEDULED_PREVIEW_LINE_HEIGHTS = {');
    // 같은 폼의 「주문 전송만 안 된다」 상자(fs 11 / lh 17)와도 별개의 수다.
    expect(SCHEDULED_NO_ORDER_LINE_HEIGHT).toBe(17);
    expect(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult).not.toBe(SCHEDULED_NO_ORDER_LINE_HEIGHT);
  });
});
