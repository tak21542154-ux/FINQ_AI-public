/**
 * 폰 호가창 깊이 막대가 ★무엇에 비례하는지★ 를 고정한다.
 *
 * 잔량 케이스는 PC 쪽 같은 이름의 시험과 같은 2026-08-28 업비트 공개 API 실측값이다
 * (지어낸 숫자 0건) — KRW-BTC 잔량 0.00004509 / 0.05672272 / 1.50406974.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEPTH_MIN_PCT,
  depthRowsFromQty,
  orderbookDepthBarStyle,
  orderbookDepthMax,
  orderbookDepthPct,
} from './orderbookDepthScale';

const row = (volume: unknown) => ({ volume });

describe('기준은 보이는 줄들 중 가장 두꺼운 칸이다', () => {
  it('매도·매수를 함께 센다 — 한쪽만 보면 양쪽 막대를 견줄 수 없다', () => {
    expect(orderbookDepthMax([row(0.05)], [row(0.3)])).toBe(0.3);
  });

  it('★1 로 깎지 않는다★ BTC 호가 세 칸의 기준은 1 이 아니라 1.50406974 다', () => {
    // 수정 전 폰: `Math.max(1, ...allQty)` → 기준이 1. 0.00004509 는 0.0045% = 0픽셀이었다.
    expect(orderbookDepthMax([row(0.00004509), row(0.05672272), row(1.50406974)]))
      .toBe(1.50406974);
  });

  it('줄이 0개면 0 이다 — 그 회에는 막대를 그리지 않는다', () => {
    expect(orderbookDepthMax([], [])).toBe(0);
    expect(orderbookDepthMax(null, undefined)).toBe(0);
  });

  it('모르는 값은 기준이 되지 않는다', () => {
    expect(orderbookDepthMax([row(''), row(null), row({}), row(Number.NaN)])).toBe(0);
  });
});

describe('막대 폭이 줄 사이의 차이를 말한다', () => {
  it('가장 두꺼운 칸이 칸을 꽉 채운다', () => {
    expect(orderbookDepthPct(1.50406974, 1.50406974)).toBe(100);
  });

  it('★BTC 호가가 서로 다른 폭을 갖는다★ 종전에는 셋 다 눈에 0픽셀이었다', () => {
    const max = orderbookDepthMax([row(0.00004509), row(0.05672272), row(1.50406974)]);
    const pcts = [0.00004509, 0.05672272, 1.50406974].map((v) => orderbookDepthPct(v, max));
    expect(new Set(pcts).size).toBe(3);
    expect(pcts[1]).toBeCloseTo(3.8, 1);
    expect(pcts[2]).toBe(100);
  });

  it('★있는 것은 0픽셀이 아니다★ 아주 작아도 최소 폭을 준다', () => {
    expect(orderbookDepthPct(0.00004509, 1.50406974)).toBe(DEPTH_MIN_PCT);
  });

  it('★없는 것은 그리지 않는다★ 0 과 모르는 값은 0 폭이다', () => {
    expect(orderbookDepthPct(0, 1.5)).toBe(0);
    expect(orderbookDepthPct(-1, 1.5)).toBe(0);
    expect(orderbookDepthPct(Number.NaN, 1.5)).toBe(0);
    expect(orderbookDepthPct('', 1.5)).toBe(0);
    expect(orderbookDepthPct(null, 1.5)).toBe(0);
  });

  it('기준을 모르면 0 폭이다 — 0 으로 나누지 않는다', () => {
    expect(orderbookDepthPct(0.5, 0)).toBe(0);
    expect(orderbookDepthPct(0.5, Number.NaN)).toBe(0);
    expect(orderbookDepthPct(0.5, undefined)).toBe(0);
  });

  it('★주식은 기준이 그대로다★ 잔량이 ≥1 이라 max(1,…) 와 max(…) 가 같은 값이다', () => {
    const rows = [row(1200), row(43000), row(8)];
    expect(orderbookDepthMax(rows)).toBe(Math.max(1, 1200, 43000, 8));
    // 종전과 ⟪기준⟫ 은 같고, 최소 폭에 못 미치던 줄만 바뀐다(0픽셀 방지).
    expect(orderbookDepthPct(43000, 43000)).toBe(100);
    expect(orderbookDepthPct(8, 43000)).toBe(DEPTH_MIN_PCT);
  });
});

describe('막대 RN 스타일 — 좁은 화면에서도 실제로 그려지는 하한(§178 · 2026-10-24)', () => {
  it('★있는 것은 0 폭으로 깎이지 않는다★ 최소 폭 줄은 minWidth(dp) 를 받는다', () => {
    expect(orderbookDepthBarStyle(0.00004509, 1.50406974)).toEqual({
      width: `${DEPTH_MIN_PCT}%`,
      minWidth: 1,
    });
  });

  it('가장 두꺼운 칸도 같은 하한을 받는다(쓸모는 없지만 어긋나지 않는다)', () => {
    expect(orderbookDepthBarStyle(1.5, 1.5)).toEqual({ width: '100%', minWidth: 1 });
  });

  it('빈 칸(잔량 0)·모르는 값은 minWidth 를 받지 않는다 — 0 폭 그대로다', () => {
    expect(orderbookDepthBarStyle(0, 1.5)).toEqual({ width: '0%' });
    expect(orderbookDepthBarStyle('', 1.5)).toEqual({ width: '0%' });
    expect(orderbookDepthBarStyle(null, 1.5)).toEqual({ width: '0%' });
  });

  it('% 값 자체는 orderbookDepthPct 와 한 픽셀도 다르지 않다 — 새로 셈하지 않는다', () => {
    const max = 83000;
    for (const v of [4500, 1200, 83000, 0.5]) {
      expect(orderbookDepthBarStyle(v, max).width).toBe(`${orderbookDepthPct(v, max)}%`);
    }
  });
});

describe('폰의 줄 이름(`qty`)을 셈이 읽는 모양으로 옮긴다', () => {
  it('`qty` 를 `volume` 으로 옮긴다 — 셈은 PC 와 한 벌로 둔다', () => {
    expect(depthRowsFromQty([{ qty: 0.3 }, { qty: 1.5 }])).toEqual([
      { volume: 0.3 },
      { volume: 1.5 },
    ]);
  });

  it('줄이 없으면 빈 배열이다 — 기준이 0 이 되어 막대를 그리지 않는다', () => {
    expect(depthRowsFromQty(null)).toEqual([]);
    expect(orderbookDepthMax(depthRowsFromQty(undefined))).toBe(0);
  });

  it('★호가창이 부르는 그대로★ BTC 양쪽 호가의 기준이 1 이 아니다', () => {
    const asks = [{ price: 95_200_000, qty: 0.05672272 }];
    const bids = [{ price: 95_100_000, qty: 0.00004509 }];
    const max = orderbookDepthMax(depthRowsFromQty(asks), depthRowsFromQty(bids));
    expect(max).toBe(0.05672272);
    expect(orderbookDepthPct(asks[0].qty, max)).toBe(100);
    expect(orderbookDepthPct(bids[0].qty, max)).toBe(DEPTH_MIN_PCT);
  });
});

/**
 * ★화면이 이 파일을 실제로 쓰는지 잠근다★ PC 쪽 같은 이름의 시험과 같은 방식이다 —
 * 셈만 고쳐 두고 호가창이 옛 식을 그대로 쓰면 ⟪고객 화면은 한 픽셀도 안 바뀐다⟫.
 */
describe('폰 호가창이 기준·폭을 이 파일에서 가져온다', () => {
  const file = 'src/ui/OrderBookView.tsx';
  // 폰 tsconfig 는 `import.meta` 를 막아(TS1343) PC 쪽 시험과 달리 `__dirname` 을 쓴다 —
  //   다른 폰 시험들과 같은 방식이다(`accessLogsNoteLineHeights.test.ts`).
  const read = () => {
    const p = resolve(__dirname, '../..', file);
    if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
    return readFileSync(p, 'utf8');
  };

  it(`${file} 이 기준·막대 스타일을 둘 다 이 파일에서 가져온다`, () => {
    const src = read();
    expect(src).toContain("from '../lib/orderbookDepthScale'");
    expect(src).toContain('orderbookDepthMax(');
    expect(src).toContain('orderbookDepthBarStyle(');
  });

  it(`${file} 에 옛 ⟪기준 1⟫ 식이 남아 있지 않다`, () => {
    // 주석에 옛 꼴을 글자 그대로 적으면 이 시험이 오탐한다 — 그래서 식 모양으로 센다.
    const src = read().replace(/\r\n/g, '\n');
    expect(src).not.toMatch(/maxQty\s*=\s*Math\.max/);
    expect(src).not.toMatch(/\/\s*maxQty\s*\)\s*\*\s*100/);
  });

  it(`${file} 이 막대 폭을 직접 템플릿 문자열로 짜지 않는다 — 좁은 화면에서 0 폭이 되던 자리다`, () => {
    // width:`${pct}%` 를 직접 쓰면 이 파일의 minWidth 바닥이 빠진다.
    const src = read();
    expect(src).not.toMatch(/width:\s*`\$\{pct\}%`/);
  });
});
