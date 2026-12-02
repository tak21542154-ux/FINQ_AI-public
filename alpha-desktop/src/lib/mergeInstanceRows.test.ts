/**
 * mergeInstanceRows — 서버 목록을 로컬 위에 얹을 때 **멎은 모의 계좌의 마지막으로 잰
 * 평가금액**을 세우는가(2026-09-18 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹).
 *
 * 여기서 못질하는 것은 둘이다 — ⑴ 없던 값을 세운다 ⑵ **아는 값을 덮지 않는다.**
 */
import { describe, it, expect } from 'vitest'
import { mergeInstanceRows, type InstanceRowLike } from './mergeInstanceRows'
import type { TradingInstance } from '../types'

const SNAP = {
  ts: '2026-09-17T06:30:00+00:00',
  total_asset: 10_450_000,
  balance: 4_450_000,
  stock_value: 6_000_000,
  pnl: 450_000,
  realized_pnl: 0,
  partial: false,
}

const ROW: InstanceRowLike = {
  id: 7,
  name: '모의투자',
  broker_type: 'mock',
  asset_class: 'stock',
  connection_type: 'openapi',
  account_no: 'MOCK-7',
  is_mock: true,
  status: 'stopped',
  config: { mock_state: { snapshots: [SNAP] } },
}

const local = (over: Partial<TradingInstance> = {}): TradingInstance => ({
  id: 'inst_7',
  backendId: 7,
  name: '모의투자',
  brokerType: 'mock',
  brokerName: '모의투자',
  assetClass: 'stock',
  accountNo: 'MOCK-7',
  isMock: true,
  status: 'stopped',
  totalAsset: 0,
  todayProfit: 0,
  todayProfitRate: 0,
  runningStrategies: 0,
  createdAt: '2026-09-01T00:00:00.000Z',
  ...over,
})

describe('mergeInstanceRows — 멎은 모의 계좌의 평가금액', () => {
  it('종전에는 0 이라 표가 「아직 받지 못했습니다」였다 — 이제 잰 값을 세운다', () => {
    const [m] = mergeInstanceRows([ROW], [local()])
    expect(m.totalAsset).toBe(10_450_000)
    expect(m.mockAssetAsOf).toBe('2026-09-17T06:30:00+00:00')
  })

  it('로컬 기록이 아예 없는 PC(재설치·다른 PC)에서도 선다', () => {
    const [m] = mergeInstanceRows([ROW], [])
    expect(m.totalAsset).toBe(10_450_000)
  })

  it('★이미 동기화로 받은 값은 덮지 않는다★ 그쪽이 더 최신이다', () => {
    const [m] = mergeInstanceRows(
      [ROW],
      [local({ totalAsset: 12_000_000, assetSynced: true })],
    )
    expect(m.totalAsset).toBe(12_000_000)
    expect(m.mockAssetAsOf).toBeUndefined()
  })

  it('«받아 보니 0원» 인 계좌도 덮지 않는다 — `assetSynced` 가 근거다', () => {
    const [m] = mergeInstanceRows([ROW], [local({ totalAsset: 0, assetSynced: true })])
    expect(m.totalAsset).toBe(0)
    expect(m.mockAssetAsOf).toBeUndefined()
  })

  it('실계좌는 한 글자도 안 바뀐다', () => {
    const [m] = mergeInstanceRows([{ ...ROW, is_mock: false }], [local({ isMock: false })])
    expect(m.totalAsset).toBe(0)
    expect(m.mockAssetAsOf).toBeUndefined()
  })

  it('되돌린 계좌(서버가 `mock_state` 를 지운 뒤)는 종전 그대로 0 이다', () => {
    const [m] = mergeInstanceRows([{ ...ROW, config: {} }], [local()])
    expect(m.totalAsset).toBe(0)
    expect(m.mockAssetAsOf).toBeUndefined()
  })

  it('종전 보존 규약은 그대로다 — 이름·연결방식·스냅샷 플래그', () => {
    const [m] = mergeInstanceRows(
      [{ ...ROW, config: {} }],
      [local({ brokerName: '내 연습계좌', connectionType: 'ocx', pnlSynced: true })],
    )
    expect(m.brokerName).toBe('내 연습계좌')
    expect(m.pnlSynced).toBe(true)
    expect(m.connectionType).toBe('openapi')
  })
})
