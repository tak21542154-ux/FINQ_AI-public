import { describe, it, expect } from 'vitest'
import {
  BOOT_TOAST_HIDE_MS,
  bootAutoHideMs,
  bootHasFailure,
  bootIsRunning,
  mergeBootEvent,
  type BootEvent,
} from './bootProgressState'

const ev = (step: string, status: BootEvent['status'], at = 0): BootEvent => ({ step, status, at })

describe('mergeBootEvent', () => {
  it('처음 오는 step 은 뒤에 붙인다', () => {
    const out = mergeBootEvent([ev('ocx_check', 'ok')], ev('bridge_start', 'pending'))
    expect(out.map((e) => e.step)).toEqual(['ocx_check', 'bridge_start'])
  })

  it('같은 step 은 자리를 지키며 갱신된다 (pending → ok)', () => {
    const prev = [ev('ocx_check', 'ok'), ev('bridge_start', 'pending')]
    const out = mergeBootEvent(prev, ev('bridge_start', 'ok', 9))
    expect(out).toHaveLength(2)
    expect(out[1]).toEqual({ step: 'bridge_start', status: 'ok', at: 9 })
  })

  it('원본 배열을 건드리지 않는다', () => {
    const prev = [ev('ocx_check', 'pending')]
    mergeBootEvent(prev, ev('ocx_check', 'fail'))
    expect(prev[0].status).toBe('pending')
  })
})

describe('bootAutoHideMs', () => {
  it('이벤트가 없으면 숨길 것도 없다', () => {
    expect(bootAutoHideMs([])).toBeNull()
  })

  it('★실제 걸린 자리★ ocx_check 만 ok 여도 숨기지 않는다 — Bridge 결과가 아직이다', () => {
    // main.ts:305 ocx_check ok → :306 bridge_start pending → startBridge() 가 5000ms 대기.
    // 예전 판정은 여기서 5초 타이머를 걸어 결과가 오는 순간 토스트를 치웠다.
    const events = [ev('ocx_check', 'ok'), ev('bridge_start', 'pending')]
    expect(bootAutoHideMs(events)).toBeNull()
  })

  it('boot_complete 가 아직이면 숨기지 않는다', () => {
    expect(bootAutoHideMs([ev('ocx_check', 'ok')])).toBeNull()
  })

  it('Bridge 실패는 boot_complete 가 와도 남는다 — 고객이 읽고 닫아야 한다', () => {
    const events = [
      ev('ocx_check', 'ok'),
      ev('bridge_start', 'fail'),
      ev('boot_complete', 'ok'),
    ]
    expect(bootAutoHideMs(events)).toBeNull()
  })

  it('전부 ok/skip 이고 boot_complete 까지 오면 5초 뒤 숨긴다', () => {
    const events = [
      ev('ocx_check', 'ok'),
      ev('bridge_start', 'ok'),
      ev('boot_complete', 'ok'),
    ]
    expect(bootAutoHideMs(events)).toBe(BOOT_TOAST_HIDE_MS)
  })

  it('OCX 미설치(skip) 경로도 예전처럼 5초 뒤 숨긴다', () => {
    // main.ts:315 / :323 — 윈도우 미설치 · mac/linux 갈래.
    const events = [ev('ocx_check', 'skip'), ev('boot_complete', 'ok')]
    expect(bootAutoHideMs(events)).toBe(BOOT_TOAST_HIDE_MS)
  })

  it('boot_complete 자체가 fail 이면 숨기지 않는다', () => {
    expect(bootAutoHideMs([ev('boot_complete', 'fail')])).toBeNull()
  })
})

describe('bootHasFailure / bootIsRunning', () => {
  it('실패를 잡아낸다', () => {
    expect(bootHasFailure([ev('ocx_check', 'ok')])).toBe(false)
    expect(bootHasFailure([ev('ocx_check', 'ok'), ev('bridge_start', 'fail')])).toBe(true)
  })

  it('진행중을 잡아낸다', () => {
    expect(bootIsRunning([ev('bridge_start', 'pending')])).toBe(true)
    expect(bootIsRunning([ev('bridge_start', 'ok')])).toBe(false)
  })
})
