import { describe, it, expect } from 'vitest'
import {
  isRunningStrategy,
  countRunningByInstance,
  strategyCountView,
  strategyCountFailNote,
  STRATEGY_COUNT_NOTE_HEAD,
  isTruncated,
  SCHEDULED_LIST_LIMIT,
} from './instanceStrategyCounts'
import type { ScheduledStrategyDto } from '../api/backend'

function s(over: Partial<ScheduledStrategyDto> = {}): ScheduledStrategyDto {
  return {
    id: 1,
    user_id: 1,
    instance_id: 10,
    asset_class: 'stock',
    symbol: '005930',
    symbol_name: '삼성전자',
    entry_condition_type: 'price_below',
    entry_value: 0,
    entry_size_type: 'krw',
    entry_size_value: 0,
    take_profit_pct: 0,
    stop_loss_pct: 0,
    trailing_arm_pct: null,
    trailing_distance_pct: null,
    use_market_exit: false,
    status: 'pending_entry',
    entry_filled_at: null,
    entry_fill_price: 0,
    entry_fill_qty: 0,
    exit_filled_at: null,
    exit_fill_price: 0,
    exit_reason: '',
    ...over,
  } as ScheduledStrategyDto
}

describe('isRunningStrategy', () => {
  it('진입 대기·진입 완료만 돌고 있는 것으로 센다', () => {
    expect(isRunningStrategy('pending_entry')).toBe(true)
    expect(isRunningStrategy('entered')).toBe(true)
  })
  it('멈춘 것·끝난 것은 세지 않는다', () => {
    for (const st of ['paused', 'exited', 'expired', 'cancelled']) {
      expect(isRunningStrategy(st)).toBe(false)
    }
  })
})

describe('countRunningByInstance', () => {
  it('인스턴스별로 실행 중인 것만 센다', () => {
    const counts = countRunningByInstance([
      s({ id: 1, instance_id: 10, status: 'pending_entry' }),
      s({ id: 2, instance_id: 10, status: 'entered' }),
      s({ id: 3, instance_id: 10, status: 'exited' }),
      s({ id: 4, instance_id: 11, status: 'entered' }),
      s({ id: 5, instance_id: 12, status: 'cancelled' }),
    ])
    expect(counts).toEqual({ 10: 2, 11: 1 })
  })
  it('응답이 없거나 배열이 아니면 빈 표', () => {
    expect(countRunningByInstance(null)).toEqual({})
    expect(countRunningByInstance(undefined)).toEqual({})
    expect(countRunningByInstance([] as ScheduledStrategyDto[])).toEqual({})
  })
})

describe('strategyCountView', () => {
  it('아직 못 받았으면 숫자를 찍지 않는다', () => {
    const v = strategyCountView(false, 10, {})
    expect(v.kind).toBe('unknown')
  })
  it('백엔드 id 가 없으면 0 이라고 단정하지 않는다', () => {
    // ★막는 쪽으로 틀리지 않는다★ 서버에 전략이 있어도 이을 열쇠가 없다.
    const v = strategyCountView(true, undefined, { 10: 3 })
    expect(v.kind).toBe('unknown')
  })
  it('받았고 0 건이면 0 을 찍는다 — 이건 센 값이다', () => {
    expect(strategyCountView(true, 10, {})).toEqual({ kind: 'value', count: 0, atLeast: false })
  })
  it('받았고 있으면 그 수를 찍는다', () => {
    expect(strategyCountView(true, 10, { 10: 2 })).toEqual({ kind: 'value', count: 2, atLeast: false })
  })
  it('서버 목록이 잘렸으면 단정하지 않는다(N+)', () => {
    expect(strategyCountView(true, 10, { 10: 2 }, true)).toEqual({
      kind: 'value', count: 2, atLeast: true,
    })
  })
})

describe('isTruncated', () => {
  it('서버 상한(200)에 닿으면 잘렸을 수 있다고 본다', () => {
    expect(SCHEDULED_LIST_LIMIT).toBe(200)
    expect(isTruncated(200)).toBe(true)
    expect(isTruncated(3, 200)).toBe(true)
  })
  it('상한에 못 미치면 전건을 받은 것이다', () => {
    expect(isTruncated(0)).toBe(false)
    expect(isTruncated(199, 12)).toBe(false)
  })
})

describe('strategyCountFailNote', () => {
  it('사유를 모르면 원인을 고르지 않는다 — 머리말만 싣는다', () => {
    expect(strategyCountFailNote(null)).toBe(`${STRATEGY_COUNT_NOTE_HEAD}.`)
    expect(strategyCountFailNote(undefined)).toBe(`${STRATEGY_COUNT_NOTE_HEAD}.`)
    expect(strategyCountFailNote('   ')).toBe(`${STRATEGY_COUNT_NOTE_HEAD}.`)
  })

  it('★원인을 단정하던 옛 문장을 되살리지 않는다★', () => {
    for (const r of [null, '서버에 연결하지 못했습니다.', '세션이 만료되었습니다.']) {
      expect(strategyCountFailNote(r)).not.toContain('로그인과 서버 연결을 확인')
    }
  })

  it('사유를 알면 그 말을 그대로 싣는다', () => {
    expect(strategyCountFailNote('세션이 만료되었습니다. 다시 로그인해주세요.')).toBe(
      `${STRATEGY_COUNT_NOTE_HEAD} — 세션이 만료되었습니다. 다시 로그인해주세요.`,
    )
  })
})
