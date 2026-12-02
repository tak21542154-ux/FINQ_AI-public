/**
 * 호가창 깊이 막대가 ★무엇에 비례하는지★ 를 고정한다.
 *
 * 잔량 케이스는 `coinPriceText.test.ts` 와 같은 2026-08-28 업비트 공개 API 실측값이다
 * (지어낸 숫자 0건) — KRW-BTC 잔량 0.00004509 / 0.05672272 / 1.50406974.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEPTH_MIN_PCT, orderbookDepthMax, orderbookDepthPct, orderbookDepthBarStyle } from './orderbookDepthScale'

const row = (volume: unknown) => ({ volume })

describe('기준은 보이는 줄들 중 가장 두꺼운 칸이다', () => {
  it('매도·매수를 함께 센다 — 한쪽만 보면 양쪽 막대를 견줄 수 없다', () => {
    expect(orderbookDepthMax([row(0.05)], [row(0.3)])).toBe(0.3)
  })

  it('★1 로 깎지 않는다★ BTC 호가 세 칸의 기준은 1 이 아니라 1.50406974 다', () => {
    // 수정 전: `Math.max(1, ...)` → 기준이 1. 0.00004509 는 0.0045% = 0픽셀이었다.
    expect(orderbookDepthMax([row(0.00004509), row(0.05672272), row(1.50406974)]))
      .toBe(1.50406974)
  })

  it('줄이 0개면 0 이다 — 그 회에는 막대를 그리지 않는다', () => {
    expect(orderbookDepthMax([], [])).toBe(0)
    expect(orderbookDepthMax(null, undefined)).toBe(0)
  })

  it('모르는 값은 기준이 되지 않는다', () => {
    expect(orderbookDepthMax([row(''), row(null), row({}), row(Number.NaN)])).toBe(0)
  })
})

describe('막대 폭이 줄 사이의 차이를 말한다', () => {
  it('가장 두꺼운 칸이 칸을 꽉 채운다', () => {
    expect(orderbookDepthPct(1.50406974, 1.50406974)).toBe(100)
  })

  it('★BTC 호가가 서로 다른 폭을 갖는다★ 종전에는 셋 다 눈에 0픽셀이었다', () => {
    const max = orderbookDepthMax([row(0.00004509), row(0.05672272), row(1.50406974)])
    const pcts = [0.00004509, 0.05672272, 1.50406974].map((v) => orderbookDepthPct(v, max))
    expect(new Set(pcts).size).toBe(3)
    expect(pcts[1]).toBeCloseTo(3.8, 1) // 0.0567/1.504 → 3.8% (종전 기준 1 에서는 5.7%)
    expect(pcts[2]).toBe(100)
  })

  it('★0 보다 큰 칸은 0픽셀이 되지 않는다★ 쌓인 칸과 빈 칸이 같은 그림이면 안 된다', () => {
    // 0.00004509 / 1.504 = 0.003% — 반올림하면 0 이다. 최소 폭을 준다.
    expect(orderbookDepthPct(0.00004509, 1.50406974)).toBe(DEPTH_MIN_PCT)
  })

  it('빈 칸은 0 폭이다 — 최소 폭을 주지 않는다', () => {
    expect(orderbookDepthPct(0, 1.5)).toBe(0)
  })

  it('모르는 값은 0 폭이다 — `Number("")` 가 0 이라고 0 을 그리지 않는다', () => {
    expect(orderbookDepthPct('', 1.5)).toBe(0)
    expect(orderbookDepthPct(null, 1.5)).toBe(0)
    expect(orderbookDepthPct({}, 1.5)).toBe(0)
    expect(orderbookDepthPct(0.5, 0)).toBe(0)
    expect(orderbookDepthPct(0.5, null)).toBe(0)
  })

  it('음수 잔량은 0 폭이다', () => {
    expect(orderbookDepthPct(-1, 1.5)).toBe(0)
  })

  it('★주식은 기준이 종전과 같은 값이다★ 잔량이 주식수(≥1)면 두 식이 같다', () => {
    const shares = [1200, 83000, 4500]
    expect(orderbookDepthMax(shares.map(row))).toBe(Math.max(1, ...shares)) // 종전 식
  })

  it('★주식에서 바뀌는 것은 ⟪최소 폭에 못 미치는 줄⟫ 하나다★ (§178 — 과장하지 않는다)', () => {
    const max = 83000
    // 최소 폭 이상인 줄은 종전과 ★같은 폭★ 이다.
    expect(orderbookDepthPct(4500, max)).toBeCloseTo((4500 / max) * 100, 1)
    expect(orderbookDepthPct(83000, max)).toBe(100)
    // 못 미치는 줄만 최소 폭을 받는다 — 1,200주는 1.4% → 2%.
    // 호가열 200px 의 잔량 칸(31.25% ≈ 63px)에서 0.9px → 1.3px 다(둘 다 2px 미만).
    expect((1200 / max) * 100).toBeLessThan(DEPTH_MIN_PCT)
    expect(orderbookDepthPct(1200, max)).toBe(DEPTH_MIN_PCT)
  })

  it('부르는 쪽이 칸 폭을 정한다 — 넘기면 그 값에서 포화한다', () => {
    expect(orderbookDepthPct(2, 1, 80)).toBe(80)
    expect(orderbookDepthPct(0.5, 1, 80)).toBe(40)
  })
})

describe('두 호가창이 이 한 벌을 쓴다 (배선)', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

  for (const file of ['../components/trading/OrderBook.tsx', '../components/trading/MultiOrderbook.tsx']) {
    it(`${file} 이 기준·막대 스타일을 둘 다 이 파일에서 가져온다`, () => {
      const src = read(file)
      expect(src).toContain("from '../../lib/orderbookDepthScale'")
      expect(src).toContain('orderbookDepthMax(')
      expect(src).toContain('orderbookDepthBarStyle(')
    })

    it(`${file} 에 옛 ⟪기준 1⟫ 식이 남아 있지 않다`, () => {
      // 주석에 옛 꼴을 글자 그대로 적으면 이 시험이 오탐한다 — 그래서 식 모양으로 센다.
      const src = read(file).replace(/\r\n/g, '\n')
      expect(src).not.toMatch(/maxVol\s*=\s*Math\.max/)
      expect(src).not.toMatch(/\/\s*maxVol\s*\)\s*\*\s*100/)
    })

    it(`${file} 이 막대 폭을 직접 템플릿 문자열로 짜지 않는다 — 좁은 패널에서 1px 미만이 되던 자리다`, () => {
      // width:\`\${pct}%\` 를 직접 쓰면 이 파일의 min-width 1px 바닥이 빠진다.
      const src = read(file)
      expect(src).not.toMatch(/width:\s*`\$\{pct\}%`/)
    })
  }
})

describe('막대 DOM 스타일 — 좁은 패널에서도 실제로 그려지는 하한(§178 · 2026-10-24)', () => {
  it('★좁은 패널에서 % 만 쓰면 1px 미만이다 — 그래서 바닥이 필요하다★', () => {
    // 호가열 최소 프리셋(140px) 의 잔량 칸(31.25% ≈ 44px)에서 DEPTH_MIN_PCT(2%) 는:
    const cellPx = 140 * 0.3125
    const barPx = cellPx * (DEPTH_MIN_PCT / 100)
    expect(barPx).toBeLessThan(1)
  })

  it('잔량이 있으면 width 와 함께 min-width: 1px 를 낸다', () => {
    expect(orderbookDepthBarStyle(0.00004509, 1.50406974)).toEqual({
      width: `${DEPTH_MIN_PCT}%`,
      minWidth: '1px',
    })
  })

  it('가장 두꺼운 칸도 같은 하한을 받는다(쓸모는 없지만 어긋나지 않는다)', () => {
    expect(orderbookDepthBarStyle(1.5, 1.5)).toEqual({ width: '100%', minWidth: '1px' })
  })

  it('빈 칸(잔량 0)·모르는 값은 min-width 를 받지 않는다 — 0 폭 그대로다', () => {
    expect(orderbookDepthBarStyle(0, 1.5)).toEqual({ width: '0%' })
    expect(orderbookDepthBarStyle('', 1.5)).toEqual({ width: '0%' })
    expect(orderbookDepthBarStyle(null, 1.5)).toEqual({ width: '0%' })
  })

  it('% 값 자체는 orderbookDepthPct 와 한 픽셀도 다르지 않다 — 이 함수가 새로 셈하지 않는다', () => {
    const max = 83000
    for (const v of [4500, 1200, 83000, 0.5]) {
      expect(orderbookDepthBarStyle(v, max).width).toBe(`${orderbookDepthPct(v, max)}%`)
    }
  })
})
