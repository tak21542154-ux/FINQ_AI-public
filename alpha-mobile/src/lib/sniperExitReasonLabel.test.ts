import { describe, it, expect } from 'vitest'
import { sniperExitReasonLabel } from './sniperExitReasonLabel'

describe('sniperExitReasonLabel — SNIPER 거래내역이 내부 이름을 그대로 찍지 않는다', () => {
  it('봇이 남기는 사유 다섯을 전부 한글로 바꾼다', () => {
    // 근거: `models.py:525` 의 칸 주석(take_profit / stop_loss / trailing_stop /
    // timeout / shutdown)과 `wild_sniper.py` 의 설정칸·`_liquidate_all()`.
    expect(sniperExitReasonLabel('take_profit')).toBe('목표가 도달(TP)')
    expect(sniperExitReasonLabel('stop_loss')).toBe('손절가 도달(SL)')
    expect(sniperExitReasonLabel('trailing_stop')).toBe('트레일링 스탑')
    expect(sniperExitReasonLabel('timeout')).toBe('보유시간 초과(시장가 정리)')
    expect(sniperExitReasonLabel('shutdown')).toBe('봇 정지 시 정리')
  })

  it('영문 내부 이름이 한 벌도 새지 않는다', () => {
    // 이 다섯 중 하나라도 표에서 빠지면 그 회차의 고객은 그 값을 영문으로 읽는다.
    for (const r of ['take_profit', 'stop_loss', 'trailing_stop', 'timeout', 'shutdown']) {
      expect(sniperExitReasonLabel(r)).not.toBe(r)
      expect(sniperExitReasonLabel(r)).not.toMatch(/[a-z_]{4,}/)
    }
  })

  it('익절·손절·트레일링은 예약매매 표와 같은 낱말이다', () => {
    // 같은 고객이 두 화면에서 같은 청산을 다른 말로 읽을 이유가 없다.
    expect(sniperExitReasonLabel('take_profit')).toBe('목표가 도달(TP)')
    expect(sniperExitReasonLabel('stop_loss')).toBe('손절가 도달(SL)')
    expect(sniperExitReasonLabel('trailing_stop')).toBe('트레일링 스탑')
  })

  it('사유가 비면 빈 문자열 — 부르는 쪽이 구분점째 뺀다', () => {
    // `exit_reason` 의 기본값이 빈 문자열이라(`models.py:525`) 실제로 온다.
    expect(sniperExitReasonLabel('')).toBe('')
    expect(sniperExitReasonLabel(null)).toBe('')
    expect(sniperExitReasonLabel(undefined)).toBe('')
    expect(sniperExitReasonLabel('   ')).toBe('')
  })

  it('모르는 사유는 지우지 않고 원문 그대로 남긴다(§178)', () => {
    // 빈칸으로 만들면 고객은 무엇 때문에 잘렸는지 영영 못 본다.
    expect(sniperExitReasonLabel('daily_loss_limit')).toBe('daily_loss_limit')
    expect(sniperExitReasonLabel('some_new_reason')).toBe('some_new_reason')
  })

  it('예약매매 전용 사유는 이 표에 없다 — 원문 그대로 남는다', () => {
    // 표를 합치면 `check_qty_text_parity.py` 의 예약매매 짝이 먼저 깨진다.
    expect(sniperExitReasonLabel('circuit_breaker')).toBe('circuit_breaker')
    expect(sniperExitReasonLabel('auto_hold_floor')).toBe('auto_hold_floor')
  })
})
