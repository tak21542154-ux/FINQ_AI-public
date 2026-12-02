import { describe, it, expect } from 'vitest'
import { derivativesRunStateView } from './derivativesRunState'

describe('derivativesRunStateView', () => {
  it('계좌 목록을 못 읽었으면 정지로도 가동으로도 단정하지 않는다', () => {
    const v = derivativesRunStateView({ instance: null, loaded: false })
    expect(v.tone).toBe('unknown')
    expect(v.active).toBe(false)
    expect(v.label).not.toBe('정지')
    expect(v.actionText).toBe('')      // 못 읽었으면 보낼 곳도 없다
    expect(v.showLiveCaveat).toBe(false)
  })

  it('loaded 를 안 넘기면 못 읽은 것으로 본다', () => {
    expect(derivativesRunStateView({}).tone).toBe('unknown')
  })

  it('읽었는데 볼 계좌가 없으면 "계좌 없음" 이지 "정지" 가 아니다', () => {
    const v = derivativesRunStateView({ instance: null, loaded: true })
    expect(v.tone).toBe('none')
    expect(v.actionText).toBe('')
    expect(v.note).toContain('추가')
  })

  it('가동 중이면 초록으로 말하고 실주문 미검증 안내를 함께 켠다', () => {
    const v = derivativesRunStateView({ instance: { status: 'running', runningStrategies: 3 }, loaded: true })
    expect(v.tone).toBe('on')
    expect(v.active).toBe(true)
    expect(v.note).toContain('3개')
    expect(v.showLiveCaveat).toBe(true)
    expect(v.actionText).not.toBe('')
  })

  it('★전략 수 0 을 집계 결과처럼 말하지 않는다★', () => {
    for (const runningStrategies of [0, undefined, null]) {
      const v = derivativesRunStateView({ instance: { status: 'running', runningStrategies }, loaded: true })
      expect(v.tone).toBe('on')
      expect(v.note).not.toContain('0개')
    }
  })

  it('paused / error / stopped 를 한 덩어리로 뭉개지 않는다', () => {
    const paused = derivativesRunStateView({ instance: { status: 'paused' }, loaded: true })
    const error = derivativesRunStateView({ instance: { status: 'error' }, loaded: true })
    const stopped = derivativesRunStateView({ instance: { status: 'stopped' }, loaded: true })
    expect([paused.tone, error.tone, stopped.tone]).toEqual(['paused', 'error', 'stopped'])
    expect(new Set([paused.label, error.label, stopped.label]).size).toBe(3)
    for (const v of [paused, error, stopped]) {
      expect(v.active).toBe(false)
      expect(v.showLiveCaveat).toBe(false)
      expect(v.actionText).not.toBe('')   // 계좌는 손에 있으니 보낼 곳이 있다
    }
  })

  it('모르는 status 문자열을 정지로 읽지 않는다', () => {
    const v = derivativesRunStateView({ instance: { status: 'weird' }, loaded: true })
    expect(v.tone).toBe('unknown')
    expect(v.active).toBe(false)
    expect(v.actionText).not.toBe('')
  })

  it('status 가 없는 인스턴스도 가동으로 세지 않는다', () => {
    for (const status of [undefined, null]) {
      const v = derivativesRunStateView({ instance: { status }, loaded: true })
      expect(v.tone).toBe('unknown')
      expect(v.active).toBe(false)
      expect(v.showLiveCaveat).toBe(false)
    }
  })

  it('★실주문 미검증 안내는 실제로 가동 중일 때만 켠다★', () => {
    const others = [
      derivativesRunStateView({ instance: null, loaded: false }),
      derivativesRunStateView({ instance: null, loaded: true }),
      derivativesRunStateView({ instance: { status: 'stopped' }, loaded: true }),
      derivativesRunStateView({ instance: { status: 'paused' }, loaded: true }),
      derivativesRunStateView({ instance: { status: 'error' }, loaded: true }),
      derivativesRunStateView({ instance: { status: 'weird' }, loaded: true }),
    ]
    for (const v of others) expect(v.showLiveCaveat).toBe(false)
  })

  it('모든 갈래가 무엇을 해야 하는지 한 줄을 갖는다', () => {
    const all = ['running', 'paused', 'stopped', 'error', 'weird', undefined].map((status) =>
      derivativesRunStateView({ instance: { status }, loaded: true }),
    ).concat([
      derivativesRunStateView({ instance: null, loaded: true }),
      derivativesRunStateView({ instance: null, loaded: false }),
    ])
    for (const v of all) {
      expect(v.label.length).toBeGreaterThan(0)
      expect(v.note.length).toBeGreaterThan(0)
      expect(v.title.length).toBeGreaterThan(10)
    }
  })

  it('가동 중이 아닌 갈래는 초록을 쓰지 않는다', () => {
    const all = ['paused', 'stopped', 'error', 'weird'].map((status) =>
      derivativesRunStateView({ instance: { status }, loaded: true }),
    )
    for (const v of all) expect(v.active).toBe(false)
  })
})
