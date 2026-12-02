import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { INSTANCES_OPEN_ORDERS_LINE_HEIGHTS } from './instancesOpenOrdersLineHeight';
import {
  openOrdersEmptyText,
  openOrdersReadonlyNote,
  openOrdersReasonNote,
  openOrdersThrownNote,
} from './coinOpenOrders';

/**
 * ★계좌 카드 안 「미체결 주문」 칸의 두 줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 두 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면
 *      비가 낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 145% 에서 실제로 좁았는가(환산비 1.003).
 *   ⑶ 고친 뒤 네 배율에서 한글 줄상자(1.3)를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_145 = 1.45;
/** 두 자리의 글자 크기 — 둘 다 11 이다. */
const FONT_SIZE = 11;

const SCREEN = 'app/(tabs)/instances.tsx';

const SLOTS = ['openOrdersMuted', 'openOrdersWarn'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  openOrdersMuted: 'openOrdersMutedLH',
  openOrdersWarn: 'openOrdersWarnLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('두 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('표 꼬리말은 한 줄이 아니다 — 115% 부터 두 줄이다', () => {
    // 폭 295px·fs 11 실측 :: 36자 · 100% 285px(1줄) → 115% 345px(2줄) → 145% 433px(2줄).
    for (const ac of ['spot', 'us_stock']) {
      const t = openOrdersReadonlyNote(ac);
      expect(t.length, ac).toBeGreaterThan(30);
      // 곳 이름이 자산군마다 갈린다 — 「거래소」/「증권사」 둘 다 같은 길이다.
      expect(t, ac).toContain('이 목록은 조회만 합니다');
    }
  });

  it('못 물어본 회의 사유 줄은 배율 1 에 이미 두 줄이다', () => {
    // 폭 295px·fs 11 실측 :: 아래 넷은 100% 2줄 → 145% 3줄이다.
    const long = [
      openOrdersReasonNote('unsupported_asset_class', 'spot'), // 51자
      openOrdersReasonNote('error:TimeoutError', 'us_stock'), // 56자
      openOrdersReasonNote('error:RuntimeError: rate limit exceeded, retry after 10s', 'spot'), // 69자
      openOrdersThrownNote(new Error('네트워크에 연결할 수 없습니다 (timeout of 10000ms exceeded)')), // 67자
    ];
    for (const t of long) expect(t.length, t).toBeGreaterThan(45);
  });

  it('사유를 못 받은 회·「없다」 한 줄은 고칠 결함이 0개다 — 네 배율 모두 한 줄이다', () => {
    // 145% 에서 「없다」는 글자폭 293px 로 295px 에 **2px 남는다**(경계에 걸린다).
    // 줄 높이를 키워도 이 줄은 한 줄 그대로다 — 키운다고 해가 없고, 두 줄이 되는
    // 이웃 꼬리말과 **같은 상자**라 같은 줄 높이를 써야 한다.
    expect(openOrdersReasonNote(null).length).toBeLessThan(25);
    expect(openOrdersEmptyText('spot').length).toBeLessThan(30);
  });
});

describe('고치기 전 줄 높이는 145% 에서 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 145% 환산비가 1.01 아래로 떨어진다`, () => {
      const raw = INSTANCES_OPEN_ORDERS_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeLessThan(1.01);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
    });
  }
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    const base = INSTANCES_OPEN_ORDERS_LINE_HEIGHTS[slot];

    for (const scale of SCALES) {
      it(`${slot} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(base, scale) / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      });
    }

    it(`${slot} — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)`, () => {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    });
  }
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain('instancesOpenOrdersLineHeight');
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(INSTANCES_OPEN_ORDERS_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 에 배선을 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(SCREEN);
      expect(code).not.toContain(`style={styles.${slot}}`);
      expect(code).not.toContain(`? styles.${slot} :`);
      expect(code).not.toContain(`: styles.${slot}}`);
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ `styles.openOrdersMuted` 옆에 `openOrdersTitle`·
      //   `openOrderRow` 처럼 비슷한 이름이 여럿 있다. StyleSheet 선언에는 `styles.`
      //   접두가 없다 — 여기 세는 것은 JSX 사용 자리뿐이다.
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      expect(uses).toBeGreaterThan(0);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    });
  }

  it('「없다」와 「못 물어봤다」가 서로 다른 배선을 탄다 — 두 자리를 합치지 않았다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{oo.note}');
    // 사유 줄은 `openOrdersWarn`, 나머지 셋은 `openOrdersMuted` 다.
    const warnUses = (code.match(/styles\.openOrdersWarn(?![A-Za-z0-9_])/g) ?? []).length;
    const mutedUses = (code.match(/styles\.openOrdersMuted(?![A-Za-z0-9_])/g) ?? []).length;
    expect(warnUses).toBe(1);
    expect(mutedUses).toBe(3);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('이웃 다섯 배선은 이 조각이 안 건드렸다 — 그쪽이 그대로 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain('INSTANCES_SUMMARY_LINE_HEIGHTS.deadSummaryText');
    expect(code).toContain('INSTANCES_SUMMARY_LINE_HEIGHTS.noOrderSummaryText');
    expect(code).toContain('INSTANCES_CARD_NOTICE_LINE_HEIGHTS.deadText');
    expect(code).toContain('INSTANCES_CARD_NOTICE_LINE_HEIGHTS.noOrderText');
    expect(code).toContain('INSTANCES_CARD_NOTICE_LINE_HEIGHTS.botText');
  });

  it('칸 제목·표 칸에는 손대지 않았다 — 거기는 `lineHeight` 가 없어 고칠 결함이 0개다', () => {
    const code = src(SCREEN);
    const title = code.match(/\n  openOrdersTitle: \{[^}]*\}/);
    expect(title).not.toBeNull();
    expect(title![0]).not.toContain('lineHeight');
    const cell = code.match(/\n  openOrderCell: \{[^}]*\}/);
    expect(cell).not.toBeNull();
    expect(cell![0]).not.toContain('lineHeight');
  });
});
