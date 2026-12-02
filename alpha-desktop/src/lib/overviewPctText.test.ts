import { describe, it, expect } from 'vitest'
import { overviewPctView, overviewPctClass, overviewValueView } from './overviewPctText'

describe('overviewPctView', () => {
  it('전일대비를 못 받으면 던지지 않고 미상으로 물러난다 (스트립이 통째로 죽던 자리)', () => {
    // `_fetch_fx` 2번 갈래가 싣는 값. 종전에는 `pct.toFixed(2)` 가 여기서 던졌다.
    for (const bad of [null, undefined, NaN, Infinity, -Infinity]) {
      const v = overviewPctView(bad as number | null | undefined)
      expect(v.known).toBe(false)
      expect(v.text).toBe('—')
      expect(v.tone).toBe('flat')
      expect(v.title).toBeTruthy()
    }
  })

  it('미상을 보합(+0.00%)으로 위장하지 않는다 (§178)', () => {
    expect(overviewPctView(null).text).not.toBe('+0.00%')
    expect(overviewPctView(0).text).toBe('0.00%')
    expect(overviewPctView(0).known).toBe(true)
  })

  it('아는 값의 표기는 종전 fmtPct 와 한 글자도 다르지 않다', () => {
    expect(overviewPctView(1.234).text).toBe('+1.23%')
    expect(overviewPctView(-0.5).text).toBe('-0.50%')
    expect(overviewPctView(0).text).toBe('0.00%')
  })

  it('색은 KRX 관례 — 상승 빨강 / 하락 파랑 / 보합·미상 회색', () => {
    expect(overviewPctClass(overviewPctView(1).tone)).toBe('text-profit')
    expect(overviewPctClass(overviewPctView(-1).tone)).toBe('text-loss')
    expect(overviewPctClass(overviewPctView(0).tone)).toBe('text-slate-400')
    expect(overviewPctClass(overviewPctView(null).tone)).toBe('text-slate-400')
  })

  it('미상일 때 환율 값 자체를 지우라고 말하지 않는다 — 판정은 전일대비 하나뿐', () => {
    const v = overviewPctView(null)
    expect(v).not.toHaveProperty('hideValue')
  })
})

// ── 값 자체가 «시세» 인지 (조각 ㋿¹⁰²) ────────────────────────────────────────
describe('overviewValueView — 상수 폴백을 시세로 찍지 않는다', () => {
  it('fallback 은 시세가 아니다 — 숫자를 찍지 않고 이유를 말한다', () => {
    const v = overviewValueView('fallback')
    expect(v.known).toBe(false)
    expect(v.title).toContain('시세를 받지 못했습니다')
  })

  it('live·cache·env 는 종전 그대로 값을 보여 준다', () => {
    for (const s of ['live', 'cache', 'env'] as const) {
      expect(overviewValueView(s)).toEqual({ known: true })
    }
  })

  it('source 가 없으면(구버전 백엔드) 없는 근거로 지우지 않는다', () => {
    expect(overviewValueView(undefined).known).toBe(true)
    expect(overviewValueView(null).known).toBe(true)
  })

  it('모르는 출처 문자열이 와도 값을 지우지 않는다', () => {
    expect(overviewValueView('yahoo').known).toBe(true)
  })
})
