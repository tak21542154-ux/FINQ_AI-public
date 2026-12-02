import { describe, it, expect } from 'vitest'
import { calcSignal, SIGNAL_LABEL } from './aiSignal'
import type { Stock } from '../types'

// 이 배지는 매매화면 최상단(`StockInfoBar`)에 늘 떠 있다 — 고객이 제일 먼저 읽는 자리다.
// 예전에는 「AI 시그널 / 강매수 / 85% / 상승 추세 + 양호한 거래량」이었는데
// 모델도, 확신도도, 거래량 판정도 없었다. 그 셋이 다시 들어오지 못하게 못 박는다.

const stock = (changeRate: number): Stock => ({
  code: '005930', name: '삼성전자', price: 70000, change: 0, changeRate, volume: 1_234_567,
})

describe('calcSignal — 판정 경계는 그대로다', () => {
  it.each([
    [5, 'STRONG_BUY'], [12.3, 'STRONG_BUY'],
    [2, 'BUY'], [4.99, 'BUY'],
    [1.99, 'HOLD'], [0, 'HOLD'], [-1.99, 'HOLD'],
    [-2, 'SELL'], [-4.99, 'SELL'],
    [-5, 'STRONG_SELL'], [-30, 'STRONG_SELL'],
  ])('등락률 %s%% → %s', (rate, kind) => {
    expect(calcSignal(stock(rate as number)).kind).toBe(kind)
  })
})

describe('§178 — 화면에 나가는 말이 실제로 잰 것이어야 한다', () => {
  const rates = [12.3, 3, 0, -3, -12.3]

  it('지어낸 확신도(confidence)를 더 이상 내지 않는다', () => {
    for (const r of rates) {
      expect(calcSignal(stock(r))).not.toHaveProperty('confidence')
    }
  })

  it('기준 문구는 이 함수가 실제로 보는 것(등락률)만 말한다', () => {
    for (const r of rates) {
      expect(calcSignal(stock(r)).basis).toContain('등락률')
    }
  })

  it('보지도 않는 거래량·추세를 근거로 대지 않는다', () => {
    // calcSignal 은 stock.volume 을 읽지 않는다. 읽지 않은 것을 말하면 거짓이다.
    for (const r of rates) {
      const basis = calcSignal(stock(r)).basis
      expect(basis).not.toMatch(/거래량|추세|모멘텀/)
    }
  })

  it('행동을 지시하지 않는다(투자자문 표현 금지)', () => {
    for (const r of rates) {
      const basis = calcSignal(stock(r)).basis
      expect(basis).not.toMatch(/검토|보류|추천|하세요|해야/)
    }
  })

  it('구간이 서로 겹치지 않고 등락률 값 자체를 지어내지 않는다', () => {
    expect(calcSignal(stock(12.3)).basis).toBe('등락률 +5% 이상')
    expect(calcSignal(stock(3)).basis).toBe('등락률 +2% ~ +5%')
    expect(calcSignal(stock(0)).basis).toBe('등락률 -2% ~ +2%')
    expect(calcSignal(stock(-3)).basis).toBe('등락률 -5% ~ -2%')
    expect(calcSignal(stock(-12.3)).basis).toBe('등락률 -5% 이하')
  })
})

describe('배지 라벨은 손대지 않았다', () => {
  it('다섯 갈래 모두 라벨이 있다', () => {
    for (const r of [12.3, 3, 0, -3, -12.3]) {
      expect(SIGNAL_LABEL[calcSignal(stock(r)).kind]).toBeTruthy()
    }
  })
})
