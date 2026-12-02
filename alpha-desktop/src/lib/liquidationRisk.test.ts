/**
 * 청산 위험 표시가 **롱·숏 양쪽에서** 뜻이 통하는지 고정한다.
 *
 * ★수정 전에 실제로 있었던 것★ 화면이 `gap > 0 ? '-' : '+'` 로 부호를 정하고
 * `gap < 10` 으로 붉게 칠했다. 백엔드가 주던 gap 은 롱 기준이라 숏은 멀쩡할수록
 * 큰 음수였고, 그래서 **모든 숏이 항상 빨강**이었다 — 갓 진입한 숏도, 0.5%
 * 남은 숏도. 경고색이 숏에서는 아무것도 구분하지 못했다.
 */
import { describe, expect, it } from 'vitest'
import { LIQUIDATION_DANGER_PCT, liquidationRisk } from './liquidationRisk'

const SHORT_QTY = -6
const LONG_QTY = 1

describe('숏도 자기 위험을 읽을 수 있다', () => {
  it('갓 진입한 숏은 강조되지 않는다', () => {
    // 3배 숏 @3,000 · 청산가 3,988 → 여유 32.9%
    const r = liquidationRisk(SHORT_QTY, 32.93)
    expect(r.danger).toBe(false)
    expect(r.gapText).toBe(' (+32.9%)')
  })

  it('청산 직전 숏은 붉게 강조된다', () => {
    const r = liquidationRisk(SHORT_QTY, 0.45)
    expect(r.danger).toBe(true)
    expect(r.gapText).toBe(' (+0.5%)')
  })

  it('숏은 가격이 올라야 죽는다고 말한다', () => {
    // 부호가 방향이다 — 숏에게 "내리면 청산" 이라고 하면 정반대를 가르친다.
    expect(liquidationRisk(SHORT_QTY, 12).gapText.startsWith(' (+')).toBe(true)
    expect(liquidationRisk(SHORT_QTY, 12).title).toContain('오르면')
  })
})

describe('롱 표시는 그대로다', () => {
  it('갓 진입한 롱은 강조되지 않고 내려갈 여유를 보여준다', () => {
    const r = liquidationRisk(LONG_QTY, 32.93)
    expect(r.danger).toBe(false)
    expect(r.gapText).toBe(' (-32.9%)')
    expect(r.title).toContain('내리면')
  })

  it('청산 직전 롱은 붉게 강조된다', () => {
    expect(liquidationRisk(LONG_QTY, 1.85).danger).toBe(true)
    expect(liquidationRisk(LONG_QTY, 1.85).gapText).toBe(' (-1.9%)')
  })

  it('임계 바로 위아래가 갈린다', () => {
    expect(liquidationRisk(LONG_QTY, LIQUIDATION_DANGER_PCT).danger).toBe(false)
    expect(liquidationRisk(LONG_QTY, LIQUIDATION_DANGER_PCT - 0.01).danger).toBe(true)
  })
})

describe('모르는 것을 안다고 하지 않는다 (§178)', () => {
  it('청산가를 이미 지나쳤으면 남은 %가 아니라 도달을 알린다', () => {
    // "-1.6%" 처럼 쓰면 아직 여유가 있는 것처럼 읽힌다 — 이미 죽은 자리다.
    for (const qty of [LONG_QTY, SHORT_QTY]) {
      const r = liquidationRisk(qty, -1.62)
      expect(r.danger).toBe(true)
      expect(r.gapText).toBe(' (청산가 도달)')
      expect(r.title).toContain('강제청산')
    }
  })

  it('여유를 모르면 숫자를 지어내지도 붉게 칠하지도 않는다', () => {
    for (const v of [null, undefined, NaN]) {
      const r = liquidationRisk(SHORT_QTY, v)
      expect(r.gapText).toBe('')
      expect(r.danger).toBe(false)
    }
  })

  it('수량을 모르면 롱으로 본다 — 레버리지 없는 자산군의 기본값이다', () => {
    expect(liquidationRisk(undefined, 20).gapText).toBe(' (-20.0%)')
  })
})

/**
 * ★모바일과 규칙이 갈라지면 둘 중 하나는 반드시 틀린다★
 *
 * 폰 화면(`alpha-mobile/src/lib/liquidationRisk.ts`)은 같은 판정을 써야 한다.
 * 두 파일을 복제한 이유는 Electron 과 Expo 가 서로의 모듈을 번들하지 않기
 * 때문이고, 복제는 조용히 갈라진다 — 실제로 숏이 데스크톱에만 빠져 있었다.
 * 그래서 **글자**가 아니라 **행동**을 맞춰 본다: 같은 입력에 같은 결과인가.
 */
describe('모바일과 같은 판정을 쓴다', async () => {
  const mobile = await import(
    /* @vite-ignore */ '../../../alpha-mobile/src/lib/liquidationRisk'
  )

  const CASES: Array<[number, number | null | undefined]> = [
    [SHORT_QTY, 32.93], [SHORT_QTY, 10.78], [SHORT_QTY, 2.26], [SHORT_QTY, 0.45],
    [SHORT_QTY, -2.73], [SHORT_QTY, 0], [SHORT_QTY, null], [SHORT_QTY, undefined],
    [LONG_QTY, 32.93], [LONG_QTY, 10.78], [LONG_QTY, 1.85], [LONG_QTY, -1.6],
    [LONG_QTY, 0], [LONG_QTY, null], [LONG_QTY, NaN],
  ]

  it('임계값이 같다', () => {
    expect(mobile.LIQUIDATION_DANGER_PCT).toBe(LIQUIDATION_DANGER_PCT)
  })

  it.each(CASES)('qty=%s gap=%s 에서 같은 결과를 낸다', (qty, gap) => {
    expect(mobile.liquidationRisk(qty, gap)).toEqual(liquidationRisk(qty, gap))
  })
})
