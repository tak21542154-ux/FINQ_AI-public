import { describe, it, expect } from 'vitest'
import { scheduledRowDeadNotice } from './scheduledRowDead'

const YUANTA = { backendId: 7, brokerType: 'yuanta', brokerName: '유안타증권' }
const IBKR = { backendId: 9, brokerType: 'ibkr', brokerName: '' }
const KIWOOM = { backendId: 3, brokerType: 'kiwoom', brokerName: '키움증권 실계좌' }

describe('scheduledRowDeadNotice', () => {
  it('붙을 수 없는 계좌로 걸린 예약이면 사유를 낸다', () => {
    const n = scheduledRowDeadNotice(7, [KIWOOM, YUANTA])
    expect(n).not.toBeNull()
    expect(n!.mark).toBe('⛔')
    expect(n!.text).toContain('유안타')
  })

  it('해외주식 어댑터 0건 계좌도 잡는다', () => {
    expect(scheduledRowDeadNotice(9, [KIWOOM, IBKR])).not.toBeNull()
  })

  it('붙을 수 있는 계좌면 아무 말도 하지 않는다', () => {
    expect(scheduledRowDeadNotice(3, [KIWOOM, YUANTA])).toBeNull()
  })

  it('★모르는 계좌는 단정하지 않는다★ — 목록에 없는 instance_id 는 null', () => {
    expect(scheduledRowDeadNotice(999, [KIWOOM, YUANTA])).toBeNull()
  })

  it('instance_id 가 없거나 숫자가 아니면 null', () => {
    expect(scheduledRowDeadNotice(undefined, [YUANTA])).toBeNull()
    expect(scheduledRowDeadNotice(null, [YUANTA])).toBeNull()
    expect(scheduledRowDeadNotice(NaN, [YUANTA])).toBeNull()
  })

  it('계좌 목록이 비었거나 없으면 null — 동기화 전에 겁주지 않는다', () => {
    expect(scheduledRowDeadNotice(7, [])).toBeNull()
    expect(scheduledRowDeadNotice(7, null)).toBeNull()
    expect(scheduledRowDeadNotice(7, undefined)).toBeNull()
  })

  it('backendId 가 없는 계좌(백엔드 동기화 전)는 매칭되지 않는다', () => {
    expect(scheduledRowDeadNotice(7, [{ brokerType: 'yuanta' }])).toBeNull()
  })

  it('★지금 고른 계좌와 무관하게 줄마다 따로 센다★', () => {
    const list = [KIWOOM, YUANTA]
    // 키움을 보고 있어도 유안타로 걸린 줄은 여전히 말한다
    expect(scheduledRowDeadNotice(3, list)).toBeNull()
    expect(scheduledRowDeadNotice(7, list)).not.toBeNull()
  })
})
