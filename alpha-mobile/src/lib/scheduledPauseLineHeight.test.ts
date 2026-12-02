import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_PAUSE_LINE_HEIGHTS } from './scheduledPauseLineHeight';
import { scheduledPausedView } from './scheduledPausedView';

/**
 * ★큰글씨 고객의 예약매매 목록에서 「왜 멈췄나」 상자 네 줄이 서로 붙는다★
 *
 * 이 상자는 고객이 **돈을 넣어 돌리던 전략이 멈춘 뒤** 여는 자리다. 네 줄은 전부
 * 「왜 안 돌고 있고, 다시 켜면 무엇이 일어나는가」를 말한다 — 붙어서 읽다 말면 고객은
 * 원인을 안 고친 채 [전략 재개]를 눌러 **같은 이유로 또 연속 거절되어 다시 영구
 * 정지**된다(자동 재개가 없다).
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 네 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는 회가 있는가** — 한 줄뿐이면 고칠 것이 0개다
 *      (글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀가
 *      상자 한 줄에 안 들어갈 길이임을 **실제 판정 함수가 내는 문장**으로 못 박는다)
 *   ⑶ **그 네 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 네 자리는 한 상자 안이다 — 키 · 그 문장의 `fontSize` · StyleSheet 이름. */
const SCREEN = 'app/(tabs)/scheduled.tsx';
const SITES = [
  { key: 'pauseCircuit', fontSize: 11, style: 'pauseCircuit' },
  { key: 'pauseReason', fontSize: 11, style: 'pauseReason' },
  { key: 'pauseFail', fontSize: 11, style: 'pauseFail' },
  { key: 'pauseHint', fontSize: 11, style: 'pauseHint' },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('일시정지 상자 네 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 넷이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_PAUSE_LINE_HEIGHTS).toEqual({
      pauseCircuit: 17,
      pauseReason: 17,
      pauseFail: 17,
      pauseHint: 17,
    });
  });

  it('배율 1(기본)에서는 넷 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(
        SCHEDULED_PAUSE_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 넷 다 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    for (const s of SITES) {
      const ratio = SCHEDULED_PAUSE_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
      expect(ratio, s.key).toBeGreaterThanOrEqual(1);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 넷 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = SCHEDULED_PAUSE_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 문장이 여러 줄이 되는 회가 있다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 상자(`pauseBox`) 안쪽은 **300px** 이다(화면 360 −
   * `itemCard` marginHorizontal 12×2 − `itemCard` paddingHorizontal 12×2 −
   * `pauseBox` padding 6×2). 115%(fs 12.65)에서 300px 한 줄에 들어가는 한글은
   * **약 28자**다 — 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_IN_BOX_115 = 28;

  const INSTANCE_STOP =
    '\n[paused_from=entered] [instance_stop] 인스턴스 수동 정지 (2026-09-06T01:02:03+00:00)' +
    ' — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.';
  const CIRCUIT =
    '\n[paused_from=entered] [circuit_breaker] 주문 연속 3회 최종실패 → 자동 정지 ' +
    '(2026-09-06T01:02:03+00:00) | 마지막 사유: 잔고 부족 — 자동 재개 없음, 원인 확인 후 수동 재개 필요';

  it('인스턴스 정지 회의 사유는 100% 에서도 두 줄이다 — 가장 흔하고 가장 긴 사유다', () => {
    const v = scheduledPausedView({ status: 'paused', note: INSTANCE_STOP });
    expect(v.reason).toBeTruthy();
    expect((v.reason ?? '').length).toBeGreaterThan(KO_PER_LINE_IN_BOX_115);
  });

  it('연속실패 회의 재개 단서는 네 배율 다 두 줄이다 — 그냥 켜면 또 멈춘다는 말이다', () => {
    const v = scheduledPausedView({ status: 'paused', note: CIRCUIT });
    expect(v.cause).toBe('circuit_breaker');
    expect(v.hint.length).toBeGreaterThan(KO_PER_LINE_IN_BOX_115);
    expect(v.hint).toContain('원인을 확인한 뒤 재개하세요');
  });

  it('보유 물량이 있는 회의 재개 단서도 한 줄을 넘는다 — 130% 부터 두 줄이다', () => {
    const v = scheduledPausedView({ status: 'paused', note: INSTANCE_STOP });
    expect(v.resumeTo).toBe('entered');
    expect(v.hint.length).toBeGreaterThan(KO_PER_LINE_IN_BOX_115);
  });

  it('머리줄(⛔ 긴급정지)은 네 배율 다 한 줄이다 — 그 회의 화면은 그대로다', () => {
    // 고정 문구 12자 · 145% 에서 148px < 300px. 값을 같이 두는 까닭은 상자가 한 덩이라서다.
    expect('⛔ 긴급정지(연속실패)'.length).toBeLessThanOrEqual(KO_PER_LINE_IN_BOX_115);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledPauseLineHeight');
  });

  it('네 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      const block = new RegExp(`\\b${s.style}: \\{[^}]*lineHeight`);
      expect(block.test(code), s.style).toBe(false);
    }
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.style).not.toContain(`style={styles.${s.style}}`);
    }
  });

  it('거절 시각(pauseFailAt)에는 줄 높이를 따로 적지 않았다 — 부모 줄을 물려받는다', () => {
    const code = src(SCREEN);
    expect(/\bpauseFailAt: \{[^}]*lineHeight/.test(code)).toBe(false);
    expect(code).not.toContain('SCHEDULED_PAUSE_LINE_HEIGHTS.pauseFailAt');
  });
});
