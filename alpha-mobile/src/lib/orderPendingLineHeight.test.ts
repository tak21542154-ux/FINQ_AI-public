import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { ORDER_PENDING_LINE_HEIGHTS } from './orderPendingLineHeight';
import {
  PENDING_SCOPE_TAIL_OFFSITE,
  pendingScopeText,
} from './pendingOrdersView';
import {
  COIN_OPEN_ORDERS_READONLY_NOTE,
  openOrdersEmptyText,
  openOrdersReadonlyNote,
} from './coinOpenOrders';

/**
 * ★큰글씨 고객의 주문 화면에서 미체결 안내 네 줄이 서로 붙는다★
 *
 * 여기는 고객이 **실제로 주문을 내고 취소·정정하는** 자리다. 네 줄은 전부
 * 「지금 무엇이 보이고 무엇이 안 보이는가」를 말하는 §178 단서라, 붙어서 못 읽히면
 * 고객은 이미 걸려 있는 주문을 못 본 채 **같은 주문을 한 번 더 낸다**.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 네 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는 회가 있는가** — 한 줄뿐이면 고칠 것이 0개다
 *      (글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀가
 *      칸 한 줄에 안 들어갈 길이임을 글자수로 못 박는다)
 *   ⑶ **그 네 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 네 자리는 한 화면 안이다 — 키 · 그 문장의 `fontSize` · StyleSheet 이름. */
const SCREEN = 'app/order.tsx';
const SITES = [
  { key: 'pendingAccountScope', fontSize: 11, style: 'pendingAccountScope' },
  { key: 'pendingScope', fontSize: 11, style: 'pendingScope' },
  { key: 'openOrdersMuted', fontSize: 11, style: 'openOrdersMuted' },
  { key: 'openOrdersWarn', fontSize: 11, style: 'openOrdersWarn' },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('주문 화면 미체결 안내 네 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 넷이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(ORDER_PENDING_LINE_HEIGHTS).toEqual({
      pendingAccountScope: 16,
      pendingScope: 16,
      openOrdersMuted: 16,
      openOrdersWarn: 16,
    });
  });

  it('배율 1(기본)에서는 넷 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(
        ORDER_PENDING_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 넷 다 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    for (const s of SITES) {
      const ratio = ORDER_PENDING_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
      expect(ratio, s.key).toBeGreaterThanOrEqual(1);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 넷 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(ORDER_PENDING_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = ORDER_PENDING_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 문장이 여러 줄이 되는 회가 있다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 미체결 칸(`openOrdersBox`) 안쪽은 324px 이고(화면 360 −
   * marginHorizontal 12×2 − paddingHorizontal 6×2), 표 꼬리 고지(`pendingScope`)의
   * 안쪽은 328px 이다(`pendingTable` 12×2 − 이 줄 4×2).
   * 115%(fs 12.65)에서 324px 한 줄에 들어가는 한글은 **약 30자**다 —
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_IN_BOX_115 = 30;

  it('범위 고지는 100% 에서도 네 줄이다 — 가장 긴 줄이고 가장 많이 붙는다', () => {
    const text = pendingScopeText({ title: '거래소 미체결 주문', kind: 'ready' });
    expect(text.length).toBeGreaterThan(KO_PER_LINE_IN_BOX_115 * 3);
    expect(text).toContain('여기 없다고 해서 그 주문이 없는 것은 아닙니다');
  });

  it('가리킬 칸이 없는 회의 고지도 여러 줄이다 — 못 물어본 회를 「있다」로 읽히면 안 된다', () => {
    const text = pendingScopeText(null);
    expect(text).toContain(PENDING_SCOPE_TAIL_OFFSITE);
    expect(text.length).toBeGreaterThan(KO_PER_LINE_IN_BOX_115 * 2);
  });

  it('조회 전용 꼬리말은 115% 부터 두 줄이다 — 「여기서 취소되지 않는다」는 말이다', () => {
    for (const note of [COIN_OPEN_ORDERS_READONLY_NOTE, openOrdersReadonlyNote('us_stock')]) {
      expect(note.length).toBeGreaterThan(KO_PER_LINE_IN_BOX_115);
      expect(note).toContain('조회만 합니다');
    }
  });

  it('0건 한 줄은 한 줄로 남는다 — 같은 값을 써도 그 회의 화면은 그대로다', () => {
    expect(openOrdersEmptyText('crypto').length).toBeLessThanOrEqual(KO_PER_LINE_IN_BOX_115);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('orderPendingLineHeight');
  });

  it('네 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(ORDER_PENDING_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      // 스타일 블록 안에 `lineHeight: 16` 이 남아 있으면 배선이 덮이거나 갈린다.
      const block = new RegExp(`\b${s.style}: \{[^}]*lineHeight`, 's');
      expect(block.test(code), s.style).toBe(false);
    }
  });

  it('미체결 칸의 네 갈래(불러오는 중·못 물어봄·0건·조회 전용)가 모두 배선을 탄다', () => {
    const code = src(SCREEN);
    // 배선을 안 탄 `styles.openOrdersMuted`/`Warn` 단독 사용이 남아 있으면 안 된다.
    expect(code).not.toContain('style={styles.openOrdersMuted}');
    expect(code).not.toContain('style={styles.openOrdersWarn}');
    expect(code).not.toContain('style={styles.pendingScope}');
    expect(code).not.toContain('style={styles.pendingAccountScope}');
  });
});
