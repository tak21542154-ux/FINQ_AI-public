/**
 * mainBootRetry — main 프로세스 부팅 단계의 [다시 시도] 등록 (조각 ㋗).
 *
 * 이 조각의 회귀: 「🌉 Bridge 서버 시작 실패」에 버튼이 안 떠서 고객이 앱을 껐다 켜는 것
 * 말고 길이 없던 자리다. 등록이 실제로 붙는지 · preload 가 채널을 안 열어 준 실행에서는
 * **안 붙는지**(§178 — 눌러도 아무 일이 안 나는 버튼은 거짓말이다) 를 못박는다.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  MAIN_RETRY_STEPS,
  canAskMainToRetry,
  clearMainBootRetries,
  isMainRetryableStep,
  syncMainBootRetry,
} from './mainBootRetry'
import {
  canRetryBootStep,
  resetBootStepRetries,
  retryableBootSteps,
  runBootStepRetry,
} from './bootStepRetry'
import type { BootEvent } from './bootProgressState'

const ev = (step: string, status: BootEvent['status']): BootEvent => ({ step, status, at: 1 })

describe('mainBootRetry', () => {
  beforeEach(() => resetBootStepRetries())

  it('main 이 올리는 단계만 대상이다', () => {
    expect(MAIN_RETRY_STEPS).toEqual(['ocx_check', 'bridge_start'])
    expect(isMainRetryableStep('bridge_start')).toBe(true)
    // 렌더러가 올리는 단계는 이미 자기 자리에서 등록한다(조각 ㋖).
    expect(isMainRetryableStep('hydrate')).toBe(false)
    // 결과가 아니라 표식이라 다시 부를 것이 없다.
    expect(isMainRetryableStep('boot_complete')).toBe(false)
  })

  it('Bridge 시작 실패에 [다시 시도] 가 붙고, 누르면 그 단계를 main 에 되부른다', () => {
    const retryBootStep = vi.fn()
    syncMainBootRetry(ev('bridge_start', 'fail'), { retryBootStep })

    expect(retryableBootSteps()).toContain('bridge_start')
    expect(canRetryBootStep(ev('bridge_start', 'fail'), retryableBootSteps())).toBe(true)

    expect(runBootStepRetry('bridge_start')).toBe(true)
    expect(retryBootStep).toHaveBeenCalledWith('bridge_start')
  })

  it('preload 가 채널을 안 열어 준 실행에서는 등록하지 않는다(§178)', () => {
    expect(canAskMainToRetry(undefined)).toBe(false)
    expect(canAskMainToRetry({})).toBe(false)
    expect(canAskMainToRetry({ retryBootStep: () => {} })).toBe(true)

    syncMainBootRetry(ev('bridge_start', 'fail'), {})
    expect(retryableBootSteps()).toEqual([])
  })

  it('성공·건너뜀으로 닫힌 단계에는 버튼을 남기지 않는다', () => {
    const api = { retryBootStep: vi.fn() }
    syncMainBootRetry(ev('ocx_check', 'fail'), api)
    expect(retryableBootSteps()).toContain('ocx_check')

    syncMainBootRetry(ev('ocx_check', 'ok'), api)
    expect(retryableBootSteps()).not.toContain('ocx_check')

    syncMainBootRetry(ev('ocx_check', 'fail'), api)
    syncMainBootRetry(ev('ocx_check', 'skip'), api)
    expect(retryableBootSteps()).not.toContain('ocx_check')
  })

  it('다시 시도가 도는 중(pending)에는 버튼을 그리지 않는다 — 겹쳐 나가면 안 된다', () => {
    const api = { retryBootStep: vi.fn() }
    syncMainBootRetry(ev('bridge_start', 'fail'), api)
    // 등록은 남지만(다음 실패에 다시 쓰인다) 버튼은 fail 줄에만 그려진다.
    syncMainBootRetry(ev('bridge_start', 'pending'), api)
    expect(retryableBootSteps()).toContain('bridge_start')
    expect(canRetryBootStep(ev('bridge_start', 'pending'), retryableBootSteps())).toBe(false)
  })

  it('macOS 처럼 OCX 를 건너뛴 실행에는 아무것도 안 붙는다', () => {
    const api = { retryBootStep: vi.fn() }
    syncMainBootRetry(ev('ocx_check', 'skip'), api)
    syncMainBootRetry(ev('boot_complete', 'ok'), api)
    expect(retryableBootSteps()).toEqual([])
  })

  it('토스트가 사라질 때 남은 등록을 거둔다', () => {
    const api = { retryBootStep: vi.fn() }
    syncMainBootRetry(ev('ocx_check', 'fail'), api)
    syncMainBootRetry(ev('bridge_start', 'fail'), api)
    expect(retryableBootSteps()).toHaveLength(2)

    clearMainBootRetries()
    expect(retryableBootSteps()).toEqual([])
  })

  it('재시도가 또 실패하면 뒤엣것이 이긴다 — 낡은 클로저가 안 남는다', () => {
    const first = vi.fn()
    const second = vi.fn()
    syncMainBootRetry(ev('bridge_start', 'fail'), { retryBootStep: first })
    syncMainBootRetry(ev('bridge_start', 'fail'), { retryBootStep: second })

    runBootStepRetry('bridge_start')
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith('bridge_start')
  })
})
