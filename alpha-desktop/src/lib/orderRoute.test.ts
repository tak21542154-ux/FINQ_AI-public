/**
 * orderRoute - 수동 주문이 어느 길(브리지/서버)로 나가는가 (WO-D1 · 2026-10-28)
 * 결함: PC 국내주식 수동주문이 KIS(REST) 계좌여도 무조건 로컬 키움 브리지로 나갔다.
 */
import { describe, it, expect } from 'vitest'
import {
  pickOrderRoute, planManualOrder, bridgeOrderBlockReason,
  ORDER_BLOCK_MOCK_TAB_REAL_BRIDGE, SERVER_ROUTE_NO_CANCEL_TEXT,
} from './orderRoute'

describe('pickOrderRoute', () => {
  it('OCX 연결 국내주식 -> bridge', () => {
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'kiwoom', connectionType: 'ocx' })).toBe('bridge')
    // 한국투자를 HTS(OCX) 로 붙인 계좌도 연결 방식이 가른다(증권사 이름이 아니다)
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'korea', connectionType: 'ocx' })).toBe('bridge')
  })
  it('openapi 연결 국내주식(KIS·키움 앱키) -> server', () => {
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'korea', connectionType: 'openapi' })).toBe('server')
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'kiwoom', connectionType: 'openapi' })).toBe('server')
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'hantu', connectionType: 'openapi' })).toBe('server')
  })
  it('모의투자 브로커 -> server', () => {
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'mock', connectionType: 'openapi' })).toBe('server')
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'mock' })).toBe('server')
  })
  it('미국주식 -> 연결 방식과 무관하게 server', () => {
    expect(pickOrderRoute({ assetClass: 'us_stock', brokerType: 'kis_us' })).toBe('server')
    expect(pickOrderRoute({ assetClass: 'us_stock', brokerType: 'alpaca', connectionType: 'ocx' })).toBe('server')
  })
  it('코인·선물 -> server', () => {
    expect(pickOrderRoute({ assetClass: 'crypto', brokerType: 'upbit' })).toBe('server')
    expect(pickOrderRoute({ assetClass: 'kr_futures', brokerType: 'korea', connectionType: 'ocx' })).toBe('server')
  })
  it('자산군이 비면 증권사로 추론한다', () => {
    expect(pickOrderRoute({ brokerType: 'upbit' })).toBe('server')
    expect(pickOrderRoute({ brokerType: 'kiwoom', connectionType: 'ocx' })).toBe('bridge')
  })
  it('연결 방식을 모르면(구버전·옛 로컬 계좌) 키움·OCX 전용 증권사만 bridge', () => {
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'kiwoom' })).toBe('bridge')
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'samsung' })).toBe('bridge')
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'korea' })).toBe('server')
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'korea', connectionType: '' })).toBe('server')
  })
  it('대소문자·공백을 흡수한다', () => {
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'korea', connectionType: ' OCX ' })).toBe('bridge')
    expect(pickOrderRoute({ assetClass: 'stock', brokerType: 'korea', connectionType: 'OpenAPI' })).toBe('server')
  })
  it('인스턴스가 없으면 종전대로 bridge', () => {
    expect(pickOrderRoute(null)).toBe('bridge')
    expect(pickOrderRoute(undefined)).toBe('bridge')
  })
})

describe('bridgeOrderBlockReason / planManualOrder', () => {
  const ocxMock = { assetClass: 'stock', brokerType: 'kiwoom', connectionType: 'ocx', isMock: true }
  const ocxLive = { assetClass: 'stock', brokerType: 'kiwoom', connectionType: 'ocx', isMock: false }

  it('모의 탭 + 브리지 real -> 차단(사유 문구)', () => {
    expect(bridgeOrderBlockReason({ isMock: true, bridgeServerKind: 'real' })).toBe(ORDER_BLOCK_MOCK_TAB_REAL_BRIDGE)
    const plan = planManualOrder(ocxMock, 'real')
    expect(plan.route).toBe('bridge')
    expect(plan.blockReason).toBe(ORDER_BLOCK_MOCK_TAB_REAL_BRIDGE)
  })
  it('모의 탭 + 브리지 mock/null -> 보낸다', () => {
    expect(planManualOrder(ocxMock, 'mock').blockReason).toBeNull()
    expect(planManualOrder(ocxMock, null).blockReason).toBeNull()
    expect(planManualOrder(ocxMock, undefined).blockReason).toBeNull()
  })
  it('실계좌 탭 + 브리지 real -> 보낸다', () => {
    expect(planManualOrder(ocxLive, 'real').blockReason).toBeNull()
  })
  it('서버 갈래는 브리지 값을 보지 않는다 - 모의 KIS + 브리지 real 이어도 막지 않는다', () => {
    const kisMock = { assetClass: 'stock', brokerType: 'korea', connectionType: 'openapi', isMock: true }
    expect(planManualOrder(kisMock, 'real')).toEqual({ route: 'server', blockReason: null })
    const us = { assetClass: 'us_stock', brokerType: 'kis_us', isMock: true }
    expect(planManualOrder(us, 'real')).toEqual({ route: 'server', blockReason: null })
  })
  it('isMock 을 모르면(null) 막지 않는다 - 모르는 것을 모의라고 단정하지 않는다', () => {
    expect(bridgeOrderBlockReason({ isMock: null, bridgeServerKind: 'real' })).toBeNull()
    expect(bridgeOrderBlockReason({ bridgeServerKind: 'real' })).toBeNull()
  })
})

describe('정직한 문구', () => {
  it('서버 경로 정정/취소 미지원 문구', () => {
    expect(SERVER_ROUTE_NO_CANCEL_TEXT).toContain('서버 경로 인스턴스는 이 화면에서 정정/취소를 아직 지원하지 않습니다')
  })
})
