import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_NO_ORDER_LINE_HEIGHT } from './scheduledNoOrderLineHeight';
import { SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT } from './scheduledInstAllDeadLineHeight';
import {
  LIVE_ORDER_BLOCKED_MARK,
  scheduledFormLiveOrderBlockedNotice,
} from './liveOrderBlockedNotice';

/**
 * ★큰글씨 고객이 「주문 전송만 안 된다」를 줄끼리 붙어 읽다 만다★
 *
 * 국내 선물·옵션 계좌를 골라도 이 화면은 **버튼을 하나도 막지 않는다**(등록도 조건
 * 감시·기록도 실제로 되므로 막으면 되는 일까지 못 하게 하는 것이 된다 — 화면 주석이
 * 그 이유를 적어 뒀다). 그래서 화면은 다른 자산군과 똑같아 보이고, **주문만 안
 * 나간다**는 사실을 말하는 줄은 이 한 자리뿐이다. 여기가 붙어 읽히면 고객은 주문이
 * 나갈 줄 알고 조건을 걸어 두고 기다리는데, 조건이 맞아도 체결내역에 아무것도 안 남는다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **화면이 실제로
 *      내는 문장**을 lib 에서 받아 그 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리의 글자 크기 — 11 이다(같은 화면 `instAllDead` 의 12 와 다르다). */
const FONT_SIZE = 11;

const FORM = 'app/scheduled-new.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('「주문 전송만 안 된다」 고지의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_NO_ORDER_LINE_HEIGHT).toBe(17);
  });

  it('배율 1 에서는 한글 줄상자 1.3 을 넘는다 — 그래서 여태 안 보였다', () => {
    expect(SCHEDULED_NO_ORDER_LINE_HEIGHT / FONT_SIZE).toBeCloseTo(1.5455, 3);
    expect(SCHEDULED_NO_ORDER_LINE_HEIGHT / FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('145% 에서 환산비가 1.066 까지 떨어졌다 — 줄상자가 사실상 안 남는다', () => {
    const ratio = SCHEDULED_NO_ORDER_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    expect(ratio).toBeLessThan(1.07);
    expect(ratio).toBeGreaterThan(1.06);
  });

  it('115% 는 아직 넉넉하고 119% 부터 1.3 아래다 — 경계를 양쪽에서 못 박는다', () => {
    expect(SCHEDULED_NO_ORDER_LINE_HEIGHT / (FONT_SIZE * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(SCHEDULED_NO_ORDER_LINE_HEIGHT / (FONT_SIZE * 1.19)).toBeLessThan(KO_MIN_RATIO);
  });

  it('고친 뒤에는 배율이 올라도 비가 그대로다 — 붙지 않는다', () => {
    for (const scale of [1, 1.15, 1.3, 1.45]) {
      const lh = scaledLineHeight(SCHEDULED_NO_ORDER_LINE_HEIGHT, scale);
      expect(lh / (FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 없던 문제를 만들지 않는다', () => {
    expect(scaledLineHeight(SCHEDULED_NO_ORDER_LINE_HEIGHT, 1)).toBe(
      SCHEDULED_NO_ORDER_LINE_HEIGHT,
    );
    // 작은 글씨(배율 1 아래)에도 한 픽셀도 안 줄인다.
    expect(scaledLineHeight(SCHEDULED_NO_ORDER_LINE_HEIGHT, 0.85)).toBe(
      SCHEDULED_NO_ORDER_LINE_HEIGHT,
    );
    // 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178).
    expect(scaledLineHeight(SCHEDULED_NO_ORDER_LINE_HEIGHT, undefined)).toBe(
      SCHEDULED_NO_ORDER_LINE_HEIGHT,
    );
  });
});

describe('한 줄뿐인 자리가 아니다 — 화면이 내는 그 문장으로 잰다', () => {
  /**
   * ★글이 서는 안쪽 폭 306px★ 360dp − `container` paddingHorizontal 14×2 −
   * `noOrderBox` paddingHorizontal 12×2 − borderWidth 1×2.
   * 글꼴 실측(`measure-wrap-lines.py` · Noto Sans KR)은 이랬다 ::
   * 100% 1198px(4~5줄) · 115% 1453px(5~6줄) · 130% 1564px(6줄) · 145% 1821px(7줄).
   */
  const INNER_PX = 306;

  /** 화면이 실제로 내는 문장 — 화면이 부르는 그 함수에서 그대로 받는다. */
  function noticeText(): string {
    const n = scheduledFormLiveOrderBlockedNotice('kr_futures');
    if (!n) throw new Error('국내 선물 계좌에 고지가 안 나온다');
    return `${n.mark} ${n.text}`;
  }

  it('고지가 한 벌뿐이고 길다 — 짧아져서 한 줄이 되면 이 조각의 근거가 사라진다', () => {
    const text = noticeText();
    expect(text.length).toBeGreaterThan(140);
    expect(text.startsWith(`${LIVE_ORDER_BLOCKED_MARK} `)).toBe(true);
    // 「주문이 안 나간다」로 끝내지 않고 「등록·감시는 된다」까지 갈라 말한다 — 그래서 길다.
    expect(text).toContain('등록과 조건 감시·기록은 실제로 되지만');
    expect(text).toContain('체결내역에도 아무것도 남지 않습니다');
  });

  it('국내 옵션도 같은 문장이다 — 두 자산군이 한 벌을 쓴다', () => {
    expect(scheduledFormLiveOrderBlockedNotice('kr_options')?.text).toBe(
      scheduledFormLiveOrderBlockedNotice('kr_futures')?.text,
    );
    // 주문이 나가는 자산군에는 이 상자가 아예 안 그려진다 — 잴 것도 0개다.
    expect(scheduledFormLiveOrderBlockedNotice('stock')).toBeNull();
  });

  it('배율 1 에서 이미 네 줄이 넘는다 — 100% 글자폭 1198px 이 306px 를 넘는다', () => {
    // 글꼴 실측값을 수로 못 박는다(폰은 vitest 렌더 대상이 아니다).
    const MEASURED_100_PX = 1198;
    expect(MEASURED_100_PX).toBeGreaterThan(INNER_PX * 3);
    expect(Math.ceil(MEASURED_100_PX / INNER_PX)).toBe(4);
  });

  it('145% 에서 일곱 줄이다 — 붙는 자리가 여섯 생긴다', () => {
    const MEASURED_145_PX = 1821;
    // 나눗셈으로는 여섯이고, 빈칸 단위로 끊은 글꼴 실측은 **7줄** 이었다.
    expect(Math.ceil(MEASURED_145_PX / INNER_PX)).toBe(6);
    expect(MEASURED_145_PX).toBeGreaterThan(INNER_PX * 5);
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('등록 폼이 lib 를 읽어 배율을 곱한다', () => {
    const code = src(FORM);
    // ★import 경로를 글자 그대로 쓰지 않는다★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 안의 문자열까지 진짜 import 로 읽어 깨진 경로로 센다. 이름으로 본다.
    expect(code).toContain('SCHEDULED_NO_ORDER_LINE_HEIGHT }');
    expect(code).toContain('scheduledNoOrderLineHeight');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_NO_ORDER_LINE_HEIGHT, fontScale)',
    );
  });

  it('고지를 그리는 그 `Text` 에 실제로 붙었다', () => {
    const code = src(FORM);
    expect(code).toContain('<Text style={[styles.noOrderText, noOrderTextLH]}>');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(FORM);
    const at = code.indexOf('\n  noOrderText: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block.includes('lineHeight')).toBe(false);
    // 글자 크기·색은 한 글자도 안 바뀌었다 — 커지는 것은 줄 높이뿐이다.
    expect(block).toContain('fontSize: 11');
    expect(block).toContain('Colors.warning');
  });

  it('상자 안쪽 폭의 근거가 그대로다 — 폭이 바뀌면 위 줄 수를 다시 세어야 한다', () => {
    const code = src(FORM);
    expect(code).toContain(
      'container: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: 14 }',
    );
    const at = code.indexOf('\n  noOrderBox: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block).toContain('paddingHorizontal: 12');
    expect(block).toContain('borderWidth: 1');
  });

  it('[등록] 을 막지 않는다는 규약이 그대로다 — 이 줄은 사실을 적을 뿐이다', () => {
    const code = src(FORM);
    // 고지는 `noOrderNotice` 가 있을 때만 그려지고, 그 값이 버튼 `disabled` 에 안 쓰인다.
    expect(code).toContain('{noOrderNotice ? (');
    expect(/disabled=\{[^}]*noOrderNotice/.test(code)).toBe(false);
  });
});

describe('근거가 다른 값을 한 이름에 묶지 않았다', () => {
  it('같은 폼의 `instAllDead` 와 별개의 수다 — 글자 크기도 폭도 다르다', () => {
    const lib = src('src/lib/scheduledNoOrderLineHeight.ts');
    // 머리주석은 **왜 안 묶었는지**를 적느라 그 이름을 부른다 — 묶였는지는 `import` 로 본다.
    expect(lib).not.toContain('import');
    expect(lib).toContain('export const SCHEDULED_NO_ORDER_LINE_HEIGHT = 17;');
    // 그쪽은 fs 12 / lh 18 · 상자 없음 · 폭 304px 다. 한쪽이 바뀌어도 안 끌려간다.
    expect(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT).toBe(18);
    expect(SCHEDULED_NO_ORDER_LINE_HEIGHT).not.toBe(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT);
  });

  it('같은 문구를 쓰는 전략마켓 상세와도 묶지 않았다 — fs 10 이고 문장이 다르다', () => {
    const mkt = src('app/marketplace-detail.tsx');
    expect(mkt).toContain('marketplaceLiveOrderBlockedNotice');
    // 아직 안 고친 자리다(BACKLOG `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁴¹` 아래 줄) — 여기서 같이 끌고 가지 않는다.
    expect(mkt).not.toContain('SCHEDULED_NO_ORDER_LINE_HEIGHT');
  });
});
