/**
 * PC 「📅 예약 매매」 ‹📊 전략 성과› 의 **반복매매 재진입 누계** 한 줄 — 조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᶜʸᶜ`.
 *
 * 이 시험이 지키는 것 ::
 *  ⑴ 재진입이 ★0회면 한 글자도 안 적는가★(§178 — 안 켠 고객에게도 0 이다)
 *  ⑵ 소수·음수·NaN·없는 칸을 회차로 받아들이지 않는가
 *  ⑶ ★같은 상자의 전략 줄이 그 수를 이미 말한 회에 두 번 적지 않는가★
 *  ⑷ 그런데 ★겹치지 않는 회(여러 전략 · 사라진 전략)는 반드시 적는가★
 *  ⑸ 패널이 실제로 그 줄을 배선해 두었는가(소스를 읽어 잰다)
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { scheduledCycleRow, scheduledCycleRowRedundant } from './scheduledCycleSummary'

describe('scheduledCycleRow — 침묵해야 하는 자리(§178)', () => {
  it('재진입이 0회면 null 이다 — 반복매매를 켠 적 없는 고객에게도 0 이라 「0회」는 없는 말이다', () => {
    expect(scheduledCycleRow({ totalCycles: 0 })).toBeNull()
  })
  it('칸이 없거나 수가 아니면 null 이다 — 0 으로 가정하지 않는다', () => {
    expect(scheduledCycleRow({})).toBeNull()
    expect(scheduledCycleRow({ totalCycles: null })).toBeNull()
    expect(scheduledCycleRow({ totalCycles: Number.NaN })).toBeNull()
  })
  it('소수·음수는 서버가 낼 수 없는 값이라 버린다(반올림해서 있는 척하지 않는다)', () => {
    expect(scheduledCycleRow({ totalCycles: 2.5 })).toBeNull()
    expect(scheduledCycleRow({ totalCycles: -3 })).toBeNull()
  })
})

describe('scheduledCycleRow — 적어야 하는 자리', () => {
  it('한 번이라도 재진입했으면 누계를 적는다', () => {
    expect(scheduledCycleRow({ totalCycles: 1 })).toEqual({
      label: '반복매매 재진입', value: '누적 1회', cycles: 1,
    })
  })
  it('네 자리가 넘으면 천 단위로 끊는다', () => {
    expect(scheduledCycleRow({ totalCycles: 1234 })?.value).toBe('누적 1,234회')
  })
  it('숫자도 따로 내준다 — 화면이 문구를 다시 파싱하지 않게', () => {
    expect(scheduledCycleRow({ totalCycles: 7 })?.cycles).toBe(7)
  })
})

describe('scheduledCycleRowRedundant — 같은 상자에서 두 번 말하지 않는다', () => {
  it('화면 줄이 하나이고 그 수가 누계와 같으면 접는다', () => {
    expect(scheduledCycleRowRedundant({ shownCycleCounts: [2], totalCycles: 2 })).toBe(true)
  })
  it('화면 줄이 둘 이상이면 누계가 새 정보다 — 반드시 적는다', () => {
    expect(scheduledCycleRowRedundant({ shownCycleCounts: [2, 3], totalCycles: 5 })).toBe(false)
  })
  it('누계가 화면 줄보다 크면 사라진 전략이 그만큼 더 돌았다는 뜻이다 — 적는다', () => {
    expect(scheduledCycleRowRedundant({ shownCycleCounts: [2], totalCycles: 5 })).toBe(false)
  })
  it('화면에 그 줄이 0개면(반복매매 OFF · 전부 종료) 적을 자리가 이 줄뿐이다', () => {
    expect(scheduledCycleRowRedundant({ shownCycleCounts: [], totalCycles: 4 })).toBe(false)
  })
  it('재진입 0회인 줄은 누계를 설명하지 않는다 — 셈에서 뺀다', () => {
    // 「3회 중 0회 끝」 이 선 전략이 둘, 실제로 돈 전략이 하나뿐인 계정.
    expect(scheduledCycleRowRedundant({
      shownCycleCounts: [0, 2, null, undefined], totalCycles: 2,
    })).toBe(true)
  })
  it('누계가 0·소수·음수인 회는 애초에 그릴 줄이 없다 — 겹침도 없다', () => {
    expect(scheduledCycleRowRedundant({ shownCycleCounts: [2], totalCycles: 0 })).toBe(false)
    expect(scheduledCycleRowRedundant({ shownCycleCounts: [2], totalCycles: null })).toBe(false)
  })
})

describe('패널 배선 — 소스를 읽어 잰다', () => {
  const read = (p: string) => readFileSync(join(__dirname, p), 'utf8')
  const panel = read('../components/trading/ScheduledStrategyPanel.tsx')

  it('두 벌로 적지 않고 폰에서 옮긴 PC 한 벌을 import 한다', () => {
    expect(panel).toContain("from '../../lib/scheduledCycleSummary'")
    expect(panel).toContain('scheduledCycleRow')
    expect(panel).toContain('scheduledCycleRowRedundant')
  })
  it('겹침 셈의 재료는 ★화면에 그 줄이 실제로 선 전략★ 뿐이다', () => {
    expect(panel).toContain("const perfCycleShownCounts = items")
    expect(panel).toContain(".filter((i) => scheduledGroup(i.status) === 'active')")
    expect(panel).toContain('.filter((i) => recursiveCycleNote({')
  })
  it('겹치는 회에는 줄을 접는다', () => {
    expect(panel).toContain('shownCycleCounts: perfCycleShownCounts, totalCycles: perf?.total_cycles,')
    expect(panel).toContain('}) ? null : scheduledCycleRow({ totalCycles: perf?.total_cycles })')
  })
  it('성과를 못 받은 회에는 아예 안 세운다', () => {
    expect(panel).toContain('{perfBox.showStats && !!perfCycle && (')
  })
  it('문구를 제 손으로 다시 짓지 않았다(리터럴 0개)', () => {
    expect(panel).not.toContain('반복매매 재진입 누적')
    expect(panel).not.toContain("'누적 ")
  })
})
