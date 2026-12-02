import { describe, it, expect } from 'vitest'
import { enginePulseText, ENGINE_STALE_SEC } from './enginePulse'

describe('enginePulseText', () => {
  it('값이 없으면 아무 말도 하지 않는다 — 「정상」이라고 지어내지 않는다(§178)', () => {
    expect(enginePulseText(null)).toBeNull()
    expect(enginePulseText(undefined)).toBeNull()
  })

  it('말이 안 되는 값(음수·NaN)도 지어내지 않는다', () => {
    expect(enginePulseText(-1)).toBeNull()
    expect(enginePulseText(NaN)).toBeNull()
  })

  it('한 주기 안이면 살아 있다고 말한다', () => {
    expect(enginePulseText(0)).toEqual({ text: '엔진 정상 0초 전 확인', stale: false })
    expect(enginePulseText(29)).toEqual({ text: '엔진 정상 29초 전 확인', stale: false })
  })

  it('★거짓 경고를 안 낸다★ 한두 주기 늦는 것만으로는 멈췄다고 하지 않는다', () => {
    expect(enginePulseText(ENGINE_STALE_SEC - 1)?.stale).toBe(false)
  })

  it('세 주기를 넘기면 멈춘 것으로 본다', () => {
    expect(enginePulseText(ENGINE_STALE_SEC)).toEqual({ text: '엔진 응답 없음 1분째', stale: true })
    expect(enginePulseText(600)).toEqual({ text: '엔진 응답 없음 10분째', stale: true })
  })

  it('throttle 5분(300초)에 걸린 점검 시각과 달리, 이 값은 그 창 안에서도 정상이라고 말한다', () => {
    // last_check_at 은 최대 300초 뒤처질 수 있다. 그동안에도 루프는 30초마다 돈다.
    expect(enginePulseText(30)?.stale).toBe(false)
  })
})
