import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_LIQUIDATION_LINE_HEIGHTS } from './paperLiquidationLineHeight';

/**
 * ★큰글씨 고객의 「강제청산」 두 줄이 붙는다★
 *
 * 이 둘은 **돈이 오간 결과**를 적는 문장이다(§178) — 증거금 전액을 잃은 청산 한 줄과,
 * 그 포지션에 걸려 있다 함께 취소된 청산 예약 줄이다. 붙은 줄은 없는 줄보다 나쁘다 :
 * 고객은 잔고가 줄어 있는 것을 보고도 「무엇이 얼마에 청산됐고 내 익절 주문이 어디
 * 갔는지」를 읽어내지 못한다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 두 자리가 **실제로 여러 줄이 되는가** — 안 그러면 고칠 결함이 0개다
 *      (`.ai-team/measure-wrap-lines.py` 실측을 수로 못 박는다).
 *   ⑵ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⑶ **그 두 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 두 자리는 한 상자 안이다 — 키 · 그 문장의 `fontSize` · StyleSheet 이름. */
const SCREEN = 'app/paper-account.tsx';
const SITES = [
  { key: 'liq', fontSize: 11, style: 'liqRow' },
  { key: 'liqSub', fontSize: 11, style: 'liqSubRow' },
] as const;

/**
 * ★실측으로 못 박는다(추측 0건)★ `.ai-team/measure-wrap-lines.py 326 11 "<문장>"`
 * 로 실제 글꼴(Noto Sans KR)에서 잰 글자폭이다. 폭 326px 은 360 화면에서
 * ScrollView `Spacing.md`(8)×2 · `liqCard` `padding`(8)×2 · `borderWidth`(1)×2 을
 * 깎은 수다. 「여러 줄이 되는 배율이 있는가」가 집는 기준이다.
 */
const AVAIL_PX = 326;
const MEASURED = [
  { key: 'liq', at100: 326.0, at115: 389.0, at145: 471.0 },
  { key: 'liqSub', at100: 443.0, at115: 535.0, at145: 655.0 },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('강제청산 두 줄 — 고칠 결함이 실제로 있었다', () => {
  it('두 자리 다 «여러 줄이 되는 배율» 이 있다 — 한 줄뿐인 자리가 아니다', () => {
    for (const m of MEASURED) {
      expect(m.at115, m.key).toBeGreaterThan(AVAIL_PX);
      expect(m.at145, m.key).toBeGreaterThan(AVAIL_PX);
    }
  });

  it('「↳ 함께 취소됨」 줄은 100% 에서도 이미 두 줄이다 — 기본 배율 고객도 본다', () => {
    const sub = MEASURED.find((m) => m.key === 'liqSub')!;
    expect(sub.at100).toBeGreaterThan(AVAIL_PX);
  });

  it('기준값 둘이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_LIQUIDATION_LINE_HEIGHTS).toEqual({ liq: 16, liqSub: 16 });
  });

  it('배율 1(기본)에서는 둘 다 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(
        PAPER_LIQUIDATION_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 둘 다 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 닿는 쪽이다', () => {
    for (const s of SITES) {
      const ratio = PAPER_LIQUIDATION_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 이 둘은 거기까지는 아니다(§178 · 본 대로만 적는다).
      expect(ratio, s.key).toBeGreaterThanOrEqual(1);
    }
  });

  it('배율만큼 키우면 둘 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(PAPER_LIQUIDATION_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = PAPER_LIQUIDATION_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('paperLiquidationLineHeight');
  });

  it('두 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(`PAPER_LIQUIDATION_LINE_HEIGHTS.${s.key},`);
    }
  });

  it('한 이름에 배선이 여럿이면 다 이어야 한다 — 부르는 자리 수를 못 박는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      const used = code.split(`styles.${s.style}`).length - 1;
      expect(used, s.style).toBe(1);
    }
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      const at = code.indexOf(`${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${SCREEN} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      expect(code.slice(at, close), s.style).not.toContain('lineHeight');
    }
  });
});
