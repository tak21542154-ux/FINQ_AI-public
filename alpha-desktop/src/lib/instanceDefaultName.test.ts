import { describe, it, expect } from 'vitest'
import {
  brokerBaseName,
  defaultInstanceName,
  allDefaultInstanceNames,
  UNSELECTED_INSTANCE_NAME,
} from './instanceDefaultName'
import { BROKERS } from '../types'

const byId = (id: string) => BROKERS.find((b) => b.id === id)!

describe('defaultInstanceName — 자동 이름은 브로커마다 달라야 한다 (조각 ㋕)', () => {
  it('★BROKERS 전부가 서로 다른 기본 이름을 받는다★ (새 브로커를 넣는 사람이 겹치면 여기서 걸린다)', () => {
    for (const isMock of [false, true]) {
      const byName = new Map<string, string[]>()
      for (const { id, name } of allDefaultInstanceNames(isMock)) {
        byName.set(name, [...(byName.get(name) ?? []), id])
      }
      const dup = [...byName.entries()].filter(([, ids]) => ids.length > 1)
      expect(dup).toEqual([])
    }
  })

  it('바이낸스 선물·현물이 이름으로 갈린다', () => {
    expect(defaultInstanceName(byId('binance'), false)).toBe('바이낸스 선물 실계좌')
    expect(defaultInstanceName(byId('binance_spot'), false)).toBe('바이낸스 현물 실계좌')
  })

  it('바이비트 선물·현물이 이름으로 갈린다', () => {
    expect(defaultInstanceName(byId('bybit'), false)).toBe('바이비트 선물 실계좌')
    expect(defaultInstanceName(byId('bybit_spot'), false)).toBe('바이비트 현물 실계좌')
  })

  it('한국투자 3계좌(국내주식·해외주식·선물옵션)가 이름으로 갈린다', () => {
    const names = ['korea', 'kis_us', 'kis'].map((id) => defaultInstanceName(byId(id), false))
    expect(names).toEqual(['한국투자증권 실계좌', '한국투자 해외주식 실계좌', '한국투자 선물옵션 실계좌'])
    expect(new Set(names).size).toBe(3)
  })

  it('괄호 안 영문명은 이름에서 뗀다 — 예전 규칙과 같은 결과', () => {
    expect(defaultInstanceName(byId('upbit'), false)).toBe('업비트 실계좌')
    expect(defaultInstanceName(byId('kiwoom'), true)).toBe('키움증권 모의투자')
    expect(defaultInstanceName(byId('alpaca'), false)).toBe('Alpaca 실계좌')
  })

  // ★「모의투자 실계좌」·「모의투자 모의투자」를 만들지 않는다 (BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)★
  // 온보딩(`mockOnboardInstance.MOCK_BASE_NAME`)이 붙이는 이름과 같아야 한다.
  it('모의투자는 토글과 무관하게 「모의투자」 한 이름이다', () => {
    expect(defaultInstanceName(byId('mock'), false)).toBe('모의투자')
    expect(defaultInstanceName(byId('mock'), true)).toBe('모의투자')
  })

  it('브로커 미선택이면 임시명', () => {
    expect(defaultInstanceName(undefined, false)).toBe(UNSELECTED_INSTANCE_NAME)
    expect(defaultInstanceName(null, true)).toBe('새 인스턴스')
  })

  it('괄호만으로 이루어진 표시명이라도 빈 이름을 만들지 않는다', () => {
    expect(brokerBaseName('unknown', '(Foo)')).toBe('(Foo)')
  })

  /* ── 첫 로그인(`login/Step2Broker`)도 같은 한 벌로 짓는다 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁾) ──
     그 화면은 여태 `BROKERS[].name` 을 계좌 이름으로 그대로 썼다. 같은 증권사 계좌가
     **만든 자리에 따라 다른 이름**으로 목록에 섰다. 여기서 못 박는 것은 「그 화면이
     지을 이름 == 이 함수가 지을 이름」이고, 아래 두 시험은 그 차이가 실제로 무엇이었는지
     (영문 괄호 · 모의/실계좌 표시)를 글자로 남긴다. */
  it('첫 로그인이 종전에 쓰던 `BROKERS[].name` 과 갈렸던 지점 — 영문 괄호', () => {
    expect(byId('upbit').name).toBe('업비트 (Upbit)')
    expect(defaultInstanceName(byId('upbit'), false)).toBe('업비트 실계좌')
  })

  it('첫 로그인이 종전에 쓰던 이름에는 모의/실계좌 표시가 0곳이었다', () => {
    expect(byId('kiwoom').name).toBe('키움증권')
    expect(defaultInstanceName(byId('kiwoom'), false)).toBe('키움증권 실계좌')
    // `mock` 은 이름 자체가 이미 가상이라고 말하므로 그 화면과 결과가 같았다.
    expect(defaultInstanceName(byId('mock'), true)).toBe(byId('mock').name)
  })
})
