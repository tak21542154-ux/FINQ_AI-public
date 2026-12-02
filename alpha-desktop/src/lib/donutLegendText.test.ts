import { describe, it, expect } from 'vitest'
import { wonText, pnlWonText, priceWonText } from './donutLegendText'

describe('자산 배분 범례 금액 표기', () => {
  it('평가금액에 원이 붙는다', () => {
    expect(wonText(12_345_678)).toBe('12,345,678원')
  })

  it('★평가손익에도 같은 단위가 붙는다★ — 종전에는 부호·콤마뿐이라 돈인지 %인지 알 수 없었다', () => {
    expect(pnlWonText(1_234_567)).toBe('+1,234,567원')
    expect(pnlWonText(-98_765)).toBe('-98,765원')
  })

  it('손익이 0 이면 그리지 않는다 — 못 잰 값을 0원이라고 말하지 않는다', () => {
    expect(pnlWonText(0)).toBeNull()
  })

  it('1원 단위 반올림이라 범례 합계가 부풀지 않는다', () => {
    expect(wonText(6_998.4)).toBe('6,998원')
    expect(pnlWonText(-0.4)).toBe('-0원')
    expect(pnlWonText(1_234.5)).toBe('+1,235원')
  })

  it('도넛 중앙 축약(compactMoneyText)과 달리 범례는 원값 그대로다', () => {
    expect(wonText(100_000_000)).toBe('100,000,000원')
  })
})

describe('보유 코인 상세 표 단가 표기 (조각 ㋔⁶)', () => {
  it('매수가·현재가에 원이 붙는다 — 종전에는 네 금액 열 전부 콤마뿐이었다', () => {
    expect(priceWonText(95_300_000)).toBe('95,300,000원')
  })

  it('★단가는 반올림하지 않는다★ — 1원 미만 코인을 0원으로 지우면 값이 통째로 사라진다', () => {
    expect(priceWonText(312.5)).toBe('312.5원')
    expect(priceWonText(0.85)).toBe('0.85원')
  })

  it('0 이하·미상은 그리지 않는다 — 상위가 — 를 그린다(종전 조건 그대로)', () => {
    expect(priceWonText(0)).toBeNull()
    expect(priceWonText(-1)).toBeNull()
    expect(priceWonText(undefined)).toBeNull()
    expect(priceWonText(null)).toBeNull()
    expect(priceWonText(NaN)).toBeNull()
  })

  it('표의 평가금액·평가손익은 바로 위 범례와 같은 함수를 쓴다 — 같은 값을 한 가지로 말한다', () => {
    expect(wonText(1_250_340_000)).toBe('1,250,340,000원')
    expect(pnlWonText(-1_234_567)).toBe('-1,234,567원')
  })
})

describe('★단가 열도 통화를 따른다 (조각 ㋿¹¹¹)★', () => {
  it('달러 계좌 행의 매수가·현재가에 원을 붙이지 않는다 — 같은 행 평가금액이 $ 다', () => {
    expect(priceWonText(95_300, 'USD')).toBe('$95,300')
    expect(wonText(120_000, 'USD')).toBe('$120,000')
  })

  it('★달러도 반올림하지 않는다★ 1달러 미만 단가가 실제로 온다 — 0 으로 지우면 값이 사라진다', () => {
    expect(priceWonText(0.85, 'USD')).toBe('$0.85')
    expect(priceWonText(312.5, 'USD')).toBe('$312.5')
  })

  it('통화를 안 넘기면 원화 — 원화 계좌 행은 한 글자도 안 바뀐다', () => {
    expect(priceWonText(95_300_000)).toBe('95,300,000원')
    expect(priceWonText(0.85)).toBe('0.85원')
  })

  it('0 이하·미상 판정은 통화와 무관하다 — 상위가 — 를 그린다', () => {
    expect(priceWonText(0, 'USD')).toBeNull()
    expect(priceWonText(null, 'USD')).toBeNull()
    expect(priceWonText(Number.NaN, 'USD')).toBeNull()
  })
})
