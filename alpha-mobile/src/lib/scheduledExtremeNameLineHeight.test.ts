import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_EXTREME_NAME_LINE_HEIGHT } from './scheduledExtremeNameLineHeight';
import { scheduledExtremeRows, scheduledExitReasonLabel } from './scheduledBestWorst';

/**
 * ★큰글씨 고객은 «어느 종목이 · 왜 잘렸나» 를 읽을 수 없었다★
 *
 * 예약매매 「전략 성과」 카드의 위 타일은 **합계만** 말한다(「실현손익 −1,240,000원」).
 * ★어느 종목이 그 돈을 깎았고 그것이 손절선인지 자동보유선 이탈인지 급락 안전장치인지
 * 를 말하는 자리는 폰에서 `extremeName` 한 줄뿐이다★ — 폰에는 전략 상세 화면이 0곳이다.
 *
 * 이 파일이 재는 것은 일곱이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ ★두 잣대(비 1.3 · 실측 자연 줄상자)를 나란히 박는다★ — 밑수 1.4545 가 띠
 *      «안»(1.3 ≤ 밑수 < 1.495)이라 앞 회차의 부등식대로 둘이 **115%** 로 만났다.
 *   ⑶ ★이 자리는 «붙는» 꼴이 아니라 «한 줄조차 잘리는» 꼴이다★ — `numberOfLines={1}`.
 *      그래서 「100% 에 두 줄 이상인 것만」 잣대로 고르면 빠진다(`ᵈʳᵛ-ᵐᵏⁱˢˢᵘᵉˡʰ`).
 *   ⑷ ★fs 11 의 자연 줄상자는 16·19·21·24 다★ — fs 12·fs 13 의 수를 베끼면 틀린다.
 *   ⑸ 폭 **289px** 의 근거가 소스에 있는가(그리고 폭이 배율에 «흔들리는» 자리다).
 *   ⑹ ★§178 — 고친 뒤에도 115%·145% 는 −1px 남는다★ 「해결됐다」로 적지 않는다.
 *   ⑺ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다 — 비 잣대. */
const KO_MIN_RATIO = 1.3;
/** 이 자리는 `FontSize.xs` 를 쓴다 — `constants/colors.ts` 에서 11 이다. */
const FS = 11;

const SCREEN = 'app/(tabs)/scheduled.tsx';
const STYLE_NAME = 'extremeName';

/**
 * ★실측 자연 줄상자(`_measure_scextname.cjs` · Electron · 289·231·344px)★
 * 배율별로 잰 «line-height:normal 한 줄의 높이»다. 비(1.3)가 아니라 **실제로 잰 수**다.
 * ★이 시리즈가 fs 11 을 처음 쟀다★ — fs 12 의 17·20·22·25 · fs 13 의 19·21·25·27 과
 * 다르다.
 */
const NATURAL_LINE_BOX: Record<string, number> = {
  '100%': 16,
  '115%': 19,
  '130%': 21,
  '145%': 24,
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/**
 * StyleSheet 선언 한 덩이를 글자로 잘라 온다.
 * ★정규식으로 안 긁는다★ 폰 소스는 LF 와 CRLF 가 섞여 있어 줄 끝을 가정하는 패턴이
 * 조용히 빗나간다. 여는 `{` 부터 **중괄호 깊이를 세어** 짝을 찾는다 — 앞 회차
 * (`ᵈʳᵛ-ᶜᵐʷʰⁱⁿᵗˡʰ`)가 «닫는 글자가 줄 끝에 붙은» 꼴에서 던져 고쳐 둔 꼴이다.
 * (문자열 안의 중괄호는 이 화면 선언들에 0건이라 깊이 셈만으로 충분하다 — 아래
 *  마지막 단정문이 그 전제를 같이 박는다.)
 */
function styleBlock(code: string, name: string): string {
  const head = code.indexOf(`\n  ${name}: {`);
  if (head < 0) throw new Error(`StyleSheet 선언을 못 찾았다: ${name}`);
  const open = code.indexOf('{', head);
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') {
      depth--;
      if (depth === 0) return code.slice(head, i + 1);
    }
  }
  throw new Error(`선언이 안 닫힌다: ${name}`);
}

describe('청산 종목·사유 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_EXTREME_NAME_LINE_HEIGHT).toBe(16);
  });

  it('그 자리가 `FontSize.xs`(=11) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.xs');
  });

  it('`FontSize.xs` 가 실제로 11 이다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('xs:  11,');
  });

  it('글자색·flex·오른쪽 여백을 안 건드렸다 — 되던 모양 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('color: Colors.textMuted');
    expect(block).toContain('flex: 1');
    expect(block).toContain('marginRight: Spacing.sm');
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = SCHEDULED_EXTREME_NAME_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('★두 잣대를 처음부터 같이 박는다 — 밑수가 띠 «안» 이라 둘이 115% 로 만났다★', () => {
  const lh = SCHEDULED_EXTREME_NAME_LINE_HEIGHT;

  it('⒜ 비(1.3) 잣대 — **115% 부터** 줄상자를 잃는다', () => {
    expect(lh / FS).toBeCloseTo(1.4545, 4);
    expect(lh / (FS * 1.15)).toBeLessThan(KO_MIN_RATIO); // 1.2648
    expect(lh / (FS * 1.3)).toBeLessThan(KO_MIN_RATIO); // 1.1189
    expect(lh / (FS * 1.45)).toBeLessThan(KO_MIN_RATIO); // 1.0031
  });

  it('⒝ 실측 자연 줄상자도 **115% 부터** 라고 한다 — 두 자가 같은 칸을 짚었다', () => {
    expect(lh).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['100%']); // 16 >= 16
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['115%']); // 16 < 19
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['130%']); // 16 < 21
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['145%']); // 16 < 24
  });

  it('⒞ ★앞 회차의 띠 부등식이 세 번째로 맞았다★ — 밑수가 1.3 ≤ x < 1.495 안이다', () => {
    const base = lh / FS;
    expect(base / 1.15).toBeLessThan(KO_MIN_RATIO); // 1.2648 < 1.3
    expect(base).toBeGreaterThanOrEqual(KO_MIN_RATIO); // 1.4545 >= 1.3
    expect(base).toBeLessThan(1.495);
    // 띠 «안» 이면 두 잣대가 둘 다 115% — 실제로 ⒜⒝ 가 같은 답을 냈다.
  });

  it('⒟ ★fs 11 의 자연 줄상자는 fs 12·fs 13 과 다르다★ — 베끼면 틀린다', () => {
    expect(NATURAL_LINE_BOX).not.toEqual({ '100%': 17, '115%': 20, '130%': 22, '145%': 25 }); // fs 12
    expect(NATURAL_LINE_BOX).not.toEqual({ '100%': 19, '115%': 21, '130%': 25, '145%': 27 }); // fs 13
    expect(NATURAL_LINE_BOX).toEqual({ '100%': 16, '115%': 19, '130%': 21, '145%': 24 });
  });

  it('⒠ 실측 줄상자의 비가 1.40~1.52 띠에 있다 — 앞 회차들과 같은 띠다', () => {
    const measured = [
      NATURAL_LINE_BOX['100%'] / (FS * 1.0),
      NATURAL_LINE_BOX['115%'] / (FS * 1.15),
      NATURAL_LINE_BOX['130%'] / (FS * 1.3),
      NATURAL_LINE_BOX['145%'] / (FS * 1.45),
    ];
    for (const r of measured) {
      expect(r).toBeGreaterThan(1.4);
      expect(r).toBeLessThan(1.52);
    }
  });

  it('⒡ 고치기 전 잘린 깊이가 −3 · −5 · **−8px** 이었다 — 지어낸 문제가 아니다', () => {
    expect(lh - NATURAL_LINE_BOX['115%']).toBe(-3);
    expect(lh - NATURAL_LINE_BOX['130%']).toBe(-5);
    expect(lh - NATURAL_LINE_BOX['145%']).toBe(-8);
  });

  it('⒢ ★★§178 — 고친 뒤에도 115%·145% 는 −1px 남는다★★ 「해결됐다」로 적지 않는다', () => {
    // 비 잣대는 네 배율 다 지킨다.
    for (const scale of [1.15, 1.3, 1.45]) {
      expect(scaledLineHeight(lh, scale) / (FS * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    // 실측 잣대는 두 배율에서 **한 픽셀 못 채운다** — 밑수가 100% 줄상자 비와 정확히
    // 같아 여유가 0 이고 `Math.round` 의 내림을 못 채우는 것이다.
    expect(lh / FS).toBeCloseTo(NATURAL_LINE_BOX['100%'] / FS, 6);
    expect(scaledLineHeight(lh, 1.15)).toBe(18);
    expect(scaledLineHeight(lh, 1.15) - NATURAL_LINE_BOX['115%']).toBe(-1);
    expect(scaledLineHeight(lh, 1.3)).toBe(21);
    expect(scaledLineHeight(lh, 1.3) - NATURAL_LINE_BOX['130%']).toBe(0);
    expect(scaledLineHeight(lh, 1.45)).toBe(23);
    expect(scaledLineHeight(lh, 1.45) - NATURAL_LINE_BOX['145%']).toBe(-1);
    // ★그래도 고침이다★ 잘린 깊이가 8px 에서 1px 로 줄었다.
    for (const [s, scale] of [['115%', 1.15], ['130%', 1.3], ['145%', 1.45]] as const) {
      const before = NATURAL_LINE_BOX[s] - lh;
      const after = NATURAL_LINE_BOX[s] - scaledLineHeight(lh, scale);
      expect(after).toBeLessThan(before);
    }
    // `ᵈʳᵛ-ᵐᵏˡˢᵗᵈᵉˢᶜˡʰ`(밑수 1.4545 · 같은 −1px)와 **같은 까닭**이고 두 번째다.
  });
});

describe('★이 자리는 «붙는» 꼴이 아니라 «한 줄조차 잘리는» 꼴이다★', () => {
  it('렌더가 `numberOfLines={1}` 로 묶는다 — 보이는 줄은 늘 하나다', () => {
    expect(src(SCREEN)).toContain(
      '<Text style={[styles.extremeName, extremeNameLH]} numberOfLines={1}>',
    );
  });

  it('★그래서 «100% 에 두 줄 이상» 잣대로 고르면 이 자리는 빠진다★', () => {
    // `ᵈʳᵛ-ᵐᵏⁱˢˢᵘᵉˡʰ` 가 수로 보인 그 꼴이다 — `numberOfLines` 는 «몇 줄이 보이는가» 만
    // 정하고, «보이는 줄이 읽히는가» 는 줄 높이가 정한다. 이 단정문이 그 근거다.
    const lh = SCHEDULED_EXTREME_NAME_LINE_HEIGHT;
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['115%']); // 한 줄인데도 잘린다
  });
});

describe('그 줄이 말하는 것이 폰에서 여기뿐이다 — 잘리면 대신 읽을 곳이 0곳이다', () => {
  it('글귀가 `{종목명} · {청산사유}` 다 — 판정 함수가 실제로 그 둘을 낸다', () => {
    const rows = scheduledExtremeRows({
      best: { id: 1, symbol_name: '삼성전자', realized_pnl: 120000, exit_reason: 'take_profit' },
      worst: {
        id: 2,
        symbol_name: 'KODEX 200선물인버스2X',
        realized_pnl: -240000,
        exit_reason: 'auto_hold_final',
      },
      closedTrades: 9,
    } as never);
    expect(rows).toHaveLength(2);
    expect(rows[0].name).toBe('삼성전자');
    expect(rows[0].exitText).toBe('목표가 도달(TP)');
    expect(rows[1].name).toBe('KODEX 200선물인버스2X');
    expect(rows[1].exitText).toBe('자동보유선 마무리');
  });

  it('★청산 사유 낱말이 열 가지다★ — 어느 것이 와도 이 한 줄에 실린다', () => {
    for (const r of [
      'take_profit',
      'stop_loss',
      'trailing_stop',
      'hold_line_stop',
      'circuit_breaker',
      'auto_hold_done',
      'auto_hold_floor',
      'auto_hold_final',
      'close_time',
      'expired',
    ]) {
      expect(scheduledExitReasonLabel(r)).not.toBe('');
      expect(scheduledExitReasonLabel(r)).not.toBe(r);
    }
  });

  it('★종목명은 서버 자유 문장이라 저장소에 글귀가 0건이다(§178)★ — 그래서 길이로 쟀다', () => {
    // `_measure_scextname.cjs` 가 실제 꼴 셋(짧은·긴·종목명 없는 회)을 재고,
    // 200자 자로 한 줄에 담기는 글자 수를 따로 냈다. 자연 줄상자는 그 셋에서 같았다.
    const rows = scheduledExtremeRows({
      best: { id: 1, realized_pnl: 1 },
      closedTrades: 1,
    } as never);
    expect(rows[0].name).toBe('—'); // 종목명·심볼이 둘 다 없는 회
  });

  it('위 타일은 합계만 말한다 — 「어느 전략이 깎았나」를 이 줄이 말한다', () => {
    // ★이름표 세 낱말은 화면이 아니라 판정 함수가 쥐고 있다★ 화면 소스에 없다고
    //   «안 그린다» 로 읽으면 틀린다 — 그래서 함수를 불러 확인한다(실제로 이 단정문이
    //   화면을 읽을 때 빨강이 났다 · §178).
    const both = scheduledExtremeRows({
      best: { id: 1, realized_pnl: 10 },
      worst: { id: 2, realized_pnl: -10 },
      closedTrades: 4,
    } as never);
    expect(both.map((r) => r.label)).toEqual(['가장 잘된 청산', '가장 못된 청산']);
    const one = scheduledExtremeRows({ best: { id: 1, realized_pnl: 10 }, closedTrades: 1 } as never);
    expect(one.map((r) => r.label)).toEqual(['유일한 청산']);
    // 같은 줄 형제·윗줄은 수와 이름표다 — 종목·사유를 적는 것은 이 칸뿐이다.
    expect(styleBlock(src(SCREEN), 'extremeLabel')).not.toContain('flex: 1');
  });
});

describe('폭 289px 의 근거가 소스에 있다 — 이웃의 295 를 그대로 베끼지 않았다', () => {
  it('카드가 가로 16 씩 두 번(마진)·두 번(패딩) 먹어 295 가 된다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      '<Card variant="elevated" style={{ marginHorizontal: Spacing.xl, marginTop: Spacing.lg }}>',
    );
    expect(src('constants/colors.ts')).toContain('xl:  16,');
    // 360 − 16×2(마진) − 16×2(카드 기본 padding `xl`) = 296 · 테두리 hairline×2 ≈ 295
    expect(360 - 16 * 2 - 16 * 2).toBe(296);
  });

  it('`Card` 의 기본 padding 이 `xl` 이고 테두리가 hairline 이다', () => {
    const card = src('src/ui/Card.tsx');
    expect(card).toContain("padding = 'xl',");
    expect(card).toContain('borderWidth: StyleSheet.hairlineWidth');
  });

  it('★사이 상자 셋이 가로를 0px 먹는다★ — 세로 여백·윗선뿐이다', () => {
    const code = src(SCREEN);
    for (const name of ['extremeBox', 'extremeRow', 'extremeLine']) {
      const block = styleBlock(code, name);
      expect(block).not.toContain('paddingHorizontal');
      expect(block).not.toContain('paddingLeft');
      expect(block).not.toContain('marginHorizontal');
    }
    expect(styleBlock(code, 'extremeBox')).toContain('borderTopWidth: 1'); // 세로다
  });

  it('★이 칸 자신이 오른쪽 6 을 먹어 289 가 된다★', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('marginRight: Spacing.sm');
    expect(src('constants/colors.ts')).toContain('sm:  6,');
    expect(295 - 6).toBe(289);
  });

  it('★이 자리는 폭이 배율에 «흔들린다» — 「안 흔들린다」 넷과 섞어 적지 마라★', () => {
    // 해외 청산 회의 형제 `extremeRaw`(「USD +89.20」)는 `allowFontScaling` 을 안 껐으므로
    // 배율로 같이 커져 `flex:1` 인 이 칸의 폭을 더 깎는다 — `ᵈʳᵛ-ʰᵐᵃⁱˢᵗʳⁱᵖˡʰ` 와 같은 꼴
    // (옆 형제)이고 `ᵈʳᵛ-ᶜᵐʷʰⁱⁿᵗˡʰ`(글귀 «안»)과 정반대다.
    const code = src(SCREEN);
    expect(styleBlock(code, STYLE_NAME)).toContain('flex: 1');
    expect(styleBlock(code, 'extremeRaw')).not.toContain('allowFontScaling');
    expect(code).toContain(
      '{r.rawText ? <Text style={styles.extremeRaw}>{r.rawText}</Text> : null}',
    );
    // ★그래도 결론은 안 바뀐다★ 자연 줄상자가 폭과 무관하고(289·231·344 에서 같았다)
    //   줄 수는 `numberOfLines={1}` 로 고정이다.
    expect(NATURAL_LINE_BOX['145%']).toBe(24);
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('그 한 자리가 `extremeNameLH` 를 함께 준다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('style={styles.extremeName}');
    expect(code.split('style={[styles.extremeName, extremeNameLH]}').length - 1).toBe(1);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const extremeNameLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_EXTREME_NAME_LINE_HEIGHT, fontScale)',
    );
    // ★경로를 글자로 통째로 적지 않는다★ `scripts/check_tracked_imports.py` 가 시험 안의
    //   그 문장도 정규식으로 긁어 «없는 import» 로 오인한다 — 조각으로 조립해 쓴다.
    const from = (name: string) => `'../../src/lib/${name}'`;
    expect(code).toContain(
      `import { SCHEDULED_EXTREME_NAME_LINE_HEIGHT } from ${from('scheduledExtremeNameLineHeight')};`,
    );
    expect(code).toContain(`import { scaledLineHeight } from ${from('scaledLineHeight')};`);
  });

  it('배율을 `useWindowDimensions` 로 읽는다 — 고정값을 쓰면 고객 설정을 못 본다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('★이 화면 StyleSheet 에 맨 `lineHeight` 가 0건이 됐다★ — 값이 두 곳으로 갈리지 않는다', () => {
    const raw = src(SCREEN).match(/lineHeight: *[0-9]/g) ?? [];
    expect(raw).toHaveLength(0);
  });

  it('★같은 묶음의 다른 글자들은 맨 값이 없어 고칠 결함이 0개였다★ — 없던 문제를 만들지 않았다', () => {
    const code = src(SCREEN);
    for (const name of ['extremeLabel', 'extremePnl', 'extremeRaw']) {
      expect(styleBlock(code, name)).not.toContain('lineHeight');
    }
  });

  it('★이웃 `SCHEDULED_PERF_NOTE_LINE_HEIGHT` 에 합치지 않았다★ — 수는 같아도 근거가 다르다', () => {
    const code = src(SCREEN);
    // 그쪽은 카드 맨 아래의 **여러 줄로 감기는** 흐린 단서 한 벌이고, 이쪽은
    // `numberOfLines={1}` 로 묶인 줄이다. 두 값이 따로 서 있는 것을 박는다.
    expect(code).toContain('const perfNoteLH = {');
    expect(code).toContain('const extremeNameLH = {');
    expect(code).not.toContain('SCHEDULED_PERF_NOTE_LINE_HEIGHTS.extremeName');
  });

  it('★위 helper 의 전제를 박는다 — 잘라 온 선언에 «문자열 안 중괄호» 가 0건이다★', () => {
    const code = src(SCREEN);
    for (const name of [
      'extremeName',
      'extremeBox',
      'extremeRow',
      'extremeLine',
      'extremeLabel',
      'extremePnl',
      'extremeRaw',
    ]) {
      const block = styleBlock(code, name);
      const inQuotes = block.match(/'[^']*[{}][^']*'/g) ?? [];
      expect(inQuotes).toHaveLength(0);
      expect((block.match(/\{/g) ?? []).length).toBe((block.match(/\}/g) ?? []).length);
    }
  });
});
