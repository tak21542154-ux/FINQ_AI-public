import { describe, expect, it, beforeEach, vi } from 'vitest'
import {
  canRetryBootStep, registerBootStepRetry, resetBootStepRetries, retryableBootSteps,
  runBootStepRetry, subscribeBootStepRetries, unregisterBootStepRetry,
} from './bootStepRetry'
import type { BootEvent } from './bootProgressState'

const ev = (step: string, status: BootEvent['status']): BootEvent => ({ step, status, at: 0 })

describe('bootStepRetry', () => {
  beforeEach(() => resetBootStepRetries())

  it('등록한 단계를 다시 부른다', () => {
    const fn = vi.fn()
    registerBootStepRetry('hydrate', fn)
    expect(runBootStepRetry('hydrate')).toBe(true)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('등록이 없으면 아무 일도 하지 않는다 — 죽은 버튼을 만들지 않는다', () => {
    expect(runBootStepRetry('hydrate')).toBe(false)
    expect(retryableBootSteps()).toEqual([])
  })

  it('되돌려 준 함수로 등록이 풀린다(언마운트 뒤 죽은 클로저 방지)', () => {
    const fn = vi.fn()
    const off = registerBootStepRetry('hydrate', fn)
    off()
    expect(runBootStepRetry('hydrate')).toBe(false)
    expect(fn).not.toHaveBeenCalled()
  })

  it('같은 step 을 다시 등록하면 뒤엣것이 이긴다', () => {
    const old = vi.fn()
    const fresh = vi.fn()
    registerBootStepRetry('hydrate', old)
    registerBootStepRetry('hydrate', fresh)
    runBootStepRetry('hydrate')
    expect(old).not.toHaveBeenCalled()
    expect(fresh).toHaveBeenCalledTimes(1)
    expect(retryableBootSteps()).toEqual(['hydrate'])
  })

  it('낡은 해제 함수는 새 등록을 지우지 않는다', () => {
    const old = vi.fn()
    const fresh = vi.fn()
    const offOld = registerBootStepRetry('hydrate', old)
    registerBootStepRetry('hydrate', fresh)
    offOld()
    expect(runBootStepRetry('hydrate')).toBe(true)
    expect(fresh).toHaveBeenCalledTimes(1)
  })

  it('구독자는 붙는 즉시 현재 목록을 받고, 이후 변화도 받는다', () => {
    registerBootStepRetry('hydrate', () => {})
    const seen: string[][] = []
    const off = subscribeBootStepRetries((steps) => seen.push(steps))
    expect(seen[0]).toEqual(['hydrate'])
    unregisterBootStepRetry('hydrate')
    expect(seen[1]).toEqual([])
    off()
    registerBootStepRetry('hydrate', () => {})
    expect(seen).toHaveLength(2)
  })

  // ★이 조각의 회귀★ 실패로 닫힌 단계에만 버튼이 뜬다.
  it('실패한 단계에만 [다시 시도] 를 그린다', () => {
    const steps = ['hydrate']
    expect(canRetryBootStep(ev('hydrate', 'fail'), steps)).toBe(true)
    // 자동 재시도가 도는 중(pending)에는 안 그린다 — 누르면 조회가 겹쳐 나간다.
    expect(canRetryBootStep(ev('hydrate', 'pending'), steps)).toBe(false)
    expect(canRetryBootStep(ev('hydrate', 'ok'), steps)).toBe(false)
    expect(canRetryBootStep(ev('hydrate', 'skip'), steps)).toBe(false)
  })

  it('등록되지 않은 단계는 실패해도 버튼을 그리지 않는다(§178)', () => {
    expect(canRetryBootStep(ev('bridge_start', 'fail'), ['hydrate'])).toBe(false)
    expect(canRetryBootStep(ev('bridge_start', 'fail'), [])).toBe(false)
  })
})
