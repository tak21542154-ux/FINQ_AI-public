import { describe, it, expect } from 'vitest'
import {
  SNIPER_TRADE_LIMIT_MAX,
  sniperSymbolMoreNote,
  sniperTradeMoreView,
} from './sniperTradeList'

describe('sniperTradeMoreView', () => {
  it('★잘렸으면 잘렸다고 말한다★ 43건 중 12줄이면 사실과 [더 보기] 를 낸다', () => {
    const v = sniperTradeMoreView({ total: 43, shown: 12, limit: 30 })!
    expect(v.kind).toBe('more')
    expect(v.hidden).toBe(31)
    expect(v.note).toContain('전체 43건 중 최근 12건')
    expect(v.nextLimit).toBe(43)      // min(500, 43, 60)
    expect(v.label).toBe('31건 더 보기')
  })

  it('감춘 것이 없으면 아무 말도 덧붙이지 않는다', () => {
    expect(sniperTradeMoreView({ total: 8, shown: 8, limit: 30 })).toBeNull()
    expect(sniperTradeMoreView({ total: 0, shown: 0, limit: 30 })).toBeNull()
  })

  it('★모르는 것을 단정하지 않는다★ total 이 없으면 잘렸다고도 아니라고도 안 한다', () => {
    expect(sniperTradeMoreView({ total: null, shown: 12, limit: 30 })).toBeNull()
    expect(sniperTradeMoreView({ total: undefined, shown: 12 })).toBeNull()
    expect(sniperTradeMoreView({ total: NaN, shown: 12 })).toBeNull()
    expect(sniperTradeMoreView({ total: -3, shown: 12 })).toBeNull()
  })

  it('다음 조회는 직전의 두 배까지만 — 상한까지 한 번에 뛰지 않는다', () => {
    expect(sniperTradeMoreView({ total: 500, shown: 30, limit: 30 })!.nextLimit).toBe(60)
    expect(sniperTradeMoreView({ total: 500, shown: 60, limit: 60 })!.nextLimit).toBe(120)
    expect(sniperTradeMoreView({ total: 500, shown: 120, limit: 120 })!.nextLimit).toBe(240)
  })

  it('라우트 상한을 넘겨 보내지 않는다', () => {
    const v = sniperTradeMoreView({ total: 4000, shown: 300, limit: 300 })!
    expect(v.nextLimit).toBe(SNIPER_TRADE_LIMIT_MAX)
  })

  it('상한까지 왔는데도 남으면 버튼을 빼고 이유를 밝힌다', () => {
    const v = sniperTradeMoreView({ total: 4000, shown: 500, limit: 500 })!
    expect(v.kind).toBe('at_server_max')
    expect(v.hidden).toBe(3500)
    expect(v.nextLimit).toBeNull()
    expect(v.label).toBeNull()
    expect(v.note).toContain('최대 500건까지')
  })

  it('서버가 limit 보다 적게 줘도 남은 만큼은 더 부를 수 있다', () => {
    // limit 30 을 보냈는데 20건만 왔고 total 은 25 — 5건은 아직 부를 수 있다.
    const v = sniperTradeMoreView({ total: 25, shown: 20, limit: 30 })!
    expect(v.kind).toBe('more')
    expect(v.nextLimit).toBe(25)
    expect(v.label).toBe('5건 더 보기')
  })

  it('더 불러도 늘지 않으면 사실만 말하고 버튼은 안 내민다', () => {
    // 다음 limit(min(500, 50, max(20, 30)) = 30) 이 이미 그린 40줄보다 적다.
    const v = sniperTradeMoreView({ total: 50, shown: 40, limit: 10 })!
    expect(v.kind).toBe('at_server_max')
    expect(v.hidden).toBe(10)
    expect(v.nextLimit).toBeNull()
    expect(v.label).toBeNull()
  })

  it('천 단위는 읽기 쉽게 끊는다', () => {
    expect(sniperTradeMoreView({ total: 1234, shown: 12, limit: 30 })!.note).toContain('1,234건')
  })
})

describe('sniperSymbolMoreNote', () => {
  it('칩이 잘리면 몇 종목이 안 보이는지 말한다', () => {
    expect(sniperSymbolMoreNote(43, 15)).toBe('외 28종목 (전체 43종목 추적 중)')
  })

  it('다 보이면 아무 말도 안 붙인다', () => {
    expect(sniperSymbolMoreNote(15, 15)).toBeNull()
    expect(sniperSymbolMoreNote(0, 0)).toBeNull()
  })

  it('모르면 단정하지 않는다', () => {
    expect(sniperSymbolMoreNote(null, 15)).toBeNull()
    expect(sniperSymbolMoreNote(undefined, undefined)).toBeNull()
  })
})
