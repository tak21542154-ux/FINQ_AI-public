import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_ROW_NOTICE_LINE_HEIGHTS } from './scheduledRowNoticeLineHeight';
import { BUY_HALTED_LINE, BUY_HALTED_PAUSED_HINT, buyHaltedLineText } from './scheduledRunSummary';
import { deadInstanceNotice } from './deadInstanceNotice';
import { nxtVenueNote } from './nxtVenueNote';

/**
 * ★큰글씨 고객의 예약매매 목록에서 「지금 무엇을 못 하고 있나」 세 줄이 서로 붙는다★
 *
 * 앞 조각(`scheduledPauseLineHeight`)이 고친 상자는 **이미 멈춘** 전략을 말한다.
 * 이 세 줄은 그 반대다 — 배지가 「진행 중」인데 **주문이 안 나가거나 반쪽만 나가는**
 * 줄이다. 붙어서 읽다 말면 고객은 «돌고 있다» 고 믿은 채 기다린다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 세 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀가
 *      상자 한 줄에 안 들어갈 길이임을 **실제 판정 함수가 내는 문장**으로 못 박는다.
 *   ⑶ **그 세 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/(tabs)/scheduled.tsx';
/** 세 자리 — 키 · 그 문장의 `fontSize` · StyleSheet 이름 · JSX 배선 이름. */
const SITES = [
  { key: 'buyHalted', fontSize: 11, style: 'buyHaltedText', wire: 'buyHaltedLH' },
  { key: 'noLiveOrder', fontSize: 11, style: 'noLiveOrderText', wire: 'noLiveOrderLH' },
  { key: 'deadRow', fontSize: 11, style: 'deadRowText', wire: 'deadRowLH' },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('「못 하고 있는 일」 세 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 셋이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS).toEqual({
      buyHalted: 17,
      noLiveOrder: 16,
      deadRow: 16,
    });
  });

  it('배율 1(기본)에서는 셋 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(
        SCHEDULED_ROW_NOTICE_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 셋 다 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    for (const s of SITES) {
      const ratio = SCHEDULED_ROW_NOTICE_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
      expect(ratio, s.key).toBeGreaterThanOrEqual(1);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('상자 안 두 줄(lh 16)은 앞 조각이 고친 상자(lh 17)보다도 더 좁았다', () => {
    const inBox = SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.noLiveOrder / (11 * SCALE_145);
    const pauseBox = 17 / (11 * SCALE_145);
    expect(inBox).toBeLessThan(pauseBox);
    // 줄상자가 사실상 안 남는다 — 1.01 도 못 넘는다.
    expect(inBox).toBeLessThan(1.01);
    expect(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.deadRow).toBe(
      SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.noLiveOrder,
    );
  });

  it('배율만큼 키우면 셋 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = SCHEDULED_ROW_NOTICE_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 안쪽 폭은 **두 가지**다(섞지 않는다) ::
   *   ⓐ `itemCard` 직속 — **312px**(360 − margin 12×2 − padding 12×2). `buyHaltedText`.
   *   ⓑ 경고 상자 안 — **298px**(312 − padding 6×2 − 테두리 1×2).
   *      `noLiveOrderText`·`deadRowText`.
   * 130%(fs 14.3)에서 312px 한 줄에 들어가는 한글은 **약 25자**, 115%(fs 12.65)에서
   * 298px 은 **약 28자**다 — 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_CARD_130 = 25;
  const KO_PER_LINE_IN_BOX_115 = 28;

  it('⏸ 매수정지 줄은 130% 부터 두 줄이다 — 매도는 계속된다는 말이 잘려 읽힌다', () => {
    const line = buyHaltedLineText('entered', true);
    expect(line).toBe(BUY_HALTED_LINE);
    expect(line.length).toBeGreaterThan(KO_PER_LINE_CARD_130);
  });

  it('일시정지해 둔 줄의 고지는 100% 에서도 두 줄이다 — 재개해도 안 사는다는 말이다', () => {
    const line = buyHaltedLineText('paused', true);
    expect(line).toContain(BUY_HALTED_PAUSED_HINT);
    // 60자 · 312px 에서 100% 2줄 · 115% 부터 3줄.
    expect(line.length).toBeGreaterThan(KO_PER_LINE_CARD_130 * 2);
  });

  it('⛔ 붙을 수 없는 계좌 고지는 네 배율 다 네 줄 넘는다 — 조건감시조차 못 한다는 말이다', () => {
    const n = deadInstanceNotice({ broker_type: 'yuanta' });
    expect(n).toBeTruthy();
    expect((n?.text ?? '').length).toBeGreaterThan(KO_PER_LINE_IN_BOX_115 * 3);
  });

  it('⚠ NXT 경고도 네 줄 넘는다 — 15:30 이후 거절·3연속 정지를 말하는 자리다', () => {
    const note = nxtVenueNote({
      assetClass: 'stock',
      venue: 'auto',
      brokerType: 'kis',
      members: ['mirae'],
      label: (id) => (id === 'kis' ? '한국투자증권' : id),
    });
    expect(note?.tone).toBe('warn');
    expect((note?.text ?? '')).toContain('3회 연속');
    expect((note?.text ?? '').length).toBeGreaterThan(KO_PER_LINE_IN_BOX_115 * 3);
  });

  it('⚠ 실주문 미지원 기본 문구는 115% 부터 두 줄이다', () => {
    const code = src(SCREEN);
    const fallback = '실주문 전송 미지원 — 조건이 맞아도 주문이 나가지 않습니다.';
    expect(code).toContain(fallback);
    // 36자(⚠ 포함) · 298px 에서 100% 1줄 · 115% 부터 2줄.
    expect(`⚠ ${fallback}`.length).toBeGreaterThan(KO_PER_LINE_IN_BOX_115);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledRowNoticeLineHeight');
  });

  it('세 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      const block = new RegExp(`\b${s.style}: \{[^}]*lineHeight`);
      expect(block.test(code), s.style).toBe(false);
    }
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.style).not.toContain(`style={styles.${s.style}}`);
    }
  });

  it('⚠ 상자 세 곳이 같은 배선을 쓴다 — 같은 상자가 회마다 다른 줄 높이를 갖지 않는다', () => {
    const code = src(SCREEN);
    const hits = code.match(/styles\.noLiveOrderText, noLiveOrderLH/g) ?? [];
    expect(hits.length).toBe(3);
  });

  it('앞 조각이 고친 상자 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(SCREEN);
    for (const k of ['pauseCircuit', 'pauseReason', 'pauseFail', 'pauseHint']) {
      expect(code, k).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS.${k}, fontScale)`,
      );
    }
  });
});
