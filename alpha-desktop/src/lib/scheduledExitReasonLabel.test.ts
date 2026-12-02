import { describe, it, expect } from 'vitest'
import { scheduledExitReasonLabel } from './scheduledExitReasonLabel'

describe('scheduledExitReasonLabel — 종료 내역이 내부 이름을 그대로 찍지 않는다', () => {
  it('실전 엔진이 실제로 남기는 사유를 전부 한글로 바꾼다', () => {
    // 근거: `scheduled_strategy_engine.py` — `_check_exit_condition`(take_profit·
    // stop_loss·hold_line_stop·trailing_stop) · `close_time`(:4453) ·
    // `circuit_breaker`(:1503) · `auto_hold_done`(:3269).
    expect(scheduledExitReasonLabel('take_profit')).toBe('목표가 도달(TP)')
    expect(scheduledExitReasonLabel('stop_loss')).toBe('손절가 도달(SL)')
    expect(scheduledExitReasonLabel('trailing_stop')).toBe('트레일링 스탑')
    expect(scheduledExitReasonLabel('hold_line_stop')).toBe('자동보유선 이탈')
    expect(scheduledExitReasonLabel('circuit_breaker')).toBe('서킷브레이커 정지(주문 연속 실패)')
    expect(scheduledExitReasonLabel('auto_hold_done')).toBe('자동보유 종료')
    expect(scheduledExitReasonLabel('close_time')).toBe('종가 청산')
    expect(scheduledExitReasonLabel('expired')).toBe('라이선스 만료·계정 정지')
  })

  it('사유가 비면 빈 문자열 — 부르는 쪽이 상태 이름으로 되돌아간다', () => {
    expect(scheduledExitReasonLabel('')).toBe('')
    expect(scheduledExitReasonLabel(null)).toBe('')
    expect(scheduledExitReasonLabel(undefined)).toBe('')
    expect(scheduledExitReasonLabel('   ')).toBe('')
  })

  it('자동보유선(#8) 청산 두 갈래도 한글로 적는다', () => {
    // 이 둘이 표에 없어서 자동보유선을 쓴 고객만 영문 내부 이름을 읽었다
    // (`scheduled_strategy_engine.py:4487`·`:3154` → `:2453` 이 행에 적는다).
    expect(scheduledExitReasonLabel('auto_hold_floor')).toBe('자동보유선 플로어')
    expect(scheduledExitReasonLabel('auto_hold_final')).toBe('자동보유선 마무리')
  })

  it('모르는 사유는 지우지 않고 원문 그대로 남긴다(§178)', () => {
    // 빈칸으로 만들면 고객은 무엇 때문에 잘렸는지 영영 못 본다.
    // (`split_exit` 은 `first=False` 갈래에만 쓰여 행에 닿지 않는다 — 표에 없는 값이다.)
    expect(scheduledExitReasonLabel('split_exit')).toBe('split_exit')
    expect(scheduledExitReasonLabel('some_new_reason')).toBe('some_new_reason')
  })
})
