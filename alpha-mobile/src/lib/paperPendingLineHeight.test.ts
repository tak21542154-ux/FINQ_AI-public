import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_PENDING_LINE_HEIGHTS } from './paperPendingLineHeight';

/**
 * ★큰글씨 고객의 「미체결 주문」 사유 줄이 잘린다★
 *
 * 이 셋은 **고객이 손을 써야 하는 것**을 말하는 문장이다(§178) — 판정가 안내 ·
 * 보류 사유 · 목록 설명. 잘린 사유는 없는 사유보다 나쁘다 : 고객은 「지정가에
 * 도달했지만 예수금이 모자라 체결하지 못했습니다」를 못 읽은 채 **되는 주문인 줄
 * 알고** 기다린다. 세 자리가 전부 145% 에서 줄상자를 넘었다
 * (`.ai-team/measure-lineheight-ratio.py` 로 셌다 — 셋 다 환산비 0.966).
 *
 * 이 파일이 재는 것은 둘이다 ::
 *   ⑴ 세 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ **그 세 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 세 자리는 한 화면 안이다 — 키 · 그 문장의 `fontSize` · StyleSheet 이름. */
const SCREEN = 'app/paper-account.tsx';
const SITES = [
  { key: 'tick', fontSize: 10, style: 'pendingTick' },
  { key: 'hold', fontSize: 10, style: 'pendingHold' },
  { key: 'note', fontSize: 10, style: 'pendingNote' },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('미체결 주문 줄 셋의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 셋이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_PENDING_LINE_HEIGHTS).toEqual({ tick: 14, hold: 14, note: 14 });
  });

  it('배율 1(기본)에서는 셋 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(PAPER_PENDING_LINE_HEIGHTS[s.key] / s.fontSize, s.key).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    }
  });

  it('145% 에서는 셋 다 줄 높이가 글자보다도 작아졌다 — 위아래가 잘리는 쪽이다', () => {
    for (const s of SITES) {
      expect(
        PAPER_PENDING_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145),
        s.key,
      ).toBeLessThan(1);
    }
  });

  it('배율만큼 키우면 셋 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(PAPER_PENDING_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = PAPER_PENDING_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 잘린다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('paperPendingLineHeight');
  });

  it('세 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 잘린다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(`PAPER_PENDING_LINE_HEIGHTS.${s.key},`);
    }
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      // 정규식을 쓰지 않는다 — 그 이름의 StyleSheet 선언부터 블록이 닫히는 곳까지
      // 글자로 잘라 본다(JSX 의 `styles.<이름>` 쪽은 콜론이 없어 안 걸린다).
      const at = code.indexOf(`${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${SCREEN} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      expect(code.slice(at, close), s.style).not.toContain('lineHeight');
    }
  });
});
