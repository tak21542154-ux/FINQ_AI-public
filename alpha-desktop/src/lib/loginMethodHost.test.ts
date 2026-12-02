/**
 * 앱키(OpenAPI) 주소가 실재하지 않는 증권사에 그 방식을 내주지 않는지 못박는다.
 *
 * ★2026-09-10 실측(BACKLOG ㋐-4)★ `openapi.samsungpop.com` ·
 * `openapi.miraeasset.com` 은 시스템 리졸버와 8.8.8.8 양쪽에서 NXDOMAIN 이다
 * (같은 방법으로 물은 kiwoom·ls-sec·db-fi·koreainvestment 는 전부 이름이 있다).
 * 그 전에는 두 곳도 국내주식이라는 이유로 앱키 방식을 받아, 고객이 앱키·시크릿을
 * 다 넣고 나서 이름 조회 단계에서 실패했다.
 */
import { describe, it, expect } from 'vitest'
import {
  loginMethodsForBroker,
  loginMethodNotice,
  loginMethodIsMoot,
  CONNECTION_TYPE_MOOT_BROKER_IDS,
  OPENAPI_HOST_MISSING_BROKER_IDS,
} from './brokerCatalog'
import { BROKERS } from '../types'

describe('앱키 주소가 없는 증권사', () => {
  it('삼성·미래에셋은 국내주식이어도 앱키(OpenAPI) 를 안 준다 — OCX 만', () => {
    for (const id of OPENAPI_HOST_MISSING_BROKER_IDS) {
      expect(loginMethodsForBroker(id, 'stock')).toEqual(['ocx'])
    }
  })

  it('나머지 국내주식은 두 방식 그대로다', () => {
    const rest = BROKERS.filter(
      (b) =>
        b.assetClass === 'stock' &&
        !OPENAPI_HOST_MISSING_BROKER_IDS.includes(b.id) &&
        // 백엔드가 `connection_type` 을 읽지도 않는 곳은 아래 describe 에서 따로 못박는다
        !CONNECTION_TYPE_MOOT_BROKER_IDS.includes(b.id),
    )
    expect(rest.length).toBeGreaterThan(0)
    for (const b of rest) {
      expect(loginMethodsForBroker(b.id, 'stock')).toEqual(['openapi', 'ocx'])
    }
  })

  it('방식이 사라진 자리에는 사유가 남는다 — 그 밖에는 아무 말도 하지 않는다', () => {
    for (const id of OPENAPI_HOST_MISSING_BROKER_IDS) {
      const n = loginMethodNotice(id, 'stock')
      expect(n).not.toBeNull()
      expect(n!.text).toContain('HTS 로그인(OCX)')
    }
    expect(loginMethodNotice('kiwoom', 'stock')).toBeNull()
    expect(loginMethodNotice('', 'stock')).toBeNull()
    // 자산군이 다르면(앱키가 유일한 길인 코인·해외) 이 사유를 적지 않는다
    expect(loginMethodNotice('samsung', 'crypto')).toBeNull()
  })

  it('목록의 id 는 실제로 화면에 있는 증권사다 — 유령을 막지 않는다', () => {
    for (const id of OPENAPI_HOST_MISSING_BROKER_IDS) {
      expect(BROKERS.some((b) => b.id === id && b.assetClass === 'stock')).toBe(true)
    }
  })
})

/**
 * ★고를 것이 없으면 묻지 않는다 (2026-09-10 · BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)★
 *
 * 백엔드 `unified_registry.py` 는 `broker_type == 'mock'` 을 `connection_type`
 * 갈래보다 **먼저** 처리해 `MockBroker` 를 돌려준다 — 방식 선택이 아무 데도 쓰이지
 * 않는다. 그런데도 물으면 고객은 🔌 HTS(OCX) 를 눌러 「영웅문 설치 + Bridge 가동」
 * 안내를 읽고, 연습하려던 것을 포기한다. 폰은 같은 자리를 `92ffc79f2` 에서 막았다.
 */
describe('연결 방식을 물어볼 이유가 없는 브로커', () => {
  it('모의투자는 국내주식이어도 방식이 한 벌이고, 화면은 묻지 않는다', () => {
    expect(loginMethodsForBroker('mock', 'stock')).toEqual(['openapi'])
    expect(loginMethodIsMoot('mock', 'stock')).toBe(true)
    expect(loginMethodIsMoot('MOCK', 'stock')).toBe(true)
  })

  it('★「하나뿐이면 숨긴다」로 넓히지 않는다★ 삼성·미래에셋은 하나뿐이어도 묻는다(사유가 붙는 자리다)', () => {
    for (const id of OPENAPI_HOST_MISSING_BROKER_IDS) {
      expect(loginMethodsForBroker(id, 'stock')).toHaveLength(1)
      expect(loginMethodIsMoot(id, 'stock')).toBe(false)
    }
    expect(loginMethodIsMoot('kiwoom', 'stock')).toBe(false)
    expect(loginMethodIsMoot('', 'stock')).toBe(false)
  })

  it('국내주식이 아니면 해당 없음', () => {
    for (const ac of ['us_stock', 'crypto', 'spot', 'futures', 'kr_futures'] as const) {
      expect(loginMethodIsMoot('mock', ac)).toBe(false)
    }
  })

  it('목록의 id 는 실제로 화면에 있는 국내주식이다 — 유령을 막지 않는다', () => {
    for (const id of CONNECTION_TYPE_MOOT_BROKER_IDS) {
      expect(BROKERS.some((b) => b.id === id && b.assetClass === 'stock')).toBe(true)
    }
  })
})
