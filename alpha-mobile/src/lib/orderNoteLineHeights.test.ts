import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { ORDER_NOTE_LINE_HEIGHTS } from './orderNoteLineHeights';
import { ORDER_PENDING_LINE_HEIGHTS } from './orderPendingLineHeight';
import { SESSION_CAVEAT_LINE_HEIGHTS } from './sessionCaveatLineHeight';
import { PICKER_HINT, PICKER_NONE_SELECTABLE } from './orderAccountPicker';
import { ORDER_NO_ACCOUNT_REASON } from './phoneOrderAccount';
import { ORDER_TAB_NOTE_MODIFY, ORDER_TAB_SUFFIX_MODIFY } from './orderTabAccountScope';
import { krxOffTickWarningText, krxTickHintText } from './krxTick';

/**
 * ★큰글씨 고객의 주문 화면에서 «사유 줄» 다섯이 서로 붙는다★
 *
 * 여기는 고객이 **실제로 돈을 걸어 주문을 내는** 자리다. 다섯 줄에는 ★주문을 막은
 * 사유★ 와 「어느 계좌로 나가는가」가 들어 있어, 붙어서 못 읽히면 고객은 사유를
 * 모른 채 [매수] 를 다시 누른다.
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 다섯 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ **붙기 시작하는 배율이 130% 다** — 115% 는 아직 1.3 위다(형제 벌과 갈리는 점이다)
 *   ⑶ 그 문장이 **실제로 여러 줄이 되는 회가 있는가** — 한 줄뿐이면 고칠 것이 0개다
 *      (글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀가 칸 한
 *      줄에 안 들어갈 길이임을 글자수로 못 박는다)
 *   ⑷ **그 다섯 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;

const SCREEN = 'app/order.tsx';
/** 다섯 자리는 한 화면 안이다 — 키 · 그 문장의 `fontSize` · StyleSheet 이름. */
const SITES = [
  { key: 'noteText', fontSize: 11, style: 'noteText' },
  { key: 'acctText', fontSize: 11, style: 'acctText' },
  { key: 'pickerHint', fontSize: 11, style: 'pickerHint' },
  { key: 'pickerNote', fontSize: 11, style: 'pickerNote' },
  { key: 'pickerRowReason', fontSize: 11, style: 'pickerRowReason' },
] as const;

/** RN 은 `fontSize` 를 배율로 곱한 뒤 **정수로 반올림해** 그린다. */
function drawnRatio(lineHeight: number, fontSize: number, scale: number): number {
  return lineHeight / Math.round(fontSize * scale);
}

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('주문 화면 사유 줄 다섯의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 다섯이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(ORDER_NOTE_LINE_HEIGHTS).toEqual({
      noteText: 17,
      acctText: 17,
      pickerHint: 17,
      pickerNote: 17,
      pickerRowReason: 17,
    });
  });

  it('배율 1(기본)에서는 다섯 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(
        ORDER_NOTE_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('115% 는 아직 1.3 위다 — 「붙기 시작하는 배율」을 130% 로 못 박는다', () => {
    for (const s of SITES) {
      const r115 = drawnRatio(ORDER_NOTE_LINE_HEIGHTS[s.key], s.fontSize, 1.15);
      expect(r115, s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      const r130 = drawnRatio(ORDER_NOTE_LINE_HEIGHTS[s.key], s.fontSize, 1.3);
      expect(r130, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('145% 에서도 잘리지는 않는다 — 이 축은 「잘림」이 아니라 「붙음」이다(§178)', () => {
    for (const s of SITES) {
      const r145 = drawnRatio(ORDER_NOTE_LINE_HEIGHTS[s.key], s.fontSize, 1.45);
      expect(r145, s.key).toBeGreaterThanOrEqual(1);
      expect(r145, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 다섯 다 줄상자를 되찾는다', () => {
    for (const scale of [1.15, 1.3, 1.45]) {
      for (const s of SITES) {
        const fixed = scaledLineHeight(ORDER_NOTE_LINE_HEIGHTS[s.key], scale);
        expect(
          fixed / Math.round(s.fontSize * scale),
          `${s.key} @${scale}`,
        ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      }
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = ORDER_NOTE_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });

  it('형제 벌과 한 상수를 같이 쓰지 않는다 — 밑수가 다르다', () => {
    // 같은 화면의 미체결 안내는 16, 장 마감 단서는 15 다. 한 벌로 묶으면 한 픽셀이 바뀐다.
    expect(ORDER_PENDING_LINE_HEIGHTS.openOrdersWarn).toBe(16);
    expect(SESSION_CAVEAT_LINE_HEIGHTS.order).toBe(15);
    expect(ORDER_NOTE_LINE_HEIGHTS.noteText).not.toBe(ORDER_PENDING_LINE_HEIGHTS.openOrdersWarn);
    expect(ORDER_NOTE_LINE_HEIGHTS.noteText).not.toBe(SESSION_CAVEAT_LINE_HEIGHTS.order);
  });
});

describe('그 문장이 여러 줄이 되는 회가 있다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 안내 상자(`noteBox`) 안쪽은 **304px** 이고(화면 360 −
   * marginHorizontal 8×2 − paddingHorizontal 10×2 − 아이콘 14 − `gap` 6),
   * 계좌 고르개 안쪽은 **320px**, 그 줄의 사유는 **284px** 다.
   * 115%(fs 13)에서 한 줄에 들어가는 한글은 그 폭에서 약 **28자**다 —
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_115 = 28;

  it('주문을 막은 사유는 여러 줄이다 — 가장 비싼 줄이고 가장 많이 붙는다', () => {
    // 계좌가 하나도 없는 회(59자) · 글꼴 실측 :: 100/115% 2줄 · 130%부터 3줄.
    expect(ORDER_NO_ACCOUNT_REASON.length).toBeGreaterThan(KO_PER_LINE_115);
    expect(ORDER_NO_ACCOUNT_REASON).toContain('주문을 낼 계좌가 없습니다');
  });

  it('호가에 어긋난 가격 경고도 여러 줄이다 — 「반려될 수 있다」가 뭉개지면 안 된다', () => {
    const warn = krxOffTickWarningText(70050);
    expect(warn).not.toBeNull();
    expect((warn as string).length).toBeGreaterThan(KO_PER_LINE_115 * 2);
  });

  it('한 줄뿐인 갈래가 있다 — 그 회에는 같은 값이 화면을 0픽셀 바꾼다(숨기지 않는다)', () => {
    const hint = krxTickHintText(70000);
    expect(hint).not.toBeNull();
    expect((hint as string).length).toBeLessThanOrEqual(KO_PER_LINE_115);
  });

  it('정정/취소 탭의 계좌 줄은 줄바꿈으로 늘 두 줄 이상이다', () => {
    expect(ORDER_TAB_SUFFIX_MODIFY).toContain('매수·매도 탭');
    expect(ORDER_TAB_NOTE_MODIFY).toContain('계좌를 가리지 않습니다');
    // 화면이 두 줄을 줄바꿈으로 잇는다 — 그래서 이 자리는 한 줄인 회가 없다.
    expect(src(SCREEN)).toContain('${tabScope.accountNote}');
    // 아래 줄만도 324px 에서 115%부터 두 줄이다.
    expect(ORDER_TAB_NOTE_MODIFY.length).toBeGreaterThan(KO_PER_LINE_115);
  });

  it('고르개 맨 위 한 줄은 115%부터 두 줄이다', () => {
    expect(PICKER_HINT.length).toBeGreaterThan(KO_PER_LINE_115);
    expect(PICKER_HINT).toContain('계좌만 바뀝니다');
  });

  it('고를 계좌가 하나도 없는 회의 머리말은 100% 에 이미 세 줄이다', () => {
    expect(PICKER_NONE_SELECTABLE.length).toBeGreaterThan(KO_PER_LINE_115 * 2);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('orderNoteLineHeights');
  });

  it('다섯 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(ORDER_NOTE_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      const block = new RegExp(`\\n  ${s.style}: \\{[^}]*lineHeight`);
      expect(block.test(code), s.style).toBe(false);
    }
  });

  it('배선을 안 탄 단독 사용이 한 자리도 안 남았다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).not.toContain(`style={styles.${s.style}}`);
    }
  });

  it('안내 상자 본문 열여덟 자리가 모두 같은 배선을 탄다 — 한 자리만 빠지면 그 사유가 붙는다', () => {
    const code = src(SCREEN);
    const wired = code.match(/styles\.noteText, noteLH/g) ?? [];
    expect(wired.length).toBe(18);
    // 남은 한 자리는 장 마감 단서다 — 그 줄은 제 밑수(15)를 따로 받는다.
    expect(code).toContain('SESSION_CAVEAT_LINE_HEIGHTS.order');
  });
});
