import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';

/**
 * ★큰글씨 고객의 「주문 확인」 창이 붙고 잘린다★
 *
 * 이 창은 고객이 **실제로 돈이 나가는 것을 확인하는 마지막 자리**다. 여러 줄이 되는
 * 문장이 다섯 개인데(계좌 안내 · 전송 경고 · 수량 경고 · 금액 각주 · 면책 고지) 전부
 * `FontSize.xxs`(10) 라, 145% 배율에서 글자는 14.5 로 커지는데 적어 둔 줄 높이는 그대로다.
 * 특히 면책 고지는 `lineHeight: 14` 라 **줄 높이가 글자보다 작다**(비 0.97).
 *
 * 이 파일이 재는 것은 둘이다 ::
 *   ⑴ 다섯 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ **그 다섯 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스·기준값을 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */
const MODAL = resolve(__dirname, '../ui/OrderConfirmModal.tsx');
/** 이 창의 여러 줄 문장은 전부 `FontSize.xxs` 다(`constants/colors.ts`). */
const XXS = 10;
/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

function modalSrc(): string {
  if (!existsSync(MODAL)) throw new Error(`OrderConfirmModal 소스를 못 찾았다: ${MODAL}`);
  return readFileSync(MODAL, 'utf8');
}

/** 소스에 적힌 기준값 한 벌을 그대로 읽는다 — 시험이 값을 따로 베껴 두면 갈린다. */
function baseLineHeights(): Record<string, number> {
  const src = modalSrc();
  const block = /export const ORDER_CONFIRM_LINE_HEIGHTS = \{([\s\S]*?)\} as const;/.exec(src);
  if (!block) throw new Error('ORDER_CONFIRM_LINE_HEIGHTS 기준값 한 벌을 못 찾았다');
  const out: Record<string, number> = {};
  for (const m of block[1].matchAll(/(\w+)\s*:\s*(\d+)/g)) out[m[1]] = Number(m[2]);
  if (Object.keys(out).length === 0) throw new Error('기준값을 한 개도 못 읽었다');
  return out;
}

describe('주문 확인창의 다섯 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 다섯이 소스에 한 곳으로 적혀 있다', () => {
    expect(baseLineHeights()).toEqual({
      acctNote: 15,
      sendWarn: 16,
      capacityWarn: 16,
      amountNote: 15,
      disclaimer: 14,
    });
  });

  it('배율 1(기본)에서는 다섯 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const [name, lh] of Object.entries(baseLineHeights())) {
      expect(lh / XXS, name).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 다섯 다 줄상자보다 좁아졌다 — 그것이 이 조각이 고친 결함이다', () => {
    for (const [name, lh] of Object.entries(baseLineHeights())) {
      expect(lh / (XXS * SCALE_145), name).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('면책 고지는 줄 높이가 글자보다도 작았다 — 위아래가 잘리는 쪽이다', () => {
    const { disclaimer } = baseLineHeights();
    expect(disclaimer / (XXS * SCALE_145)).toBeLessThan(1);
  });

  it('배율만큼 키우면 다섯 다 줄상자를 되찾는다', () => {
    for (const [name, lh] of Object.entries(baseLineHeights())) {
      const fixed = scaledLineHeight(lh, SCALE_145);
      expect(fixed / (XXS * SCALE_145), name).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다', () => {
    for (const lh of Object.values(baseLineHeights())) {
      expect(scaledLineHeight(lh, 1)).toBe(lh);
    }
  });
});

describe('그 계산을 주문 확인창이 실제로 부른다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('배율을 시스템에서 읽는다 — 고객이 설정을 바꾸면 다시 그려야 한다', () => {
    const src = modalSrc();
    expect(src).toContain("from '../lib/scaledLineHeight'");
    expect(src).toContain('useWindowDimensions');
    expect(src).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('다섯 자리가 전부 배선되어 있다 — 하나만 빠져도 그 문장은 그대로 잘린다', () => {
    const src = modalSrc();
    for (const name of Object.keys(baseLineHeights())) {
      expect(src, name).toContain(
        `scaledLineHeight(ORDER_CONFIRM_LINE_HEIGHTS.${name}, fontScale)`,
      );
    }
  });

  it('StyleSheet 에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    expect(modalSrc()).not.toMatch(/^\s*lineHeight:\s*\d/m);
  });
});
