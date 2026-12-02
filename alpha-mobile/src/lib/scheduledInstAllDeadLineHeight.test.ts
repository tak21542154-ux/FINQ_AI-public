import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT } from './scheduledInstAllDeadLineHeight';
import { SCHEDULED_CONSENT_LINE_HEIGHTS } from './scheduledConsentLineHeight';
import { DEAD_INSTANCE_MARK } from './deadInstanceNotice';

/**
 * ★큰글씨 고객이 「왜 계좌가 하나도 안 눌리는가」를 줄끼리 붙어 읽다 만다★
 *
 * 이 화면은 연동 안 된 증권사 계좌를 **목록에서 빼지 않는다**(화면 주석이 그 이유를
 * 적어 뒀다). 그래서 칩은 여러 개 보이는데 아무것도 안 눌린다 — 왜 안 눌리는지와
 * 어디로 가면 되는지를 말하는 줄은 **이 한 자리뿐**이다. 여기가 붙어 읽히면 고객은
 * 화면을 고장으로 읽고, 돈을 내고도 예약매매를 한 건도 못 건다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **화면이 실제로
 *      내는 문장**을 소스에서 읽어 그 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리의 글자 크기 — 12 다(같은 화면 ⚠️ 상자들의 11 과 다르다). */
const FONT_SIZE = 12;

const FORM = 'app/scheduled-new.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('「고를 수 있는 계좌가 없다」 사유의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT).toBe(18);
  });

  it('배율 1 에서는 한글 줄상자 1.3 을 넘는다 — 그래서 여태 안 보였다', () => {
    expect(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT / FONT_SIZE).toBeCloseTo(1.5, 5);
    expect(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT / FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('145% 에서 환산비가 1.034 까지 떨어졌다 — 줄상자가 사실상 안 남는다', () => {
    const ratio = SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    expect(ratio).toBeLessThan(1.04);
    expect(ratio).toBeGreaterThan(1.03);
  });

  it('115% 는 아직 넉넉하고 116% 부터 1.3 아래다 — 경계를 양쪽에서 못 박는다', () => {
    expect(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT / (FONT_SIZE * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT / (FONT_SIZE * 1.16)).toBeLessThan(KO_MIN_RATIO);
  });

  it('고친 뒤에는 배율이 올라도 비가 그대로다 — 붙지 않는다', () => {
    for (const scale of [1, 1.15, 1.3, 1.45]) {
      const lh = scaledLineHeight(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT, scale);
      expect(lh / (FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 없던 문제를 만들지 않는다', () => {
    expect(scaledLineHeight(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT, 1)).toBe(
      SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT,
    );
    // 작은 글씨(배율 1 아래)에도 한 픽셀도 안 줄인다.
    expect(scaledLineHeight(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT, 0.85)).toBe(
      SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT,
    );
    // 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178).
    expect(scaledLineHeight(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT, undefined)).toBe(
      SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT,
    );
  });
});

describe('한 줄뿐인 자리가 아니다 — 화면이 내는 그 문장으로 잰다', () => {
  /**
   * ★글이 서는 안쪽 폭 304px★ 360dp − `container` paddingHorizontal 14×2 −
   * `instAllDead` 자신의 paddingHorizontal 14×2. 상자가 없어 그 사이에 다른 가로
   * 여백이 없다(JSX 로 확인했다 — `container` 바로 아래 형제다).
   * 글꼴 실측(`measure-wrap-lines.py` · Noto Sans KR)은 이랬다 ::
   * 100% 922px(4줄) · 115% 1078px(4줄) · 130% 1255px(5줄) · 145% 1331px(5줄).
   */
  const INNER_PX = 304;

  /** 화면이 실제로 내는 문장을 소스에서 읽는다 — 글귀를 지어내지 않는다. */
  function reasonText(): string {
    const code = src(FORM);
    const at = code.indexOf('{DEAD_INSTANCE_MARK} 계좌가 모두');
    if (at < 0) throw new Error('사유 문장을 소스에서 못 찾았다');
    const end = code.indexOf('</Text>', at);
    // JSX 는 줄바꿈+들여쓰기를 빈칸 하나로 접는다 — 그리는 문장 그대로 만든다.
    const body = code.slice(at + '{DEAD_INSTANCE_MARK}'.length, end);
    return `${DEAD_INSTANCE_MARK}${body}`.replace(/\s+/g, ' ').trim();
  }

  it('사유가 한 벌뿐이고 길다 — 짧아져서 한 줄이 되면 이 조각의 근거가 사라진다', () => {
    const text = reasonText();
    expect(text.length).toBeGreaterThan(90);
    expect(text).toContain('예약 매매를 등록할 수 없습니다');
    // 「왜 안 되는가」로 끝내지 않고 「어디로 가면 되는가」까지 말한다 — 그래서 길다.
    expect(text).toContain('인스턴스 탭에서');
  });

  it('배율 1 에서 이미 네 줄이다 — 100% 글자폭 922px 이 304px 를 넘는다', () => {
    // 글꼴 실측값을 수로 못 박는다(폰은 vitest 렌더 대상이 아니다).
    const MEASURED_100_PX = 922;
    expect(MEASURED_100_PX).toBeGreaterThan(INNER_PX * 3);
    expect(Math.ceil(MEASURED_100_PX / INNER_PX)).toBe(4);
  });

  it('145% 에서 다섯 줄이다 — 붙는 자리가 넷 생긴다', () => {
    const MEASURED_145_PX = 1331;
    expect(Math.ceil(MEASURED_145_PX / INNER_PX)).toBe(5);
    expect(MEASURED_145_PX).toBeGreaterThan(INNER_PX * 4);
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('등록 폼이 lib 를 읽어 배율을 곱한다', () => {
    const code = src(FORM);
    // ★import 경로를 글자 그대로 쓰지 않는다★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 안의 문자열까지 진짜 import 로 읽어 깨진 경로로 센다. 이름으로 본다.
    expect(code).toContain('SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT }');
    expect(code).toContain('scheduledInstAllDeadLineHeight');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT, fontScale)',
    );
  });

  it('사유를 그리는 그 `Text` 에 실제로 붙었다', () => {
    const code = src(FORM);
    expect(code).toContain('<Text style={[styles.instAllDead, instAllDeadLH]}>');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(FORM);
    const at = code.indexOf('\n  instAllDead: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block.includes('lineHeight')).toBe(false);
    // 글자 크기·색·여백은 한 글자도 안 바뀌었다 — 커지는 것은 줄 높이뿐이다.
    expect(block).toContain('fontSize: 12');
    expect(block).toContain('Colors.warning');
    expect(block).toContain('paddingHorizontal: 14');
  });

  it('죽은 계좌를 목록에서 빼지 않는다는 규약이 그대로다 — 그래서 이 줄이 필요하다', () => {
    const code = src(FORM);
    expect(code).toContain('instances.length > 0 && liveInstances.length === 0');
  });
});

describe('근거가 다른 값을 한 이름에 묶지 않았다', () => {
  it('동의 두 자리와 별개의 수다 — 지금 값이 같아도 따로 들고 간다', () => {
    // 그쪽은 돈이 나가기 전 읽는 **서버 문서**이고(`consentBox` 안 · 폭이 다르다),
    // 이 자리는 서버에 묻지 않는 **화면 자신의 판정**이다(상자 없음 · warning · 304px).
    const lib = src('src/lib/scheduledInstAllDeadLineHeight.ts');
    // 머리주석은 **왜 안 묶었는지**를 적느라 그 이름을 부른다 — 묶였는지는 `import` 로 본다.
    expect(lib).not.toContain('import');
    expect(lib).toContain('export const SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT = 18;');
    // 값이 우연히 같다는 사실만 확인한다 — 한쪽이 바뀌어도 다른 쪽은 안 끌려간다.
    expect(SCHEDULED_CONSENT_LINE_HEIGHTS.consentText).toBe(18);
  });
});
