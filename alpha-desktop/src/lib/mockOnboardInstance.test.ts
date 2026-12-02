import { describe, it, expect } from 'vitest'
import {
  MOCK_BASE_NAME,
  planMockOnboard,
  type MockOnboardRow,
} from './mockOnboardInstance'

const row = (over: Partial<MockOnboardRow> & { id: number }): MockOnboardRow => ({
  name: '이름',
  broker_type: 'kiwoom',
  account_no: '',
  is_mock: false,
  status: 'stopped',
  ...over,
})

describe('planMockOnboard — 온보딩 건너뛰기가 모의투자 계좌를 또 만들지 않게 한다', () => {
  it('첫 고객(목록이 비어 있음) — 기본 이름으로 만든다', () => {
    const plan = planMockOnboard([])
    expect(plan.action).toBe('create')
    expect(plan.existing).toBeNull()
    expect(plan.name).toBe(MOCK_BASE_NAME)
  })

  it('★이 조각이 고치는 자리★ 이미 모의투자 계좌가 있으면 새로 만들지 않고 그것을 쓴다', () => {
    const rows = [row({ id: 7, name: '모의투자', broker_type: 'mock', is_mock: true })]
    const plan = planMockOnboard(rows)
    expect(plan.action).toBe('reuse')
    expect(plan.existing?.id).toBe(7)
    expect(plan.name).toBe('모의투자')
  })

  it('고객이 모의투자 계좌 이름을 직접 고쳐 뒀어도 그 계좌를 쓴다(이름으로 찾지 않는다)', () => {
    const rows = [row({ id: 9, name: '연습용', broker_type: 'mock', is_mock: true })]
    const plan = planMockOnboard(rows)
    expect(plan.action).toBe('reuse')
    expect(plan.existing?.id).toBe(9)
    // 저장된 이름을 소급해 바꾸지 않는다 — 고객이 고친 이름 그대로다.
    expect(plan.name).toBe('연습용')
  })

  it('실계좌만 있으면 모의투자를 새로 만든다(실계좌를 모의로 착각하지 않는다)', () => {
    const rows = [
      row({ id: 1, name: '키움증권 실계좌', broker_type: 'kiwoom' }),
      row({ id: 2, name: '업비트 실계좌', broker_type: 'upbit' }),
    ]
    const plan = planMockOnboard(rows)
    expect(plan.action).toBe('create')
    expect(plan.name).toBe(MOCK_BASE_NAME)
  })

  it('다른 브로커 계좌를 고객이 `모의투자` 로 개명해 뒀으면 이름을 비켜 준다', () => {
    const rows = [row({ id: 3, name: '모의투자', broker_type: 'kiwoom', is_mock: true })]
    const plan = planMockOnboard(rows)
    expect(plan.action).toBe('create')
    expect(plan.name).toBe('모의투자 2')
  })

  it('`모의투자 2` 까지 차 있으면 `모의투자 3` 을 준다', () => {
    const rows = [
      row({ id: 3, name: '모의투자', broker_type: 'kiwoom' }),
      row({ id: 4, name: '모의투자 2', broker_type: 'korea' }),
    ]
    expect(planMockOnboard(rows).name).toBe('모의투자 3')
  })

  it('★조회 실패(null)는 빈 목록과 다르게 다룬다★ 고객을 막지 않고 기본 이름으로 만든다', () => {
    const plan = planMockOnboard(null)
    expect(plan.action).toBe('create')
    expect(plan.existing).toBeNull()
    expect(plan.name).toBe(MOCK_BASE_NAME)
  })

  it('모의투자 계좌가 둘 이상 이미 있어도(과거에 생긴 중복) 셋째를 만들지 않는다', () => {
    const rows = [
      row({ id: 5, name: '모의투자', broker_type: 'mock', is_mock: true }),
      row({ id: 6, name: '모의투자', broker_type: 'mock', is_mock: true }),
    ]
    const plan = planMockOnboard(rows)
    expect(plan.action).toBe('reuse')
    expect(plan.existing?.id).toBe(5)
  })
})
