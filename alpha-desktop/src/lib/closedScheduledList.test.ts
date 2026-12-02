import { describe, it, expect } from 'vitest'
import {
  CLOSED_SCHEDULED_ROWS,
  SCHEDULED_LIST_SERVER_CAP,
  closedScheduledMoreView,
  scheduledListCapNote,
} from './closedScheduledList'

describe('closedScheduledMoreView', () => {
  it('★잘렸으면 잘렸다고 말한다★ 43건 중 10줄이면 사실과 [더 보기] 를 낸다', () => {
    const v = closedScheduledMoreView({ total: 43, shown: 10 })!
    expect(v.hidden).toBe(33)
    expect(v.note).toContain('받은 43건 중 최근 10건')
    expect(v.nextShown).toBe(20) // 직전의 두 배
    expect(v.label).toBe('10건 더 보기')
  })

  it("★'전체' 라고 단정하지 않는다★ 라우트가 200 고정이라 손에 든 수만 말한다", () => {
    const v = closedScheduledMoreView({ total: 200, shown: 10 })!
    expect(v.note).toContain('받은 200건')
    expect(v.note).not.toContain('전체')
  })

  it('감춘 것이 없으면 아무 말도 덧붙이지 않는다', () => {
    expect(closedScheduledMoreView({ total: 7, shown: 7 })).toBeNull()
    expect(closedScheduledMoreView({ total: 0, shown: 0 })).toBeNull()
    expect(closedScheduledMoreView({ total: 3, shown: 10 })).toBeNull()
  })

  it('마지막 확장은 손에 든 건수를 넘지 않는다', () => {
    const v = closedScheduledMoreView({ total: 25, shown: 20 })!
    expect(v.nextShown).toBe(25)
    expect(v.label).toBe('5건 더 보기')
    expect(closedScheduledMoreView({ total: 25, shown: 25 })).toBeNull()
  })

  it('★모르는 값을 지어내지 않는다★ 값이 이상하면 null', () => {
    expect(closedScheduledMoreView({ total: null, shown: 10 })).toBeNull()
    expect(closedScheduledMoreView({ total: 43, shown: undefined })).toBeNull()
    expect(closedScheduledMoreView({ total: Number.NaN, shown: 10 })).toBeNull()
    expect(closedScheduledMoreView({ total: -1, shown: 10 })).toBeNull()
  })

  it('첫 줄 수는 고치기 전 화면과 같다', () => {
    expect(CLOSED_SCHEDULED_ROWS).toBe(10)
    // shown 이 0 이어도 첫 확장은 기본 줄 수까지 간다(0 의 두 배는 0 이므로).
    expect(closedScheduledMoreView({ total: 43, shown: 0 })!.nextShown).toBe(10)
  })
})

describe('★조각 ㋢′★ 백테스트 미리보기 체결표(첫 줄 20)도 같은 함수를 쓴다', () => {
  // BacktestPreviewModal 은 `trade_count` 를 '거래수' 카드로 찍으면서
  // 표는 `slice(0, 20)` 고정이었다. 서버가 자르지 않아(`trade_count === trades.length`)
  // 배열이 통째로 손에 있는 — 예약매매 '종료 내역' 과 같은 로컬 확장 갈래다.

  it('137건 중 20줄이면 몇 건을 감추는지 말하고 두 배로만 늘린다', () => {
    const v = closedScheduledMoreView({ total: 137, shown: 20 })!
    expect(v.hidden).toBe(117)
    expect(v.note).toBe('받은 137건 중 최근 20건입니다.')
    expect(v.nextShown).toBe(40)
    expect(v.label).toBe('20건 더 보기')
  })

  it('20건 이하면 잘린 것이 없으므로 아무 말도 덧붙이지 않는다', () => {
    expect(closedScheduledMoreView({ total: 20, shown: 20 })).toBeNull()
    expect(closedScheduledMoreView({ total: 7, shown: 7 })).toBeNull()
  })

  it('끝까지 누르면 마지막은 손에 든 건수에서 멈춘다', () => {
    expect(closedScheduledMoreView({ total: 137, shown: 80 })!.nextShown).toBe(137)
    expect(closedScheduledMoreView({ total: 137, shown: 137 })).toBeNull()
  })
})

describe('★조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹²⁾★ 서버가 목록을 잘랐으면 그 사실을 말한다', () => {
  it('받은 수가 캡에 못 미치면 아무 말도 안 한다 — 모르는 것을 캡이라 하지 않는다', () => {
    expect(scheduledListCapNote(199)).toBeNull()
    expect(scheduledListCapNote(0)).toBeNull()
    expect(scheduledListCapNote(null)).toBeNull()
    expect(scheduledListCapNote(undefined)).toBeNull()
    expect(scheduledListCapNote(Number.NaN)).toBeNull()
  })

  it('캡에 닿으면 «전부» 라고 하지 않고 한계만 말한다', () => {
    const n = scheduledListCapNote(SCHEDULED_LIST_SERVER_CAP)!
    expect(n).toContain('최대 200건까지 받았습니다')
    expect(n).toContain('이보다 오래된 예약매매는 여기에 없을 수 있습니다')
    expect(n).not.toContain('전체')
  })

  it('★막다른 골목이던 자리★ 다 그렸어도 캡에 닿았으면 꼬리줄이 남는다', () => {
    // [더 보기] 를 끝까지 누른 화면. 종전에는 `null` 이라 꼬리줄이 통째로 사라졌다.
    const v = closedScheduledMoreView({ total: 200, shown: 200, received: 200 })!
    expect(v.hidden).toBe(0)
    expect(v.note).toContain('최대 200건까지 받았습니다')
    // 더 달라고 물을 수단이 없으므로 버튼은 안 낸다.
    expect(v.label).toBeNull()
    expect(v.nextShown).toBeNull()
  })

  it('캡은 «목록 전체» 로 센다 — 진행 190 + 종료 10 도 닿은 것이다', () => {
    const v = closedScheduledMoreView({ total: 10, shown: 10, received: 200 })!
    expect(v.note).toContain('최대 200건까지 받았습니다')
    expect(v.label).toBeNull()
  })

  it('감춘 줄도 있으면 두 사실을 한 줄에 같이 말한다', () => {
    const v = closedScheduledMoreView({ total: 200, shown: 10, received: 200 })!
    expect(v.note).toContain('받은 200건 중 최근 10건입니다.')
    expect(v.note).toContain('최대 200건까지 받았습니다')
    expect(v.label).toBe('10건 더 보기')
    expect(v.nextShown).toBe(20)
  })

  it('★`received` 를 안 넘기면 종전과 한 글자도 안 다르다★ (백테스트 미리보기 갈래)', () => {
    expect(closedScheduledMoreView({ total: 200, shown: 200 })).toBeNull()
    expect(closedScheduledMoreView({ total: 137, shown: 137 })).toBeNull()
    const v = closedScheduledMoreView({ total: 200, shown: 10 })!
    expect(v.note).toBe('받은 200건 중 최근 10건입니다.')
  })

  it('폰과 같은 문장 꼴이다 — 바뀐 낱말은 「체결」→「예약매매」 하나뿐', () => {
    // alpha-mobile/src/lib/executedList.ts `executedCapNote` 와 맞춘다.
    expect(scheduledListCapNote(200)).toBe(
      '서버가 한 번에 주는 최대 200건까지 받았습니다 — 이보다 오래된 예약매매는 여기에 없을 수 있습니다.',
    )
  })
})
