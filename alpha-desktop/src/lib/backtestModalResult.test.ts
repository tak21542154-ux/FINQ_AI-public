/**
 * backtestModalResult.test.ts — 매매화면 백테스트 모달의 §178 회귀.
 *
 * 못 박는 것: 실데이터를 못 받은 응답(`data_source='none'`)이 왔을 때
 * 0원·0.00% 를 성과로 그리지 않고 백엔드 사유를 그대로 낸다.
 * 그리고 구버전 백엔드(필드 없음)의 결과는 지우지 않는다.
 */
import { describe, it, expect } from 'vitest'
import {
  backtestUnavailableReason,
  BACKTEST_MODAL_UNAVAILABLE,
} from './backtestModalResult'

describe('backtestUnavailableReason', () => {
  it('실데이터면 사유가 없다(결과를 그린다)', () => {
    expect(backtestUnavailableReason({ data_source: 'real', total_trades: 12 })).toBeNull()
    expect(backtestUnavailableReason({ data_source: 'provided', total_trades: 0 })).toBeNull()
  })

  it("data_source='none' 이면 백엔드 note 를 그대로 낸다", () => {
    expect(
      backtestUnavailableReason({
        data_source: 'none',
        note: '일봉 데이터를 가져오지 못했습니다.',
        total_return: 0,
        total_return_pct: 0,
        total_trades: 0,
      }),
    ).toBe('일봉 데이터를 가져오지 못했습니다.')
  })

  it('사유가 없거나 공백뿐이면 지어내지 않고 기본 문구를 쓴다', () => {
    expect(backtestUnavailableReason({ data_source: 'none' })).toBe(BACKTEST_MODAL_UNAVAILABLE)
    expect(backtestUnavailableReason({ data_source: 'none', note: '   ' })).toBe(
      BACKTEST_MODAL_UNAVAILABLE,
    )
  })

  it('구버전 백엔드(data_source 없음)의 결과는 지우지 않는다', () => {
    expect(backtestUnavailableReason({ total_trades: 5, total_return_pct: 3.2 })).toBeNull()
    expect(backtestUnavailableReason({ data_source: '' })).toBeNull()
  })

  it('응답 자체가 없으면 결과를 그리지 않는다', () => {
    expect(backtestUnavailableReason(null)).toBe(BACKTEST_MODAL_UNAVAILABLE)
    expect(backtestUnavailableReason(undefined)).toBe(BACKTEST_MODAL_UNAVAILABLE)
  })

  it('모르는 data_source 값도 결과로 그리지 않는다(트레이닝과 같은 기준)', () => {
    expect(backtestUnavailableReason({ data_source: 'mock' })).toBe(BACKTEST_MODAL_UNAVAILABLE)
    expect(backtestUnavailableReason({ data_source: 'sample', note: '샘플 데이터입니다.' })).toBe(
      '샘플 데이터입니다.',
    )
  })
})
