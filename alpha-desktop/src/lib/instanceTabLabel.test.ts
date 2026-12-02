import { describe, it, expect } from 'vitest'
import { instanceTabLabel } from './instanceTabLabel'

describe('instanceTabLabel — 박스는 두고 「모의투자」 글자만 뗀다', () => {
  it('내장 모의투자는 「국내주식」', () => {
    expect(instanceTabLabel({ name: '모의투자', brokerType: 'mock', isMock: true })).toBe('국내주식')
  })
  it('온보딩이 붙인 번호는 살린다', () => {
    expect(instanceTabLabel({ name: '모의투자 2', brokerType: 'mock', isMock: true })).toBe('국내주식 2')
  })
  it('고객이 직접 지은 내장 모의 이름은 바꾸지 않는다', () => {
    expect(instanceTabLabel({ name: '연습 계좌', brokerType: 'mock', isMock: true })).toBe('연습 계좌')
  })
  it('증권사 모의 계좌는 이름 끝 「모의투자」를 뗀다', () => {
    expect(instanceTabLabel({ name: '키움증권 모의투자', brokerType: 'kiwoom', isMock: true })).toBe('키움증권')
  })
  it('실계좌는 그대로', () => {
    expect(instanceTabLabel({ name: '업비트 실계좌', brokerType: 'upbit', isMock: false })).toBe('업비트 실계좌')
  })
  it('이름이 「모의투자」뿐인 증권사 모의 계좌는 비우지 않는다', () => {
    expect(instanceTabLabel({ name: '모의투자', brokerType: 'kiwoom', isMock: true })).toBe('모의투자')
  })
})
