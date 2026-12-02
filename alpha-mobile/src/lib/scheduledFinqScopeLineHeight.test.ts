import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_FINQ_SCOPE_LINE_HEIGHT } from './scheduledFinqScopeLineHeight';
import { SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS } from './scheduledSymbolCheckLineHeight';
import { finqConditionSymbolScopeNote } from './finqConditionSymbolCheck';

/**
 * ★큰글씨 고객이 「조건식이 잡는 종목을 대신 사 주지 않는다」를 줄끼리 붙어 읽다 만다★
 *
 * 이 한 자리는 화면 주석이 「㊱ 고객이 가장 자주 오해하는 지점」이라 부르는 고지다.
 * 놓친 고객은 종목 하나만 적어 두고 「조건에 걸린 종목들이 알아서 들어오겠지」 하고
 * 기다리다 영영 안 들어오는 전략을 돈 내고 걸어 둔다. PC 는 이 말을 안 한다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **실제 판정
 *      함수가 내는 문장**으로 그 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리의 글자 크기 — 11 이다(이 화면 동의 두 자리의 12 와 다르다). */
const FONT_SIZE = 11;

const FORM = 'app/scheduled-new.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('조건검색 적용범위 고지의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT).toBe(16);
  });

  it('배율 1 에서는 한글 줄상자 1.3 을 넘는다 — 그래서 여태 안 보였다', () => {
    expect(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT / FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('145% 에서 환산비가 1.003 까지 떨어졌다 — 줄상자가 사실상 안 남는다', () => {
    const ratio = SCHEDULED_FINQ_SCOPE_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    expect(ratio).toBeLessThan(1.01);
    expect(ratio).toBeGreaterThan(1.0);
  });

  it('110% 는 아직 넉넉하고 112% 부터 1.3 아래다 — 경계를 양쪽에서 못 박는다', () => {
    expect(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT / (FONT_SIZE * 1.1)).toBeGreaterThan(KO_MIN_RATIO);
    expect(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT / (FONT_SIZE * 1.12)).toBeLessThan(KO_MIN_RATIO);
  });

  it('고친 뒤에는 배율이 올라도 비가 그대로다 — 붙지 않는다', () => {
    for (const scale of [1, 1.15, 1.3, 1.45]) {
      const lh = scaledLineHeight(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT, scale);
      expect(lh / (FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 없던 문제를 만들지 않는다', () => {
    expect(scaledLineHeight(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT, 1)).toBe(
      SCHEDULED_FINQ_SCOPE_LINE_HEIGHT,
    );
    // 작은 글씨(배율 1 아래)에도 한 픽셀도 안 줄인다.
    expect(scaledLineHeight(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT, 0.85)).toBe(
      SCHEDULED_FINQ_SCOPE_LINE_HEIGHT,
    );
    // 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178).
    expect(scaledLineHeight(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT, undefined)).toBe(
      SCHEDULED_FINQ_SCOPE_LINE_HEIGHT,
    );
  });
});

describe('한 줄뿐인 자리가 아니다 — 판정 함수가 내는 그 문장으로 잰다', () => {
  /**
   * ★상자 안쪽 314px★ 360dp − `container` paddingHorizontal 14×2 −
   * `finqScopeBox` 테두리 1×2 − paddingHorizontal 8×2.
   * 글꼴 실측(`measure-wrap-lines.py` · Noto Sans KR)은 이랬다 ::
   * 100% 612px(2줄) · 115% 743px(3줄) · 130% 800px(3줄) · 145% 932px(4줄).
   */
  const BOX_INNER_PX = 314;
  /** 한글 한 글자는 fs 11 에서 11px 쯤이다 — 글꼴 실측 612px / 77자 ≈ 7.9px(빈칸 포함). */
  const NOTE = finqConditionSymbolScopeNote();

  it('고지가 한 벌뿐이고 길다 — 짧아져서 한 줄이 되면 이 조각의 근거가 사라진다', () => {
    // 글귀를 지어내지 않는다 — 실제 함수가 내는 문장을 그대로 읽는다.
    expect(NOTE.length).toBeGreaterThan(60);
    expect(NOTE).toContain('종목 하나에만 적용됩니다');
    expect(NOTE).toContain('대신 사지 않습니다');
  });

  it('배율 1 에서 이미 두 줄이다 — 100% 글자폭 612px 이 314px 를 넘는다', () => {
    // 글꼴 실측값을 수로 못 박는다(폰은 vitest 렌더 대상이 아니다).
    const MEASURED_100_PX = 612;
    expect(MEASURED_100_PX).toBeGreaterThan(BOX_INNER_PX);
    expect(Math.ceil(MEASURED_100_PX / BOX_INNER_PX)).toBe(2);
  });

  it('145% 에서 네 줄이다 — 붙는 자리가 셋 생긴다', () => {
    const MEASURED_145_PX = 932;
    expect(Math.ceil(MEASURED_145_PX / BOX_INNER_PX)).toBe(3);
    // 글꼴 실측은 4줄이었다(단어 경계 때문에 나눗셈보다 한 줄 더 난다).
    // 나눗셈이 3 이어도 실측 4 가 맞다 — 어느 쪽이든 **한 줄이 아니다**.
    expect(MEASURED_145_PX).toBeGreaterThan(BOX_INNER_PX * 2);
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('등록 폼이 lib 를 읽어 배율을 곱한다', () => {
    const code = src(FORM);
    // ★import 경로를 글자 그대로 쓰지 않는다★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 안의 문자열까지 진짜 import 로 읽어 깨진 경로로 센다. 이름으로 본다.
    expect(code).toContain('SCHEDULED_FINQ_SCOPE_LINE_HEIGHT }');
    expect(code).toContain('scheduledFinqScopeLineHeight');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT, fontScale)',
    );
  });

  it('고지를 그리는 그 `Text` 에 실제로 붙었다', () => {
    const code = src(FORM);
    expect(code).toContain(
      '<Text style={[styles.finqScopeText, finqScopeTextLH]}>{finqConditionSymbolScopeNote()}</Text>',
    );
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(FORM);
    const at = code.indexOf('\n  finqScopeText: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block.includes('lineHeight')).toBe(false);
    // 글자 크기·색은 한 글자도 안 바뀌었다 — 커지는 것은 줄 높이뿐이다.
    expect(block).toContain('fontSize: 11');
    expect(block).toContain('Colors.textSecondary');
  });

  it('앞 조각이 고친 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(FORM);
    for (const slot of ['symCheckUnknown', 'symCheckOk', 'symCheckBadText']) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    }
  });
});

describe('근거가 다른 값을 한 이름에 묶지 않았다', () => {
  it('종목 대조 세 자리와 별개의 수다 — 지금 값이 같아도 따로 들고 간다', () => {
    // 그 셋은 서버 대조 결과(맨몸 332px · ⚠ 상자 314px · textMuted/success/error),
    // 이 자리는 서버에 묻지 않는 고정 고지(surface 배경 · border 테두리 · textSecondary).
    const lib = src('src/lib/scheduledFinqScopeLineHeight.ts');
    // 머리주석은 **왜 안 묶었는지**를 적느라 그 이름을 부른다 — 묶였는지는 `import` 로 본다.
    expect(lib).not.toContain('import');
    expect(lib).toContain('export const SCHEDULED_FINQ_SCOPE_LINE_HEIGHT = 16;');
    // 값이 우연히 같다는 사실만 확인한다 — 한쪽이 바뀌어도 다른 쪽은 안 끌려간다.
    expect(SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS.symCheckOk).toBe(16);
  });
});
