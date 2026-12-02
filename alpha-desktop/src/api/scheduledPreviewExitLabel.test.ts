/**
 * 미리보기 **청산 사유** 문구 — `scheduledPreviewExitLabel`.
 *
 * 왜 필요한가: 엔진이 내주는 `exit_reason` 은 내부 이름이다. 폰 등록 화면은
 * 그 원문을 괄호에 그대로 찍어, 폰 고객만 "청산 … (take_profit)" 을 읽었다.
 * 표에 없는 값을 **지우지 않는 것**도 함께 고정한다 — 빈칸이 되면 고객은
 * 무엇 때문에 잘렸는지 못 본다(§178).
 */
import { describe, it, expect } from 'vitest'
import { scheduledPreviewExitLabel } from '../lib/scheduledEntry'

describe('scheduledPreviewExitLabel', () => {
  it('엔진의 내부 이름을 고객 말로 바꾼다', () => {
    expect(scheduledPreviewExitLabel('take_profit')).toBe('목표가 도달(TP)')
    expect(scheduledPreviewExitLabel('stop_loss')).toBe('손절가 도달(SL)')
    expect(scheduledPreviewExitLabel('trailing_stop')).toBe('트레일링 스탑')
  })

  it('미청산도 내부 이름으로 새지 않는다', () => {
    expect(scheduledPreviewExitLabel('open_position')).toBe('미청산(보유 중)')
  })

  it('모르는 사유는 지우지 않고 그대로 남긴다', () => {
    expect(scheduledPreviewExitLabel('circuit_breaker')).toBe('circuit_breaker')
  })

  it('사유가 없으면 없다고 적는다 — 지어내지 않는다', () => {
    expect(scheduledPreviewExitLabel('')).toBe('-')
    expect(scheduledPreviewExitLabel(null)).toBe('-')
    expect(scheduledPreviewExitLabel(undefined)).toBe('-')
  })
})
